'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pastoral } from '@/lib/pastoral/client';
import { deletePersonFile, isImage, openCaseFile, signedUrls, uploadCaseFile } from '@/lib/pastoral/files';
import { fmtBytes, fmtDateTime } from '@/lib/pastoral/format';
import { FILE_ACCEPT, FILE_CATEGORIES, type CaseFile, type FileCategory } from '@/lib/pastoral/types';
import { usePastoral } from './PastoralGate';

interface Props {
  personId: string;
  /** Set on a case page: shows only that case's files and attaches uploads to it. */
  concernId?: string;
  /** On a person page: titles of their cases, so case files can link back. */
  concernTitles?: Record<string, string>;
  defaultCategory?: FileCategory;
  onCount?: (n: number) => void;
}

const categoryLabel = (c: FileCategory) => FILE_CATEGORIES.find((x) => x.id === c)?.label ?? c;
const fileGlyph = (mime: string | null) => (mime === 'application/pdf' ? 'PDF' : mime?.includes('word') ? 'DOC' : mime?.includes('sheet') || mime?.includes('excel') ? 'XLS' : mime?.startsWith('text/') ? 'TXT' : 'FILE');

export default function FilesPanel({ personId, concernId, concernTitles, defaultCategory, onCount }: Props) {
  const { isAdmin } = usePastoral();
  const [files, setFiles] = useState<CaseFile[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<File[]>([]);
  const [category, setCategory] = useState<FileCategory>(defaultCategory ?? (concernId ? 'screenshot' : 'care_plan'));
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    let q = pastoral().from('case_files').select('*').eq('person_id', personId).order('created_at', { ascending: false });
    if (concernId) q = q.eq('concern_id', concernId);
    const { data } = await q;
    const rows = (data as CaseFile[]) ?? [];
    setFiles(rows);
    onCount?.(rows.length);
    setThumbs(await signedUrls(rows.filter((f) => isImage(f.mime_type)).map((f) => f.storage_path)));
  }, [personId, concernId, onCount]);

  useEffect(() => { load(); }, [load]);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picked.length) return;
    setError('');
    const failures: string[] = [];
    for (let i = 0; i < picked.length; i++) {
      setBusy(`Uploading ${i + 1} of ${picked.length}…`);
      const res = await uploadCaseFile(picked[i], {
        personId, concernId, category,
        title: picked.length === 1 ? title : '',
        description,
      });
      if (res.error) failures.push(res.error);
    }
    setBusy('');
    if (failures.length) setError(failures.join(' '));
    if (failures.length < picked.length) {
      setPicked([]); setTitle(''); setDescription('');
      if (input.current) input.current.value = '';
      await load();
    }
  };

  const remove = async (f: CaseFile) => {
    if (!window.confirm(`Delete “${f.title}”? This can’t be undone (the deletion is recorded in the history).`)) return;
    if (!(await deletePersonFile(f))) { setError('Couldn’t delete that file.'); return; }
    await load();
  };

  const open = async (f: CaseFile) => {
    setError('');
    if (!(await openCaseFile(f))) setError('Couldn’t open that file — please try again.');
  };

  return (
    <div>
      <form onSubmit={upload} className="pf-card pf-card--accent" style={{ marginBottom: 16 }}>
        <p className="pf-card-label">{concernId ? 'Add to this case' : 'Upload a file'}</p>
        <label className="pp-drop">
          <input ref={input} type="file" multiple accept={FILE_ACCEPT} onChange={(e) => setPicked(Array.from(e.target.files ?? []))} />
          <span className="pp-drop-main">{picked.length ? `${picked.length} file${picked.length > 1 ? 's' : ''} ready` : 'Choose files, or take a photo'}</span>
          <span className="pp-drop-sub">{picked.length ? picked.map((f) => f.name).join(', ') : 'Photos, screenshots, PDF, Word, Excel · up to 25 MB each'}</span>
        </label>
        {picked.length > 0 && (
          <div className="pp-grid2" style={{ marginTop: 12 }}>
            <div>
              <label className="pf-label" htmlFor="fp-cat">What is it?</label>
              <select id="fp-cat" className="pf-input" value={category} onChange={(e) => setCategory(e.target.value as FileCategory)}>
                {FILE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            {picked.length === 1 && (
              <div>
                <label className="pf-label" htmlFor="fp-title">Title</label>
                <input id="fp-title" className="pf-input" value={title} placeholder={picked[0].name} onChange={(e) => setTitle(e.target.value)} />
              </div>
            )}
            <div style={{ gridColumn: '1 / -1' }}>
              <label className="pf-label" htmlFor="fp-desc">Note (optional)</label>
              <input id="fp-desc" className="pf-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Plan agreed at meeting on 3 Dec" />
            </div>
          </div>
        )}
        {error && <p className="pp-error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
        {picked.length > 0 && (
          <div className="pp-actions" style={{ marginTop: 12 }}>
            <button className="pf-btn" disabled={!!busy}>{busy || 'Upload'}</button>
            <button type="button" className="pf-btn pf-btn--quiet" disabled={!!busy} onClick={() => { setPicked([]); if (input.current) input.current.value = ''; }}>Clear</button>
          </div>
        )}
        <p className="pp-muted" style={{ margin: '10px 0 0', fontSize: 12 }}>
          Stored privately — only the pastoral team can open files, and every open is logged.{concernId ? ' Files on a case can’t be deleted.' : ''}
        </p>
      </form>

      {files === null ? (
        <div className="pf-skel" style={{ height: 70, borderRadius: 6 }} />
      ) : files.length === 0 ? (
        <p className="pp-muted">No files yet.</p>
      ) : (
        <div className="pp-stack">
          {files.map((f) => (
            <div key={f.id} className="pp-file">
              <button type="button" className="pp-file-thumb" onClick={() => open(f)} aria-label={`Open ${f.title}`}>
                {thumbs[f.storage_path]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumbs[f.storage_path]} alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                  : null}
                <span>{fileGlyph(f.mime_type)}</span>
              </button>
              <div className="pp-file-main">
                <button type="button" className="pp-file-title" onClick={() => open(f)}>{f.title}</button>
                <p className="pp-file-meta">
                  <span className="pp-badge pp-badge--gold">{categoryLabel(f.category)}</span>{' '}
                  {[fmtBytes(f.size_bytes), f.uploaded_by_name, fmtDateTime(f.created_at)].filter(Boolean).join(' · ')}
                </p>
                {f.description && <p className="pp-file-meta" style={{ fontStyle: 'italic' }}>{f.description}</p>}
                {f.concern_id && !concernId && (
                  <p className="pp-file-meta"><Link href={`/safeguarding/${f.concern_id}`} style={{ color: '#f0a0a0' }}>On case: {concernTitles?.[f.concern_id] ?? 'Safeguarding concern'}</Link></p>
                )}
              </div>
              {isAdmin && !f.concern_id && (
                <button className="pf-btn pf-btn--quiet pf-btn--sm" style={{ color: 'var(--pf-danger)', flexShrink: 0 }} onClick={() => remove(f)}>Delete</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
