-- Alignment Church pastoral & safeguarding database.
-- Runs in the SEPARATE "alignment-pastoral" Supabase project — never in
-- the community project.
--
-- Every data policy requires an active team member signed in with a
-- second factor (aal2), so a stolen email login alone reads nothing.

-- ── team ───────────────────────────────────────────────────────────
CREATE TABLE public.team_members (
  user_id      uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email        text NOT NULL,
  display_name text,
  role         text NOT NULL DEFAULT 'pending' CHECK (role IN ('pending', 'member', 'admin', 'removed')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Sign-ups are disabled, so the only users are ones invited from the
-- dashboard; each lands here as 'pending' until an admin approves them.
CREATE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.team_members (user_id, email) VALUES (NEW.id, lower(NEW.email))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE FUNCTION public.is_mfa() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

CREATE FUNCTION public.is_team() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_mfa() AND EXISTS (
    SELECT 1 FROM public.team_members WHERE user_id = auth.uid() AND role IN ('member', 'admin'));
$$;

CREATE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_mfa() AND EXISTS (
    SELECT 1 FROM public.team_members WHERE user_id = auth.uid() AND role = 'admin');
$$;

CREATE FUNCTION public.my_name() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(display_name, email) FROM public.team_members WHERE user_id = auth.uid();
$$;

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
-- Own row is readable before MFA so the app can show "awaiting approval".
CREATE POLICY "Read own membership" ON public.team_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_team());
CREATE POLICY "Update own name" ON public.team_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.is_mfa()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Admin manages team" ON public.team_members FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE FUNCTION public.guard_team_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- auth.uid() is null in the dashboard SQL editor, which is how the first admin is set.
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin can change roles';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Account identity cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER team_members_guard BEFORE UPDATE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_team_update();

-- ── people ─────────────────────────────────────────────────────────
CREATE TABLE public.households (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  address    text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.people (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  community_profile_id    uuid UNIQUE,            -- set when imported from the community app
  first_name              text NOT NULL,
  last_name               text,
  preferred_name          text,
  date_of_birth           date,
  email                   text,
  phone                   text,
  address                 text,
  household_id            uuid REFERENCES public.households(id) ON DELETE SET NULL,
  household_role          text,                   -- e.g. Parent, Child, Spouse
  membership_status       text,                   -- visitor / attendee / member / leader
  joined_on               date,
  emergency_contact_name  text,
  emergency_contact_phone text,
  care_lead_id            uuid REFERENCES public.team_members(user_id) ON DELETE SET NULL,
  tags                    text[] NOT NULL DEFAULT '{}',
  archived                boolean NOT NULL DEFAULT false,
  created_by              uuid DEFAULT auth.uid(),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX people_household_idx ON public.people (household_id);

ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads households"  ON public.households FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team adds households"   ON public.households FOR INSERT TO authenticated WITH CHECK (public.is_team());
CREATE POLICY "Team edits households"  ON public.households FOR UPDATE TO authenticated USING (public.is_team()) WITH CHECK (public.is_team());
CREATE POLICY "Admin deletes households" ON public.households FOR DELETE TO authenticated USING (public.is_admin());
CREATE POLICY "Team reads people"  ON public.people FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team adds people"   ON public.people FOR INSERT TO authenticated WITH CHECK (public.is_team());
CREATE POLICY "Team edits people"  ON public.people FOR UPDATE TO authenticated USING (public.is_team()) WITH CHECK (public.is_team());
CREATE POLICY "Admin deletes people" ON public.people FOR DELETE TO authenticated USING (public.is_admin());

-- ── pastoral notes ─────────────────────────────────────────────────
CREATE TABLE public.pastoral_notes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id       uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  kind            text NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'visit', 'call', 'message', 'meeting', 'prayer')),
  body            text NOT NULL CHECK (char_length(body) > 0),
  follow_up_on    date,
  follow_up_done  boolean NOT NULL DEFAULT false,
  author_id       uuid NOT NULL DEFAULT auth.uid(),
  author_name     text NOT NULL DEFAULT public.my_name(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pastoral_notes_person_idx ON public.pastoral_notes (person_id, created_at DESC);
CREATE INDEX pastoral_notes_follow_up_idx ON public.pastoral_notes (follow_up_on) WHERE NOT follow_up_done;

ALTER TABLE public.pastoral_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads notes" ON public.pastoral_notes FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team adds notes"  ON public.pastoral_notes FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND author_id = auth.uid());
-- Anyone on the team can tick off a follow-up; only the author edits the text (enforced below).
CREATE POLICY "Team updates notes" ON public.pastoral_notes FOR UPDATE TO authenticated
  USING (public.is_team()) WITH CHECK (public.is_team());
CREATE POLICY "Author or admin deletes notes" ON public.pastoral_notes FOR DELETE TO authenticated
  USING (public.is_team() AND (author_id = auth.uid() OR public.is_admin()));

CREATE FUNCTION public.guard_note_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.body, NEW.kind, NEW.person_id, NEW.author_id, NEW.author_name)
     IS DISTINCT FROM (OLD.body, OLD.kind, OLD.person_id, OLD.author_id, OLD.author_name)
     AND OLD.author_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the author can edit a note';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER pastoral_notes_guard BEFORE UPDATE ON public.pastoral_notes
  FOR EACH ROW EXECUTE FUNCTION public.guard_note_update();

-- ── safeguarding ───────────────────────────────────────────────────
CREATE TABLE public.safeguarding_concerns (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id    uuid NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  title        text NOT NULL,
  category     text,           -- e.g. Neglect, Physical, Emotional, Sexual, Domestic abuse, Self-harm, Financial, Online, Other
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'monitoring', 'referred', 'closed')),
  reported_by  text,           -- who raised it (may not be on the team)
  reported_on  date NOT NULL DEFAULT current_date,
  description  text NOT NULL,  -- what was seen/said, in the reporter's words
  created_by   uuid NOT NULL DEFAULT auth.uid(),
  created_by_name text NOT NULL DEFAULT public.my_name(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX safeguarding_concerns_person_idx ON public.safeguarding_concerns (person_id);

-- Chronology: append-only. Corrections are new entries, never edits.
CREATE TABLE public.safeguarding_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concern_id  uuid NOT NULL REFERENCES public.safeguarding_concerns(id) ON DELETE RESTRICT,
  kind        text NOT NULL DEFAULT 'update' CHECK (kind IN ('update', 'action', 'referral', 'decision', 'status')),
  body        text NOT NULL CHECK (char_length(body) > 0),
  agency      text,            -- for referrals: Children's Services, LADO, Police, Adult Social Care, Thirtyone:eight…
  occurred_on date NOT NULL DEFAULT current_date,
  author_id   uuid NOT NULL DEFAULT auth.uid(),
  author_name text NOT NULL DEFAULT public.my_name(),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX safeguarding_entries_concern_idx ON public.safeguarding_entries (concern_id, created_at);

ALTER TABLE public.safeguarding_concerns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safeguarding_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads concerns"   ON public.safeguarding_concerns FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team raises concerns"  ON public.safeguarding_concerns FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND created_by = auth.uid());
CREATE POLICY "Team updates concerns" ON public.safeguarding_concerns FOR UPDATE TO authenticated
  USING (public.is_team()) WITH CHECK (public.is_team());
-- No DELETE policy on concerns or entries: safeguarding records are never deleted from the app.
CREATE POLICY "Team reads entries" ON public.safeguarding_entries FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team adds entries"  ON public.safeguarding_entries FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND author_id = auth.uid());

-- The original account is fixed once recorded; only title/category/status move.
CREATE FUNCTION public.guard_concern_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.description, NEW.person_id, NEW.reported_by, NEW.reported_on, NEW.created_by, NEW.created_by_name)
     IS DISTINCT FROM (OLD.description, OLD.person_id, OLD.reported_by, OLD.reported_on, OLD.created_by, OLD.created_by_name) THEN
    RAISE EXCEPTION 'The original concern is fixed — add a chronology entry instead';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.safeguarding_entries (concern_id, kind, body)
    VALUES (NEW.id, 'status', format('Status changed from %s to %s', OLD.status, NEW.status));
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER safeguarding_concerns_guard BEFORE UPDATE ON public.safeguarding_concerns
  FOR EACH ROW EXECUTE FUNCTION public.guard_concern_update();

CREATE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER people_touch BEFORE UPDATE ON public.people FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ── audit trail ────────────────────────────────────────────────────
CREATE TABLE public.audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  user_id    uuid DEFAULT auth.uid(),
  user_name  text DEFAULT public.my_name(),
  action     text NOT NULL,      -- insert / update / delete / view
  table_name text NOT NULL,
  record_id  uuid,
  person_id  uuid,
  changes    jsonb
);
CREATE INDEX audit_log_person_idx ON public.audit_log (person_id, at DESC);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads audit log" ON public.audit_log FOR SELECT TO authenticated USING (public.is_admin());
-- No insert/update/delete policies: only the SECURITY DEFINER functions below write here.

CREATE FUNCTION public.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec   jsonb := to_jsonb(coalesce(NEW, OLD));
  pid   uuid;
  diff  jsonb;
BEGIN
  pid := CASE TG_TABLE_NAME
    WHEN 'people' THEN (rec ->> 'id')::uuid
    WHEN 'safeguarding_entries' THEN (SELECT person_id FROM public.safeguarding_concerns WHERE id = (rec ->> 'concern_id')::uuid)
    WHEN 'households' THEN NULL
    WHEN 'team_members' THEN NULL
    ELSE (rec ->> 'person_id')::uuid END;
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, jsonb_build_object('from', to_jsonb(OLD) -> n.key, 'to', n.value))
      INTO diff FROM jsonb_each(to_jsonb(NEW)) n
     WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key AND n.key <> 'updated_at';
  ELSIF TG_OP = 'DELETE' THEN
    diff := to_jsonb(OLD);
  END IF;
  INSERT INTO public.audit_log (action, table_name, record_id, person_id, changes)
  VALUES (lower(TG_OP), TG_TABLE_NAME, CASE WHEN TG_TABLE_NAME = 'team_members' THEN NULL ELSE (rec ->> 'id')::uuid END, pid, diff);
  RETURN coalesce(NEW, OLD);
END $$;

CREATE TRIGGER audit_people   AFTER INSERT OR UPDATE OR DELETE ON public.people                FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_house    AFTER INSERT OR UPDATE OR DELETE ON public.households            FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_notes    AFTER INSERT OR UPDATE OR DELETE ON public.pastoral_notes        FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_concerns AFTER INSERT OR UPDATE OR DELETE ON public.safeguarding_concerns FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_entries  AFTER INSERT ON public.safeguarding_entries                      FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_team     AFTER UPDATE ON public.team_members                              FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Records who opened whose profile.
CREATE FUNCTION public.log_profile_view(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_team() THEN RAISE EXCEPTION 'not authorised'; END IF;
  INSERT INTO public.audit_log (action, table_name, record_id, person_id)
  VALUES ('view', 'people', p_person_id, p_person_id);
END $$;

-- Lets the import endpoint confirm the caller before touching anything.
CREATE FUNCTION public.am_i_team() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.is_team(); $$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user(), public.audit_row() FROM PUBLIC, anon, authenticated;
