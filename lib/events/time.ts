// Event times are UK wall-clock times. Servers render in UTC, so every
// format/step goes through Europe/London explicitly.
export const EVENT_TZ = 'Europe/London';

function londonParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: EVENT_TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), mi: get('minute'), s: get('second') };
}

function londonOffsetMs(date: Date) {
  const p = londonParts(date);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(date.getTime() / 1000) * 1000;
}

/** Same UK wall-clock time, `weeks` weeks later (DST-safe). */
export function addWeeksLondon(date: Date, weeks: number): Date {
  const p = londonParts(date);
  const wallAsUtc = Date.UTC(p.y, p.m - 1, p.d + weeks * 7, p.h, p.mi, p.s);
  const guess = new Date(wallAsUtc - londonOffsetMs(new Date(wallAsUtc)));
  return new Date(wallAsUtc - londonOffsetMs(guess));
}

/** 'YYYY-MM-DD' of the date in the UK. */
export function londonDateKey(date: Date): string {
  const p = londonParts(date);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** ISO weekday 1 (Mon) – 7 (Sun) in the UK. */
export function londonWeekday(date: Date): number {
  const p = londonParts(date);
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: EVENT_TZ, ...opts });

export const formatTime = (d: Date) => fmt({ hour: 'numeric', minute: '2-digit', hour12: true }).format(d).replace(' ', '').toLowerCase();
export const formatShortDate = (d: Date) => fmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(d);
export const formatLongDate = (d: Date) => fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
export const formatDay = (d: Date) => fmt({ day: 'numeric' }).format(d);
export const formatMonth = (d: Date) => fmt({ month: 'short' }).format(d);

export function formatTimeRange(start: Date, end: Date | null) {
  return end ? `${formatTime(start)} – ${formatTime(end)}` : formatTime(start);
}
