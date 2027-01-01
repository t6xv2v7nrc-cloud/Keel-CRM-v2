// Colours each person gives their own clients on the Pipeline (personal setting `clientColours`, no migration), what
// they call each colour (`colourNames`), and the strip down the side of every row (`pipelineShading`): how hot the
// referral is (triage), or how new it is (when it was received).
//
// Pure: no React, no Supabase. The marks are solid colours from the tokens, so they suit light and dark.

export interface ClientColour { key: string; name: string; hex: string }

/** The palette, clear on white and on navy. Red (asked for in December 2026) is a bright red, well apart from the darker brick
 *  red the app keeps for delete and errors. */
export const CLIENT_COLOURS: ClientColour[] = [
  { key: 'blue', name: 'Blue', hex: '#1d60d9' },
  { key: 'sky', name: 'Sky', hex: '#3d9be9' },
  { key: 'teal', name: 'Teal', hex: '#119c94' },
  { key: 'green', name: 'Green', hex: '#2f9e4f' },
  { key: 'gold', name: 'Gold', hex: '#d9a227' },
  { key: 'orange', name: 'Orange', hex: '#e8772e' },
  { key: 'red', name: 'Red', hex: '#e03b3b' },
  { key: 'pink', name: 'Pink', hex: '#d64b93' },
  { key: 'purple', name: 'Purple', hex: '#7b52d6' },
];

const HEX = /^#[0-9a-f]{6}$/i;

/** A palette key or a colour of their own ("#rrggbb") as its hex; anything else is no colour. */
export function colourHex(key: string | null | undefined): string | null {
  if (!key) return null;
  const known = CLIENT_COLOURS.find((c) => c.key === key);
  if (known) return known.hex;
  return HEX.test(key) ? key.toLowerCase() : null;
}

/** A colour key as stored: a palette key, or a hex in lower case; null when it is not a colour. */
export function colourKey(value: string | null | undefined): string | null {
  if (!value) return null;
  if (CLIENT_COLOURS.some((c) => c.key === value)) return value;
  return HEX.test(value) ? value.toLowerCase() : null;
}

/** What this person called a colour, else the palette's name, else "Your colour". */
export function colourName(key: string, names: Record<string, string> = {}): string {
  const own = names[key]?.trim();
  if (own) return own;
  return CLIENT_COLOURS.find((c) => c.key === key)?.name ?? 'Your colour';
}

export interface ColourInUse { key: string; hex: string; name: string; count: number }

/** The colours given to these clients, with how many have each: palette order first, then their own colours. */
export function coloursInUse(colours: Record<string, string>, ids: Iterable<string>, names: Record<string, string> = {}): ColourInUse[] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const k = colourKey(colours[id]);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const order = (k: string) => { const i = CLIENT_COLOURS.findIndex((c) => c.key === k); return i < 0 ? CLIENT_COLOURS.length : i; };
  return [...counts.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([key, count]) => ({ key, hex: colourHex(key)!, name: colourName(key, names), count }));
}

/** The colour behind a client's initials: a soft tint of their colour. */
export const tintOf = (hex: string, pct = 22) => `color-mix(in srgb, ${hex} ${pct}%, var(--card))`;

// ── Shading ─────────────────────────────────────────────────────────

export type Shading = 'heat' | 'age' | 'off';
export const SHADING_WORDS: Record<Shading, string> = { heat: 'How hot', age: 'How new', off: 'No shading' };
export const shadingOf = (v: unknown): Shading => (v === 'age' || v === 'off' ? v : 'heat');

export interface ShadeInput {
  /** triage priority, when the client is still being housed */
  priority?: 'hot' | 'warm' | 'cool' | 'parked' | null;
  /** triage score, 0 to 100 */
  score?: number | null;
  late?: boolean;
  /** days since the referral was received */
  ageDays?: number | null;
  /** older than this is an old referral (Team settings `staleReferralDays`, 60); 0 turns it off */
  staleDays?: number;
}

export interface Shade { token: 'hot' | 'warm' | 'new' | 'old'; strength: number }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The mark a row carries: the text colour for hot or late, slate for the rest, grey for an old referral, and how strong (0 to 100). */
export function shadeFor(mode: Shading, w: ShadeInput): Shade | null {
  if (mode === 'off') return null;
  if (mode === 'heat') {
    if (!w.priority || w.priority === 'parked') return null;
    if (w.late || w.priority === 'hot') return { token: 'hot', strength: 100 };
    if (w.priority === 'warm') return { token: 'warm', strength: Math.round(55 + 45 * (clamp(w.score ?? 0, 0, 100) / 100)) };
    return { token: 'warm', strength: 30 }; // cool
  }
  const days = w.ageDays;
  if (days === null || days === undefined || days < 0) return null;
  const stale = w.staleDays ?? 60;
  if (stale > 0 && days > stale) return { token: 'old', strength: 100 };
  if (days <= 2) return { token: 'new', strength: 100 };
  if (days >= 30) return null;
  // paler over the first month
  return { token: 'new', strength: Math.round(30 + 70 * (1 - (days - 2) / 28)) };
}

/** The mark's colour, one solid value, or undefined for none. */
export function shadeColour(w: Shade | null): string | undefined {
  if (!w) return undefined;
  if (w.token === 'hot') return 'var(--text)';
  if (w.token === 'old') return 'var(--chart-none)';
  return w.strength >= 100 ? 'var(--chart)' : `color-mix(in srgb, var(--chart) ${w.strength}%, var(--card))`;
}
