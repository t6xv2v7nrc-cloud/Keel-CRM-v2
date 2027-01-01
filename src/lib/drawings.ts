// The ballpoint drawings for the pen moments (moments.ts), from the demo Ridwan approved: each line is drawn once, as two slightly
// offset strokes, in the order a hand would draw them. Only the lines are here; components/ui/Drawing.tsx puts them on the page.
// All fit a box of 160 by 120.
import type { Moment } from './moments';

export type DrawInk = 'action' | 'good' | 'text';
export interface Stroke { d: string; ink: DrawInk; /** seconds in, and how long the hand takes */ at: number; takes: number; width: number }
export type Part =
  | ({ kind: 'line' } & Stroke)
  /** the red circle for something new, as on the tabs */
  | { kind: 'new'; x: number; y: number; at: number }
  /** the arm that waves, and the boat that sails in */
  | { kind: 'wave' | 'sail'; at: number; lines: Stroke[] };

const pen = (d: string, ink: DrawInk, at: number, takes: number, width = 1.7): Part => ({ kind: 'line', d, ink, at, takes, width });
const only = (parts: Part[]): Stroke[] => parts.filter((p): p is Extract<Part, { kind: 'line' }> => p.kind === 'line');
/** shading: short slanted strokes side by side */
const hatch = (x: number, y: number, w: number, h: number, n: number, ink: DrawInk, at: number): Part[] => Array.from({ length: n }, (_, i) => {
  const a = x + (w * i) / n;
  return pen(`M${a.toFixed(1)} ${y + h} L${(a + (w / n) * 1.3).toFixed(1)} ${y}`, ink, at + i * 0.045, 0.1, 1);
});

export const DRAWINGS: Readonly<Record<Moment, readonly Part[]>> = {
  paid: [
    pen('M22 36 C60 33 100 35 138 34 C139 50 138 68 139 84 C100 86 60 84 22 86 C21 68 23 50 22 36', 'action', 0, 0.5),
    ...hatch(28, 40, 26, 40, 8, 'action', 0.35), ...hatch(108, 40, 26, 40, 8, 'action', 0.45),
    pen('M91 50 C87 41 75 42 74 52 C73 61 77 66 70 76 C78 72 84 79 93 74 M67 62 L85 62', 'action', 0.5, 0.35, 2.4),
    pen('M84 22 C132 16 156 38 150 62 C143 96 98 106 60 101 C22 96 4 78 11 54 C18 28 54 18 102 23', 'good', 0.8, 0.45, 2.4),
    pen('M104 92 L115 106 L146 70', 'good', 1.2, 0.25, 4),
  ],
  client: [
    pen('M80 24 C96 23 102 36 99 48 C96 60 84 64 74 60 C62 55 60 38 67 30 C71 26 76 24 84 26', 'action', 0, 0.5),
    pen('M40 106 C42 84 58 72 80 72 C102 72 116 82 120 106', 'action', 0.5, 0.5),
    pen('M74 40 L74.5 42 M87 39 L87.5 41', 'text', 1, 0.15, 2.4), pen('M73 49 C77 55 85 55 89 48', 'text', 1.15, 0.25),
    ...hatch(52, 84, 54, 20, 13, 'action', 1.2),
    { kind: 'wave', at: 2.3, lines: only([pen('M118 92 C130 84 134 70 132 56 M132 56 L126 47 M132 56 L133 44 M132 56 L140 48', 'action', 1.8, 0.4)]) },
    { kind: 'new', x: 112, y: 24, at: 2.1 },
  ],
  reply: [
    pen('M26 34 C60 30 104 31 134 34 C138 50 138 66 134 80 C110 83 88 82 70 82 L52 100 L54 82 C44 82 34 82 27 80 C23 64 23 50 26 34', 'action', 0, 0.8),
    pen('M42 48 C52 44 58 53 68 48 C78 43 86 53 96 48 C104 44 110 50 118 47', 'text', 0.85, 0.45),
    pen('M42 64 C52 60 58 69 68 64 C76 60 82 66 90 63', 'text', 1.3, 0.35),
    { kind: 'new', x: 132, y: 32, at: 1.75 },
  ],
  viewing: [
    pen('M34 30 L128 29 L127 104 L33 105 Z', 'action', 0, 0.7), pen('M34 47 L128 46', 'action', 0.7, 0.2), pen('M52 22 L52 36 M110 21 L110 36', 'text', 0.9, 0.25, 2.6),
    pen('M46 60 L54 60 M66 60 L74 60 M86 60 L94 60 M106 60 L114 60 M46 76 L54 76 M66 76 L74 76 M86 76 L94 76 M106 76 L114 76 M46 92 L54 92 M66 92 L74 92', 'action', 1.15, 0.5, 3),
    pen('M90 64 C102 62 108 72 103 82 C98 91 82 90 78 80 C74 70 82 62 96 65', 'good', 1.75, 0.5, 2.6),
  ],
  moved: [
    pen('M34 60 L80 22 L128 61', 'action', 0, 0.45, 2), pen('M46 53 L46 104 L116 104 L116 53', 'action', 0.45, 0.5), pen('M72 104 L72 76 L90 76 L90 104', 'action', 0.95, 0.35),
    pen('M54 62 L66 62 L66 73 L54 73 Z M97 62 L109 62 L109 73 L97 73 Z', 'action', 1.3, 0.4),
    ...hatch(55, 63, 10, 9, 4, 'good', 1.75), ...hatch(98, 63, 10, 9, 4, 'good', 1.95), ...hatch(73, 78, 16, 25, 6, 'good', 2.1),
    pen('M104 40 L104 26 L113 26 L113 48', 'action', 1.6, 0.3), pen('M108 20 C102 15 114 13 108 8 C105 5 110 3 111 2', 'text', 2.4, 0.6, 1.3),
  ],
  done: [
    { kind: 'sail', at: 1.5, lines: only([
      pen('M48 82 C60 84 100 84 114 82 C110 94 104 99 98 99 L64 99 C57 98 51 92 48 82', 'action', 0, 0.6, 2), pen('M62 82 L62 58 L98 58 L98 82', 'action', 0.6, 0.35),
      pen('M56 60 L80 38 L105 60', 'action', 0.95, 0.3, 2), pen('M76 82 L76 68 L85 68 L85 82', 'action', 1.2, 0.2), ...hatch(56, 86, 50, 10, 13, 'action', 1.3),
    ]) },
    pen('M10 104 C20 97 28 110 38 103 C48 97 56 110 66 103 C76 97 84 110 94 103 C104 97 112 110 122 103 C132 97 140 109 150 103', 'action', 0.2, 1, 1.5),
    pen('M120 30 L127 38 L143 18', 'good', 3.3, 0.35, 3.6),
  ],
};
