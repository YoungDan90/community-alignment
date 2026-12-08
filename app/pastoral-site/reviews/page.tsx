'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { addDaysKey, displayName, fmtDate, todayKey } from '@/lib/pastoral/format';
import { PERSON_COLUMNS, membershipLabel, type Person } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import NoAccess from '@/components/pastoral/NoAccess';

type Row = Person & { review_on: string };

function Reviews() {
  const [rows, setRows] = useState<Row[]>([]);
  const [hasCase, setHasCase] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const sb = pastoral();
    const { data } = await sb.from('people').select(`${PERSON_COLUMNS}, review_on`).not('review_on', 'is', null).lte('review_on', todayKey()).order('review_on');
    const list = (data as unknown as Row[]) ?? [];
    setRows(list);
    if (list.length) {
      const { data: c } = await sb.from('safeguarding_concerns').select('person_id').in('person_id', list.map((r) => r.id));
      setHasCase(new Set(((c as { person_id: string }[]) ?? []).map((x) => x.person_id)));
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const postpone = async (r: Row) => { await pastoral().from('people').update({ review_on: addDaysKey(todayKey(), 365) }).eq('id', r.id); load(); };

  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Admin</p>
      <h1 className="pf-title">Retention reviews</h1>
      <p className="pp-muted">A year after someone leaves or is archived, check whether we still need what we hold. Anyone with a safeguarding record is kept — those records are retained under our safeguarding policy. Nothing is ever deleted automatically.</p>
      {loading ? <div className="pf-skel" style={{ height: 64, borderRadius: 6 }} /> : rows.length === 0 ? (
        <div className="pf-empty"><span className="pf-empty-icon">✓</span>No reviews are due.</div>
      ) : (
        <div className="pp-stack">
          {rows.map((r) => (
            <div key={r.id} className="pp-note">
              <div className="pp-note-meta">
                <span className="pp-badge">{membershipLabel(r.membership_status)}{r.archived ? ' · archived' : ''}</span>
                <span className="pp-overdue" style={{ marginLeft: 'auto' }}>Due {fmtDate(r.review_on)}</span>
              </div>
              <p className="pp-note-body" style={{ color: 'var(--pf-text-bright)' }}>{displayName(r)}</p>
              <p className="pp-muted" style={{ margin: '4px 0 0' }}>{hasCase.has(r.id) ? 'Has safeguarding records — keep.' : 'No safeguarding records.'}</p>
              <div className="pp-followup">
                <Link href={`/people/${r.id}`} className="pf-btn pf-btn--quiet pf-btn--sm">Open profile</Link>
                <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => postpone(r)}>Review again in a year</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ReviewsPage() {
  const { isAdmin } = usePastoral();
  if (!isAdmin) return <NoAccess what="Retention reviews" />;
  return <Reviews />;
}
