'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Occurrence } from '@/lib/events/data';
import { formatLongDate, formatTimeRange, londonDateKey, londonWeekday } from '@/lib/events/time';
import { AvailabilityPill, EventCard, EventMedia, IconSearch, occurrenceHref } from './EventBits';

type When = 'any' | 'week' | 'weekend' | 'month';
const WHEN_TABS: { id: When; label: string }[] = [
  { id: 'any', label: 'All upcoming' },
  { id: 'week', label: 'This week' },
  { id: 'weekend', label: 'This weekend' },
  { id: 'month', label: 'This month' },
];

function addDaysToKey(key: string, days: number) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function matchesWhen(start: Date, when: When, now: Date) {
  if (when === 'any') return true;
  const key = londonDateKey(start);
  const today = londonDateKey(now);
  const endOfWeek = addDaysToKey(today, 7 - londonWeekday(now));
  if (when === 'week') return key <= endOfWeek;
  if (when === 'weekend') return key <= endOfWeek && londonWeekday(start) >= 6;
  return key.slice(0, 7) === today.slice(0, 7);
}

/** One card per event: its earliest occurrence that passes the filters. */
function firstPerEvent(list: Occurrence[]) {
  const seen = new Set<string>();
  return list.filter((o) => (seen.has(o.event.id) ? false : (seen.add(o.event.id), true)));
}

export default function EventsBrowser({ occurrences }: { occurrences: Occurrence[] }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [when, setWhen] = useState<When>('any');

  const categories = useMemo(
    () => Array.from(new Set(occurrences.map((o) => o.event.category).filter((c): c is string => !!c))).sort(),
    [occurrences],
  );

  const filtered = useMemo(() => {
    const now = new Date();
    const q = query.trim().toLowerCase();
    return firstPerEvent(
      occurrences.filter((o) => {
        if (category && o.event.category !== category) return false;
        if (!matchesWhen(new Date(o.start), when, now)) return false;
        if (!q) return true;
        const e = o.event;
        return [e.title, e.description, e.location, e.category].some((v) => v?.toLowerCase().includes(q));
      }),
    );
  }, [occurrences, query, category, when]);

  const filtering = !!query.trim() || !!category || when !== 'any';
  const spotlight = !filtering ? filtered[0] : undefined;
  const grid = spotlight ? filtered.slice(1) : filtered;
  const clear = () => { setQuery(''); setCategory(null); setWhen('any'); };

  return (
    <>
      <section className="ev-hero">
        <div className="ev-wrap">
          <p className="ev-eyebrow">Alignment Church · Southend-on-Sea</p>
          <h1>Gather <em>with us</em></h1>
          <p className="ev-hero-sub">
            Worship nights, prayer, teaching and community — find what&rsquo;s coming up and reserve your free place.
          </p>
          <form className="ev-search" role="search" onSubmit={(e) => e.preventDefault()}>
            <span className="ev-search-icon"><IconSearch /></span>
            <label htmlFor="ev-q">Search events</label>
            <input id="ev-q" type="search" placeholder="Search events" value={query} onChange={(e) => setQuery(e.target.value)} />
          </form>
          {categories.length > 0 && (
            <div className="ev-chips" role="group" aria-label="Category">
              <button type="button" className="ev-chip" aria-pressed={category === null} onClick={() => setCategory(null)}>All</button>
              {categories.map((c) => (
                <button key={c} type="button" className="ev-chip" aria-pressed={category === c} onClick={() => setCategory(category === c ? null : c)}>{c}</button>
              ))}
            </div>
          )}
        </div>
      </section>

      <main className="ev-main">
        <div className="ev-wrap">
          {spotlight && (
            <section className="ev-section" aria-labelledby="ev-next">
              <div className="ev-section-head">
                <div>
                  <p className="ev-section-kicker">Next up</p>
                  <h2 className="ev-section-title" id="ev-next">Don&rsquo;t miss it</h2>
                </div>
              </div>
              <Link href={occurrenceHref(spotlight)} className="ev-spotlight">
                <EventMedia src={spotlight.event.image_url} alt="" category={spotlight.event.category} date={new Date(spotlight.start)} />
                <div className="ev-spotlight-body">
                  <p className="ev-card-date">
                    {formatLongDate(new Date(spotlight.start))} · {formatTimeRange(new Date(spotlight.start), spotlight.end ? new Date(spotlight.end) : null)}
                  </p>
                  <h3 className="ev-spotlight-title">{spotlight.event.title}</h3>
                  {spotlight.event.location && <p className="ev-spotlight-meta">{spotlight.event.location}</p>}
                  <div><AvailabilityPill o={spotlight} /></div>
                  <span className="ev-btn">Reserve a free place</span>
                </div>
              </Link>
            </section>
          )}

          <section className="ev-section" aria-labelledby="ev-all">
            <div className="ev-section-head">
              <div>
                <p className="ev-section-kicker">{filtering ? `${filtered.length} ${filtered.length === 1 ? 'event' : 'events'}` : 'Coming up'}</p>
                <h2 className="ev-section-title" id="ev-all">{filtering ? 'Matching events' : 'More events'}</h2>
              </div>
              {filtering && <button type="button" className="ev-btn ev-btn--outline ev-btn--sm" onClick={clear}>Clear filters</button>}
            </div>
            <div className="ev-tabs" role="group" aria-label="When">
              {WHEN_TABS.map((t) => (
                <button key={t.id} type="button" className="ev-tab" aria-pressed={when === t.id} onClick={() => setWhen(t.id)}>{t.label}</button>
              ))}
            </div>

            {grid.length > 0 ? (
              <div className="ev-grid">
                {grid.map((o) => <EventCard key={`${o.event.id}|${o.start}`} o={o} />)}
              </div>
            ) : (
              <div className="ev-empty" style={{ marginTop: 22 }}>
                <h3>{occurrences.length === 0 ? 'New events coming soon' : filtering ? 'No events match' : 'That’s everything for now'}</h3>
                <p>
                  {occurrences.length === 0
                    ? 'Nothing is scheduled just yet — join us any Sunday at 2:00pm.'
                    : filtering ? 'Try a different search or date.' : 'Check back soon for more.'}
                </p>
                {filtering
                  ? <button type="button" className="ev-btn ev-btn--navy" onClick={clear}>Show all events</button>
                  : <a className="ev-btn ev-btn--navy" href="https://www.alignmentchurch.uk/#services">Sunday service details</a>}
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
