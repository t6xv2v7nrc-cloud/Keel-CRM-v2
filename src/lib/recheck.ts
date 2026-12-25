// Homes nobody has confirmed as free for over a week, gathered by supplier (December 2026): one message asks a supplier
// about all of theirs at once, and their answer is ticked off in one go. Nothing about any client is in the message.

import type { Property, Provider } from './types';
import { staleAvailability } from './matchRules';
import { providerFor } from './requests';
import { todayIso } from './calls';
import { money } from './format';
import { activeSettings } from './settings';

export type Availability = 'confirmed' | 'check' | 'long';

export interface RecheckGroup {
  /** the supplier's id, or 'none' */
  key: string;
  provider: Provider | null;
  name: string;
  homes: Property[];
  /** how long since the longest-waiting one was confirmed (or added) */
  oldestDays: number;
  /** all of theirs that are available, and how many were confirmed in the last 7 days */
  available: number;
  fresh: number;
  /** days since anyone last confirmed one of theirs; null when nobody has */
  lastConfirmed: number | null;
}

export const daysSinceConfirmed = (p: Pick<Property, 'availability_confirmed_at' | 'created_at'>, today = todayIso()) => {
  const since = p.availability_confirmed_at ?? p.created_at;
  return since ? Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${since.slice(0, 10)}T12:00:00Z`)) / 86_400_000)) : 0;
};

/** Confirmed in the last 7 days, due a check, or unconfirmed for longer than Team settings allow (30 days as standard). */
export function availabilityOf(p: Property, today = todayIso()): Availability {
  if (!staleAvailability(p, today)) return 'confirmed';
  const long = activeSettings().availability.longDays;
  return long > 0 && daysSinceConfirmed(p, today) > long ? 'long' : 'check';
}

/** "12 of 30 confirmed this week (40%), last on Tuesday": how fresh a supplier's homes are. */
export const freshWords = (g: Pick<RecheckGroup, 'available' | 'fresh' | 'lastConfirmed'>) =>
  `${g.fresh} of ${g.available} confirmed this week (${Math.round((g.fresh / Math.max(1, g.available)) * 100)}%)${g.lastConfirmed === null ? ', none ever confirmed' : g.fresh ? '' : `, last ${g.lastConfirmed} days ago`}`;

/** Available homes last confirmed over 7 days ago, by supplier: the supplier with the most first. */
export function recheckGroups(properties: Property[], providers: Provider[], today = todayIso()): RecheckGroup[] {
  const groups = new Map<string, RecheckGroup>();
  for (const p of properties) {
    if (p.status !== 'void') continue;
    const provider = providerFor(p, providers);
    const key = provider?.id ?? 'none';
    const g = groups.get(key) ?? { key, provider, name: provider ? provider.name || provider.tag : 'No supplier set', homes: [], oldestDays: 0, available: 0, fresh: 0, lastConfirmed: null };
    groups.set(key, g);
    g.available += 1;
    if (p.availability_confirmed_at) g.lastConfirmed = Math.min(g.lastConfirmed ?? Infinity, daysSinceConfirmed(p, today));
    if (!staleAvailability(p, today)) { g.fresh += 1; continue; }
    g.homes.push(p);
    g.oldestDays = Math.max(g.oldestDays, daysSinceConfirmed(p, today));
  }
  for (const g of groups.values()) g.homes.sort((a, b) => daysSinceConfirmed(b, today) - daysSinceConfirmed(a, today) || a.address_line.localeCompare(b.address_line));
  return [...groups.values()].filter((g) => g.homes.length > 0).sort((a, b) => Number(a.key === 'none') - Number(b.key === 'none') || b.homes.length - a.homes.length);
}

/** "Salam [first name], could you let me know which of these are still available?" with each home and its rent. */
export function recheckMessage(g: Pick<RecheckGroup, 'provider' | 'homes'>, myName: string | null): string {
  const hello = g.provider ? `Salam ${g.provider.contact_first_name?.trim() || g.provider.name}` : 'Hello';
  const one = g.homes.length === 1;
  return [
    `${hello}, could you let me know ${one ? 'if this one is' : 'which of these are'} still available?`,
    '',
    ...g.homes.map((p) => `${p.address_line}${p.postcode && !p.address_line.toUpperCase().includes(p.postcode.toUpperCase()) ? ` ${p.postcode}` : ''}${p.rent_pcm ? `, ${money(p.rent_pcm)}` : ''}`),
    '',
    one ? 'Thanks' : 'If any have gone, just send me those and I will take them off.',
    ...(myName ? [myName] : []),
  ].join('\n');
}
