// The flow lines between tabs (pen and flow, 1 January 2027): Ridwan paints psychedelic flow patterns round greyscale figures,
// so the plain page is the figure and the lines are the flow. The new page spreads out from the tab tapped in a wobbly shape,
// wavy contour lines follow its edge like ripples, then fade. Once, in under half a second, and then nothing moves.
//
// How it is done, and why (Shell.tsx holds the two pages): the page being left stays where it was for that half second, under
// the new one, and the new one is cut to the shape with a clip path. The browser's own way (View Transitions) was tried first
// and left out: it freezes the screen while it takes a picture of the page, and until it has finished, a tap on the new page
// lands on the picture and is lost. Here the new page is real from the first moment, and it works in every browser.
//
// The sums are from his demo, which is the movement he approved. scripts/test-flow.ts checks them.

export type Point = readonly [number, number];
export interface Box { left: number; top: number; width: number; height: number }

/** The demo plays at 620, which is too long for all day. */
export const FLOW_MS = 450;
/** how many contour lines follow the edge, and the fewest when a phone is slow: never a longer animation */
export const LINES = 16, FEWEST = 6;
const STEPS = 120;

export const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** A wobbly circle. `k` turns the wobble, so no two are quite alike. */
export function outline(cx: number, cy: number, r: number, k: number, steps = STEPS): Point[] {
  const out: Point[] = [];
  for (let n = 0; n <= steps; n += 1) {
    const a = (n / steps) * Math.PI * 2;
    const q = r * (1 + 0.1 * Math.sin(3 * a + k) + 0.055 * Math.sin(7 * a - k * 1.7) + 0.03 * Math.sin(11 * a + k * 2));
    out.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]);
  }
  return out;
}
/** the deepest the wobble ever cuts in, so the shape is sure to have covered the page before it is taken away */
const DEEPEST = 1 - 0.1 - 0.055 - 0.03;

/** How far the shape has to spread from where it starts to cover the whole of a page. */
export const reach = (cx: number, cy: number, box: Box) =>
  Math.hypot(Math.max(cx - box.left, box.left + box.width - cx), Math.max(cy - box.top, box.top + box.height - cy)) / DEEPEST;

/** The shape's size part way through: slow off the tab, then away. The whole page is covered a little before the end, and the
 *  last of the lines follow the edge off it. */
export const radiusAt = (far: number, p: number) => far * 1.2 * p ** 1.25;

export interface Inks { blue: string; black: string; green: string }
/** mostly blue ink, some black, a little green */
const order = (i: Inks) => [i.blue, i.black, i.blue, i.green];

/** One line through all its points, curved from the middle of one step to the middle of the next: no corners however big it gets. */
function smooth(x: CanvasRenderingContext2D, points: readonly Point[]) {
  x.moveTo((points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2);
  for (let i = 1; i < points.length; i += 1) {
    const at = points[i], to = points[i + 1] ?? points[1]; // the last point is the first again
    x.quadraticCurveTo(at[0], at[1], (at[0] + to[0]) / 2, (at[1] + to[1]) / 2);
  }
}

/** The contour lines, drawn on a clear canvas: gaps widen as they trail behind the edge, every fourth is thick, and they fade
 *  over the last third. */
export function flowLines(x: CanvasRenderingContext2D, w: number, h: number, at: { cx: number; cy: number; r: number; k: number; p: number }, inks: Inks, lines = LINES) {
  const { cx, cy, r, k, p } = at, ink = order(inks);
  x.clearRect(0, 0, w, h);
  x.lineJoin = 'round';
  const fade = p < 0.7 ? 1 : clamp((1 - p) / 0.3);
  // fewer lines on a slow phone are spread over the same width
  const every = LINES / lines;
  for (let m = 0; m < lines; m += 1) {
    const n = Math.round(m * every), q = r - n * (6 + n * 0.55);
    if (q < 4) break;
    x.globalAlpha = (1 - n / (LINES + 1)) * fade;
    x.strokeStyle = ink[m % 4];
    x.lineWidth = m % 4 === 0 ? 3 : 1.3;
    x.beginPath();
    smooth(x, outline(cx, cy, q, k - n * 0.07));
    x.stroke();
  }
  x.globalAlpha = 1;
}

/** The shape as a clip path, in the page's own measure. */
export const clipOf = (points: readonly Point[], box: Pick<Box, 'left' | 'top'>) =>
  `polygon(${points.map(([px, py]) => `${(px - box.left).toFixed(1)}px ${(py - box.top).toFixed(1)}px`).join(',')})`;

/** A frame that took longer than this was seen to stutter. */
export const SLOW_FRAME = 24;
/** A slow frame: fewer lines from there on, and softer ones, as handing a big sharp canvas to the screen is most of the work.
 *  A smooth run brings them back a few at a time. */
export const fewer = (lines: number) => Math.max(FEWEST, lines - 3);
export const more = (lines: number) => Math.min(LINES, lines + 2);
/** how sharp the canvas is: twice at the most */
export const sharpness = (lines: number, screen: number) => Math.min(screen || 1, lines > 12 ? 2 : lines > 8 ? 1.5 : 1);

/** Whether a tap moves between two of the main places, which is the only time the lines are drawn: not opening a client, a
 *  filter, a sheet or going back. `from` and `to` are the places (placeAt), null for a page that is none of them. */
export const flowsBetween = (from: { to: string } | null, to: { to: string } | null) => !!to && from?.to !== to.to;
