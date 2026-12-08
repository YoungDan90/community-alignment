'use client';

import { useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { daysUntil, fmtDate, fmtTime, nextOccurrence, relativeDay, todayKey } from '@/lib/pastoral/format';
import { DATE_KINDS, type DateKind, type Person, type SignificantDate } from '@/lib/pastoral/types';
import { displayName } from '@/lib/pastoral/format';
import { usePastoral } from './PastoralGate';

export const kindLabel = (k: DateKind) => DATE_KINDS.find((x) => x.id === k)?.label ?? k;

export function DateForm({ initial, personId, people, onSaved, onCancel }: {
  initial?: SignificantDate; personId?: string; people?: Person[];
  onSaved: (d: SignificantDate) => void; onCancel: () => void;
}) {
  const [who, setWho] = useState(personId ?? initial?.person_id ?? '');
  const [kind, setKind] = useState<DateKind>(initial?.kind ?? 'court');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.event_date ?? '');
  const [time, setTime] = useState(initial?.event_time?.slice(0, 5) ?? '');
  const [yearly, setYearly] = useState(initial?.repeats_yearly ?? false);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!who || !title.trim() || !date) { setError('Choose a person, give it a title and set a date.'); return; }
    setSaving(true); setError('');
    const row = { person_id: who, kind, title: title.trim(), event_date: date, event_time: time || null, repeats_yearly: yearly, notes: notes.trim() || null };
    const q = initial
      ? pastoral().from('significant_dates').update(row).eq('id', initial.id)
      : pastoral().from('significant_dates').insert(row);
    const { data, error: err } = await q.select('*').single();
    setSaving(false);
    if (err || !data) { setError('Couldn’t save — please try again.'); return; }
    onSaved(data as SignificantDate);
  };

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
      {!personId && !initial && (
        <div>
          <label className="pf-label" htmlFor="df-who">Person</label>
          <select id="df-who" className="pf-input" value={who} onChange={(e) => setWho(e.target.value)} required>
            <option value="">Choose a person…</option>
            {(people ?? []).map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
          </select>
        </div>
      )}
      <div className="pp-grid2">
        <div>
          <label className="pf-label" htmlFor="df-kind">Type</label>
          <select id="df-kind" className="pf-input" value={kind} onChange={(e) => setKind(e.target.value as DateKind)}>
            {DATE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div><label className="pf-label" htmlFor="df-date">Date</label><input id="df-date" className="pf-input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
        <div><label className="pf-label" htmlFor="df-time">Time (optional)</label><input id="df-time" className="pf-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
      </div>
      <div><label className="pf-label" htmlFor="df-title">What is it?</label><input id="df-title" className="pf-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Magistrates’ court hearing" required /></div>
      <div><label className="pf-label" htmlFor="df-notes">Notes (optional)</label><textarea id="df-notes" className="pf-input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Where, who’s going with them, what to remember" /></div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, fontSize: 14 }}>
        <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--pf-gold)' }} />
        Remember every year (for anniversaries)
      </label>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : initial ? 'Save changes' : 'Add date'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function DateCard({ d, onEdit, onDelete }: { d: SignificantDate; onEdit?: () => void; onDelete?: () => void }) {
  const today = todayKey();
  const next = nextOccurrence(d.event_date, d.repeats_yearly, today);
  const shown = next ?? d.event_date;
  const n = daysUntil(shown, today);
  return (
    <div className="pp-note">
      <div className="pp-note-meta">
        <span className="pp-badge pp-badge--gold">{kindLabel(d.kind)}</span>
        {d.repeats_yearly && <span className="pp-badge">Every year</span>}
        <span className={next && n <= 7 ? 'pp-overdue' : ''} style={{ marginLeft: 'auto' }}>{next ? relativeDay(n) : 'Passed'}</span>
      </div>
      <p className="pp-note-body" style={{ color: 'var(--pf-text-bright)', fontSize: 15 }}>{d.title}</p>
      <p className="pp-muted" style={{ margin: '4px 0 0' }}>
        {fmtDate(shown)}{d.event_time ? ` · ${fmtTime(d.event_time)}` : ''}{d.repeats_yearly ? ` (first on ${fmtDate(d.event_date)})` : ''}
      </p>
      {d.notes && <p className="pp-note-body" style={{ marginTop: 8, fontSize: 13 }}>{d.notes}</p>}
      {(onEdit || onDelete) && (
        <div className="pp-followup">
          <span className="pp-muted">Added by {d.created_by_name}</span>
          <span className="pp-actions">
            {onEdit && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={onEdit}>Edit</button>}
            {onDelete && <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)' }} onClick={onDelete}>Delete</button>}
          </span>
        </div>
      )}
    </div>
  );
}

/** A person's dates, soonest first (upcoming, then past). */
export default function DatesPanel({ personId, dates, onChange }: {
  personId: string; dates: SignificantDate[]; onChange: (next: SignificantDate[]) => void;
}) {
  const { me, isAdmin, canWrite } = usePastoral();
  const [form, setForm] = useState<{ edit?: SignificantDate } | null>(null);
  const today = todayKey();

  const sorted = [...dates].sort((a, b) => {
    const na = nextOccurrence(a.event_date, a.repeats_yearly, today);
    const nb = nextOccurrence(b.event_date, b.repeats_yearly, today);
    if (na && nb) return na.localeCompare(nb);
    if (na) return -1;
    if (nb) return 1;
    return b.event_date.localeCompare(a.event_date);
  });

  const remove = async (d: SignificantDate) => {
    if (!window.confirm(`Delete “${d.title}”?`)) return;
    const { error } = await pastoral().from('significant_dates').delete().eq('id', d.id);
    if (!error) onChange(dates.filter((x) => x.id !== d.id));
  };

  return (
    <div>
      {form ? (
        <div className="pf-card pf-card--accent" style={{ marginBottom: 16 }}>
          <p className="pf-card-label">{form.edit ? 'Edit date' : 'Add a significant date'}</p>
          <DateForm
            initial={form.edit} personId={personId}
            onCancel={() => setForm(null)}
            onSaved={(d) => { onChange(form.edit ? dates.map((x) => (x.id === d.id ? d : x)) : [...dates, d]); setForm(null); }}
          />
        </div>
      ) : canWrite ? (
        <button className="pf-btn pf-btn--ghost" style={{ marginBottom: 16 }} onClick={() => setForm({})}>+ Add a significant date</button>
      ) : null}
      {sorted.length === 0 ? (
        <p className="pp-muted">No dates yet — court hearings, hospital stays, bereavements and anniversaries you want the team to remember.</p>
      ) : (
        <div className="pp-stack">
          {sorted.map((d) => (
            <DateCard key={d.id} d={d} onEdit={canWrite ? () => setForm({ edit: d }) : undefined}
              onDelete={canWrite && (d.created_by === me.user_id || isAdmin) ? () => remove(d) : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
