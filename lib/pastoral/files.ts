import { pastoral } from './client';
import { FILE_BUCKET, MAX_FILE_BYTES, type CaseFile, type FileCategory } from './types';

const ALLOWED = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/vnd\.ms-excel|text\/(plain|csv))$/;

export const isImage = (mime: string | null) => !!mime && mime.startsWith('image/');

const safeName = (name: string) =>
  name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '_').slice(-80) || 'file';

export function checkFile(file: File): string | null {
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_FILE_BYTES) return `“${file.name}” is over 25 MB.`;
  // Some browsers report no type for .heic / .docx; judge those by extension.
  const byExt: Record<string, string> = { heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv' };
  const type = file.type || byExt[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!type || !ALLOWED.test(type)) return `“${file.name}” isn’t a supported type (photos, PDF, Word, Excel, text).`;
  return null;
}

export async function uploadCaseFile(
  file: File,
  meta: { personId: string; concernId?: string | null; category: FileCategory; title: string; description?: string },
): Promise<{ file?: CaseFile; error?: string }> {
  const problem = checkFile(file);
  if (problem) return { error: problem };
  const sb = pastoral();
  const path = `${meta.personId}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error: upErr } = await sb.storage.from(FILE_BUCKET).upload(path, file, {
    contentType: file.type || undefined, cacheControl: '0', upsert: false,
  });
  if (upErr) return { error: `Couldn’t upload “${file.name}”.` };

  const { data, error } = await sb.from('case_files').insert({
    person_id: meta.personId,
    concern_id: meta.concernId ?? null,
    category: meta.category,
    title: meta.title.trim() || file.name,
    description: meta.description?.trim() || null,
    storage_path: path,
    file_name: file.name,
    mime_type: file.type || null,
    size_bytes: file.size,
  }).select('*').single();
  if (error || !data) return { error: `“${file.name}” uploaded but couldn’t be recorded. Please try again.` };
  return { file: data as CaseFile };
}

/** Short-lived links for previews (thumbnails, report images). Not logged. */
export async function signedUrls(paths: string[], seconds = 3600): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await pastoral().storage.from(FILE_BUCKET).createSignedUrls(paths, seconds);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}

/** Opens a file (new tab) and records the access in the audit log. */
export async function openCaseFile(f: CaseFile) {
  // Open the tab synchronously so mobile browsers don't treat it as a popup.
  const tab = window.open('', '_blank');
  const inline = isImage(f.mime_type) || f.mime_type === 'application/pdf';
  const { data } = await pastoral().storage.from(FILE_BUCKET).createSignedUrl(f.storage_path, 60, inline ? undefined : { download: f.file_name });
  if (!data?.signedUrl) { tab?.close(); return false; }
  pastoral().rpc('log_file_access', { p_file_id: f.id });
  if (tab) { tab.opener = null; tab.location.href = data.signedUrl; } else window.location.href = data.signedUrl;
  return true;
}

export async function deletePersonFile(f: CaseFile): Promise<boolean> {
  const sb = pastoral();
  const { error } = await sb.from('case_files').delete().eq('id', f.id);
  if (error) return false;
  await sb.storage.from(FILE_BUCKET).remove([f.storage_path]);
  return true;
}
