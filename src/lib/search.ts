// Applicant search and filtering for the Pipeline (and ⌘K).
//
// Text search: every term must match the start of a word somewhere in the
// applicant's searchable text (name, phone, email, area, notes, officer,
// benefit and household labels). Quoted terms match as an exact phrase, so
// `uc "north finchley"` finds UC clients whose notes mention North Finchley.
// Structured filters (tier, client type, benefits, ...) are combined with AND.

import type { LostGroup } from './stageRules';
import type { Applicant } from './types';
import { APPLICANT_STAGES } from '../types/extraction';
import type { ApplicantStage } from '../types/extraction';
import {
  computeTier, HOUSEHOLD_LABEL, tierCount, WORK_STATUS_LABEL, URGENCY_LABEL, URGENCY_RANK,
} from './tiering';
import type { Tier } from './tiering';
import { activeSettings } from './settings';
import { BOROUGHS, canonicalBorough } from './london';

// ── Derived fields ──────────────────────────────────────────────────

export type BenefitKey = 'uc' | 'pip' | 'lcwra' | 'hb';

// Website referrals store yes/no booleans; older records only have the
// free-text benefit_type ("UC", "HB"), so check both.
export const BENEFITS: ReadonlyArray<{ key: BenefitKey; label: string; words: string; has: (a: Applicant) => boolean }> = [
  { key: 'uc', label: 'UC', words: 'uc universal credit', has: (a) => a.on_uc === true || /\b(uc|universal credit)\b/i.test(a.benefit_type ?? '') },
  { key: 'pip', label: 'PIP', words: 'pip', has: (a) => a.pip === true || /\bpip\b/i.test(a.benefit_type ?? '') },
  { key: 'lcwra', label: 'LCWRA', words: 'lcwra', has: (a) => a.lcwra === true || /\blcwra\b/i.test(a.benefit_type ?? '') },
  { key: 'hb', label: 'HB', words: 'hb housing benefit', has: (a) => /\b(hb|housing benefit)\b/i.test(a.benefit_type ?? '') },
];

export const benefitsOf = (a: Applicant) => BENEFITS.filter((b) => b.has(a));
export const hasBenefit = (a: Applicant, key: BenefitKey) => BENEFITS.some((b) => b.key === key && b.has(a));

// ── Caps and the shared rate: one rule, used everywhere ─────────────
// The owner's rule: a client on PIP is exempt from every cap and from the shared accommodation rate, whatever else is
// recorded: no benefit cap, no UC-only limit (Team settings), and the 1 bed rate however old they are. LCWRA also
// lifts the UC-only limit and the benefit cap (as the law has it), but not the shared rate.

export type CapStatus = 'capped' | 'not_capped' | 'exempt';

/** Whether the benefit cap applies: exempt with PIP or LCWRA (whatever is recorded), else as recorded, else not known. */
export function benefitCapOf(a: Applicant): { status: CapStatus | null; why: string | null } {
  if (hasBenefit(a, 'pip')) return { status: 'exempt', why: 'gets PIP' };
  if (hasBenefit(a, 'lcwra')) return { status: 'exempt', why: 'gets LCWRA' };
  return { status: a.benefit_cap ?? null, why: null };
}

/** Never held to the shared accommodation rate: PIP. */
export const sharedRateExempt = (a: Applicant) => hasBenefit(a, 'pip');

/** The tier in force: a tier set by hand (locked) wins; otherwise the current
 *  rules decide, so a change in Settings reaches every unlocked client. */
export const effectiveTier = (a: Applicant): Tier => {
  const stored = typeof a.tier === 'number' && a.tier >= 1 && a.tier <= tierCount() ? a.tier : null;
  if (a.tier_locked === undefined) return stored ?? computeTier(a); // before the 0005 update
  return a.tier_locked && stored ? stored : computeTier(a);
};

/** Urgent per Settings (by default: homeless tonight, or at risk within 56 days). */
export const isUrgent = (a: Applicant) => activeSettings().urgentLevels.includes(a.urgency ?? '');

/** Still to be housed, on ice or not: a lead, referred, at a viewing or an offer. */
const ACTIVE_STAGES = new Set(['lead', 'referred', 'viewing', 'offer']);
export const stillToHouse = (a: Pick<Applicant, 'stage'>) => ACTIVE_STAGES.has(a.stage);
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** On ice (0017): paused until they are ready. They come back by themselves on their return date. */
export const isIced = (a: Pick<Applicant, 'iced_at' | 'iced_until'>, now = new Date()) =>
  !!a.iced_at && (!a.iced_until || a.iced_until > localDay(now));

/** Active, the one meaning every page uses: still to be housed and not on ice. Clients who have moved in are housed. */
export const isActive = (a: Pick<Applicant, 'stage' | 'iced_at' | 'iced_until'>, now = new Date()) => stillToHouse(a) && !isIced(a, now);

/** Got in touch in the last 7 days: shown with a New badge. */
export const isFresh = (a: Pick<Applicant, 'created_at'>, now = new Date()) =>
  now.getTime() - new Date(a.created_at).getTime() < 7 * 86_400_000 && new Date(a.created_at).getTime() <= now.getTime() + 60_000;

/** Moved in (placed, or one of the old fee stages from before Finances). */
export const isHoused = (a: Pick<Applicant, 'stage'>) => a.stage === 'placed' || a.stage === 'fee_invoiced' || a.stage === 'fee_paid';

export const areaOf = (a: Applicant) => a.council || a.referring_borough || '';

export type HouseholdKey = 'single' | 'couple' | 'family' | 'other';

/** Client type. Uses the form answer; for older records infers family/couple
 *  from head counts, but never infers "single" (1 adult is just the default). */
export function householdOf(a: Applicant): HouseholdKey | null {
  const h = a.household_type;
  if (h === 'single' || h === 'couple' || h === 'family' || h === 'other') return h;
  if ((a.children ?? 0) > 0) return 'family';
  if ((a.adults ?? 0) >= 2) return 'couple';
  return null;
}

/** In work: full or part time, or recorded in other words ("employed", "self employed"). Work lifts the UC-only
 *  limit, so a working family is never held to "UC alone". */
export const isWorking = (a: Pick<Applicant, 'work_status'>) =>
  /^(?:full[_ ]?time|part[_ ]?time|employed|self[_ -]?employed|working)$/i.test((a.work_status ?? '').trim());

/** No age on the record where it decides the rate: a single person (or one whose household is not known, or other)
 *  with no date of birth and no age band. Under 35 they are paid the shared rate, 35 or over the 1 bed rate. */
export const missingAge = (a: Applicant) => {
  const h = householdOf(a);
  return !a.date_of_birth && !a.age_band && (h === null || h === 'single' || h === 'other');
};

// ── Housing officer (case worker) ─────────────────────────────────

/** The client has a housing officer: any of their name, email or phone is filled in. */
export const hasOfficer = (a: Applicant) => Boolean(a.officer_name?.trim() || a.officer_email?.trim() || a.officer_phone?.trim());

const EMAIL = /\S+@\S+\.\S+/;

/** The officer's name, unless the form put their email in the name box. */
export function officerName(a: Applicant): string | null {
  const n = a.officer_name?.trim();
  return n && !EMAIL.test(n) ? n : null;
}

/** Where the officer works, from their email: tdcruz@westminster.gov.uk is Westminster; royalgreenwich.gov.uk is Greenwich. */
export function officerOrg(a: Applicant): string | null {
  return orgOfEmail([a.officer_email, a.officer_name].find((x) => x && EMAIL.test(x)) ?? null);
}

/** The organisation an email address belongs to, as a borough where it is one: jo@harrow.gov.uk is Harrow. */
export function orgOfEmail(email: string | null | undefined): string | null {
  const domain = email?.split('@')[1]?.toLowerCase().trim().replace(/[>)\]]+$/, '');
  if (!domain) return null;
  const label = domain.replace(/\.(gov|org|nhs|co|ac|police)\.uk$/, '').replace(/\.(com|org|net|uk|co)$/, '').split('.').pop() ?? '';
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const borough = BOROUGHS.find((b) => label.includes(squash(b)));
  if (borough) return borough;
  if (/^(gmail|hotmail|outlook|yahoo|icloud|live|btinternet|aol)$/.test(label)) return null;
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : null;
}

/** The client's council, as a borough name, or null. */
export const councilOf = (a: Applicant) => canonicalBorough(a.council || a.referring_borough);

// ── Text search ─────────────────────────────────────────────────────

const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Phone as typed in any common form: +447907..., 07907..., 7907... */
function phoneVariants(p: string | null): string[] {
  if (!p) return [];
  const d = p.replace(/\D/g, '');
  if (d.startsWith('44')) return [d, `0${d.slice(2)}`, d.slice(2)];
  if (d.startsWith('0')) return [d, d.slice(1)];
  return [d];
}

/** Normalised searchable text for an applicant, with a leading space so a
 *  term can be matched at a word start with a plain `includes(' ' + term)`. */
export function searchText(a: Applicant): string {
  const household = householdOf(a);
  const parts = [
    a.full_name, a.email, a.referring_borough, a.council, a.notes, a.requirements,
    a.officer_name, a.officer_email, a.source, a.housing_situation,
    household ? HOUSEHOLD_LABEL[household] : '',
    a.work_status ? WORK_STATUS_LABEL[a.work_status] ?? '' : '',
    a.urgency && a.urgency !== 'none' ? URGENCY_LABEL[a.urgency] ?? '' : '',
    ...benefitsOf(a).map((b) => b.words),
    ...phoneVariants(a.phone),
  ];
  return ` ${norm(parts.filter(Boolean).join(' '))}`;
}

/** Split a query into terms; "quoted text" stays together as one phrase. */
export function parseQuery(q: string): string[] {
  const terms: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q)) !== null) {
    const t = norm(m[1] ?? m[2] ?? '');
    if (t) terms.push(t);
  }
  return terms;
}

/** Every term must start at a word boundary in the searchable text. */
export const matchesTerms = (text: string, terms: string[]) => terms.every((t) => text.includes(` ${t}`));

// ── Structured filters ──────────────────────────────────────────────

/** A stage shows its clients who are not on ice; on ice and housed are groups of their own (lib/counts.ts). */
export type StageFilter = 'active' | 'iced' | 'housed' | 'all' | ApplicantStage;
export type YesNoAny = 'any' | 'yes' | 'no';

export interface PipelineFilters {
  q: string;
  stage: StageFilter;
  tier: string; // 'any' or a tier number
  household: 'any' | HouseholdKey | 'unknown';
  work: 'any' | 'not_working' | 'part_time' | 'full_time';
  councilReg: YesNoAny;
  urgency: 'any' | 'urgent' | 'homeless_tonight' | 'at_risk_56' | 'temp_accommodation' | 'overcrowding';
  benefits: BenefitKey[]; // must have all of these
  calls: 'any' | 'due' | 'never' | 'scheduled'; // applied by the Pipeline, which has the call log
  owner: string; // 'any' | 'me' | 'none' | a team member's id; applied by the Pipeline, which knows who is signed in
  progress: 'any' | 'stuck' | 'cold' | 'viewing' | 'offer' | 'nothing'; // applied by the Pipeline, which has the deals
  officer: 'any' | 'yes' | 'no'; // has a housing officer (case worker)
  council: string; // 'any', 'none', or a borough
  starred: boolean; // only the clients this person starred; applied by the Pipeline, which knows who is signed in
  age: 'any' | 'missing'; // missing: single (or not known) with no date of birth and no age band recorded
  lost: 'any' | LostGroup; // under Lost: why; applied by the Pipeline, which has the timeline lines
  ice: 'any' | 'review'; // under On ice: no return date for longer than the review time; applied by the Pipeline
  atStage: 'any' | '7' | '14' | '30' | '60'; // days at this stage, or more
  missing: 'any' | '1'; // answers matching needs are missing; applied by the Pipeline
  colour: string; // 'any', or a colour this person gave clients (clientColours.ts); applied by the Pipeline, which has their settings
}

export const DEFAULT_FILTERS: PipelineFilters = {
  q: '', stage: 'active', tier: 'any', household: 'any', work: 'any', councilReg: 'any', urgency: 'any', benefits: [], calls: 'any', owner: 'any', progress: 'any', officer: 'any', council: 'any', starred: false, age: 'any', lost: 'any', ice: 'any', atStage: 'any', missing: 'any', colour: 'any',
};

/** Is a client in a stage chip's list? The same rule as the chip's figure (clientCounts), so the two always agree. */
export function inStage(a: Applicant, stage: StageFilter, now = new Date()): boolean {
  if (stage === 'all') return true;
  if (stage === 'housed') return isHoused(a);
  if (stage === 'iced') return stillToHouse(a) && isIced(a, now);
  if (stage === 'active') return isActive(a, now);
  return a.stage === stage && !(stillToHouse(a) && isIced(a, now));
}

export function applyFilters(
  list: Applicant[],
  f: PipelineFilters,
  textOf: (a: Applicant) => string = searchText,
): Applicant[] {
  const terms = parseQuery(f.q);
  return list.filter((a) => {
    if (!inStage(a, f.stage)) return false;
    if (f.tier !== 'any' && String(effectiveTier(a)) !== f.tier) return false;
    if (f.household !== 'any' && (householdOf(a) ?? 'unknown') !== f.household) return false;
    if (f.work !== 'any' && a.work_status !== f.work) return false;
    if (f.councilReg === 'yes' && a.council_registered !== true) return false;
    if (f.councilReg === 'no' && a.council_registered !== false) return false;
    if (f.urgency === 'urgent' ? !isUrgent(a) : f.urgency !== 'any' && a.urgency !== f.urgency) return false;
    if (f.officer !== 'any' && hasOfficer(a) !== (f.officer === 'yes')) return false;
    if (f.council !== 'any' && (f.council === 'none' ? councilOf(a) !== null : councilOf(a) !== f.council)) return false;
    if (f.age === 'missing' && !missingAge(a)) return false;
    if (f.atStage !== 'any' && Date.now() - Date.parse(a.stage_changed_at ?? a.created_at) < Number(f.atStage) * 86_400_000) return false;
    for (const key of f.benefits) {
      if (!BENEFITS.some((b) => b.key === key && b.has(a))) return false;
    }
    // with nothing typed, nobody's text is needed (building it for every client is what made opening slow)
    return terms.length === 0 || matchesTerms(textOf(a), terms);
  });
}

// ── URL <-> filters (so a search survives refresh and can be bookmarked) ─

const oneOf = <T extends string>(v: string | null, allowed: readonly T[], fallback: T): T =>
  v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

export function filtersFromParams(p: URLSearchParams): PipelineFilters {
  return {
    q: p.get('q') ?? '',
    // ?progress=iced is how older links opened On ice
    stage: p.get('progress') === 'iced' ? 'iced' : oneOf<StageFilter>(p.get('stage'), ['active', 'iced', 'housed', 'all', ...APPLICANT_STAGES], 'active'),
    tier: /^\d{1,2}$/.test(p.get('tier') ?? '') ? p.get('tier')! : 'any',
    household: oneOf(p.get('type'), ['any', 'single', 'couple', 'family', 'other', 'unknown'] as const, 'any'),
    work: oneOf(p.get('work'), ['any', 'not_working', 'part_time', 'full_time'] as const, 'any'),
    councilReg: oneOf(p.get('reg'), ['any', 'yes', 'no'] as const, 'any'),
    urgency: oneOf(p.get('urgency'), ['any', 'urgent', 'homeless_tonight', 'at_risk_56', 'temp_accommodation', 'overcrowding'] as const, 'any'),
    benefits: (p.get('benefits') ?? '').split(',').filter((b): b is BenefitKey => BENEFITS.some((x) => x.key === b)),
    calls: oneOf(p.get('calls'), ['any', 'due', 'never', 'scheduled'] as const, 'any'),
    owner: p.get('owner') || 'any',
    progress: oneOf(p.get('progress'), ['any', 'stuck', 'cold', 'viewing', 'offer', 'nothing'] as const, 'any'),
    officer: oneOf(p.get('officer'), ['any', 'yes', 'no'] as const, 'any'),
    council: p.get('council') || 'any',
    starred: p.get('starred') === '1',
    age: oneOf(p.get('age'), ['any', 'missing'] as const, 'any'),
    lost: oneOf(p.get('why'), ['any', 'elsewhere', 'quiet', 'cannot', 'changed', 'duplicate', 'other', 'none'] as const, 'any'),
    ice: oneOf(p.get('ice'), ['any', 'review'] as const, 'any'),
    missing: oneOf(p.get('missing'), ['any', '1'] as const, 'any'),
    atStage: oneOf(p.get('days'), ['any', '7', '14', '30', '60'] as const, 'any'),
    colour: p.get('colour') || 'any',
  };
}

export function filtersToParams(f: PipelineFilters, base = new URLSearchParams()): URLSearchParams {
  const p = new URLSearchParams(base);
  const set = (k: string, v: string, def: string) => (v && v !== def ? p.set(k, v) : p.delete(k));
  set('q', f.q, '');
  set('stage', f.stage, 'active');
  set('tier', f.tier, 'any');
  set('type', f.household, 'any');
  set('work', f.work, 'any');
  set('reg', f.councilReg, 'any');
  set('urgency', f.urgency, 'any');
  set('benefits', f.benefits.join(','), '');
  set('calls', f.calls, 'any');
  set('owner', f.owner, 'any');
  set('progress', f.progress, 'any');
  set('officer', f.officer, 'any');
  set('council', f.council, 'any');
  set('starred', f.starred ? '1' : '', '');
  set('age', f.age, 'any');
  set('why', f.lost, 'any');
  set('ice', f.ice, 'any');
  set('days', f.atStage, 'any');
  set('missing', f.missing, 'any');
  set('colour', f.colour, 'any');
  return p;
}

// ── Sorting ─────────────────────────────────────────────────────────

export type SortKey = 'tier' | 'triage' | 'name' | 'household' | 'benefits' | 'area' | 'officer' | 'budget' | 'stage' | 'updated' | 'contacted' | 'received' | 'instage';

const HOUSEHOLD_ORDER: Record<string, number> = { single: 0, couple: 1, family: 2, other: 3 };
const benefitScore = (a: Applicant) => benefitsOf(a).reduce((s, b) => s + ({ lcwra: 8, pip: 4, uc: 2, hb: 1 })[b.key], 0);
const byName = (a: Applicant, b: Applicant) => a.full_name.localeCompare(b.full_name);
const time = (s: string) => new Date(s).getTime();

/** Natural order per key (dir 1): tier 1 first, A to Z, most benefits first,
 *  newest first. dir -1 reverses. Ties fall back to name. */
export function sortApplicants(list: Applicant[], key: SortKey, dir: 1 | -1, lastContactAt: (a: Applicant) => string | null = () => null,
  heat: (a: Applicant) => number | null = () => null): Applicant[] {
  const cmp = (a: Applicant, b: Applicant): number => {
    switch (key) {
      case 'triage': {
        // hottest first (triage's own order: late, then priority, then score); clients not being housed last
        const x = heat(a), y = heat(b);
        if ((x === null) !== (y === null)) return x === null ? 1 : -1;
        return (((y ?? 0) - (x ?? 0)) || time(b.updated_at) - time(a.updated_at)) * dir;
      }
      case 'tier': {
        const t = effectiveTier(a) - effectiveTier(b);
        if (t !== 0) return t * dir;
        // within a tier, most urgent then most recent always come first
        const u = (URGENCY_RANK[b.urgency ?? 'none'] ?? 0) - (URGENCY_RANK[a.urgency ?? 'none'] ?? 0);
        return u !== 0 ? u : time(b.updated_at) - time(a.updated_at);
      }
      case 'name': return byName(a, b) * dir;
      case 'household': {
        const d = (HOUSEHOLD_ORDER[householdOf(a) ?? ''] ?? 9) - (HOUSEHOLD_ORDER[householdOf(b) ?? ''] ?? 9);
        return (d || byName(a, b)) * dir;
      }
      case 'benefits': return ((benefitScore(b) - benefitScore(a)) || byName(a, b)) * dir;
      case 'area': {
        const x = areaOf(a), y = areaOf(b);
        if (!x !== !y) return x ? -1 : 1; // blanks always last
        return (x.localeCompare(y) || byName(a, b)) * dir;
      }
      case 'officer': {
        // those with a housing officer first, grouped by where the officer works
        if (hasOfficer(a) !== hasOfficer(b)) return (hasOfficer(a) ? -1 : 1) * dir;
        const oa = officerOrg(a), ob = officerOrg(b);
        if (!oa !== !ob) return (oa ? -1 : 1) * dir; // officers we cannot place come after the rest
        return ((oa ?? '').localeCompare(ob ?? '') || byName(a, b)) * dir;
      }
      case 'budget': return (((a.budget_pcm ?? 0) - (b.budget_pcm ?? 0)) || byName(a, b)) * dir;
      case 'stage': return ((APPLICANT_STAGES.indexOf(a.stage) - APPLICANT_STAGES.indexOf(b.stage)) || byName(a, b)) * dir;
      case 'instage': return ((time(a.stage_changed_at ?? a.created_at) - time(b.stage_changed_at ?? b.created_at)) || byName(a, b)) * dir;
      case 'updated': return (time(b.updated_at) - time(a.updated_at)) * dir;
      case 'received': return ((time(receivedAt(b)) - time(receivedAt(a))) || byName(a, b)) * dir;
      case 'contacted': {
        // most recently contacted first; never contacted always last
        const x = lastContactAt(a), y = lastContactAt(b);
        if (!x !== !y) return x ? -1 : 1;
        return (((y ? time(y) : 0) - (x ? time(x) : 0)) || byName(a, b)) * dir;
      }
    }
  };
  return [...list].sort(cmp);
}

/** Starred clients first, each group keeping the order it had. */
export function starredFirst(list: Applicant[], starred: ReadonlySet<string>): Applicant[] {
  if (!starred.size) return list;
  return [...list.filter((a) => starred.has(a.id)), ...list.filter((a) => !starred.has(a.id))];
}

// ── When a client reached Keel ──────────────────────────────────────

/** When the referral or enquiry reached Keel: the officer's nomination when it was dated, else when they got in touch. */
export const receivedAt = (a: Pick<Applicant, 'created_at' | 'nominated_at'>) => a.nominated_at || a.created_at;

/** Whole days since the referral reached Keel. */
export const referralAgeDays = (a: Pick<Applicant, 'created_at' | 'nominated_at'>, now = new Date()) =>
  Math.max(0, Math.floor((now.getTime() - new Date(receivedAt(a)).getTime()) / 86_400_000));

/** An old referral (Team settings, 60 days as standard): it sinks below newer ones unless it is a good match. */
export function isStaleReferral(a: Pick<Applicant, 'created_at' | 'nominated_at'>, now = new Date()): boolean {
  const days = activeSettings().staleReferralDays;
  return days > 0 && referralAgeDays(a, now) > days;
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Received today, 2pm", "Received yesterday, 4:30pm", "Received Mon 19 Oct (2 days ago)", "Received 14 Sep (5 weeks ago)";
 *  the year only when it was not this year. */
export function receivedWords(a: Pick<Applicant, 'created_at' | 'nominated_at'>, now = new Date()): string {
  const at = new Date(receivedAt(a));
  if (Number.isNaN(at.getTime())) return 'Received: date not known';
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  const h = at.getHours() % 12 || 12;
  const clock = `${h}${at.getMinutes() ? `:${String(at.getMinutes()).padStart(2, '0')}` : ''}${at.getHours() < 12 ? 'am' : 'pm'}`;
  if (days <= 0) return `Received today, ${clock}`;
  if (days === 1) return `Received yesterday, ${clock}`;
  const date = `${at.getDate()} ${MONTHS_SHORT[at.getMonth()]}${at.getFullYear() !== now.getFullYear() ? ` ${at.getFullYear()}` : ''}`;
  if (days < 7) return `Received ${DAYS_SHORT[at.getDay()]} ${date} (${days} days ago)`;
  const ago = days < 14 ? `${days} days ago` : days < 61 ? `${Math.floor(days / 7)} weeks ago` : days < 730 ? `${Math.floor(days / 30.44)} months ago` : `${Math.floor(days / 365.25)} years ago`;
  return `Received ${date} (${ago})`;
}

// ── Display helpers ─────────────────────────────────────────────────

/** A one-line preview of what the client is looking for. When searching,
 *  the preview is centred on the first matching word so you can see why
 *  the row matched. */
export function previewText(a: Applicant, terms: string[], width = 110): string {
  const text = (a.notes || a.requirements || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const lower = text.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const i = lower.indexOf(t.split(' ')[0]);
    if (i >= 0) { at = i; break; }
  }
  if (at < 0 || text.length <= width) return text.length > width ? `${text.slice(0, width).trimEnd()}…` : text;
  const start = Math.max(0, at - 30);
  const slice = text.slice(start, start + width).trim();
  return `${start > 0 ? '…' : ''}${slice}${start + width < text.length ? '…' : ''}`;
}
