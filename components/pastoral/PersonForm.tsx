'use client';

import { useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { MEMBERSHIP_STATUSES, PERSON_COLUMNS, type Household, type Person, type TeamMember } from '@/lib/pastoral/types';

interface Props {
  initial?: Person;
  households: Household[];
  team: TeamMember[];
  onSaved: (p: Person) => void;
  onCancel: () => void;
}

const NEW_HOUSEHOLD = '__new__';

export default function PersonForm({ initial, households, team, onSaved, onCancel }: Props) {
  const [f, setF] = useState({
    first_name: initial?.first_name ?? '',
    last_name: initial?.last_name ?? '',
    preferred_name: initial?.preferred_name ?? '',
    date_of_birth: initial?.date_of_birth ?? '',
    email: initial?.email ?? '',
    phone: initial?.phone ?? '',
    address: initial?.address ?? '',
    membership_status: initial?.membership_status ?? 'visitor',
    joined_on: initial?.joined_on ?? '',
    household_id: initial?.household_id ?? '',
    household_role: initial?.household_role ?? '',
    emergency_contact_name: initial?.emergency_contact_name ?? '',
    emergency_contact_phone: initial?.emergency_contact_phone ?? '',
    care_lead_id: initial?.care_lead_id ?? '',
    tags: (initial?.tags ?? []).join(', '),
    archived: initial?.archived ?? false,
  });
  const [newHousehold, setNewHousehold] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((prev) => ({ ...prev, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.first_name.trim()) { setError('First name is required.'); return; }
    setSaving(true); setError('');
    const sb = pastoral();

    let householdId: string | null = f.household_id || null;
    if (f.household_id === NEW_HOUSEHOLD) {
      if (!newHousehold.trim()) { setSaving(false); setError('Name the new household, or choose an existing one.'); return; }
      const { data, error: hErr } = await sb.from('households').insert({ name: newHousehold.trim(), address: f.address.trim() || null }).select('id').single();
      if (hErr || !data) { setSaving(false); setError('Couldn’t create the household.'); return; }
      householdId = data.id;
    }

    const blank = (v: string) => v.trim() || null;
    const row = {
      first_name: f.first_name.trim(),
      last_name: blank(f.last_name),
      preferred_name: blank(f.preferred_name),
      date_of_birth: f.date_of_birth || null,
      email: blank(f.email)?.toLowerCase() ?? null,
      phone: blank(f.phone),
      address: blank(f.address),
      membership_status: f.membership_status || null,
      joined_on: f.joined_on || null,
      household_id: householdId,
      household_role: householdId ? blank(f.household_role) : null,
      emergency_contact_name: blank(f.emergency_contact_name),
      emergency_contact_phone: blank(f.emergency_contact_phone),
      care_lead_id: f.care_lead_id || null,
      tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
      archived: f.archived,
    };

    const query = initial
      ? sb.from('people').update(row).eq('id', initial.id).select(PERSON_COLUMNS).single()
      : sb.from('people').insert(row).select(PERSON_COLUMNS).single();
    const { data, error: pErr } = await query;
    setSaving(false);
    if (pErr || !data) { setError('Couldn’t save. Check your connection and try again.'); return; }
    onSaved(data as Person);
  };

  const activeTeam = team.filter((t) => t.role === 'member' || t.role === 'admin');

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
      <div className="pp-grid2">
        <div><label className="pf-label" htmlFor="pf-first">First name *</label><input id="pf-first" className="pf-input" value={f.first_name} onChange={set('first_name')} required /></div>
        <div><label className="pf-label" htmlFor="pf-last">Last name</label><input id="pf-last" className="pf-input" value={f.last_name} onChange={set('last_name')} /></div>
        <div><label className="pf-label" htmlFor="pf-pref">Known as</label><input id="pf-pref" className="pf-input" value={f.preferred_name} onChange={set('preferred_name')} /></div>
        <div><label className="pf-label" htmlFor="pf-dob">Date of birth</label><input id="pf-dob" className="pf-input" type="date" value={f.date_of_birth} onChange={set('date_of_birth')} style={{ colorScheme: 'dark' }} /></div>
        <div><label className="pf-label" htmlFor="pf-email">Email</label><input id="pf-email" className="pf-input" type="email" value={f.email} onChange={set('email')} /></div>
        <div><label className="pf-label" htmlFor="pf-phone">Phone</label><input id="pf-phone" className="pf-input" type="tel" value={f.phone} onChange={set('phone')} /></div>
      </div>
      <div><label className="pf-label" htmlFor="pf-addr">Address</label><textarea id="pf-addr" className="pf-input" rows={2} value={f.address} onChange={set('address')} /></div>
      <div className="pp-grid2">
        <div>
          <label className="pf-label" htmlFor="pf-status">Connection</label>
          <select id="pf-status" className="pf-input" value={f.membership_status} onChange={set('membership_status')}>
            {MEMBERSHIP_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        <div><label className="pf-label" htmlFor="pf-joined">First came / joined</label><input id="pf-joined" className="pf-input" type="date" value={f.joined_on} onChange={set('joined_on')} style={{ colorScheme: 'dark' }} /></div>
        <div>
          <label className="pf-label" htmlFor="pf-house">Household</label>
          <select id="pf-house" className="pf-input" value={f.household_id} onChange={set('household_id')}>
            <option value="">None</option>
            {households.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            <option value={NEW_HOUSEHOLD}>+ New household…</option>
          </select>
        </div>
        {f.household_id && (
          <div><label className="pf-label" htmlFor="pf-hrole">Role in household</label><input id="pf-hrole" className="pf-input" value={f.household_role} onChange={set('household_role')} placeholder="e.g. Parent, Child, Spouse" /></div>
        )}
        {f.household_id === NEW_HOUSEHOLD && (
          <div><label className="pf-label" htmlFor="pf-hname">New household name</label><input id="pf-hname" className="pf-input" value={newHousehold} onChange={(e) => setNewHousehold(e.target.value)} placeholder="e.g. The Smith family" /></div>
        )}
        <div><label className="pf-label" htmlFor="pf-ecn">Emergency contact</label><input id="pf-ecn" className="pf-input" value={f.emergency_contact_name} onChange={set('emergency_contact_name')} /></div>
        <div><label className="pf-label" htmlFor="pf-ecp">Emergency phone</label><input id="pf-ecp" className="pf-input" type="tel" value={f.emergency_contact_phone} onChange={set('emergency_contact_phone')} /></div>
        <div>
          <label className="pf-label" htmlFor="pf-lead">Pastoral care lead</label>
          <select id="pf-lead" className="pf-input" value={f.care_lead_id} onChange={set('care_lead_id')}>
            <option value="">Not assigned</option>
            {activeTeam.map((t) => <option key={t.user_id} value={t.user_id}>{t.display_name || t.email}</option>)}
          </select>
        </div>
        <div><label className="pf-label" htmlFor="pf-tags">Tags (comma separated)</label><input id="pf-tags" className="pf-input" value={f.tags} onChange={set('tags')} placeholder="e.g. Bereaved, New to faith" /></div>
      </div>
      {initial && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, fontSize: 14 }}>
          <input type="checkbox" checked={f.archived} onChange={set('archived')} style={{ width: 18, height: 18, accentColor: 'var(--pf-gold)' }} />
          Archived (no longer connected — hidden from the main list)
        </label>
      )}
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : initial ? 'Save changes' : 'Add person'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
