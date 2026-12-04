'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { displayName, fmtDate } from '@/lib/pastoral/format';
import { CONCERN_STATUSES, PERSON_COLUMNS, type Concern, type ConcernStatus, type Person } from '@/lib/pastoral/types';
import { ConcernForm, Sheet } from '@/components/pastoral/bits';

type ConcernWithPerson = Concern & { people: Pick<Person, 'first_name' | 'last_name' | 'preferred_name'> | null };
type Filter = 'active' | ConcernStatus | 'all';

export default function SafeguardingPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [concerns, setConcerns] = useState<ConcernWithPerson[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('active');
  const [raising, setRaising] = useState(params.get('new') === '1');

  useEffect(() => {
    (async () => {
      const sb = pastoral();
      const [c, p] = await Promise.all([
        sb.from('safeguarding_concerns').select('*, people(first_name, last_name, preferred_name)').order('reported_on', { ascending: false }),
        sb.from('people').select(PERSON_COLUMNS).eq('archived', false).order('first_name'),
      ]);
      setConcerns((c.data as ConcernWithPerson[]) ?? []);
      setPeople((p.data as Person[]) ?? []);
      setLoading(false);
    })();
  }, []);

  const shown = useMemo(
    () => concerns.filter((c) => (filter === 'all' ? true : filter === 'active' ? c.status !== 'closed' : c.status === filter)),
    [concerns, filter],
  );

  return (
    <div className="pf-page">
      <div className="pp-head-row">
        <div>
          <p className="pf-eyebrow">Safeguarding</p>
          <h1 className="pf-title">Concerns</h1>
          <p className="pf-sub">Confidential. Visible to the pastoral team only, and every view is recorded.</p>
        </div>
        <button className="pf-btn pf-btn--sm" onClick={() => setRaising(true)}>+ Record a concern</button>
      </div>

      <div className="pf-tabs" role="group" aria-label="Status" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {([['active', 'Active'], ...CONCERN_STATUSES.map((s) => [s.id, s.label]), ['all', 'All']] as [Filter, string][]).map(([id, label]) => (
          <button key={id} className="pf-tabbtn" style={{ flexShrink: 0 }} aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}{id === 'active' ? ` (${concerns.filter((c) => c.status !== 'closed').length})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        [0, 1, 2].map((i) => <div key={i} className="pf-skel" style={{ height: 64, marginBottom: 8, borderRadius: 6 }} />)
      ) : shown.length === 0 ? (
        <div className="pf-empty"><span className="pf-empty-icon">◆</span>{concerns.length === 0 ? 'No concerns have been recorded.' : 'None in this view.'}</div>
      ) : (
        <div className="pp-stack">
          {shown.map((c) => (
            <Link key={c.id} href={`/safeguarding/${c.id}`} className="pp-person">
              <div className="pp-person-main">
                <p className="pp-person-name">{c.title}</p>
                <p className="pp-person-sub">
                  {[c.people ? displayName(c.people) : 'Unknown', c.category, `raised ${fmtDate(c.reported_on)}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              <span className={`pp-badge ${c.status === 'closed' ? 'pp-badge--ok' : 'pp-badge--sg'}`}>{c.status}</span>
            </Link>
          ))}
        </div>
      )}

      {raising && (
        <Sheet title="Record a safeguarding concern" onClose={() => setRaising(false)}>
          <ConcernForm people={people} onCancel={() => setRaising(false)} onSaved={(c) => router.push(`/safeguarding/${c.id}`)} />
        </Sheet>
      )}
    </div>
  );
}
