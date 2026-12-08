'use client';

import { useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { daysUntil, fmtDate, todayKey } from '@/lib/pastoral/format';
import { CHECK_KINDS, type CheckKind, type PersonCheck } from '@/lib/pastoral/types';
import { usePastoral } from './PastoralGate';

export const kindName = (k: CheckKind) => CHECK_KINDS.find((x) => x.id === k)?.label ?? k;

export function expiryState(c: Pick<PersonCheck, 'expires_on'>): { label: string; cls: string } | null {
  if (!c.expires_on) return null;
  const n = daysUntil(c.expires_on, todayKey());
  if (n < 0) return { label: `Expired ${-n} days ago`, cls: 'pp-overdue' };
  if (n <= 60) return { label: `Expires in ${n} days`, cls: 'pp-overdue' };
  return { label: `Valid until ${fmtDate(c.expires_on)}`, cls: '' };
}

export default function ChecksPanel({ personId, checks, onChange }: {
  personId: string; checks: PersonCheck[]; onChange: (next: PersonCheck[]) => void;
}) {
  const { canWrite, isAdmin } = usePastoral();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CheckKind>('dbs');
  const [title, setTitle] = useState('');
  const [reference, setReference] = useState('');
  const [issued, setIssued] = useState('');
  const [expires, setExpires] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError('Say what it is.'); return; }
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('person_checks').insert({
      person_id: personId, kind, title: title.trim(), reference: reference.trim() || null,
      issued_on: issued || null, expires_on: expires || null, notes: notes.trim() || null,
    }).select('*').single();
    setSaving(false);
    if (err || !data) { setError('Couldn’t save — please try again.'); return; }
    onChange([data as PersonCheck, ...checks]);
    setOpen(false); setTitle(''); setReference(''); setIssued(''); setExpires(''); setNotes('');
  };

  const remove = async (c: PersonCheck) => {
    if (!window.confirm(`Delete “${c.title}”?`)) return;
    const { error: err } = await pastoral().from('person_checks').delete().eq('id', c.id);
    if (!err) onChange(checks.filter((x) => x.id !== c.id));
  };

  return (
    <div>
      <p className="pp-muted" style={{ marginTop: 0 }}>DBS checks, safeguarding training and consents. Record the certificate number or what was agreed — never a copy of the certificate itself.</p>
      {open ? (
        <form className="pf-card pf-card--accent" style={{ marginBottom: 16, display: 'grid', gap: 12 }} onSubmit={save}>
          <p className="pf-card-label">Add a record</p>
          <div className="pp-grid2">
            <div>
              <label className="pf-label" htmlFor="ck-kind">Type</label>
              <select id="ck-kind" className="pf-input" value={kind} onChange={(e) => setKind(e.target.value as CheckKind)}>
                {CHECK_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </div>
            <div><label className="pf-label" htmlFor="ck-title">What is it?</label>
              <input id="ck-title" className="pf-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={CHECK_KINDS.find((k) => k.id === kind)?.example} /></div>
            <div><label className="pf-label" htmlFor="ck-ref">Reference / certificate no.</label><input id="ck-ref" className="pf-input" value={reference} onChange={(e) => setReference(e.target.value)} /></div>
            <div><label className="pf-label" htmlFor="ck-iss">Date given</label><input id="ck-iss" className="pf-input" type="date" value={issued} onChange={(e) => setIssued(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
            <div><label className="pf-label" htmlFor="ck-exp">Expires / renew by</label><input id="ck-exp" className="pf-input" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
          </div>
          <div><label className="pf-label" htmlFor="ck-notes">Notes</label><textarea id="ck-notes" className="pf-input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          {error && <p className="pp-error" role="alert">{error}</p>}
          <div className="pp-actions">
            <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="pf-btn pf-btn--quiet" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : canWrite ? (
        <button className="pf-btn pf-btn--ghost" style={{ marginBottom: 16 }} onClick={() => setOpen(true)}>+ Add a check, training or consent</button>
      ) : null}
      {checks.length === 0 ? <p className="pp-muted">Nothing recorded yet.</p> : (
        <div className="pp-stack">
          {checks.map((c) => {
            const st = expiryState(c);
            return (
              <div key={c.id} className="pp-note">
                <div className="pp-note-meta">
                  <span className="pp-badge pp-badge--gold">{kindName(c.kind)}</span>
                  {st && <span className={st.cls} style={{ marginLeft: 'auto' }}>{st.label}</span>}
                </div>
                <p className="pp-note-body" style={{ color: 'var(--pf-text-bright)', fontSize: 15 }}>{c.title}</p>
                <p className="pp-muted" style={{ margin: '4px 0 0' }}>
                  {[c.reference && `Ref ${c.reference}`, c.issued_on && `Given ${fmtDate(c.issued_on)}`].filter(Boolean).join(' · ')}
                </p>
                {c.notes && <p className="pp-note-body" style={{ marginTop: 8, fontSize: 13 }}>{c.notes}</p>}
                {isAdmin && <div className="pp-followup"><span className="pp-muted">Added by {c.created_by_name}</span>
                  <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)' }} onClick={() => remove(c)}>Delete</button></div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
