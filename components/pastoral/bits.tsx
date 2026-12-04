'use client';

import Link from 'next/link';
import { useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { ageOf, displayName, initials, isUnder18 } from '@/lib/pastoral/format';
import { CONCERN_CATEGORIES, type Concern, type Person } from '@/lib/pastoral/types';

export function PersonBadges({ person, hasOpenConcern }: { person: Person; hasOpenConcern?: boolean }) {
  return (
    <div className="pp-badges">
      {hasOpenConcern && <span className="pp-badge pp-badge--sg">Safeguarding</span>}
      {isUnder18(person.date_of_birth) && <span className="pp-badge pp-badge--minor">Under 18</span>}
      {person.archived && <span className="pp-badge">Archived</span>}
    </div>
  );
}

export function PersonRow({ person, hasOpenConcern, sub }: { person: Person; hasOpenConcern?: boolean; sub?: string }) {
  const age = ageOf(person.date_of_birth);
  const fallbackSub = [person.membership_status, age !== null ? `${age} yrs` : null, person.phone || person.email].filter(Boolean).join(' · ');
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

/** Raise a safeguarding concern — for a known person, or pick one. */
export function ConcernForm({ person, people, onSaved, onCancel }: {
  person?: Person; people?: Person[]; onSaved: (c: Concern) => void; onCancel: () => void;
}) {
  const [personId, setPersonId] = useState(person?.id ?? '');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [reportedBy, setReportedBy] = useState('');
  const [reportedOn, setReportedOn] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personId || !title.trim() || !description.trim()) { setError('Person, a short title and the account of what happened are required.'); return; }
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('safeguarding_concerns').insert({
      person_id: personId, title: title.trim(), category: category || null,
      reported_by: reportedBy.trim() || null, reported_on: reportedOn, description: description.trim(),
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
            {(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
          </select>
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
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : 'Record concern'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
