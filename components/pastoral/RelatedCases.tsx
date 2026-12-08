'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { displayName } from '@/lib/pastoral/format';
import type { Concern, ConcernLink, Person } from '@/lib/pastoral/types';
import { usePastoral } from './PastoralGate';

type CaseRow = Concern & { people: Pick<Person, 'first_name' | 'last_name' | 'preferred_name'> | null };

/** Cases that are connected — e.g. siblings, or the same alleged person. Only cases you can open appear. */
export default function RelatedCases({ concernId }: { concernId: string }) {
  const { me, isAdmin } = usePastoral();
  const [links, setLinks] = useState<ConcernLink[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    const sb = pastoral();
    const [l, c] = await Promise.all([
      sb.from('concern_links').select('*').or(`concern_id.eq.${concernId},related_concern_id.eq.${concernId}`),
      sb.from('safeguarding_concerns').select('*, people(first_name, last_name, preferred_name)').order('reported_on', { ascending: false }),
    ]);
    setLinks((l.data as ConcernLink[]) ?? []);
    setCases((c.data as CaseRow[]) ?? []);
  };
  useEffect(() => { load(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concernId]);

  const otherId = (l: ConcernLink) => (l.concern_id === concernId ? l.related_concern_id : l.concern_id);
  const byId = new Map(cases.map((c) => [c.id, c]));
  const linkedIds = new Set(links.map(otherId));
  const choices = cases.filter((c) => c.id !== concernId && !linkedIds.has(c.id));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pick) return;
    setError('');
    const { error: err } = await pastoral().from('concern_links').insert({ concern_id: concernId, related_concern_id: pick, note: note.trim() || null });
    if (err) { setError('Couldn’t link those cases.'); return; }
    setAdding(false); setPick(''); setNote('');
    load();
  };

  const remove = async (l: ConcernLink) => {
    if (!window.confirm('Unlink these cases? (This is recorded in the history.)')) return;
    await pastoral().from('concern_links').delete().eq('id', l.id);
    load();
  };

  return (
    <section className="pp-section" aria-labelledby="pp-related">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <p className="pf-card-label" id="pp-related" style={{ margin: 0 }}>Related cases</p>
        {!adding && choices.length > 0 && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setAdding(true)}>+ Link a case</button>}
      </div>
      {adding && (
        <form onSubmit={add} className="pf-card" style={{ marginBottom: 12 }}>
          <div className="pp-grid2">
            <div>
              <label className="pf-label" htmlFor="rc-pick">Case</label>
              <select id="rc-pick" className="pf-input" value={pick} onChange={(e) => setPick(e.target.value)} required>
                <option value="">Choose…</option>
                {choices.map((c) => <option key={c.id} value={c.id}>{c.title} — {c.people ? displayName(c.people) : 'Unknown'}</option>)}
              </select>
            </div>
            <div><label className="pf-label" htmlFor="rc-note">How are they connected?</label><input id="rc-note" className="pf-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Siblings, same household" /></div>
          </div>
          {error && <p className="pp-error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
          <div className="pp-actions" style={{ marginTop: 12 }}>
            <button className="pf-btn pf-btn--sm">Link</button>
            <button type="button" className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
      {links.length === 0 ? <p className="pp-muted">No related cases.</p> : (
        <div className="pp-stack">
          {links.map((l) => {
            const c = byId.get(otherId(l));
            if (!c) return null;
            return (
              <div key={l.id} className="pp-person" style={{ cursor: 'default' }}>
                <Link href={`/safeguarding/${c.id}`} className="pp-person-main" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <p className="pp-person-name">{c.title}</p>
                  <p className="pp-person-sub">{[c.people ? displayName(c.people) : 'Unknown', l.note, c.status].filter(Boolean).join(' · ')}</p>
                </Link>
                {(l.added_by === me.user_id || isAdmin) && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => remove(l)}>Unlink</button>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
