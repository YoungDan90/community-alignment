import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublicEvent, mapsUrl } from '@/lib/events/data';
import { formatLongDate, formatShortDate, formatTime, formatTimeRange } from '@/lib/events/time';
import { EventMedia, IconCalendar, IconPin, IconTicket } from '@/components/events-site/EventBits';
import ReserveForm from '@/components/events-site/ReserveForm';

// Places remaining must be live, not cached.
export const dynamic = 'force-dynamic';

interface Props {
  params: { id: string };
  searchParams: { date?: string };
}

const summarise = (text: string | null) =>
  text ? (text.length > 160 ? `${text.slice(0, 157).trimEnd()}…` : text) : 'An event at Alignment Church, Southend-on-Sea.';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await getPublicEvent(params.id);
  if (!found) return { title: 'Event not found' };
  const { event } = found;
  return {
    title: event.title,
    description: summarise(event.description),
    alternates: { canonical: `/${event.id}` },
    openGraph: {
      title: event.title,
      description: summarise(event.description),
      images: event.image_url ? [{ url: event.image_url }] : undefined,
    },
  };
}

export default async function EventPage({ params, searchParams }: Props) {
  const found = await getPublicEvent(params.id);
  if (!found) notFound();
  const { event, occurrences } = found;

  const selected = occurrences.find((o) => o.start === searchParams.date) ?? occurrences[0];
  const start = selected ? new Date(selected.start) : new Date(event.start_at);
  const end = selected ? (selected.end ? new Date(selected.end) : null) : event.end_at ? new Date(event.end_at) : null;
  const icsHref = `/api/events/${event.id}/ics?date=${encodeURIComponent(start.toISOString())}`;

  return (
    <main className="ev-main">
      <div className="ev-wrap">
        <Link href="/" className="ev-back">← All events</Link>
        <EventMedia src={event.image_url} alt={event.title} category={event.category} className="ev-detail-media" />

        <div className="ev-detail">
          <div>
            <p className="ev-card-date">{formatLongDate(start)}</p>
            <h1 className="ev-detail-title">{event.title}</h1>
            {event.category && <p className="ev-detail-lede">{event.category} · Alignment Church</p>}

            <ul className="ev-facts">
              <li className="ev-fact">
                <span className="ev-fact-icon"><IconCalendar /></span>
                <div>
                  <p className="ev-fact-label">{formatLongDate(start)}</p>
                  <p className="ev-fact-text">
                    {formatTimeRange(start, end)} UK time
                    {event.recurrence === 'weekly' && ' · repeats every week'}
                  </p>
                  <p className="ev-fact-text"><a href={icsHref}>Add to calendar</a></p>
                </div>
              </li>
              {event.location && (
                <li className="ev-fact">
                  <span className="ev-fact-icon"><IconPin /></span>
                  <div>
                    <p className="ev-fact-label">{event.location}</p>
                    <p className="ev-fact-text"><a href={mapsUrl(event.location)} target="_blank" rel="noopener noreferrer">Get directions</a></p>
                  </div>
                </li>
              )}
              <li className="ev-fact">
                <span className="ev-fact-icon"><IconTicket /></span>
                <div>
                  <p className="ev-fact-label">Free</p>
                  <p className="ev-fact-text">
                    {event.capacity ? 'Places are limited — reserve yours so we can welcome you.' : 'Everyone is welcome. Reserving helps us plan.'}
                  </p>
                </div>
              </li>
            </ul>

            {event.description && (
              <>
                <h2 className="ev-prose-title">About this event</h2>
                <p className="ev-prose">{event.description}</p>
              </>
            )}

            {occurrences.length > 1 && (
              <>
                <h2 className="ev-prose-title">Other dates</h2>
                <div className="ev-dates">
                  {occurrences.slice(0, 12).map((o) => {
                    const d = new Date(o.start);
                    return (
                      <Link
                        key={o.start}
                        href={`/${event.id}?date=${encodeURIComponent(o.start)}`}
                        className="ev-date-link"
                        aria-current={o.start === selected?.start ? 'date' : undefined}
                        scroll={false}
                      >
                        {formatShortDate(d)}
                        <small>{formatTime(d)}{o.placesLeft === 0 ? ' · full' : ''}</small>
                      </Link>
                    );
                  })}
                </div>
              </>
            )}

            <h2 className="ev-prose-title">Organised by</h2>
            <div className="ev-organiser">
              <span className="ev-organiser-mark" aria-hidden="true">AC</span>
              <div>
                <p className="ev-fact-label">Alignment Church</p>
                <p className="ev-fact-text">
                  A Spirit-led church in Southend-on-Sea. <a href="https://www.alignmentchurch.uk" style={{ color: 'var(--ev-gold-ink)' }}>Visit our website</a>
                </p>
              </div>
            </div>
          </div>

          <aside id="reserve" className="ev-ticket" aria-label="Reserve a place">
            {selected ? (
              <ReserveForm
                key={selected.start}
                eventId={event.id}
                occurrenceStart={selected.start}
                placesLeft={selected.placesLeft}
                registrationOpen={event.registration_open}
                title={event.title}
                whenLabel={`${formatLongDate(start)} · ${formatTime(start)}`}
                icsHref={icsHref}
              />
            ) : (
              <>
                <p className="ev-ticket-price">This event has ended</p>
                <p className="ev-ticket-sub">Take a look at what&rsquo;s coming up next.</p>
                <Link href="/" className="ev-btn ev-btn--block">See upcoming events</Link>
              </>
            )}
          </aside>
        </div>
      </div>

      {selected && event.registration_open && selected.placesLeft !== 0 && (
        <div className="ev-mobilebar">
          <p><b>Free</b><br />{formatShortDate(start)} · {formatTime(start)}</p>
          <a href="#reserve" className="ev-btn ev-btn--sm">Reserve</a>
        </div>
      )}
    </main>
  );
}
