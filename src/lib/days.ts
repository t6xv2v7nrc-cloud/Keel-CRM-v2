// Calendar days, as YYYY-MM-DD on this device's clock: "today" is today in the UK, not in UTC. And how a day reads beside now.

import { weekdayName } from './format';

export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayIso = () => isoDay(new Date());
export function addDays(n: number, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + n);
  return isoDay(d);
}
const dayNumber = (iso: string) => Math.round(new Date(`${iso}T12:00:00`).getTime() / 86_400_000);

/** "Today", "Tomorrow", "Thursday", "in 12 days", "Yesterday", "3 days ago". */
export function dayLabel(iso: string): string {
  const diff = dayNumber(iso) - dayNumber(todayIso());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return weekdayName(iso);
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}

/** dayLabel for the middle of a sentence: "today", "tomorrow", but "Thursday" keeps its capital. */
export const dayWord = (iso: string) => {
  const l = dayLabel(iso);
  return /^(Today|Tomorrow|Yesterday)$/.test(l) ? l.toLowerCase() : l;
};
