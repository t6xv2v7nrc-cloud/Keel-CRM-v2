// Looking after people's details (December 2026): the log of who did what in words (0048), one person's data to take
// out (0049), and whose details have been kept long enough. Pure, so scripts/test-privacy.ts can check it.

import type { Applicant } from './types';
import { fullDate, clockTime } from './format';

// ── Who did what ───────────────────────────────────────────────────

export type AuditAction = 'viewed' | 'added' | 'changed' | 'deleted' | 'exported' | 'shared' | 'erased';
export interface AuditRow { id: number; at: string; actor: string | null; action: AuditAction; table_name: string; record_id: string | null; client_id: string | null; fields: string[] | null; note: string | null }

const THINGS: Record<string, string> = {
  applicants: 'client', calls: 'call', deals: 'home put forward', receivables: 'fee or incentive', placements: 'sign-up record', properties: 'property',
  providers: 'provider', officers: 'housing officer', requests: 'request to a provider', inbox_items: 'Bin item', council_schemes: 'council scheme',
  settings: 'team settings', team_members: 'who is on the team', not_duplicates: 'note that two clients are different people', client_merges: 'merge', tasks: 'task',
};
const FIELD_WORDS: Record<string, string> = {
  full_name: 'name', on_uc: 'UC', pip: 'PIP', lcwra: 'LCWRA', sar_exempt: 'shared rate exemption', sar_exempt_reason: 'exemption reason', budget_pcm: 'budget',
  date_of_birth: 'date of birth', household_type: 'who is moving in', referring_borough: 'borough', assigned_to: 'who looks after them', next_call_at: 'next step date',
  share_with_landlords: 'OK to share', last_contact_at: 'last contact', last_inbound_at: 'last message', rent_pcm: 'rent', brma: 'LHA area', lha_area: 'LHA area',
  status: 'status', tier_locked: 'tier set by hand', raw_text: 'words', image_path: 'screenshot', availability_confirmed_at: 'still available', confirmed_at: 'when confirmed',
};
export const fieldWords = (f: string) => FIELD_WORDS[f] ?? f.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/ (at|on|id)$/, '').toLowerCase();
export const thingWords = (t: string) => THINGS[t] ?? t.replace(/_/g, ' ');

/** One line of the log without who and when: "changed a client: notes, budget". */
export function auditWords(r: AuditRow, client: string | null): string {
  const whom = r.client_id ? client ?? 'a client no longer in Keel' : null;
  if (r.action === 'viewed') return `opened ${whom ?? 'a client'}`;
  if (r.action === 'exported') return `took out ${whom ?? 'a client'}'s details${r.note ? `: ${r.note.toLowerCase()}` : ''}`;
  if (r.action === 'shared') return `shared ${whom ?? 'a client'}'s details${r.note ? ` (${r.note})` : ''}`;
  if (r.action === 'erased') return `erased a client${r.note ? `: ${r.note}` : ''}`;
  if (r.table_name === 'client_merges') return `${/undid/i.test(r.note ?? '') ? 'undid a merge of' : 'merged a duplicate into'} ${whom ?? 'a client'}`;
  const thing = r.table_name === 'applicants' ? whom! : r.table_name === 'settings' || r.table_name === 'team_members' ? thingWords(r.table_name)
    : `a ${thingWords(r.table_name)}${whom ? ` for ${whom}` : ''}`;
  const fields = (r.fields ?? []).map(fieldWords);
  const shown = [...new Set(fields)];
  return `${r.action} ${thing}${shown.length ? `: ${shown.slice(0, 5).join(', ')}${shown.length > 5 ? ` and ${shown.length - 5} more` : ''}` : ''}`;
}

export interface AuditLine { key: number; at: string; actor: string | null; words: string; client_id: string | null; times: number; serious: boolean }
/** The log to read: the same thing done to many records in the same few minutes is one line ("changed 12 properties"). */
export function auditLines(rows: AuditRow[], nameOf: (client: string) => string | null): AuditLine[] {
  const out: Array<AuditLine & { group: string }> = [];
  for (const r of rows) {
    const words = auditWords(r, r.client_id ? nameOf(r.client_id) : null);
    const group = `${r.actor}|${r.action}|${r.table_name}`;
    const last = out[out.length - 1];
    if (last && last.group === group && r.action !== 'erased' && r.action !== 'exported' && Math.abs(Date.parse(last.at) - Date.parse(r.at)) < 5 * 60_000) {
      last.times += 1;
      if (last.words !== words) {
        const t = thingWords(r.table_name);
        last.words = r.action === 'viewed' ? `opened ${last.times} clients` : r.table_name === 'settings' || r.table_name === 'team_members' ? `${r.action} ${t}`
          : `${r.action} ${last.times} ${t === 'property' ? 'properties' : t === 'home put forward' ? 'homes put forward' : t === 'fee or incentive' ? 'fees or incentives' : t === 'request to a provider' ? 'requests to providers' : t.startsWith('note that') ? 'notes that two clients are different people' : `${t}s`}`;
        if (last.client_id !== r.client_id) last.client_id = null;
      }
      continue;
    }
    out.push({ key: r.id, at: r.at, actor: r.actor, words, client_id: r.client_id, times: 1, group, serious: r.action === 'deleted' || r.action === 'erased' || r.action === 'exported' });
  }
  return out;
}

// ── How long details are kept ──────────────────────────────────────

export const KEEP_CHOICES: Array<[number, string]> = [[0, 'Not decided'], [6, '6 months'], [12, '1 year'], [24, '2 years'], [36, '3 years'], [72, '6 years']];

/** The last thing that happened with a client, by the dates on their record. */
export const lastTouched = (a: Applicant): string => [a.created_at, a.stage_changed_at, a.last_contact_at, a.last_inbound_at, a.last_outreach_at]
  .filter((x): x is string => !!x).sort().pop() ?? a.created_at;

/** Closed clients (Lost, never housed) nothing has happened with for longer than the team keeps details. Oldest first. */
export function pastKeeping(clients: Applicant[], months: number, now: Date): Applicant[] {
  if (!(months > 0)) return [];
  const limit = new Date(now); limit.setMonth(limit.getMonth() - months);
  const cut = limit.toISOString();
  return clients.filter((a) => a.stage === 'lost' && new Date(lastTouched(a)).toISOString() < cut).sort((a, b) => lastTouched(a).localeCompare(lastTouched(b)));
}

// ── A copy of everything held about one person ─────────────────────

export interface PersonRecord {
  client: Record<string, unknown>;
  timeline: Array<Record<string, unknown>>; calls: Array<Record<string, unknown>>; homes: Array<Record<string, unknown>>;
  received: Array<Record<string, unknown>>; emails: Array<Record<string, unknown>>; requests: Array<Record<string, unknown>>;
  /** since 0053 */
  tasks?: Array<Record<string, unknown>>;
}
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const when = (v: unknown) => { const d = new Date(String(v)); return Number.isNaN(d.getTime()) ? String(v ?? '') : `${fullDate(d.toISOString())}, ${clockTime(d)}`; };
const say = (v: unknown): string => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? when(v) : String(v));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One page anyone can open and read, with nothing in it that loads from elsewhere. */
export function personPage(r: PersonRecord, by: string, now: Date): string {
  const name = String(r.client.full_name ?? 'Client');
  const answers = Object.entries(r.client).filter(([k, v]) => k !== 'id' && v !== null && v !== '' && !(Array.isArray(v) && !v.length));
  const part = (title: string, rows: Array<Record<string, unknown>>, line: (x: Record<string, unknown>) => string) =>
    (rows.length ? `<h2>${title}</h2><table>${rows.map((x) => `<tr><th>${esc(when(x.at))}</th><td>${line(x)}</td></tr>`).join('')}</table>` : `<h2>${title}</h2><p class="none">Nothing held.</p>`);
  const words = (x: unknown) => esc(x).replace(/\n/g, '<br>');
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name)}: details held by ${esc(by)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;color:#0a2342;max-width:760px;margin:32px auto;padding:0 20px}h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:32px 0 8px}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid #d9e1ec;overflow-wrap:anywhere}th{width:34%;font-weight:600}.none,.by{color:#50627c;margin:0}@media print{body{margin:0}}</style></head><body>
<h1>${esc(name)}</h1><p class="by">Details held by ${esc(by)} on ${esc(fullDate(now.toISOString()))}</p>
<h2>Their record</h2><table>${answers.map(([k, v]) => `<tr><th>${esc(cap(fieldWords(k)))}</th><td>${words(say(v))}</td></tr>`).join('')}</table>
${part('What they or their council sent', r.received, (x) => `${x.from ? `<strong>${esc(x.from)}</strong><br>` : ''}${words(x.words)}${x.screenshot ? '<br><em>A screenshot is held too.</em>' : ''}`)}
${part('Emails about them', r.emails, (x) => `<strong>${esc(x.from)}</strong>${x.subject ? `: ${esc(x.subject)}` : ''}<br>${words(x.words)}`)}
${part('Timeline and notes', r.timeline, (x) => words(x.words))}
${part('Calls', r.calls, (x) => `${esc(cap(String(x.direction ?? '')))}, ${esc(String(x.outcome ?? '').replace(/_/g, ' '))}${x.notes ? `<br>${words(x.notes)}` : ''}`)}
${part('Homes they were put forward for', r.homes, (x) => `<strong>${esc(x.address)}</strong><br>${esc(cap(String(x.status ?? '').replace(/_/g, ' ')))}${x.viewing_at ? `, viewing ${esc(when(x.viewing_at))}` : ''}${x.why_ended ? `, ${esc(x.why_ended)}` : ''}${x.notes ? `<br>${words(x.notes)}` : ''}`)}
${part('Tasks about them', r.tasks ?? [], (x) => `${words(x.words)}${x.done_at ? `<br>Done ${esc(when(x.done_at))}` : ''}`)}
${part('Messages to providers about them', r.requests, (x) => `<strong>${esc(x.address)}</strong><br>${words(x.words)}`)}
</body></html>`;
}

/** Wording for the website's privacy notice, naming who handles details for Keel. For Ridwan to check and paste. */
export const PROCESSOR_WORDS = (claudeOn: boolean) => [
  'We use a small number of trusted companies to run our systems. They only handle your details on our instructions:',
  '- Supabase stores our client records, in the EU.',
  '- Netlify runs our website and client system.',
  '- Microsoft provides our email (Outlook), including emails about you between us and your council.',
  ...(claudeOn ? ['- Anthropic reads screenshots and documents we receive about you, so we can fill in your record. It does not use them to train its models.'] : []),
  'We keep your details for as long as we need them to help you find a home, and then delete them. You can ask us for a copy of what we hold about you, or ask us to delete it, at any time.',
].join('\n');
