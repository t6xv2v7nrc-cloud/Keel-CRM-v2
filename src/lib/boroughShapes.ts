// The outlines of the London boroughs, ready to draw: as map points for the Councils map and the street map, or as an SVG
// drawing for the pen map on Properties (penDrawing.ts) and the small London map in the Mailer. Worked out once, the first time either is shown.

import { LONDON_TOPOLOGY } from '../data/london-boroughs';

export type LatLng = [number, number];
export interface BoroughShape {
  name: string;
  /** polygons, each a list of rings (the first is the outside) */
  polygons: LatLng[][][];
}

let shapes: BoroughShape[] | null = null;

/** Every borough's outline as latitude and longitude. */
export function boroughShapes(): BoroughShape[] {
  if (shapes) return shapes;
  const { scale, translate, arcs, boroughs } = LONDON_TOPOLOGY;
  const lines = arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]): LatLng => { x += dx; y += dy; return [y * scale[1] + translate[1], x * scale[0] + translate[0]]; });
  });
  const ring = (ids: number[]): LatLng[] => {
    const out: LatLng[] = [];
    for (const id of ids) {
      const line = id < 0 ? [...lines[~id]].reverse() : lines[id];
      out.push(...(out.length ? line.slice(1) : line));
    }
    return out;
  };
  shapes = boroughs.map(([name, polygons]) => ({ name, polygons: polygons.map((p) => p.map(ring)) }));
  return shapes;
}

/** Whether a point is inside a borough. */
export function insideBorough(name: string, [lat, lng]: LatLng): boolean {
  const s = boroughShapes().find((x) => x.name === name);
  if (!s) return false;
  const inRing = (r: LatLng[]) => {
    let hit = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [yi, xi] = r[i], [yj, xj] = r[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  return s.polygons.some((rings) => inRing(rings[0]) && !rings.slice(1).some(inRing));
}

export interface DrawnBorough { name: string; d: string; cx: number; cy: number }
interface Drawn { width: number; height: number; boroughs: DrawnBorough[]; /** where any point on the map lands in the drawing */ at: (p: LatLng) => [number, number] }
let drawn: Drawn | null = null;

/** The boroughs as SVG paths in a box 400 wide, with the middle of each. */
export function drawnBoroughs(): Drawn {
  if (drawn) return drawn;
  const all = boroughShapes();
  const pts = all.flatMap((s) => s.polygons.flatMap((p) => p[0]));
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const squash = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const width = 400;
  const k = width / ((maxLng - minLng) * squash);
  const height = Math.round((maxLat - minLat) * k);
  const at = ([lat, lng]: LatLng): [number, number] => [(lng - minLng) * squash * k, (maxLat - lat) * k];
  const boroughs = all.map((s) => {
    const d = s.polygons.map((p) => p.map((r) => `M${r.map((q) => at(q).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('')).join('');
    // the middle by area, of its biggest polygon
    const outer = [...s.polygons].sort((a, b) => b[0].length - a[0].length)[0][0].map(at);
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
      const f = outer[j][0] * outer[i][1] - outer[i][0] * outer[j][1];
      a += f; cx += (outer[j][0] + outer[i][0]) * f; cy += (outer[j][1] + outer[i][1]) * f;
    }
    return { name: s.name, d, cx: cx / (3 * a), cy: cy / (3 * a) };
  });
  drawn = { width, height, boroughs, at };
  return drawn;
}
