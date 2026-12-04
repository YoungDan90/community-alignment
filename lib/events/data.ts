import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { addWeeksLondon } from './time';

export { EVENTS_SITE_URL } from './config';

export interface PublicEvent {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_at: string;
  end_at: string | null;
  recurrence: 'none' | 'weekly';
  recurrence_until: string | null;
  image_url: string | null;
  category: string | null;
  capacity: number | null;
  registration_open: boolean;
}

export interface Occurrence {
  event: PublicEvent;
  /** ISO timestamp — identifies the date of a weekly event. */
  start: string;
  end: string | null;
  placesLeft: number | null;
}

const EVENT_COLUMNS = 'id, title, description, location, start_at, end_at, recurrence, recurrence_until, image_url, category, capacity, registration_open';

// How far ahead weekly events are listed.
const WINDOW_WEEKS = 12;

// Anon key only: RLS limits this to events a pastor has marked public.
function publicClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );
}

export function occurrencesOf(event: PublicEvent, from = new Date()): { start: Date; end: Date | null }[] {
  const start = new Date(event.start_at);
  const durationMs = event.end_at ? new Date(event.end_at).getTime() - start.getTime() : 0;
  const endOf = (s: Date) => (durationMs ? new Date(s.getTime() + durationMs) : null);
  const isUpcoming = (s: Date) => (endOf(s) ?? s) >= from;

  if (event.recurrence === 'none') {
    return isUpcoming(start) ? [{ start, end: endOf(start) }] : [];
  }

  const windowEnd = new Date(from.getTime() + WINDOW_WEEKS * 7 * 86_400_000);
  const until = event.recurrence_until ? new Date(`${event.recurrence_until}T23:59:59Z`) : null;
  const out: { start: Date; end: Date | null }[] = [];
  for (let i = 0; i < 520; i++) {
    const s = addWeeksLondon(start, i);
    if (s > windowEnd || (until && s > until)) break;
    if (isUpcoming(s)) out.push({ start: s, end: endOf(s) });
  }
  return out;
}

async function placesTakenMap() {
  const { data, error } = await publicClient().rpc('public_event_places_taken');
  if (error) console.error('[events] places taken:', error.message);
  const map = new Map<string, number>();
  for (const row of (data as { event_id: string; occurrence_start: string; taken: number }[] | null) ?? []) {
    map.set(`${row.event_id}|${new Date(row.occurrence_start).toISOString()}`, Number(row.taken));
  }
  return map;
}

function toOccurrences(events: PublicEvent[], taken: Map<string, number>): Occurrence[] {
  return events
    .flatMap((event) =>
      occurrencesOf(event).map(({ start, end }) => {
        const iso = start.toISOString();
        const used = taken.get(`${event.id}|${iso}`) ?? 0;
        return {
          event,
          start: iso,
          end: end?.toISOString() ?? null,
          placesLeft: event.capacity == null ? null : Math.max(event.capacity - used, 0),
        };
      }),
    )
    .sort((a, b) => a.start.localeCompare(b.start));
}

export async function getUpcomingOccurrences(): Promise<Occurrence[]> {
  const [{ data, error }, taken] = await Promise.all([
    publicClient().from('events').select(EVENT_COLUMNS).eq('is_public', true).order('start_at'),
    placesTakenMap(),
  ]);
  if (error) {
    console.error('[events] list:', error.message);
    return [];
  }
  return toOccurrences((data as PublicEvent[]) ?? [], taken);
}

export async function getPublicEvent(id: string): Promise<{ event: PublicEvent; occurrences: Occurrence[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [{ data, error }, taken] = await Promise.all([
    publicClient().from('events').select(EVENT_COLUMNS).eq('id', id).eq('is_public', true).maybeSingle(),
    placesTakenMap(),
  ]);
  if (error) console.error('[events] detail:', error.message);
  if (!data) return null;
  const event = data as PublicEvent;
  return { event, occurrences: toOccurrences([event], taken) };
}

export function mapsUrl(location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}
