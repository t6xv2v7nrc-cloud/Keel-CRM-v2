// "That's right" on Data health (31 December 2026): someone looked at something Keel thought was wrong, and it is right as it
// is. It is a line on the record's own timeline, like Emails to fix keeps an address as typed, so it needs no migration and
// everyone sees it. The line carries a mark of the answer it was said about, never the answer, so a new wrong answer is asked
// about again. Pure.

import type { Activity } from './types';

export const OK_KIND = 'health_ok';
type Said = { entity: string; id: string; mark: string };
/** A client, home or officer is known by their id; a council by its mark, as it has no record of its own. */
const ref = (entity: string, id: string) => (['applicant', 'property', 'officer'].includes(entity) ? id : '');
export const okKey = (check: string, item: Said) => `${check}:${ref(item.entity, item.id)}:${item.mark}`;

const MARK = /\s*\[([a-z_]+) ([0-9a-z]+)\]$/;
/** The line on the record's timeline: what was looked at, never the answer itself. */
export const okLine = (check: { key: string; label: string }, item: Pick<Said, 'mark'>) => `Checked on Data health, and right as it is: ${check.label} [${check.key} ${item.mark}]`;
export function readOk(line: Pick<Activity, 'entity_type' | 'entity_id' | 'body'>): string | null {
  const m = MARK.exec(line.body);
  return m ? `${m[1]}:${ref(line.entity_type, line.entity_id)}:${m[2]}` : null;
}
/** The line as people read it: the mark at the end is Keel's own. */
export const okWords = (body: string) => body.replace(MARK, '');
