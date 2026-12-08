'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { displayName } from '@/lib/pastoral/format';
import { CHECK_KINDS, PERSON_COLUMNS, type Person, type PersonCheck } from '@/lib/pastoral/types';
import { expiryState, kindName } from '@/components/pastoral/ChecksPanel';

export default function ChecksPage() {
  const [rows, setRows] = useState<PersonCheck[]>([]);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [kind, setKind] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const sb = pastoral();
      const [c, p] = await Promise.all([
        sb.from('person_checks').select('*').order('expires_on', { nullsFirst: false }),
        sb.from('people').select(PERSON_COLUMNS),
      ]);
      setRows((c.data as PersonCheck[]) ?? []);
      setPeople(new Map(((p.data as Person[]) ?? []).map((x) => [x.id, x])));
      setLoading(false);
    })();
  }, []);

  const shown = rows.filter((r) => kind === 'all' || r.kind === kind);
  const needsAttention = shown.filter((r) => { const s = expiryState(r); return s?.cls; });
  const rest = shown.filter((r) => !needsAttention.includes(r));

  const row = (r: PersonCheck) => {
    const p = people.get(r.person_id); const st = expiryState(r);
    return (
      <Link key={r.id} href={`/people/${r.person_id}`} className="pp-note" style={{ textDecoration: 'none' }}>
        <div className="pp-note-meta">
          <span className="pp-badge pp-badge--gold">{kindName(r.kind)}</span>
          {st && <span className={st.cls} style={{ marginLeft: 'auto' }}>{st.label}</span>}
        </div>
        <p className="pp-note-body" style={{ color: 'var(--pf-text-bright)' }}>{p ? displayName(p) : 'Person'} — {r.title}</p>
      </Link>
    );
  };

  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Admin</p>
      <h1 className="pf-title">DBS, training &amp; consents</h1>
      <p className="pp-muted">Add or edit these from a person&rsquo;s profile, on the Checks tab.</p>
      <div className="pf-tabs" role="group" aria-label="Filter" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {[{ id: 'all', label: 'All' }, ...CHECK_KINDS].map((k) => (
          <button key={k.id} className="pf-tabbtn" style={{ flexShrink: 0 }} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>
        ))}
      </div>
      {loading ? <div className="pf-skel" style={{ height: 64, borderRadius: 6 }} /> : shown.length === 0 ? (
        <div className="pf-empty"><span className="pf-empty-icon">✓</span>Nothing recorded yet.</div>
      ) : (
        <>
          {needsAttention.length > 0 && <><p className="pf-card-label">Expired or expiring within 60 days ({needsAttention.length})</p><div className="pp-stack" style={{ marginBottom: 20 }}>{needsAttention.map(row)}</div></>}
          {rest.length > 0 && <><p className="pf-card-label">Up to date or no expiry</p><div className="pp-stack">{rest.map(row)}</div></>}
        </>
      )}
    </div>
  );
}
