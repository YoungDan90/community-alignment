-- Security test for checks / subject access requests / retention / trustee summary.
-- Usage: cat migration.sql tests/rls_round4.sql > x.sql; supabase db query --remote --yes -f x.sql (always rolls back)
CREATE FUNCTION pg_temp.act_as(p_uid uuid, p_aal text DEFAULT 'aal2') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $$;

DO $test$
DECLARE
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); v uuid := gen_random_uuid();
  pers uuid := gen_random_uuid(); chk uuid; sar uuid;
  n int; t boolean; j jsonb; r text[] := '{}'; failed int := 0;
BEGIN
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (a, 'a@t.test', 'authenticated', 'authenticated'), (b, 'b@t.test', 'authenticated', 'authenticated'),
    (c, 'c@t.test', 'authenticated', 'authenticated'), (v, 'v@t.test', 'authenticated', 'authenticated');
  UPDATE public.team_members SET role = 'admin' WHERE user_id = a;
  UPDATE public.team_members SET role = 'member' WHERE user_id = b;
  UPDATE public.team_members SET role = 'member', is_dsl = true WHERE user_id = c;
  UPDATE public.team_members SET role = 'viewer' WHERE user_id = v;
  INSERT INTO public.people (id, first_name, membership_status) VALUES (pers, 'Test', 'member');

  -- team member adds a check
  PERFORM pg_temp.act_as(b);
  INSERT INTO public.person_checks (person_id, kind, title, expires_on) VALUES (pers, 'dbs', 'Enhanced DBS', current_date - 1) RETURNING id INTO chk;
  r := array_append(r, 'PASS: team member can record a DBS check');
  BEGIN UPDATE public.person_checks SET title = 'x' WHERE id = chk; GET DIAGNOSTICS n = ROW_COUNT; r := r || format('%s: team member can edit a check', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END);
  EXCEPTION WHEN others THEN r := array_append(r, 'FAIL: edit check errored'); END;
  DELETE FROM public.person_checks WHERE id = chk; GET DIAGNOSTICS n = ROW_COUNT; r := r || format('%s: ordinary member cannot delete a check (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;

  -- viewer: read yes, write no
  PERFORM pg_temp.act_as(v);
  SELECT count(*) INTO n FROM public.person_checks WHERE person_id = pers; r := r || format('%s: viewer can read checks (%s)', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END, n);
  BEGIN INSERT INTO public.person_checks (person_id, kind, title) VALUES (pers, 'training', 'x'); r := array_append(r, 'FAIL: viewer inserted a check');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: viewer cannot add a check'); END;
  RESET ROLE;

  -- aal1 / anon
  PERFORM pg_temp.act_as(b, 'aal1');
  SELECT count(*) INTO n FROM public.person_checks; r := r || format('%s: no MFA sees no checks (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SET LOCAL ROLE anon;
  BEGIN SELECT count(*) INTO n FROM public.person_checks; r := array_append(r, CASE WHEN n = 0 THEN 'PASS: anon sees no checks' ELSE 'FAIL: anon sees checks' END);
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: anon cannot query checks'); END;
  BEGIN PERFORM public.trustee_summary(); r := array_append(r, 'FAIL: anon ran trustee_summary');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: anon cannot run trustee summary'); END;
  RESET ROLE;

  -- subject access requests: admin/DSL only
  PERFORM pg_temp.act_as(b);
  BEGIN INSERT INTO public.subject_access_requests (requester) VALUES ('Someone'); r := array_append(r, 'FAIL: ordinary member logged a SAR');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: ordinary member cannot log a SAR'); END;
  RESET ROLE;
  PERFORM pg_temp.act_as(c);
  INSERT INTO public.subject_access_requests (requester, person_id) VALUES ('Test person', pers) RETURNING id INTO sar;
  r := array_append(r, 'PASS: safeguarding lead can log a SAR');
  SELECT (due_on = (received_on + interval '1 month')::date) INTO t FROM public.subject_access_requests WHERE id = sar; r := r || format('%s: due date is one month', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  RESET ROLE;
  PERFORM pg_temp.act_as(b);
  SELECT count(*) INTO n FROM public.subject_access_requests; r := r || format('%s: ordinary member cannot read SARs (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  BEGIN PERFORM public.trustee_summary(); r := array_append(r, 'FAIL: ordinary member ran trustee summary');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: ordinary member cannot run trustee summary'); END;
  RESET ROLE;
  PERFORM pg_temp.act_as(v);
  SELECT count(*) INTO n FROM public.subject_access_requests; r := r || format('%s: viewer cannot read SARs (%s)', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END, n);
  RESET ROLE;

  -- trustee summary: counts only
  PERFORM pg_temp.act_as(a);
  j := public.trustee_summary();
  r := r || format('%s: admin gets summary', CASE WHEN (j ->> 'members')::int >= 1 THEN 'PASS' ELSE 'FAIL' END);
  r := r || format('%s: summary has no names', CASE WHEN j::text !~ 'Test' THEN 'PASS' ELSE 'FAIL' END);
  RESET ROLE;

  -- retention review scheduling
  PERFORM pg_temp.act_as(b);
  UPDATE public.people SET membership_status = 'left' WHERE id = pers;
  RESET ROLE;
  SELECT (review_on = (current_date + interval '1 year')::date) INTO t FROM public.people WHERE id = pers; r := r || format('%s: leaving schedules a review in a year', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  UPDATE public.people SET membership_status = 'member' WHERE id = pers;
  SELECT (review_on IS NULL) INTO t FROM public.people WHERE id = pers; r := r || format('%s: returning clears the review', CASE WHEN t THEN 'PASS' ELSE 'FAIL' END);
  BEGIN DELETE FROM public.people WHERE id = pers; r := array_append(r, 'FAIL: person with a check deletable');
  EXCEPTION WHEN others THEN r := array_append(r, 'PASS: person with records cannot be deleted'); END;

  SELECT count(*) INTO failed FROM unnest(r) x WHERE x LIKE 'FAIL%';
  RAISE EXCEPTION E'RESULTS: % failed of % checks\n%', failed, array_length(r, 1), array_to_string(ARRAY(SELECT x FROM unnest(r) x WHERE x LIKE 'FAIL%'), E'\n');
END
$test$;
