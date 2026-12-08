-- Pastoral platform, round 2: file storage, significant dates, case
-- leaders, data-handling policies (with acknowledgements) and export logging.
-- Runs in the SEPARATE alignment-pastoral project only.

-- ── audit: understand the new tables ───────────────────────────────
CREATE OR REPLACE FUNCTION public.audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec   jsonb := to_jsonb(coalesce(NEW, OLD));
  pid   uuid;
  diff  jsonb;
BEGIN
  pid := CASE TG_TABLE_NAME
    WHEN 'people' THEN (rec ->> 'id')::uuid
    WHEN 'safeguarding_entries' THEN (SELECT person_id FROM public.safeguarding_concerns WHERE id = (rec ->> 'concern_id')::uuid)
    WHEN 'concern_leaders' THEN (SELECT person_id FROM public.safeguarding_concerns WHERE id = (rec ->> 'concern_id')::uuid)
    WHEN 'households' THEN NULL
    WHEN 'team_members' THEN NULL
    WHEN 'policies' THEN NULL
    WHEN 'policy_acknowledgements' THEN NULL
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

-- ── files (care plans, consent forms, screenshots, photos…) ────────
CREATE TABLE public.case_files (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id        uuid NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  concern_id       uuid REFERENCES public.safeguarding_concerns(id) ON DELETE RESTRICT,
  category         text NOT NULL DEFAULT 'other'
                   CHECK (category IN ('care_plan', 'safeguarding_plan', 'consent', 'court', 'screenshot', 'correspondence', 'photo', 'other')),
  title            text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  description      text,
  storage_path     text NOT NULL UNIQUE,
  file_name        text NOT NULL,
  mime_type        text,
  size_bytes       bigint,
  uploaded_by      uuid NOT NULL DEFAULT auth.uid(),
  uploaded_by_name text NOT NULL DEFAULT public.my_name(),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX case_files_person_idx ON public.case_files (person_id, created_at DESC);
CREATE INDEX case_files_concern_idx ON public.case_files (concern_id) WHERE concern_id IS NOT NULL;

ALTER TABLE public.case_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads files" ON public.case_files FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team adds files"  ON public.case_files FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND uploaded_by = auth.uid());
-- Files attached to a safeguarding case are never deleted from the app.
CREATE POLICY "Admin deletes person files" ON public.case_files FOR DELETE TO authenticated
  USING (public.is_admin() AND concern_id IS NULL);

CREATE TRIGGER audit_files AFTER INSERT OR DELETE ON public.case_files
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Private bucket: nothing is reachable without a short-lived signed link.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('pastoral-files', 'pastoral-files', false, 26214400, ARRAY[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain', 'text/csv'
])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Team reads pastoral files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'pastoral-files' AND public.is_team());
CREATE POLICY "Team uploads pastoral files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'pastoral-files' AND public.is_team());
-- Only an admin, and never a file belonging to a safeguarding case.
CREATE POLICY "Admin removes person files" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'pastoral-files' AND public.is_admin()
    AND NOT EXISTS (SELECT 1 FROM public.case_files f WHERE f.storage_path = storage.objects.name AND f.concern_id IS NOT NULL)
  );

-- ── significant dates ──────────────────────────────────────────────
CREATE TABLE public.significant_dates (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id        uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  kind             text NOT NULL DEFAULT 'other'
                   CHECK (kind IN ('court', 'hospital', 'bereavement', 'funeral', 'anniversary', 'appointment', 'release', 'other')),
  title            text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  event_date       date NOT NULL,
  event_time       time,
  repeats_yearly   boolean NOT NULL DEFAULT false,
  notes            text,
  created_by       uuid NOT NULL DEFAULT auth.uid(),
  created_by_name  text NOT NULL DEFAULT public.my_name(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX significant_dates_date_idx ON public.significant_dates (event_date);
CREATE INDEX significant_dates_person_idx ON public.significant_dates (person_id);

ALTER TABLE public.significant_dates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads dates"   ON public.significant_dates FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team adds dates"    ON public.significant_dates FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND created_by = auth.uid());
CREATE POLICY "Team edits dates"   ON public.significant_dates FOR UPDATE TO authenticated
  USING (public.is_team()) WITH CHECK (public.is_team());
CREATE POLICY "Author or admin deletes dates" ON public.significant_dates FOR DELETE TO authenticated
  USING (public.is_team() AND (created_by = auth.uid() OR public.is_admin()));

CREATE TRIGGER significant_dates_touch BEFORE UPDATE ON public.significant_dates
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER audit_dates AFTER INSERT OR UPDATE OR DELETE ON public.significant_dates
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- ── leaders linked to a safeguarding case ──────────────────────────
-- Either a pastoral team member (team_user_id) or a leader who isn't on the
-- team (e.g. a youth leader) recorded by name.
CREATE TABLE public.concern_leaders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concern_id    uuid NOT NULL REFERENCES public.safeguarding_concerns(id) ON DELETE RESTRICT,
  team_user_id  uuid REFERENCES public.team_members(user_id) ON DELETE SET NULL,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  role          text NOT NULL DEFAULT 'involved' CHECK (role IN ('lead', 'involved', 'informed', 'reporter')),
  contact       text,
  note          text,
  added_by      uuid NOT NULL DEFAULT auth.uid(),
  added_by_name text NOT NULL DEFAULT public.my_name(),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX concern_leaders_unique_member
  ON public.concern_leaders (concern_id, team_user_id, role) WHERE team_user_id IS NOT NULL;
CREATE INDEX concern_leaders_user_idx ON public.concern_leaders (team_user_id) WHERE team_user_id IS NOT NULL;

ALTER TABLE public.concern_leaders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads case leaders" ON public.concern_leaders FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Team links leaders"      ON public.concern_leaders FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND added_by = auth.uid());
CREATE POLICY "Adder or admin unlinks"  ON public.concern_leaders FOR DELETE TO authenticated
  USING (public.is_team() AND (added_by = auth.uid() OR public.is_admin()));

CREATE TRIGGER audit_leaders AFTER INSERT OR DELETE ON public.concern_leaders
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- ── policies + acknowledgements ────────────────────────────────────
CREATE TABLE public.policies (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,60}$'),
  title           text NOT NULL,
  body            text NOT NULL,
  version         integer NOT NULL DEFAULT 1,
  effective_on    date,
  review_due      date,
  updated_by_name text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.policy_acknowledgements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id       uuid NOT NULL REFERENCES public.policies(id) ON DELETE CASCADE,
  version         integer NOT NULL,
  user_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES public.team_members(user_id) ON DELETE CASCADE,
  user_name       text NOT NULL DEFAULT public.my_name(),
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_id, version, user_id)
);

ALTER TABLE public.policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_acknowledgements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team reads policies"   ON public.policies FOR SELECT TO authenticated USING (public.is_team());
CREATE POLICY "Admin adds policies"   ON public.policies FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admin edits policies"  ON public.policies FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Own acknowledgements, admin sees all" ON public.policy_acknowledgements FOR SELECT TO authenticated
  USING (public.is_team() AND (user_id = auth.uid() OR public.is_admin()));
CREATE POLICY "Acknowledge the current version" ON public.policy_acknowledgements FOR INSERT TO authenticated
  WITH CHECK (
    public.is_team() AND user_id = auth.uid()
    AND version = (SELECT p.version FROM public.policies p WHERE p.id = policy_id)
  );

-- Editing the wording bumps the version, so everyone re-acknowledges.
CREATE FUNCTION public.guard_policy_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body OR NEW.title IS DISTINCT FROM OLD.title THEN
    NEW.version := OLD.version + 1;
  ELSE
    NEW.version := OLD.version;
  END IF;
  NEW.slug := OLD.slug;
  NEW.updated_at := now();
  NEW.updated_by_name := public.my_name();
  RETURN NEW;
END $$;
CREATE TRIGGER policies_guard BEFORE UPDATE ON public.policies
  FOR EACH ROW EXECUTE FUNCTION public.guard_policy_update();
CREATE TRIGGER audit_policies AFTER INSERT OR UPDATE ON public.policies
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER audit_policy_acks AFTER INSERT ON public.policy_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- ── export + file-access logging ───────────────────────────────────
CREATE FUNCTION public.log_export(p_person_ids uuid[], p_scope text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_team() THEN RAISE EXCEPTION 'not authorised'; END IF;
  INSERT INTO public.audit_log (action, table_name, record_id, person_id, changes)
  SELECT 'export', 'people', pid, pid,
         jsonb_build_object('scope', left(p_scope, 300), 'people_in_export', cardinality(p_person_ids))
  FROM unnest(p_person_ids) AS pid;
END $$;

CREATE FUNCTION public.log_file_access(p_file_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.case_files%ROWTYPE;
BEGIN
  IF NOT public.is_team() THEN RAISE EXCEPTION 'not authorised'; END IF;
  SELECT * INTO f FROM public.case_files WHERE id = p_file_id;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.audit_log (action, table_name, record_id, person_id, changes)
  VALUES ('download', 'case_files', f.id, f.person_id, jsonb_build_object('file', f.file_name, 'title', f.title));
END $$;

-- ── starter policy (a draft for the church to review and adopt) ────
INSERT INTO public.policies (slug, title, body, effective_on, review_due)
VALUES (
  'data-handling',
  'Data handling & confidentiality policy',
  $policy$DRAFT — This policy is a starting point for Alignment Church. It must be reviewed and adopted by the church leadership, ideally with advice from a safeguarding adviser such as Thirtyone:eight and a data protection adviser, before it is relied on. Anything in [square brackets] needs a decision.

## 1. Why this policy exists
Pastoral and safeguarding records contain very sensitive information about people's families, health, beliefs and welfare, including children and adults at risk. This policy sets out how the pastoral team handles that information so that people are protected, trust is kept, and the church meets UK data protection law (the UK GDPR and the Data Protection Act 2018).

## 2. Who can access records
- Only approved members of the pastoral team can use this system. Everyone has their own account protected by two-step sign-in. Never share a login.
- Access is for pastoral care and safeguarding only. Do not open a record unless you have a genuine reason connected to your role.
- Every view, change, file download and export is recorded in an audit log that admins can review.
- Access is removed immediately when someone leaves the team or their role changes.

## 3. What we record, and why
- Record only what is needed to care for a person or keep them safe.
- Write facts, not opinions, and use the person's own words where possible. Keep notes respectful, because people may be entitled to see them.
- Safeguarding concerns go in the Safeguarding section, not in ordinary pastoral notes. The original account is fixed once saved; corrections and updates are added to the timeline.
- Sensitive information (such as health, religious belief or sexual life) is only recorded where it is necessary and lawful.

## 4. Lawful basis
[To be confirmed with a data protection adviser.] Typically: the legitimate activities of a not-for-profit religious body (UK GDPR Article 9(2)(d)) for ordinary pastoral records of members and regular contacts, and the safeguarding of children and individuals at risk (Data Protection Act 2018, Schedule 1) for safeguarding records, which may be recorded and shared without consent where needed to protect someone.

## 5. Keeping information safe
- Use this system to hold pastoral records. Do not keep copies in personal email, messaging apps, notebooks or phone photos.
- Do not take screenshots of records or share them in group chats. If information has to be shared, use the Export tool and send it securely.
- Use a screen lock and never leave a signed-in device unattended. You are signed out automatically after 20 minutes of inactivity.
- Uploaded files (plans, screenshots, letters) are stored privately in this system. Do not save them to shared or unprotected devices, and delete any downloaded copy when you are finished.
- Discuss cases only with people who need to know, and never in public places.

## 6. Sharing information
- Within the pastoral team, share only what is needed for the person's care.
- A concern about the safety of a child or an adult at risk must be passed to the Designated Safeguarding Lead [name] without delay, and may need to be referred to Children's Services, Adult Social Care, the LADO or the police. Never promise anyone that a safeguarding disclosure will be kept secret.
- Other sharing outside the church needs the person's consent unless the law allows or requires it. Record who information was shared with, when and why.
- Exports are logged. Treat them as confidential and delete them securely when they are no longer needed.

## 7. How long we keep records
[Retention periods to be confirmed — see current Thirtyone:eight and ICO guidance.] Safeguarding records are generally kept far longer than ordinary pastoral notes, and records about children are usually kept until well after they reach adulthood. Safeguarding records cannot be deleted in this system. Ordinary pastoral records are reviewed [every X years] and archived or deleted when no longer needed.

## 8. People's rights
People can ask to see the information we hold about them (a subject access request), to have it corrected and, in some cases, erased or restricted. Pass any such request to [name or role] straight away; the law normally allows one month to respond. Safeguarding information may have to be withheld where releasing it would put someone at risk, so take advice before responding.

## 9. If something goes wrong
If a record is seen by someone who should not have seen it, a device holding downloaded files is lost, or you think someone else has used your account, tell the Senior Pastor or [data lead] immediately. Serious breaches may have to be reported to the Information Commissioner's Office within 72 hours, so do not wait.

## 10. Responsibilities
[Senior Leader / trustees] are responsible for this policy. The Designated Safeguarding Lead is [name]. The person responsible for data protection is [name]. Every team member must read this policy and acknowledge it in this system when it is first published and whenever it is updated.$policy$,
  NULL, NULL
)
ON CONFLICT (slug) DO NOTHING;
