'use client';

import { useCallback, useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { fmtDate, todayKey } from '@/lib/pastoral/format';
import { LEFT_REASONS, MEMBERSHIP, membershipGroup, membershipLabel, type MembershipChange, type MembershipStatus, type Person } from '@/lib/pastoral/types';
import { usePastoral } from './PastoralGate';

export default function MembershipPanel({ person, onChanged }: { person: Person; onChanged: () => void }) {
  const { canWrite } = usePastoral();
  const [history, setHistory] = useState<MembershipChange[] | null>(null);
  const [changing, setChanging] = useState(false);
  const [status, setStatus] = useState<MembershipStatus>((person.membership_status as MembershipStatus) ?? 'visitor');
  const [on, setOn] = useState(todayKey());
  const [note, setNote] = useState('');
  const [reason, setReason] = useState(person.left_reason ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await pastoral().from('membership_history').select('*').eq('person_id', person.id)
      .order('effective_on', { ascending: false }).order('created_at', { ascending: false });
    setHistory((data as MembershipChange[]) ?? []);
  }, [person.id]);
  useEffect(() => { load(); }, [load]);

  const group = membershipGroup(person.membership_status);
  const headline = group === 'member'
    ? membershipLabel(person.membership_status)
    : group === 'left' ? 'Has left the church' : `Not a member — ${membershipLabel(person.membership_status).toLowerCase()}`;
  const meaning = group === 'member'
    ? `A member of Alignment Church${person.joined_on ? ` since ${fmtDate(person.joined_on)}` : ''}.`
    : group === 'left'
      ? `Left${person.left_on ? ` on ${fmtDate(person.left_on)}` : ''}${person.left_reason ? ` — ${person.left_reason.toLowerCase()}` : ''}. Their records are kept; they stay searchable for safeguarding.`
      : 'Not a member of the church. They can still be recorded here, including in a safeguarding concern.';

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status === (person.membership_status as MembershipStatus) && (status !== 'left' || reason === (person.left_reason ?? ''))) { setChanging(false); return; }
    setSaving(true); setError('');
    const changed = status !== person.membership_status;
    const { error: err } = await pastoral().from('people').update({
      membership_status: status,
      left_reason: status === 'left' ? reason || null : null,
      ...(changed ? { status_effective_on: on || todayKey(), status_note: note.trim() || null } : {}),
    }).eq('id', person.id);
    setSaving(false);
    if (err) { setError('Couldn’t save — please try again.'); return; }
    setChanging(false); setNote('');
    await load();
    onChanged();
  };

  return (
    <div>
      <div className="pf-card pf-card--accent" style={{ marginBottom: 18 }}>
        <div className="pp-status-card">
          <div style={{ minWidth: 0 }}>
            <p className="pf-card-label">Membership</p>
            <p className="pp-status-big">{headline}</p>
            <p className="pp-muted" style={{ margin: 0 }}>{meaning}</p>
            {person.background && <p className="pp-muted" style={{ margin: '8px 0 0', fontStyle: 'italic' }}>How we know them: {person.background}</p>}
          </div>
          {canWrite && !changing && <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => setChanging(true)}>Change</button>}
        </div>

        {changing && (
          <form onSubmit={save} style={{ display: 'grid', gap: 12, marginTop: 16 }}>
            <div className="pp-grid2">
              <div>
                <label className="pf-label" htmlFor="ms-status">New status</label>
                <select id="ms-status" className="pf-input" value={status} onChange={(e) => setStatus(e.target.value as MembershipStatus)}>
                  <optgroup label="Member">{MEMBERSHIP.filter((m) => m.group === 'member').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>
                  <optgroup label="Not a member">{MEMBERSHIP.filter((m) => m.group === 'not_member').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>
                  <optgroup label="Left">{MEMBERSHIP.filter((m) => m.group === 'left').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>
                </select>
              </div>
              <div><label className="pf-label" htmlFor="ms-on">Effective from</label><input id="ms-on" className="pf-input" type="date" max={todayKey()} value={on} onChange={(e) => setOn(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
              {status === 'left' && (
                <div>
                  <label className="pf-label" htmlFor="ms-why">Why they left</label>
                  <select id="ms-why" className="pf-input" value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option value="">Not recorded</option>
                    {LEFT_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              )}
              <div style={{ gridColumn: '1 / -1' }}><label className="pf-label" htmlFor="ms-note">Note (optional)</label><input id="ms-note" className="pf-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Baptised and joined on 7 Dec" /></div>
            </div>
            {error && <p className="pp-error" role="alert">{error}</p>}
            <div className="pp-actions">
              <button className="pf-btn pf-btn--sm" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              <button type="button" className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setChanging(false)}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      <p className="pf-card-label">History</p>
      <ul className="pp-timeline-mini">
        {(history ?? []).map((h) => (
          <li key={h.id}>
            <p className="pp-entry-meta">{fmtDate(h.effective_on)}{h.changed_by_name ? ` · ${h.changed_by_name}` : ''}</p>
            <p className="pp-entry-body">{h.from_status ? `${membershipLabel(h.from_status)} → ` : ''}<strong>{membershipLabel(h.to_status)}</strong>{h.note ? ` — ${h.note}` : ''}</p>
          </li>
        ))}
        <li>
          <p className="pp-entry-meta">{fmtDate(person.created_at)}</p>
          <p className="pp-entry-body">Added to the pastoral records{history && history.length === 0 ? ` as ${membershipLabel(person.membership_status).toLowerCase()}` : ''}.</p>
        </li>
      </ul>
    </div>
  );
}
