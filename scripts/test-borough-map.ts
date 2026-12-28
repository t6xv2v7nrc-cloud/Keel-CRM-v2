// Checks for the boroughs on the Properties map: every borough with homes shows its number, inside it, never touching
// another or a pin; a tap opens the borough that was meant; one borough has one name however it was typed. Made-up homes.
// Run with: npx tsx scripts/test-borough-map.ts
import { boroughAt, boroughNumbers, BOROUGHS_FROM, BOROUGHS_TO, boxOf, hasOutline, nearestWithHomes, shadeOf } from '../src/lib/boroughMap';
import type { BoroughNumber } from '../src/lib/boroughMap';
import { boroughShapes, insideBorough } from '../src/lib/boroughShapes';
import { boroughOf } from '../src/lib/councilPlaces';
import { LONDON_BOROUGHS } from '../src/lib/london';
import { gather, LONDON, unproject } from '../src/lib/mapPins';
import type { Box } from '../src/lib/mapPins';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
const all = [...LONDON_BOROUGHS];
const full = (n: (i: number) => number) => new Map(all.map((b, i) => [b, n(i)]));
const overlap = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const clashes = (list: BoroughNumber[]) => list.flatMap((a, i) => list.slice(i + 1).filter((b) => overlap(a, b)).map((b) => `${a.name}/${b.name}`));

check('every London borough has an outline, by the same name', all.length === 33 && all.every((b) => hasOutline(b)) && boroughShapes().every((s) => LONDON_BOROUGHS.has(s.name)));

// ── the numbers, with homes in every borough at once (busier than Keel will ever be) ──
const bad = { gone: [] as string[], touch: [] as string[], out: [] as string[], names: [] as string[] };
for (let z = BOROUGHS_FROM; z <= BOROUGHS_TO; z += 0.125) for (const [what, counts] of [['1 each', full(() => 1)], ['12 each', full(() => 12)], ['mixed', full((i) => 1 + (i * 7) % 23)]] as const) for (const bar of [false, true]) {
  const list = boroughNumbers(counts, z, [], bar);
  const at = `zoom ${z}, ${what}${bar ? ', with whose they are under each' : ''}`;
  if (list.length !== 33) bad.gone.push(`${at}: ${all.filter((b) => !list.some((l) => l.name === b)).join(', ')}`);
  if (clashes(list).length) bad.touch.push(`${at}: ${clashes(list)[0]}`);
  for (const l of list) if (!insideBorough(l.name, l.pt)) bad.out.push(`${at}: ${l.name}`);
  for (const l of list) if (l.named && ![-1, 1].every((s) => insideBorough(l.name, unproject(l.x + (s * l.w) / 2, l.y, z)))) bad.names.push(`${at}: ${l.name}`);
}
const none = (xs: string[]) => [xs.length === 0, xs.slice(0, 3).join(' | ')] as const;
check('all 33 numbers show at every zoom they are used', ...none(bad.gone));
check('no two touch', ...none(bad.touch));
check('each is inside its own borough', ...none(bad.out));
check('a name shows only where it fits in its borough', ...none(bad.names));
const wide = boroughNumbers(full(() => 5), 10.5).filter((l) => l.named).length;
check('on a computer most of the big boroughs carry their name', wide >= 12, String(wide));
check('a borough with nothing shows no number', boroughNumbers(new Map([['Barnet', 0], ['Croydon', 3]]), 9.25).map((l) => l.name).join() === 'Croydon');

// homes just outside London are pins of their own: the numbers keep clear of them
const outside = [[51.668, -0.39], [51.475, 0.325], [51.51, -0.59], [51.7, -0.2], [51.39, 0.2]].map(([lat, lng], i) => ({ key: `T${i}`, pt: [lat, lng] as [number, number], homes: [1, 2, 3] }));
let near = '';
for (let z = BOROUGHS_FROM; z <= BOROUGHS_TO; z += 0.25) for (const bar of [false, true]) {
  const pins = gather(outside, z, () => '');
  const list = boroughNumbers(full(() => 12), z, pins, bar);
  if (list.length !== 33 || list.some((l) => pins.some((p) => overlap(l, p)))) near ||= `zoom ${z}, ${list.length}`;
}
check('and they keep clear of the pins outside London', !near, near);

// ── taps ──
const some = new Map([['Islington', 3], ['Lewisham', 9], ['Barnet', 5]]);
const z = 9.25;
const shown = boroughNumbers(some, z);
const num = (n: string) => shown.find((l) => l.name === n)!;
const beside = (n: string, dx: number, dy: number) => unproject(num(n).x + dx, num(n).y + dy, z);
check('a tap on a number opens its borough', shown.length === 3 && shown.every((l) => boroughAt(l.pt, z, shown, some) === l.name));
check('a tap in the borough, away from the number, does too', boroughAt([51.448, -0.02], z, shown, some) === 'Lewisham');
check('a thumb just off a small borough still means it', [[14, 0], [-14, 0], [0, 14], [0, -14]].every(([dx, dy]) => boroughAt(beside('Islington', dx, dy), z, shown, some) === 'Islington'));
check('an empty borough well away from any number opens as itself', boroughAt([51.36, -0.19], z, shown, some) === 'Sutton');
check('a borough with homes is never taken for its neighbour', (() => {
  const counts = full(() => 2), list = boroughNumbers(counts, z);
  return boroughShapes().every((s) => { const l = list.find((x) => x.name === s.name)!; return boroughAt(l.pt, z, list, counts) === s.name; });
})());
check('a tap far outside London opens nothing', boroughAt([51.9, 0.6], z, shown, some) === null && boroughAt([50.8, -0.1], z, shown, some) === null);

// ── what the map goes to ──
const box = boxOf('Lewisham')!;
check('a borough picked fills the map', box[0][0] > 51.40 && box[1][0] < 51.50 && box[0][1] > -0.08 && box[1][1] < 0.05, JSON.stringify(box));
check('with a home just over the line in view', boxOf('Lewisham', [[box[1][0] + 0.005, -0.03]])![1][0] === box[1][0] + 0.005);
check('but not one whose postcode is miles off', JSON.stringify(boxOf('Lewisham', [[51.9, 0.5]])) === JSON.stringify(box));
check('somewhere with no outline has no box', boxOf('Thurrock') === null && !hasOutline('Thurrock') && !hasOutline(null));
check('every borough sits inside the map as it opens', boroughShapes().every((s) => { const b = boxOf(s.name)!; return b[0][0] >= LONDON[0][0] && b[1][0] <= LONDON[1][0] && b[0][1] >= LONDON[0][1] && b[1][1] <= LONDON[1][1]; }));

// ── none there: where next ──
check('with none there, the nearest that have some', nearestWithHomes('Hackney', some).map((b) => b.name).join() === 'Islington,Lewisham,Barnet', nearestWithHomes('Hackney', some).map((b) => b.name).join());
check('never itself, and never more than asked', nearestWithHomes('Barnet', some, 1).map((b) => b.name).join() !== 'Barnet' && nearestWithHomes('Barnet', full(() => 1), 4).length === 4);

// ── shades ──
check('no homes, no shade; the most, the darkest', shadeOf(0, 9) === 0 && shadeOf(9, 9) === 4 && shadeOf(1, 9) === 1 && shadeOf(5, 9) === 3 && shadeOf(0, 0) === 0);

// ── one name for one borough ──
const home = (borough: string | null, postcode: string | null = null, address_line = '1 Sample Road') => boroughOf({ borough, postcode, address_line, area: null });
check('a borough typed two ways is one borough', home('Kingston') === 'Kingston upon Thames' && home('Kingston upon Thames') === home('Kingston') && home('Hammersmith and Fulham') === 'Hammersmith & Fulham');
check('and so is a council with its county', home('Thurrock (Essex)') === 'Thurrock' && home('Thurrock') === 'Thurrock');
check('one not recorded goes by its postcode', hasOutline(home(null, 'SE26 5AA')) && home(null, 'SE26 5AA') === 'Lewisham');
check('somewhere Keel does not know keeps its own words', home('Somewhere Else') === 'Somewhere Else' && home(null) === null);

const t = performance.now();
for (let i = 0; i < 20; i++) boroughNumbers(full(() => 12), 9.25 + (i % 5) * 0.25);
const each = (performance.now() - t) / 20;
check('quick enough to do at every zoom', each < 60, `${each.toFixed(1)}ms`);
console.log(failed ? `\n${failed} failed` : '\nAll borough map checks pass');
process.exit(failed ? 1 : 0);
