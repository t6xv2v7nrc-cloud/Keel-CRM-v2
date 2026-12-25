// Checks for the Bin's steps (December 2026): the questions, the steps, picking up where it was left, and the messages.
// Run with: npx tsx scripts/test-bin-process.ts
import { asClient, questionsOf, readOpen, sizeKnown, stepsOf } from '../src/lib/binProcess';
import type { OpenInBin } from '../src/lib/binProcess';
import { waitingMessage, withoutStars } from '../src/lib/whatsapp';
import { DEFAULT_REJECT, DEFAULT_SETTINGS, DEFAULT_WAITING, setActiveSettings } from '../src/lib/settings';
import { forgetsOnSignOut } from '../src/lib/security';
import type { ExtractedApplicant } from '../src/types/extraction';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings(DEFAULT_SETTINGS);

const received = '2026-12-14T10:00:00.000Z';
const of = (x: ExtractedApplicant) => questionsOf(asClient(x, received));
const keys = (x: ExtractedApplicant) => of(x).map((q) => q.key).join(' ');
const open = (x: ExtractedApplicant) => of(x).filter((q) => !q.answered).map((q) => q.key).join(' ');

// Someone still in the Bin, read as a client
const a = asClient({ full_name: 'First Last', on_uc: true, officer_name: 'Officer One' }, received);
check('dated from when they got in touch, never from now', a.created_at === received && a.stage_changed_at === received);
check('an officer sent them: the first reply runs from then', a.nominated_at === received && asClient({ full_name: 'First Last' }, received).nominated_at === null);

// The questions
check('nothing known: every question is still to ask', open({ full_name: 'First Last' }) === keys({ full_name: 'First Last' }), open({ full_name: 'First Last' }));
check('a family is not asked their age: they are paid by household', !keys({ full_name: 'First Last', household_type: 'family', adults: 1, children: 2 }).includes('age'));
check('a single person is', keys({ full_name: 'First Last', household_type: 'single' }).includes('age'));
check('PIP: no age and no benefit cap to ask', !/age|cap/.test(keys({ full_name: 'First Last', household_type: 'single', pip: true })), keys({ full_name: 'First Last', household_type: 'single', pip: true }));
check('not on UC: no benefit cap to ask', !keys({ full_name: 'First Last', on_uc: false }).includes('cap'));
check('what they said counts as answered', !open({ full_name: 'First Last', notes: "I'm 28 and looking for a studio in Harrow" }).match(/age|area/), open({ full_name: 'First Last', notes: "I'm 28 and looking for a studio in Harrow" }));
const full: ExtractedApplicant = { full_name: 'First Last', household_type: 'single', adults: 1, age_band: '35_plus', on_uc: true, pip: false, postcode_area: 'HA1, UB', benefit_cap: 'not_capped' };
check('all answered', open(full) === '', open(full));
check('questions read plainly, no em dashes', of({ full_name: 'First Last' }).every((q) => q.ask.endsWith('?') && !(q.ask + q.why).includes('\u2014')));

// The steps
check('details first', stepsOf('details', false).map((s) => s.state).join(' ') === 'now todo todo');
check('homes, then the message', stepsOf('homes', false).map((s) => `${s.label} ${s.state}`).join(', ') === 'Details done, Homes now, Message todo');
check('cannot help: the middle step is the reason', stepsOf('reject', true)[1].label === 'Reason' && stepsOf('message', true).map((s) => s.state).join(' ') === 'done done now');

// A home nobody has recorded the size of is only a maybe
check('no size recorded: never counted as fitting', !sizeKnown({ cautions: ['Size not stated'] }) && sizeKnown({ cautions: ['Bigger than needed'] }));

// Coming back from WhatsApp
const now = Date.parse('2026-12-14T12:00:00Z');
const left: OpenInBin = { item: 'i1', client: 'c1', step: 'message', homes: ['p1', 'p2'], reject: null, at: now - 60_000 };
check('picks up at the same step', JSON.stringify(readOpen(JSON.stringify(left), now)) === JSON.stringify(left));
check('not saved yet: back to their details', readOpen(JSON.stringify({ ...left, client: null }), now)?.step === 'details');
check('after 12 hours it starts again', readOpen(JSON.stringify({ ...left, at: now - 13 * 3_600_000 }), now) === null);
check('anything else on the device is ignored', readOpen('nonsense', now) === null && readOpen(null, now) === null && readOpen('{"item":1}', now) === null && readOpen(JSON.stringify({ ...left, step: 'pay' }), now) === null);
check('gone at sign out, and it never holds a name', forgetsOnSignOut('keel-bin-open') && !/name|phone|email/.test(Object.keys(left).join()));

// The words
const w = waitingMessage('First Last', 'Your Name');
check('nothing fits yet: by first name, signed', w.startsWith('Hi First, ') && w.endsWith('Your Name, Keel Lettings') && !w.includes('Last'), w.split('\n')[0]);
check('no name set: signed Keel Lettings, no stray comma', waitingMessage('First Last', null).endsWith('\nKeel Lettings'));
check('either way of writing a placeholder works', waitingMessage('First Last', 'Your Name', 'Hi {first_name}. {my name}') === 'Hi First. Your Name');
check('the standard wordings: no em dashes, no council money', ![DEFAULT_WAITING, DEFAULT_REJECT].some((t) => /\u2014|incentive/i.test(t)));
check('bold stars go from an email', withoutStars('*Studio, 1 Sample Road*\nRent £900') === 'Studio, 1 Sample Road\nRent £900');

console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
process.exit(failed ? 1 : 0);
