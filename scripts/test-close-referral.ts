// Checks for rejecting a referral or moving a client to Lost (December 2026). Run with: npx tsx scripts/test-close-referral.ts
import { CLOSE_REASONS, clientRejectText, closeLine, readCloseLine, reasonWords, rejectEmail, reopenStage, tellsClient } from '../src/lib/closeReferral';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
setActiveSettings(DEFAULT_SETTINGS);

// Reasons
check('each kind ends with Other', CLOSE_REASONS.rejected.at(-1) === 'Other' && CLOSE_REASONS.lost.at(-1) === 'Other');
check('no em dashes in the reasons', ![...CLOSE_REASONS.rejected, ...CLOSE_REASONS.lost].some((r) => r.includes('\u2014')));
check('a reason with their words after it', reasonWords('Outside the areas we cover', ' wants  Leeds ') === 'Outside the areas we cover (wants Leeds)');
check('Other is their words', reasonWords('Other', 'moved abroad') === 'moved abroad' && reasonWords('Other', '') === 'No reason given');

// The timeline line, and reading it back
const line = closeLine('rejected', 'referred', 'Nothing we have fits their size', 'family of 6');
check('rejected line', line === 'Referral rejected (was referred): Nothing we have fits their size (family of 6)', line);
const back = readCloseLine(line);
check('read back: rejected, was referred, why', back?.kind === 'rejected' && back.from === 'referred' && back.reason === 'Nothing we have fits their size (family of 6)', JSON.stringify(back));
const lost = readCloseLine(closeLine('lost', 'viewing', 'Housed elsewhere'));
check('lost line reads back', lost?.kind === 'lost' && lost.from === 'viewing' && lost.reason === 'Housed elsewhere');
check('other lines are not closing lines', readCloseLine('Stage referred → lost (went cold: nothing for 30 days)') === null && readCloseLine(null) === null
  && readCloseLine('Reopened: back to referred') === null);

// Reopen
check('reopen puts them back where they were', reopenStage('viewing', true) === 'viewing' && reopenStage('lead', true) === 'lead');
check('unknown: referred for an officer referral, else a lead', reopenStage(null, true) === 'referred' && reopenStage(null, false) === 'lead');
check('never back past an offer', reopenStage('placed', false) === 'lead' && reopenStage('lost', true) === 'referred');

// The message to the client
for (const r of CLOSE_REASONS.rejected.filter((x) => tellsClient('rejected', x))) {
  const text = clientRejectText({ full_name: 'First Last' }, r, 'Your Name');
  check(`to the client, ${r.toLowerCase()}: kind, complete, signed`, text.startsWith('Hi First,') && text.endsWith('Your Name, Keel Lettings') && !/[{}\u2014]|Last|\n{3}| {2}/.test(text), text.split('\n')[0]);
}
check('it points them to their council', /council/.test(clientRejectText({ full_name: 'First Last' }, 'Needs supported housing', null)));
check('someone who went elsewhere is not told Keel cannot help', !tellsClient('lost', 'Housed elsewhere'));
check('no reason given is still a whole message', !/[{}]/.test(clientRejectText({ full_name: 'First Last' }, 'Other', 'Your Name')));

// The email to the officer
const a = { full_name: 'Tunde Adebayo Sample', officer_name: 'Grace Okafor' };
const e = rejectEmail(a, 'rejected', 'Outside the areas we cover', 'Ridwan');
check('to the officer by first name, client by first name only', e.body.startsWith('Hi Grace,') && e.body.includes('referring Tunde.') && !e.body.includes('Adebayo') && e.subject === 'Your referral: Tunde', e.subject);
check('says why, in lower case after a colon', e.body.includes('not able to help with this one: outside the areas we cover.'));
check('signed off', e.body.includes('Kind regards,'));
const o = rejectEmail({ full_name: 'Tunde Sample', officer_name: null }, 'rejected', 'Other');
check('no officer name: Hi there; Other gives no reason', o.body.startsWith('Hi there,') && o.body.includes('not able to help with this one.'));
const l = rejectEmail(a, 'lost', 'Housed elsewhere');
check('lost: closed with the reason', l.body.includes('we have closed their referral with us: housed elsewhere.'));
check('never mentions an incentive', ![e.body, o.body, l.body].some((b) => /incentive/i.test(b)));
check('no em dashes in the emails', ![e.body, o.body, l.body].some((b) => b.includes('\u2014')));

console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
