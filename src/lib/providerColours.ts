// A colour for each provider (28 December 2026, his ask: "different providers different colours"), and their offices on the
// map. The colour is kept with the provider (0055), so it never changes with what is shown; until then, or for one saved
// without, Keel gives the next one nobody has, in the order the providers were added.
//
//   colourOf      a provider's colour
//   nextColour    the first colour nobody has, for a new provider
//   lookOf        who a home is from: their key, tag, name and colour (grey when nobody is set)
//   ringOf        a circle of homes from several providers: its ring, split between them
//   barOf         the same as a small bar, under a borough's number
//   officesOf     the offices to put on the map
//
// Pure: no React, no Supabase. The colours are in the same order as supabase/migrations/0055, which fills them in once.

import { placeKey } from './geo';
import { providerFor } from './requests';
import type { Property, Provider } from './types';

export interface ProviderColour { hex: string; name: string }

/** White words read on every one, none is near the black or white of the home picked, and the first eight are told apart by people
 *  who are colour blind too (scripts/test-provider-colours.ts). The last four are for more than eight providers. */
export const PROVIDER_COLOURS: ProviderColour[] = [
  { hex: '#046FC7', name: 'Blue' }, { hex: '#C8368F', name: 'Pink' }, { hex: '#1D8350', name: 'Green' }, { hex: '#8B3E09', name: 'Rust' },
  { hex: '#753597', name: 'Purple' }, { hex: '#344551', name: 'Slate' }, { hex: '#7B50FC', name: 'Violet' }, { hex: '#012ECC', name: 'Deep blue' },
  { hex: '#8E3646', name: 'Wine' }, { hex: '#667815', name: 'Olive' }, { hex: '#0E7F93', name: 'Teal' }, { hex: '#5C3A02', name: 'Brown' },
];
/** Homes with no provider set, and any provider past the last colour. */
export const NO_PROVIDER = '#66707D';

const HEX = /^#[0-9A-F]{6}$/;
export const asColour = (v: string | null | undefined): string | null => { const h = v?.trim().toUpperCase() ?? ''; return HEX.test(h) ? h : null; };

type Coloured = Pick<Provider, 'id' | 'tag' | 'active' | 'colour' | 'created_at'>;

let kept: { from: Coloured[]; map: Map<string, string> } | null = null;
/** Every provider's colour: the one saved, else the next one nobody has. */
function coloursOf(providers: Coloured[]): Map<string, string> {
  if (kept?.from === providers) return kept.map;
  const map = new Map<string, string>();
  for (const p of providers) { const c = asColour(p.colour); if (c) map.set(p.id, c); }
  const spare = PROVIDER_COLOURS.map((c) => c.hex).filter((h) => ![...map.values()].includes(h));
  const waiting = providers.filter((p) => !map.has(p.id))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.created_at.localeCompare(b.created_at) || a.tag.localeCompare(b.tag));
  waiting.forEach((p, i) => map.set(p.id, spare[i] ?? NO_PROVIDER));
  kept = { from: providers, map };
  return map;
}

export const colourOf = (p: Pick<Provider, 'id'>, providers: Coloured[]): string => coloursOf(providers).get(p.id) ?? NO_PROVIDER;

/** For a new provider: the first colour nobody has, or null when all are taken. */
export function nextColour(providers: Coloured[]): string | null {
  const taken = new Set(coloursOf(providers).values());
  return PROVIDER_COLOURS.find((c) => !taken.has(c.hex))?.hex ?? null;
}

/** Who already has a colour, so nobody is given the same by accident. */
export const whoHas = (hex: string, providers: Coloured[], notId?: string) => providers.find((p) => p.id !== notId && colourOf(p, providers) === hex) ?? null;

export interface Look { key: string; tag: string; name: string; hex: string }
export const NOBODY: Look = { key: 'none', tag: 'No provider', name: 'No provider set', hex: NO_PROVIDER };

/** Who a home is from, as the map and the cards show it. */
export function lookOf(p: Pick<Property, 'provider_id' | 'source_tag'>, providers: Provider[]): Look {
  const who = providerFor(p, providers);
  return who ? lookOfProvider(who, providers) : NOBODY;
}
export const lookOfProvider = (p: Provider, providers: Provider[]): Look => ({ key: p.id, tag: p.tag, name: p.name || p.tag, hex: colourOf(p, providers) });

export interface Share extends Look { n: number }
/** How many homes are from each provider, the most first; nobody set comes last. */
export function sharesOf(looks: Look[]): Share[] {
  const by = new Map<string, Share>();
  for (const l of looks) { const s = by.get(l.key); if (s) s.n += 1; else by.set(l.key, { ...l, n: 1 }); }
  return [...by.values()].sort((a, b) => Number(a.key === 'none') - Number(b.key === 'none') || b.n - a.n || a.tag.localeCompare(b.tag));
}

/** Sizes for each share that add up to `whole`, none smaller than `least`, so one home in fifty can still be seen. */
export function slices(shares: Array<{ n: number }>, whole: number, least: number): number[] {
  const total = shares.reduce((s, x) => s + x.n, 0);
  const floor = Math.min(least, whole / shares.length);
  const small = shares.map((x) => (x.n / total) * whole < floor);
  const left = whole - small.filter(Boolean).length * floor;
  const big = shares.reduce((s, x, i) => s + (small[i] ? 0 : x.n), 0);
  const out = shares.map((x, i) => (small[i] ? floor : (x.n / big) * left));
  // taking room for the small ones can make the next smallest too small: share evenly out from the biggest
  for (let i = out.length - 1; i >= 0; i--) {
    const short = floor - out[i];
    if (short <= 0) continue;
    const most = out.indexOf(Math.max(...out));
    out[i] += short; out[most] -= short;
  }
  return out;
}

/** Always the same way round, so the same provider starts in the same place in every circle. */
const place = (hex: string) => { const i = PROVIDER_COLOURS.findIndex((c) => c.hex === hex); return i < 0 ? 99 : i; };
const steady = <T extends { hex: string }>(shares: T[]) => [...shares].sort((a, b) => place(a.hex) - place(b.hex));

const GAP = 7; // degrees of white between two colours in a ring
/** A ring's colours round a circle, as CSS: each provider's share, a sliver of white between. */
export function ringOf(shares: Array<{ hex: string; n: number }>): string {
  if (shares.length === 1) return shares[0].hex;
  const list = steady(shares), sizes = slices(list, 360, 26);
  let at = 0;
  const stops = list.flatMap((s, i) => {
    const from = at, to = at + sizes[i];
    at = to;
    return [`${s.hex} ${from.toFixed(1)}deg ${(to - GAP).toFixed(1)}deg`, `#FFFFFF ${(to - GAP).toFixed(1)}deg ${to.toFixed(1)}deg`];
  });
  return `conic-gradient(${stops.join(', ')})`;
}

/** The same shares as a bar `w` pixels wide, as CSS. */
export function barOf(shares: Array<{ hex: string; n: number }>, w: number): string {
  if (shares.length === 1) return shares[0].hex;
  const list = steady(shares), sizes = slices(list, w, 3);
  let at = 0;
  return `linear-gradient(90deg, ${list.map((s, i) => { const from = at; at += sizes[i]; return `${s.hex} ${from.toFixed(1)}px ${at.toFixed(1)}px`; }).join(', ')})`;
}

// ── Offices ────────────────────────────────────────────────────────

export interface Office { provider: Provider; look: Look; address: string; place: string }

/** The offices to put on the map: providers switched on whose office has a postcode (in its own box, or in the address). */
export function officesOf(providers: Provider[]): Office[] {
  return providers.filter((p) => p.active).flatMap((p) => {
    const address = p.office_address?.trim() ?? '', postcode = p.office_postcode?.trim() ?? '';
    const place = placeKey({ postcode: postcode || null, address_line: address });
    // a district alone ("N15") would put the office in the wrong street
    if (!place?.includes(' ')) return [];
    return [{ provider: p, look: lookOfProvider(p, providers), address: officeWords(p), place }];
  });
}

/** An office's address in one line, its postcode once. */
export function officeWords(p: Pick<Provider, 'office_address' | 'office_postcode'>): string {
  const address = p.office_address?.trim().replace(/\s*\n\s*/g, ', ') ?? '', postcode = p.office_postcode?.trim().toUpperCase() ?? '';
  const bare = (s: string) => s.toUpperCase().replace(/\s+/g, '');
  return !postcode || bare(address).includes(bare(postcode)) ? address : [address, postcode].filter(Boolean).join(', ');
}
