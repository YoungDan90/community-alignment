'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { displayName, fmtDate, fmtDateTime, todayKey } from '@/lib/pastoral/format';
import {
  AGENCIES, CONCERN_CATEGORIES, CONCERN_STATUSES, ENTRY_KINDS,
  type Concern, type ConcernEntry, type ConcernLeader, type ConcernStatus, type EntryKind, type Person, type TeamMember,
} from '@/lib/pastoral/types';
import FilesPanel from '@/components/pastoral/FilesPanel';
import LeadersPanel from '@/components/pastoral/LeadersPanel';
import RelatedCases from '@/components/pastoral/RelatedCases';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import NoAccess from '@/components/pastoral/NoAccess';

type ConcernWithPerson = Concern & { people: Pick<Person, 'id' | 'first_name' | 'last_name' | 'preferred_name'> | null };

function ConcernPageInner() {
  const { id } = useParams<{ id: string }>();
  const { me, isDsl } = usePastoral();
  const [concern, setConcern] = useState<ConcernWithPerson | null>(null);
  const [entries, setEntries] = useState<ConcernEntry[]>([]);
  const [leaders, setLeaders] = useState<ConcernLeader[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const sb = pastoral();
    const [c, e, l, t] = await Promise.all([
      sb.from('safeguarding_concerns').select('*, people(id, first_name, last_name, preferred_name)').eq('id', id).maybeSingle(),
      sb.from('safeguarding_entries').select('*').eq('concern_id', id).order('occurred_on').order('created_at'),
      sb.from('concern_leaders').select('*').eq('concern_id', id).order('created_at'),
      sb.from('team_members').select('*'),
    ]);
    if (!c.data) { setMissing(true); return; }
    setConcern(c.data as ConcernWithPerson);
    setEntries((e.data as ConcernEntry[]) ?? []);
    setLeaders((l.data as ConcernLeader[]) ?? []);
    setTeam((t.data as TeamMember[]) ?? []);
    if (c.data.person_id) pastoral().rpc('log_profile_view', { p_person_id: c.data.person_id });
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const updateMeta = async (fields: Partial<Pick<Concern, 'status' | 'category' | 'title' | 'restricted'>>) => {
    setError('');
    const { error: err } = await pastoral().from('safeguarding_concerns').update(fields).eq('id', id);
    if (err) { setError('Couldn’t update — please try again.'); return; }
    load(); // status changes add a timeline entry server-side
  };

  if (missing) {
    return <div className="pf-page"><div className="pf-empty"><span className="pf-empty-icon">◆</span>This concern couldn&rsquo;t be found.<br /><Link href="/safeguarding" style={{ color: 'var(--pf-gold)' }}>Back to safeguarding</Link></div></div>;
  }
  if (!concern) return <div className="pf-page"><div className="pf-skel" style={{ height: 200, borderRadius: 6 }} /></div>;

  return (
    <div className="pf-page">
      <div className="pp-head-row" style={{ marginBottom: 14 }}>
        <Link href="/safeguarding" className="pf-btn pf-btn--quiet pf-btn--sm">← Safeguarding</Link>
        <Link href={`/export?concern=${concern.id}`} className="pf-btn pf-btn--quiet pf-btn--sm">Export case…</Link>
      </div>

      <div className="pf-head">
        <p className="pf-eyebrow">Safeguarding concern</p>
        <h1 className="pf-title">{concern.title}</h1>
        <p className="pf-sub">
          About{' '}
          {concern.people
            ? <Link href={`/people/${concern.people.id}`} style={{ color: 'var(--pf-gold)' }}>{displayName(concern.people)}</Link>
            : 'Unknown person'}
          {' · '}raised {fmtDate(concern.reported_on)}{concern.reported_by ? ` by ${concern.reported_by}` : ''} · recorded by {concern.created_by_name}
        </p>
      </div>

      {concern.restricted && (
        <div className="pp-alert" role="note">
          <span aria-hidden="true">!</span>
          <span><strong>Restricted case.</strong> Only safeguarding leads, whoever raised it and the leaders linked below can open it. Everyone else on the team can see only that a concern exists.</span>
        </div>
      )}

      <div className="pp-grid2" style={{ marginBottom: 20 }}>
        <div>
          <label className="pf-label" htmlFor="sg-status">Status</label>
          <select id="sg-status" className="pf-input" value={concern.status} onChange={(e) => updateMeta({ status: e.target.value as ConcernStatus })}>
            {CONCERN_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className="pf-label" htmlFor="sg-cat">Category</label>
          <select id="sg-cat" className="pf-input" value={concern.category ?? ''} onChange={(e) => updateMeta({ category: e.target.value || null })}>
            <option value="">Not set</option>
            {CONCERN_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="pp-error" role="alert">{error}</p>}

      {(isDsl || concern.created_by === me.user_id) && (
        <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', minHeight: 44, marginBottom: 20 }}>
          <input type="checkbox" checked={concern.restricted} onChange={(e) => updateMeta({ restricted: e.target.checked })} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--pf-gold)', flexShrink: 0 }} />
          <span>
            <span style={{ display: 'block', fontSize: 14, color: 'var(--pf-text-bright)' }}>Restrict this case</span>
            <span className="pp-muted" style={{ fontSize: 12 }}>Limit it to safeguarding leads, you and the leaders you link. Linking someone below gives them access.</span>
          </span>
        </label>
      )}

      <LeadersPanel concernId={concern.id} leaders={leaders} team={team} onChange={setLeaders} />

      <RelatedCases concernId={concern.id} />

      <p className="pf-card-label">Original account</p>
      <div className="pp-original">
        <p className="pp-entry-body">{concern.description}</p>
        <p className="pp-muted" style={{ margin: '10px 0 0', fontSize: 12 }}>Recorded {fmtDateTime(concern.created_at)} · cannot be edited</p>
      </div>

      <p className="pf-card-label">Timeline</p>
      {entries.length === 0 ? (
        <p className="pp-muted" style={{ marginBottom: 16 }}>No updates yet. Record every action, conversation, referral and decision below.</p>
      ) : (
        <ol className="pp-timeline" style={{ marginBottom: 20 }}>
          {entries.map((e) => (
            <li key={e.id} className={`pp-entry pp-entry--${e.kind}`}>
              <p className="pp-entry-meta">
                {fmtDate(e.occurred_on)} · {ENTRY_KINDS.find((k) => k.id === e.kind)?.label ?? 'Status'}
                {e.agency ? ` to ${e.agency}` : ''} · {e.author_name}
              </p>
              <p className="pp-entry-body">{e.body}</p>
            </li>
          ))}
        </ol>
      )}

      <p className="pf-card-label">Add to the timeline</p>
      <EntryComposer concernId={concern.id} onAdded={(e) => setEntries((prev) => [...prev, e].sort((a, b) => (a.occurred_on + a.created_at).localeCompare(b.occurred_on + b.created_at)))} />

      <p className="pf-card-label" style={{ marginTop: 28 }}>Files &amp; screenshots</p>
      {concern.people && <FilesPanel personId={concern.people.id} concernId={concern.id} />}
    </div>
  );
}

function EntryComposer({ concernId, onAdded }: { concernId: string; onAdded: (e: ConcernEntry) => void }) {
  const [kind, setKind] = useState<Exclude<EntryKind, 'status'>>('update');
  const [body, setBody] = useState('');
  const [agency, setAgency] = useState('');
  const [occurredOn, setOccurredOn] = useState(todayKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!body.trim()) return;
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('safeguarding_entries').insert({
      concern_id: concernId, kind, body: body.trim(), occurred_on: occurredOn,
      agency: kind === 'referral' ? agency || null : null,
    }).select('*').single();
    setSaving(false);
    if (err || !data) { setError('Couldn’t save — nothing was recorded. Please try again.'); return; }
    onAdded(data as ConcernEntry);
    setBody(''); setAgency(''); setKind('update'); setOccurredOn(todayKey());
  };

  return (
    <form onSubmit={save} className="pf-card pf-card--accent">
      <div className="pp-grid2">
        <div>
          <label className="pf-label" htmlFor="sg-kind">Type</label>
          <select id="sg-kind" className="pf-input" value={kind} onChange={(e) => setKind(e.target.value as Exclude<EntryKind, 'status'>)}>
            {ENTRY_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div>
          <label className="pf-label" htmlFor="sg-date">Date it happened</label>
          <input id="sg-date" className="pf-input" type="date" max={todayKey()} value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} style={{ colorScheme: 'dark' }} required />
        </div>
        {kind === 'referral' && (
          <div>
            <label className="pf-label" htmlFor="sg-agency">Referred to</label>
            <select id="sg-agency" className="pf-input" value={agency} onChange={(e) => setAgency(e.target.value)} required>
              <option value="">Choose…</option>
              {AGENCIES.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        )}
      </div>
      <label className="pf-label" htmlFor="sg-body" style={{ marginTop: 12 }}>
        {kind === 'referral' ? 'Referral details (who you spoke to, reference number, advice given)' : 'What happened'}
      </label>
      <textarea id="sg-body" className="pf-input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} required />
      <p className="pp-muted" style={{ margin: '6px 0 0' }}>Timeline entries can&rsquo;t be edited or deleted. To correct something, add a new entry.</p>
      {error && <p className="pp-error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
      <button className="pf-btn" style={{ marginTop: 12 }} disabled={saving || !body.trim()}>{saving ? 'Saving…' : 'Add entry'}</button>
    </form>
  );
}

export default function ConcernPage() {
  const { canSafeguard } = usePastoral();
  if (!canSafeguard) return <NoAccess what="Safeguarding" />;
  return <ConcernPageInner />;
}
