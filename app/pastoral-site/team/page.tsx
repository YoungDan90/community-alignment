'use client';

import { useEffect, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { fmtDate } from '@/lib/pastoral/format';
import type { TeamMember, TeamRole } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';

const ROLE_LABEL: Record<TeamRole, string> = { pending: 'Awaiting approval', member: 'Pastoral team', admin: 'Admin', viewer: 'Read-only', removed: 'Removed' };

export default function TeamPage() {
  const { me, isAdmin, refreshMe } = usePastoral();
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const load = async () => {
    const { data } = await pastoral().from('team_members').select('*').order('created_at');
    const rows = (data as TeamMember[]) ?? [];
    setTeam(rows);
    setNames(Object.fromEntries(rows.map((r) => [r.user_id, r.display_name ?? ''])));
  };
  useEffect(() => { load(); }, []);

  if (!isAdmin) return <div className="pf-page"><p className="pp-muted">Only admins can manage the team.</p></div>;

  const update = async (m: TeamMember, fields: Partial<Pick<TeamMember, 'role' | 'display_name' | 'is_dsl'>>) => {
    setError('');
    if (fields.role && m.user_id === me.user_id && fields.role !== 'admin') {
      if (!window.confirm('Remove your own admin access? Someone else will need to restore it.')) return;
    }
    const { error: err } = await pastoral().from('team_members').update(fields).eq('user_id', m.user_id);
    if (err) { setError('Couldn’t save that change.'); return; }
    await load();
    if (m.user_id === me.user_id) refreshMe();
  };

  const groups: [string, TeamMember[]][] = [
    ['Awaiting approval', team.filter((t) => t.role === 'pending')],
    ['Team', team.filter((t) => t.role === 'member' || t.role === 'admin' || t.role === 'viewer')],
    ['Removed', team.filter((t) => t.role === 'removed')],
  ];

  return (
    <div className="pf-page">
      <div className="pf-head">
        <p className="pf-eyebrow">Admin</p>
        <h1 className="pf-title">Pastoral team</h1>
        <p className="pf-sub">
          To add someone: invite their email in Supabase (Authentication → Users → Add user). Once they sign in and set up their authenticator, approve them here.
        </p>
        <p className="pp-muted" style={{ marginTop: 8 }}>
          <strong>Pastoral team</strong> can add and edit and see safeguarding. <strong>Safeguarding leads</strong> can also open any restricted case. <strong>Read-only</strong> people can see profiles and notes, but nothing else.
        </p>
      </div>
      {error && <p className="pp-error" role="alert">{error}</p>}

      {groups.map(([label, rows]) => rows.length > 0 && (
        <section key={label} className="pp-section">
          <p className="pf-card-label">{label} ({rows.length})</p>
          <div className="pp-stack">
            {rows.map((m) => (
              <div key={m.user_id} className="pf-card" style={{ padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ margin: 0, color: 'var(--pf-text-bright)', overflowWrap: 'anywhere' }}>{m.display_name || m.email}</p>
                    <p className="pp-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>{m.email} · since {fmtDate(m.created_at)}</p>
                  </div>
                  <span className="pp-badges">
                    {m.is_dsl && <span className="pp-badge pp-badge--sg">Safeguarding lead</span>}
                    <span className={`pp-badge ${m.role === 'admin' ? 'pp-badge--gold' : m.role === 'pending' ? 'pp-badge--sg' : ''}`}>{ROLE_LABEL[m.role]}</span>
                  </span>
                </div>
                <div className="pp-grid2" style={{ marginTop: 12, alignItems: 'end' }}>
                  <div>
                    <label className="pf-label" htmlFor={`nm-${m.user_id}`}>Display name</label>
                    <input id={`nm-${m.user_id}`} className="pf-input" value={names[m.user_id] ?? ''} placeholder="e.g. Pastor Daniel"
                      onChange={(e) => setNames((n) => ({ ...n, [m.user_id]: e.target.value }))}
                      onBlur={() => (names[m.user_id] ?? '') !== (m.display_name ?? '') && update(m, { display_name: names[m.user_id]?.trim() || null })} />
                  </div>
                  <div className="pp-actions">
                    {m.role === 'pending' && <button className="pf-btn pf-btn--sm" onClick={() => update(m, { role: 'member' })}>Approve</button>}
                    {m.role === 'pending' && <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => update(m, { role: 'viewer' })}>Approve as read-only</button>}
                    {m.role === 'member' && <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => update(m, { role: 'admin' })}>Make admin</button>}
                    {(m.role === 'member' || m.role === 'admin') && (
                      <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => update(m, { is_dsl: !m.is_dsl })}>{m.is_dsl ? 'Remove safeguarding lead' : 'Make safeguarding lead'}</button>
                    )}
                    {m.role === 'member' && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => window.confirm(`Make ${m.display_name || m.email} read-only? They will be able to see people and notes but not edit anything or see safeguarding.`) && update(m, { role: 'viewer', is_dsl: false })}>Make read-only</button>}
                    {m.role === 'viewer' && <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => update(m, { role: 'member' })}>Make full team member</button>}
                    {m.role === 'admin' && <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => update(m, { role: 'member' })}>Remove admin</button>}
                    {m.role !== 'removed'
                      ? <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)' }} onClick={() => window.confirm(`Remove ${m.display_name || m.email}'s access to all pastoral records?`) && update(m, { role: 'removed' })}>{m.role === 'pending' ? 'Decline' : 'Remove access'}</button>
                      : <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => update(m, { role: 'member' })}>Restore</button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
