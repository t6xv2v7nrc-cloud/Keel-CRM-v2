// The ballpoint (1 January 2027): Ridwan's own drawing code, "Keel ballpoint drawing", made to draw once and then stop.
// A picture is painted in greys on a small hidden canvas; where it is darker, more layers of wavy pen strokes go over the
// paper. Used in four places only: the Pipeline's buckets, the sign-in pages, the loading screen and empty pages.
// Everything it draws comes from a fixed starting number, so a picture is the same every time.

type Ctx = CanvasRenderingContext2D;

export interface Picture {
  /** paints the picture in greys: black is the heaviest shading, white is bare paper. Brown (see `accent`) uses the second ink */
  paint: (m: Ctx, w: number, h: number) => void;
  /** the size of the pen, 1 as standard */
  nib?: number;
  /** ruled like a notepad */
  ruled?: boolean;
  /** drawn on top, once: an outline */
  outline?: (c: Ctx, w: number, h: number) => void;
}

export interface Inks { paper: string; rule: string; main: string; accent: string }

/** Each layer of strokes: its angle, and how dark the picture must be before it is laid on. */
const LAYERS: Array<[number, number]> = [[0.8, 0.09], [-0.75, 0.36], [0.12, 0.6], [1.45, 0.82]];

/** Gets a canvas ready and hands back a function that draws the picture as far as `p`, 0 to 1, from the left. */
export function penOn(canvas: HTMLCanvasElement, picture: Picture): ((inks: Inks, p: number) => void) | null {
  const w = canvas.clientWidth, h = canvas.clientHeight, s = picture.nib ?? 1;
  const c = canvas.getContext('2d');
  const mask = document.createElement('canvas');
  const mw = Math.ceil(w / 2), mh = Math.ceil(h / 2);
  mask.width = mw; mask.height = mh;
  const m = mask.getContext('2d', { willReadFrequently: true });
  if (!c || !m || w < 8 || h < 8) return null;
  const sharp = 2;
  canvas.width = w * sharp; canvas.height = h * sharp;

  m.fillStyle = '#fff'; m.fillRect(0, 0, mw, mh);
  m.save(); m.scale(0.5, 0.5); picture.paint(m, w, h); m.restore();
  const grey = m.getImageData(0, 0, mw, mh).data;

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const layers = LAYERS.map(([angle, from]) => {
    const lines: Array<Array<[number, number, number]>> = [];
    const far = Math.hypot(w, h), co = Math.cos(angle), si = Math.sin(angle), gap = 3 * s;
    for (let q = -far / 2; q < far / 2; q += gap * (0.85 + rnd() * 0.3)) {
      const line: Array<[number, number, number]> = [], phase = rnd() * 6;
      for (let r = -far / 2; r < far / 2; r += 2 * s) {
        const f = q + Math.sin(r * 0.05 + phase) * 0.7 * s, x = w / 2 + r * co - f * si, y = h / 2 + r * si + f * co;
        if (x > -4 && y > -4 && x < w + 4 && y < h + 4) line.push([x, y, (rnd() - 0.5) * 0.12]);
      }
      if (line.length > 1) lines.push(line);
    }
    return { lines, from };
  });

  return (inks, p) => {
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    c.clearRect(0, 0, w, h);
    if (picture.ruled) {
      c.strokeStyle = inks.rule; c.lineWidth = 1; c.beginPath();
      for (let y = 22.5; y < h; y += 22) { c.moveTo(0, y); c.lineTo(w, y); }
      c.stroke();
    }
    const paths = [new Path2D(), new Path2D()];
    for (const { lines, from } of layers) {
      lines.forEach((line, n) => {
        const nudge = ((n * 31) % 5 - 2) * 0.16 * s;
        let down = -1;
        for (const [x, y, jitter] of line) {
          const inside = x >= 0 && y >= 0 && x < w && y < h;
          const i = ((y >> 1) * mw + (x >> 1)) * 4;
          const reach = Math.max(0, Math.min(1, (p * 1.5 - x / w - (1 - y / h) * 0.2) * 5));
          const tone = inside ? (1 - grey[i] / 255) * reach : 0;
          if (tone + jitter <= from) { down = -1; continue; }
          const ink = grey[i] - grey[i + 2] > 60 ? 1 : 0;
          if (down === ink) paths[ink].lineTo(x + nudge, y + nudge); else paths[ink].moveTo(x + nudge, y + nudge);
          down = ink;
        }
      });
    }
    c.lineWidth = 0.85 * s; c.lineJoin = 'round'; c.globalAlpha = 0.9;
    c.strokeStyle = inks.main; c.stroke(paths[0]);
    c.strokeStyle = inks.accent; c.stroke(paths[1]);
    c.globalAlpha = 1;
    if (picture.outline) { c.strokeStyle = inks.main; picture.outline(c, w, h); }
  };
}

// ── What it draws ──────────────────────────────────────────────────

const grey = (v: number) => { const n = Math.round(255 * (1 - v)); return `rgb(${n},${n},${n})`; };

/** The house on a boat, with its door in the second ink. */
function boat(m: Ctx, x: number, y: number, scale: number) {
  m.save(); m.translate(x, y); m.scale(scale, scale);
  m.fillStyle = '#fff'; m.beginPath(); m.moveTo(0, -44); m.lineTo(26, -20); m.lineTo(26, 2); m.lineTo(-26, 2); m.lineTo(-26, -20); m.fill();
  m.fillStyle = grey(0.78); m.beginPath(); m.moveTo(0, -46); m.lineTo(30, -19); m.lineTo(24, -15); m.lineTo(0, -36); m.lineTo(-24, -15); m.lineTo(-30, -19); m.fill();
  m.fillRect(-23, -20, 3.5, 22); m.fillRect(19.5, -20, 3.5, 22);
  m.fillStyle = 'rgb(150,20,0)'; m.fillRect(-6, -18, 12, 20);
  m.fillStyle = grey(0.95); m.beginPath(); m.moveTo(-44, 3); m.lineTo(44, 3); m.quadraticCurveTo(38, 24, 22, 25); m.lineTo(-22, 25); m.quadraticCurveTo(-38, 24, -44, 3); m.fill();
  m.restore();
}

/** London, the river and the house on a boat: the sign-in pages. */
export const SCENE: Picture = {
  ruled: true,
  paint: (m, w, h) => {
    const shore = h * 0.66, q = w / 380, T = 2;
    const sky = m.createLinearGradient(0, 0, 0, shore);
    sky.addColorStop(0, grey(0.24)); sky.addColorStop(0.75, grey(0.03)); sky.addColorStop(1, grey(0));
    m.fillStyle = sky; m.fillRect(0, 0, w, shore);
    m.fillStyle = '#fff'; m.beginPath(); m.arc(300 * q, 48, 22, 0, 7); m.fill();
    // the buildings stand on the shore whatever the height of the picture
    m.save(); m.translate(0, shore - 220); m.scale(q, 1);
    const foot = 220;
    const block = (tone: number, x: number, y: number, wide: number) => { m.fillStyle = grey(tone); m.fillRect(x, y, wide, foot - y); };
    block(0.3, 0, 158, 380); block(0.34, 150, 150, 30); block(0.36, 226, 142, 30); block(0.34, 322, 148, 60);
    block(0.86, 28, 84, 17); m.beginPath(); m.moveTo(26, 84); m.lineTo(36.5, 56); m.lineTo(47, 84); m.fill();
    m.fillStyle = '#fff'; m.beginPath(); m.arc(36.5, 96, 6, 0, 7); m.fill();
    block(0.7, 48, 150, 48);
    m.strokeStyle = grey(0.95); m.lineWidth = 4; m.beginPath(); m.arc(132, 128, 38, 0, 7); m.stroke();
    m.lineWidth = 2.2; m.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + T * 0.12; m.moveTo(132, 128); m.lineTo(132 + 38 * Math.cos(a), 128 + 38 * Math.sin(a)); }
    m.moveTo(132, 128); m.lineTo(114, foot); m.moveTo(132, 128); m.lineTo(150, foot); m.stroke();
    block(0.72, 186, 152, 48); m.beginPath(); m.arc(210, 152, 20, 3.14, 6.29); m.fill(); m.fillRect(208, 122, 4, 12);
    m.fillStyle = grey(0.8); m.beginPath(); m.moveTo(250, foot); m.quadraticCurveTo(242, 112, 262, 96); m.quadraticCurveTo(282, 112, 274, foot); m.fill();
    m.fillStyle = grey(0.9); m.beginPath(); m.moveTo(292, foot); m.lineTo(308, 72); m.lineTo(324, foot); m.fill();
    block(0.7, 338, 124, 24);
    m.restore();
    m.fillStyle = grey(0.26); m.fillRect(0, shore, w, h - shore);
    for (let k = 0; k < 7; k++) {
      m.strokeStyle = grey(0.45 + k * 0.06); m.lineWidth = 2.4 + k * 0.5; m.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const y = shore + 7 + k * k * 1.1 + k * 8 + Math.sin(x * 0.045 / (1 + k * 0.12) + T * (1 + k * 0.12) + k * 2) * (1.5 + k * 0.7);
        if (x) m.lineTo(x, y); else m.moveTo(x, y);
      }
      m.stroke();
    }
    const scale = Math.max(1.2, Math.min(1.9, h / 250));
    boat(m, w * 0.54, h * 0.735, scale);
    wave(m, w, h * 0.735 + 25 * scale, 0.7, 4);
  },
};

function wave(m: Ctx, w: number, at: number, tone: number, wide: number) {
  m.strokeStyle = grey(tone); m.lineWidth = wide; m.beginPath();
  for (let x = 0; x <= w; x += 6) { const y = at + Math.sin(x * 0.05 + 3) * 3.5; if (x) m.lineTo(x, y); else m.moveTo(x, y); }
  m.stroke();
}

/** The house on a boat by itself: the loading screen and empty pages. */
export const BOAT: Picture = {
  nib: 0.9,
  paint: (m, w, h) => {
    const scale = Math.min(w / 124, h / 92);
    boat(m, w / 2, h * 0.58, scale);
    wave(m, w, h * 0.58 + 27 * scale, 0.72, 3.2 * scale);
    wave(m, w * 0.82, h * 0.58 + 34 * scale, 0.45, 2 * scale);
  },
};

const tub = (m: Ctx, w: number, h: number) => { m.beginPath(); m.moveTo(8, 12); m.lineTo(w - 8, 12); m.lineTo(w - 17, h - 6); m.lineTo(17, h - 6); m.closePath(); };

/** How full a bucket is drawn: its share of the fullest one. Anyone at all in it always shows. */
export const bucketLevel = (n: number, most: number) => (n <= 0 || most <= 0 ? 0 : Math.max(0.07, Math.min(1, n / most) * 0.94));

/** A bucket, seen a little from above, filled to `level`, 0 to 1. */
export const bucketPicture = (level: number): Picture => ({
  nib: 0.9,
  paint: (m, w, h) => {
    if (level <= 0) return;
    m.save(); tub(m, w, h); m.clip();
    const y = h - 6 - (h - 20) * level;
    m.fillStyle = grey(0.62); m.beginPath(); m.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) m.lineTo(x, y + Math.sin(x * 0.12 + level * 9) * 2);
    m.lineTo(w, h); m.fill(); m.restore();
  },
  outline: (c, w, h) => {
    c.lineWidth = 1.8; c.lineJoin = 'round';
    tub(c, w, h); c.stroke();
    c.beginPath(); c.ellipse(w / 2, 12, w / 2 - 8, 4, 0, 0, 6.3); c.stroke();
  },
});
