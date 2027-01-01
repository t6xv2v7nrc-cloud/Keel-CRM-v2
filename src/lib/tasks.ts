// Tasks (0053, December 2026): something to do by a day, for one person, about a client, a property, a council or a
// provider, or nothing in particular. A client's own next step stays on the client; Home shows both together. Pure.

import type { Applicant, Property, Provider } from './types';
import { dayWord, isoDay } from './calls';
import { shortAddress } from './progress';

export interface Task {
  id: string; title: string; due_on: string; owner_id: string | null;
  applicant_id: string | null; property_id: string | null; provider_id: string | null; council: string | null;
  done_at: string | null; done_by: string | null; created_by: string | null; created_at: string;
}
export type TaskAbout = Partial<Pick<Task, 'applicant_id' | 'property_id' | 'provider_id' | 'council'>>;

export const isDone = (t: Pick<Task, 'done_at'>) => !!t.done_at;
/** Due today or before, and not done. */
export const isDue = (t: Pick<Task, 'done_at' | 'due_on'>, today = isoDay(new Date())) => !t.done_at && t.due_on <= today;
export const isLate = (t: Pick<Task, 'done_at' | 'due_on'>, today = isoDay(new Date())) => !t.done_at && t.due_on < today;
/** This person's: theirs, or nobody's yet. */
export const isMine = (t: Pick<Task, 'owner_id'>, me: string | null) => !t.owner_id || t.owner_id === me;

/** Open ones first by day, then the ones done, newest first. */
export const sortTasks = (list: Task[]) => [...list].sort((a, b) => Number(isDone(a)) - Number(isDone(b))
  || (isDone(a) ? (b.done_at ?? '').localeCompare(a.done_at ?? '') : a.due_on.localeCompare(b.due_on)) || a.created_at.localeCompare(b.created_at));

/** "Due today", "Was due Tuesday", "Due in 9 days". */
export function dueWord(t: Pick<Task, 'due_on' | 'done_at'>, today = isoDay(new Date())): string {
  if (t.done_at) return 'Done';
  return t.due_on < today ? `Was due ${dayWord(t.due_on)}` : `Due ${dayWord(t.due_on)}`;
}

export const about = (t: Task, x: TaskAbout) => (x.applicant_id ? t.applicant_id === x.applicant_id : x.property_id ? t.property_id === x.property_id
  : x.provider_id ? t.provider_id === x.provider_id : x.council ? t.council === x.council : false);

/** What a task is about, in words, and where to open it. Null when it is about nothing in particular. */
export function aboutWords(t: Task, x: { applicants: Applicant[]; properties: Property[]; providers: Provider[] }): { words: string; href: string } | null {
  if (t.applicant_id) { const a = x.applicants.find((c) => c.id === t.applicant_id); return a ? { words: a.full_name, href: `/applicants/${a.id}` } : null; }
  if (t.property_id) { const p = x.properties.find((c) => c.id === t.property_id); return p ? { words: shortAddress(p.address_line), href: `/properties?q=${encodeURIComponent(shortAddress(p.address_line))}` } : null; }
  if (t.provider_id) { const p = x.providers.find((c) => c.id === t.provider_id); return p ? { words: p.name || p.tag, href: '/settings?tab=providers' } : null; }
  return t.council ? { words: t.council, href: `/councils?council=${encodeURIComponent(t.council)}` } : null;
}

/** For the bell: this person's tasks due, as one line (unread again when there are more). */
export const tasksDueFor = (tasks: Task[], me: string | null, now = new Date()) => tasks.filter((t) => isMine(t, me) && isDue(t, isoDay(now)));

/** For phones: each person's tasks due, once a morning on any day they have some (server time is London time). */
export function taskPushes(tasks: Task[], people: string[], sent: ReadonlySet<string>, now: Date): Array<{ user: string; key: string; title: string; body: string; n: number }> {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins < 8 * 60 + 30 || mins >= 11 * 60) return [];
  const today = isoDay(now);
  return people.flatMap((user) => {
    const key = `tasks:${today}:${user}`;
    const due = sortTasks(tasks.filter((t) => t.owner_id === user && isDue(t, today)));
    if (!due.length || sent.has(key)) return [];
    // titles are the person's own words and may name a client: the phone says how many, not what
    return [{ user, key, title: due.length === 1 ? 'You have a task due today' : `You have ${due.length} tasks due today`, body: 'Open Keel to see them', n: due.length }];
  });
}
