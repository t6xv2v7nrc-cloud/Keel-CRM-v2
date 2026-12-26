// Checks for the pins on the Properties map: two pins never overlap at any zoom, every home is counted, rents show only
// from about a borough in, a tap always gets somewhere, and the map opens on London. Made-up homes.
// Run with: npx tsx scripts/test-map-pins.ts
import { boroughShapes } from '../src/lib/boroughShapes';
import { clearOf, comesApart, DEEPEST, frameOf, GAP, gather, LONDON, outsideLondon, pillWidth, project, RENTS_FROM, touches, unproject, zoomFor } from '../src/lib/mapPins';
import type { Box, Spot } from '../src/lib/mapPins';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};
type Home = { id: number; rent: number };
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
let id = 0;
const homes = (n: number): Home[] => Array.from({ length: n }, () => ({ id: id++, rent: 650 + Math.round(rnd() * 1400) }));
// 68 homes over London, some a street apart; 41 in towns around it, several at one postcode
const spots: Spot<Home>[] = [
  ...Array.from({ length: 44 }, (_, i) => ({ key: `L${i}`, pt: [51.36 + rnd() * 0.28, -0.42 + rnd() * 0.58] as [number, number], homes: homes(1) })),
  ...Array.from({ length: 8 }, (_, i) => ({ key: `S${i}`, pt: [51.43 + rnd() * 0.002, -0.05 + rnd() * 0.002] as [number, number], homes: homes(1) })),
  { key: 'B1', pt: [51.611, -0.423], homes: homes(6) }, { key: 'B2', pt: [51.489, 0.069], homes: homes(10) },
  ...([[51.668, -0.39, 6], [51.475, 0.325, 14], [51.75, -0.47, 5], [51.51, -0.59, 3], [51.32, -0.56, 2], [51.88, -0.42, 1], [51.27, 0.52, 2], [50.95, -0.13, 2], [50.77, 0.28, 1], [51.88, 0.55, 2], [50.72, -1.88, 1], [51.38, 0.53, 2]] as const)
    .map(([lat, lng, n], i) => ({ key: `T${i}`, pt: [lat, lng] as [number, number], homes: homes(n) })),
];
const total = spots.reduce((n, s) => n + s.homes.length, 0);
const rent = (h: Home) => `£${h.rent >= 1000 ? `${Math.floor(h.rent / 1000)},${String(h.rent % 1000).padStart(3, '0')}` : h.rent}`;

const problems = { overlap: [] as string[], close: [] as string[], lost: [] as string[], early: [] as string[], many: [] as string[] };
for (let z = 6; z <= 19; z += 0.25) {
  const pins = gather(spots, z, rent);
  for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++) {
    if (touches(pins[i], pins[j])) problems.overlap.push(`zoom ${z}`);
    if (Math.hypot(pins[i].x - pins[j].x, pins[i].y - pins[j].y) < GAP) problems.close.push(`zoom ${z}`);
  }
  if (new Set(pins.flatMap((p) => p.homes.map((h) => h.id))).size !== total || pins.reduce((n, p) => n + p.homes.length, 0) !== total) problems.lost.push(`zoom ${z}`);
  if (pins.some((p) => p.kind === 'rent' && (z < RENTS_FROM || p.homes.length !== 1))) problems.early.push(`zoom ${z}`);
  if (pins.some((p) => p.kind === 'count' && p.label !== String(p.homes.length))) problems.many.push(`zoom ${z}`);
}
const none = (xs: string[]) => [xs.length === 0, xs.slice(0, 3).join()] as const;
check('no two pins touch at any zoom', ...none(problems.overlap));
check(`nor sit closer than ${GAP} pixels`, ...none(problems.close));
check(`all ${total} homes are on the map once, at every zoom`, ...none(problems.lost));
check('a rent shows only from about a borough in, and only for one home', ...none(problems.early));
check('a circle says how many homes are in it', ...none(problems.many));
const phone = gather(spots, 9.25, rent);
check('London on a phone is a couple of dozen circles, not a hundred pins', phone.length >= 10 && phone.length <= 45 && phone.every((p) => p.kind === 'count'), `${phone.length}`);
check('the same homes make the same pins, in any order', JSON.stringify(gather([...spots].reverse(), 10, rent).map((p) => [p.label, Math.round(p.x)]).sort()) === JSON.stringify(gather(spots, 10, rent).map((p) => [p.label, Math.round(p.x)]).sort()));
check('zoomed right in, homes a street apart show their own rents', gather(spots, DEEPEST, rent).filter((p) => p.kind === 'rent').length >= 48, String(gather(spots, DEEPEST, rent).filter((p) => p.kind === 'rent').length));

// ── a tap on a circle ──
const building = gather([{ key: 'B1', pt: [51.611, -0.423], homes: homes(6) }], 14, rent)[0];
check('homes at one address never come apart: a tap lists them', !comesApart(building) && building.kind === 'count' && building.label === '6');
check('nor do two postcodes a few steps apart', !comesApart({ spots: [{ key: 'a', pt: [51.5, -0.1], homes: homes(1) }, { key: 'b', pt: [51.50001, -0.10001], homes: homes(1) }] }));
let stuck = 0, taps = 0;
for (const z of [7.5, 9.25, 10, 11.5, 13]) for (const pin of gather(spots, z, rent)) {
  if (!comesApart(pin)) continue;
  taps += 1;
  const to = zoomFor(pin, z, z); // even when filling the map would not move it
  if (to <= z || gather(pin.spots, to, rent).length < 2) stuck += 1;
}
check('a tap on any other circle zooms in and pulls it apart', taps > 20 && stuck === 0, `${taps} taps, ${stuck} stuck`);
check('never further in than the deepest zoom', zoomFor({ spots: [{ key: 'a', pt: [51.5, -0.1], homes: homes(1) }, { key: 'b', pt: [51.5003, -0.1], homes: homes(1) }] }, 16.75, 19) === DEEPEST);

// ── what it opens on ──
const at = (lat: number, lng: number, outside: boolean) => ({ pt: [lat, lng] as [number, number], outside });
const everywhere = spots.map((s) => at(s.pt[0], s.pt[1], s.key.startsWith('T')));
check('every home: it opens on Greater London, whatever is in Bournemouth', frameOf(everywhere)?.london === true && frameOf(everywhere)?.box === LONDON);
const lewisham = frameOf([at(51.43, -0.05, false), at(51.45, -0.02, false), at(50.72, -1.88, true)]);
check('homes in one part of London: closer in, still without Bournemouth', lewisham?.london === false && lewisham.box[0][0] === 51.43 && lewisham.box[1][0] === 51.45);
const outside = frameOf([at(51.88, -0.42, true), at(51.75, -0.47, true)]);
check('nothing in London: the homes themselves', outside?.london === false && outside.box[0][0] === 51.75);
check('nothing at all: nothing to frame', frameOf([]) === null);
const outline = boroughShapes().flatMap((s) => s.polygons.flatMap((p) => p[0]));
const covered = outline.filter(([lat, lng]) => lat >= LONDON[0][0] && lat <= LONDON[1][0] && lng >= LONDON[0][1] && lng <= LONDON[1][1]).length / outline.length;
check('the frame holds nearly all of the boroughs', covered > 0.97, covered.toFixed(3));

// ── outside London ──
const home = (borough: string | null, postcode: string | null) => ({ borough, postcode, address_line: 'Flat 1, 1 Sample Road' });
check('Lewisham is in London, Thurrock and Watford are not', !outsideLondon(home('Lewisham', 'SE26 5AA')) && outsideLondon(home('Thurrock (Essex)', 'RM17 5AA')) && outsideLondon(home('Watford (Herts)', 'WD24 5AA')));
check('no borough: the postcode says', !outsideLondon(home(null, 'NW6')) && outsideLondon(home(null, 'EN6 5AA')));
check('neither: where it is on the map says', outsideLondon({ borough: null, postcode: null, address_line: 'Somewhere' }, [51.88, -0.42]) && outsideLondon(home(null, 'BH1'), [50.72, -1.88]) && !outsideLondon({ borough: null, postcode: null, address_line: 'Somewhere' }, [51.5, -0.1]));

// ── the sums ──
const back = unproject(...project([51.5, -0.12], 12.25), 12.25);
check('a point goes to pixels and back', Math.abs(back[0] - 51.5) < 1e-9 && Math.abs(back[1] + 0.12) < 1e-9 && project([0, 0], 0).every((v) => Math.abs(v - 128) < 1e-9));
check('a longer rent has a wider pill', pillWidth('£1,250') > pillWidth('£950'));
const sq: Box = { x: 100, y: 100, w: 34, h: 34 };
check('a council square with room stays where it is', clearOf(sq, [{ x: 200, y: 100, w: 44, h: 44 }])?.x === 100);
const moved = clearOf(sq, [{ x: 100, y: 100, w: 44, h: 44 }]);
check('one under a pin moves clear of it', !!moved && !touches({ ...sq, ...moved }, { x: 100, y: 100, w: 44, h: 44 }) && Math.hypot(moved.x - 100, moved.y - 100) <= 48);
const wall: Box[] = [];
for (let x = -60; x <= 260; x += 60) for (let y = -60; y <= 260; y += 60) wall.push({ x, y, w: 44, h: 44 });
check('and waits for you to zoom in when there is no room', clearOf(sq, wall) === null);

const t0 = performance.now();
const crowd: Spot<Home>[] = Array.from({ length: 600 }, (_, i) => ({ key: `C${i}`, pt: [51.3 + rnd() * 0.4, -0.5 + rnd() * 0.8], homes: homes(1) }));
for (let z = 9; z <= 14; z += 0.5) gather(crowd, z, rent);
const each = (performance.now() - t0) / 11;
check('600 homes gather in a blink', each < 40, `${each.toFixed(1)} ms`);

console.log(failed ? `\n${failed} failed` : '\nAll map pin checks pass');
process.exit(failed ? 1 : 0);
