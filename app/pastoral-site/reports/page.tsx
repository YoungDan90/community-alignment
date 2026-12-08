'use client';

import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { displayName, fmtDate } from '@/lib/pastoral/format';
import { PERSON_COLUMNS, membershipLabel, type Concern, type Person } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import NoAccess from '@/components/pastoral/NoAccess';

type Summary = Record<string, number | string | Record<string, number>>;

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;

function Reports() {
  const [s, setS] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pastoral().rpc('trustee_summary').then(({ data, error: err }) => { if (err) setError('Couldn’t load the summary.'); else setS(data as Summary); });
  }, []);

  const register = async () => {
    setBusy(true);
    const sb = pastoral();
    const [c, p] = await Promise.all([
      sb.from('safeguarding_concerns').select('*').order('reported_on', { ascending: false }),
      sb.from('people').select(PERSON_COLUMNS),
    ]);
    const people = new Map(((p.data as Person[]) ?? []).map((x) => [x.id, x]));
    const head = ['Reference', 'Person', 'Membership', 'Category', 'Status', 'Raised on', 'Title', 'Restricted'];
    const lines = ((c.data as Concern[]) ?? []).map((k) => {
      const per = people.get(k.person_id);
      return [k.id.slice(0, 8), per ? displayName(per) : '', per ? membershipLabel(per.membership_status) : '', k.category ?? '', k.status, k.reported_on, k.title, k.restricted ? 'Yes' : 'No'].map(csvCell).join(',');
    });
    const blob = new Blob([[head.map(csvCell).join(','), ...lines].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `safeguarding-register-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
    await sb.rpc('log_export', { p_person_ids: Array.from(new Set(((c.data as Concern[]) ?? []).map((k) => k.person_id))), p_scope: 'Safeguarding register (CSV)' });
    setBusy(false);
  };

  const n = (k: string) => String(s?.[k] ?? 0);
  const stat = (label: string, k: string) => (<div className="pf-card" key={k}><p className="pf-card-label">{label}</p><p className="pf-title" style={{ margin: 0 }}>{n(k)}</p></div>);
  const cats = (s?.concerns_by_category as Record<string, number> | undefined) ?? {};

  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Admin</p>
      <h1 className="pf-title">Reports</h1>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-head-row">
        <div><p className="pf-card-label">Trustee summary</p><p className="pp-muted" style={{ margin: 0 }}>Numbers only — no names or details. Safe to share with trustees.{s ? ` As of ${fmtDate(String(s.generated_on))}.` : ''}</p></div>
        <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => window.print()}>Print</button>
      </div>
      {s && (
        <>
          <div className="pp-grid2" style={{ margin: '12px 0' }}>
            {stat('People in our care', 'people_active')}{stat('Members', 'members')}{stat('Not members', 'not_members')}{stat('Left', 'left')}{stat('Under 18', 'under_18')}
            {stat('Concerns — all time', 'concerns_total')}{stat('Concerns — still open', 'concerns_open')}{stat('Raised in last 12 months', 'concerns_last_12m')}{stat('Restricted cases', 'concerns_restricted')}
            {stat('Checks expired', 'checks_expired')}{stat('Expiring in 60 days', 'checks_expiring_60d')}
            {stat('Data requests open', 'sar_open')}{stat('Data requests overdue', 'sar_overdue')}{stat('Retention reviews due', 'reviews_due')}
          </div>
          {Object.keys(cats).length > 0 && (
            <div className="pf-card"><p className="pf-card-label">Concerns by category</p>
              {Object.entries(cats).map(([k, v]) => <p key={k} style={{ margin: '4px 0' }}>{k}: <b>{v}</b></p>)}</div>
          )}
        </>
      )}
      <div className="pf-card" style={{ marginTop: 20 }}>
        <p className="pf-card-label">Safeguarding register</p>
        <p className="pp-muted">A CSV of every case you can see: reference, person, category, status, date and title. It does not include what happened. Confidential — handle as safeguarding information. The download is logged.</p>
        <button className="pf-btn pf-btn--sm" onClick={register} disabled={busy}>{busy ? 'Preparing…' : 'Download register (CSV)'}</button>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const { isAdmin, isDsl } = usePastoral();
  if (!isAdmin && !isDsl) return <NoAccess what="Reports" />;
  return <Reports />;
}
