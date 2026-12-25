// Checks for follow-ups (December 2026): nobody waiting for a reply drops off by themselves, one Needs a push list with
// each client once, and tasks. Made-up people only. Run with: npx tsx scripts/test-followups.ts
import { replyGroups, awaitingReply } from '../src/lib/followUp';
import { pushRows, workQueue } from '../src/lib/workQueue';
import { aboutWords, dueWord, isDue, isLate, sortTasks, taskPushes, tasksDueFor } from '../src/lib/tasks';
import type { Task } from '../src/lib/tasks';
import { noticesFor, pushWorthy } from '../src/lib/notifications';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import type { Applicant, Deal, Property, Provider } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `  (${detail})`}`); if (!ok) failed += 1; };
setActiveSettings(DEFAULT_SETTINGS);

const now = new Date(2026, 9, 20, 14, 0); // Tuesday 20 October 2026, 2pm
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const day = (n: number) => { const d = new Date(now.getTime() + n * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let n = 0;
const client = (p: Partial<Applicant>) => ({ id: `c${++n}`, full_name: `Client Number${n}`, stage: 'referred', created_at: ago(5), stage_changed_at: ago(2), officer_name: null, officer_email: null,
  officer_phone: null, officer_replied_at: null, nominated_at: null, iced_at: null, iced_until: null, next_call_at: null, last_contact_at: null, last_inbound_at: null, assigned_to: null, ...p }) as Applicant;
const nobody = () => null;

// ── Awaiting reply: three groups, nobody dropped ──
const today = client({ last_inbound_at: ago(0.2) });
const two = client({ last_inbound_at: ago(2) });
const fifteen = client({ last_inbound_at: ago(15), created_at: ago(40) });
const answered = client({ last_inbound_at: ago(15), last_contact_at: ago(14), created_at: ago(40) });
const lost = client({ last_inbound_at: ago(2), stage: 'lost' as Applicant['stage'] });
const g = replyGroups([today, two, fifteen, answered, lost], nobody, now);
check('a message from this morning waits under 24 hours', g.waiting.length === 1 && g.waiting[0].applicant.id === today.id);
check('two days with no reply is overdue', g.overdue.length === 1 && g.overdue[0].applicant.id === two.id);
check('a message 15 days old with no reply is in "No reply recorded", not gone', g.unrecorded.length === 1 && g.unrecorded[0].applicant.id === fifteen.id);
check('recording a reply takes them off all three', [two, fifteen, today].every((a) => { const x = replyGroups([a], () => ago(0), now); return !x.waiting.length && !x.overdue.length && !x.unrecorded.length; }));
const ticked = replyGroups([{ ...fifteen, last_contact_at: g.unrecorded[0].since } as Applicant], nobody, now);
check('"Answered" (dated from their message) takes them off too', !ticked.unrecorded.length && !ticked.overdue.length);
const again = replyGroups([{ ...fifteen, last_contact_at: g.unrecorded[0].since, last_inbound_at: ago(0.1) } as Applicant], nobody, now);
check('and they come back if they message again', again.waiting.length === 1);
check('the short list still leaves out the very old ones', awaitingReply([today, two, fifteen], nobody, now).length === 2);

// ── Needs a push: once each, every reason ──
const both = client({ full_name: 'Both Reasons', last_inbound_at: ago(3), created_at: ago(20), stage_changed_at: ago(20), assigned_to: 'u1' });
const late = client({ full_name: 'Late Step', next_step: 'Chase documents', next_call_at: day(-2), last_contact_at: ago(3), assigned_to: 'u2' });
const fine = client({ full_name: 'All Fine', last_contact_at: ago(1), next_call_at: day(2) });
const iced = client({ full_name: 'On Ice', last_inbound_at: ago(9), iced_at: ago(1), iced_until: day(20) });
const cold = client({ full_name: 'Gone Cold', created_at: ago(70), stage_changed_at: ago(70), last_contact_at: ago(60) });
const q = workQueue([both, late, fine, iced, cold, lost], [] as Deal[], nobody, now);
const row = (a: Applicant) => q.filter((r) => r.applicant.id === a.id);
check('stuck and awaiting reply: on the list once, with both reasons', row(both).length === 1 && ['reply', 'stuck'].every((k) => row(both)[0].reasons.some((r) => r.key === k)), JSON.stringify(row(both)[0]?.reasons));
check('its one action is the reply', row(both)[0].action.words === 'Reply to Both' && row(both)[0].action.card === 'notes');
check('a late next step says what the step was', row(late)[0].action.words === 'Chase documents' && row(late)[0].pressing);
check('clients on ice and lost are never on it', !row(iced).length && !row(lost).length);
check('a client who is fine is not in "All"', !pushRows(q, 'all').some((r) => r.applicant.id === fine.id));
check('gone cold is its own reason, and not also stuck', row(cold)[0].reasons.some((r) => r.key === 'cold') && !row(cold)[0].reasons.some((r) => r.key === 'stuck'));
check('someone waiting comes before someone cold', q.findIndex((r) => r.applicant.id === both.id) < q.findIndex((r) => r.applicant.id === cold.id));
check('only one person\'s clients', q.filter((r) => r.applicant.assigned_to === 'u1').every((r) => r.applicant.id === both.id));

// ── Tasks ──
const task = (p: Partial<Task>): Task => ({ id: `t${++n}`, title: 'Ask for photos', due_on: day(0), owner_id: 'u1', applicant_id: null, property_id: null, provider_id: null, council: null, done_at: null, done_by: null, created_by: 'u1', created_at: ago(1), ...p });
const t0 = task({}), tLate = task({ due_on: day(-3) }), tNext = task({ due_on: day(4) }), tDone = task({ due_on: day(-3), done_at: ago(1), done_by: 'u1' }), tAny = task({ owner_id: null }), tTheirs = task({ owner_id: 'u2' });
check('due today and late are due; later and done are not', isDue(t0, day(0)) && isDue(tLate, day(0)) && !isDue(tNext, day(0)) && !isDue(tDone, day(0)));
check('a late one stays until it is done or moved', isLate(tLate, day(0)) && !isLate({ ...tLate, due_on: day(1) }, day(0)) && !isLate({ ...tLate, done_at: ago(0) }, day(0)));
check('open first by day, then done', sortTasks([tDone, tNext, t0, tLate]).map((t) => t.id).join() === [tLate, t0, tNext, tDone].map((t) => t.id).join());
check('mine: my own and anyone\'s, never someone else\'s', tasksDueFor([t0, tAny, tTheirs, tNext], 'u1', now).map((t) => t.id).join() === [t0.id, tAny.id].join());
check('the words say when', dueWord({ due_on: day(-3), done_at: null }, day(0)).startsWith('Was due '));
const where = aboutWords(task({ property_id: 'p1' }), { applicants: [], properties: [{ id: 'p1', address_line: 'Flat 3, 12 Example Road, Harrow HA1 2AA' } as Property], providers: [] as Provider[] });
check('a property task opens that property', !!where && where.href.startsWith('/properties?q='), JSON.stringify(where));
const morning = new Date(2026, 9, 20, 9, 0);
const named = task({ title: 'Ring Private Person about her benefits', owner_id: 'u1' });
const p = taskPushes([named, tTheirs], ['u1', 'u2', 'u3'], new Set(), morning);
check('phones: each person hears about their own, once, with no names or words', p.length === 2 && p.every((m) => !/Private|benefits/.test(`${m.title}${m.body}`)) && !taskPushes([named], ['u1'], new Set([p[0].key]), morning).length);
check('phones: never outside the morning', !taskPushes([named], ['u1'], new Set(), now).length);
const bell = noticesFor({ applicants: [], deals: [], inbox: [], receivables: [], officerEmails: [], emails: [], stepsDue: 0, tasksDue: [t0, tLate], now });
check('the bell: one line for tasks, not their words, and not pushed twice', bell.length === 1 && bell[0].title === '2 tasks due' && !/photos/.test(JSON.stringify(bell)) && !pushWorthy(bell[0]));

console.log(failed ? `\n${failed} failed` : '\nAll follow-up checks passed');
process.exit(failed ? 1 : 0);
