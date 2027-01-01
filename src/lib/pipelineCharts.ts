// The pictures on the Buckets Pipeline (31 December 2026, his brief): where everyone is, the bubble map, and the four
// charts under Numbers. Every number is a list of clients, so tapping one shows exactly the people it counted.
//
// What a tap opens is written as "kind:value" (`?pick=council:Islington`), read back by `pickOf`, so a picture and its list
// can never disagree. Only a first name or name, tier, council and days: never notes, health or why someone is exempt.
//
// A week is marked when many came in or were closed within minutes of each other (`BULK`): that is a list being pasted or
// a tidy-up, not a busy week. Pure: scripts/test-pipeline-charts.ts.

import type { Applicant, Deal } from './types';
import { BUCKETS, isBucket } from './buckets';
import type { BucketKey, Placed } from './buckets';
import { gapsOf } from './prospects';
import { canonicalBorough } from './london';
import { brmaOfBorough, brmaOfDistrict, parseDistrict } from './lha';
import { councilOf, effectiveTier, receivedAt } from './search';
import { tierLabel, tierNumbers } from './tiering';
import { fromHousingOfficer } from './money';
import { recentWeeks } from './kpis';
import { gapWords } from './clientProfile';
import { grouped, shortDate } from './format';
import type { LostWhy } from './stageRules';

const plural = (n: number, one: string, many: string) => `${grouped(n)} ${n === 1 ? one : many}`;
export const clients = (n: number) => plural(n, 'client', 'clients');

// ── The bubble map: who is in which group ───────────────────────────

export type GroupBy = 'bucket' | 'tier' | 'council' | 'lha';
export const GROUPINGS: ReadonlyArray<{ key: GroupBy; label: string }> = [
  { key: 'bucket', label: 'Bucket' }, { key: 'tier', label: 'Tier' }, { key: 'council', label: 'Council' }, { key: 'lha', label: 'LHA area' },
];
export interface Group { key: string; label: string; people: Placed[]; late: number; officer: number }

/** Councils or areas with a group of their own; the rest share one, so the map stays readable. */
export const MOST = 11;
const OTHER = 'other', NONE = 'none';

/** The LHA area a client belongs to: the first district they asked for, else their council's. Null when neither is known. */
export function lhaAreaOf(a: Pick<Applicant, 'postcode_area' | 'council' | 'referring_borough'>): string | null {
  for (const word of (a.postcode_area ?? '').split(/[\s,;/]+/)) {
    const d = word ? parseDistrict(word) : null;
    const area = d ? brmaOfDistrict(d) : null;
    if (area) return area;
  }
  const borough = canonicalBorough(a.council || a.referring_borough);
  return borough ? brmaOfBorough(borough) : null;
}

export function groupsOf(placed: Placed[], by: GroupBy): Group[] {
  const m = new Map<string, Placed[]>();
  const keyOf = (p: Placed) => (by === 'bucket' ? p.bucket : by === 'tier' ? String(effectiveTier(p.applicant)) : (by === 'council' ? councilOf(p.applicant) : lhaAreaOf(p.applicant)) ?? NONE);
  for (const p of placed) { const k = keyOf(p); const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); }
  const group = (key: string, label: string, people: Placed[]): Group => ({ key, label, people, late: people.filter((p) => p.late).length, officer: people.filter((p) => fromHousingOfficer(p.applicant)).length });
  if (by === 'bucket') return BUCKETS.filter((b) => m.has(b.key)).map((b) => group(b.key, b.label, m.get(b.key)!));
  if (by === 'tier') return tierNumbers().filter((t) => m.has(String(t))).map((t) => group(String(t), tierLabel(t), m.get(String(t))!));
  const named = [...m].filter(([k]) => k !== NONE).sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]));
  // one left over is shown by name rather than as "Other"
  const own = named.length <= MOST + 1 ? named : named.slice(0, MOST), rest = named.slice(own.length);
  const out = own.map(([k, l]) => group(k, k, l));
  if (rest.length) out.push(group(OTHER, by === 'council' ? `${rest.length} other councils` : `${rest.length} other areas`, rest.flatMap(([, l]) => l)));
  if (m.has(NONE)) out.push(group(NONE, by === 'council' ? 'Council not given' : 'Area not known', m.get(NONE)!));
  return out;
}

// ── The bubble map: where each dot goes ─────────────────────────────

export interface Dot { p: Placed; x: number; y: number; r: number; /** the red ring's middle, when something is late */ ring: number | null }
export interface Bubble { group: Group; /** its column on the map */ left: number; width: number; /** the top of its dots, and the line its name starts on */ top: number; foot: number; dots: Dot[] }
export interface BubbleMap { width: number; height: number; /** the radius of the smallest dot */ size: number; bubbles: Bubble[] }

const SMALL = 4.5, BIG = 7, RING_GAP = 1, RING = 1.75, APART = 1.75;
export const LABEL_HEIGHT = 42;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const isBig = (p: Placed) => fromHousingOfficer(p.applicant);
const outer = (p: Placed) => (isBig(p) ? BIG : SMALL) + (p.late ? RING_GAP + RING : 0);

/** One group's dots, packed from the middle outwards: each goes in the first free spot along a spiral, the largest first,
 *  so none overlap and the same people always land in the same places. */
export function pack(people: Placed[]): { dots: Dot[]; radius: number } {
  const order = [...people].sort((a, b) => outer(b) - outer(a) || effectiveTier(a.applicant) - effectiveTier(b.applicant) || (a.applicant.id < b.applicant.id ? -1 : 1));
  const cell = 2 * (BIG + RING_GAP + RING) + APART;
  const grid = new Map<number, Array<{ x: number; y: number; o: number }>>();
  const at = (cx: number, cy: number) => (cx + 500) * 1000 + cy + 500;
  const from = new Map<number, number>(); // where to carry on looking, for each size
  const dots: Dot[] = [];
  let radius = 0;
  for (const p of order) {
    const o = outer(p);
    for (let i = from.get(o) ?? 0; ; i++) {
      const r = 1.6 * Math.sqrt(i), x = r * Math.cos(i * GOLDEN), y = r * Math.sin(i * GOLDEN), cx = Math.round(x / cell), cy = Math.round(y / cell);
      let free = true;
      for (let dx = -1; free && dx <= 1; dx++) for (let dy = -1; free && dy <= 1; dy++) {
        for (const q of grid.get(at(cx + dx, cy + dy)) ?? []) if ((q.x - x) ** 2 + (q.y - y) ** 2 < (q.o + o + APART) ** 2) { free = false; break; }
      }
      if (!free) continue;
      const k = at(cx, cy), l = grid.get(k);
      if (l) l.push({ x, y, o }); else grid.set(k, [{ x, y, o }]);
      from.set(o, i + 1);
      dots.push({ p, x, y, r: isBig(p) ? BIG : SMALL, ring: p.late ? o - RING / 2 : null });
      radius = Math.max(radius, r + o);
      break;
    }
  }
  return { dots, radius };
}

/** Every group in rows across the width, its name under it: up to `biggest` times their size where there is room, and
 *  smaller when there are too many to fit the height. */
export function layBubbles(groups: Group[], width: number, maxHeight = 330, biggest = 1): BubbleMap {
  const packed = groups.map((g) => ({ group: g, ...pack(g.people) }));
  const gap = 10, label = width < 480 ? 98 : 118;
  const lay = (k: number): BubbleMap => {
    const rows: Array<Array<{ i: number; w: number }>> = [];
    let used = Infinity;
    packed.forEach((g, i) => {
      const w = Math.min(width, Math.max(2 * g.radius * k, label));
      if (used + gap + w > width) { rows.push([]); used = -gap; }
      rows[rows.length - 1].push({ i, w });
      used += gap + w;
    });
    const bubbles: Bubble[] = [];
    let y = 0;
    for (const row of rows) {
      const high = Math.max(...row.map(({ i }) => 2 * packed[i].radius * k));
      const spare = (width - row.reduce((n, c) => n + c.w, 0)) / row.length;
      let x = 0;
      for (const { i, w } of row) {
        const g = packed[i], column = w + spare, cx = x + column / 2, cy = y + high - g.radius * k;
        bubbles.push({ group: g.group, left: x, width: column, top: y, foot: y + high, dots: g.dots.map((d) => ({ p: d.p, x: cx + d.x * k, y: cy + d.y * k, r: d.r * k, ring: d.ring === null ? null : d.ring * k })) });
        x += column;
      }
      y += high + LABEL_HEIGHT + 12;
    }
    return { width, height: Math.max(0, y - 12), size: SMALL * k, bubbles };
  };
  let k = biggest;
  let map = lay(k);
  while (k > 0.5 && (map.height > maxHeight || packed.some((g) => 2 * g.radius * k > width))) { k *= 0.94; map = lay(k); }
  return map;
}

// ── Numbers: how long they have been quiet ──────────────────────────

export const QUIET_BANDS: ReadonlyArray<{ key: string; label: string; to: number }> = [
  { key: '7', label: '7 days or less', to: 7 }, { key: '14', label: '8 to 14 days', to: 14 }, { key: '30', label: '15 to 30 days', to: 30 },
  { key: '60', label: '31 to 60 days', to: 60 }, { key: 'over', label: 'Over 60 days', to: Infinity },
];
export interface Bar { key: string; label: string; people: Placed[] }

/** Those Keel has been in touch with by how long ago, then those with nothing from Keel logged at all. */
export function quietBars(placed: Placed[]): Bar[] {
  const heard = placed.filter((p) => p.quiet.heard);
  let from = -1;
  const bars = QUIET_BANDS.map((b) => { const low = from; from = b.to; return { key: b.key, label: b.label, people: heard.filter((p) => p.quiet.days > low && p.quiet.days <= b.to) }; });
  return [...bars, { key: 'never', label: 'Never contacted', people: placed.filter((p) => !p.quiet.heard) }];
}

// ── Numbers: what is missing ────────────────────────────────────────

/** Each answer matching needs that somebody has not given, the most missing first. */
export function missingBars(placed: Placed[]): Bar[] {
  const m = new Map<string, Placed[]>();
  for (const p of placed) for (const g of gapsOf(p.applicant)) { const l = m.get(g); if (l) l.push(p); else m.set(g, [p]); }
  return [...m].map(([key, people]) => ({ key, label: key, people })).sort((x, y) => y.people.length - x.people.length || x.label.localeCompare(y.label));
}

// ── Numbers: in and out by week ─────────────────────────────────────

/** This many within a few minutes of each other did not happen one by one. */
export const BULK = 15;
const TOGETHER = 3 * 60_000;

/** The ids of those whose time is part of a run of `BULK` or more, each within three minutes of the one before. */
export function bulkOf(items: Array<{ id: string; at: string }>): Set<string> {
  const sorted = items.map((i) => ({ id: i.id, t: Date.parse(i.at) })).filter((i) => Number.isFinite(i.t)).sort((x, y) => x.t - y.t);
  const out = new Set<string>();
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].t - sorted[j - 1].t <= TOGETHER) j += 1;
    if (j - i >= BULK) for (let k = i; k < j; k++) out.add(sorted[k].id);
    i = j;
  }
  return out;
}

/** When a lost client was closed: the line on their timeline, else when their stage last moved. Never a guess from the
 *  last edit, which would put an old one in this week. */
const closedAt = (a: Applicant, why: LostWhy | undefined): string | null => (why && (why.words || why.at !== a.updated_at) ? why.at : a.stage_changed_at ?? null);

export type Flow = 'came' | 'housed' | 'closed';
export const FLOWS: ReadonlyArray<{ key: Flow; label: string }> = [{ key: 'came', label: 'Came in' }, { key: 'housed', label: 'Housed' }, { key: 'closed', label: 'Closed' }];
export interface Week { from: string; label: string; current: boolean; who: Record<Flow, string[]>; /** of those, how many went in one go */ bulk: Record<Flow, number> }

/** `who`: the clients the search and filters leave, whatever their stage; `all`: everyone, so a list pasted in one go is
 *  still marked when the filters leave only a few of it. Housed counts as Weekly numbers does: the day they moved in. */
export function inAndOut(who: Applicant[], all: Applicant[], deals: Deal[], lost: ReadonlyMap<string, LostWhy>, now = new Date(), n = 8): Week[] {
  const closed = (a: Applicant) => (a.stage === 'lost' ? closedAt(a, lost.get(a.id)) : null);
  const bulkCame = bulkOf(all.map((a) => ({ id: a.id, at: a.created_at })));
  const bulkClosed = bulkOf(all.flatMap((a) => { const at = closed(a); return at ? [{ id: a.id, at }] : []; }));
  const moved = new Map<string, string[]>();
  for (const d of deals) if (d.status === 'moved_in') { const l = moved.get(d.applicant_id); const at = d.move_in_on ?? d.updated_at; if (l) l.push(at); else moved.set(d.applicant_id, [at]); }
  const weeks: Week[] = recentWeeks(n, now).reverse().map(({ back, period }) => ({ from: period.from, label: shortDate(`${period.from}T12:00:00`).replace(/ \d{4}$/, ''), current: back === 0, who: { came: [], housed: [], closed: [] }, bulk: { came: 0, housed: 0, closed: 0 } }));
  const ends = recentWeeks(n, now).reverse().map(({ period }) => period.to);
  const weekOf = (at: string | null): Week | null => {
    if (!at) return null;
    const day = localDay(at);
    const i = weeks.findIndex((w, k) => day >= w.from && day <= ends[k]);
    return i < 0 ? null : weeks[i];
  };
  for (const a of who) {
    const came = weekOf(receivedAt(a));
    if (came) { came.who.came.push(a.id); if (bulkCame.has(a.id)) came.bulk.came += 1; }
    for (const w of new Set((moved.get(a.id) ?? []).map(weekOf))) w?.who.housed.push(a.id);
    const out = weekOf(closed(a));
    if (out) { out.who.closed.push(a.id); if (bulkClosed.has(a.id)) out.bulk.closed += 1; }
  }
  return weeks;
}
/** The day something happened here, not in UTC: half past midnight in July is that day, not the day before. */
function localDay(at: string): string {
  if (at.length === 10) return at;
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── Numbers: how warm-ups went ──────────────────────────────────────

export type WarmKey = 'tried' | 'replied' | 'waiting' | 'closed';
export const WARM_KEYS: ReadonlyArray<{ key: WarmKey; label: string }> = [
  { key: 'tried', label: 'Tried' }, { key: 'replied', label: 'Replied' }, { key: 'closed', label: 'Closed' }, { key: 'waiting', label: 'No answer yet' },
];
/** Everyone sent a warm-up, and what came of it since the first one. Someone who replied and was closed is in both. */
export function warmResults(who: Applicant[], tries: ReadonlyMap<string, ReadonlyArray<{ at: string }>>, lost: ReadonlyMap<string, LostWhy>): Record<WarmKey, string[]> {
  const out: Record<WarmKey, string[]> = { tried: [], replied: [], waiting: [], closed: [] };
  for (const a of who) {
    const mine = tries.get(a.id);
    if (!mine?.length) continue;
    const first = Math.min(...mine.map((t) => Date.parse(t.at)));
    const since = (at: string | null | undefined) => !!at && Date.parse(at) > first;
    const replied = since(a.last_inbound_at), closed = a.stage === 'lost' && since(closedAt(a, lost.get(a.id)));
    out.tried.push(a.id);
    if (replied) out.replied.push(a.id);
    if (closed) out.closed.push(a.id);
    if (!replied && !closed) out.waiting.push(a.id);
  }
  return out;
}

// ── What a tap opens ────────────────────────────────────────────────

export interface Picked { /** which picture it belongs under */ under: 'map' | 'numbers'; title: string; ids: string[]; /** those missing an answer can be asked one at a time */ ask?: boolean }
export interface PickFrom { placed: Placed[]; weeks: Week[]; warm: Record<WarmKey, string[]> }

const KINDS = ['tier', 'council', 'lha', 'quiet', 'gap', 'came', 'housed', 'closed', 'warm'] as const;
type PickKind = (typeof KINDS)[number];
const split = (s: string | null): [PickKind, string] | null => {
  const i = s?.indexOf(':') ?? -1;
  const kind = s?.slice(0, i) as PickKind;
  return s && i > 0 && KINDS.includes(kind) && s.length > i + 1 ? [kind, s.slice(i + 1)] : null;
};
export const isPick = (s: string | null): s is string => split(s) !== null;
/** Whether it needs the lines about those no longer being housed. */
export const pickNeedsLost = (s: string | null) => ['came', 'housed', 'closed', 'warm'].includes(split(s)?.[0] ?? '');
export const groupingOf = (s: string | null): GroupBy | null => { const k = split(s)?.[0]; return k === 'tier' || k === 'council' || k === 'lha' ? k : null; };

/** The people behind part of a picture, with a title that says what they are. Null when nothing like it exists. */
export function pickOf(s: string | null, x: PickFrom): Picked | null {
  const read = split(s);
  if (!read) return null;
  const [kind, value] = read;
  const ids = (l: Placed[]) => l.map((p) => p.applicant.id);
  if (kind === 'tier' || kind === 'council' || kind === 'lha') {
    const g = groupsOf(x.placed, kind).find((y) => y.key === value);
    return { under: 'map', title: g?.label ?? (kind === 'tier' ? tierLabel(Number(value)) : value), ids: g ? ids(g.people) : [] };
  }
  if (kind === 'quiet') {
    const b = quietBars(x.placed).find((y) => y.key === value);
    return b ? { under: 'numbers', title: value === 'never' ? 'Never contacted, as far as Keel knows' : `Quiet for ${b.label.charAt(0).toLowerCase()}${b.label.slice(1)}`, ids: ids(b.people) } : null;
  }
  if (kind === 'gap') return { under: 'numbers', title: `Missing: ${gapWords([value])}`, ids: ids(missingBars(x.placed).find((y) => y.key === value)?.people ?? []), ask: true };
  if (kind === 'warm') {
    const w = WARM_KEYS.find((y) => y.key === value);
    return w ? { under: 'numbers', title: w.key === 'tried' ? 'Sent a warm-up' : `Sent a warm-up: ${w.label.toLowerCase()}`, ids: x.warm[w.key] } : null;
  }
  const w = x.weeks.find((y) => y.from === value);
  return w ? { under: 'numbers', title: `${FLOWS.find((f) => f.key === kind)!.label}, ${w.current ? 'this week' : `week of ${w.label}`}`, ids: w.who[kind] } : null;
}

/** A group on the map tapped: a bucket opens as its own tile would, anything else as a list under the map. */
export const tapOf = (by: GroupBy, key: string): { bucket: BucketKey } | { pick: string } => (by === 'bucket' && isBucket(key) ? { bucket: key } : { pick: `${by}:${key}` });
