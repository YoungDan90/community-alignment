'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { ageOf, daysSince, displayName, fmtDate, fmtDateTime, initials, todayKey } from '@/lib/pastoral/format';
import {
  NOTE_KINDS, PERSON_COLUMNS, membershipLabel,
  type AuditRow, type Concern, type Household, type NoteKind, type PastoralNote, type Person, type SignificantDate, type TeamMember, type PersonCheck } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import { ConcernForm, PersonBadges, PersonRow, Sheet } from '@/components/pastoral/bits';
import PersonForm from '@/components/pastoral/PersonForm';
import FilesPanel from '@/components/pastoral/FilesPanel';
import DatesPanel from '@/components/pastoral/DatesPanel';
import ChecksPanel from '@/components/pastoral/ChecksPanel';
import MembershipPanel from '@/components/pastoral/MembershipPanel';

type Tab = 'notes' | 'safeguarding' | 'dates' | 'checks' | 'files' | 'membership' | 'details' | 'history';
const CONTACT_KINDS = ['visit', 'call', 'message', 'meeting'];

export default function PersonPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { me, isAdmin, canWrite, canSafeguard } = usePastoral();
  const [person, setPerson] = useState<Person | null>(null);
  const [missing, setMissing] = useState(false);
  const [household, setHousehold] = useState<Household | null>(null);
  const [householdPeople, setHouseholdPeople] = useState<Person[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [notes, setNotes] = useState<PastoralNote[]>([]);
  const [concerns, setConcerns] = useState<Concern[]>([]);
  const [flagged, setFlagged] = useState(false);
  const [history, setHistory] = useState<AuditRow[] | null>(null);
  const [dates, setDates] = useState<SignificantDate[]>([]);
  const [checks, setChecks] = useState<PersonCheck[]>([]);
  const [fileCount, setFileCount] = useState(0);
  const [tab, setTab] = useState<Tab>('notes');
  const [editing, setEditing] = useState(false);
  const [raising, setRaising] = useState(false);
  const logged = useRef(false);

  const load = useCallback(async () => {
    const sb = pastoral();
    const { data: p } = await sb.from('people').select(PERSON_COLUMNS).eq('id', id).maybeSingle();
    if (!p) { setMissing(true); return; }
    const person = p as Person;
    const [n, c, h, t, hm, dt, fc, fl, ck] = await Promise.all([
      sb.from('pastoral_notes').select('*').eq('person_id', id).order('created_at', { ascending: false }),
      canSafeguard ? sb.from('safeguarding_concerns').select('*').eq('person_id', id).order('reported_on', { ascending: false }) : Promise.resolve({ data: [] }),
      sb.from('households').select('id, name, address').order('name'),
      sb.from('team_members').select('*'),
      person.household_id
        ? sb.from('people').select(PERSON_COLUMNS).eq('household_id', person.household_id).neq('id', id)
        : Promise.resolve({ data: [] }),
      sb.from('significant_dates').select('*').eq('person_id', id),
      canSafeguard ? sb.from('case_files').select('id', { count: 'exact', head: true }).eq('person_id', id) : Promise.resolve({ count: 0 }),
      sb.rpc('open_concern_person_ids'),
      sb.from('person_checks').select('*').eq('person_id', id).order('expires_on', { nullsFirst: false }),
    ]);
    setPerson(person);
    setNotes((n.data as PastoralNote[]) ?? []);
    setConcerns((c.data as Concern[]) ?? []);
    const all = (h.data as Household[]) ?? [];
    setHouseholds(all);
    setHousehold(all.find((x) => x.id === person.household_id) ?? null);
    setTeam((t.data as TeamMember[]) ?? []);
    setHouseholdPeople((hm.data as Person[]) ?? []);
    setDates((dt.data as SignificantDate[]) ?? []);
    setChecks((ck.data as PersonCheck[]) ?? []);
    setFileCount(fc.count ?? 0);
    setFlagged(((fl.data as string[] | null) ?? []).includes(id));
  }, [id, canSafeguard]);

  useEffect(() => {
    load();
    if (!logged.current) { logged.current = true; pastoral().rpc('log_profile_view', { p_person_id: id }); }
  }, [id, load]);

  useEffect(() => {
    if (tab !== 'history' || history) return;
    pastoral().from('audit_log').select('id, at, user_name, action, table_name, record_id, changes')
      .eq('person_id', id).order('at', { ascending: false }).limit(200)
      .then(({ data }) => setHistory((data as AuditRow[]) ?? []));
  }, [tab, history, id]);

  if (missing) {
    return (
      <div className="pf-page">
        <div className="pf-empty"><span className="pf-empty-icon">◉</span>This person couldn&rsquo;t be found.<br /><Link href="/people" style={{ color: 'var(--pf-gold)' }}>Back to people</Link></div>
      </div>
    );
  }
  if (!person) {
    return <div className="pf-page"><div className="pf-skel" style={{ height: 64, width: 280, marginBottom: 16 }} /><div className="pf-skel" style={{ height: 180, borderRadius: 6 }} /></div>;
  }

  const visibleOpen = concerns.filter((c) => c.status !== 'closed');
  const age = ageOf(person.date_of_birth);
  const careLead = team.find((t) => t.user_id === person.care_lead_id);
  const lastContact = notes.find((n) => CONTACT_KINDS.includes(n.kind));
  const sinceContact = daysSince(lastContact?.created_at);
  const name = person.preferred_name || person.first_name;

  const tabs: [Tab, string][] = [
    ['notes', `Notes (${notes.length})`],
    ...(canSafeguard ? [['safeguarding', `Safeguarding (${concerns.length})`] as [Tab, string]] : []),
    ['dates', `Dates (${dates.length})`],
    ['checks', `Checks${checks.length ? ` (${checks.length})` : ''}`],
    ...(canSafeguard ? [['files', `Files${fileCount ? ` (${fileCount})` : ''}`] as [Tab, string]] : []),
    ['membership', 'Membership'],
    ['details', 'Details'],
    ...(isAdmin ? [['history', 'History'] as [Tab, string]] : []),
  ];

  return (
    <div className="pf-page">
      <div className="pp-head-row" style={{ marginBottom: 14 }}>
        <Link href="/people" className="pf-btn pf-btn--quiet pf-btn--sm">← People</Link>
        {canSafeguard && <Link href={`/export?people=${person.id}`} className="pf-btn pf-btn--quiet pf-btn--sm">Export…</Link>}
      </div>

      <div className="pp-profile-head">
        <span className="pp-avatar pp-avatar--lg" aria-hidden="true">{initials(person)}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 className="pp-profile-name">{displayName(person)}</h1>
          <p className="pf-sub" style={{ marginBottom: 6 }}>
            {[membershipLabel(person.membership_status), age !== null ? `${age} years old` : null, careLead ? `Care lead: ${careLead.display_name || careLead.email}` : null,
              sinceContact !== null ? `Last contact ${sinceContact === 0 ? 'today' : `${sinceContact} days ago`}` : null].filter(Boolean).join(' · ')}
          </p>
          <PersonBadges person={person} hasOpenConcern={flagged} />
        </div>
      </div>

      {flagged && (
        <div className="pp-alert" role="note">
          <span aria-hidden="true">!</span>
          <span>
            {visibleOpen.length > 0 ? (
              <>
                {visibleOpen.length === 1 ? 'There is an open safeguarding concern' : `There are ${visibleOpen.length} open safeguarding concerns`} for {name}.{' '}
                <button onClick={() => setTab('safeguarding')} style={{ background: 'none', border: 0, padding: 0, color: '#ffd0d0', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>View</button>
              </>
            ) : (
              <>A safeguarding concern is open for {name}. {canSafeguard ? 'It’s restricted — ' : ''}speak to a safeguarding lead before acting on anything pastoral.</>
            )}
          </span>
        </div>
      )}

      <div className="pf-tabs" role="tablist" style={{ flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {tabs.map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className="pf-tabbtn" style={{ flexShrink: 0 }} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>

      {tab === 'notes' && (
        <>
          {canWrite && <NoteComposer personId={person.id} team={team} onAdded={(n) => setNotes((prev) => [n, ...prev])} />}
          {notes.length === 0 ? (
            <p className="pp-muted">No notes yet.</p>
          ) : (
            <div className="pp-stack">
              {notes.map((n) => (
                <NoteCard key={n.id} note={n} team={team} canWrite={canWrite} canEdit={n.author_id === me.user_id} canDelete={n.author_id === me.user_id || isAdmin}
                  onChange={(u) => setNotes((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                  onDelete={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'safeguarding' && canSafeguard && (
        <>
          <button className="pf-btn pf-btn--ghost" style={{ marginBottom: 16 }} onClick={() => setRaising(true)}>Record a safeguarding concern</button>
          {concerns.length === 0 ? (
            <p className="pp-muted">{flagged ? 'A restricted concern exists that you can’t open.' : `No concerns recorded for ${name}.`}</p>
          ) : (
            <div className="pp-stack">
              {concerns.map((c) => (
                <Link key={c.id} href={`/safeguarding/${c.id}`} className="pp-person">
                  <div className="pp-person-main">
                    <p className="pp-person-name">{c.title}</p>
                    <p className="pp-person-sub">{[c.category, `raised ${fmtDate(c.reported_on)}`, c.created_by_name].filter(Boolean).join(' · ')}</p>
                  </div>
                  {c.restricted && <span className="pp-badge pp-badge--lock">Restricted</span>}
                  <span className={`pp-badge ${c.status === 'closed' ? 'pp-badge--ok' : 'pp-badge--sg'}`}>{c.status}</span>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'checks' && <ChecksPanel personId={person.id} checks={checks} onChange={setChecks} />}
      {tab === 'dates' && <DatesPanel personId={person.id} dates={dates} onChange={setDates} />}

      {tab === 'files' && canSafeguard && (
        <FilesPanel personId={person.id} onCount={setFileCount}
          concernTitles={Object.fromEntries(concerns.map((c) => [c.id, c.title]))} />
      )}

      {tab === 'membership' && <MembershipPanel person={person} onChanged={load} />}

      {tab === 'details' && (
        editing ? (
          <div className="pf-card">
            <PersonForm initial={person} households={households} team={team} onCancel={() => setEditing(false)}
              onSaved={() => { setEditing(false); load(); }} />
          </div>
        ) : (
          <>
            <div className="pf-card" style={{ marginBottom: 16 }}>
              <dl className="pp-kv">
                {person.preferred_name && <><dt>Full name</dt><dd>{[person.first_name, person.last_name].filter(Boolean).join(' ')}</dd></>}
                <dt>Born</dt><dd>{person.date_of_birth ? `${fmtDate(person.date_of_birth)} (${age})` : '—'}</dd>
                <dt>Email</dt><dd>{person.email ? <a href={`mailto:${person.email}`}>{person.email}</a> : '—'}</dd>
                <dt>Phone</dt><dd>{person.phone ? <a href={`tel:${person.phone}`}>{person.phone}</a> : '—'}</dd>
                <dt>Address</dt><dd style={{ whiteSpace: 'pre-line' }}>{person.address || household?.address || '—'}</dd>
                <dt>Membership</dt><dd>{membershipLabel(person.membership_status)}{person.joined_on ? ` · since ${fmtDate(person.joined_on)}` : ''}</dd>
                {person.background && <><dt>How we know them</dt><dd>{person.background}</dd></>}
                <dt>Emergency</dt><dd>{person.emergency_contact_name ? `${person.emergency_contact_name}${person.emergency_contact_phone ? ` · ${person.emergency_contact_phone}` : ''}` : '—'}</dd>
                <dt>Tags</dt><dd>{person.tags.length ? person.tags.join(', ') : '—'}</dd>
                <dt>Source</dt><dd>{person.community_profile_id ? 'Community app (re-import updates contact details)' : 'Added by the pastoral team'}</dd>
              </dl>
              {canWrite && <button className="pf-btn pf-btn--ghost pf-btn--sm" style={{ marginTop: 16 }} onClick={() => setEditing(true)}>Edit details</button>}
            </div>

            <p className="pf-card-label">Household{household ? ` · ${household.name}` : ''}</p>
            {household ? (
              householdPeople.length ? (
                <div className="pp-stack">
                  {householdPeople.map((p) => <PersonRow key={p.id} person={p} sub={p.household_role ?? undefined} />)}
                </div>
              ) : <p className="pp-muted">No one else in this household yet.</p>
            ) : <p className="pp-muted">Not linked to a household.{canWrite ? ' Use Edit details to add one.' : ''}</p>}

            {isAdmin && !person.archived && (
              <p className="pp-muted" style={{ marginTop: 24 }}>
                To hide someone who has left, edit their details and tick Archived — this keeps their history.
              </p>
            )}
          </>
        )
      )}

      {tab === 'history' && isAdmin && (
        history === null ? <p className="pp-muted">Loading…</p> : history.length === 0 ? <p className="pp-muted">No history yet.</p> : (
          <ul className="pp-list-reset pp-stack">
            {history.map((h) => (
              <li key={h.id} className="pp-note" style={{ padding: '10px 14px' }}>
                <div className="pp-note-meta" style={{ marginBottom: 0 }}>
                  <span style={{ color: 'var(--pf-text-bright)' }}>{h.user_name ?? 'System'}</span>
                  <span>{describeAudit(h)}</span>
                  <span>{fmtDateTime(h.at)}</span>
                </div>
                {h.action === 'download' && h.changes && <p className="pp-diff">{String((h.changes as Record<string, unknown>).file ?? '')}</p>}
                {h.action === 'export' && h.changes && <p className="pp-diff">{String((h.changes as Record<string, unknown>).scope ?? '')}</p>}
                {h.action === 'update' && h.changes && (
                  <p className="pp-diff">Changed: {Object.keys(h.changes).join(', ').replace(/_/g, ' ')}</p>
                )}
              </li>
            ))}
          </ul>
        )
      )}

      {raising && (
        <Sheet title={`Safeguarding concern — ${displayName(person)}`} onClose={() => setRaising(false)}>
          <ConcernForm person={person} onCancel={() => setRaising(false)} onSaved={(c) => { setRaising(false); router.push(`/safeguarding/${c.id}`); }} />
        </Sheet>
      )}
    </div>
  );
}

function describeAudit(h: AuditRow) {
  const what: Record<string, string> = {
    people: 'profile', pastoral_notes: 'a note', safeguarding_concerns: 'a safeguarding concern',
    safeguarding_entries: 'a safeguarding update', households: 'household',
    case_files: 'a file', significant_dates: 'a significant date', concern_leaders: 'a case leader link',
    membership_history: 'a membership change', concern_links: 'a related-case link', person_checks: 'a check or consent',
  };
  const verb: Record<string, string> = { view: 'viewed', insert: 'added', update: 'edited', delete: 'deleted', export: 'exported', download: 'opened' };
  if (h.action === 'export') return 'exported this person’s records';
  return `${verb[h.action] ?? h.action} ${what[h.table_name] ?? h.table_name}`;
}

const teamName = (team: TeamMember[], id: string | null) => {
  const t = team.find((x) => x.user_id === id);
  return t ? t.display_name || t.email : null;
};

function NoteComposer({ personId, team, onAdded }: { personId: string; team: TeamMember[]; onAdded: (n: PastoralNote) => void }) {
  const { me } = usePastoral();
  const [kind, setKind] = useState<NoteKind>('note');
  const [body, setBody] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [assignee, setAssignee] = useState(me.user_id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const people = team.filter((t) => t.role === 'member' || t.role === 'admin');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('pastoral_notes')
      .insert({ person_id: personId, kind, body: body.trim(), follow_up_on: followUp || null, assigned_to: followUp ? assignee : null }).select('*').single();
    setSaving(false);
    if (err || !data) { setError('Couldn’t save the note — please try again.'); return; }
    onAdded(data as PastoralNote);
    setBody(''); setFollowUp(''); setKind('note'); setAssignee(me.user_id);
  };

  return (
    <form onSubmit={save} className="pf-card" style={{ marginBottom: 16 }}>
      <label className="pf-label" htmlFor="pp-note">Add a note</label>
      <textarea id="pp-note" className="pf-input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What happened, how they are, what was prayed for…" />
      <div className="pp-grid2" style={{ marginTop: 10 }}>
        <div>
          <label className="pf-label" htmlFor="pp-kind">Type</label>
          <select id="pp-kind" className="pf-input" value={kind} onChange={(e) => setKind(e.target.value as NoteKind)}>
            {NOTE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div>
          <label className="pf-label" htmlFor="pp-fu">Follow up on (optional)</label>
          <input id="pp-fu" className="pf-input" type="date" min={todayKey()} value={followUp} onChange={(e) => setFollowUp(e.target.value)} style={{ colorScheme: 'dark' }} />
        </div>
        {followUp && (
          <div>
            <label className="pf-label" htmlFor="pp-as">Who follows up?</label>
            <select id="pp-as" className="pf-input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              {people.map((t) => <option key={t.user_id} value={t.user_id}>{t.display_name || t.email}{t.user_id === me.user_id ? ' (me)' : ''}</option>)}
            </select>
          </div>
        )}
      </div>
      {error && <p className="pp-error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
      <button className="pf-btn" style={{ marginTop: 12 }} disabled={saving || !body.trim()}>{saving ? 'Saving…' : 'Save note'}</button>
    </form>
  );
}

function NoteCard({ note, team, canWrite, canEdit, canDelete, onChange, onDelete }: {
  note: PastoralNote; team: TeamMember[]; canWrite: boolean; canEdit: boolean; canDelete: boolean; onChange: (n: PastoralNote) => void; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.body);
  const today = todayKey();
  const people = team.filter((t) => t.role === 'member' || t.role === 'admin');
  const owner = note.assigned_to ?? note.author_id;

  const update = async (fields: Partial<PastoralNote>) => {
    const { data } = await pastoral().from('pastoral_notes').update(fields).eq('id', note.id).select('*').single();
    if (data) onChange(data as PastoralNote);
  };

  const remove = async () => {
    if (!window.confirm('Delete this note? This can’t be undone (the deletion is recorded in the history).')) return;
    const { error } = await pastoral().from('pastoral_notes').delete().eq('id', note.id);
    if (!error) onDelete();
  };

  return (
    <div className="pp-note">
      <div className="pp-note-meta">
        <span className="pp-badge pp-badge--gold">{note.kind}</span>
        <span>{note.author_name} · {fmtDateTime(note.created_at)}</span>
      </div>
      {editing ? (
        <>
          <textarea className="pf-input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="pp-actions" style={{ marginTop: 8 }}>
            <button className="pf-btn pf-btn--sm" disabled={!body.trim()} onClick={async () => { await update({ body: body.trim() }); setEditing(false); }}>Save</button>
            <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => { setBody(note.body); setEditing(false); }}>Cancel</button>
          </div>
        </>
      ) : (
        <p className="pp-note-body">{note.body}</p>
      )}
      {(note.follow_up_on || canEdit || canDelete) && !editing && (
        <div className="pp-followup">
          <span>
            {note.follow_up_on && (
              note.follow_up_done
                ? <span className="pp-badge pp-badge--ok">Followed up</span>
                : <span className={note.follow_up_on < today ? 'pp-overdue' : ''}>Follow up {fmtDate(note.follow_up_on)} · {teamName(team, owner) ?? 'unassigned'}</span>
            )}
          </span>
          <span className="pp-actions">
            {canWrite && note.follow_up_on && !note.follow_up_done && (
              <select className="pf-input" aria-label="Reassign follow-up" value={owner} onChange={(e) => update({ assigned_to: e.target.value })} style={{ minHeight: 36, width: 'auto', padding: '4px 8px', fontSize: 13 }}>
                {people.map((t) => <option key={t.user_id} value={t.user_id}>{t.display_name || t.email}</option>)}
              </select>
            )}
            {canWrite && note.follow_up_on && !note.follow_up_done && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => update({ follow_up_done: true })}>Mark done</button>}
            {canEdit && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setEditing(true)}>Edit</button>}
            {canDelete && <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)' }} onClick={remove}>Delete</button>}
          </span>
        </div>
      )}
    </div>
  );
}
