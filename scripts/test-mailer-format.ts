// Checks for the Keel mailer layout: areas, rows, the LHA column, types, addresses, the words and the HTML. The layout
// is Ridwan's own mailer of December 2026. Run with: npx tsx scripts/test-mailer-format.ts
import { sendables } from '../src/lib/mailer';
import {
  againstWords, areaFigures, floorPhrase, mailAddress, mailBills, mailDoc, mailHtml, mailRate, mailSubject, mailText, mailType, introText, signatureDetails, STOP_LINE, unitWords,
} from '../src/lib/mailerFormat';
import { rateFor } from '../src/lib/lha';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import type { Property } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
const is = (label: string, got: unknown, want: unknown) => check(label, got === want, got === want ? '' : `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
setActiveSettings(DEFAULT_SETTINGS);
const today = '2026-12-21';
const nwl = rateFor('North West London', 1)!, nwlRoom = rateFor('North West London', 0)!, nwl4 = rateFor('North West London', 4)!;
let n = 0;
const prop = (p: Partial<Property>): Property => ({
  id: `p${String(++n).padStart(3, '0')}`, address_line: `Flat ${n}, 1 Station Road, Harrow HA1 2AA`, postcode: 'HA1 2AA', borough: 'Harrow', area: null, property_type: 'En-suite Studio', bedrooms: 0,
  rent_pcm: nwl, rent_text: null, status: 'void', available_from: null, notes: null, bills: null, bills_included: [], furnished: null, lha_area: 'North West London', provider_id: 'a', accommodation_type: null,
  floor: null, lift: null, suitable_for: [], photo_urls: [], created_at: '', updated_at: '', ...p,
} as unknown as Property);
const doc = (ps: Property[], noDepositProviders: string[] = []) => mailDoc(sendables(ps, today).filter((s) => !s.blockers.length), { today, noDepositProviders });
const one = (p: Partial<Property>) => sendables([prop(p)], today)[0];
const words = (p: Partial<Property>) => { const s = one(p); return againstWords(mailRate(s.property, s.checks)!); };

// the LHA column
is('at the rate', words({ rent_pcm: nwl }), 'at LHA');
is('under £1 away is at the rate', words({ rent_pcm: nwl + 0.6 }), 'at LHA');
is('over, in whole pounds', words({ rent_pcm: nwl + 80.2 }), '£80 over');
is('under', words({ rent_pcm: nwl - 30 }), '£30 under');
is('a room in a shared house is on the shared rate', words({ property_type: 'Room', accommodation_type: 'hmo_room', rent_pcm: nwlRoom }), 'at LHA, shared rate');
is('5 bedrooms use the 4 bed rate, and say so', words({ property_type: '5-Bed House', bedrooms: 5, rent_pcm: nwl4 }), 'at LHA, 4-bed cap');

// types, bills, floors
is('an en-suite studio says its kitchen is shared', mailType(prop({}), { accommodation: null } as never), 'En-suite Studio (shared kitchen)');
is('a room in a shared house', mailType(prop({ property_type: 'Room', accommodation_type: 'hmo_room' }), { accommodation: 'hmo_room' } as never), 'Room in shared house');
is('a self-contained studio', mailType(prop({ property_type: 'Self-Contained Studio' }), { accommodation: null } as never), 'Self-Contained Studio');
is('floor in words', floorPhrase(2), '2nd floor');
is('no bills is a dash', mailBills({ bills_included: [], bills: null }), '-');
check('bills by name', /electricity & water/i.test(mailBills({ bills_included: ['electricity', 'water'], bills: null })), mailBills({ bills_included: ['electricity', 'water'], bills: null }));

// addresses with something still to come never print TBC
const tbc = mailAddress(prop({ address_line: 'Flat TBC, 12 High Road, London NW10 6AP', postcode: 'NW10 6AP' }));
is('a flat number to come says so, never TBC', tbc, '12 High Road, London NW10 6AP (flat number to follow)');
const noDoor = mailAddress(prop({ address_line: 'Rye Lane, Peckham SE15 (door no. TBC)', postcode: 'SE15', borough: 'Southwark' }));
is('a street with no door number says so', noDoor, 'Rye Lane, Peckham SE15 (door number to follow)');
is('only a postcode: the borough\'s name', mailAddress(prop({ address_line: 'TBC address, SE25 6XP', postcode: 'SE25 6XP', borough: 'Croydon' })), 'Croydon SE25 6XP (full address to follow)');

// one row for flats alike in one building
is('three flats', unitWords(['1', '3', '5']), '1, 3 and 5');
is('a run of flats', unitWords(['1', '2', '3', '4', '5', '6']), '1 to 6');
const block = doc(['1', '3', '5'].map((f) => prop({ address_line: `Flat ${f}, 27 Ferndown, Northwood HA6 1PH`, postcode: 'HA6 1PH', borough: 'Hillingdon', rent_pcm: 1070 })));
check('same building, type, rent and bills: one row', block.sections[0].rows.length === 1 && block.sections[0].rows[0].address === 'Flats 1, 3 and 5, 27 Ferndown, Northwood HA6 1PH' && block.homes.length === 3, block.sections[0].rows[0].address);
check('a different rent is its own row', doc([1070, 1090].map((rent_pcm, i) => prop({ address_line: `Flat ${i + 1}, 27 Ferndown, Northwood HA6 1PH`, postcode: 'HA6 1PH', borough: 'Hillingdon', rent_pcm }))).sections[0].rows.length === 2);

// areas: London A to Z, then by county; cheapest first inside each
const spread = doc([
  prop({ address_line: '3 Market Street, Watford WD17 1AA', postcode: 'WD17 1AA', borough: 'Watford', lha_area: 'South West Herts', rent_pcm: 900 }), prop({ rent_pcm: nwl }), prop({ rent_pcm: nwl - 40 }),
  prop({ address_line: '5 High Street, Wembley HA9 6AA', postcode: 'HA9 6AA', borough: 'Brent' }),
]);
is('London boroughs A to Z, then counties', spread.sections.map((s) => s.heading).join(), 'Brent,Harrow,Hertfordshire');
check('cheapest first in each area', spread.sections[1].rows[0].rent < spread.sections[1].rows[1].rent);
const figures = areaFigures(spread);
check('figures for the bars add up', figures.reduce((t, f) => t + f.homes, 0) === 4 && figures.every((f) => f.within + f.over === f.homes));

// the two versions, and what is only claimed when it is true
const council = doc([prop({ rent_pcm: nwl - 10 }), prop({ rent_pcm: nwl })]);
const mixed = doc([prop({ rent_pcm: nwl - 10 }), prop({ rent_pcm: nwl + 200 })]);
const columns = (d: ReturnType<typeof mailDoc>) => [...mailHtml(d).matchAll(/<th [^>]*><div [^>]*><b>([^<]+)<\/b>/g)].map((m) => m[1]).join();
is('within the LHA: a Benefits column', columns(council), 'Address,Type,Bills,Benefits,Monthly Rent');
is('any over: an LHA rate column instead', columns(mixed), 'Address,Type,Bills,LHA rate,Monthly Rent');
check('"at or below" only when it is true of every home', /at or below/.test(introText(council)) && !/at or below/.test(introText(mixed)));
check('"no deposit or RIA" only when said of every supplier', !/no deposit/i.test(introText(council)) && /no deposit or RIA/.test(introText(doc([prop({})], ['a']))) && !/no deposit/i.test(introText(doc([prop({}), prop({ provider_id: 'b' })], ['a'])))
  && !/no deposit/i.test(introText(doc([prop({}), prop({ provider_id: null })], ['a']))));
is('the subject', mailSubject(council), 'Keel Lettings - Available units');

// the email itself
const sign = signatureDetails('First Last', 'first@keel.example', { ...DEFAULT_SETTINGS, jobTitle: 'Director' });
const html = mailHtml(mixed, { greeting: 'Alex Example', note: 'Two <b>new</b> ones & more', signature: sign, logo: 'cid:keel-logo', stop: true });
check('greets by first name', html.includes('Hi Alex,') && mailHtml(mixed).includes('Hello,'));
check('money with two decimals', html.includes(`£${(nwl + 200).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`));
check('typed words are shown as typed, never as code', html.includes('Two &lt;b&gt;new&lt;/b&gt; ones &amp; more') && !html.includes('<b>new</b>'));
check('signature with the job title and the logo', html.includes('First Last') && html.includes('Director') && html.includes('src="cid:keel-logo"'));
check('a way to stop, only when asked', html.includes(STOP_LINE) && !mailHtml(mixed).includes('Reply STOP'));
check('only inline styles: no scripts, no style blocks, no classes', !/<script|<style|class=/i.test(html));
const text = mailText(mixed, { signature: sign, stop: true });
check('the plain words carry the same homes', mixed.homes.every((h) => text.includes(h.property.address_line)) && text.includes('£200 over') && text.includes(STOP_LINE), text.slice(0, 200));
check('never an incentive, never an em dash', ![html, text].some((t) => /incentive|\u2014/i.test(t)));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll mailer layout checks pass');
