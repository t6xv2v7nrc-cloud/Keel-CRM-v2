// Checks for the Pipeline's colours and shading (December 2026): colours each person gives clients, what they call
// them, the colours in use, and the mark each row carries. Run with: npx tsx scripts/test-colours.ts
import { CLIENT_COLOURS, colourHex, colourKey, colourName, coloursInUse, shadeColour, shadeFor, shadingOf } from '../src/lib/clientColours';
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
check('no shading draws nothing', shadeFor('off', { priority: 'hot', score: 90 }) === null && shadeColour(null) === undefined);
const hot = shadeFor('heat', { priority: 'hot', score: 80 })!;
const warm = shadeFor('heat', { priority: 'warm', score: 80 })!;
const cool = shadeFor('heat', { priority: 'cool', score: 20 })!;
check('hot is black ink, warm and cool paler', hot.token === 'hot' && warm.token === 'warm' && cool.token === 'warm');
check('the hotter, the stronger', hot.strength > warm.strength && warm.strength > cool.strength);
check('a late warm one is marked like a hot one', shadeFor('heat', { priority: 'warm', score: 40, late: true })!.token === 'hot');
check('housed, lost or on ice: no mark', shadeFor('heat', { priority: 'parked', score: 50 }) === null && shadeFor('heat', { priority: null }) === null);
const fresh = shadeFor('age', { ageDays: 1, staleDays: 60 })!;
const week = shadeFor('age', { ageDays: 9, staleDays: 60 })!;
check('a new referral is blue, paler over the month', fresh.token === 'new' && week.token === 'new' && fresh.strength > week.strength);
check('a month old: no mark', shadeFor('age', { ageDays: 40, staleDays: 60 }) === null);
check('older than the old-referral age: grey', shadeFor('age', { ageDays: 61, staleDays: 60 })!.token === 'old');
check('old-referral age off: never grey', shadeFor('age', { ageDays: 400, staleDays: 0 }) === null);
check('one solid colour from the tokens, never a gradient', shadeColour(hot) === 'var(--text)' && [hot, warm, cool, fresh, week].every((x) => !/gradient/.test(shadeColour(x) ?? '')));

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
