'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { ageOf, displayName, initials, isUnder18 } from '@/lib/pastoral/format';
import { PERSON_COLUMNS, type Household, type Person, type TeamMember } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import { PersonBadges, PersonRow, Sheet } from '@/components/pastoral/bits';
import PersonForm from '@/components/pastoral/PersonForm';

type Filter = 'all' | 'members' | 'visitors' | 'minors' | 'mine' | 'concerns' | 'archived';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Everyone' },
  { id: 'mine', label: 'My care list' },
  { id: 'members', label: 'Members' },
  { id: 'visitors', label: 'Visitors' },
  { id: 'minors', label: 'Under 18' },
  { id: 'concerns', label: 'Safeguarding' },
  { id: 'archived', label: 'Archived' },
];

export default function PeoplePage() {
  const { me } = usePastoral();
  const router = useRouter();
  const [people, setPeople] = useState<Person[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [openConcernIds, setOpenConcernIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const load = async () => {
    const sb = pastoral();
    const [p, h, t, c] = await Promise.all([
      sb.from('people').select(PERSON_COLUMNS).order('last_name', { nullsFirst: false }).order('first_name'),
      sb.from('households').select('id, name, address').order('name'),
      sb.from('team_members').select('*'),
      sb.from('safeguarding_concerns').select('person_id').neq('status', 'closed'),
    ]);
    setPeople((p.data as Person[]) ?? []);
    setHouseholds((h.data as Household[]) ?? []);
    setTeam((t.data as TeamMember[]) ?? []);
    setOpenConcernIds(new Set(((c.data as { person_id: string }[]) ?? []).map((r) => r.person_id)));
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter((p) => {
      if (filter === 'archived' ? !p.archived : p.archived) return false;
      if (filter === 'members' && !['member', 'leader'].includes(p.membership_status ?? '')) return false;
      if (filter === 'visitors' && !['visitor', 'attendee'].includes(p.membership_status ?? '')) return false;
      if (filter === 'minors' && !isUnder18(p.date_of_birth)) return false;
      if (filter === 'mine' && p.care_lead_id !== me.user_id) return false;
      if (filter === 'concerns' && !openConcernIds.has(p.id)) return false;
      if (!q) return true;
      return [displayName(p), p.first_name, p.email, p.phone, ...p.tags].some((v) => v?.toLowerCase().includes(q));
    });
  }, [people, query, filter, me.user_id, openConcernIds]);

  const runImport = async () => {
    setImporting(true); setToast('');
    const { data: { session } } = await pastoral().auth.getSession();
    const res = await fetch('/api/pastoral/import', { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token ?? ''}` } });
    const json = await res.json().catch(() => ({}));
    setImporting(false);
    if (!res.ok) { setToast(json.error ?? 'Import failed.'); return; }
    setToast(`Imported from the community app: ${json.created} added, ${json.updated} updated.`);
    load();
  };

  return (
    <div className="pf-page">
      <div className="pp-head-row">
        <div>
          <p className="pf-eyebrow">People</p>
          <h1 className="pf-title">Everyone in our care</h1>
        </div>
        <div className="pp-actions">
          <button className="pf-btn pf-btn--sm" onClick={() => setAdding(true)}>+ Add person</button>
          <button className="pf-btn pf-btn--quiet pf-btn--sm" aria-pressed={selecting} onClick={() => { setSelecting((v) => !v); setSelected([]); }}>
            {selecting ? 'Done selecting' : 'Select to export'}
          </button>
          <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={runImport} disabled={importing}>
            {importing ? 'Importing…' : 'Import from community app'}
          </button>
        </div>
      </div>

      {toast && <p className="pf-banner" role="status">{toast}</p>}

      <div className="pp-search">
        <span aria-hidden="true">⌕</span>
        <label htmlFor="pp-q" className="pf-label" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search people</label>
        <input id="pp-q" className="pf-input" type="search" placeholder="Search by name, email, phone or tag" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div className="pf-tabs" role="group" aria-label="Filter" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {FILTERS.map((f) => (
          <button key={f.id} className="pf-tabbtn" style={{ flexShrink: 0 }} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>

      {loading ? (
        [0, 1, 2, 3].map((i) => <div key={i} className="pf-skel" style={{ height: 64, marginBottom: 8, borderRadius: 6 }} />)
      ) : shown.length === 0 ? (
        <div className="pf-empty">
          <span className="pf-empty-icon">◉</span>
          {people.length === 0 ? 'No one here yet — import from the community app or add someone.' : 'No one matches.'}
        </div>
      ) : (
        <>
          <p className="pp-muted" style={{ margin: '0 0 8px' }}>{shown.length} {shown.length === 1 ? 'person' : 'people'}</p>
          {selecting && (
            <p className="pp-muted" style={{ margin: '0 0 8px' }}>
              Tick the people to include.{' '}
              <button className="pp-linkbtn" onClick={() => setSelected(shown.map((p) => p.id))}>Select all {shown.length}</button>
              {selected.length > 0 && <> · <button className="pp-linkbtn" onClick={() => setSelected([])}>Clear</button></>}
            </p>
          )}
          <div className="pp-stack">
            {shown.map((p) => selecting ? (
              <label key={p.id} className={`pp-person pp-person--select${selected.includes(p.id) ? ' is-selected' : ''}`}>
                <input type="checkbox" checked={selected.includes(p.id)}
                  onChange={(e) => setSelected((cur) => e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id))} />
                <span className="pp-avatar" aria-hidden="true">{initials(p)}</span>
                <div className="pp-person-main">
                  <p className="pp-person-name">{displayName(p)}</p>
                  <p className="pp-person-sub">{[p.membership_status, ageOf(p.date_of_birth) !== null ? `${ageOf(p.date_of_birth)} yrs` : null].filter(Boolean).join(' · ')}</p>
                </div>
                <PersonBadges person={p} hasOpenConcern={openConcernIds.has(p.id)} />
              </label>
            ) : (
              <PersonRow key={p.id} person={p} hasOpenConcern={openConcernIds.has(p.id)} />
            ))}
          </div>
          {selecting && selected.length > 0 && (
            <div className="pp-selectbar" role="region" aria-label="Selection">
              <span>{selected.length} selected</span>
              <button className="pf-btn pf-btn--sm" onClick={() => router.push(`/export?people=${selected.join(',')}`)}>Export {selected.length === 1 ? 'record' : 'records'}…</button>
            </div>
          )}
        </>
      )}

      {adding && (
        <Sheet title="Add a person" onClose={() => setAdding(false)}>
          <PersonForm
            households={households}
            team={team}
            onCancel={() => setAdding(false)}
            onSaved={(p) => { setAdding(false); router.push(`/people/${p.id}`); }}
          />
        </Sheet>
      )}
    </div>
  );
}
