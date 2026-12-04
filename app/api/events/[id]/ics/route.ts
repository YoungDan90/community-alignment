import { NextRequest, NextResponse } from 'next/server';
import { getPublicEvent, EVENTS_SITE_URL } from '@/lib/events/data';

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const found = await getPublicEvent(params.id);
  if (!found) return new NextResponse('Event not found', { status: 404 });
  const { event, occurrences } = found;

  const requested = request.nextUrl.searchParams.get('date');
  const occ = occurrences.find((o) => o.start === requested) ?? occurrences[0];
  const start = new Date(occ?.start ?? event.start_at);
  const end = occ?.end ? new Date(occ.end) : event.end_at && !occ ? new Date(event.end_at) : new Date(start.getTime() + 90 * 60_000);
  const url = `${EVENTS_SITE_URL}/${event.id}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Alignment Church//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}-${icsDate(start)}@events.alignmentchurch.uk`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(event.title)}`,
    `DESCRIPTION:${icsText(`${event.description ? `${event.description}\n\n` : ''}${url}`)}`,
    event.location ? `LOCATION:${icsText(event.location)}` : null,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const filename = event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
  return new NextResponse(lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}.ics"`,
    },
  });
}
