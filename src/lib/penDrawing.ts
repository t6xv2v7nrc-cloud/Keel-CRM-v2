// How the map of London is drawn (2 January 2027, his brief: "one pen drawing of London, not a street map"): each borough's
// outline gone over twice with a slight wobble, the Thames in blue ink, and biro shading that gets closer for more. Every
// shared corner moves the same way, so no gap opens between two boroughs. The same drawing every time: the wobble comes from
// where a corner is, never from chance. What the numbers are is penMap.ts.
//
// Pure, worked out once, and quick: scripts/test-pen-map.ts holds it to a few milliseconds.

import { drawnBoroughs } from './boroughShapes';
import type { LatLng } from './geo';

type Point = [number, number];
type Box = [number, number, number, number];

/** Room round London for the labels: x, y, width, height. */
export const FRAME = { x: -10, y: -12, w: 420, h: 336 } as const;

export interface PenBorough {
  name: string;
  /** the line, and the second time round it */
  d: string; d2: string;
  /** where its number goes */
  x: number; y: number;
  /** its edge, as points, for finding which one was tapped */
  rings: Point[][];
  box: Box;
  i: number;
}

const jitter = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
/** A corner, moved a little: by the same amount whichever borough it is asked for. */
export const wobble = ([x, y]: Point, by: number, dx = 0, dy = 0): Point => [x + jitter(x, y) * by + dx, y + jitter(y, x) * by + dy];
const line = (rings: Point[][], by: number, dx = 0, dy = 0) =>
  rings.map((r) => `M${r.map((p) => { const [x, y] = wobble(p, by, dx, dy); return `${x.toFixed(1)} ${y.toFixed(1)}`; }).join('L')}Z`).join('');

/** Where the middle is too near the edge, or the river, for a number. */
const MOVED: Record<string, Point> = { 'Hammersmith & Fulham': [133, 153], 'Kensington & Chelsea': [150, 146], Westminster: [167, 136], 'Richmond upon Thames': [88, 193] };

let boroughs: PenBorough[] | null = null;
/** London's boroughs, drawn. */
export function penBoroughs(): PenBorough[] {
  if (boroughs) return boroughs;
  boroughs = drawnBoroughs().boroughs.map(({ name, d, cx, cy }, i) => {
    const rings = d.split('M').filter(Boolean).map((r) => r.replace('Z', '').split('L').map((q) => q.trim().split(/\s+/).map(Number) as Point));
    const all = rings.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const [x, y] = MOVED[name] ?? [cx, cy];
    return { name, d: line(rings, 1.1), d2: line(rings, 1.8, 0.5, 0.4), x, y, rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], i };
  });
  return boroughs;
}

// ── The river ───────────────────────────────────────────────────────

/** The Thames from Hampton to Dartford, as a hand would draw it. */
const THAMES: LatLng[] = [[51.402, -0.338], [51.411, -0.309], [51.433, -0.326], [51.458, -0.312], [51.484, -0.292], [51.487, -0.27], [51.468, -0.255], [51.489, -0.232], [51.469, -0.212],
  [51.462, -0.19], [51.482, -0.172], [51.484, -0.135], [51.501, -0.122], [51.508, -0.108], [51.505, -0.075], [51.499, -0.05], [51.508, -0.03], [51.49, -0.028], [51.484, -0.006],
  [51.504, 0.003], [51.494, 0.04], [51.497, 0.07], [51.514, 0.11], [51.498, 0.16], [51.482, 0.185], [51.478, 0.23]];

let river: Array<{ d: string; width: number; opacity: number }> | null = null;
/** Three strokes of the blue pen, one over another. */
export function thames(): Array<{ d: string; width: number; opacity: number }> {
  if (river) return river;
  const at = drawnBoroughs().at;
  const p = THAMES.map(at);
  const n = (v: number) => v.toFixed(1);
  const curve = (off: number) => p.slice(1).reduce((s, c, j) => {
    const a = p[Math.max(0, j - 1)], b = p[j], e = p[Math.min(p.length - 1, j + 2)];
    return `${s}C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6 + off)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6 + off)} ${n(c[0])} ${n(c[1] + off)}`;
  }, `M${n(p[0][0])} ${n(p[0][1] + off)}`);
  river = [{ d: curve(0), width: 2.6, opacity: 0.9 }, { d: curve(1.5), width: 1, opacity: 0.55 }, { d: curve(-1.3), width: 0.8, opacity: 0.5 }];
  return river;
}

// ── Shading ─────────────────────────────────────────────────────────

/** The space between strokes at each level: closer for more. */
const SPACE = [0, 6.4, 4.3, 3, 2.3] as const;
export type Level = 1 | 2 | 3 | 4;
/** Which way the strokes lean: the usual one, or the other, to tell two kinds apart without their colour. */
export type Way = 1 | -1;
const shaded = new Map<string, string>();

/** Slanted strokes right across a borough, there and back without lifting far, to be cut to its outline. */
function strokes(b: Pick<PenBorough, 'i' | 'box'>, level: Level, slant: Way): string {
  const key = `${b.i}/${level}/${slant}`;
  const made = shaded.get(key);
  if (made) return made;
  const [x0, y0, x1, y1] = b.box, h = y1 - y0, lean = h * 0.62 * slant, gap = SPACE[level];
  let seed = b.i * 97 + level * 13 + (slant > 0 ? 5 : 0) + 1;
  const next = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const n = (v: number) => v.toFixed(1);
  let s = '', back = false;
  for (let x = x0 - Math.abs(lean) - 3; x < x1 + Math.abs(lean) + 3; x += gap * (0.8 + next() * 0.4)) {
    const foot: Point = [x + (next() - 0.5) * 1.4, y1 + 1], top: Point = [x + lean + (next() - 0.5) * 1.4, y0 - 1];
    const mid: Point = [(foot[0] + top[0]) / 2 + (next() - 0.5) * 2, (foot[1] + top[1]) / 2];
    const [from, to] = back ? [foot, top] : [top, foot];
    back = !back;
    s += `M${n(from[0])} ${n(from[1])}Q${n(mid[0])} ${n(mid[1])} ${n(to[0])} ${n(to[1])}`;
  }
  shaded.set(key, s);
  return s;
}
/** A borough's shading: one way for the first three levels, crossed for the most. */
export function shading(b: PenBorough, level: Level, way: Way = 1): Array<{ d: string; width: number; opacity: number }> {
  const one = { d: strokes(b, level, way), width: level > 2 ? 1.05 : 0.9, opacity: 0.8 };
  return level === 4 ? [one, { d: strokes(b, 2, way === 1 ? -1 : 1), width: 0.9, opacity: 0.7 }] : [one];
}
/** A little patch of the same strokes, for a key: as wide and high as it is asked for. */
export const patch = (w: number, h: number, level: Level, way: Way = 1): string => strokes({ i: -1 - w - h * 100, box: [0, 0, w, h] }, level, way);
/** Crossed out: two quick strokes over a borough, as big as it has room for. */
export function crossed(b: Pick<PenBorough, 'x' | 'y' | 'box'>): string {
  const half = (from: number, to: number) => Math.max(8, Math.min(17, (to - from) * 0.36));
  return cross(b.x, b.y, half(b.box[0], b.box[2]), half(b.box[1], b.box[3]));
}
/** The same two strokes anywhere: round a point, so wide and so high either side. */
export function cross(x: number, y: number, w: number, h: number): string {
  const p = (dx: number, dy: number) => `${(x + dx * w).toFixed(1)} ${(y + dy * h).toFixed(1)}`;
  return `M${p(-1, -0.92)}Q${p(0.12, -0.1)} ${p(1, 1)}M${p(0.94, -1)}Q${p(-0.1, 0.08)} ${p(-1, 0.94)}`;
}

// ── The labels round the edge, and the ring ─────────────────────────

/** Where each label sits: roughly the way you would drive. */
export const LABEL_AT: Record<string, Point> = { Herts: [36, 8], Essex: [370, 164], Kent: [362, 214], Surrey: [30, 262], Berks: [14, 215], Sussex: [330, 296], Further: [42, 300] };
/** A label's box, ruled by hand, as wide as its words, and kept inside the frame. */
export function labelBox(place: string, words: string): { x: number; y: number; w: number; d: string } {
  const [cx, y] = LABEL_AT[place], w = words.length * 6.9 + 14;
  const x = Math.min(FRAME.x + FRAME.w - w / 2 - 2, Math.max(FRAME.x + w / 2 + 2, cx));
  return { x, y, w, d: `M${(x - w / 2).toFixed(1)} ${y - 10.5}L${(x + w / 2 + 0.8).toFixed(1)} ${y - 11.2}L${(x + w / 2 - 0.4).toFixed(1)} ${y + 11}L${(x - w / 2 - 0.8).toFixed(1)} ${y + 10.4}Z` };
}
/** A ring drawn round a number. */
export const ringAt = (x: number, y: number) => {
  const p = (dx: number, dy: number) => `${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`;
  return `M${p(-9, -11)}C${p(4, -16)} ${p(17, -9)} ${p(16, 1)}C${p(15, 14)} ${p(-6, 16)} ${p(-14, 6)}C${p(-19, -3)} ${p(-10, -15)} ${p(6, -14)}`;
};

// ── Taps ────────────────────────────────────────────────────────────

const within = (rings: Point[][], x: number, y: number) => {
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[i], [bx, by] = r[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};
const fromEdge = (rings: Point[][], x: number, y: number) => {
  let least = Infinity;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], dx = r[i][0] - ax, dy = r[i][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return least;
};
/** The borough a tap means: the one under it, or the nearest when a thumb lands just outside London (within `reach`). */
export function boroughUnder(x: number, y: number, reach = 26): string | null {
  const all = penBoroughs();
  const under = all.find((b) => x >= b.box[0] && x <= b.box[2] && y >= b.box[1] && y <= b.box[3] && within(b.rings, x, y));
  if (under) return under.name;
  const near = all.map((b) => ({ name: b.name, off: fromEdge(b.rings, x, y) })).sort((a, b) => a.off - b.off)[0];
  return near.off <= reach ? near.name : null;
}
