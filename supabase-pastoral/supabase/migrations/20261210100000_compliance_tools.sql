-- Compliance tools: DBS/training/consent records, subject access requests,
-- retention reviews, anonymous trustee summary. Additive only.

-- ══ checks, training & consents ═══════════════════════════════════
CREATE TABLE public.person_checks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id     uuid NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  kind          text NOT NULL CHECK (kind IN ('dbs', 'training', 'consent', 'reference', 'other')),
  title         text NOT NULL,
  reference     text,
  issued_on     date,
  expires_on    date,
  notes         text,
  created_by    uuid NOT NULL DEFAULT auth.uid(),
  created_by_name text NOT NULL DEFAULT public.my_name(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX person_checks_person_idx ON public.person_checks (person_id);
CREATE INDEX person_checks_expiry_idx ON public.person_checks (expires_on);
ALTER TABLE public.person_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read checks" ON public.person_checks FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Team adds checks" ON public.person_checks FOR INSERT TO authenticated
  WITH CHECK (public.is_team() AND created_by = auth.uid());
CREATE POLICY "Team edits checks" ON public.person_checks FOR UPDATE TO authenticated
  USING (public.is_team()) WITH CHECK (public.is_team());
CREATE POLICY "Admin deletes checks" ON public.person_checks FOR DELETE TO authenticated USING (public.is_admin());
CREATE TRIGGER person_checks_touch BEFORE UPDATE ON public.person_checks
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER audit_person_checks AFTER INSERT OR UPDATE OR DELETE ON public.person_checks
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- ══ subject access requests ═══════════════════════════════════════
CREATE TABLE public.subject_access_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id     uuid REFERENCES public.people(id) ON DELETE RESTRICT,
  requester     text NOT NULL,
  kind          text NOT NULL DEFAULT 'access' CHECK (kind IN ('access', 'correction', 'erasure', 'objection', 'other')),
  received_on   date NOT NULL DEFAULT current_date,
  due_on        date NOT NULL DEFAULT (current_date + interval '1 month')::date,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'refused')),
  completed_on  date,
  notes         text,
  created_by    uuid NOT NULL DEFAULT auth.uid(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.subject_access_requests ENABLE ROW LEVEL SECURITY;
-- Admins and safeguarding leads only.
CREATE POLICY "Admin or DSL reads requests" ON public.subject_access_requests FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_dsl());
CREATE POLICY "Admin or DSL logs requests" ON public.subject_access_requests FOR INSERT TO authenticated
  WITH CHECK ((public.is_admin() OR public.is_dsl()) AND created_by = auth.uid());
CREATE POLICY "Admin or DSL updates requests" ON public.subject_access_requests FOR UPDATE TO authenticated
  USING (public.is_admin() OR public.is_dsl()) WITH CHECK (public.is_admin() OR public.is_dsl());
CREATE TRIGGER sar_touch BEFORE UPDATE ON public.subject_access_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER audit_sar AFTER INSERT OR UPDATE ON public.subject_access_requests
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- ══ retention reviews ═════════════════════════════════════════════
ALTER TABLE public.people ADD COLUMN review_on date;
CREATE INDEX people_review_idx ON public.people (review_on) WHERE review_on IS NOT NULL;

-- When someone leaves or is archived, schedule a review a year on (never auto-deletes anything).
CREATE OR REPLACE FUNCTION public.schedule_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.review_on IS NULL
     AND ((NEW.archived AND NOT coalesce(OLD.archived, false)) OR (NEW.membership_status = 'left' AND OLD.membership_status IS DISTINCT FROM 'left')) THEN
    NEW.review_on := (current_date + interval '1 year')::date;
  END IF;
  IF NOT NEW.archived AND NEW.membership_status <> 'left' THEN
    NEW.review_on := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER people_schedule_review BEFORE UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.schedule_review();

-- ══ anonymous trustee summary (counts only, no names) ═════════════
CREATE FUNCTION public.trustee_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_admin() OR public.is_dsl()) THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN jsonb_build_object(
    'generated_on', current_date,
    'people_active',   (SELECT count(*) FROM public.people WHERE NOT archived AND membership_status <> 'left'),
    'members',         (SELECT count(*) FROM public.people WHERE NOT archived AND membership_status IN ('member', 'leader')),
    'not_members',     (SELECT count(*) FROM public.people WHERE NOT archived AND membership_status IN ('attendee', 'visitor', 'external')),
    'left',            (SELECT count(*) FROM public.people WHERE membership_status = 'left'),
    'under_18',        (SELECT count(*) FROM public.people WHERE NOT archived AND date_of_birth > (current_date - interval '18 years')),
    'concerns_total',  (SELECT count(*) FROM public.safeguarding_concerns),
    'concerns_open',   (SELECT count(*) FROM public.safeguarding_concerns WHERE status <> 'closed'),
    'concerns_last_12m', (SELECT count(*) FROM public.safeguarding_concerns WHERE created_at > now() - interval '12 months'),
    'concerns_restricted', (SELECT count(*) FROM public.safeguarding_concerns WHERE restricted),
    'concerns_by_category', coalesce((SELECT jsonb_object_agg(c, n) FROM (
        SELECT coalesce(category, 'Not stated') AS c, count(*) AS n FROM public.safeguarding_concerns GROUP BY 1) x), '{}'::jsonb),
    'checks_expired',  (SELECT count(*) FROM public.person_checks WHERE expires_on < current_date),
    'checks_expiring_60d', (SELECT count(*) FROM public.person_checks WHERE expires_on BETWEEN current_date AND current_date + 60),
    'sar_open',        (SELECT count(*) FROM public.subject_access_requests WHERE status IN ('open', 'in_progress')),
    'sar_overdue',     (SELECT count(*) FROM public.subject_access_requests WHERE status IN ('open', 'in_progress') AND due_on < current_date),
    'reviews_due',     (SELECT count(*) FROM public.people WHERE review_on <= current_date)
  );
END $$;
REVOKE ALL ON FUNCTION public.trustee_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trustee_summary() TO authenticated;
