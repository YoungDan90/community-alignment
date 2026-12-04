'use client';

import { useEffect, useState } from 'react';
import { EVENTS_SITE_URL } from '@/lib/events/config';

interface Item { id: string; title: string; when: string; location: string | null; href: string }

/** Live "Upcoming Events" cards for the main website's Services section. */
export default function UpcomingEventsPreview() {
  const [items, setItems] = useState<Item[] | null>(null);

  useEffect(() => {
    fetch('/api/events/upcoming')
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .then((j) => setItems(j.events ?? []))
      .catch(() => setItems([]));
  }, []);

  if (items === null) {
    return <div className="events-grid" aria-busy="true" />;
  }

  if (items.length === 0) {
    return (
      <div className="events-grid">
        <a href={EVENTS_SITE_URL} className="event-card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="event-date">✦</div>
          <h4>See what&rsquo;s coming up</h4>
          <p>Prayer nights, outreach and special gatherings — all on our events page.</p>
        </a>
      </div>
    );
  }

  return (
    <div className="events-grid">
      {items.map((e) => (
        <a key={e.id} href={`${EVENTS_SITE_URL}${e.href}`} className="event-card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="event-date" style={{ fontSize: '1.15rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{e.when}</div>
          <h4>{e.title}</h4>
          <p>{e.location ?? 'Alignment Church'} · Free — reserve your place</p>
        </a>
      ))}
    </div>
  );
}
