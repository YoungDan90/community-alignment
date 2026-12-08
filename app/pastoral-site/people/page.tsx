'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { ageOf, daysSince, displayName, initials, isUnder18 } from '@/lib/pastoral/format';
import { PERSON_COLUMNS, membershipGroup, membershipLabel, type Household, type Person, type TeamMember } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import { PersonBadges, PersonRow, Sheet, VisitorForm } from '@/components/pastoral/bits';
import PersonForm from '@/components/pastoral/PersonForm';

type Filter = 'all' | 'mine' | 'needs' | 'members' | 'notmember' | 'left' | 'minors' | 'concerns' | 'archived';

const NEEDS_CONTACT_DAYS = 60;

export default function PeoplePage() {
  const { me, canWrite, canSafeguard } = usePastoral();
  const router = useRouter();
  const [people, setPeople] = useState<Person[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [lastContact, setLastContact] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [addingVisitor, setAddingVisitor] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const load = async () => {
    const sb = pastoral();
    const [p, h, t, f, lc] = await Promise.all([
      sb.from('people').select(PERSON_COLUMNS).order('last_name', { nullsFirst: false }).order('first_name'),
      sb.from('households').select('id, name, address').order('name'),
      sb.from('team_members').select('*'),
      sb.rpc('open_concern_person_ids'),
      sb.rpc('last_contact_by_person'),
    ]);
    setPeople((p.data as Person[]) ?? []);
    setHouseholds((h.data as Household[]) ?? []);
    setTeam((t.data as TeamMember[]) ?? []);
    setFlagged(new Set((f.data as string[] | null) ?? []));
    setLastContact(new Map(((lc.data as { person_id: string; last_contact: string }[] | null) ?? []).map((r) => [r.person_id, r.last_contact])));
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const needsContact = (p: Person) =>
    p.care_lead_id === me.user_id && !p.archived && membershipGroup(p.membership_status) !== 'left'
    && (daysSince(lastContact.get(p.id)) ?? 9999) >= NEEDS_CONTACT_DAYS;

  const counts = useMemo(() => ({
    members: people.filter((p) => !p.archived && membershipGroup(p.membership_status) === 'member').length,
    notmember: people.filter((p) => !p.archived && membershipGroup(p.membership_status) === 'not_member').length,
    left: people.filter((p) => membershipGroup(p.membership_status) === 'left').length,
  }), [people]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people.filter((p) => {
      const g = membershipGroup(p.membership_status);
      if (filter === 'archived') { if (!p.archived) return false; }
      else if (filter === 'left') { if (g !== 'left') return false; }
      else if (p.archived || g === 'left') return false;

      if (filter === 'members' && g !== 'member') return false;
      if (filter === 'notmember' && g !== 'not_member') return false;
      if (filter === 'minors' && !isUnder18(p.date_of_birth)) return false;
      if (filter === 'mine' && p.care_lead_id !== me.user_id) return false;
      if (filter === 'needs' && !needsContact(p)) return false;
      if (filter === 'concerns' && !flagged.has(p.id)) return false;
      if (!q) return true;
      return [displayName(p), p.first_name, p.email, p.phone, p.background, ...p.tags].some((v) => v?.toLowerCase().includes(q));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, query, filter, me.user_id, flagged, lastContact]);

  const filters: { id: Filter; label: string; n?: number }[] = [
    { id: 'all', label: 'Everyone' },
    { id: 'members', label: 'Members', n: counts.members },
    { id: 'notmember', label: 'Not a member', n: counts.notmember },
    { id: 'left', label: 'Left', n: counts.left },
    { id: 'mine', label: 'My care list' },
    { id: 'needs', label: 'Needs contact' },
    { id: 'minors', label: 'Under 18' },
    ...(canSafeguard ? [{ id: 'concerns' as Filter, label: 'Safeguarding' }] : []),
    { id: 'archived', label: 'Archived' },
  ];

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
        {canWrite && (
          <div className="pp-actions">
            <button className="pf-btn pf-btn--sm" onClick={() => setAdding(true)}>+ Add person</button>
            <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => setAddingVisitor(true)}>+ Add a visitor</button>
            {canSafeguard && (
              <button className="pf-btn pf-btn--quiet pf-btn--sm" aria-pressed={selecting} onClick={() => { setSelecting((v) => !v); setSelected([]); }}>
                {selecting ? 'Done selecting' : 'Select to export'}
              </button>
            )}
            <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={runImport} disabled={importing}>
              {importing ? 'Importing…' : 'Import from community app'}
            </button>
          </div>
        )}
      </div>

      {toast && <p className="pf-banner" role="status">{toast}</p>}

      <div className="pp-search">
        <span aria-hidden="true">⌕</span>
        <label htmlFor="pp-q" className="pf-label" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search people</label>
        <input id="pp-q" className="pf-input" type="search" placeholder="Search by name, email, phone or tag" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div className="pf-tabs" role="group" aria-label="Filter" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {filters.map((f) => (
          <button key={f.id} className="pf-tabbtn" style={{ flexShrink: 0 }} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}{f.n !== undefined ? ` (${f.n})` : ''}
          </button>
        ))}
      </div>
      {filter === 'needs' && <p className="pp-muted" style={{ margin: '0 0 10px' }}>People on your care list with no visit, call, message or meeting recorded in the last {NEEDS_CONTACT_DAYS} days.</p>}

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
                  <p className="pp-person-sub">{[membershipLabel(p.membership_status), ageOf(p.date_of_birth) !== null ? `${ageOf(p.date_of_birth)} yrs` : null].filter(Boolean).join(' · ')}</p>
                </div>
                <PersonBadges person={p} hasOpenConcern={flagged.has(p.id)} />
              </label>
            ) : (
              <PersonRow key={p.id} person={p} hasOpenConcern={flagged.has(p.id)}
                sub={filter === 'needs' ? `Last contact: ${lastContact.has(p.id) ? `${daysSince(lastContact.get(p.id))} days ago` : 'never recorded'}` : undefined} />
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
          <PersonForm households={households} team={team} onCancel={() => setAdding(false)}
            onSaved={(p) => { setAdding(false); router.push(`/people/${p.id}`); }} />
        </Sheet>
      )}
      {addingVisitor && (
        <Sheet title="Add a visitor" onClose={() => setAddingVisitor(false)}>
          <p className="pp-muted" style={{ marginTop: 0 }}>For someone who isn&rsquo;t a member — a guest, or someone we may need to record a safeguarding concern about. Just the basics; you can add more later.</p>
          <VisitorForm onCancel={() => setAddingVisitor(false)} onSaved={(p) => { setAddingVisitor(false); router.push(`/people/${p.id}`); }} />
        </Sheet>
      )}
    </div>
  );
}
