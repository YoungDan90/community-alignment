'use client';

import { useEffect, useMemo, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { fmtDateTime } from '@/lib/pastoral/format';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import NoAccess from '@/components/pastoral/NoAccess';

interface Row { id: number; at: string; user_id: string | null; user_name: string | null; action: string; table_name: string; person_id: string | null }

// Thresholds for "worth a look" in the last 7 days.
const VIEW_LIMIT = 60;
const EXPORT_LIMIT = 3;
const NIGHT = (iso: string) => { const h = new Date(iso).getHours(); return h >= 0 && h < 5; };

function Activity() {
  const [rows, setRows] = useState<Row[]>([]);
  const [user, setUser] = useState('all');
  const [action, setAction] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    pastoral().from('audit_log').select('id, at, user_id, user_name, action, table_name, person_id')
      .order('at', { ascending: false }).limit(1000).then(({ data }) => { setRows((data as Row[]) ?? []); setLoading(false); });
  }, []);

  const week = useMemo(() => rows.filter((r) => Date.now() - new Date(r.at).getTime() < 7 * 864e5), [rows]);
  const flags = useMemo(() => {
    const by = new Map<string, { name: string; views: number; exports: number; night: number; files: number }>();
    for (const r of week) {
      const k = r.user_id ?? 'system';
      const e = by.get(k) ?? { name: r.user_name ?? 'Unknown', views: 0, exports: 0, night: 0, files: 0 };
      if (r.action === 'view') e.views++;
      if (r.action === 'export') e.exports++;
      if (r.table_name === 'case_files' && r.action === 'view') e.files++;
      if (NIGHT(r.at) && r.action !== 'insert') e.night++;
      by.set(k, e);
    }
    return Array.from(by.values()).flatMap((e) => {
      const out: string[] = [];
      if (e.views > VIEW_LIMIT) out.push(`${e.views} profiles opened`);
      if (e.exports > EXPORT_LIMIT) out.push(`${e.exports} people exported`);
      if (e.night >= 5) out.push(`${e.night} actions between midnight and 5am`);
      return out.length ? [{ name: e.name, reasons: out }] : [];
    });
  }, [week]);

  const users = Array.from(new Set(rows.map((r) => r.user_name).filter(Boolean))) as string[];
  const shown = rows.filter((r) => (user === 'all' || r.user_name === user) && (action === 'all' || r.action === action)).slice(0, 200);

  return (
    <div className="pf-page">
      <p className="pf-eyebrow">Admin</p>
      <h1 className="pf-title">Activity</h1>
      <p className="pp-muted">Who has viewed, changed or exported records. Safeguarding content is never copied into this log — only that something changed.</p>
      {flags.length > 0 ? (
        <div className="pp-alert" role="status">
          <b>Worth a look (last 7 days)</b>
          {flags.map((f) => <p key={f.name} style={{ margin: '6px 0 0' }}>{f.name}: {f.reasons.join(', ')}</p>)}
        </div>
      ) : !loading && <p className="pp-muted">Nothing unusual in the last 7 days.</p>}
      <div className="pp-grid2" style={{ margin: '12px 0' }}>
        <div><label className="pf-label" htmlFor="ac-u">Person</label>
          <select id="ac-u" className="pf-input" value={user} onChange={(e) => setUser(e.target.value)}><option value="all">Everyone</option>{users.map((u) => <option key={u}>{u}</option>)}</select></div>
        <div><label className="pf-label" htmlFor="ac-a">Action</label>
          <select id="ac-a" className="pf-input" value={action} onChange={(e) => setAction(e.target.value)}>
            {['all', 'view', 'insert', 'update', 'delete', 'export'].map((a) => <option key={a} value={a}>{a === 'all' ? 'All actions' : a}</option>)}</select></div>
      </div>
      {loading ? <div className="pf-skel" style={{ height: 64, borderRadius: 6 }} /> : (
        <div className="pp-stack">
          {shown.map((r) => (
            <div key={r.id} className="pp-note">
              <div className="pp-note-meta"><span className="pp-badge">{r.action}</span><span>{r.table_name.replace(/_/g, ' ')}</span><span style={{ marginLeft: 'auto' }}>{fmtDateTime(r.at)}</span></div>
              <p className="pp-muted" style={{ margin: '4px 0 0' }}>{r.user_name ?? 'System'}</p>
            </div>
          ))}
          {shown.length === 0 && <div className="pf-empty">Nothing matches.</div>}
        </div>
      )}
    </div>
  );
}

export default function ActivityPage() {
  const { isAdmin } = usePastoral();
  if (!isAdmin) return <NoAccess what="Activity" />;
  return <Activity />;
}
