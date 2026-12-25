// The figures at the top of every page, worked out in one place so they always add up (December 2026).
//
// Clients: every one is in exactly one group.
//   Active   lead, referred, viewing or offer, and not on ice
//   On ice   the same stages, paused
//   Housed   placed, or one of the old fee stages (Fee invoiced, Fee paid)
//   Lost     lost
//   Active + On ice + Housed + Lost = All, and the stage figures count only clients who are not on ice.
// Properties: available, under offer, let and withdrawn add up to All. `websiteReason` says why an available home is not
// on keellettings.com; it mirrors the database function website_homes(), which decides what the website is given.
//
// Pure: no React, no Supabase. scripts/test-counts.ts checks the sums hold for any set of clients.

import { isHoused, isIced, stillToHouse } from './search';
import type { ApplicantStage } from '../types/extraction';
import type { Applicant, Property } from './types';

export type Bucket = 'active' | 'iced' | 'housed' | 'lost';
type Staged = Pick<Applicant, 'stage' | 'iced_at' | 'iced_until'>;

/** The one group a client is in. */
export function bucketOf(a: Staged, now = new Date()): Bucket {
  if (isHoused(a)) return 'housed';
  if (!stillToHouse(a)) return 'lost';
  return isIced(a, now) ? 'iced' : 'active';
}

export interface ClientCounts extends Record<Bucket, number> {
  all: number;
  /** by stage, without clients on ice */
  stage: Partial<Record<ApplicantStage, number>>;
}

export function clientCounts(clients: Staged[], now = new Date()): ClientCounts {
  const c: ClientCounts = { active: 0, iced: 0, housed: 0, lost: 0, all: clients.length, stage: {} };
  for (const a of clients) {
    const b = bucketOf(a, now);
    c[b] += 1;
    if (b !== 'iced') c.stage[a.stage] = (c.stage[a.stage] ?? 0) + 1;
  }
  return c;
}

/** "152 active, 3 on ice, 13 housed, 367 lost": the groups that have anyone, in the order they add up. */
export const countWords = (c: ClientCounts) => ([['active', 'active'], ['iced', 'on ice'], ['housed', 'housed'], ['lost', 'lost']] as const)
  .filter(([k]) => c[k] > 0).map(([k, words]) => `${c[k]} ${words}`).join(', ');

export interface PropertyCounts { available: number; under_offer: number; let: number; withdrawn: number; all: number }

export function propertyCounts(properties: Array<Pick<Property, 'status'>>): PropertyCounts {
  const n = (s: Property['status']) => properties.filter((p) => p.status === s).length;
  return { available: n('void'), under_offer: n('under_offer'), let: n('let'), withdrawn: n('withdrawn'), all: properties.length };
}

/** How long the website goes on showing a home after a supplier last confirmed it (website_homes, in the database). */
export const WEBSITE_DAYS = 30;

/** Why an available home is not on the website, or null when it is. One reason each: the first that applies. */
export function websiteReason(p: Property, now = new Date()): string | null {
  if (p.status !== 'void') return 'Not available';
  if (p.not_ready_at) return 'Marked not ready';
  if (/safeguarding: *do not place/i.test(p.notes ?? '')) return 'Safeguarding note: do not place';
  if (!p.borough?.trim()) return 'No borough set';
  if (!p.availability_confirmed_at) return 'Never confirmed as available';
  if (Date.parse(p.availability_confirmed_at) <= now.getTime() - WEBSITE_DAYS * 86_400_000) return `Not confirmed for ${WEBSITE_DAYS} days`;
  return null;
}

/** The available homes on the website, and the rest grouped by why not (the most common reason first). */
export function websiteHomes(properties: Property[], now = new Date()): { on: Property[]; off: Array<{ reason: string; homes: Property[] }> } {
  const on: Property[] = [];
  const off = new Map<string, Property[]>();
  for (const p of properties) {
    if (p.status !== 'void') continue;
    const why = websiteReason(p, now);
    if (why) off.set(why, [...(off.get(why) ?? []), p]); else on.push(p);
  }
  return { on, off: [...off.entries()].map(([reason, homes]) => ({ reason, homes })).sort((a, b) => b.homes.length - a.homes.length) };
}
