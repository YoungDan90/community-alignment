'use client';

import Link from 'next/link';
import { useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { ageOf, displayName, initials, isUnder18 } from '@/lib/pastoral/format';
import {
  CONCERN_CATEGORIES, MEMBERSHIP, PERSON_COLUMNS, membershipGroup, membershipLabel,
  type Concern, type Person,
} from '@/lib/pastoral/types';
import { usePastoral } from './PastoralGate';

export function StatusBadge({ status }: { status: string | null }) {
  const g = membershipGroup(status);
  if (g === 'member') return null; // members are the default; only call out the others
  return <span className={`pp-badge ${g === 'left' ? '' : 'pp-badge--vis'}`}>{g === 'left' ? 'Left' : status === 'external' ? 'Not connected' : membershipLabel(status)}</span>;
}

export function PersonBadges({ person, hasOpenConcern }: { person: Person; hasOpenConcern?: boolean }) {
  return (
    <div className="pp-badges">
      {hasOpenConcern && <span className="pp-badge pp-badge--sg">Safeguarding</span>}
      {isUnder18(person.date_of_birth) && <span className="pp-badge pp-badge--minor">Under 18</span>}
      <StatusBadge status={person.membership_status} />
      {person.archived && <span className="pp-badge">Archived</span>}
    </div>
  );
}

export function PersonRow({ person, hasOpenConcern, sub }: { person: Person; hasOpenConcern?: boolean; sub?: string }) {
  const age = ageOf(person.date_of_birth);
  const fallbackSub = [membershipLabel(person.membership_status), age !== null ? `${age} yrs` : null, person.phone || person.email].filter(Boolean).join(' · ');
  return (
    <Link href={`/people/${person.id}`} className="pp-person">
      <span className="pp-avatar" aria-hidden="true">{initials(person)}</span>
      <div className="pp-person-main">
        <p className="pp-person-name">{displayName(person)}</p>
        <p className="pp-person-sub">{sub ?? fallbackSub}</p>
      </div>
      <PersonBadges person={person} hasOpenConcern={hasOpenConcern} />
    </Link>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="pf-modal-overlay" onClick={onClose}>
      <div className="pf-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640 }}>
        <h2 className="pf-modal-title" style={{ marginBottom: 16 }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Quick-add someone who isn't a member (a visitor, or someone only recorded for safeguarding). */
export function VisitorForm({ onSaved, onCancel, compact }: { onSaved: (p: Person) => void; onCancel: () => void; compact?: boolean }) {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [status, setStatus] = useState<'visitor' | 'external'>('visitor');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [background, setBackground] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!first.trim()) { setError('A first name (or best description) is needed.'); return; }
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('people').insert({
      first_name: first.trim(), last_name: last.trim() || null, membership_status: status,
      phone: phone.trim() || null, date_of_birth: dob || null, background: background.trim() || null,
    }).select(PERSON_COLUMNS).single();
    setSaving(false);
    if (err || !data) { setError('Couldn’t add them — please try again.'); return; }
    onSaved(data as Person);
  };

  const fields = (
    <>
      <div className="pp-grid2">
        <div><label className="pf-label" htmlFor="vf-first">First name *</label><input id="vf-first" className="pf-input" value={first} onChange={(e) => setFirst(e.target.value)} /></div>
        <div><label className="pf-label" htmlFor="vf-last">Last name</label><input id="vf-last" className="pf-input" value={last} onChange={(e) => setLast(e.target.value)} /></div>
        <div>
          <label className="pf-label" htmlFor="vf-status">They are…</label>
          <select id="vf-status" className="pf-input" value={status} onChange={(e) => setStatus(e.target.value as 'visitor' | 'external')}>
            {MEMBERSHIP.filter((m) => m.id === 'visitor' || m.id === 'external').map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </div>
        <div><label className="pf-label" htmlFor="vf-dob">Date of birth (if known)</label><input id="vf-dob" className="pf-input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
        <div><label className="pf-label" htmlFor="vf-phone">Phone</label><input id="vf-phone" className="pf-input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
      </div>
      <div><label className="pf-label" htmlFor="vf-bg">How we know them</label><input id="vf-bg" className="pf-input" value={background} onChange={(e) => setBackground(e.target.value)} placeholder="e.g. Came to youth night on 5 Dec with the Okafors" /></div>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button type={compact ? 'button' : 'submit'} className="pf-btn" disabled={saving} onClick={compact ? (e) => save(e as unknown as React.FormEvent) : undefined}>{saving ? 'Adding…' : 'Add'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </>
  );
  return compact
    ? <div style={{ display: 'grid', gap: 12 }}>{fields}</div>
    : <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>{fields}</form>;
}

/** Raise a safeguarding concern — for a known person, or pick one (or add a visitor). */
export function ConcernForm({ person, people, onSaved, onCancel }: {
  person?: Person; people?: Person[]; onSaved: (c: Concern) => void; onCancel: () => void;
}) {
  const { isDsl } = usePastoral();
  const [extra, setExtra] = useState<Person[]>([]);
  const [personId, setPersonId] = useState(person?.id ?? '');
  const [addingVisitor, setAddingVisitor] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [reportedBy, setReportedBy] = useState('');
  const [reportedOn, setReportedOn] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [restricted, setRestricted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const options = [...extra, ...(people ?? []).filter((p) => !extra.some((x) => x.id === p.id))];

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personId || !title.trim() || !description.trim()) { setError('Person, a short title and the account of what happened are required.'); return; }
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('safeguarding_concerns').insert({
      person_id: personId, title: title.trim(), category: category || null,
      reported_by: reportedBy.trim() || null, reported_on: reportedOn, description: description.trim(), restricted,
    }).select('*').single();
    setSaving(false);
    if (err || !data) { setError('Couldn’t save the concern. Nothing was recorded — please try again.'); return; }
    onSaved(data as Concern);
  };

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
      <p className="pp-alert" style={{ margin: 0 }}>
        If anyone is in immediate danger, call 999 first. Record facts — what was seen or said, in the person&rsquo;s own words where possible — not opinions.
      </p>
      {!person && (
        <div>
          <label className="pf-label" htmlFor="cf-person">About</label>
          <select id="cf-person" className="pf-input" value={personId} onChange={(e) => setPersonId(e.target.value)} required>
            <option value="">Choose a person…</option>
            {options.map((p) => <option key={p.id} value={p.id}>{displayName(p)}{p.membership_status === 'visitor' || p.membership_status === 'external' ? ' (not a member)' : ''}</option>)}
          </select>
          {!addingVisitor ? (
            <button type="button" className="pp-linkbtn" onClick={() => setAddingVisitor(true)}>Not on the list? Add a visitor or someone not in the church</button>
          ) : (
            <div className="pf-card" style={{ marginTop: 8 }}>
              <p className="pf-card-label">Add someone not in the church</p>
              <VisitorForm compact onCancel={() => setAddingVisitor(false)}
                onSaved={(p) => { setExtra((x) => [p, ...x]); setPersonId(p.id); setAddingVisitor(false); }} />
            </div>
          )}
        </div>
      )}
      <div><label className="pf-label" htmlFor="cf-title">Short title</label><input id="cf-title" className="pf-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Disclosure after youth night" required /></div>
      <div className="pp-grid2">
        <div>
          <label className="pf-label" htmlFor="cf-cat">Category</label>
          <select id="cf-cat" className="pf-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Not sure yet</option>
            {CONCERN_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div><label className="pf-label" htmlFor="cf-on">Date raised</label><input id="cf-on" className="pf-input" type="date" value={reportedOn} onChange={(e) => setReportedOn(e.target.value)} style={{ colorScheme: 'dark' }} required /></div>
      </div>
      <div><label className="pf-label" htmlFor="cf-by">Raised by (who noticed or was told)</label><input id="cf-by" className="pf-input" value={reportedBy} onChange={(e) => setReportedBy(e.target.value)} /></div>
      <div>
        <label className="pf-label" htmlFor="cf-desc">What happened</label>
        <textarea id="cf-desc" className="pf-input" rows={7} value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="Who, what, when, where. Exact words used if there was a disclosure." />
        <p className="pp-muted" style={{ margin: '6px 0 0' }}>This original account can&rsquo;t be edited after saving. Later information is added to the record&rsquo;s timeline.</p>
      </div>
      <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', minHeight: 44 }}>
        <input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--pf-gold)', flexShrink: 0 }} />
        <span>
          <span style={{ display: 'block', fontSize: 14, color: 'var(--pf-text-bright)' }}>Restrict this case</span>
          <span className="pp-muted" style={{ fontSize: 12 }}>
            Only safeguarding leads{isDsl ? ' (you)' : ''}, you, and anyone you link to the case can open it. Everyone else just sees that a concern exists. Use this for allegations involving a leader or anything especially sensitive.
          </span>
        </span>
      </label>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : 'Record concern'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
