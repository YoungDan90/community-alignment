-- Daily counts-only digest. A scheduled job calls digest_due() with a secret
-- (only its hash is stored here); it returns who to email and plain numbers —
-- never names or case details.
CREATE TABLE public.app_secrets (
  name text PRIMARY KEY,
  hash text NOT NULL
);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;  -- no policies: unreadable via the API
REVOKE ALL ON public.app_secrets FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.digest_due(p_secret text)
RETURNS TABLE (email text, display_name text, followups_due int, followups_week int, dates_week int, checks_attention int, sar_overdue int)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_secrets s
                 WHERE s.name = 'digest' AND s.hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'utf8')), 'hex')) THEN
    RAISE EXCEPTION 'not authorised';
  END IF;
  RETURN QUERY
  SELECT t.email, t.display_name,
    (SELECT count(*)::int FROM public.pastoral_notes n
      WHERE coalesce(n.assigned_to, n.author_id) = t.user_id AND NOT n.follow_up_done AND n.follow_up_on <= current_date),
    (SELECT count(*)::int FROM public.pastoral_notes n
      WHERE coalesce(n.assigned_to, n.author_id) = t.user_id AND NOT n.follow_up_done AND n.follow_up_on > current_date AND n.follow_up_on <= current_date + 7),
    (SELECT count(*)::int FROM (
        SELECT CASE WHEN d.repeats_yearly THEN
                 CASE WHEN (d.event_date + make_interval(years => extract(year FROM current_date)::int - extract(year FROM d.event_date)::int))::date < current_date
                      THEN (d.event_date + make_interval(years => extract(year FROM current_date)::int - extract(year FROM d.event_date)::int + 1))::date
                      ELSE (d.event_date + make_interval(years => extract(year FROM current_date)::int - extract(year FROM d.event_date)::int))::date END
               ELSE d.event_date END AS nxt
        FROM public.significant_dates d) x
      WHERE x.nxt BETWEEN current_date AND current_date + 7),
    CASE WHEN t.role = 'admin' THEN (SELECT count(*)::int FROM public.person_checks c WHERE c.expires_on <= current_date + 60) ELSE 0 END,
    CASE WHEN t.role = 'admin' OR t.is_dsl THEN (SELECT count(*)::int FROM public.subject_access_requests r WHERE r.status IN ('open', 'in_progress') AND r.due_on < current_date + 7) ELSE 0 END
  FROM public.team_members t
  WHERE t.role IN ('member', 'admin');
END $$;
REVOKE ALL ON FUNCTION public.digest_due(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.digest_due(text) TO anon, authenticated;
