-- Pastoral platform, round 3 (part 1): membership status + visitors,
-- restricted cases + safeguarding leads, read-only role, assigned
-- follow-ups, related cases, last-contact helper.
-- Runs in the SEPARATE alignment-pastoral project only.

-- ══ membership ═════════════════════════════════════════════════════
UPDATE public.people SET membership_status = 'attendee'
 WHERE membership_status IS NOT NULL
   AND membership_status NOT IN ('member', 'leader', 'attendee', 'visitor', 'external', 'left');

ALTER TABLE public.people
  ADD COLUMN left_on              date,
  ADD COLUMN left_reason          text,
  ADD COLUMN background           text,   -- how we know them / context (esp. for visitors)
  ADD COLUMN status_effective_on  date,   -- transient: filled by the app when changing status
  ADD COLUMN status_note          text;   -- transient

ALTER TABLE public.people ADD CONSTRAINT people_membership_status_check
  CHECK (membership_status IS NULL OR membership_status IN ('member', 'leader', 'attendee', 'visitor', 'external', 'left'));

CREATE TABLE public.membership_history (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id       uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  from_status     text,
  to_status       text,
  effective_on    date NOT NULL DEFAULT current_date,
  note            text,
  changed_by      uuid DEFAULT auth.uid(),
  changed_by_name text DEFAULT public.my_name(),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_history_person_idx ON public.membership_history (person_id, effective_on DESC, created_at DESC);

CREATE FUNCTION public.track_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.membership_status = 'left' AND NEW.left_on IS NULL THEN
      NEW.left_on := coalesce(NEW.status_effective_on, current_date);
    END IF;
  ELSIF NEW.membership_status IS DISTINCT FROM OLD.membership_status THEN
    INSERT INTO public.membership_history (person_id, from_status, to_status, effective_on, note)
    VALUES (NEW.id, OLD.membership_status, NEW.membership_status, coalesce(NEW.status_effective_on, current_date), NEW.status_note);
    IF NEW.membership_status = 'left' THEN
      NEW.left_on := coalesce(NEW.status_effective_on, NEW.left_on, current_date);
    ELSE
      NEW.left_on := NULL;
      NEW.left_reason := NULL;
    END IF;
  END IF;
  NEW.status_effective_on := NULL;
  NEW.status_note := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER people_membership BEFORE INSERT OR UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.track_membership();

-- ══ roles ══════════════════════════════════════════════════════════
ALTER TABLE public.team_members ADD COLUMN is_dsl boolean NOT NULL DEFAULT false;
ALTER TABLE public.team_members DROP CONSTRAINT team_members_role_check;
ALTER TABLE public.team_members ADD CONSTRAINT team_members_role_check
  CHECK (role IN ('pending', 'member', 'admin', 'viewer', 'removed'));

-- Staff = anyone approved (including read-only viewers). Team = can write
-- and can see safeguarding. DSL = designated safeguarding lead / deputy.
CREATE FUNCTION public.is_staff() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_mfa() AND EXISTS (
    SELECT 1 FROM public.team_members WHERE user_id = auth.uid() AND role IN ('member', 'admin', 'viewer'));
$$;

CREATE FUNCTION public.is_dsl() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_mfa() AND EXISTS (
    SELECT 1 FROM public.team_members WHERE user_id = auth.uid() AND role IN ('member', 'admin') AND is_dsl);
$$;

CREATE OR REPLACE FUNCTION public.guard_team_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin can change roles';
  END IF;
  IF NEW.is_dsl IS DISTINCT FROM OLD.is_dsl AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin can set the safeguarding lead flag';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Account identity cannot be changed';
  END IF;
  RETURN NEW;
END $$;

-- ══ restricted safeguarding cases ═════════════════════════════════
ALTER TABLE public.safeguarding_concerns ADD COLUMN restricted boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.is_case_leader(p_concern_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.concern_leaders l WHERE l.concern_id = p_concern_id AND l.team_user_id = auth.uid());
$$;

-- Restricted cases are visible to the safeguarding leads, the person who
-- raised the concern, and anyone linked to it as a leader.
CREATE FUNCTION public.can_see_concern(p_concern_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_team() AND coalesce(
    (SELECT NOT c.restricted OR c.created_by = auth.uid() OR public.is_dsl() OR public.is_case_leader(c.id)
       FROM public.safeguarding_concerns c WHERE c.id = p_concern_id), false);
$$;

-- Lets the whole team see THAT a concern exists (so they know to ask the
-- lead) without being able to read a restricted one.
CREATE FUNCTION public.open_concern_person_ids() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT person_id FROM public.safeguarding_concerns WHERE status <> 'closed' AND public.is_staff();
$$;

-- Storage objects: a file is readable only if its case is. A brand-new
-- upload (no row yet) stays readable so the upload itself can complete.
CREATE FUNCTION public.can_see_file_object(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_team() AND coalesce(
    (SELECT f.concern_id IS NULL OR public.can_see_concern(f.concern_id) FROM public.case_files f WHERE f.storage_path = p_name),
    true);
$$;

DROP POLICY "Team reads concerns"   ON public.safeguarding_concerns;
DROP POLICY "Team updates concerns" ON public.safeguarding_concerns;
CREATE POLICY "Team reads concerns" ON public.safeguarding_concerns FOR SELECT TO authenticated
  USING (public.is_team() AND (NOT restricted OR created_by = auth.uid() OR public.is_dsl() OR public.is_case_leader(id)));
CREATE POLICY "Team updates concerns" ON public.safeguarding_concerns FOR UPDATE TO authenticated
  USING (public.is_team() AND (NOT restricted OR created_by = auth.uid() OR public.is_dsl() OR public.is_case_leader(id)))
  WITH CHECK (public.is_team());

CREATE OR REPLACE FUNCTION public.guard_concern_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.description, NEW.person_id, NEW.reported_by, NEW.reported_on, NEW.created_by, NEW.created_by_name)
     IS DISTINCT FROM (OLD.description, OLD.person_id, OLD.reported_by, OLD.reported_on, OLD.created_by, OLD.created_by_name) THEN
    RAISE EXCEPTION 'The original concern is fixed — add a chronology entry instead';
  END IF;
  IF NEW.restricted IS DISTINCT FROM OLD.restricted AND NOT (public.is_dsl() OR OLD.created_by = auth.uid()) THEN
    RAISE EXCEPTION 'Only a safeguarding lead or the person who raised the concern can change who can see it';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.safeguarding_entries (concern_id, kind, body)
    VALUES (NEW.id, 'status', format('Status changed from %s to %s', OLD.status, NEW.status));
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP POLICY "Team reads entries" ON public.safeguarding_entries;
DROP POLICY "Team adds entries"  ON public.safeguarding_entries;
CREATE POLICY "Team reads entries" ON public.safeguarding_entries FOR SELECT TO authenticated
  USING (public.can_see_concern(concern_id));
CREATE POLICY "Team adds entries"  ON public.safeguarding_entries FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.can_see_concern(concern_id));

DROP POLICY "Team reads case leaders" ON public.concern_leaders;
DROP POLICY "Team links leaders"      ON public.concern_leaders;
DROP POLICY "Adder or admin unlinks"  ON public.concern_leaders;
CREATE POLICY "Team reads case leaders" ON public.concern_leaders FOR SELECT TO authenticated
  USING (public.can_see_concern(concern_id));
CREATE POLICY "Team links leaders" ON public.concern_leaders FOR INSERT TO authenticated
  WITH CHECK (added_by = auth.uid() AND public.can_see_concern(concern_id));
CREATE POLICY "Adder or admin unlinks" ON public.concern_leaders FOR DELETE TO authenticated
  USING (public.can_see_concern(concern_id) AND (added_by = auth.uid() OR public.is_admin()));

DROP POLICY "Team reads files"             ON public.case_files;
DROP POLICY "Team adds files"              ON public.case_files;
DROP POLICY "Admin deletes person files"   ON public.case_files;
CREATE POLICY "Team reads files" ON public.case_files FOR SELECT TO authenticated
  USING (public.is_team() AND (concern_id IS NULL OR public.can_see_concern(concern_id)));
CREATE POLICY "Team adds files" ON public.case_files FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND uploaded_by = auth.uid() AND (concern_id IS NULL OR public.can_see_concern(concern_id)));
CREATE POLICY "Admin deletes person files" ON public.case_files FOR DELETE TO authenticated
  USING (public.is_admin() AND concern_id IS NULL);

DROP POLICY "Team reads pastoral files"   ON storage.objects;
CREATE POLICY "Team reads pastoral files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'pastoral-files' AND public.can_see_file_object(name));

-- ══ read-only viewers ═════════════════════════════════════════════
DROP POLICY "Team reads people"     ON public.people;
DROP POLICY "Team reads households" ON public.households;
DROP POLICY "Team reads notes"      ON public.pastoral_notes;
DROP POLICY "Team reads dates"      ON public.significant_dates;
DROP POLICY "Team reads policies"   ON public.policies;
DROP POLICY "Own acknowledgements, admin sees all" ON public.policy_acknowledgements;
DROP POLICY "Acknowledge the current version"      ON public.policy_acknowledgements;
DROP POLICY "Read own membership"   ON public.team_members;
CREATE POLICY "Staff read people"     ON public.people            FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Staff read households" ON public.households       FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Staff read notes"      ON public.pastoral_notes    FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Staff read dates"      ON public.significant_dates FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Staff read policies"   ON public.policies          FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Own acknowledgements, admin sees all" ON public.policy_acknowledgements FOR SELECT TO authenticated
  USING (public.is_staff() AND (user_id = auth.uid() OR public.is_admin()));
CREATE POLICY "Acknowledge the current version" ON public.policy_acknowledgements FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() AND user_id = auth.uid()
              AND version = (SELECT p.version FROM public.policies p WHERE p.id = policy_id));
CREATE POLICY "Read own membership" ON public.team_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff());

ALTER TABLE public.membership_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read membership history" ON public.membership_history FOR SELECT TO authenticated USING (public.is_staff());

CREATE OR REPLACE FUNCTION public.log_profile_view(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'not authorised'; END IF;
  INSERT INTO public.audit_log (action, table_name, record_id, person_id)
  VALUES ('view', 'people', p_person_id, p_person_id);
END $$;

-- ══ follow-ups can be assigned to someone ═════════════════════════
ALTER TABLE public.pastoral_notes
  ADD COLUMN assigned_to uuid REFERENCES public.team_members(user_id) ON DELETE SET NULL;
CREATE INDEX pastoral_notes_assigned_idx ON public.pastoral_notes (assigned_to) WHERE assigned_to IS NOT NULL AND NOT follow_up_done;

-- ══ most recent real contact with each person ═════════════════════
CREATE FUNCTION public.last_contact_by_person() RETURNS TABLE (person_id uuid, last_contact timestamptz)
LANGUAGE sql STABLE AS $$
  SELECT person_id, max(created_at) FROM public.pastoral_notes
   WHERE kind IN ('visit', 'call', 'message', 'meeting') GROUP BY person_id;
$$;

-- ══ related cases ═════════════════════════════════════════════════
CREATE TABLE public.concern_links (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concern_id         uuid NOT NULL REFERENCES public.safeguarding_concerns(id) ON DELETE RESTRICT,
  related_concern_id uuid NOT NULL REFERENCES public.safeguarding_concerns(id) ON DELETE RESTRICT,
  note               text,
  added_by           uuid NOT NULL DEFAULT auth.uid(),
  added_by_name      text NOT NULL DEFAULT public.my_name(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (concern_id <> related_concern_id)
);
CREATE UNIQUE INDEX concern_links_pair ON public.concern_links (least(concern_id, related_concern_id), greatest(concern_id, related_concern_id));

ALTER TABLE public.concern_links ENABLE ROW LEVEL SECURITY;
-- A link is only visible if both cases are (so it can't reveal a restricted one).
CREATE POLICY "Read links between visible cases" ON public.concern_links FOR SELECT TO authenticated
  USING (public.can_see_concern(concern_id) AND public.can_see_concern(related_concern_id));
CREATE POLICY "Link visible cases" ON public.concern_links FOR INSERT TO authenticated
  WITH CHECK (added_by = auth.uid() AND public.can_see_concern(concern_id) AND public.can_see_concern(related_concern_id));
CREATE POLICY "Adder or admin unlinks cases" ON public.concern_links FOR DELETE TO authenticated
  USING (public.can_see_concern(concern_id) AND public.can_see_concern(related_concern_id) AND (added_by = auth.uid() OR public.is_admin()));

-- ══ audit: keep safeguarding content out of the log ═══════════════
CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec   jsonb := to_jsonb(coalesce(NEW, OLD));
  pid   uuid;
  diff  jsonb;
  sensitive boolean := TG_TABLE_NAME IN ('safeguarding_concerns', 'safeguarding_entries', 'concern_leaders', 'concern_links');
BEGIN
  pid := CASE TG_TABLE_NAME
    WHEN 'people' THEN (rec ->> 'id')::uuid
    WHEN 'safeguarding_entries' THEN (SELECT person_id FROM public.safeguarding_concerns WHERE id = (rec ->> 'concern_id')::uuid)
    WHEN 'concern_leaders' THEN (SELECT person_id FROM public.safeguarding_concerns WHERE id = (rec ->> 'concern_id')::uuid)
    WHEN 'concern_links' THEN (SELECT person_id FROM public.safeguarding_concerns WHERE id = (rec ->> 'concern_id')::uuid)
    WHEN 'households' THEN NULL
    WHEN 'team_members' THEN NULL
    WHEN 'policies' THEN NULL
    WHEN 'policy_acknowledgements' THEN NULL
    ELSE (rec ->> 'person_id')::uuid END;
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, CASE WHEN sensitive THEN '"changed"'::jsonb ELSE jsonb_build_object('from', to_jsonb(OLD) -> n.key, 'to', n.value) END)
      INTO diff FROM jsonb_each(to_jsonb(NEW)) n
     WHERE n.value IS DISTINCT FROM to_jsonb(OLD) -> n.key
       AND n.key NOT IN ('updated_at', 'status_effective_on', 'status_note');
  ELSIF TG_OP = 'DELETE' AND NOT sensitive THEN
    diff := to_jsonb(OLD);
  END IF;
  INSERT INTO public.audit_log (action, table_name, record_id, person_id, changes)
  VALUES (lower(TG_OP), TG_TABLE_NAME, CASE WHEN TG_TABLE_NAME = 'team_members' THEN NULL ELSE (rec ->> 'id')::uuid END, pid, diff);
  RETURN coalesce(NEW, OLD);
END $$;

CREATE TRIGGER audit_links AFTER INSERT OR DELETE ON public.concern_links
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_membership AFTER INSERT ON public.membership_history
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

REVOKE EXECUTE ON FUNCTION public.track_membership() FROM PUBLIC, anon, authenticated;
