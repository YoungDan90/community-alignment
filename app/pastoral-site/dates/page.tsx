'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { daysUntil, displayName, fmtDate, fmtTime, nextOccurrence, relativeDay, todayKey } from '@/lib/pastoral/format';
import { DATE_KINDS, PERSON_COLUMNS, type DateKind, type Person, type SignificantDate } from '@/lib/pastoral/types';
import { DateForm, kindLabel } from '@/components/pastoral/DatesPanel';
import { Sheet } from '@/components/pastoral/bits';
import { usePastoral } from '@/components/pastoral/PastoralGate';

type Range = '30' | '90' | 'all' | 'past';
const RANGES: { id: Range; label: string }[] = [
  { id: '30', label: 'Next 30 days' },
  { id: '90', label: 'Next 3 months' },
  { id: 'all', label: 'All upcoming' },
  { id: 'past', label: 'Past' },
];

export default function DatesPage() {
  const { canWrite } = usePastoral();
  const [dates, setDates] = useState<SignificantDate[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<Range>('30');
  const [kind, setKind] = useState<DateKind | ''>('');
  const [adding, setAdding] = useState(false);

  const load = async () => {
    const sb = pastoral();
    const [d, p] = await Promise.all([
      sb.from('significant_dates').select('*'),
      sb.from('people').select(PERSON_COLUMNS).order('first_name'),
    ]);
    setDates((d.data as SignificantDate[]) ?? []);
    setPeople((p.data as Person[]) ?? []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const today = todayKey();
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const rows = useMemo(() => {
    const out = dates
      .filter((d) => !kind || d.kind === kind)
      .map((d) => {
        const next = nextOccurrence(d.event_date, d.repeats_yearly, today);
        return { d, when: next ?? d.event_date, upcoming: !!next };
      })
      .filter((r) => {
        if (range === 'past') return !r.upcoming;
        if (!r.upcoming) return false;
        return range === 'all' || daysUntil(r.when, today) <= Number(range);
      });
    return out.sort((a, b) => (range === 'past' ? b.when.localeCompare(a.when) : a.when.localeCompare(b.when)));
  }, [dates, kind, range, today]);

  return (
    <div className="pf-page">
      <div className="pp-head-row">
        <div>
          <p className="pf-eyebrow">Dates</p>
          <h1 className="pf-title">Significant dates</h1>
          <p className="pf-sub">Court hearings, hospital stays, bereavements and anniversaries — so no one is forgotten on a hard day.</p>
        </div>
        {canWrite && <button className="pf-btn pf-btn--sm" onClick={() => setAdding(true)}>+ Add a date</button>}
      </div>

      <div className="pf-tabs" role="group" aria-label="When" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {RANGES.map((r) => (
          <button key={r.id} className="pf-tabbtn" style={{ flexShrink: 0 }} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>
        ))}
      </div>
      <div style={{ marginBottom: 16, maxWidth: 260 }}>
        <label className="pf-label" htmlFor="dt-kind">Type</label>
        <select id="dt-kind" className="pf-input" value={kind} onChange={(e) => setKind(e.target.value as DateKind | '')}>
          <option value="">All types</option>
          {DATE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </div>

      {loading ? (
        [0, 1, 2].map((i) => <div key={i} className="pf-skel" style={{ height: 64, marginBottom: 8, borderRadius: 6 }} />)
      ) : rows.length === 0 ? (
        <div className="pf-empty"><span className="pf-empty-icon">◈</span>{dates.length === 0 ? 'No dates recorded yet.' : 'Nothing in this view.'}</div>
      ) : (
        <div className="pp-stack">
          {rows.map(({ d, when, upcoming }) => {
            const person = byId.get(d.person_id);
            const n = daysUntil(when, today);
            return (
              <Link key={d.id} href={`/people/${d.person_id}`} className="pp-person">
                <div className="pp-datebox" aria-hidden="true">
                  <b>{new Date(`${when}T12:00:00`).getDate()}</b>
                  <span>{new Date(`${when}T12:00:00`).toLocaleDateString('en-GB', { month: 'short' })}</span>
                </div>
                <div className="pp-person-main">
                  <p className="pp-person-name">{d.title}</p>
                  <p className="pp-person-sub">
                    {[person ? displayName(person) : 'Unknown', kindLabel(d.kind), d.event_time ? fmtTime(d.event_time) : null, d.repeats_yearly ? 'every year' : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className={`pp-badge ${upcoming && n <= 7 ? 'pp-badge--sg' : 'pp-badge--gold'}`}>{upcoming ? relativeDay(n) : fmtDate(when)}</span>
              </Link>
            );
          })}
        </div>
      )}

      {adding && (
        <Sheet title="Add a significant date" onClose={() => setAdding(false)}>
          <DateForm people={people.filter((p) => !p.archived)} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />
        </Sheet>
      )}
    </div>
  );
}
