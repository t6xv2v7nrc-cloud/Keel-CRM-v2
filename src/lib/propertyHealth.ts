// What is wrong or missing on the available homes (December 2026, DATA-1, PROP-1, PROP-4): each problem is one test, used
// both for the count on Data health and for the list it opens on Properties (?fix=provider), so the two always agree.
// Pure: no React, no Supabase.

import type { Deal, Property, Provider } from './types';
import { providerFor } from './requests';
import { accessOf, typeOf } from './propertyMatch';
import { hasMedia } from './matchRules';
import { areaDoubt, lhaAreaFor, lhaCheck, sectorOf } from './lha';
import type { AreaDoubt } from './lha';
import { availabilityOf } from './recheck';
import { shortAddress } from './progress';

export interface StatusClash { property: Property; to: Property['status']; why: string }

const at = (d: Deal, p: Property) => (d.property_id ? d.property_id === p.id : d.address.trim().toLowerCase() === p.address_line.trim().toLowerCase());

/** Homes whose status does not fit the clients going for them: an accepted offer on one still available, a client moved in
 *  to one still being offered, or under offer with nobody's offer on it. Nothing is changed by itself. */
export function statusClashes(properties: Property[], deals: Deal[]): StatusClash[] {
  const out: StatusClash[] = [];
  for (const p of properties) {
    if (p.status !== 'void' && p.status !== 'under_offer') continue;
    const here = deals.filter((d) => at(d, p));
    // free again since: someone confirmed it after they moved in
    const housed = here.find((d) => d.status === 'moved_in' && !((p.availability_confirmed_at ?? '').slice(0, 10) > (d.move_in_on ?? d.updated_at).slice(0, 10)));
    if (housed) { out.push({ property: p, to: 'let', why: 'A client has moved in' }); continue; }
    const offer = here.some((d) => d.status === 'accepted');
    if (p.status === 'void' && offer) out.push({ property: p, to: 'under_offer', why: 'A client\'s offer has been accepted' });
    if (p.status === 'under_offer' && !here.some((d) => d.status === 'accepted' || d.status === 'offered')) out.push({ property: p, to: 'void', why: 'Under offer, but no client has an offer on it' });
  }
  return out;
}

export type PropertyFix = 'provider' | 'type' | 'rent' | 'area' | 'doubt' | 'stale' | 'long' | 'status';
export const PROPERTY_FIXES: ReadonlyArray<{ key: PropertyFix; label: string; why: string }> = [
  { key: 'status', label: 'Status does not fit its clients', why: 'An accepted offer, a move-in or no offer at all: the status says something else' },
  { key: 'long', label: 'Not confirmed for a long time', why: 'Ask the supplier, or take it off' },
  { key: 'stale', label: 'Due a check with the supplier', why: 'Nobody has confirmed it for over a week' },
  { key: 'provider', label: 'No provider set', why: 'Requests, fees and rechecks need to know whose it is' },
  { key: 'type', label: 'Type not stated', why: 'Its size sets the LHA and who it suits' },
  { key: 'rent', label: 'Rent not known', why: 'It cannot be matched or sent without a monthly figure' },
  { key: 'area', label: 'LHA area not known', why: 'Matching cannot tell whether the rent is covered' },
  { key: 'doubt', label: 'LHA area not certain', why: 'It decides their LHA, so who the home is offered to' },
];

/** The available homes with one problem (status looks at homes under offer too). */
export function homesToFix(key: PropertyFix, properties: Property[], x: { providers: Provider[]; deals: Deal[]; today?: string }): Property[] {
  if (key === 'status') return statusClashes(properties, x.deals).map((c) => c.property);
  const test: Record<Exclude<PropertyFix, 'status'>, (p: Property) => boolean> = {
    provider: (p) => !providerFor(p, x.providers),
    type: (p) => typeOf(p) === 'unknown',
    rent: (p) => p.rent_pcm == null && lhaCheck(p)?.rent == null,
    area: (p) => !lhaAreaFor(p),
    doubt: (p) => lhaAreaFor(p) !== null && areaDoubt(p) !== null,
    stale: (p) => availabilityOf(p, x.today) === 'check',
    long: (p) => availabilityOf(p, x.today) === 'long',
  };
  return properties.filter((p) => p.status === 'void' && test[key](p));
}

export interface AreaToCheck { homes: Property[]; doubt: AreaDoubt }
/** The available homes whose LHA area nobody is sure of, those at one postcode together, as they are in the same area: the
 *  ones marked as a question first, then Keel's guesses, then the ones with nothing to go by. Every home that is on
 *  Data health as "LHA area not certain" or "not known" is here. */
export function areasToCheck(properties: Property[]): AreaToCheck[] {
  const by = new Map<string, AreaToCheck>();
  for (const p of properties) {
    const doubt = p.status === 'void' ? areaDoubt(p) : null;
    if (!doubt) continue;
    const code = (p.postcode ?? '').toUpperCase().replace(/\s+/g, '');
    const k = code.length > 4 ? `${code}|${doubt.options.join('|')}` : p.id;
    const g = by.get(k);
    if (g) g.homes.push(p); else by.set(k, { homes: [p], doubt });
  }
  const rank = { open: 0, guess: 1, missing: 2 };
  return [...by.values()].sort((x, y) => rank[x.doubt.kind] - rank[y.doubt.kind] || x.homes[0].address_line.localeCompare(y.homes[0].address_line));
}

/** Homes whose LHA area someone set by hand, but another available home in the same postcode sector ("NW10 6") is set to a
 *  different one. Both can be right, as an area's edge can cross a sector: it asks someone to look. */
export function areasDisagree(properties: Property[]): Array<{ property: Property; options: string[] }> {
  const by = new Map<string, Array<{ p: Property; brma: string }>>();
  for (const p of properties) {
    if (p.status !== 'void') continue;
    const a = lhaAreaFor(p), sector = sectorOf(p.postcode ?? '') ?? sectorOf(p.address_line);
    if (a?.how === 'set' && sector) by.set(sector, [...(by.get(sector) ?? []), { p, brma: a.brma }]);
  }
  return [...by.values()].flatMap((l) => {
    const options = [...new Set(l.map((x) => x.brma))];
    return options.length > 1 ? l.map((x) => ({ property: x.p, options })) : [];
  });
}

// ── More about the available homes (31 December 2026) ───────────────

const free = (properties: Property[]) => properties.filter((p) => p.status === 'void');
/** Nobody has set what kind of kitchen it has: own, shared, or a room in a shared house. */
export const noKitchen = (properties: Property[]) => free(properties).filter((p) => !p.accommodation_type);
/** Nobody has said which floor it is on, or that there is a lift: someone who cannot do stairs has to ask first. */
export const noFloor = (properties: Property[]) => free(properties).filter((p) => accessOf(p) === 'unknown');
export const noMedia = (properties: Property[]) => free(properties).filter((p) => !hasMedia(p));

const flat = (s: string) => s.toLowerCase().replace(/\b(?:london|the)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
/** Whether an address has a door number: a street and a postcode alone could be two different homes. */
export const hasNumber = (p: Pick<Property, 'address_line'>) => /\d/.test(p.address_line.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*(?:\d[A-Z]{2})?\b/gi, ''));
/** The same address on two available homes: the same flat, not two flats in one building. */
export function sameAddress(properties: Property[]): Property[][] {
  const by = new Map<string, Property[]>();
  for (const p of free(properties)) {
    const code = (p.postcode ?? '').replace(/\s+/g, '').toLowerCase();
    const line = flat(p.address_line);
    const k = code && !line.includes(code) ? line + code : line;
    by.set(k, [...(by.get(k) ?? []), p]);
  }
  return [...by.values()].filter((l) => l.length > 1);
}

export interface OddRent { property: Property; rent: number; usual: number; high: boolean }
/** Rents far away from others of the same type in the same LHA area: more than 1.6 times the middle one, or under 0.6 of
 *  it, with at least 3 others to go by. With fewer, the middle of that type everywhere, and only if it is double or half. */
export function oddRents(properties: Property[]): OddRent[] {
  const homes = free(properties).flatMap((p) => {
    const rent = p.rent_pcm ?? lhaCheck(p)?.rent ?? null, type = typeOf(p);
    return rent == null || type === 'unknown' ? [] : [{ p, rent: Number(rent), type, area: lhaAreaFor(p)?.brma ?? null }];
  });
  const middle = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  return homes.flatMap((h) => {
    const others = homes.filter((o) => o !== h && o.type === h.type);
    const near = others.filter((o) => o.area && o.area === h.area);
    const local = near.length >= 3, group = local ? near : others;
    if (group.length < 3) return [];
    const usual = middle(group.map((o) => o.rent)), times = h.rent / usual;
    const high = times > (local ? 1.6 : 2), low = times < (local ? 0.6 : 0.5);
    return high || low ? [{ property: h.p, rent: h.rent, usual, high }] : [];
  });
}

export const clashWords = (c: StatusClash) => `${shortAddress(c.property.address_line)}: ${c.why.charAt(0).toLowerCase()}${c.why.slice(1)}`;
