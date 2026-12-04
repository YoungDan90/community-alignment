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
