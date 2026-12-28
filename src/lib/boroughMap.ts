// The London boroughs on the Properties map (26 December 2026, his ask: "click on each borough and see the relevant units
// in that area"). Each borough is shaded by how many homes it has, with the number on it; a tap opens it. This file works
// out where the numbers go so that none touch, and which borough a thumb meant. Pure, so it is tested without a map.

import { boroughShapes, insideBorough } from './boroughShapes';
import { kmBetween } from './geo';
import type { LatLng } from './geo';
import { project, unproject } from './mapPins';
import type { Box } from './mapPins';

/** The boroughs carry the numbers between these zooms: London across a phone to a few boroughs across it.
 *  Further out they are too small to tap; further in, the homes themselves show. */
export const BOROUGHS_FROM = 9;
export const BOROUGHS_TO = 11;
/** The outlines are simplified, so close in they would cut the wrong side of a street. */
export const OUTLINES_TO = 14;
/** How far off a thumb can land and still mean the number beside it, in pixels. */
const THUMB = 22;
/** Names join the numbers from here in: further out only one or two would fit, which reads as if those were special. */
const NAMES_FROM = 9.75;
/** The least space left round a number, in pixels. */
const GAP = 2;
const AT = 10; // the zoom the shapes are measured at

interface Measured { name: string; box: [LatLng, LatLng]; middle: LatLng; size: number; inside: Array<[number, number]> }
let measured: Map<string, Measured> | null = null;

/** Each borough once: its box, its middle (the point furthest from its edges, so never outside it) and points all over it. */
function measure(): Map<string, Measured> {
  if (measured) return measured;
  measured = new Map(boroughShapes().map((s) => {
    const all = s.polygons.flatMap((p) => p[0]);
    const box: [LatLng, LatLng] = [[Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1]))], [Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))]];
    const rings = s.polygons.map((p) => p[0].map((pt) => project(pt, AT)));
    const [x0, y1] = project(box[0], AT), [x1, y0] = project(box[1], AT);
    const toEdge = (x: number, y: number) => {
      let least = Infinity;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [ax, ay] = r[j], dx = r[i][0] - ax, dy = r[i][1] - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        least = Math.min(least, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      }
      return least;
    };
    const N = 18;
    const inside: Array<[number, number, number]> = [];
    for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
      const x = x0 + ((x1 - x0) * i) / N, y = y0 + ((y1 - y0) * j) / N;
      if (insideBorough(s.name, unproject(x, y, AT))) inside.push([x, y, toEdge(x, y)]);
    }
    const mid = inside.reduce((a, b) => (b[2] > a[2] ? b : a));
    // nearest the middle first: where a number goes when its first choice is taken
    const from = (p: [number, number, number]) => Math.hypot(p[0] - mid[0], p[1] - mid[1]);
    return [s.name, { name: s.name, box, middle: unproject(mid[0], mid[1], AT), size: inside.length * ((x1 - x0) / N) * ((y1 - y0) / N),
      inside: inside.sort((a, b) => from(a) - from(b)).map(([x, y]): [number, number] => [x, y]) }];
  }));
  return measured;
}

/** Whether this is a borough Keel has an outline for: the 32 and the City. */
export const hasOutline = (name: string | null | undefined): name is string => !!name && measure().has(name);

/** What the map goes to when a borough is picked: all of it, and any of its homes just over the line (a postcode can sit on
 *  the edge). One far away is a slip in its postcode, and does not pull the map out. */
export function boxOf(name: string, homes: LatLng[] = []): [LatLng, LatLng] | null {
  const m = measure().get(name);
  if (!m) return null;
  const [[s, w], [n, e]] = m.box;
  const by = [(n - s) * 0.25, (e - w) * 0.25];
  const near = homes.filter(([lat, lng]) => lat > s - by[0] && lat < n + by[0] && lng > w - by[1] && lng < e + by[1]);
  return [[Math.min(s, ...near.map((p) => p[0])), Math.min(w, ...near.map((p) => p[1]))], [Math.max(n, ...near.map((p) => p[0])), Math.max(e, ...near.map((p) => p[1]))]];
}

/** A borough's name as short as it is said. */
export const shortBorough = (name: string) => name.replace(' upon Thames', '');

export interface BoroughNumber extends Box { name: string; n: number; pt: LatLng; named: boolean }
const hits = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + GAP && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + GAP;
/** How big a number is drawn, alone and with its name under it (map.css: 15px and 11px type). With `bar`, the bar of its
 *  providers' colours sits under the number, so it is taller. */
const numberBox = (n: number, bar: boolean) => ({ w: Math.max(6 + String(n).length * 9, bar ? BAR_WIDTH : 0), h: 18 + (bar ? 3 : 0) });
const namedBox = (name: string, n: number, bar: boolean) => ({ w: Math.max(numberBox(n, bar).w, 6 + shortBorough(name).length * 6.4), h: 31 + (bar ? 3 : 0) });
/** How wide that bar is, in pixels. */
export const BAR_WIDTH = 18;

/** The numbers to draw: one per borough with homes, inside it, none touching another or a pin (`taken`); its name too
 *  where that fits. The smallest boroughs choose first, as they have the least room. */
export function boroughNumbers(counts: ReadonlyMap<string, number>, zoom: number, taken: Box[] = [], bar = false): BoroughNumber[] {
  const k = 2 ** (zoom - AT);
  let list = [...measure().values()].filter((m) => (counts.get(m.name) ?? 0) > 0).sort((a, b) => a.size - b.size);
  let out: BoroughNumber[] = [];
  for (let go = 0; go < 6; go++) {
    const placed: BoroughNumber[] = [];
    const left: typeof list = [];
    for (const m of list) {
      const n = counts.get(m.name)!;
      const spot = m.inside.map(([x, y]) => ({ x: x * k, y: y * k, ...numberBox(n, bar) })).find((b) => ![...taken, ...placed].some((t) => hits(b, t)));
      if (spot) placed.push({ ...spot, name: m.name, n, pt: unproject(spot.x, spot.y, zoom), named: false });
      else left.push(m);
    }
    if (placed.length > out.length) out = placed;
    if (!left.length) break;
    list = [...left, ...list.filter((m) => !left.includes(m))]; // crowded out: it goes first the next time round
  }
  // the names, the biggest boroughs first
  out.sort((a, b) => measure().get(a.name)!.size - measure().get(b.name)!.size);
  for (let i = out.length - 1; i >= 0 && zoom >= NAMES_FROM; i--) {
    const m = measure().get(out[i].name)!;
    const size = namedBox(m.name, out[i].n, bar);
    if (size.w * size.h > m.size * k * k) continue;
    const others = [...taken, ...out.filter((_, j) => j !== i)];
    for (let j = 0; j < m.inside.length && j < 150; j += 3) {
      const b = { x: m.inside[j][0] * k, y: m.inside[j][1] * k, ...size };
      if (others.some((t) => hits(b, t))) continue;
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]].map(([sx, sy]) => unproject(b.x + (sx * b.w) / 2, b.y + (sy * b.h) / 2, zoom));
      if (!corners.every((c) => insideBorough(m.name, c))) continue;
      out[i] = { ...out[i], ...b, pt: unproject(b.x, b.y, zoom), named: true };
      break;
    }
  }
  return out;
}

/** The borough a tap means. The one under it; but a tap on one with nothing in it, or just outside London, that lands
 *  beside a number means that number, as the inner boroughs are smaller than a thumb. */
export function boroughAt(pt: LatLng, zoom: number, numbers: BoroughNumber[], counts: ReadonlyMap<string, number>): string | null {
  const under = [...measure().values()].find((m) => pt[0] >= m.box[0][0] && pt[0] <= m.box[1][0] && pt[1] >= m.box[0][1] && pt[1] <= m.box[1][1] && insideBorough(m.name, pt))?.name ?? null;
  if (under && (counts.get(under) ?? 0) > 0) return under;
  const [x, y] = project(pt, zoom);
  const off = (b: BoroughNumber) => Math.hypot(b.x - x, b.y - y);
  const near = numbers.filter((b) => off(b) <= THUMB).sort((a, b) => off(a) - off(b))[0];
  return near?.name ?? under;
}

/** The boroughs with homes nearest to one with none. */
export function nearestWithHomes(name: string, counts: ReadonlyMap<string, number>, most = 4): Array<{ name: string; n: number }> {
  const from = measure().get(name)?.middle;
  if (!from) return [];
  return [...measure().values()].filter((m) => m.name !== name && (counts.get(m.name) ?? 0) > 0)
    .sort((a, b) => kmBetween(from, a.middle) - kmBetween(from, b.middle)).slice(0, most).map((m) => ({ name: m.name, n: counts.get(m.name)! }));
}

/** Four shades by how many homes, none for none. */
export const shadeOf = (n: number, max: number) => (n <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil((n / Math.max(1, max)) * 4))));
