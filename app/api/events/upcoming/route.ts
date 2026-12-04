import { NextResponse } from 'next/server';
import { getUpcomingOccurrences } from '@/lib/events/data';
import { formatShortDate, formatTime } from '@/lib/events/time';

export const revalidate = 60;

// Compact feed of the next few public events, for the main website.
export async function GET() {
  const seen = new Set<string>();
  const next = (await getUpcomingOccurrences())
    .filter((o) => (seen.has(o.event.id) ? false : (seen.add(o.event.id), true)))
    .slice(0, 4)
    .map((o) => {
      const d = new Date(o.start);
      return {
        id: o.event.id,
        title: o.event.title,
        when: `${formatShortDate(d)} · ${formatTime(d)}`,
        location: o.event.location,
        href: o.event.recurrence === 'weekly' ? `/${o.event.id}?date=${encodeURIComponent(o.start)}` : `/${o.event.id}`,
      };
    });
  return NextResponse.json({ events: next });
}
