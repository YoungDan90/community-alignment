'use client';

import { useMemo, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { LEADER_ROLES, type ConcernLeader, type LeaderRole, type TeamMember } from '@/lib/pastoral/types';
import { usePastoral } from './PastoralGate';

const EXTERNAL = '__external__';

export default function LeadersPanel({ concernId, leaders, team, onChange }: {
  concernId: string; leaders: ConcernLeader[]; team: TeamMember[]; onChange: (next: ConcernLeader[]) => void;
}) {
  const { me, isAdmin } = usePastoral();
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<LeaderRole>('involved');
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const members = useMemo(() => team.filter((t) => t.role === 'member' || t.role === 'admin'), [team]);
  const grouped = LEADER_ROLES.map((r) => ({ ...r, people: leaders.filter((l) => l.role === r.id) })).filter((g) => g.people.length);

  const reset = () => { setAdding(false); setWho(''); setName(''); setRole('involved'); setContact(''); setNote(''); setError(''); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const member = members.find((m) => m.user_id === who);
    const displayName = member ? (member.display_name || member.email) : name.trim();
    if (!displayName) { setError('Choose a team member or enter a leader’s name.'); return; }
    setSaving(true); setError('');
    const { data, error: err } = await pastoral().from('concern_leaders').insert({
      concern_id: concernId, team_user_id: member?.user_id ?? null, name: displayName, role,
      contact: contact.trim() || null, note: note.trim() || null,
    }).select('*').single();
    setSaving(false);
    if (err || !data) { setError(err?.code === '23505' ? 'They’re already linked in that role.' : 'Couldn’t link them — please try again.'); return; }
    onChange([...leaders, data as ConcernLeader]);
    reset();
  };

  const remove = async (l: ConcernLeader) => {
    if (!window.confirm(`Remove ${l.name} from this case? (This is recorded in the history.)`)) return;
    const { error: err } = await pastoral().from('concern_leaders').delete().eq('id', l.id);
    if (!err) onChange(leaders.filter((x) => x.id !== l.id));
  };

  return (
    <section className="pp-section" aria-labelledby="pp-leaders">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <p className="pf-card-label" id="pp-leaders" style={{ margin: 0 }}>Leaders linked to this case</p>
        {!adding && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setAdding(true)}>+ Link a leader</button>}
      </div>

      {adding && (
        <form onSubmit={save} className="pf-card" style={{ marginBottom: 12 }}>
          <div className="pp-grid2">
            <div>
              <label className="pf-label" htmlFor="ld-who">Who</label>
              <select id="ld-who" className="pf-input" value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">Choose…</option>
                {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name || m.email}{m.user_id === me.user_id ? ' (you)' : ''}</option>)}
                <option value={EXTERNAL}>A leader outside the pastoral team…</option>
              </select>
            </div>
            <div>
              <label className="pf-label" htmlFor="ld-role">Their part</label>
              <select id="ld-role" className="pf-input" value={role} onChange={(e) => setRole(e.target.value as LeaderRole)}>
                {LEADER_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label} — {r.hint}</option>)}
              </select>
            </div>
            {who === EXTERNAL && (
              <>
                <div><label className="pf-label" htmlFor="ld-name">Name and position</label><input id="ld-name" className="pf-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aisha Bello, youth leader" /></div>
                <div><label className="pf-label" htmlFor="ld-contact">Contact (optional)</label><input id="ld-contact" className="pf-input" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Phone or email" /></div>
              </>
            )}
            <div style={{ gridColumn: '1 / -1' }}><label className="pf-label" htmlFor="ld-note">Note (optional)</label><input id="ld-note" className="pf-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Runs the youth group; will keep an eye on attendance" /></div>
          </div>
          {error && <p className="pp-error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
          <div className="pp-actions" style={{ marginTop: 12 }}>
            <button className="pf-btn pf-btn--sm" disabled={saving || !who}>{saving ? 'Saving…' : 'Link'}</button>
            <button type="button" className="pf-btn pf-btn--quiet pf-btn--sm" onClick={reset}>Cancel</button>
          </div>
        </form>
      )}

      {leaders.length === 0 ? (
        <p className="pp-muted">No one linked yet. Name who is leading this case and who else is involved, so it never depends on one person.</p>
      ) : (
        <div className="pp-stack">
          {grouped.map((g) => (
            <div key={g.id}>
              <p className="pp-muted" style={{ margin: '4px 0', fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase' }}>{g.label}</p>
              {g.people.map((l) => (
                <div key={l.id} className="pp-note" style={{ padding: '10px 14px', marginBottom: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, color: 'var(--pf-text-bright)', fontSize: 14 }}>
                        {l.name}{l.team_user_id === me.user_id && <span className="pp-badge pp-badge--gold" style={{ marginLeft: 8 }}>You</span>}
                        {!l.team_user_id && <span className="pp-badge" style={{ marginLeft: 8 }}>Outside team</span>}
                      </p>
                      {l.contact && <p className="pp-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>{l.contact}</p>}
                      {l.note && <p className="pp-muted" style={{ margin: '2px 0 0', fontSize: 12, fontStyle: 'italic' }}>{l.note}</p>}
                    </div>
                    {(l.added_by === me.user_id || isAdmin) && (
                      <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ flexShrink: 0 }} onClick={() => remove(l)} aria-label={`Remove ${l.name}`}>Remove</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
