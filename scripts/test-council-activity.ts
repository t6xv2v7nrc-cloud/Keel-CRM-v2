// Checks for the Councils map's reading of Outlook and Keel: which council an address is, what is kept from a mailbox,
// how things stand with each council, and what each mailer brought back. Run with: npx tsx scripts/test-council-activity.ts
import { COUNCILS } from '../src/data/councils';
import { boroughShapes, drawnBoroughs, insideBorough } from '../src/lib/boroughShapes';
import { councilNamed, councilOfEmail, councilOfOfficer, councilOfProperty, countyOf } from '../src/lib/councilPlaces';
import { countsAsCouncil, plainSubject, receivedRows, sentRows } from '../src/lib/councilMail';
import type { CouncilMailRow } from '../src/lib/councilMail';
import { agoWords, councilActivity, elsewhere, mailboxRow, mailerResults, onMapByDefault, unlistedAddresses, WEEKS } from '../src/lib/councilActivity';
import { LONDON_BOROUGHS } from '../src/lib/london';
import { mailingList } from '../src/lib/councils';
import type { OfficerRecord, OfficerSend } from '../src/lib/councils';
import type { GraphMessage } from '../src/lib/outlookMail';
import type { Applicant, Property } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};

// the list of councils and the borough outlines
const london = COUNCILS.filter((c) => c.county === null);
check('all 32 London boroughs and the City, by the names Keel uses', london.length === 33 && london.every((c) => LONDON_BOROUGHS.has(c.name)));
check('every London council has an outline of the same name', boroughShapes().length === 33 && london.every((c) => boroughShapes().some((s) => s.name === c.name)));
const outside = london.filter((c) => !insideBorough(c.name, [c.lat, c.lng]));
check('every London council office sits inside its own borough', outside.length === 0, outside.map((c) => c.name).join());
check('names and domains are used once each', new Set(COUNCILS.map((c) => c.name)).size === COUNCILS.length && new Set(COUNCILS.flatMap((c) => c.domains)).size === COUNCILS.flatMap((c) => c.domains).length);
check('the rest are in England, away from each other', COUNCILS.every((c) => c.lat > 50 && c.lat < 54 && c.lng > -4 && c.lng < 2));
const d = drawnBoroughs();
check('the small map draws all 33, their middles inside the box', d.boroughs.length === 33 && d.boroughs.every((b) => b.d.startsWith('M') && b.cx > 0 && b.cx < d.width && b.cy > 0 && b.cy < d.height));

check('an email says which council', councilOfEmail('a@lbbd.gov.uk')?.name === 'Barking & Dagenham' && councilOfEmail('A@BarnetHomes.org')?.name === 'Barnet'
  && councilOfEmail('x@mail.harrow.gov.uk')?.name === 'Harrow' && councilOfEmail('x@example.com') === null);
check('the address Richmond and Wandsworth share goes by the record', councilOfEmail('x@richmondandwandsworth.gov.uk', 'Richmond')?.name === 'Richmond upon Thames'
  && councilOfEmail('x@richmondandwandsworth.gov.uk', 'Wandsworth Council')?.name === 'Wandsworth' && councilOfEmail('x@richmondandwandsworth.gov.uk')?.name === 'Wandsworth');
check('councils as they are written', councilNamed('Dacorum (Herts)')?.name === 'Dacorum' && councilNamed('London Borough of Harrow')?.name === 'Harrow' && councilNamed('Kingston')?.name === 'Kingston upon Thames'
  && councilNamed('Royal Borough of Windsor and Maidenhead')?.name === 'Windsor & Maidenhead' && councilNamed('Hammersmith and Fulham')?.name === 'Hammersmith & Fulham' && councilNamed('') === null && councilNamed('somewhere') === null);
check('the email beats the record', councilOfOfficer({ email: 'x@brent.gov.uk', council: 'Harrow' })?.name === 'Brent' && councilOfOfficer({ email: 'x@gmail.com', council: 'Harrow Council' })?.name === 'Harrow');
const at = (p: Partial<Property>) => councilOfProperty({ borough: null, postcode: null, address_line: '', area: null, ...p } as Property)?.name ?? null;
check('a property\'s council: recorded, else its postcode, else its town', at({ borough: 'Thurrock (Essex)' }) === 'Thurrock' && at({ postcode: 'W14 9ES' }) === 'Hammersmith & Fulham'
  && at({ address_line: 'Crawley Road, Luton LU1', area: 'Luton' }) === 'Luton' && at({ postcode: 'HP7 0AB' }) === 'Buckinghamshire');
check('counties outside London', countyOf({ borough: 'Mole Valley (Surrey)', postcode: 'KT22 7QA', address_line: 'x' }) === 'Surrey' && countyOf({ borough: null, postcode: 'SL1 3SY', address_line: 'x' }) === 'Berkshire'
  && countyOf({ borough: 'Harrow', postcode: 'HA1 1AA', address_line: 'x' }) === null);

// what is kept from a mailbox
const own = new Set(['me@keel.example']);
const none = new Set<string>();
const to = (...xs: string[]) => xs.map((address) => ({ emailAddress: { address } }));
const sentMail: GraphMessage = { id: 'g1', internetMessageId: '<m1>', subject: 'Keel Lettings - Available units', sentDateTime: '2026-12-14T10:00:00Z', conversationId: 'T1', webLink: 'https://outlook.example/1',
  toRecipients: to('me@keel.example'), bccRecipients: to('Lettings@Lambeth.gov.uk', 'landlords@brent.gov.uk', 'friend@example.com', 'someone@dwp.gov.uk') };
const kept = sentRows(sentMail, none, own);
check('a sent list: the councils in Bcc only, never anyone else', kept.map((r) => r.address).join() === 'lettings@lambeth.gov.uk,landlords@brent.gov.uk' && kept.every((r) => r.kind === 'mailer' && r.thread === 'T1'), JSON.stringify(kept));
check('nothing of the email itself is kept', !('body' in kept[0]) && Object.keys(kept[0]).sort().join() === 'address,at,direction,kind,link,message_id,name,subject,thread');
check('an ordinary email to one council is not a mailer; a reply about the list is not one either', sentRows({ ...sentMail, subject: 'A viewing on Tuesday', bccRecipients: to('a@brent.gov.uk') }, none, own)[0].kind === 'email'
  && sentRows({ ...sentMail, subject: 'RE: Keel Lettings - Available units', bccRecipients: to('a@brent.gov.uk') }, none, own)[0].kind === 'email');
check('five councils at once is a mailer whatever it is called', sentRows({ ...sentMail, subject: 'Hello', bccRecipients: to('a@brent.gov.uk', 'a@harrow.gov.uk', 'a@ealing.gov.uk', 'a@camden.gov.uk', 'a@sutton.gov.uk') }, none, own)[0].kind === 'mailer');
const got = (p: Partial<GraphMessage>) => receivedRows({ id: 'g', internetMessageId: '<r1>', receivedDateTime: '2026-12-15T09:00:00Z', subject: 'Hello', from: { emailAddress: { name: 'Jo Example', address: 'jo@brent.gov.uk' } }, ...p }, none, own);
check('from a council: kept; from anyone else: not', got({}).length === 1 && got({ from: { emailAddress: { address: 'someone@example.com' } } }).length === 0 && got({ from: { emailAddress: { address: 'no-reply@brent.gov.uk' } } }).length === 0);
check('an automatic reply is not an answer', got({ subject: 'Automatic reply: Keel Lettings - Available units' })[0].kind === 'auto');
const bounce = got({ subject: 'Undeliverable: Keel Lettings - Available units', from: { emailAddress: { address: 'postmaster@keel.example' } }, bodyPreview: "Your message to old@merton.gov.uk couldn't be delivered. me@keel.example" });
check('a bounce names the address that failed', bounce.length === 1 && bounce[0].address === 'old@merton.gov.uk' && bounce[0].kind === 'bounce');
check('an officer\'s own domain counts, central government does not', countsAsCouncil('a@housing.example', new Set(['housing.example'])) && !countsAsCouncil('a@dwp.gov.uk', none) && !countsAsCouncil('a@housing.example', none));
check('subjects tie a reply to its list', plainSubject('RE: Fwd: Keel Lettings -  Available units') === 'keel lettings - available units');

// how things stand
const now = Date.parse('2026-12-22T12:00:00Z');
let n = 0;
const mail = (address: string, direction: 'sent' | 'received', when: string, p: Partial<CouncilMailRow> = {}): CouncilMailRow => ({ message_id: `<x${++n}>`, address, direction, name: null, at: `${when}T10:00:00Z`, subject: 'About a client', kind: 'email', thread: null, link: null, ...p });
const officer = (p: Partial<OfficerRecord>): OfficerRecord => ({ id: `o${++n}`, name: 'Jo Example', council: null, email: null, status: 'active', route_type: 'housing_officer', ...p });
const home = (borough: string): Property => ({ id: `p${++n}`, borough, postcode: null, address_line: 'Flat 1', status: 'void' } as Property);
const list = 'Keel Lettings - Available units';
const all = [
  mail('jo@harrow.gov.uk', 'received', '2026-12-20', { name: 'Jo Example', subject: 'Any 2 beds?' }), mail('jo@harrow.gov.uk', 'sent', '2026-12-10'),
  mail('a@brent.gov.uk', 'received', '2026-12-10'), mail('a@brent.gov.uk', 'sent', '2026-12-11'),
  mail('b@ealing.gov.uk', 'sent', '2026-12-14', { kind: 'mailer', subject: list }),
  mail('c@camden.gov.uk', 'received', '2026-09-10'),
  mail('d@sutton.gov.uk', 'received', '2026-12-10'), mail('d@sutton.gov.uk', 'sent', '2026-12-14', { kind: 'mailer', subject: list }),
  mail('old@merton.gov.uk', 'sent', '2026-12-14', { kind: 'mailer', subject: list }), mail('old@merton.gov.uk', 'received', '2026-12-14', { kind: 'bounce', subject: `Undeliverable: ${list}` }),
];
const officers = [officer({ email: 'jo@harrow.gov.uk', council: 'Harrow', opt_in_source: 'Asked' }), officer({ email: 'a@brent.gov.uk', council: 'Brent' }), officer({ email: 'gone@brent.gov.uk', council: 'Brent', status: 'left' })];
const client = { id: 'a1', full_name: 'First Last', stage: 'placed', officer_name: 'Jo Example', officer_email: 'jo@harrow.gov.uk', created_at: '2026-12-01T10:00:00Z' } as Applicant;
const acts = councilActivity({ mail: all, officers, applicants: [client], properties: [home('Harrow'), home('Harrow'), home('Brent'), home('Thurrock (Essex)'), { ...home('Harrow'), status: 'let' } as Property], now });
const of = (name: string) => acts.find((a) => a.council.name === name)!;
check('they wrote last: waiting, and the next step says who to answer', of('Harrow').state === 'waiting' && of('Harrow').next?.kind === 'reply' && of('Harrow').next!.words === 'Answer Jo Example: Any 2 beds?' && of('Harrow').words === 'Jo Example wrote 2 days ago', JSON.stringify([of('Harrow').next, of('Harrow').words]));
check('answered since: talking', of('Brent').state === 'talking');
check('a mailer going out is not an answer', of('Sutton').state === 'waiting');
check('written to, nothing back', of('Ealing').state === 'no_reply' && of('Ealing').words === 'List sent 8 days ago, no answer yet', of('Ealing').words);
check('nothing for a month: quiet; never: none', of('Camden').state === 'quiet' && of('Islington').state === 'none' && of('Islington').words === 'Not contacted yet');
check('clients, housed and homes counted, a let one left out', of('Harrow').clients === 1 && of('Harrow').housed === 1 && of('Harrow').homes.length === 2 && of('Thurrock').homes.length === 1);
check('who may be emailed goes by the mailing list rule', of('Harrow').sendable.length === 1 && of('Brent').sendable.length === 0 && of('Brent').officers.length === 2);
check('homes there and nobody to email: says so', of('Brent').next?.kind === 'add_contact', JSON.stringify(of('Brent').next));
check('a bounced address is named', of('Merton').bounced.join() === 'old@merton.gov.uk');
check(`${WEEKS} weeks, this week last`, of('Harrow').weeks.length === WEEKS && of('Harrow').weeks[WEEKS - 1].received === 1 && of('Harrow').weeks[WEEKS - 2].sent === 1, JSON.stringify(of('Harrow').weeks.slice(-2)));
check('the map shows London and anywhere Keel has dealings', onMapByDefault(of('Islington')) && onMapByDefault(of('Thurrock')) && !onMapByDefault(of('Birmingham')));
check('one email to three people there counts once', councilActivity({ mail: ['x', 'y', 'z'].map((a) => mail(`${a}@barnet.gov.uk`, 'sent', '2026-12-20', { message_id: '<same>' })), officers: [], applicants: [], properties: [], now }).find((a) => a.council.name === 'Barnet')!.sent === 1);
const sends: OfficerSend[] = [{ id: 's1', officer_id: String(officers[1].id), kind: 'digest', address: 'a@brent.gov.uk', note: null, sent_at: '2026-12-21T10:00:00Z', sent_by: null, subject: list },
  { id: 's2', officer_id: String(officers[1].id), kind: 'alert', address: 'a@brent.gov.uk', note: null, sent_at: '2026-12-11T15:00:00Z', sent_by: null }];
const withSends = councilActivity({ mail: all, officers, applicants: [], properties: [], sends, now }).find((a) => a.council.name === 'Brent')!;
check('sends recorded in Keel count, unless Outlook has the same one', withSends.sent === 2 && withSends.lastMailer?.at === '2026-12-21T10:00:00Z', JSON.stringify([withSends.sent, withSends.lastMailer]));
check('today, yesterday, days, then the date', agoWords('2026-12-22T01:00:00Z', now) === 'today' && agoWords('2026-12-21T23:00:00Z', now) === 'yesterday' && agoWords('2026-12-01T10:00:00Z', now) === '1 Dec 2026', agoWords('2026-12-01T10:00:00Z', now));

// mailboxes found
const boxes = unlistedAddresses([...all, mail('landlords@hounslow.gov.uk', 'sent', '2026-12-14', { kind: 'mailer', subject: list }), mail('sam.example@hounslow.gov.uk', 'sent', '2026-12-14')], officers);
check('team mailboxes written to but not on the list, never a bounced one or one already on it', boxes.filter((b) => b.mailbox).map((b) => b.address).join() === 'landlords@hounslow.gov.uk'
  && !boxes.some((b) => b.address === 'old@merton.gov.uk' || b.address === 'jo@harrow.gov.uk') && boxes.find((b) => b.address === 'sam.example@hounslow.gov.uk')?.mailbox === false, JSON.stringify(boxes));
const row = { id: 'new', ...mailboxRow(boxes[0]) } as OfficerRecord;
check('added as a mailbox, lists may go to it; a person found the same way may not be sent them', mailingList([row]).addresses.join() === 'landlords@hounslow.gov.uk' && mailingList([officer({ email: 'sam.example@hounslow.gov.uk' })]).addresses.length === 0);
check('councils Keel cannot place are listed apart', elsewhere([mail('info@capital.example', 'sent', '2026-12-14')], []).map((e) => e.domain).join() === 'capital.example');

// what a mailer brought back
const m1 = ['a@brent.gov.uk', 'b@ealing.gov.uk', 'old@merton.gov.uk'].map((a) => mail(a, 'sent', '2026-12-14', { message_id: '<list1>', kind: 'mailer', subject: list, thread: 'T1' }));
const m2 = [mail('a@brent.gov.uk', 'sent', '2026-12-21', { message_id: '<list2>', kind: 'mailer', subject: list, thread: 'T2' })];
const res = mailerResults([...m1, ...m2, mail('b@ealing.gov.uk', 'received', '2026-12-15', { thread: 'T1', subject: `RE: ${list}` }), mail('a@brent.gov.uk', 'received', '2026-12-22', { subject: `Re: ${list}` }),
  mail('old@merton.gov.uk', 'received', '2026-12-14', { kind: 'bounce', subject: `Undeliverable: ${list}`, at: '2026-12-14T10:01:00Z' }), mail('b@ealing.gov.uk', 'received', '2026-12-14', { kind: 'auto', subject: `Automatic reply: ${list}`, at: '2026-12-14T10:02:00Z' }),
  mail('a@brent.gov.uk', 'received', '2026-12-16', { subject: 'Something else' })]);
check('each list: who it went to, who answered it, what bounced', res.length === 2 && res[0].replied.map((r) => r.council).join() === 'Brent' && res[1].addresses.length === 3 && res[1].replied.map((r) => r.council).join() === 'Ealing'
  && res[1].bounced.join() === 'old@merton.gov.uk' && res[1].away === 1, JSON.stringify(res));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll council activity checks pass');
