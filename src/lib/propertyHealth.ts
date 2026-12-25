// What is wrong or missing on the available homes (December 2026, DATA-1, PROP-1, PROP-4): each problem is one test, used
// both for the count on Data health and for the list it opens on Properties (?fix=provider), so the two always agree.
// Pure: no React, no Supabase.

import type { Deal, Property, Provider } from './types';
import { providerFor } from './requests';
import { typeOf } from './propertyMatch';
import { lhaAreaFor, lhaCheck } from './lha';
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

export type PropertyFix = 'provider' | 'type' | 'rent' | 'area' | 'stale' | 'long' | 'status';
export const PROPERTY_FIXES: ReadonlyArray<{ key: PropertyFix; label: string; why: string }> = [
  { key: 'status', label: 'Status does not fit its clients', why: 'An accepted offer, a move-in or no offer at all: the status says something else' },
  { key: 'long', label: 'Not confirmed for a long time', why: 'Ask the supplier, or take it off' },
  { key: 'stale', label: 'Due a check with the supplier', why: 'Nobody has confirmed it for over a week' },
  { key: 'provider', label: 'No provider set', why: 'Requests, fees and rechecks need to know whose it is' },
  { key: 'type', label: 'Type not stated', why: 'Its size sets the LHA and who it suits' },
  { key: 'rent', label: 'Rent not known', why: 'It cannot be matched or sent without a monthly figure' },
  { key: 'area', label: 'LHA area not known', why: 'Matching cannot tell whether the rent is covered' },
];

/** The available homes with one problem (status looks at homes under offer too). */
export function homesToFix(key: PropertyFix, properties: Property[], x: { providers: Provider[]; deals: Deal[]; today?: string }): Property[] {
  if (key === 'status') return statusClashes(properties, x.deals).map((c) => c.property);
  const test: Record<Exclude<PropertyFix, 'status'>, (p: Property) => boolean> = {
    provider: (p) => !providerFor(p, x.providers),
    type: (p) => typeOf(p) === 'unknown',
    rent: (p) => p.rent_pcm == null && lhaCheck(p)?.rent == null,
    area: (p) => !lhaAreaFor(p),
    stale: (p) => availabilityOf(p, x.today) === 'check',
    long: (p) => availabilityOf(p, x.today) === 'long',
  };
  return properties.filter((p) => p.status === 'void' && test[key](p));
}

export const clashWords = (c: StatusClash) => `${shortAddress(c.property.address_line)}: ${c.why.charAt(0).toLowerCase()}${c.why.slice(1)}`;
