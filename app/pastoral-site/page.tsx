'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { addDaysKey, daysSince, daysUntil, displayName, fmtDate, nextOccurrence, relativeDay, todayKey } from '@/lib/pastoral/format';
import { membershipGroup, type Concern, type ConcernLeader, type PastoralNote, type Person, type Policy, type PolicyAck, type SignificantDate } from '@/lib/pastoral/types';
import { kindLabel } from '@/components/pastoral/DatesPanel';
import { usePastoral } from '@/components/pastoral/PastoralGate';

type PersonName = Pick<Person, 'first_name' | 'last_name' | 'preferred_name'>;
type NoteWithPerson = PastoralNote & { people: PersonName | null };
type ConcernWithPerson = Concern & { people: PersonName | null };

const NEEDS_CONTACT_DAYS = 60;

export default function PastoralHome() {
  const { me, canWrite, canSafeguard } = usePastoral();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [followUps, setFollowUps] = useState<NoteWithPerson[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [concerns, setConcerns] = useState<ConcernWithPerson[]>([]);
  const [recent, setRecent] = useState<NoteWithPerson[]>([]);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [dates, setDates] = useState<(SignificantDate & { people: PersonName | null })[]>([]);
  const [unread, setUnread] = useState<Policy[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [careList, setCareList] = useState<Person[]>([]);
  const [lastContact, setLastContact] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    (async () => {
      const sb = pastoral();
      const personEmbed = 'people(first_name, last_name, preferred_name)';
      const [f, c, r, p, d, pol, ack, lead, care, lc] = await Promise.all([
        sb.from('pastoral_notes').select(`*, ${personEmbed}`).eq('follow_up_done', false).not('follow_up_on', 'is', null)
          .lte('follow_up_on', addDaysKey(todayKey(), 7)).order('follow_up_on').limit(60),
        canSafeguard ? sb.from('safeguarding_concerns').select(`*, ${personEmbed}`).neq('status', 'closed').order('updated_at', { ascending: false }) : Promise.resolve({ data: [] }),
        sb.from('pastoral_notes').select(`*, ${personEmbed}`).order('created_at', { ascending: false }).limit(8),
        sb.from('people').select('id', { count: 'exact', head: true }).eq('archived', false),
        sb.from('significant_dates').select(`*, ${personEmbed}`),
        sb.from('policies').select('*'),
        sb.from('policy_acknowledgements').select('*').eq('user_id', me.user_id),
        canSafeguard ? sb.from('concern_leaders').select('concern_id').eq('team_user_id', me.user_id) : Promise.resolve({ data: [] }),
        sb.from('people').select('id, first_name, last_name, preferred_name, membership_status, archived, care_lead_id').eq('care_lead_id', me.user_id).eq('archived', false),
        sb.rpc('last_contact_by_person'),
      ]);
      const acked = new Set(((ack.data as PolicyAck[]) ?? []).map((a) => `${a.policy_id}:${a.version}`));
      setUnread(((pol.data as Policy[]) ?? []).filter((x) => !acked.has(`${x.id}:${x.version}`)));
      setDates((d.data as (SignificantDate & { people: PersonName | null })[]) ?? []);
      setMine(new Set(((lead.data as Pick<ConcernLeader, 'concern_id'>[]) ?? []).map((l) => l.concern_id)));
      setFollowUps((f.data as NoteWithPerson[]) ?? []);
      setConcerns((c.data as ConcernWithPerson[]) ?? []);
      setRecent((r.data as NoteWithPerson[]) ?? []);
      setPeopleCount(p.count ?? 0);
      setCareList((care.data as Person[]) ?? []);
      setLastContact(new Map(((lc.data as { person_id: string; last_contact: string }[] | null) ?? []).map((x) => [x.person_id, x.last_contact])));
      setLoading(false);
    })();
  }, [me.user_id, canSafeguard]);

  const markDone = async (id: string) => {
    setFollowUps((prev) => prev.filter((n) => n.id !== id));
    await pastoral().from('pastoral_notes').update({ follow_up_done: true }).eq('id', id);
  };

  const today = todayKey();
  const firstName = me.display_name?.trim() || '';

  const myFollowUps = useMemo(() => followUps.filter((n) => (n.assigned_to ?? n.author_id) === me.user_id), [followUps, me.user_id]);
  const shownFollowUps = showAll ? followUps : myFollowUps;

  const needsContact = useMemo(() =>
    careList
      .filter((p) => membershipGroup(p.membership_status) !== 'left' && (daysSince(lastContact.get(p.id)) ?? 9999) >= NEEDS_CONTACT_DAYS)
      .sort((a, b) => (daysSince(lastContact.get(b.id)) ?? 9999) - (daysSince(lastContact.get(a.id)) ?? 9999))
      .slice(0, 5),
  [careList, lastContact]);

  const soon = dates
    .map((d) => ({ d, when: nextOccurrence(d.event_date, d.repeats_yearly, today) }))
    .filter((x): x is { d: typeof x.d; when: string } => !!x.when && daysUntil(x.when, today) <= 30)
    .sort((a, b) => a.when.localeCompare(b.when))
    .slice(0, 6);

  if (loading) {
    return (
      <div className="pf-page">
        <div className="pf-skel" style={{ height: 28, width: 220, marginBottom: 20 }} />
        {[0, 1, 2].map((i) => <div key={i} className="pf-skel" style={{ height: 64, marginBottom: 8, borderRadius: 6 }} />)}
      </div>
    );
  }

  return (
    <div className="pf-page">
      <div className="pf-head">
        <p className="pf-eyebrow">Pastoral care</p>
        <h1 className="pf-title">{firstName ? `Hello, ${firstName}` : 'Hello'}</h1>
        <p className="pf-sub">{peopleCount} people in your care · everything here is confidential.</p>
      </div>

      <form className="pp-search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`); }}>
        <span aria-hidden="true">⌕</span>
        <label htmlFor="pp-home-q" className="pf-label" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search</label>
        <input id="pp-home-q" className="pf-input" type="search" placeholder="Search people, notes and cases" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>

      {unread.length > 0 && (
        <Link href={`/policies/${unread[0].slug}`} className="pp-alert" style={{ textDecoration: 'none', marginBottom: 20 }}>
          <span aria-hidden="true">§</span>
          <span><strong>Please read and acknowledge:</strong> {unread.map((u) => u.title).join(', ')}. It takes a couple of minutes and helps keep people&rsquo;s information safe.</span>
        </Link>
      )}

      <div className="pp-actions" style={{ marginBottom: 24 }}>
        <Link href="/people" className="pf-btn">Find a person</Link>
        {canSafeguard && <Link href="/safeguarding?new=1" className="pf-btn pf-btn--ghost">Record a concern</Link>}
      </div>

      {canSafeguard && concerns.length > 0 && (
        <section className="pp-section" aria-labelledby="pp-open">
          <p className="pf-card-label" id="pp-open">Open safeguarding ({concerns.length})</p>
          <div className="pp-stack">
            {concerns.slice(0, 6).map((c) => (
              <Link key={c.id} href={`/safeguarding/${c.id}`} className="pp-person">
                <span className="pp-avatar" aria-hidden="true" style={{ color: '#f0a0a0', borderColor: 'rgba(224,112,112,.45)', background: 'rgba(224,112,112,.1)' }}>!</span>
                <div className="pp-person-main">
                  <p className="pp-person-name">{c.title}</p>
                  <p className="pp-person-sub">{c.people ? displayName(c.people) : 'Unknown'} · raised {fmtDate(c.reported_on)}</p>
                </div>
                {c.restricted && <span className="pp-badge pp-badge--lock">Restricted</span>}
                {mine.has(c.id) && <span className="pp-badge pp-badge--gold">You</span>}
                <span className="pp-badge pp-badge--sg">{c.status}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {soon.length > 0 && (
        <section className="pp-section" aria-labelledby="pp-dates">
          <p className="pf-card-label" id="pp-dates">Significant dates coming up</p>
          <div className="pp-stack">
            {soon.map(({ d, when }) => {
              const n = daysUntil(when, today);
              return (
                <Link key={d.id} href={`/people/${d.person_id}`} className="pp-person">
                  <div className="pp-datebox" aria-hidden="true">
                    <b>{new Date(`${when}T12:00:00`).getDate()}</b>
                    <span>{new Date(`${when}T12:00:00`).toLocaleDateString('en-GB', { month: 'short' })}</span>
                  </div>
                  <div className="pp-person-main">
                    <p className="pp-person-name">{d.title}</p>
                    <p className="pp-person-sub">{d.people ? displayName(d.people) : 'Unknown'} · {kindLabel(d.kind)} · {fmtDate(when)}</p>
                  </div>
                  <span className={`pp-badge ${n <= 3 ? 'pp-badge--sg' : 'pp-badge--gold'}`}>{relativeDay(n)}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="pp-section" aria-labelledby="pp-follow">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
          <p className="pf-card-label" id="pp-follow" style={{ margin: 0 }}>Follow-ups due this week</p>
          <span className="pp-actions" role="group" aria-label="Whose follow-ups">
            <button className="pf-tabbtn" aria-pressed={!showAll} onClick={() => setShowAll(false)}>Mine ({myFollowUps.length})</button>
            <button className="pf-tabbtn" aria-pressed={showAll} onClick={() => setShowAll(true)}>Everyone ({followUps.length})</button>
          </span>
        </div>
        {shownFollowUps.length === 0 ? (
          <p className="pp-muted">{showAll ? 'Nothing due.' : 'Nothing assigned to you this week.'} Follow-up dates set on notes appear here.</p>
        ) : (
          <div className="pp-stack">
            {shownFollowUps.map((n) => (
              <div key={n.id} className="pp-note">
                <div className="pp-note-meta">
                  <Link href={`/people/${n.person_id}`} style={{ color: 'var(--pf-text-bright)', fontSize: 14 }}>{n.people ? displayName(n.people) : 'Unknown'}</Link>
                  <span className={n.follow_up_on! < today ? 'pp-overdue' : ''}>
                    {n.follow_up_on! < today ? 'Overdue · ' : n.follow_up_on === today ? 'Today · ' : ''}{fmtDate(n.follow_up_on)}
                  </span>
                </div>
                <p className="pp-note-body" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</p>
                <div className="pp-followup">
                  <span className="pp-muted">From {n.author_name}</span>
                  {canWrite && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => markDone(n.id)}>Mark done</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {needsContact.length > 0 && (
        <section className="pp-section" aria-labelledby="pp-needs">
          <p className="pf-card-label" id="pp-needs">On your care list — no recent contact</p>
          <div className="pp-stack">
            {needsContact.map((p) => {
              const d = daysSince(lastContact.get(p.id));
              return (
                <Link key={p.id} href={`/people/${p.id}`} className="pp-person">
                  <div className="pp-person-main">
                    <p className="pp-person-name">{displayName(p)}</p>
                    <p className="pp-person-sub">{d === null ? 'No visit, call or message recorded' : `Last contact ${d} days ago`}</p>
                  </div>
                  <span className="pp-badge pp-badge--gold">Reach out</span>
                </Link>
              );
            })}
          </div>
          <Link href="/people" className="pp-linkbtn">See everyone who needs contact →</Link>
        </section>
      )}

      <section className="pp-section" aria-labelledby="pp-recent">
        <p className="pf-card-label" id="pp-recent">Recent notes</p>
        {recent.length === 0 ? (
          <p className="pp-muted">No notes yet. Open someone&rsquo;s profile to add the first one.</p>
        ) : (
          <div className="pp-stack">
            {recent.map((n) => (
              <Link key={n.id} href={`/people/${n.person_id}`} className="pp-note" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="pp-note-meta">
                  <span style={{ color: 'var(--pf-text-bright)', fontSize: 14 }}>{n.people ? displayName(n.people) : 'Unknown'}</span>
                  <span className="pp-badge">{n.kind}</span>
                  <span>{n.author_name} · {fmtDate(n.created_at)}</span>
                </div>
                <p className="pp-note-body" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
