'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { addDaysKey, displayName, fmtDate, todayKey } from '@/lib/pastoral/format';
import type { Concern, PastoralNote, Person } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';

type PersonName = Pick<Person, 'first_name' | 'last_name' | 'preferred_name'>;
type NoteWithPerson = PastoralNote & { people: PersonName | null };
type ConcernWithPerson = Concern & { people: PersonName | null };

export default function PastoralHome() {
  const { me } = usePastoral();
  const [followUps, setFollowUps] = useState<NoteWithPerson[]>([]);
  const [concerns, setConcerns] = useState<ConcernWithPerson[]>([]);
  const [recent, setRecent] = useState<NoteWithPerson[]>([]);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const sb = pastoral();
      const personEmbed = 'people(first_name, last_name, preferred_name)';
      const [f, c, r, p] = await Promise.all([
        sb.from('pastoral_notes').select(`*, ${personEmbed}`).eq('follow_up_done', false).not('follow_up_on', 'is', null)
          .lte('follow_up_on', addDaysKey(todayKey(), 7)).order('follow_up_on').limit(30),
        sb.from('safeguarding_concerns').select(`*, ${personEmbed}`).neq('status', 'closed').order('updated_at', { ascending: false }),
        sb.from('pastoral_notes').select(`*, ${personEmbed}`).order('created_at', { ascending: false }).limit(8),
        sb.from('people').select('id', { count: 'exact', head: true }).eq('archived', false),
      ]);
      setFollowUps((f.data as NoteWithPerson[]) ?? []);
      setConcerns((c.data as ConcernWithPerson[]) ?? []);
      setRecent((r.data as NoteWithPerson[]) ?? []);
      setPeopleCount(p.count ?? 0);
      setLoading(false);
    })();
  }, []);

  const markDone = async (id: string) => {
    setFollowUps((prev) => prev.filter((n) => n.id !== id));
    await pastoral().from('pastoral_notes').update({ follow_up_done: true }).eq('id', id);
  };

  const today = todayKey();
  const firstName = me.display_name?.trim() || '';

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

      <div className="pp-actions" style={{ marginBottom: 24 }}>
        <Link href="/people" className="pf-btn">Find a person</Link>
        <Link href="/safeguarding?new=1" className="pf-btn pf-btn--ghost">Record a concern</Link>
      </div>

      {concerns.length > 0 && (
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
                <span className="pp-badge pp-badge--sg">{c.status}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="pp-section" aria-labelledby="pp-follow">
        <p className="pf-card-label" id="pp-follow">Follow-ups due this week</p>
        {followUps.length === 0 ? (
          <p className="pp-muted">Nothing due. Follow-up dates set on notes appear here.</p>
        ) : (
          <div className="pp-stack">
            {followUps.map((n) => (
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
                  <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => markDone(n.id)}>Mark done</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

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
