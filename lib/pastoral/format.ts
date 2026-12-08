import type { Person } from './types';

export const displayName = (p: Pick<Person, 'first_name' | 'last_name' | 'preferred_name'>) =>
  [p.preferred_name || p.first_name, p.last_name].filter(Boolean).join(' ');

export const initials = (p: Pick<Person, 'first_name' | 'last_name' | 'preferred_name'>) =>
  `${(p.preferred_name || p.first_name)[0] ?? ''}${p.last_name?.[0] ?? ''}`.toUpperCase();

export function ageOf(dob: string | null): number | null {
  if (!dob) return null;
  const [y, m, d] = dob.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

export const isUnder18 = (dob: string | null) => {
  const a = ageOf(dob);
  return a !== null && a < 18;
};

export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Today as YYYY-MM-DD in the device's local time. */
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const addDaysKey = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

/** Whole days since an ISO timestamp (or date), or null. */
export const daysSince = (iso: string | null | undefined) =>
  iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : null;

export const fmtBytes = (n: number | null) => {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

export const fmtTime = (t: string | null) => (t ? t.slice(0, 5) : '');

/**
 * Next time a significant date falls on or after `today` (YYYY-MM-DD).
 * One-off dates return null once passed; yearly ones roll forward
 * (29 Feb falls on 28 Feb in non-leap years).
 */
export function nextOccurrence(eventDate: string, repeatsYearly: boolean, today: string): string | null {
  if (!repeatsYearly) return eventDate >= today ? eventDate : null;
  const [ty] = today.split('-').map(Number);
  const [, m, d] = eventDate.split('-').map(Number);
  const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const on = (y: number) => {
    const day = m === 2 && d === 29 && !isLeap(y) ? 28 : d;
    return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };
  const thisYear = on(ty);
  return thisYear >= today ? thisYear : on(ty + 1);
}

/** Whole days from today (YYYY-MM-DD) to a date key. */
export const daysUntil = (key: string, today: string) => {
  const t = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(key) - t(today)) / 86_400_000);
};

export const relativeDay = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 0 ? `${-n}d ago` : `In ${n} days`);
