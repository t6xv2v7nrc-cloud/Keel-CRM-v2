// Starting a client from the Bin (December 2026, the owner's ask): "Client arrives in the Bin, I start the process:
// fill in the details, then recommend the properties they qualify for, or a rejection message or email."
//
//   asClient      what is on the card as a client, before anyone is saved, so matching and triage can read it
//   questionsOf   the questions that decide the homes they get, each answered or not (clientProfile.ts `matchingGaps`)
//   STEPS         the three steps, and what the middle one is called when Keel cannot help
//
// Pure: no React, no Supabase.

import type { ExtractedApplicant } from '../types/extraction';
import type { Applicant } from './types';
import { matchingGaps, rateOf } from './clientProfile';
import { benefitCapOf, sharedRateExempt } from './search';

/** Someone still in the Bin, as they would be once saved: what the card says, nothing else. */
export function asClient(x: ExtractedApplicant, receivedAt: string, id = 'bin-preview'): Applicant {
  const officer = !!(x.officer_name?.trim() || x.officer_email?.trim() || x.officer_phone?.trim());
  return {
    id, full_name: x.full_name?.trim() || 'New client', phone: x.phone ?? null, email: x.email ?? null, date_of_birth: x.date_of_birth ?? null,
    adults: x.adults ?? null, children: x.children ?? null, benefit_type: x.benefit_type ?? null, referring_borough: x.referring_borough ?? null,
    source: officer ? 'officer' : null, referred_by: null, stage: 'referred', budget_pcm: x.budget_pcm != null && String(x.budget_pcm) !== '' ? Number(x.budget_pcm) || null : null,
    lha_band: null, requirements: x.requirements ?? null,
    notes: x.notes ?? null, on_uc: x.on_uc ?? null, pip: x.pip ?? null, lcwra: x.lcwra ?? null, council_registered: x.council_registered ?? null,
    work_status: x.work_status ?? null, household_type: x.household_type ?? null, urgency: x.urgency ?? null, council: x.council ?? null,
    officer_name: x.officer_name ?? null, officer_email: x.officer_email ?? null, officer_phone: x.officer_phone ?? null, housing_situation: x.housing_situation ?? null,
    consent: x.consent ?? null, tier: x.tier ?? null, created_at: receivedAt, updated_at: receivedAt, stage_changed_at: receivedAt,
    nominated_at: officer ? receivedAt : null, officer_replied_at: null, age_band: x.age_band ?? null, bedrooms_needed: x.bedrooms_needed ?? null,
    postcode_area: x.postcode_area ?? null, benefit_cap: x.benefit_cap ?? null,
    move_by: x.move_by ?? null, max_top_up: x.max_top_up ?? null, anchor: x.anchor ?? null, anchor_postcode: x.anchor_postcode ?? null,
    max_travel_mins: x.max_travel_mins ?? null, female_only: x.female_only ?? null, wants_outdoor: x.wants_outdoor ?? null,
  } as Applicant;
}

export type QuestionKey = 'area' | 'household' | 'age' | 'uc' | 'health' | 'cap';
export interface BinQuestion { key: QuestionKey; ask: string; why: string; answered: boolean }

/** what each is called in `matchingGaps` */
const GAP: Record<QuestionKey, string> = { area: 'Postcode area', household: 'Who is moving in', age: 'Age band', uc: 'UC', health: 'PIP or LCWRA', cap: 'Benefit cap' };
const ASK: Record<QuestionKey, [string, string]> = {
  area: ['Where do they want to live?', 'Homes are only offered where they will live'],
  household: ['Who is moving in?', 'Decides the size of home'],
  age: ['How old are they?', 'Under 35 is paid the shared rate, 35 or over the 1 bed rate'],
  uc: ['Are they on Universal Credit?', 'Decides how the rent is paid'],
  health: ['PIP or LCWRA?', 'Either lifts the limits on what they are paid'],
  cap: ['Does the benefit cap apply?', 'Capped, they are only offered homes within the limit in Team settings'],
};

/** The questions that decide the homes they get, only the ones that apply to them, answered or still to ask. */
export function questionsOf(a: Applicant): BinQuestion[] {
  const gaps = matchingGaps(a);
  const household = rateOf(a).household.value;
  const applies: Record<QuestionKey, boolean> = {
    area: true, household: true,
    age: household !== 'family' && household !== 'couple' && !sharedRateExempt(a),
    uc: true, health: true,
    cap: a.on_uc !== false && !benefitCapOf(a).why,
  };
  return (Object.keys(GAP) as QuestionKey[]).filter((k) => applies[k])
    .map((key) => ({ key, ask: ASK[key][0], why: ASK[key][1], answered: !gaps.includes(GAP[key]) }));
}

/** A home whose size nobody has recorded is let through by the rules, so it is only a maybe: never counted as fitting,
 *  never ticked to send by itself. */
export const sizeKnown = (m: { cautions: string[] }) => !m.cautions.includes('Size not stated');

export type BinStep = 'details' | 'homes' | 'reject' | 'message';
/** The three steps across the top of an open client: the middle one is the homes, or why Keel cannot help. */
export function stepsOf(step: BinStep, rejecting: boolean): Array<{ label: string; state: 'done' | 'now' | 'todo' }> {
  const at = step === 'details' ? 0 : step === 'homes' || step === 'reject' ? 1 : 2;
  return ['Details', rejecting ? 'Reason' : 'Homes', 'Message'].map((label, i) => ({ label, state: i < at ? 'done' : i === at ? 'now' : 'todo' }));
}

/** Which client of the Bin is open and how far through they are. Kept on the device, ids only, because sending a message
 *  leaves for WhatsApp, and a phone may start Keel again on the way back. */
export interface OpenInBin {
  item: string;
  /** once saved */
  client: string | null;
  step: BinStep;
  /** the homes picked for the message; none: nothing fits yet */
  homes: string[];
  /** why Keel cannot help, from the list, and whether the officer was still owed a first reply */
  reject: { reason: string; owed: boolean } | null;
  at: number;
}
const KEEP_FOR = 12 * 3_600_000;
const STEPS: BinStep[] = ['details', 'homes', 'reject', 'message'];

/** Read it back, or null when there is none, it is old, or it is not what Keel wrote. */
export function readOpen(raw: string | null, now = Date.now()): OpenInBin | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<OpenInBin>;
    if (typeof v.item !== 'string' || !STEPS.includes(v.step as BinStep) || typeof v.at !== 'number' || now - v.at > KEEP_FOR || v.at > now + 60_000) return null;
    const client = typeof v.client === 'string' ? v.client : null;
    // before they are saved there is only the first step (what was typed is not kept)
    return { item: v.item, client, step: client ? v.step as BinStep : 'details', homes: Array.isArray(v.homes) ? v.homes.filter((h): h is string => typeof h === 'string') : [],
      reject: v.reject && typeof v.reject.reason === 'string' ? { reason: v.reject.reason, owed: !!v.reject.owed } : null, at: v.at };
  } catch { return null; }
}
