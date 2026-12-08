-- Security test for membership / restricted cases / viewer role.
-- Run AFTER the migration, in the same script, as one transaction. The final
-- RAISE EXCEPTION aborts it, so nothing is ever kept: results come back in
-- the error text.  Usage:  cat migration.sql tests/rls_round3.sql > /tmp/x.sql
-- then:  supabase db query --remote --yes -f /tmp/x.sql

CREATE FUNCTION pg_temp.act_as(p_uid uuid, p_aal text DEFAULT 'aal2') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$;

DO $test$
DECLARE
  a uuid := gen_random_uuid();   -- admin (not a safeguarding lead)
  b uuid := gen_random_uuid();   -- ordinary team member (raises the cases)
  c uuid := gen_random_uuid();   -- team member + safeguarding lead
  v uuid := gen_random_uuid();   -- read-only viewer
  pn uuid := gen_random_uuid();  -- still pending
  pers uuid := gen_random_uuid();
  con_open uuid := gen_random_uuid();
  con_res uuid := gen_random_uuid();
  n int; t boolean; r text[] := '{}'; failed int := 0;
BEGIN
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (a, 'a@t.test', 'authenticated', 'authenticated'), (b, 'b@t.test', 'authenticated', 'authenticated'),
    (c, 'c@t.test', 'authenticated', 'authenticated'), (v, 'v@t.test', 'authenticated', 'authenticated'),
    (pn, 'p@t.test', 'authenticated', 'authenticated');
  UPDATE public.team_members SET role = 'admin' WHERE user_id = a;
  UPDATE public.team_members SET role = 'member' WHERE user_id = b;
  UPDATE public.team_members SET role = 'member', is_dsl = true WHERE user_id = c;
  UPDATE public.team_members SET role = 'viewer' WHERE user_id = v;

  INSERT INTO public.people (id, first_name, membership_status) VALUES (pers, 'Test', 'visitor');
  INSERT INTO public.pastoral_notes (person_id, body, author_id, author_name) VALUES (pers, 'a note', b, 'B');
  INSERT INTO public.safeguarding_concerns (id, person_id, title, description, created_by, created_by_name, restricted)
    VALUES (con_open, pers, 'open case', 'secret-open', b, 'B', false),
           (con_res,  pers, 'restricted case', 'secret-restricted', b, 'B', true);
  INSERT INTO public.safeguarding_entries (concern_id, body, author_id, author_name) VALUES (con_res, 'entry', b, 'B');
  INSERT INTO public.case_files (person_id, concern_id, title, storage_path, file_name, uploaded_by, uploaded_by_name)
    VALUES (pers, con_res, 'f', 'x/restricted.png', 'restricted.png', b, 'B');
  INSERT INTO public.concern_links (concern_id, related_concern_id, added_by, added_by_name) VALUES (con_open, con_res, b, 'B');
  INSERT INTO storage.objects (bucket_id, name) VALUES ('pastoral-files', 'x/restricted.png');

  -- ── ordinary member who raised both cases ──
  PERFORM pg_temp.act_as(b);
  SELECT count(*) INTO n FROM public.safeguarding_concerns WHERE person_id = pers; r := r || format('%s: creator sees both cases (%s)', CASE WHEN n = 2 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;

  -- ── admin who is NOT a safeguarding lead ──
  PERFORM pg_temp.act_as(a);
  SELECT count(*) INTO n FROM public.safeguarding_concerns WHERE person_id = pers; r := r || format('%s: admin (not lead) sees only the unrestricted case (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.safeguarding_entries WHERE concern_id IN (con_open, con_res); r := r || format('%s: admin cannot read entries of a restricted case (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.case_files WHERE person_id = pers; r := r || format('%s: admin cannot see restricted case files (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.concern_links WHERE concern_id IN (con_open, con_res); r := r || format('%s: link to a restricted case is hidden (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.open_concern_person_ids() x WHERE x = pers; r := r || format('%s: admin still sees that the person has an open concern (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT public.can_see_file_object('x/restricted.png') INTO t; r := r || format('%s: admin cannot open restricted file object', CASE WHEN NOT t THEN 'PASS' ELSE 'FAIL' END);
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'pastoral-files' AND name = 'x/restricted.png'; r := r || format('%s: storage policy hides restricted object (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT public.can_see_file_object('x/new-upload.png') INTO t; r := r || format('%s: a brand-new upload is allowed to complete', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  BEGIN UPDATE public.safeguarding_concerns SET restricted = true WHERE id = con_open; r := array_append(r, 'FAIL: non-lead, non-creator changed restriction');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: only a lead or the creator can change restriction'); END;
  BEGIN UPDATE public.team_members SET is_dsl = true WHERE user_id = a; GET DIAGNOSTICS n = ROW_COUNT; r := r || format('%s: admin can set the lead flag', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END);
  EXCEPTION WHEN others THEN r := array_append(r, 'FAIL: admin could not set the lead flag'); END;
  RESET ROLE;
  UPDATE public.team_members SET is_dsl = false WHERE user_id = a;

  -- ── safeguarding lead ──
  PERFORM pg_temp.act_as(c);
  SELECT count(*) INTO n FROM public.safeguarding_concerns WHERE person_id = pers; r := r || format('%s: lead sees both cases (%s)', CASE WHEN n = 2 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.concern_links WHERE concern_id IN (con_open, con_res); r := r || format('%s: lead sees the link (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT public.can_see_file_object('x/restricted.png') INTO t; r := r || format('%s: lead can open restricted file', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  UPDATE public.safeguarding_concerns SET restricted = false WHERE id = con_res; GET DIAGNOSTICS n = ROW_COUNT; r := r || format('%s: lead can lift a restriction', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END);
  UPDATE public.safeguarding_concerns SET restricted = true WHERE id = con_res;
  RESET ROLE;

  -- ── linking a leader to a restricted case gives them access ──
  INSERT INTO public.concern_leaders (concern_id, team_user_id, name, role, added_by, added_by_name) VALUES (con_res, a, 'A', 'involved', b, 'B');
  PERFORM pg_temp.act_as(a);
  SELECT count(*) INTO n FROM public.safeguarding_concerns WHERE person_id = pers; r := r || format('%s: a linked leader can now see the restricted case (%s)', CASE WHEN n = 2 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;
  DELETE FROM public.concern_leaders WHERE concern_id = con_res AND team_user_id = a;

  -- ── read-only viewer ──
  PERFORM pg_temp.act_as(v);
  SELECT count(*) INTO n FROM public.people WHERE id = pers; r := r || format('%s: viewer can read people (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.pastoral_notes WHERE person_id = pers; r := r || format('%s: viewer can read notes (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.safeguarding_concerns WHERE person_id = pers; r := r || format('%s: viewer sees no concerns (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.case_files WHERE person_id = pers; r := r || format('%s: viewer sees no files (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.open_concern_person_ids() x WHERE x = pers; r := r || format('%s: viewer sees the "concern on file" marker (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  BEGIN INSERT INTO public.people (first_name) VALUES ('nope'); r := array_append(r, 'FAIL: viewer added a person');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: viewer cannot add people'); END;
  BEGIN INSERT INTO public.pastoral_notes (person_id, body) VALUES (pers, 'nope'); r := array_append(r, 'FAIL: viewer wrote a note');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: viewer cannot write notes'); END;
  BEGIN UPDATE public.people SET first_name = 'x' WHERE id = pers; GET DIAGNOSTICS n = ROW_COUNT; r := r || format('%s: viewer cannot edit people (%s rows)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: viewer cannot edit people'); END;
  RESET ROLE;

  -- ── identity gates ──
  PERFORM pg_temp.act_as(b, 'aal1');
  SELECT count(*) INTO n FROM public.people; r := r || format('%s: password-only (aal1) session reads nothing (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;
  PERFORM pg_temp.act_as(pn);
  SELECT count(*) INTO n FROM public.people; r := r || format('%s: unapproved account reads nothing (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT count(*) INTO n FROM public.policies; r := r || format('%s: unapproved account reads no policies (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;
  SET LOCAL ROLE anon;
  SELECT count(*) INTO n FROM public.people; r := r || format('%s: anonymous reads nothing (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;

  -- ── privilege escalation ──
  PERFORM pg_temp.act_as(b);
  BEGIN UPDATE public.team_members SET role = 'admin' WHERE user_id = b; r := array_append(r, 'FAIL: member promoted themselves');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: a member cannot promote themselves'); END;
  BEGIN UPDATE public.team_members SET is_dsl = true WHERE user_id = b; r := array_append(r, 'FAIL: member made themselves a safeguarding lead');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: a member cannot make themselves a safeguarding lead'); END;
  BEGIN UPDATE public.safeguarding_concerns SET description = 'tampered' WHERE id = con_open; r := array_append(r, 'FAIL: original account edited');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: original account is fixed'); END;
  BEGIN DELETE FROM public.safeguarding_concerns WHERE id = con_open; GET DIAGNOSTICS n = ROW_COUNT; r := r || format('%s: concerns cannot be deleted (%s rows)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: concerns cannot be deleted'); END;
  RESET ROLE;

  -- ── membership history + left date ──
  PERFORM pg_temp.act_as(b);
  UPDATE public.people SET membership_status = 'left', status_note = 'moved away', left_reason = 'Moved away' WHERE id = pers;
  RESET ROLE;
  SELECT count(*) INTO n FROM public.membership_history WHERE person_id = pers AND from_status = 'visitor' AND to_status = 'left' AND note = 'moved away';
  r := r || format('%s: leaving is recorded in the membership history (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  SELECT (left_on = current_date AND status_note IS NULL) INTO t FROM public.people WHERE id = pers; r := r || format('%s: left date set, transient note cleared', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  UPDATE public.people SET membership_status = 'member' WHERE id = pers;
  SELECT (left_on IS NULL AND left_reason IS NULL) INTO t FROM public.people WHERE id = pers; r := r || format('%s: returning clears the left date', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  BEGIN UPDATE public.people SET membership_status = 'nonsense' WHERE id = pers; r := array_append(r, 'FAIL: invalid status accepted');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: invalid membership status rejected'); END;

  -- ── audit log never holds safeguarding text ──
  SELECT count(*) INTO n FROM public.audit_log WHERE person_id = pers AND table_name IN ('safeguarding_concerns', 'safeguarding_entries', 'concern_leaders') AND changes::text ~ '(secret-|tampered|"from")';
  r := r || format('%s: audit log holds no safeguarding content (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);

  SELECT count(*) INTO failed FROM unnest(r) x WHERE x LIKE 'FAIL%';
  RAISE EXCEPTION E'RESULTS: % failed of % checks\n%', failed, array_length(r, 1), array_to_string(ARRAY(SELECT x FROM unnest(r) x WHERE x LIKE 'FAIL%'), E'\n');
END
$test$;
