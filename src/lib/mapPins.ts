// The pins on the Properties map (26 December 2026, his brief): two kinds only, a circle with a count and, once zoomed in
// to about a borough, a pill with one home's rent. Homes gather by how far apart they are on the screen, not by postcode,
// and are gathered again at every zoom, so no two pins ever overlap. The map opens on Greater London, not on every home.

import { boroughShapes, insideBorough } from './boroughShapes';
import { councilOfProperty, countyOf, isLondonCouncil } from './councilPlaces';
import type { LatLng } from './geo';
import type { Property } from './types';

/** Rents show from this zoom in: about one borough across a phone. Further out every pin is a circle. */
export const RENTS_FROM = 11.5;
/** Pins closer than this on the screen, in pixels, become one. */
export const GAP = 60;
/** A circle, and the height of a pill, in pixels (map.css draws them this size). */
export const ROUND = 44;
export const PILL = 32;
/** The least space left between the edges of two pins. */
const CLEAR = 6;
/** As far in as tapping a circle goes: homes still together here are at the same place, near enough. */
export const DEEPEST = 17;
/** Greater London, edge to edge: the map opens here. */
export const LONDON: [LatLng, LatLng] = [[51.286, -0.511], [51.693, 0.336]];

/** Homes at one place (one postcode, or one district where that is all Keel has). */
export interface Spot<T> { key: string; pt: LatLng; homes: T[] }
export interface Pin<T> {
  pt: LatLng;
  /** the middle, in pixels at this zoom, and the size it is drawn */
  x: number; y: number; w: number; h: number;
  kind: 'count' | 'rent';
  label: string;
  homes: T[];
  spots: Spot<T>[];
}

/** Where a point is drawn at a zoom, in pixels: the same sum the map itself uses. */
export function project([lat, lng]: LatLng, zoom: number): [number, number] {
  const size = 256 * 2 ** zoom;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}
export function unproject(x: number, y: number, zoom: number): LatLng {
  const size = 256 * 2 ** zoom;
  return [(Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI, (x / size) * 360 - 180];
}

export interface Box { x: number; y: number; w: number; h: number }
/** Whether two pins would touch, or nearly. */
export const touches = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + CLEAR && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + CLEAR;
const tooClose = (a: Box, b: Box) => touches(a, b) || Math.hypot(a.x - b.x, a.y - b.y) < GAP;

/** How wide a pill is drawn for its words: never narrower than on the screen, so the sums hold. */
export const pillWidth = (label: string) => Math.max(ROUND, 40 + label.length * 8.6);

/** The pins to draw at a zoom. `rentOf` is the words on a home's own pill; `rentsFrom` the zoom they start at (a borough that
 *  has been picked shows its rents whatever its size). */
export function gather<T>(spots: Spot<T>[], zoom: number, rentOf: (home: T) => string, rentsFrom = RENTS_FROM): Pin<T>[] {
  const make = (group: Spot<T>[], x: number, y: number): Pin<T> => {
    const homes = group.flatMap((s) => s.homes);
    const rent = homes.length === 1 && zoom >= rentsFrom ? rentOf(homes[0]) : null;
    return { pt: group.length === 1 ? group[0].pt : unproject(x, y, zoom), x, y, kind: rent === null ? 'count' : 'rent', label: rent ?? String(homes.length),
      w: rent === null ? ROUND : pillWidth(rent), h: rent === null ? ROUND : PILL, homes, spots: group };
  };
  // the most homes first, so a cluster forms around where most of them are; then by key, so it is the same every time
  const biggest = (a: Pin<T>, b: Pin<T>) => b.homes.length - a.homes.length || (a.spots[0].key < b.spots[0].key ? -1 : 1);
  let pins = spots.filter((s) => s.homes.length).map((s) => make([s], ...project(s.pt, zoom))).sort(biggest);
  for (;;) {
    const next: Pin<T>[] = [];
    const gone = new Set<number>();
    for (let i = 0; i < pins.length; i++) {
      if (gone.has(i)) continue;
      const near = [pins[i]];
      for (let j = i + 1; j < pins.length; j++) if (!gone.has(j) && tooClose(pins[i], pins[j])) { near.push(pins[j]); gone.add(j); }
      if (near.length === 1) { next.push(pins[i]); continue; }
      const n = near.reduce((s, p) => s + p.homes.length, 0);
      next.push(make(near.flatMap((p) => p.spots), near.reduce((s, p) => s + p.x * p.homes.length, 0) / n, near.reduce((s, p) => s + p.y * p.homes.length, 0) / n));
    }
    // a circle made in the middle of its homes may now sit by another: round again until none do
    if (next.length === pins.length) return next;
    pins = next.sort(biggest);
  }
}

// homes come apart once there is room for both their rents: as wide as a rent of four figures is drawn
const A_RENT = () => '£1,000';

/** Whether zooming in ever pulls a circle's homes apart. If not (one building, one postcode), a tap lists them. */
export const comesApart = <T,>(pin: Pick<Pin<T>, 'spots'>) => pin.spots.length > 1 && gather(pin.spots, DEEPEST, A_RENT).length > 1;

/** The zoom a tap on a circle goes to: where its homes fill the map (`fits`), always further in, and far enough that they
 *  come apart. */
export function zoomFor<T>(pin: Pick<Pin<T>, 'spots'>, now: number, fits: number): number {
  let z = Math.min(DEEPEST, Math.max(fits, now + 1));
  while (z < DEEPEST && gather(pin.spots, z, A_RENT).length < 2) z = Math.min(DEEPEST, z + 0.5);
  return z;
}

/** Whether a home is outside Greater London: by its council, else its county, else where its postcode is. */
export function outsideLondon(p: Pick<Property, 'borough' | 'postcode' | 'address_line'> & Partial<Pick<Property, 'area'>>, pt?: LatLng | null): boolean {
  const council = councilOfProperty(p);
  if (council) return !isLondonCouncil(council);
  if (countyOf(p)) return true;
  return pt ? !boroughShapes().some((s) => insideBorough(s.name, pt)) : false;
}

/** What the map opens on: London, or closer in when the homes shown sit in one part of it (one borough, say). Homes outside
 *  London never pull it out; they are framed only when there is nothing in London to show. */
export function frameOf(points: Array<{ pt: LatLng; outside: boolean }>): { box: [LatLng, LatLng]; london: boolean } | null {
  if (!points.length) return null;
  const inside = points.filter((p) => !p.outside);
  const pts = (inside.length ? inside : points).map((p) => p.pt);
  const box: [LatLng, LatLng] = [[Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))], [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]];
  if (!inside.length) return { box, london: false };
  const across = (b: [LatLng, LatLng], i: 0 | 1) => b[1][i] - b[0][i];
  const wide = across(box, 0) > across(LONDON, 0) * 0.55 || across(box, 1) > across(LONDON, 1) * 0.55;
  return wide ? { box: LONDON, london: true } : { box, london: false };
}

/** A clear place for something else on the map (a council's square), as near its own as there is room, up to `reach`
 *  pixels off; null when there is none until you zoom in. */
export function clearOf(at: Box, taken: Box[], reach = 48): { x: number; y: number } | null {
  const free = (x: number, y: number) => !taken.some((t) => touches({ ...at, x, y }, t));
  if (free(at.x, at.y)) return { x: at.x, y: at.y };
  for (let r = 12; r <= reach; r += 12) {
    for (let k = 0; k < 12; k++) {
      const x = at.x + r * Math.cos((k * Math.PI) / 6), y = at.y + r * Math.sin((k * Math.PI) / 6);
      if (free(x, y)) return { x, y };
    }
  }
  return null;
}
