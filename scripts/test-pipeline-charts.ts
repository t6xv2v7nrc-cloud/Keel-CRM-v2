// The pictures on the Buckets Pipeline: the groups, where the dots go, and the charts under Numbers.
// Run: npx tsx scripts/test-pipeline-charts.ts
import { bulkOf, groupingOf, groupsOf, inAndOut, isPick, layBubbles, lhaAreaOf, LABEL_HEIGHT, MOST, missingBars, pack, pickOf, quietBars, tapOf, warmResults } from '../src/lib/pipelineCharts';
import type { PickFrom } from '../src/lib/pipelineCharts';
import { bucketsOf, BUCKETS } from '../src/lib/buckets';
import type { Placed } from '../src/lib/buckets';
import { gapsOf } from '../src/lib/prospects';
import { effectiveTier } from '../src/lib/search';
import { kpiPeriod } from '../src/lib/kpis';
import type { Applicant, Deal } from '../src/lib/types';
import type { LostWhy } from '../src/lib/stageRules';

let failed = 0;
const check = (name: string, ok: boolean, seen?: unknown) => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(seen)}`}`); };

const now = new Date(2026, 11, 31, 12); // a Thursday
const ago = (days: number, from = now) => new Date(from.getTime() - days * 86_400_000).toISOString();
let n = 0;
const client = (x: Partial<Applicant> = {}): Applicant => {
  const id = `c${String(n++).padStart(4, '0')}`;
  return { id, full_name: `Example Person ${n}`, stage: 'referred', tier: 1 + (n % 3), tier_locked: true, created_at: ago(5), updated_at: ago(5), nominated_at: null, stage_changed_at: null, council: 'Harrow', referring_borough: null,
    phone: '+447700900000', email: null, notes: '', requirements: '', postcode_area: null, on_uc: true, pip: false, lcwra: false, age_band: null, household_type: null, benefit_cap: null, last_contact_at: null, last_inbound_at: null, last_outreach_at: null,
    next_call_at: null, next_step: null, iced_at: null, iced_until: null, officer_name: null, officer_email: null, officer_phone: null, source: 'website', ...x } as unknown as Applicant;
};
const PLACES = ['Harrow', 'Hounslow', 'Hillingdon', 'Croydon', 'Haringey', 'Islington', 'Sutton', 'Brent', 'Ealing', 'Camden', 'Lambeth', 'Lewisham', 'Newham', 'Merton', 'Barnet', null];
const crowd = (m: number) => Array.from({ length: m }, (_, i) => client({ council: PLACES[(i % 97) % PLACES.length], officer_name: i % 3 ? null : 'Officer One', source: i % 3 ? 'website' : 'officer', last_contact_at: i % 4 ? null : ago(i % 80),
  created_at: ago(i % 90), next_call_at: i % 11 ? null : ago(3).slice(0, 10), next_step: i % 11 ? null : 'Call', iced_at: i % 41 ? null : ago(10), age_band: i % 2 ? '35_plus' : null, household_type: i % 5 ? 'single' : null } as Partial<Applicant>));
const everyone = crowd(600);
const placedOf = (l: Applicant[]) => { const b = bucketsOf(l, { deals: [], contactAt: (id) => l.find((a) => a.id === id)?.last_contact_at ?? null, now, quietDays: 30 }); return l.map((a) => b.of.get(a.id)).filter((p): p is Placed => !!p); };
const placed = placedOf(everyone);

// ── The groups ──
for (const by of ['bucket', 'tier', 'council', 'lha'] as const) {
  const g = groupsOf(placed, by), ids = g.flatMap((x) => x.people.map((p) => p.applicant.id));
  check(`by ${by}: everyone is in one group and nobody is in two`, ids.length === placed.length && new Set(ids).size === placed.length, [ids.length, placed.length]);
  check(`by ${by}: nobody is in an empty group, and late and officer counts are theirs`, g.every((x) => x.people.length > 0 && x.late === x.people.filter((p) => p.late).length && x.officer <= x.people.length));
}
check('buckets keep the order of the tiles', groupsOf(placed, 'bucket').map((g) => g.key).join() === BUCKETS.map((b) => b.key).filter((k) => placed.some((p) => p.bucket === k)).join());
const councils = groupsOf(placed, 'council');
check('the busiest councils have their own group, the rest share one, and not given comes last', councils.length === MOST + 2 && /^\d+ other councils$/.test(councils[MOST].label) && councils[MOST + 1].label === 'Council not given', councils.map((c) => c.label));
check('one council over is named, not called "1 other"', groupsOf(placedOf(PLACES.slice(0, MOST + 1).map((c) => client({ council: c }))), 'council').every((g) => !/other/.test(g.label)));
check('the LHA area comes from the first district they asked for', lhaAreaOf({ postcode_area: 'HA1, CR0', council: 'Croydon', referring_borough: null }) === 'North West London', lhaAreaOf({ postcode_area: 'HA1, CR0', council: 'Croydon', referring_borough: null }));
check('else from their council, else it is not known', lhaAreaOf({ postcode_area: 'London', council: 'Croydon', referring_borough: null }) === 'Outer South London' && lhaAreaOf({ postcode_area: null, council: null, referring_borough: null }) === null);

// ── Where the dots go ──
const reach = (d: { r: number; ring: number | null }, k = 1) => (d.ring === null ? d.r : d.ring + 0.875 * k);
const overlaps = (l: Array<{ x: number; y: number; r: number; ring: number | null }>, k = 1) => { let c = 0; for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(l[i].x - l[j].x, l[i].y - l[j].y) < reach(l[i], k) + reach(l[j], k) - 0.01) c += 1; return c; };
const big = pack(placed);
check('600 dots in one circle: every client has one and none overlap', big.dots.length === placed.length && overlaps(big.dots) === 0, overlaps(big.dots));
check('a housing officer\'s client is a bigger dot and something late has a ring', big.dots.every((d) => (d.r > 5) === !!d.p.applicant.officer_name && (d.ring !== null) === d.p.late));
check('the same people land in the same places, whatever order they come in', JSON.stringify(pack([...placed].reverse()).dots.map((d) => [d.p.applicant.id, d.x, d.y])) === JSON.stringify(big.dots.map((d) => [d.p.applicant.id, d.x, d.y])));
let maps = 0;
for (const width of [310, 720, 1190]) for (const by of ['bucket', 'tier', 'council', 'lha'] as const) for (const many of [30, 184, 600]) {
  const some = placed.slice(0, many), groups = groupsOf(some, by), map = layBubbles(groups, width);
  const dots = map.bubbles.flatMap((b) => b.dots);
  const inside = dots.every((d) => d.x - reach(d) >= -0.5 && d.x + reach(d) <= width + 0.5 && d.y - reach(d) >= -0.5 && d.y + reach(d) <= map.height + 0.5);
  const apart = map.bubbles.every((b) => b.dots.every((d) => d.x - reach(d) >= b.left - 0.5 && d.x + reach(d) <= b.left + b.width + 0.5 && d.y + reach(d) <= b.foot + 0.5));
  const labels = map.bubbles.every((b) => b.width >= 90 && b.foot + LABEL_HEIGHT <= map.height + 0.5);
  if (!(dots.length === some.length && inside && apart && labels && overlaps(dots, 0.5) === 0)) { maps += 1; check(`map ${width} wide by ${by}, ${many} clients`, false, { dots: dots.length, inside, apart, labels, over: overlaps(dots, 0.5) }); }
}
check('the map keeps to its width, its groups and their names at three widths, four groupings and three sizes', maps === 0);
const t0 = performance.now(); for (let i = 0; i < 5; i++) layBubbles(groupsOf(placed, 'council'), 310); const took = (performance.now() - t0) / 5;
check('and 600 clients are laid out quickly', took < 150, Math.round(took));

// ── Quiet and missing ──
const quiet = quietBars(placed);
check('quiet: every client is in one bar', quiet.reduce((c, b) => c + b.people.length, 0) === placed.length && new Set(quiet.flatMap((b) => b.people)).size === placed.length);
check('quiet: never contacted is those with nothing from Keel logged', quiet[5].people.every((p) => !p.quiet.heard) && quiet.slice(0, 5).every((b) => b.people.every((p) => p.quiet.heard)));
const band = (d: number) => quietBars(placedOf([client({ last_contact_at: ago(d), created_at: ago(100) })])).find((b) => b.people.length)?.key;
check('quiet: the edges fall where the words say', [0, 7, 8, 14, 15, 30, 31, 60, 61].map(band).join() === '7,7,14,14,30,30,60,60,over', [0, 7, 8, 14, 15, 30, 31, 60, 61].map(band));
const gaps = missingBars(placed);
check('missing: each bar is exactly those without that answer, most first', gaps.every((g) => g.people.length === placed.filter((p) => gapsOf(p.applicant).includes(g.key)).length) && gaps.every((g, i) => !i || gaps[i - 1].people.length >= g.people.length));

// ── In and out ──
const NOBODY = new Map<string, LostWhy>();
const deal = (id: string, x: Partial<Deal>) => ({ id: `d${id}`, applicant_id: id, status: 'moved_in', created_at: ago(20), updated_at: ago(1), move_in_on: null, ...x }) as unknown as Deal;
const thisWeek = client({ created_at: ago(1) }), lastWeek = client({ created_at: ago(8) }), long = client({ created_at: ago(200) });
const home = client({ stage: 'placed', created_at: ago(40) }), gone = client({ stage: 'lost', created_at: ago(40), updated_at: ago(0) }), old = client({ stage: 'lost', created_at: ago(300), updated_at: ago(1) });
const why = new Map<string, LostWhy>([[gone.id, { group: 'quiet', words: 'Stopped replying', at: ago(9), by: null }], [old.id, { group: 'none', words: null, at: old.updated_at, by: null }]]);
const few = [thisWeek, lastWeek, long, home, gone, old];
const weeks = inAndOut(few, few, [deal(home.id, { move_in_on: ago(8).slice(0, 10) })], why, now);
check('eight weeks, oldest first, ending with this one', weeks.length === 8 && weeks[7].current && weeks[7].from === kpiPeriod('week', 0, now).from && weeks[0].from < weeks[7].from, weeks.map((w) => w.from));
check('came in by the day they got in touch', weeks[7].who.came.join() === thisWeek.id && weeks[6].who.came.join() === lastWeek.id && !weeks.some((w) => w.who.came.includes(long.id)));
check('housed by the day they moved in, closed by the day they were closed', weeks[6].who.housed.join() === home.id && weeks[6].who.closed.join() === gone.id, weeks[6].who);
check('one with no closing day recorded is left out, not put in this week', !weeks.some((w) => w.who.closed.includes(old.id)));
check('nothing is marked when things happen one by one', weeks.every((w) => !w.bulk.came && !w.bulk.closed));
const at = (i: number) => new Date(now.getTime() - 8 * 86_400_000 + 2 * 3_600_000 + i * 5000).toISOString();
const pasted = Array.from({ length: 20 }, (_, i) => client({ created_at: at(i) }));
const withPaste = inAndOut([...few, ...pasted], [...few, ...pasted], [], why, now);
check('a list pasted in one go is marked, and only its own', withPaste[6].bulk.came === 20 && withPaste[6].who.came.length === 21, withPaste[6].bulk);
check('it is still marked when the filters leave two of them', inAndOut(pasted.slice(0, 2), [...few, ...pasted], [], NOBODY, now)[6].bulk.came === 2);
check('fourteen together are not', bulkOf(pasted.slice(0, 14).map((a) => ({ id: a.id, at: a.created_at }))).size === 0);
const cleared = Array.from({ length: 30 }, () => client({ stage: 'lost', created_at: ago(90) }));
const clearedWhy = new Map<string, LostWhy>(cleared.map((a, i) => [a.id, { group: 'quiet', words: 'Went quiet', at: at(i), by: null }]));
check('a tidy-up of the closed is marked too', inAndOut(cleared, cleared, [], clearedWhy, now)[6].bulk.closed === 30);

// ── Warm-ups ──
const tried = (d: number) => [{ at: ago(d) }];
const answered = client({ last_inbound_at: ago(2) }), silent = client({ last_inbound_at: ago(50) }), closed = client({ stage: 'lost' }), both = client({ stage: 'lost', last_inbound_at: ago(3) }), never = client();
const warm = warmResults([answered, silent, closed, both, never], new Map([[answered.id, tried(5)], [silent.id, tried(5)], [closed.id, tried(9)], [both.id, tried(9)]]),
  new Map([[closed.id, { group: 'quiet', words: 'Stopped replying', at: ago(1), by: null }], [both.id, { group: 'changed', words: 'Changed their mind', at: ago(1), by: null }]]));
check('warm-ups: tried, replied since, closed since, and still waiting', warm.tried.length === 4 && warm.replied.join() === [answered.id, both.id].join() && warm.closed.join() === [closed.id, both.id].join() && warm.waiting.join() === silent.id, warm);

// ── What a tap opens ──
const x: PickFrom = { placed, weeks: withPaste, warm };
let right = true;
for (const by of ['tier', 'council', 'lha'] as const) for (const g of groupsOf(placed, by)) { const t = tapOf(by, g.key); right &&= 'pick' in t && isPick(t.pick) && pickOf(t.pick, x)?.ids.length === g.people.length && groupingOf(t.pick) === by; }
for (const b of quiet) right &&= pickOf(`quiet:${b.key}`, x)?.ids.length === b.people.length;
for (const g of gaps) right &&= pickOf(`gap:${g.key}`, x)?.ids.length === g.people.length;
for (const w of withPaste) for (const f of ['came', 'housed', 'closed'] as const) right &&= pickOf(`${f}:${w.from}`, x)?.ids.length === w.who[f].length;
check('every part of every picture opens exactly the people it counted', right);
check('a bucket on the map opens the bucket itself', 'bucket' in tapOf('bucket', 'cooled'));
check('a link that means nothing opens nothing', !isPick('nonsense') && !isPick('council:') && !isPick(null) && pickOf('came:2020-01-06', x) === null && pickOf('quiet:9', x) === null);
check('a group the search has emptied is an empty list, not an error', pickOf('council:Croydon', { ...x, placed: [] })?.ids.length === 0);
check('the tiers in the map are the clients\' own', groupsOf(placed, 'tier').every((g) => g.people.every((p) => String(effectiveTier(p.applicant)) === g.key)));
const titles = ['tier:1', 'council:Harrow', 'quiet:never', 'quiet:over', 'gap:PIP or LCWRA', 'gap:Age band', `closed:${withPaste[6].from}`, 'warm:tried'].map((s) => pickOf(s, x)?.title);
check('titles say who they are', titles.slice(1, 6).join(' | ') === 'Harrow | Never contacted, as far as Keel knows | Quiet for over 60 days | Missing: PIP or LCWRA | Missing: age band' && /^Closed, week of 21 Dec$/.test(titles[6] ?? ''), titles);

console.log(failed ? `\n${failed} failed` : '\nAll good');
process.exit(failed ? 1 : 0);
