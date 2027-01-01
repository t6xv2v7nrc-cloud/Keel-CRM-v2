// Checks the red badges (pen and flow, 1 January 2027): which notice goes to which tab, opening a tab clears only that tab,
// More adds up what is inside it, and "Money in" is only for someone else's payment in the last day, as Keel's part.
// Run with: npx tsx scripts/test-new-badges.ts
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { badgeFigure, badgeWords, newCounts, newTotal, tabOpen, TAB_OF, thingsUnder } from '../src/lib/newBadges';
import { noticesFor } from '../src/lib/notifications';
import type { Notice, NoticeKind } from '../src/lib/notifications';
import { paidByOthers, seesFinances } from '../src/lib/moneyIn';
import { paidLine } from '../src/lib/money';
import { MAIN, menuFresh, MORE } from '../src/lib/places';
import type { Receivable } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n      ${detail}` : ''}`);
  if (!ok) failed += 1;
};
const now = new Date(2027, 0, 4, 12, 0);
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const none: ReadonlySet<string> = new Set<string>();
const empty = { applicants: [], deals: [], inbox: [], receivables: [], officerEmails: [], emails: [], stepsDue: 0, now };

// ── which notice goes to which tab: his table ─────────────────────
const TABLE: Record<string, NoticeKind[]> = {
  '/bin': ['bin', 'officer_email'],
  '/pipeline': ['reply', 'record', 'outcome', 'viewing', 'hot', 'email', 'ice'],
  '/': ['steps', 'task'],
  '/finances': ['overdue', 'paid'],
};
for (const [tab, kinds] of Object.entries(TABLE)) check(`${tab === '/' ? 'Home' : tab.slice(1)} counts ${kinds.join(', ')}`, kinds.every((k) => TAB_OF[k] === tab));
check('and no other notice is left out', Object.keys(TAB_OF).sort().join() === Object.values(TABLE).flat().sort().join());
check('every tab with a badge is a page', Object.keys(TABLE).every((t) => [...MAIN, ...MORE].some((p) => p.to === t)));

// ── what is counted: the things in the bell's lines ───────────────
const inbox = ['a', 'b', 'c'].map((id, i) => ({ id, status: 'review', source_hint: null, created_at: ago(3 - i) }));
const mail = [{ message_id: 'm1', from_name: 'An officer', from_address: 'officer@example.gov.uk', subject: null, received_at: ago(1) }];
const busy = noticesFor({ ...empty, inbox, officerEmails: mail, stepsDue: 2, tasksDue: [{ id: 't', title: 'x', due_on: '2027-01-04' }] });
const first = newCounts(busy, none, none, null);
check('three in the Bin and one email to file is 4 on the Bin', first['/bin'] === 4, JSON.stringify(first));
check('two next steps and a task is 3 on Home', first['/'] === 3);
check('the app\'s icon has the same total', newTotal(first) === 7);

// ── opening a tab ─────────────────────────────────────────────────
const seen = new Set(thingsUnder(busy, '/bin'));
const after = newCounts(busy, none, seen, null);
check('opening the Bin clears the Bin and nothing else', after['/bin'] === 0 && after['/'] === 3);
check('nothing is done, and the bell keeps its list', busy.length === 4 && busy.some((n) => n.kind === 'bin'));
const more = noticesFor({ ...empty, inbox: [...inbox, { id: 'd', status: 'review', source_hint: null, created_at: ago(0) }], officerEmails: mail });
check('one more in the Bin after that is 1, not 5', newCounts(more, none, seen, null)['/bin'] === 1);
check('one fewer is not news', newCounts(noticesFor({ ...empty, inbox: inbox.slice(0, 2), officerEmails: mail }), none, seen, null)['/bin'] === 0);
check('one more next step is 1', newCounts(noticesFor({ ...empty, stepsDue: 3 }), none, new Set(thingsUnder(busy, '/')), null)['/'] === 1);
check('nothing shows on the tab being looked at', newCounts(busy, none, none, '/bin')['/bin'] === 0 && newCounts(busy, none, none, '/bin')['/'] === 3);
check('read in the bell is not new on the tab', newCounts(busy, new Set(busy.filter((n) => n.kind === 'bin').map((n) => n.id)), none, null)['/bin'] === 1);
check('a client\'s page or an invoice is not the tab itself', tabOpen('/applicants/1') === null && tabOpen('/finances/invoice/1') === null && tabOpen('/pipeline') === '/pipeline' && tabOpen('/') === '/');

// ── More, and the words ───────────────────────────────────────────
check('More adds up what is inside it', menuFresh([{ fresh: 2 }, {}, { fresh: 1 }]) === 3 && menuFresh([{}]) === 0);
check('over 99 is 99+', badgeFigure(99) === '99' && badgeFigure(100) === '99+');
check('a screen reader hears where', badgeWords(2, 'Bin') === '2 new in Bin');
const badge = readFileSync('src/components/ui/NewBadge.tsx', 'utf8'), count = readFileSync('src/components/ui/CountBadge.tsx', 'utf8');
check('the circle hides its figure from a screen reader and says the words', /aria-hidden>\{badgeFigure/.test(badge) && /sr-only">\{`, \$\{badgeWords/.test(badge));
check('the quiet count is still a plain figure', !/rounded-full|--badge/.test(count));
const css = readFileSync('src/index.css', 'utf8');
check('the pop plays once', /\.keel-new-pop \{ animation: keel-new-pop 500ms [^;]*;/.test(css) && !/keel-new-pop[^;]*infinite/.test(css));

// ── Money in, marked by someone else ──────────────────────────────
const owed = (over: Partial<Receivable>): Receivable => ({
  id: 'r1', kind: 'letting_fee', applicant_id: 'c1', deal_id: null, property_address: null, payer: '[Provider]', provider_id: null, amount: 1400,
  sign_up_on: null, due_on: null, claim_submitted_on: null, status: 'paid', paid_on: '2027-01-04', notes: null, created_at: ago(50), updated_at: ago(1), ...over,
});
const line = (over: object = {}) => ({ id: 'l1', entity_id: 'c1', kind: 'money' as const, body: paidLine(owed({})), created_at: ago(1), actor: 'them', ...over });
const ask = (lines: Array<ReturnType<typeof line>>, receivables = [owed({})], keelPart = (r: Receivable) => r.amount) =>
  paidByOthers({ lines, receivables, meId: 'me', keelPart, nameOf: () => 'First Last', now });
check('someone else marked it paid: said, with their first name', ask([line()])[0]?.by === 'First' && ask([line()])[0]?.amount === 1400);
check('it is Keel\'s part, not the full amount', ask([line()], undefined, () => 700)[0]?.amount === 700 && ask([line()], undefined, () => null)[0]?.amount === null);
check('not when you marked it yourself, or nobody knows who did', ask([line({ actor: 'me' })]).length === 0 && ask([line({ actor: null })]).length === 0);
check('not after a day', ask([line({ created_at: ago(25) })]).length === 0);
check('not once it is put back to owed', ask([line()], [owed({ status: 'due' })]).length === 0);
check('two lines never say the same payment twice', ask([line(), line({ id: 'l2' })]).length === 1);
const paid = noticesFor({ ...empty, paid: ask([line()]) });
check('the bell says Money in, and who marked it', paid.length === 1 && paid[0].title === 'Money in' && paid[0].detail === '£1,400 from [Provider], marked paid by First', paid[0]?.detail ?? '');
check('it goes on Finances', newCounts(paid, none, none, null)['/finances'] === 1);
check('a part nobody recorded has no figure', noticesFor({ ...empty, paid: ask([line()], undefined, () => null) })[0].detail === 'From [Provider], marked paid by First');
check('only for people who can see Finances', !seesFinances('limited') && ['owner', 'member', 'viewer', null, undefined].every((a) => seesFinances(a)));
const provider = readFileSync('src/features/notifications/NoticesProvider.tsx', 'utf8');
check('and it is not even asked for otherwise', /enabled: moneySeen/.test(provider));
check('each thing has a name of its own', new Set(busy.flatMap((n: Notice) => n.of)).size === busy.flatMap((n) => n.of).length);

// ── the number on Keel's icon ─────────────────────────────────────
// the real service worker, with pretend notifications: a shelf for the number, and whether Keel is on the screen
async function icon(start: string | null, pushes: unknown[], seen: 'visible' | 'hidden' | null, can = true) {
  const shelf = new Map<string, string>(start === null ? [] : [['/icon-number', start]]), on: Record<string, (e: unknown) => void> = {}, shown: number[] = [];
  let told = 0;
  const self = {
    addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; }, location: { origin: 'https://keel' },
    registration: { showNotification: async () => { told += 1; } }, navigator: can ? { setAppBadge: async (n: number) => { shown.push(n); } } : {},
    clients: { matchAll: async () => (seen ? [{ visibilityState: seen }] : []) },
  };
  const caches = { open: async () => ({ match: async (k: string) => (shelf.has(k) ? { text: async () => shelf.get(k) } : undefined), put: async (k: string, v: { body: string }) => { shelf.set(k, v.body); } }) };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, URL, Response: class { body: string; constructor(b: string) { this.body = b; } }, Number, Promise, setTimeout });
  const waits: Array<Promise<unknown>> = [];
  for (const d of pushes) on.push({ data: { json: () => d }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);
  return { shown, told };
}
const closed = await icon('2', [{ n: 1 }, { n: 3 }], null);
check('while Keel is closed each notification adds to it, two at once both counted', closed.shown.join() === '3,6' && closed.told === 2, closed.shown.join());
check('the morning summary and a test add nothing', (await icon('2', [{ n: 0 }], null)).shown.length === 0);
check('nothing is added while Keel is being looked at, but it is behind another app', (await icon('2', [{ n: 1 }], 'visible')).shown.length === 0 && (await icon('2', [{ n: 1 }], 'hidden')).shown.join() === '3');
const cannot = await icon(null, [{ n: 1 }], null, false);
check('where there is no icon number the notification still shows', cannot.told === 1 && cannot.shown.length === 0);
check('Keel puts the true number in when it opens, and nothing at 0 or once signed out', /if \(loaded\) iconNumber\(newTotal\(fresh\)\)/.test(provider) && /clearAppBadge\(\)/.test(readFileSync('src/lib/appIcon.ts', 'utf8')) && /iconNumber\(0\)/.test(readFileSync('src/features/auth/session.ts', 'utf8')));
check('the number is kept when the old pieces are cleared out', /key !== CACHE && key !== ICON/.test(readFileSync('public/sw.js', 'utf8')) && /ICON_CACHE = 'keel-icon', ICON_KEY = '\/icon-number'/.test(readFileSync('src/lib/appIcon.ts', 'utf8')));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
