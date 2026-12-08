'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { fmtDate, fmtDateTime } from '@/lib/pastoral/format';
import type { Policy, PolicyAck, TeamMember } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import PolicyText from '@/components/pastoral/PolicyText';
import { Sheet } from '@/components/pastoral/bits';

export default function PolicyPage() {
  const { slug } = useParams<{ slug: string }>();
  const { me, isAdmin } = usePastoral();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [missing, setMissing] = useState(false);
  const [acks, setAcks] = useState<PolicyAck[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [editing, setEditing] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const sb = pastoral();
    const { data: p } = await sb.from('policies').select('*').eq('slug', slug).maybeSingle();
    if (!p) { setMissing(true); return; }
    setPolicy(p as Policy);
    const [a, t] = await Promise.all([
      sb.from('policy_acknowledgements').select('*').eq('policy_id', p.id),
      sb.from('team_members').select('*'),
    ]);
    setAcks((a.data as PolicyAck[]) ?? []);
    setTeam((t.data as TeamMember[]) ?? []);
  }, [slug]);
  useEffect(() => { load(); }, [load]);

  if (missing) return <div className="pf-page"><div className="pf-empty"><span className="pf-empty-icon">§</span>Policy not found.<br /><Link href="/policies" style={{ color: 'var(--pf-gold)' }}>Back to policies</Link></div></div>;
  if (!policy) return <div className="pf-page"><div className="pf-skel" style={{ height: 240, borderRadius: 6 }} /></div>;

  const current = acks.filter((a) => a.version === policy.version);
  const mine = current.find((a) => a.user_id === me.user_id);
  const active = team.filter((t) => t.role === 'member' || t.role === 'admin');
  const waiting = active.filter((t) => !current.some((a) => a.user_id === t.user_id));

  const acknowledge = async () => {
    setBusy(true); setError('');
    const { error: err } = await pastoral().from('policy_acknowledgements').insert({ policy_id: policy.id, version: policy.version });
    setBusy(false);
    if (err && err.code !== '23505') { setError('Couldn’t record that — please try again.'); return; }
    load();
  };

  return (
    <div className="pf-page">
      <div className="pp-head-row" style={{ marginBottom: 14 }}>
        <Link href="/policies" className="pf-btn pf-btn--quiet pf-btn--sm">← Policies</Link>
        <span className="pp-actions">
          <button className="pf-btn pf-btn--quiet pf-btn--sm no-print" onClick={() => window.print()}>Print</button>
          {isAdmin && <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => setEditing(true)}>Edit policy</button>}
        </span>
      </div>

      <div className="pf-head">
        <p className="pf-eyebrow">Version {policy.version}</p>
        <h1 className="pf-title">{policy.title}</h1>
        <p className="pf-sub">
          {policy.effective_on ? `Effective ${fmtDate(policy.effective_on)} · ` : ''}
          {policy.review_due ? `Review by ${fmtDate(policy.review_due)} · ` : ''}
          Last updated {fmtDate(policy.updated_at)}{policy.updated_by_name ? ` by ${policy.updated_by_name}` : ''}
        </p>
      </div>

      <PolicyText body={policy.body} />

      <div className="pf-card pf-card--accent" style={{ margin: '24px 0' }}>
        {mine ? (
          <p style={{ margin: 0 }}><span className="pp-badge pp-badge--ok">Acknowledged</span> <span className="pp-muted">You confirmed you have read and will follow this policy on {fmtDateTime(mine.acknowledged_at)}.</span></p>
        ) : (
          <>
            <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', minHeight: 44 }}>
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--pf-gold)', flexShrink: 0 }} />
              <span style={{ fontSize: 14, lineHeight: 1.5 }}>I have read this policy, I understand it, and I will follow it when handling people&rsquo;s information.</span>
            </label>
            {error && <p className="pp-error" role="alert">{error}</p>}
            <button className="pf-btn" style={{ marginTop: 12 }} disabled={!agreed || busy} onClick={acknowledge}>{busy ? 'Saving…' : 'Acknowledge policy'}</button>
          </>
        )}
      </div>

      {isAdmin && (
        <section className="pp-section">
          <p className="pf-card-label">Team acknowledgements — version {policy.version}</p>
          <p className="pp-muted" style={{ marginBottom: 10 }}>{current.length} of {active.length} have acknowledged.</p>
          <div className="pp-stack">
            {waiting.map((t) => (
              <div key={t.user_id} className="pp-note" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--pf-text-bright)' }}>{t.display_name || t.email}</span>
                <span className="pp-badge pp-badge--sg">Not yet</span>
              </div>
            ))}
            {current.map((a) => (
              <div key={a.id} className="pp-note" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--pf-text-bright)' }}>{a.user_name}</span>
                <span className="pp-muted">{fmtDateTime(a.acknowledged_at)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {editing && (
        <Sheet title="Edit policy" onClose={() => setEditing(false)}>
          <EditPolicy policy={policy} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); setAgreed(false); load(); }} />
        </Sheet>
      )}
    </div>
  );
}

function EditPolicy({ policy, onSaved, onCancel }: { policy: Policy; onSaved: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState(policy.title);
  const [body, setBody] = useState(policy.body);
  const [effective, setEffective] = useState(policy.effective_on ?? '');
  const [review, setReview] = useState(policy.review_due ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const wording = title.trim() !== policy.title || body.trim() !== policy.body.trim();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wording && !window.confirm('Changing the wording publishes a new version, and everyone will be asked to read and acknowledge it again. Continue?')) return;
    setSaving(true); setError('');
    const { error: err } = await pastoral().from('policies')
      .update({ title: title.trim(), body: body.trim(), effective_on: effective || null, review_due: review || null }).eq('id', policy.id);
    setSaving(false);
    if (err) { setError('Couldn’t save — please try again.'); return; }
    onSaved();
  };

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 12 }}>
      <div><label className="pf-label" htmlFor="ep-title">Title</label><input id="ep-title" className="pf-input" value={title} onChange={(e) => setTitle(e.target.value)} required /></div>
      <div className="pp-grid2">
        <div><label className="pf-label" htmlFor="ep-eff">Effective from</label><input id="ep-eff" className="pf-input" type="date" value={effective} onChange={(e) => setEffective(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
        <div><label className="pf-label" htmlFor="ep-rev">Review by</label><input id="ep-rev" className="pf-input" type="date" value={review} onChange={(e) => setReview(e.target.value)} style={{ colorScheme: 'dark' }} /></div>
      </div>
      <div>
        <label className="pf-label" htmlFor="ep-body">Text</label>
        <textarea id="ep-body" className="pf-input" rows={16} value={body} onChange={(e) => setBody(e.target.value)} required />
        <p className="pp-muted" style={{ margin: '6px 0 0' }}>Start a heading with <code>## </code> and a bullet with <code>- </code>. Replace each [bracketed item] with your decision, and remove the DRAFT line once adopted.</p>
      </div>
      {wording && <p className="pp-alert" style={{ margin: 0 }}>This will publish a new version and ask everyone to acknowledge it again.</p>}
      {error && <p className="pp-error" role="alert">{error}</p>}
      <div className="pp-actions">
        <button className="pf-btn" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="pf-btn pf-btn--quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
