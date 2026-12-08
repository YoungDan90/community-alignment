'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { fmtDate } from '@/lib/pastoral/format';
import type { Policy, PolicyAck } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import { Sheet } from '@/components/pastoral/bits';

export default function PoliciesPage() {
  const { me, isAdmin } = usePastoral();
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [acks, setAcks] = useState<PolicyAck[]>([]);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    const sb = pastoral();
    const [p, a] = await Promise.all([
      sb.from('policies').select('*').order('created_at'),
      sb.from('policy_acknowledgements').select('*'),
    ]);
    setPolicies((p.data as Policy[]) ?? []);
    setAcks((a.data as PolicyAck[]) ?? []);
  };
  useEffect(() => { load(); }, []);

  const mineFor = (p: Policy) => acks.find((a) => a.policy_id === p.id && a.version === p.version && a.user_id === me.user_id);

  return (
    <div className="pf-page">
      <div className="pp-head-row">
        <div>
          <p className="pf-eyebrow">Policies</p>
          <h1 className="pf-title">How we handle people&rsquo;s information</h1>
          <p className="pf-sub">Everyone on the pastoral team reads and acknowledges these.</p>
        </div>
        {isAdmin && <button className="pf-btn pf-btn--sm" onClick={() => setCreating(true)}>+ New policy</button>}
      </div>

      {policies === null ? (
        <div className="pf-skel" style={{ height: 80, borderRadius: 6 }} />
      ) : policies.length === 0 ? (
        <div className="pf-empty"><span className="pf-empty-icon">§</span>No policies yet.</div>
      ) : (
        <div className="pp-stack">
          {policies.map((p) => {
            const ok = !!mineFor(p);
            return (
              <Link key={p.id} href={`/policies/${p.slug}`} className="pp-person">
                <span className="pp-avatar" aria-hidden="true">§</span>
                <div className="pp-person-main">
                  <p className="pp-person-name">{p.title}</p>
                  <p className="pp-person-sub">
                    Version {p.version}{p.effective_on ? ` · effective ${fmtDate(p.effective_on)}` : ''}{p.review_due ? ` · review ${fmtDate(p.review_due)}` : ''}
                  </p>
                </div>
                <span className={`pp-badge ${ok ? 'pp-badge--ok' : 'pp-badge--sg'}`}>{ok ? 'Acknowledged' : 'Please read'}</span>
              </Link>
            );
          })}
        </div>
      )}

      {creating && (
        <Sheet title="New policy" onClose={() => setCreating(false)}>
          <NewPolicy onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />
        </Sheet>
      )}
    </div>
  );
}

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function NewPolicy({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = slugify(title);
    if (slug.length < 3 || !body.trim()) { setError('Give it a title and some text.'); return; }
    setSaving(true); setError('');
    const { error: err } = await pastoral().from('policies').insert({ title: title.trim(), slug, body: body.trim() });
    setSaving(false);
    if (err) { setError(err.code === '23505' ? 'A policy with that title already exists.' : 'Couldn’t save — please try again.'); return; }
    onSaved();
  };

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
      <div><label className="pf-label" htmlFor="np-title">Title</label><input id="np-title" className="pf-input" value={title} onChange={(e) => setTitle(e.target.value)} required /></div>
      <div>
        <label className="pf-label" htmlFor="np-body">Text</label>
        <textarea id="np-body" className="pf-input" rows={12} value={body} onChange={(e) => setBody(e.target.value)} required />
        <p className="pp-muted" style={{ margin: '6px 0 0' }}>Start a heading with <code>## </code> and a bullet with <code>- </code>. Leave a blank line between paragraphs.</p>
      </div>
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : 'Create policy'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
