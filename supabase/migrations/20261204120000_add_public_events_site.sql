-- Public events site (events.alignmentchurch.uk).
--
-- Pastors choose per event whether it appears publicly (is_public).
-- Anyone can browse public events and reserve free places; everything
-- else about events stays members-only exactly as before.

-- ── events: public-site fields ─────────────────────────────────────
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS is_public         boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS image_url         text,
  ADD COLUMN IF NOT EXISTS category          text,
  ADD COLUMN IF NOT EXISTS capacity          integer CHECK (capacity IS NULL OR capacity > 0),
  ADD COLUMN IF NOT EXISTS registration_open boolean NOT NULL DEFAULT true;

CREATE POLICY "Anyone can read public events"
  ON public.events FOR SELECT
  TO anon, authenticated
  USING (is_public = true);

-- ── registrations ──────────────────────────────────────────────────
-- occurrence_start identifies which date of a weekly event someone is
-- coming to (equals events.start_at for one-off events).
CREATE TABLE IF NOT EXISTS public.event_registrations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id         uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  occurrence_start timestamptz NOT NULL,
  full_name        text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 120),
  email            text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  phone            text CHECK (phone IS NULL OR char_length(phone) <= 40),
  tickets          integer NOT NULL DEFAULT 1 CHECK (tickets BETWEEN 1 AND 10),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS event_registrations_one_per_email
  ON public.event_registrations (event_id, occurrence_start, lower(email));

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

-- No anon policies at all: the public can only register through
-- register_for_event() below, and can never read anyone's details.
CREATE POLICY "Pastor can read registrations"
  ON public.event_registrations FOR SELECT
  TO authenticated
  USING (get_my_roles() && ARRAY['pastor', 'admin']);

CREATE POLICY "Pastor can delete registrations"
  ON public.event_registrations FOR DELETE
  TO authenticated
  USING (get_my_roles() && ARRAY['pastor', 'admin']);

-- ── places taken per occurrence (counts only, no personal data) ────
CREATE OR REPLACE FUNCTION public.public_event_places_taken()
RETURNS TABLE (event_id uuid, occurrence_start timestamptz, taken bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.event_id, r.occurrence_start, sum(r.tickets)::bigint
  FROM public.event_registrations r
  JOIN public.events e ON e.id = r.event_id
  WHERE e.is_public
  GROUP BY r.event_id, r.occurrence_start;
$$;

GRANT EXECUTE ON FUNCTION public.public_event_places_taken() TO anon, authenticated;

-- ── register (atomic capacity check) ───────────────────────────────
CREATE OR REPLACE FUNCTION public.register_for_event(
  p_event_id         uuid,
  p_occurrence_start timestamptz,
  p_full_name        text,
  p_email            text,
  p_phone            text,
  p_tickets          integer
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ev       public.events%ROWTYPE;
  taken    bigint;
  occ_end  timestamptz;
BEGIN
  -- Row lock serialises concurrent registrations for the same event so
  -- the last places can't be double-booked.
  SELECT * INTO ev FROM public.events WHERE id = p_event_id FOR UPDATE;

  IF NOT FOUND OR NOT ev.is_public THEN
    RETURN json_build_object('ok', false, 'error', 'not_found');
  END IF;
  IF NOT ev.registration_open THEN
    RETURN json_build_object('ok', false, 'error', 'closed');
  END IF;

  -- The requested date must be a real occurrence of this event, compared
  -- on UK wall-clock time so weekly events stay valid across clock changes.
  IF ev.recurrence = 'none' THEN
    IF p_occurrence_start <> ev.start_at THEN
      RETURN json_build_object('ok', false, 'error', 'bad_date');
    END IF;
  ELSE
    IF (p_occurrence_start AT TIME ZONE 'Europe/London')::time <> (ev.start_at AT TIME ZONE 'Europe/London')::time
       OR extract(isodow FROM p_occurrence_start AT TIME ZONE 'Europe/London') <> extract(isodow FROM ev.start_at AT TIME ZONE 'Europe/London')
       OR p_occurrence_start < ev.start_at
       OR (ev.recurrence_until IS NOT NULL AND (p_occurrence_start AT TIME ZONE 'Europe/London')::date > ev.recurrence_until)
    THEN
      RETURN json_build_object('ok', false, 'error', 'bad_date');
    END IF;
  END IF;

  occ_end := p_occurrence_start + coalesce(ev.end_at - ev.start_at, interval '0');
  IF greatest(p_occurrence_start, occ_end) < now() THEN
    RETURN json_build_object('ok', false, 'error', 'ended');
  END IF;

  IF ev.capacity IS NOT NULL THEN
    SELECT coalesce(sum(tickets), 0) INTO taken
    FROM public.event_registrations
    WHERE event_id = p_event_id AND occurrence_start = p_occurrence_start;

    IF taken + p_tickets > ev.capacity THEN
      RETURN json_build_object('ok', false, 'error', 'full', 'places_left', greatest(ev.capacity - taken, 0));
    END IF;
  END IF;

  BEGIN
    INSERT INTO public.event_registrations (event_id, occurrence_start, full_name, email, phone, tickets)
    VALUES (p_event_id, p_occurrence_start, trim(p_full_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_tickets);
  EXCEPTION WHEN unique_violation THEN
    RETURN json_build_object('ok', false, 'error', 'already_registered');
  END;

  RETURN json_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_for_event(uuid, timestamptz, text, text, text, integer) TO anon, authenticated;

-- ── cover images ───────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('event-images', 'event-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Pastor can upload event images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'event-images' AND get_my_roles() && ARRAY['pastor', 'admin']);

CREATE POLICY "Pastor can update event images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'event-images' AND get_my_roles() && ARRAY['pastor', 'admin']);

CREATE POLICY "Pastor can delete event images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'event-images' AND get_my_roles() && ARRAY['pastor', 'admin']);
