/** Local-time helpers for the calendar forms. Dates are `YYYY-MM-DD`, times are `HH:mm`. */

const pad = (value: number) => String(value).padStart(2, '0');

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const toIsoTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

export const todayIso = () => toIsoDate(new Date());

/** `'2026-11-15'` → a local Date at midnight. */
export function fromIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** `'16:30'` → a Date today at that time (only the time part matters). */
export function fromIsoTime(value: string): Date {
  const [hour, minute] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date;
}

export const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
export const isIsoTime = (value: string) => /^\d{2}:\d{2}$/.test(value);

/** `'2026-11-15'` → `'15 nov 2026'`. */
export function formatDateLabel(value: string): string {
  const date = fromIsoDate(value);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** True when date + time is already over on this device's clock. */
export function isPast(date: string, time: string): boolean {
  const [hour, minute] = time.split(':').map(Number);
  const moment = fromIsoDate(date);
  moment.setHours(hour, minute, 0, 0);
  return moment.getTime() <= Date.now();
}
