import Link from 'next/link';
import type { Occurrence } from '@/lib/events/data';
import { formatDay, formatMonth, formatShortDate, formatTime } from '@/lib/events/time';

const iconProps = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export const IconCalendar = () => (
  <svg {...iconProps}><rect x="3.5" y="5" width="17" height="15" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></svg>
);
export const IconPin = ({ size = 18 }: { size?: number }) => (
  <svg {...iconProps} width={size} height={size}><path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" /><circle cx="12" cy="9.8" r="2.3" /></svg>
);
export const IconTicket = () => (
  <svg {...iconProps}><path d="M3.5 7.5h17v3a2 2 0 0 0 0 3v3h-17v-3a2 2 0 0 0 0-3z" /><path d="M14 7.5v9" strokeDasharray="1.5 2" /></svg>
);
export const IconSearch = () => (
  <svg {...iconProps}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
);
export const IconCheck = () => (
  <svg {...iconProps} width={26} height={26} strokeWidth={2}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

/** "/<id>" or "/<id>?date=…" for a specific date of a weekly event. */
export function occurrenceHref(o: Occurrence) {
  return o.event.recurrence === 'weekly' ? `/${o.event.id}?date=${encodeURIComponent(o.start)}` : `/${o.event.id}`;
}

export function EventMedia({ src, alt, category, date, className = '' }: { src: string | null; alt: string; category: string | null; date?: Date; className?: string }) {
  return (
    <div className={`ev-media ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" />
      ) : (
        <div className="ev-media-ph" aria-hidden="true">
          <span className="ev-media-ph-mark">AC</span>
          <span className="ev-media-ph-cat">{category ?? 'Alignment Church'}</span>
        </div>
      )}
      {date && (
        <div className="ev-datebadge" aria-hidden="true">
          <b>{formatDay(date)}</b>
          <span>{formatMonth(date)}</span>
        </div>
      )}
    </div>
  );
}

export function AvailabilityPill({ o }: { o: Occurrence }) {
  if (!o.event.registration_open) return <span className="ev-pill">Registration closed</span>;
  if (o.placesLeft === 0) return <span className="ev-pill ev-pill--full">Fully booked</span>;
  if (o.placesLeft !== null && o.placesLeft <= 10) return <span className="ev-pill ev-pill--warn">{o.placesLeft} {o.placesLeft === 1 ? 'place' : 'places'} left</span>;
  if (o.event.recurrence === 'weekly') return <span className="ev-pill">Every week</span>;
  return null;
}

export function EventCard({ o }: { o: Occurrence }) {
  const start = new Date(o.start);
  return (
    <Link href={occurrenceHref(o)} className="ev-card">
      <EventMedia src={o.event.image_url} alt="" category={o.event.category} date={start} />
      <div className="ev-card-body">
        <p className="ev-card-date">{formatShortDate(start)} · {formatTime(start)}</p>
        <h3 className="ev-card-title">{o.event.title}</h3>
        {o.event.location && <p className="ev-card-loc"><IconPin size={15} />{o.event.location}</p>}
        <div className="ev-card-foot">
          <span className="ev-price">Free</span>
          <AvailabilityPill o={o} />
        </div>
      </div>
    </Link>
  );
}
