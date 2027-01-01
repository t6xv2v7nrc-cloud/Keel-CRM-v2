// Settings, edited on the Settings page and loaded by useSettings (hooks.ts).
// Two kinds:
//   • team settings: rules everyone works to (tiers, urgency, the premium rent
//     rule, first-call deadline, purging). One shared row, key "app".
//   • my settings: preferences each person sets for themselves (follow-up
//     gaps, Possible matches, start page, default call list). One row per
//     person, key "user:<id>".
// Pure helpers such as computeTier read the active settings (team rules plus
// the signed-in person's own), which the app shell keeps up to date.

import type { DueRule } from './types';
import type { AssignRule } from './newClient';
import type { Movement } from './moments';

// ── Tier logic ─────────────────────────────────────────────────────
// Any number of tiers, checked in order; a client gets the first tier whose
// conditions they meet, and the last tier is "everyone else". Each tier has
// conditions that must all be true, plus (optionally) a list where at least
// one must be true. Evaluated in tiering.ts.

/** Client answers a condition can test. */
export type CondField =
  | 'household' | 'uc' | 'pip' | 'lcwra' | 'hb' | 'councilRegistered' | 'consent'
  | 'work' | 'urgency' | 'children' | 'adults' | 'budget' | 'council'
  // refinement item 4: sent by a housing officer, their council pays an incentive, exempt from the shared rate, age band
  | 'officerReferral' | 'incentive' | 'sarExempt' | 'ageBand';

export interface Condition {
  field: CondField;
  /** yes / no / unknown for yes-no answers; oneOf / noneOf for choices;
   *  atLeast / atMost for numbers; unknown works for everything. */
  op: 'yes' | 'no' | 'oneOf' | 'noneOf' | 'atLeast' | 'atMost' | 'unknown';
  values?: string[];
  n?: number;
}

export interface TierDef {
  label: string;
  /** Every one of these must be true. */
  all: Condition[];
  /** And, if any are listed, at least one of these. */
  any: Condition[];
}

export interface TierLogic { tiers: TierDef[] }

export const DEFAULT_TIER_LOGIC: TierLogic = {
  tiers: [
    { label: 'Tier 1', all: [
      { field: 'household', op: 'oneOf', values: ['single'] }, { field: 'uc', op: 'yes' }, { field: 'pip', op: 'yes' },
      { field: 'lcwra', op: 'yes' }, { field: 'councilRegistered', op: 'yes' },
    ], any: [] },
    { label: 'Tier 2', all: [{ field: 'councilRegistered', op: 'yes' }],
      any: [{ field: 'uc', op: 'yes' }, { field: 'work', op: 'oneOf', values: ['full_time'] }] },
    { label: 'Tier 3', all: [], any: [] },
  ],
};

/** The tiers suggested in the refinement spec (21 Nov 2026), offered by Use the suggested tiers on Team settings:
 *  officer referrals and councils that pay an incentive first; then UC singles paid the 1 bed rate (PIP, LCWRA, 35 or
 *  over, or exempt from the shared rate); then UC singles under 35 on the shared rate; families on their own; the
 *  rest, usually missing answers, last. */
export const SUGGESTED_TIER_LOGIC: TierLogic = {
  tiers: [
    { label: 'Tier 1', all: [], any: [{ field: 'officerReferral', op: 'yes' }, { field: 'incentive', op: 'yes' }] },
    { label: 'Tier 2', all: [{ field: 'uc', op: 'yes' }, { field: 'household', op: 'noneOf', values: ['family'] }],
      any: [{ field: 'pip', op: 'yes' }, { field: 'lcwra', op: 'yes' }, { field: 'ageBand', op: 'oneOf', values: ['35_plus'] }, { field: 'sarExempt', op: 'yes' }] },
    { label: 'Tier 3', all: [{ field: 'uc', op: 'yes' }, { field: 'household', op: 'noneOf', values: ['family'] }], any: [] },
    { label: 'Tier 4: families', all: [{ field: 'household', op: 'oneOf', values: ['family'] }], any: [] },
    { label: 'Tier 5: everyone else', all: [], any: [] },
  ],
};

/** Tier rules as saved before the rule builder (ticked boxes for two tiers). */
interface OldTierRules {
  tier1: { single: boolean; uc: boolean; pip: boolean; lcwra: boolean; councilRegistered: boolean };
  tier2: { councilRegistered: boolean; uc: boolean; fullTime: boolean; partTime: boolean; pip: boolean };
}

function fromOldRules(r: OldTierRules): TierLogic {
  const yes = (field: CondField): Condition => ({ field, op: 'yes' });
  const t1: Condition[] = [];
  if (r.tier1.single) t1.push({ field: 'household', op: 'oneOf', values: ['single'] });
  if (r.tier1.uc) t1.push(yes('uc'));
  if (r.tier1.pip) t1.push(yes('pip'));
  if (r.tier1.lcwra) t1.push(yes('lcwra'));
  if (r.tier1.councilRegistered) t1.push(yes('councilRegistered'));
  const t2any: Condition[] = [];
  if (r.tier2.uc) t2any.push(yes('uc'));
  if (r.tier2.pip) t2any.push(yes('pip'));
  const work = [r.tier2.fullTime && 'full_time', r.tier2.partTime && 'part_time'].filter(Boolean) as string[];
  if (work.length) t2any.push({ field: 'work', op: 'oneOf', values: work });
  return { tiers: [
    { label: 'Tier 1', all: t1, any: [] },
    { label: 'Tier 2', all: r.tier2.councilRegistered ? [yes('councilRegistered')] : [], any: t2any },
    { label: 'Tier 3', all: [], any: [] },
  ] };
}

/** A target for a week, a month or a year: clients moved in, and fees secured in pounds. 0 means no target. */
export interface Target { placements: number; fees: number }
export interface Targets { week: Target; month: Target; year: Target }
export const DEFAULT_TARGETS: Targets = { week: { placements: 0, fees: 0 }, month: { placements: 0, fees: 0 }, year: { placements: 0, fees: 0 } };
/** The month's goal on Weekly numbers: a range of placements and how many of them should carry a council incentive. */
export interface MonthlyGoal { placementsMin: number; placementsMax: number; withIncentive: number }

export interface AppSettings {
  tierLogic: TierLogic;
  /** Co-workers may set a client's tier by hand (the owner always can). */
  membersCanSetTier: boolean;
  /** Urgency answers that count as urgent (flagged, sorted first, boost matches). */
  urgentLevels: string[];
  /** Properties above this rent are always offered to the clients below. */
  premiumRent: number;
  /** The most a client on UC alone (no PIP or LCWRA, not working) can afford, pcm. They are never matched above it. 0 = no limit. */
  ucOnlyRentCap: number;
  /** Refinement item 6: on UC alone, the limit is the client's own LHA in the property's LHA area (plus any top-up they
   *  said they can pay), never shown over it even with Show over LHA. ucOnlyRentCap is then only used where a property's
   *  LHA area is not known. False keeps the one figure everywhere. */
  ucOnlyCapFollowsLha: boolean;
  /** When the benefit cap is recorded as applying to a client: the most their rent can be, pcm, whatever the LHA is there
   *  (plus any top-up they said they can pay). One figure for a single person, one for couples and families. 0 = no limit. */
  cappedRent: { single: number; family: number };
  /** A client with PIP, LCWRA or work is offered homes over their LHA up to the budget they gave, with a check that they
   *  can pay the rest. Never on UC alone. A recorded top-up is used instead of the budget. */
  budgetOverLha: boolean;
  premiumFor: { pip: boolean; lcwra: boolean; fullTime: boolean; partTime: boolean };
  /** Show "Possible" matches as well as Good and Strong. */
  showPossibleMatches: boolean;
  /** Show properties over a client's LHA, with a red warning (the LHA rule hides them as standard). */
  showOverLha: boolean;
  /** Show properties outside Greater London to clients sent by London housing officers, with an amber warning. */
  showOutsideLondon: boolean;
  /** Days until the next call, suggested after each outcome. */
  callAgainAfterNoAnswer: number;
  callAgainAfterAnswered: number;
  /** A new client not called within this many days shows as overdue. */
  firstCallWithinDays: number;
  /** A client counts as stuck after this many days at a stage with nothing moving (0 = never). */
  stuckAfterDays: { lead: number; referred: number; viewing: number; offer: number };
  /** A lead or referral with nothing moving for this many days has gone cold, and can be moved to Lost in one go (0 = never). */
  coldAfterDays: number;
  /** No contact either way for this many days, and no next step booked: Cooled off on the Pipeline (buckets.ts). */
  quietDays: number;
  /** Before a client who cooled off can be closed: this many tries on different days, then this many days to answer (warmUp.ts). */
  warmUp: { tries: number; waitDays: number };
  /** The words of a warm-up message, one for each case (warmUp.ts `warmUpText`). */
  warmUpMessages: { never: string; home: string; details: string; check: string };
  /** On ice with no return date for this many days: listed for someone to look at (0 = never). */
  iceReviewDays: number;
  /** A home nobody has confirmed for `longDays` is past the limit; with `holdBack` it is left out of council lists too. */
  availability: { longDays: number; holdBack: boolean };
  /** What to tick off for every move-in, in order. */
  moveInChecklist: string[];
  /** Saved property lists older than this can be purged in one click. */
  purgeAfterDays: number;
  /** A referral older than this many days sinks below newer ones on a property's list, unless it is a Good or Strong
   *  match (0 = never). */
  staleReferralDays: number;
  /** LHA rates loaded from a CSV (a newer year); null uses the built-in rates. */
  lhaRates: { year: string; rates: Record<string, number[]> } | null;
  /** Corrections to which LHA area (BRMA) a postcode district or borough is in. */
  lhaAreaOverrides: Record<string, string>;
  /** How far over LHA (pcm) a client might top up before a property counts as unaffordable. */
  lhaLeeway: number;
  /** Wording when sending properties to a client on WhatsApp ({first name}, {a property}, {properties}, {my name}). */
  whatsappMessage: string;
  /** Wording for a viewing reminder ({first name}, {address}, {when}, {my name}). */
  whatsappReminder: string;
  /** Wording for requests to providers, per type, plus a short chase. See lib/requests.ts for the placeholders. */
  requestTemplates: { availability: string; viewing: string; details: string; chase: string; reschedule: string; cancel: string };
  /** What a housed client is asked to forward to friends ({first name}, {keel contact}, {website}, {my name}). */
  whatsappRecommend: string;
  /** To a client Keel cannot help, on WhatsApp or by email (closeReferral.ts `clientRejectText`) */
  rejectMessage: string;
  /** To a client nothing fits yet, so they know they are on the books (whatsapp.ts `waitingMessage`) */
  waitingMessage: string;
  /** Asking a client for what is missing; {questions} is the numbered list (lib/askInfo.ts) */
  askMessage: string;
  /** Wording to a client when their viewing moves or is cancelled ({first name}, {address}, {when}, {old when}, {my name}). */
  whatsappViewingMoved: string;
  whatsappViewingCancelled: string;
  /** Hours to wait for a provider's reply before a request is due a chase. */
  requestFollowUpHours: number;
  /** New clients start as OK to share their details with landlords (applied by the database, migration 0011). */
  shareWithLandlordsByDefault: boolean;
  /** When a letting fee falls due after sign up, for payers with no rule of their own (a provider's own rule wins). */
  feeDue: DueRule;
  /** When a council incentive should have been paid, counted from sign up. */
  incentiveDue: DueRule;
  /** When the incentive that comes with a client referred directly by a housing officer falls due: on sign up as standard. */
  officerIncentiveDue: DueRule;
  /** Wording when chasing a provider for a letting fee on WhatsApp. */
  feeChaseMessage: string;
  /** When a client's first month's rent usually arrives, counted from sign up (for fees that wait for it). */
  firstRentExpected: DueRule;
  /** Keel's details printed on invoices, and how invoices are numbered. */
  invoice: InvoiceSettings;
  /** Wording when sending an invoice on WhatsApp. */
  invoiceMessage: string;
  /** Page to open after signing in. */
  startPage: '/' | '/calls' | '/pipeline' | '/bin' | '/properties';
  /** Which clients the Calls page shows first. */
  callsView: 'everyone' | 'mine';
  /** The order of the cards on a client's page, for this person (names from CLIENT_CARDS); empty means the standard order. */
  clientPageOrder: string[];
  /** Clients this person starred: pinned to the top of their Pipeline (ids). */
  starredClients: string[];
  /** Colours this person gave their clients on the Pipeline: client id to a palette key ("gold") or "#rrggbb". */
  clientColours: Record<string, string>;
  /** What this person calls each colour ("Ready to sign"), by palette key or "#rrggbb". */
  colourNames: Record<string, string>;
  /** The strip down the side of each Pipeline row: how hot the referral is, how new it is, or none. */
  pipelineShading: 'heat' | 'age' | 'off';
  /** How the Pipeline opens for this person: the buckets, or the list as it always was (pipelineView.ts). */
  pipelineView: 'buckets' | 'classic';
  /** How much moves for this person: the lines between tabs and the drawings, only the small ones, or nothing (moments.ts). */
  movement: Movement;
  /** This person's job title, under their name in the mailer's signature. */
  jobTitle: string;
  /** Partner agents this person sends lists to from the Mailer (not councils): remembered so they need typing once. */
  mailPartners: Array<{ name: string; email: string }>;
  /** Targets for the team: placements (clients moved in) and fees secured (letting fees and incentives signed up), 0 = none. */
  targets: Targets;
  /** Boroughs Keel works hardest: listed and sorted first, and flagged, wherever councils or officers are shown. */
  focusBoroughs: string[];
  /** Boroughs Keel would like to work next: sorted after the focus ones. */
  wishlistBoroughs: string[];
  /** How fast Keel answers housing officers: first reply within replyHours working hours of a nomination, a viewing's
   *  outcome back the same day. Working hours are Monday to Friday, dayStart to dayEnd ("09:00"). Nominations and
   *  viewings older than watchDays are no longer chased. */
  responses: ResponseRules;
  /** WhatsApp outreach (refinement item 7, 0043): Sent turns into No reply after noReplyDays with nothing back; after
   *  lostAfterDays with nothing back an active client moves to Lost by themselves each morning. 0 turns the move off. */
  outreach: { noReplyDays: number; lostAfterDays: number };
  /** Signing in: signed out after this many hours with nobody using Keel; and whether everyone must use a sign-in code.
   *  requireCode is read by the database too (0047, keel_allowed). */
  security: { signOutHours: number; requireCode: boolean };
  /** How long a closed client's details are kept before Keel suggests erasing them, in months. 0: not decided. */
  privacy: { keepMonths: number };
  /** Who a client new from the Bin goes to (newClient.ts). */
  newClients: { assign: AssignRule };
  /** Keel's credentials for the Mailer's footer and email signatures. Blank ones are left out (placeholders until joined). */
  business: BusinessDetails;
  /** Keel's app in Microsoft Entra, for connecting Outlook (not secrets: the app ID and the organisation's directory ID) */
  outlook: { clientId: string; tenantId: string };
  /** Suppliers (provider ids) whose homes need no deposit or RIA: the mailer says so only when every home in it is theirs. */
  noDepositProviders: string[];
  /** The month's goal on Weekly numbers (the October 2026 target: 6 to 8 placements, at least 4 with an incentive). */
  monthlyGoal: MonthlyGoal;
}

export interface BusinessDetails {
  /** e.g. "The Property Ombudsman" and the membership number */
  redressScheme: string;
  redressNumber: string;
  /** the scheme and number, or "Not required" */
  clientMoneyProtection: string;
  llasNumber: string;
  icoNumber: string;
  /** a link to the fee list, or a short line */
  fees: string;
  /** where "unsubscribe" emails go (blank: the email on invoices) */
  unsubscribeEmail: string;
  /** Keel's website, put in the message clients forward to friends */
  website: string;
}
export const DEFAULT_BUSINESS: BusinessDetails = {
  redressScheme: '', redressNumber: '', clientMoneyProtection: '', llasNumber: '', icoNumber: '', fees: '', unsubscribeEmail: '', website: 'keellettings.com',
};

/** What a housed client is asked to forward to friends who need a home. Never mentions council incentives. */
export const DEFAULT_RECOMMEND = [
  'Hi {first name}, I hope you are settling in well in your new home. If you know anyone who needs a place to live, please forward them the message below. Thank you!',
  '',
  'Keel Lettings helps people find a home in London and the home counties, including people on Universal Credit and other benefits. Message us {keel contact}',
  '{website}',
  '',
  '{my name}, Keel Lettings',
].join('\n');

export interface ResponseRules { replyHours: number; dayStart: string; dayEnd: string; watchDays: number }

export const DEFAULT_WHATSAPP_MESSAGE = [
  'Hi {first name}, I have {a property} that could suit you:',
  '',
  '{properties}',
  '',
  'Would you like to view? Reply here and I will arrange it.',
  '{my name}, Keel Lettings',
].join('\n');

export const DEFAULT_WHATSAPP_REMINDER = [
  'Hi {first name}, a reminder of your viewing at {address} on {when}.',
  'Reply here if you need to change it.',
  '{my name}, Keel Lettings',
].join('\n');

// A line with a {client_...} placeholder is repeated once per client, so one message can cover several.
export const DEFAULT_REQUEST_TEMPLATES = {
  availability: [
    'Salam {provider_first_name}, is {property_address} ({property_rent}) still available?',
    'I have a client: {client_household}, {client_benefits}',
    'Thanks, {my_name}, Keel Lettings',
  ].join('\n'),
  viewing: [
    'Salam {provider_first_name}, can I book a viewing at {property_address}?',
    'Client: {client_first_name}, {client_household}, {client_benefits}',
    'Available: {slots}',
    'Thanks, {my_name}, Keel Lettings',
  ].join('\n'),
  details: [
    'Salam {provider_first_name}, here are my client details for {property_address} ({property_rent}):',
    'Client: {client_first_name}, {client_household}, {client_benefits}',
    'Thanks, {my_name}, Keel Lettings',
  ].join('\n'),
  chase: 'Salam {provider_first_name}, just checking on my message about {property_address}. Thanks, {my_name}',
  reschedule: [
    'Salam {provider_first_name}, can we move the viewing at {property_address} from {old_time} to {new_time}?',
    'Client: {client_first_name}',
    'Thanks, {my_name}, Keel Lettings',
  ].join('\n'),
  cancel: [
    'Salam {provider_first_name}, sorry, we need to cancel the viewing at {property_address} on {old_time}.',
    'Client: {client_first_name}',
    'Thanks, {my_name}, Keel Lettings',
  ].join('\n'),
};

export const DEFAULT_FEE_CHASE = [
  'Salam {provider_first_name}, the letting fee of {amount} for {client_first_name} at {property_address} was due on {due_date}.',
  'Could you let me know when it will be paid?',
  'Thanks, {my_name}, Keel Lettings',
].join('\n');

export const DEFAULT_MOVE_IN_CHECKLIST = [
  'Right to rent checked',
  'Tenancy agreement signed',
  'Deposit protected, or none taken',
  'Gas safety certificate given',
  'Energy performance certificate (EPC) given',
  'Electrical safety report (EICR) given',
  'Government information sheet given',
  'Inventory and meter readings done',
  'Council and housing officer told about the move',
];

export const DEFAULT_INVOICE_MESSAGE = [
  'Salam {provider_first_name}, here is invoice {invoice_number} for {amount}: the letting fee for {client_first_name} at {property_address}, due {due_date}.',
  'Bank: {account_name}, sort code {sort_code}, account {account_number}. Please quote {invoice_number}.',
  'Thanks, {my_name}, Keel Lettings',
].join('\n');

export interface InvoiceSettings {
  businessName: string;
  /** One line each */
  address: string;
  email: string;
  phone: string;
  companyNumber: string;
  /** Printed when VAT registered; the amount then counts as including VAT at 20%. */
  vatRegistered: boolean;
  vatNumber: string;
  bankName: string;
  accountName: string;
  sortCode: string;
  accountNumber: string;
  /** The line under the bank details. */
  terms: string;
  /** Invoice numbers are the prefix and a running number: KEEL-0001. */
  prefix: string;
  /** The lowest number to use, to carry on from invoices raised before Keel did them. */
  startAt: number;
}

export const DEFAULT_INVOICE: InvoiceSettings = {
  businessName: 'Keel Lettings Ltd',
  address: '',
  email: '',
  phone: '',
  companyNumber: '',
  vatRegistered: false,
  vatNumber: '',
  bankName: '',
  accountName: 'Keel Lettings Ltd',
  sortCode: '',
  accountNumber: '',
  terms: 'Please pay by bank transfer, quoting the invoice number.',
  prefix: 'KEEL-',
  startAt: 1,
};

export const DEFAULT_VIEWING_MOVED = [
  'Hi {first name}, your viewing at {address} has moved to {when}.',
  'Reply here if that time does not work for you.',
  '{my name}, Keel Lettings',
].join('\n');

export const DEFAULT_VIEWING_CANCELLED = [
  'Hi {first name}, sorry, your viewing at {address} on {old when} is cancelled.',
  'I will be in touch about another time.',
  '{my name}, Keel Lettings',
].join('\n');

export const DEFAULT_WAITING = [
  'Hi {first name}, thank you for getting in touch with Keel Lettings. We have your details. Nothing we have today is right for you, so we are looking, and I will message you as soon as something is.',
  '',
  'If anything changes on your side, just reply here.',
  '',
  '{my name}, Keel Lettings',
].join('\n');

export const DEFAULT_ASK = [
  'Hi {first name}, this is {my name} from Keel Lettings. To find you the right home, I need to know:',
  '',
  '{questions}',
  '',
  'Just reply here, a few words is fine. Once I have this I can send you homes that fit.',
  '',
  '{my name}, Keel Lettings',
].join('\n');

/** Warming up a client who has gone quiet. {homes} is "a home" or "2 homes", {properties} the homes themselves, {questions}
 *  what is missing. Never their health, their situation or anything from their notes. */
export const DEFAULT_WARM_UP = {
  never: [
    'Hi {first name}, this is {my name} from Keel Lettings. You asked us about finding a home, and I am sorry if nobody has come back to you.',
    '',
    'Are you still looking? Just reply here and I will pick it up with you.',
    '',
    '{my name}, Keel Lettings',
  ].join('\n'),
  home: [
    'Hi {first name}, this is {my name} from Keel Lettings. We have {homes} that could suit you:',
    '',
    '{properties}',
    '',
    'Are you still looking, and would you like to view? Just reply here.',
    '',
    '{my name}, Keel Lettings',
  ].join('\n'),
  details: [
    'Hi {first name}, this is {my name} from Keel Lettings. We would like to find you a home, and need to know a little more:',
    '',
    '{questions}',
    '',
    'A few words is fine. If you have already found somewhere, just let me know.',
    '',
    '{my name}, Keel Lettings',
  ].join('\n'),
  check: [
    'Hi {first name}, this is {my name} from Keel Lettings. Just checking in: are you still looking for a home?',
    '',
    'A yes or no is fine, and I will take it from there.',
    '',
    '{my name}, Keel Lettings',
  ].join('\n'),
};

export const DEFAULT_REJECT = [
  'Hi {first name}, thank you for getting in touch with Keel Lettings. I am sorry, but we cannot help you with a home at the moment. {reason}',
  '',
  "Your council's housing options team can tell you what help you can get. If you are homeless, or about to lose your home, contact them straight away.",
  '',
  'If anything changes, message us and we will look again.',
  '',
  '{my name}, Keel Lettings',
].join('\n');

export const DEFAULT_SETTINGS: AppSettings = {
  tierLogic: DEFAULT_TIER_LOGIC,
  membersCanSetTier: true,
  urgentLevels: ['homeless_tonight', 'at_risk_56'],
  premiumRent: 1300,
  ucOnlyRentCap: 1100,
  ucOnlyCapFollowsLha: true,
  cappedRent: { single: 1100, family: 1100 },
  budgetOverLha: true,
  premiumFor: { pip: true, lcwra: false, fullTime: true, partTime: false },
  showPossibleMatches: true,
  showOverLha: false,
  showOutsideLondon: false,
  callAgainAfterNoAnswer: 2,
  callAgainAfterAnswered: 7,
  firstCallWithinDays: 1,
  stuckAfterDays: { lead: 3, referred: 7, viewing: 7, offer: 10 },
  coldAfterDays: 30,
  quietDays: 30,
  warmUp: { tries: 2, waitDays: 3 },
  warmUpMessages: DEFAULT_WARM_UP,
  iceReviewDays: 30,
  availability: { longDays: 30, holdBack: false },
  moveInChecklist: DEFAULT_MOVE_IN_CHECKLIST,
  purgeAfterDays: 14,
  staleReferralDays: 60,
  lhaRates: null,
  lhaAreaOverrides: {},
  lhaLeeway: 50,
  whatsappMessage: DEFAULT_WHATSAPP_MESSAGE,
  whatsappReminder: DEFAULT_WHATSAPP_REMINDER,
  requestTemplates: DEFAULT_REQUEST_TEMPLATES,
  whatsappViewingMoved: DEFAULT_VIEWING_MOVED,
  whatsappRecommend: DEFAULT_RECOMMEND,
  rejectMessage: DEFAULT_REJECT,
  waitingMessage: DEFAULT_WAITING,
  askMessage: DEFAULT_ASK,
  whatsappViewingCancelled: DEFAULT_VIEWING_CANCELLED,
  requestFollowUpHours: 24,
  shareWithLandlordsByDefault: false,
  // `from` is spelt out so a saved "after the first month's rent" survives withDefaults
  feeDue: { n: 1, unit: 'months', from: 'sign_up' },
  incentiveDue: { n: 6, unit: 'weeks', from: 'sign_up' },
  officerIncentiveDue: { n: 0, unit: 'days', from: 'sign_up' },
  feeChaseMessage: DEFAULT_FEE_CHASE,
  firstRentExpected: { n: 1, unit: 'months', from: 'sign_up' },
  invoice: DEFAULT_INVOICE,
  invoiceMessage: DEFAULT_INVOICE_MESSAGE,
  startPage: '/',
  callsView: 'everyone',
  clientPageOrder: [],
  starredClients: [],
  clientColours: {},
  jobTitle: '',
  mailPartners: [],
  noDepositProviders: [],
  colourNames: {},
  pipelineShading: 'heat',
  pipelineView: 'buckets',
  movement: 'full',
  targets: DEFAULT_TARGETS,
  focusBoroughs: ['Harrow', 'Hounslow', 'Hillingdon', 'Croydon', 'Haringey', 'Islington'],
  wishlistBoroughs: ['Sutton', 'Kingston upon Thames'],
  responses: { replyHours: 4, dayStart: '09:00', dayEnd: '17:30', watchDays: 14 },
  outreach: { noReplyDays: 3, lostAfterDays: 0 },
  security: { signOutHours: 24, requireCode: false },
  privacy: { keepMonths: 0 },
  newClients: { assign: 'owner' },
  business: DEFAULT_BUSINESS,
  outlook: { clientId: '', tenantId: '' },
  monthlyGoal: { placementsMin: 6, placementsMax: 8, withIncentive: 4 },
};

/** Settings each person sets for themselves; everything else is shared by the team. */
const PERSONAL_KEYS = ['showPossibleMatches', 'showOverLha', 'showOutsideLondon', 'callAgainAfterNoAnswer', 'callAgainAfterAnswered', 'startPage', 'callsView', 'clientPageOrder', 'starredClients', 'clientColours', 'colourNames', 'pipelineShading', 'pipelineView', 'movement', 'jobTitle', 'mailPartners'] as const;
type PersonalKey = (typeof PERSONAL_KEYS)[number];
export type MySettings = Pick<AppSettings, PersonalKey>;
export type TeamSettings = Omit<AppSettings, PersonalKey>;

const isPersonal = (k: string): k is PersonalKey => (PERSONAL_KEYS as readonly string[]).includes(k);
export const myPart = (s: AppSettings): MySettings =>
  Object.fromEntries(Object.entries(s).filter(([k]) => isPersonal(k))) as MySettings;
export const teamPart = (s: AppSettings): TeamSettings =>
  Object.fromEntries(Object.entries(s).filter(([k]) => !isPersonal(k))) as TeamSettings;

/** Team rules with this person's own preferences on top. (Before settings were
 *  split, the team row also held the personal ones; those still count until a
 *  person saves their own.) */
export function mergeSettings(team: unknown, mine: unknown): AppSettings {
  const base = withDefaults(DEFAULT_SETTINGS, team);
  // tier rules saved before the rule builder
  if (isObject(team) && !('tierLogic' in team) && isObject(team.tiers)) base.tierLogic = fromOldRules(team.tiers as unknown as OldTierRules);
  const own = isObject(mine) ? Object.fromEntries(Object.entries(mine).filter(([k]) => isPersonal(k))) : {};
  return withDefaults(base, own);
}

let active: AppSettings = DEFAULT_SETTINGS;
/** The settings in force right now (defaults until the saved ones load). */
export const activeSettings = () => active;
export const setActiveSettings = (s: AppSettings) => { active = s; };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Saved values over the defaults, so a setting added later still has a value. */
function withDefaults<T>(base: T, saved: unknown): T {
  // an open-ended map (empty by default) keeps whatever was saved
  if (isObject(base) && Object.keys(base).length === 0 && isObject(saved)) return saved as T;
  if (!isObject(base) || !isObject(saved)) {
    if (saved === undefined || saved === null) return base;
    return typeof saved === typeof base && Array.isArray(saved) === Array.isArray(base) ? (saved as T) : base;
  }
  const out: Record<string, unknown> = { ...base };
  for (const k of Object.keys(base)) out[k] = withDefaults((base as Record<string, unknown>)[k], saved[k]);
  return out as T;
}
