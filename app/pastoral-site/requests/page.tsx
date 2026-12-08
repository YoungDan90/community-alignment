'use client';

import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { daysUntil, fmtDate, todayKey } from '@/lib/pastoral/format';
import { SAR_KINDS, type SarKind, type SarStatus, type SubjectRequest } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import NoAccess from '@/components/pastoral/NoAccess';

const STATUS: { id: SarStatus; label: string }[] = [
  { id: 'open', label: 'Open' }, { id: 'in_progress', label: 'In progress' },
  { id: 'completed', label: 'Completed' }, { id: 'refused', label: 'Refused / not applicable' },
];

function Requests() {
  const [rows, setRows] = useState<SubjectRequest[]>([]);
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState(''); const [kind, setKind] = useState<SarKind>('access'); const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    const { data } = await pastoral().from('subject_access_requests').select('*').order('due_on');
    setRows((data as SubjectRequest[]) ?? []);
  };
  useEffect(() => { load(); }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!who.trim()) { setError('Who is asking?'); return; }
    const { error: err } = await pastoral().from('subject_access_requests').insert({ requester: who.trim(), kind, notes: notes.trim() || null });
    if (err) { setError('Couldn’t save — please try again.'); return; }
    setAdding(false); setWho(''); setNotes(''); setError(''); load();
  };
  const setStatus = async (r: SubjectRequest, status: SarStatus) => {
    const done = status === 'completed' || status === 'refused';
    await pastoral().from('subject_access_requests').update({ status, completed_on: done ? todayKey() : null }).eq('id', r.id);
    load();
  };

  const today = todayKey();
  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Admin</p>
      <h1 className="pf-title">Data requests</h1>
      <p className="pp-muted">When someone asks to see, correct or erase what we hold about them, log it here. We have one month to respond. Export their records from the Export page.</p>
      {adding ? (
        <form className="pf-card pf-card--accent" style={{ display: 'grid', gap: 12, marginBottom: 16 }} onSubmit={add}>
          <div><label className="pf-label" htmlFor="sr-who">Who is asking?</label><input id="sr-who" className="pf-input" value={who} onChange={(e) => setWho(e.target.value)} /></div>
          <div><label className="pf-label" htmlFor="sr-kind">What do they want?</label>
            <select id="sr-kind" className="pf-input" value={kind} onChange={(e) => setKind(e.target.value as SarKind)}>{SAR_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></div>
          <div><label className="pf-label" htmlFor="sr-n">Notes</label><textarea id="sr-n" className="pf-input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          {error && <p className="pp-error" role="alert">{error}</p>}
          <div className="pp-actions"><button className="pf-btn">Log request</button><button type="button" className="pf-btn pf-btn--quiet" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      ) : <button className="pf-btn pf-btn--ghost" style={{ marginBottom: 16 }} onClick={() => setAdding(true)}>+ Log a request</button>}
      {rows.length === 0 ? <div className="pf-empty"><span className="pf-empty-icon">✓</span>No requests logged.</div> : (
        <div className="pp-stack">
          {rows.map((r) => {
            const open = r.status === 'open' || r.status === 'in_progress';
            const n = daysUntil(r.due_on, today);
            return (
              <div key={r.id} className="pp-note">
                <div className="pp-note-meta">
                  <span className="pp-badge pp-badge--gold">{SAR_KINDS.find((k) => k.id === r.kind)?.label}</span>
                  <span className={open && n < 0 ? 'pp-overdue' : ''} style={{ marginLeft: 'auto' }}>
                    {open ? (n < 0 ? `Overdue by ${-n} days` : `Due ${fmtDate(r.due_on)} (${n} days)`) : `Closed ${fmtDate(r.completed_on)}`}
                  </span>
                </div>
                <p className="pp-note-body" style={{ color: 'var(--pf-text-bright)' }}>{r.requester} · received {fmtDate(r.received_on)}</p>
                {r.notes && <p className="pp-note-body" style={{ fontSize: 13 }}>{r.notes}</p>}
                <div className="pp-followup">
                  <label className="pf-label" htmlFor={`st-${r.id}`} style={{ margin: 0 }}>Status</label>
                  <select id={`st-${r.id}`} className="pf-input" style={{ width: 'auto' }} value={r.status} onChange={(e) => setStatus(r, e.target.value as SarStatus)}>
                    {STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function RequestsPage() {
  const { isAdmin, isDsl } = usePastoral();
  if (!isAdmin && !isDsl) return <NoAccess what="Data requests" />;
  return <Requests />;
}
