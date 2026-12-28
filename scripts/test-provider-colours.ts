// Each provider's own colour (lib/providerColours.ts): white words read on every one, none is near the gold of the home
// picked, the first eight are told apart by colour-blind people too, a provider keeps its colour whatever is shown, and the
// database fills in the same ones (0055). Offices go on the map only with a full postcode. Made-up providers and homes.
// Run with: npx tsx scripts/test-provider-colours.ts
import { readFileSync } from 'node:fs';
import { asColour, barOf, colourOf, lookOf, nextColour, NO_PROVIDER, officesOf, officeWords, PROVIDER_COLOURS, ringOf, sharesOf, slices, whoHas } from '../src/lib/providerColours';
import type { Property, Provider } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `  (${detail})` : ''}`); if (!ok) failed++; };

// ── the colours ──
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const light = (h: string) => { const [r, g, b] = rgb(h).map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const SEEN: Record<string, number[][]> = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'red-blind': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  'green-blind': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const oklab = ([r, g, b]: number[]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (a: string, b: string, eyes: string) => {
  const see = (h: string) => { const v = rgb(h).map(linear); return oklab(SEEN[eyes].map((row) => Math.max(0, Math.min(1, row[0] * v[0] + row[1] * v[1] + row[2] * v[2])))); };
  const x = see(a), y = see(b);
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const all = PROVIDER_COLOURS.map((c) => c.hex);
check('white words read on every colour, and on the grey for nobody', [...all, NO_PROVIDER].every((h) => contrast(h, '#FFFFFF') >= 4.5), all.filter((h) => contrast(h, '#FFFFFF') < 4.5).join());
check('none is near the gold of the home picked', all.every((h) => apart(h, '#E3B23C', 'usual') >= 25));
const close: string[] = [];
for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) {
  if (apart(all[i], all[j], 'usual') < 14.9) close.push(`${all[j]} ${all[i]}`);
  for (const eyes of ['red-blind', 'green-blind']) if (apart(all[i], all[j], eyes) < 7.9) close.push(`${eyes} ${all[j]} ${all[i]}`);
}
check('the first eight are all told apart, by colour-blind people too', close.length === 0, close.join(', '));
check('twelve colours, none twice', new Set(all).size === 12);
const sql = readFileSync(new URL('../supabase/migrations/0055_provider_colours_offices.sql', import.meta.url), 'utf8');
check('the database fills in the same ones in the same order', [...sql.matchAll(/\(\d+, '(#[0-9A-F]{6})'\)/g)].map((m) => m[1]).join() === all.join());

// ── who has which ──
const pr = (tag: string, x: Partial<Provider> = {}): Provider => ({ id: `id-${tag}`, tag, name: `${tag} Homes`, contact_first_name: null, company: null, whatsapp: null, email: null, rules: {}, fee_terms: null, notes: null, active: true, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...x });
const three = [pr('A', { colour: '#1D8350' }), pr('B'), pr('C', { created_at: '2025-01-01T00:00:00Z' })];
check('a saved colour is theirs; the others get the next nobody has, the oldest first', colourOf(three[0], three) === '#1D8350' && colourOf(three[2], three) === all[0] && colourOf(three[1], three) === all[1]);
const none = three.map((p) => ({ ...p, colour: undefined }));
check('before 0055 every provider still has its own', new Set(none.map((p) => colourOf(p, none))).size === 3);
check('it does not change when a new one joins', (() => { const more = [...none, pr('D', { created_at: '2026-06-01T00:00:00Z' })]; return none.every((p) => colourOf(p, more) === colourOf(p, none)); })());
const many = Array.from({ length: 14 }, (_, i) => pr(`P${i}`, { created_at: `2026-01-${10 + i}T00:00:00Z` }));
check('past the last colour they are grey, never a repeat', colourOf(many[12], many) === NO_PROVIDER && new Set(many.slice(0, 12).map((p) => colourOf(p, many))).size === 12 && nextColour(many) === null);
check('a new one is offered the first nobody has', nextColour(three) === all[3], String(nextColour(three)));
check('and Keel says whose a colour is', whoHas('#1D8350', three)?.tag === 'A' && whoHas('#1D8350', three, 'id-A') === null);
check('only a real colour is saved', asColour('#1d8350') === '#1D8350' && asColour('blue') === null && asColour('') === null);

// ── homes ──
const home = (x: Partial<Property>) => ({ provider_id: null, source_tag: null, ...x }) as Property;
check('a home is its provider\'s colour, by link or by list tag; grey with nobody set', lookOf(home({ provider_id: 'id-A' }), three).hex === '#1D8350' && lookOf(home({ source_tag: 'b' }), three).tag === 'B' && lookOf(home({}), three).hex === NO_PROVIDER);
const looks = [...Array(9).fill(lookOf(home({ provider_id: 'id-A' }), three)), lookOf(home({ source_tag: 'B' }), three), lookOf(home({}), three), lookOf(home({}), three)];
const shares = sharesOf(looks);
check('the key: most homes first, nobody set last', shares.map((s) => `${s.tag} ${s.n}`).join() === 'A 9,B 1,No provider 2');
const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 1000) / 1000;
const splits = [[41, 1], [9, 1, 2], [1, 1, 1, 1, 1], [50, 1, 1, 1, 1, 1, 1], [3, 2]].map((ns) => ns.map((n) => ({ n })));
check('a ring adds up to a full circle, and one home in fifty still shows', splits.every((s) => sum(slices(s, 360, 26)) === 360 && Math.min(...slices(s, 360, 26)) >= 25.999));
check('so does a bar 18 pixels wide', splits.every((s) => sum(slices(s, 18, 3)) === 18 && Math.min(...slices(s, 18, 3)) >= Math.min(3, 18 / s.length) - 0.001));
check('bigger shares are drawn bigger', slices([{ n: 3 }, { n: 2 }], 360, 26)[0] > slices([{ n: 3 }, { n: 2 }], 360, 26)[1]);
check('a ring is a ring of their colours, each the same way round whatever the numbers', ringOf(shares).startsWith('conic-gradient(') && all.slice(0, 3).filter((h) => ringOf([...shares].reverse()).includes(h)).length >= 1 && ringOf(shares) === ringOf([...shares].reverse()) && barOf(shares, 18) === barOf([...shares].reverse(), 18));
check('one provider alone is a plain colour', ringOf(shares.slice(0, 1)) === '#1D8350' && barOf(shares.slice(0, 1), 18) === '#1D8350');

// ── offices ──
const withOffice = [
  pr('X', { office_address: '1 Sample Road, London', office_postcode: 'n1 1aa' }), pr('Y', { office_address: 'Unit 2, 5 Sample Street, London E8 1AA' }),
  pr('Z', { office_address: '9 Sample Lane', office_postcode: 'N15' }), pr('W', { office_postcode: 'N1 1AA', active: false }), pr('V'),
];
const offices = officesOf(withOffice);
check('an office with a full postcode goes on the map; a district alone, one switched off or none does not', offices.map((o) => `${o.provider.tag} ${o.place}`).join() === 'X N1 1AA,Y E8 1AA');
check('its address reads in one line, the postcode once', offices[0].address === '1 Sample Road, London, N1 1AA' && offices[1].address === 'Unit 2, 5 Sample Street, London E8 1AA' && officeWords({ office_address: '1 Sample Road\nLondon E8 1AA', office_postcode: 'E81AA' }) === '1 Sample Road, London E8 1AA');

console.log(failed ? `\n${failed} failed` : '\nAll provider colour checks pass');
process.exit(failed ? 1 : 0);
