DO $test$
DECLARE n int; r text[] := '{}'; failed int := 0; tu uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, aud, role) VALUES (tu, 'd@t.test', 'authenticated', 'authenticated');
  UPDATE public.team_members SET role = 'member' WHERE user_id = tu;
  INSERT INTO public.app_secrets VALUES ('digest', encode(sha256(convert_to('right-secret', 'utf8')), 'hex'));
  SET LOCAL ROLE anon;
  BEGIN PERFORM * FROM public.digest_due('wrong'); r := array_append(r, 'FAIL: wrong secret accepted'); EXCEPTION WHEN others THEN r := array_append(r, 'PASS: wrong secret rejected'); END;
  BEGIN PERFORM * FROM public.digest_due(NULL); r := array_append(r, 'FAIL: null secret accepted'); EXCEPTION WHEN others THEN r := array_append(r, 'PASS: null secret rejected'); END;
  SELECT count(*) INTO n FROM public.digest_due('right-secret') WHERE email = 'd@t.test'; r := array_append(r, CASE WHEN n = 1 THEN 'PASS: right secret returns the team member' ELSE 'FAIL: right secret returned nothing' END);
  BEGIN PERFORM * FROM public.app_secrets; GET DIAGNOSTICS n = ROW_COUNT; r := array_append(r, CASE WHEN n = 0 THEN 'PASS: anon sees no secrets' ELSE 'FAIL: anon reads secrets' END); EXCEPTION WHEN others THEN r := array_append(r, 'PASS: anon cannot read secrets'); END;
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM * FROM public.app_secrets; GET DIAGNOSTICS n = ROW_COUNT; r := array_append(r, CASE WHEN n = 0 THEN 'PASS: signed-in user sees no secrets' ELSE 'FAIL: user reads secrets' END); EXCEPTION WHEN others THEN r := array_append(r, 'PASS: user cannot read secrets'); END;
  RESET ROLE;
  SELECT count(*) INTO failed FROM unnest(r) x WHERE x LIKE 'FAIL%';
  RAISE EXCEPTION E'RESULTS: % failed of % checks\n%', failed, array_length(r, 1), array_to_string(ARRAY(SELECT x FROM unnest(r) x WHERE x LIKE 'FAIL%'), E'\n');
END $test$;
