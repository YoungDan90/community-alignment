'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { pastoral } from '@/lib/pastoral/client';
import { ageOf, displayName, fmtBytes, fmtDate, fmtDateTime, fmtTime } from '@/lib/pastoral/format';
import { zipSync, strToU8 } from 'fflate';
import { isImage, signedUrls } from '@/lib/pastoral/files';
import { loadReport, type ReportOptions, type ReportPerson } from '@/lib/pastoral/report';
import { DATE_KINDS, ENTRY_KINDS, FILE_CATEGORIES, LEADER_ROLES, type CaseFile, type Person } from '@/lib/pastoral/types';
import { usePastoral } from '@/components/pastoral/PastoralGate';
import NoAccess from '@/components/pastoral/NoAccess';

const OPTION_LABELS: [keyof ReportOptions, string, string][] = [
  ['profile', 'Profile details', 'Contact details, household, emergency contact'],
  ['concerns', 'Safeguarding concerns', 'Original account, timeline, linked leaders'],
  ['notes', 'Pastoral notes', 'Visits, calls, prayer and follow-ups'],
  ['dates', 'Significant dates', 'Court dates, bereavements, anniversaries'],
  ['files', 'Attached files', 'Listed with title, type and who uploaded them'],
  ['images', 'Show photos and screenshots in the report', 'Images are embedded; other files are listed only'],
];

function ExportPageInner() {
  return <Suspense fallback={<div className="pf-page"><div className="pf-skel" style={{ height: 120, borderRadius: 6 }} /></div>}><ExportInner /></Suspense>;
}

function ExportInner() {
  const params = useSearchParams();
  const { me } = usePastoral();
  const concernId = params.get('concern') || undefined;
  const [personIds, setPersonIds] = useState<string[]>((params.get('people') ?? '').split(',').filter(Boolean));
  const [names, setNames] = useState<Person[]>([]);
  const [concernTitle, setConcernTitle] = useState('');
  const [opts, setOpts] = useState<ReportOptions>({
    profile: true, concerns: true, notes: !concernId, dates: !concernId, files: true, images: true,
  });
  const [stage, setStage] = useState<'options' | 'loading' | 'report'>('options');
  const [data, setData] = useState<ReportPerson[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [imgsDone, setImgsDone] = useState(0);
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const sb = pastoral();
      let ids = personIds;
      if (concernId) {
        const { data: c } = await sb.from('safeguarding_concerns').select('title, person_id').eq('id', concernId).maybeSingle();
        if (!c) { setError('That case couldn’t be found.'); return; }
        setConcernTitle(c.title);
        ids = [c.person_id];
        setPersonIds(ids);
      }
      if (ids.length) {
        const { data: p } = await sb.from('people').select('id, first_name, last_name, preferred_name').in('id', ids);
        setNames(((p as Person[]) ?? []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)));
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concernId]);

  const scopeText = useMemo(() => {
    const parts = OPTION_LABELS.filter(([k]) => opts[k]).map(([, l]) => l.toLowerCase());
    return `${concernId ? `case “${concernTitle}”` : `${personIds.length} ${personIds.length === 1 ? 'person' : 'people'}`}: ${parts.join(', ')}`;
  }, [opts, concernId, concernTitle, personIds.length]);

  const logExport = (extra: string) => pastoral().rpc('log_export', { p_person_ids: personIds, p_scope: `${extra} — ${scopeText}` });

  const generate = async () => {
    setStage('loading'); setError('');
    try {
      const rows = await loadReport(personIds, concernId);
      if (!rows.length) { setError('Nothing to export — you may not have access.'); setStage('options'); return; }
      const files = rows.flatMap((r) => [...r.files, ...r.concerns.flatMap((c) => c.files)]).filter((f) => isImage(f.mime_type));
      setUrls(opts.images && opts.files ? await signedUrls(files.map((f) => f.storage_path), 3600) : {});
      setImgsDone(0);
      setData(rows);
      setGeneratedAt(new Date());
      await logExport('Report generated');
      setStage('report');
    } catch {
      setError('Couldn’t build the report — please try again.');
      setStage('options');
    }
  };

  const imageCount = Object.keys(urls).length;
  const ready = imgsDone >= imageCount;

  const print = async () => { await logExport('Report printed / saved as PDF'); window.print(); };

  const [zipping, setZipping] = useState(false);
  const downloadZip = async () => {
    setZipping(true); setError('');
    try {
      await logExport('Attachments downloaded as ZIP');
      const all = data.flatMap((r) => [...r.files, ...r.concerns.flatMap((c) => c.files)].map((f) => ({ f, who: displayName(r.person) })));
      const signed = await signedUrls(all.map((x) => x.f.storage_path), 600);
      const entries: Record<string, Uint8Array> = {};
      const used = new Set<string>();
      for (const { f, who } of all) {
        const url = signed[f.storage_path];
        if (!url) continue;
        const res = await fetch(url);
        if (!res.ok) continue;
        let name = `${who.replace(/[\\/:*?"<>|]/g, '_')}/${f.file_name.replace(/[\\/:*?"<>|]/g, '_')}`;
        for (let n = 2; used.has(name); n++) name = name.replace(/(\.[^./]+)?$/, ` (${n})$1`);
        used.add(name);
        entries[name] = new Uint8Array(await res.arrayBuffer());
      }
      entries['README.txt'] = strToU8(`Confidential — pastoral & safeguarding attachments.\nPrepared by ${me.display_name || me.email} on ${new Date().toISOString().slice(0, 10)}.\nScope: ${scopeText}\n${Object.keys(entries).length} file(s).`);
      const blob = new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pastoral-attachments-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      setError('Couldn’t build the ZIP — please try again.');
    }
    setZipping(false);
  };

  const downloadJson = async () => {
    await logExport('Data downloaded as JSON');
    const payload = {
      exported_at: generatedAt?.toISOString(), exported_by: me.display_name || me.email, scope: scopeText,
      people: data.map((r) => ({
        person: opts.profile ? r.person : { id: r.person.id, first_name: r.person.first_name, last_name: r.person.last_name },
        household: opts.profile ? r.household : undefined,
        notes: opts.notes ? r.notes : undefined,
        significant_dates: opts.dates ? r.dates : undefined,
        safeguarding_concerns: opts.concerns ? r.concerns.map((c) => ({ ...c.concern, timeline: c.entries, linked_leaders: c.leaders, files: opts.files ? c.files.map(fileMeta) : undefined })) : undefined,
        files: opts.files ? r.files.map(fileMeta) : undefined,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pastoral-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!personIds.length && !concernId) {
    return <div className="pf-page"><div className="pf-empty"><span className="pf-empty-icon">◉</span>Choose who to export from the People list, a person&rsquo;s page, or a case.<br /><Link href="/people" style={{ color: 'var(--pf-gold)' }}>Go to people</Link></div></div>;
  }

  if (stage !== 'report') {
    return (
      <div className="pf-page">
        <div className="pf-head">
          <p className="pf-eyebrow">Export</p>
          <h1 className="pf-title">{concernId ? `Export case: ${concernTitle || '…'}` : `Export ${personIds.length === 1 ? 'a person’s record' : `${personIds.length} people’s records`}`}</h1>
          <p className="pf-sub">Creates a confidential report you can print or save as a PDF, or a data file.</p>
        </div>

        <div className="pf-card" style={{ marginBottom: 16 }}>
          <p className="pf-card-label">{concernId ? 'About' : 'Including'}</p>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--pf-text-bright)' }}>{names.map((p) => displayName(p)).join(', ') || '…'}</p>
        </div>

        <div className="pf-card" style={{ marginBottom: 16 }}>
          <p className="pf-card-label">What to include</p>
          {OPTION_LABELS.map(([key, label, hint]) => (
            <label key={key} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minHeight: 44, padding: '6px 0', cursor: 'pointer' }}>
              <input type="checkbox" checked={opts[key]} disabled={key === 'images' && !opts.files}
                onChange={(e) => setOpts((o) => ({ ...o, [key]: e.target.checked, ...(key === 'files' && !e.target.checked ? { images: false } : {}) }))}
                style={{ width: 20, height: 20, marginTop: 1, accentColor: 'var(--pf-gold)', flexShrink: 0 }} />
              <span><span style={{ display: 'block', fontSize: 14, color: 'var(--pf-text-bright)' }}>{label}</span><span className="pp-muted" style={{ fontSize: 12 }}>{hint}</span></span>
            </label>
          ))}
        </div>

        <p className="pp-alert" role="note">
          This report contains confidential information. Creating it is recorded against each person in the history. Share it only with people who need it, send it securely, and delete your copy when you&rsquo;re done — see the <Link href="/policies/data-handling" style={{ color: '#ffd0d0' }}>data handling policy</Link>.
        </p>
        {error && <p className="pp-error" role="alert">{error}</p>}
        <div className="pp-actions">
          <button className="pf-btn" onClick={generate} disabled={stage === 'loading' || !Object.values(opts).some(Boolean)}>{stage === 'loading' ? 'Building report…' : 'Create report'}</button>
          <Link href={concernId ? `/safeguarding/${concernId}` : personIds.length === 1 ? `/people/${personIds[0]}` : '/people'} className="pf-btn pf-btn--quiet">Cancel</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pf-page" style={{ maxWidth: 860 }}>
      <div className="pp-head-row no-print" style={{ marginBottom: 16 }}>
        <button className="pf-btn pf-btn--quiet pf-btn--sm" onClick={() => setStage('options')}>← Change options</button>
        <span className="pp-actions">
          {opts.files && data.some((r) => r.files.length || r.concerns.some((c) => c.files.length)) && (
            <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={downloadZip} disabled={zipping}>{zipping ? 'Zipping…' : 'Download attachments (ZIP)'}</button>
          )}
          <button className="pf-btn pf-btn--ghost pf-btn--sm" onClick={downloadJson}>Download data (JSON)</button>
          <button className="pf-btn pf-btn--sm" onClick={print} disabled={!ready}>{ready ? 'Print / save as PDF' : `Loading images ${imgsDone}/${imageCount}…`}</button>
        </span>
      </div>

      <div className="pp-report">
        <header className="pp-report-head">
          <p className="pp-report-conf">CONFIDENTIAL — Pastoral &amp; safeguarding records</p>
          <h1>{concernId ? `Safeguarding case: ${concernTitle}` : data.length === 1 ? displayName(data[0].person) : `Records for ${data.length} people`}</h1>
          <p>Alignment Church · Prepared by {me.display_name || me.email} · {generatedAt ? fmtDateTime(generatedAt.toISOString()) : ''}</p>
          <p className="pp-report-scope">Includes: {OPTION_LABELS.filter(([k]) => opts[k] && k !== 'images').map(([, l]) => l.toLowerCase()).join(', ')}.</p>
        </header>

        {data.map((r, i) => <ReportBody key={r.person.id} r={r} opts={opts} urls={urls} first={i === 0} onImg={() => setImgsDone((n) => n + 1)} />)}

        <footer className="pp-report-foot">
          Confidential. Handle in line with the Alignment Church data handling policy. Do not forward, copy or store this report except as the policy allows.
        </footer>
      </div>
    </div>
  );
}

const fileMeta = (f: CaseFile) => ({ title: f.title, file_name: f.file_name, category: f.category, mime_type: f.mime_type, size_bytes: f.size_bytes, uploaded_by: f.uploaded_by_name, uploaded_at: f.created_at, description: f.description });
const catLabel = (c: string) => FILE_CATEGORIES.find((x) => x.id === c)?.label ?? c;

function FileList({ files, opts, urls, onImg }: { files: CaseFile[]; opts: ReportOptions; urls: Record<string, string>; onImg: () => void }) {
  if (!opts.files || !files.length) return null;
  return (
    <div className="pp-report-block">
      <h4>Attached files</h4>
      <ul className="pp-report-files">
        {files.map((f) => (
          <li key={f.id}>
            <p><strong>{f.title}</strong> — {catLabel(f.category)} · {f.file_name}{f.size_bytes ? ` (${fmtBytes(f.size_bytes)})` : ''} · uploaded by {f.uploaded_by_name}, {fmtDate(f.created_at)}</p>
            {f.description && <p><em>{f.description}</em></p>}
            {urls[f.storage_path]
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={urls[f.storage_path]} alt={f.title} onLoad={onImg} onError={onImg} />
              : !isImage(f.mime_type) && <p className="pp-report-note">File held securely in the system (not included in this report).</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReportBody({ r, opts, urls, first, onImg }: { r: ReportPerson; opts: ReportOptions; urls: Record<string, string>; first: boolean; onImg: () => void }) {
  const p = r.person;
  const age = ageOf(p.date_of_birth);
  const row = (k: string, v: string | null | undefined) => v ? <tr><th>{k}</th><td>{v}</td></tr> : null;
  return (
    <article className={`pp-report-person${first ? ' pp-report-first' : ''}`}>
      <h2>{displayName(p)}</h2>
      {opts.profile && (
        <div className="pp-report-block">
          <table className="pp-report-table"><tbody>
            {row('Full name', [p.first_name, p.last_name].filter(Boolean).join(' '))}
            {row('Date of birth', p.date_of_birth ? `${fmtDate(p.date_of_birth)}${age !== null ? ` (${age})` : ''}` : null)}
            {row('Email', p.email)}{row('Phone', p.phone)}{row('Address', p.address || r.household?.address)}
            {row('Connection', [p.membership_status, p.joined_on ? `since ${fmtDate(p.joined_on)}` : null].filter(Boolean).join(' '))}
            {row('Household', r.household ? `${r.household.name}${p.household_role ? ` (${p.household_role})` : ''}` : null)}
            {row('Emergency contact', p.emergency_contact_name ? `${p.emergency_contact_name}${p.emergency_contact_phone ? `, ${p.emergency_contact_phone}` : ''}` : null)}
            {row('Pastoral care lead', r.careLead)}
            {row('Tags', p.tags.join(', '))}
          </tbody></table>
        </div>
      )}

      {opts.concerns && (
        <div className="pp-report-block">
          <h3>Safeguarding concerns</h3>
          {r.concerns.length === 0 ? <p className="pp-report-note">None recorded.</p> : r.concerns.map((c) => (
            <section key={c.concern.id} className="pp-report-case">
              <h4>{c.concern.title}</h4>
              <p className="pp-report-meta">Status: <strong>{c.concern.status}</strong>{c.concern.category ? ` · ${c.concern.category}` : ''} · raised {fmtDate(c.concern.reported_on)}{c.concern.reported_by ? ` by ${c.concern.reported_by}` : ''} · recorded by {c.concern.created_by_name}, {fmtDateTime(c.concern.created_at)}</p>
              {c.leaders.length > 0 && (
                <p className="pp-report-meta">Linked leaders: {c.leaders.map((l) => `${l.name} (${LEADER_ROLES.find((x) => x.id === l.role)?.label ?? l.role}${l.team_user_id ? '' : ', outside pastoral team'}${l.contact ? `, ${l.contact}` : ''})`).join('; ')}</p>
              )}
              <p className="pp-report-label">Original account</p>
              <p className="pp-report-text">{c.concern.description}</p>
              <p className="pp-report-label">Timeline</p>
              {c.entries.length === 0 ? <p className="pp-report-note">No updates recorded.</p> : (
                <ol className="pp-report-timeline">
                  {c.entries.map((e) => (
                    <li key={e.id}>
                      <p className="pp-report-meta">{fmtDate(e.occurred_on)} · {ENTRY_KINDS.find((k) => k.id === e.kind)?.label ?? 'Status'}{e.agency ? ` to ${e.agency}` : ''} · {e.author_name}</p>
                      <p className="pp-report-text">{e.body}</p>
                    </li>
                  ))}
                </ol>
              )}
              <FileList files={c.files} opts={opts} urls={urls} onImg={onImg} />
            </section>
          ))}
        </div>
      )}

      {opts.notes && (
        <div className="pp-report-block">
          <h3>Pastoral notes</h3>
          {r.notes.length === 0 ? <p className="pp-report-note">No notes.</p> : r.notes.map((n) => (
            <div key={n.id} className="pp-report-note-item">
              <p className="pp-report-meta">{fmtDateTime(n.created_at)} · {n.kind} · {n.author_name}{n.follow_up_on ? ` · follow-up ${fmtDate(n.follow_up_on)}${n.follow_up_done ? ' (done)' : ''}` : ''}</p>
              <p className="pp-report-text">{n.body}</p>
            </div>
          ))}
        </div>
      )}

      {opts.dates && (
        <div className="pp-report-block">
          <h3>Significant dates</h3>
          {r.dates.length === 0 ? <p className="pp-report-note">None recorded.</p> : (
            <table className="pp-report-table"><tbody>
              {r.dates.map((d) => (
                <tr key={d.id}><th>{fmtDate(d.event_date)}{d.event_time ? ` ${fmtTime(d.event_time)}` : ''}</th><td><strong>{d.title}</strong> ({DATE_KINDS.find((k) => k.id === d.kind)?.label}{d.repeats_yearly ? ', every year' : ''}){d.notes ? ` — ${d.notes}` : ''}</td></tr>
              ))}
            </tbody></table>
          )}
        </div>
      )}

      <FileList files={r.files} opts={opts} urls={urls} onImg={onImg} />
    </article>
  );
}

export default function ExportPage() {
  const { canSafeguard } = usePastoral();
  if (!canSafeguard) return <NoAccess what="Export" />;
  return <ExportPageInner />;
}
