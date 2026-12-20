// Checks for the Pipeline's colours and shading (December 2026): colours each person gives clients, what they call
// them, the colours in use, and the soft wash behind each row. Run with: npx tsx scripts/test-colours.ts
import { CLIENT_COLOURS, colourHex, colourKey, colourName, coloursInUse, shadingOf, washCss, washOf } from '../src/lib/clientColours';
import { DEFAULT_SETTINGS, mergeSettings, myPart, teamPart } from '../src/lib/settings';
import { DEFAULT_FILTERS, filtersFromParams, filtersToParams } from '../src/lib/search';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed += 1;
};

// ── colours ───────────────────────────────────────────────────────
check('nine colours, red among them', CLIENT_COLOURS.length === 9 && CLIENT_COLOURS.some((c) => c.key === 'red'));
check('their red is not the delete red', colourHex('red') === '#e03b3b' && colourHex('red') !== '#a3352a');
check('every palette colour is its own', new Set(CLIENT_COLOURS.map((c) => c.hex)).size === CLIENT_COLOURS.length && new Set(CLIENT_COLOURS.map((c) => c.key)).size === CLIENT_COLOURS.length);
check('a palette key is its hex', colourHex('gold') === CLIENT_COLOURS.find((c) => c.key === 'gold')!.hex);
check('a colour of their own is kept, in lower case', colourHex('#AB12CD') === '#ab12cd' && colourKey('#AB12CD') === '#ab12cd');
check('anything else is no colour', colourHex('red; background:url(x)') === null && colourKey('#12345') === null && colourHex(null) === null);
check('their own name wins', colourName('gold', { gold: 'Ready to sign' }) === 'Ready to sign');
check('a blank name falls back to the palette', colourName('gold', { gold: '  ' }) === 'Gold');
check('an own colour with no name', colourName('#ab12cd') === 'Your colour');

const given = { a: 'gold', b: 'blue', c: 'gold', d: '#ab12cd', e: 'nonsense' };
const used = coloursInUse(given, ['a', 'b', 'c', 'd', 'e', 'f'], { gold: 'Ready to sign' });
check('colours in use, palette order first', used.map((u) => u.key).join(',') === 'blue,gold,#ab12cd', used.map((u) => u.key).join(','));
check('with how many have each', used.find((u) => u.key === 'gold')?.count === 2 && used.find((u) => u.key === 'gold')?.name === 'Ready to sign');
check('only the clients shown count', coloursInUse(given, ['b']).length === 1);

// ── shading ───────────────────────────────────────────────────────
check('shading is How hot unless set otherwise', shadingOf(undefined) === 'heat' && shadingOf('age') === 'age' && shadingOf('off') === 'off' && shadingOf('x') === 'heat');
check('no shading draws nothing', washOf('off', { priority: 'hot', score: 90 }) === null && washCss(null) === undefined);
const hot = washOf('heat', { priority: 'hot', score: 80 })!;
const warm = washOf('heat', { priority: 'warm', score: 80 })!;
const cool = washOf('heat', { priority: 'cool', score: 20 })!;
check('hot glows gold, warm and cool blue', hot.token === 'hot' && warm.token === 'warm' && cool.token === 'warm');
check('the hotter, the further the glow reaches', hot.reach > warm.reach && warm.reach > cool.reach && hot.strength > cool.strength);
check('a late warm one glows like a hot one', washOf('heat', { priority: 'warm', score: 40, late: true })!.token === 'hot');
check('housed, lost or on ice: no glow', washOf('heat', { priority: 'parked', score: 50 }) === null && washOf('heat', { priority: null }) === null);
const fresh = washOf('age', { ageDays: 1, staleDays: 60 })!;
const week = washOf('age', { ageDays: 9, staleDays: 60 })!;
check('a new referral glows blue, fading over the month', fresh.token === 'new' && week.token === 'new' && fresh.strength > week.strength && fresh.reach > week.reach);
check('a month old: no glow', washOf('age', { ageDays: 40, staleDays: 60 }) === null);
check('older than the old-referral age: grey', washOf('age', { ageDays: 61, staleDays: 60 })!.token === 'old');
check('old-referral age off: never grey', washOf('age', { ageDays: 400, staleDays: 0 }) === null);
check('the wash is a gradient on the tokens', (washCss(hot) ?? '').startsWith('linear-gradient(90deg, color-mix(in srgb, var(--wash-hot)'));

// ── personal settings ─────────────────────────────────────────────
const s = mergeSettings({}, { clientColours: { a: 'gold' }, colourNames: { gold: 'Ready' }, pipelineShading: 'age' });
check('colours, names and shading are each person\'s own', s.clientColours.a === 'gold' && s.colourNames.gold === 'Ready' && s.pipelineShading === 'age');
check('saved in their own row, not the team\'s', 'clientColours' in myPart(s) && 'pipelineShading' in myPart(s) && !('clientColours' in teamPart(s)));
check('nothing saved: no colours, How hot', Object.keys(DEFAULT_SETTINGS.clientColours).length === 0 && DEFAULT_SETTINGS.pipelineShading === 'heat');

// ── the colour filter in the address ──────────────────────────────
check('a colour filter survives the address', filtersFromParams(filtersToParams({ ...DEFAULT_FILTERS, colour: 'gold' })).colour === 'gold');
check('no colour filter, nothing in the address', !filtersToParams(DEFAULT_FILTERS).has('colour'));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll colour checks pass');
