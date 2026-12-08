'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { displayName, fmtDate } from '@/lib/pastoral/format';
import { PERSON_COLUMNS, type Person } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import { PersonRow } from '@/components/pastoral/bits';

type Hit = { id: string; person_id: string; text: string; when: string };

function Results() {
  const { canSafeguard } = usePastoral();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [term, setTerm] = useState(params.get('q') ?? '');
  const [people, setPeople] = useState<Person[]>([]);
  const [notes, setNotes] = useState<Hit[]>([]);
  const [cases, setCases] = useState<Hit[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = term.trim().replace(/[%,()]/g, ' ');
    if (t.length < 2) { setPeople([]); setNotes([]); setCases([]); return; }
    let live = true;
    (async () => {
      setBusy(true);
      const sb = pastoral();
      const like = `%${t}%`;
      const [p, n, c] = await Promise.all([
        sb.from('people').select(PERSON_COLUMNS)
          .or(`first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like},background.ilike.${like}`).limit(30),
        sb.from('pastoral_notes').select('id, person_id, body, created_at').ilike('body', like).order('created_at', { ascending: false }).limit(20),
        canSafeguard
          ? sb.from('safeguarding_concerns').select('id, person_id, title, created_at').ilike('title', like).limit(20)
          : Promise.resolve({ data: [] as { id: string; person_id: string; title: string; created_at: string }[] }),
      ]);
      if (!live) return;
      const nh = ((n.data ?? []) as { id: string; person_id: string; body: string; created_at: string }[]).map((r) => ({ id: r.id, person_id: r.person_id, text: r.body, when: r.created_at }));
      const ch = ((c.data ?? []) as { id: string; person_id: string; title: string; created_at: string }[]).map((r) => ({ id: r.id, person_id: r.person_id, text: r.title, when: r.created_at }));
      const ids = Array.from(new Set([...nh, ...ch].map((h) => h.person_id)));
      if (ids.length) {
        const { data } = await sb.from('people').select(PERSON_COLUMNS).in('id', ids);
        setNames(new Map(((data ?? []) as Person[]).map((x) => [x.id, displayName(x)])));
      }
      setPeople((p.data as Person[]) ?? []); setNotes(nh); setCases(ch); setBusy(false);
    })();
    return () => { live = false; };
  }, [term, canSafeguard]);

  const snippet = (s: string) => {
    const i = s.toLowerCase().indexOf(term.trim().toLowerCase());
    const a = Math.max(0, i - 40);
    return (a > 0 ? '…' : '') + s.slice(a, a + 140) + (s.length > a + 140 ? '…' : '');
  };
  const none = !busy && term.trim().length >= 2 && !people.length && !notes.length && !cases.length;

  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Search</p>
      <h1 className="pf-title">Find anything</h1>
      <form className="pp-search" onSubmit={(e) => { e.preventDefault(); setTerm(q); }}>
        <span aria-hidden="true">⌕</span>
        <label htmlFor="s-q" className="pf-label" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search</label>
        <input id="s-q" className="pf-input" type="search" autoFocus placeholder="Name, phone, note or case title" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {busy && <p className="pp-muted">Searching…</p>}
      {none && <div className="pf-empty"><span className="pf-empty-icon">⌕</span>Nothing found for &ldquo;{term}&rdquo;.</div>}
      {people.length > 0 && (<><p className="pf-card-label">People</p><div className="pp-stack">{people.map((p) => <PersonRow key={p.id} person={p} />)}</div></>)}
      {notes.length > 0 && (<><p className="pf-card-label" style={{ marginTop: 20 }}>Pastoral notes</p><div className="pp-stack">
        {notes.map((h) => (<Link key={h.id} href={`/people/${h.person_id}`} className="pp-note"><p className="pp-note-meta">{names.get(h.person_id) ?? 'Person'} · {fmtDate(h.when.slice(0, 10))}</p><p className="pp-note-body">{snippet(h.text)}</p></Link>))}
      </div></>)}
      {cases.length > 0 && (<><p className="pf-card-label" style={{ marginTop: 20 }}>Safeguarding cases</p><div className="pp-stack">
        {cases.map((h) => (<Link key={h.id} href={`/safeguarding/${h.id}`} className="pp-note"><p className="pp-note-meta">{names.get(h.person_id) ?? 'Person'} · {fmtDate(h.when.slice(0, 10))}</p><p className="pp-note-body">{h.text}</p></Link>))}
      </div></>)}
    </div>
  );
}

export default function SearchPage() {
  return <Suspense fallback={null}><Results /></Suspense>;
}
