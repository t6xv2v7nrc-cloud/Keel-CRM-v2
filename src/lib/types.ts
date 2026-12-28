import type { ApplicantStage } from '../types/extraction';

export interface Applicant {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  adults: number | null;
  children: number | null;
  benefit_type: string | null;
  referring_borough: string | null;
  source: string | null;
  referred_by: string | null;
  stage: ApplicantStage;
  budget_pcm: number | null;
  lha_band: string | null;
  requirements: string | null;
  notes: string | null;
  // Referral triage fields (0002_tiering.sql)
  on_uc: boolean | null;
  pip: boolean | null;
  lcwra: boolean | null;
  council_registered: boolean | null;
  work_status: string | null;
  household_type: string | null;
  urgency: string | null;
  council: string | null;
  officer_name: string | null;
  officer_email: string | null;
  officer_phone: string | null;
  housing_situation: string | null;
  consent: boolean | null;
  tier: number | null;
  // 0005_calls_settings.sql (undefined until that update is run)
  tier_locked?: boolean;      // tier set by hand; rule changes leave it alone
  next_call_at?: string | null; // YYYY-MM-DD
  // 0006_team.sql
  assigned_to?: string | null;  // user id of whoever looks after this client
  // 0009_progress.sql
  next_step?: string | null;        // what to do next; its date is next_call_at
  stage_changed_at?: string | null; // when the stage last moved
  // 0010_providers_requests.sql
  share_with_landlords?: boolean;   // OK to send their details to landlords and agents
  // 0017_on_ice.sql (undefined until that update is run)
  iced_at?: string | null;          // put on ice: paused until they are ready
  iced_until?: string | null;       // YYYY-MM-DD they come back by themselves; null until taken off by hand
  iced_reason?: string | null;
  nominated_at?: string | null;       // 0022: when the housing officer's nomination arrived (empty: when they got in touch)
  officer_replied_at?: string | null; // 0022: when Keel first replied to that nomination
  postcode_area?: string | null;      // 0023: where they want to live, as postcode areas or districts ("HA1, HA2")
  age_band?: 'under_35' | '35_plus' | null; // 0023: when the date of birth is not known
  benefit_cap?: 'capped' | 'not_capped' | 'exempt' | null; // 0023
  bedrooms_needed?: number | null;    // 0028: bedrooms they need (0 a studio); empty: read from their words
  max_top_up?: number | null;         // 0030: the most they can add each month on top of their LHA (0 none)
  anchor?: string | null;             // 0033: what they need to be near ("my mum, she cares for me", "Northwick Park Hospital")
  anchor_postcode?: string | null;    // 0033: where that is
  max_travel_mins?: number | null;    // 0033: the longest they will travel to it
  female_only?: boolean | null;       // 0034: needs a women-only place
  last_contact_at?: string | null;    // 0037: when Keel last got in touch with them (a message, a call, a property sent)
  last_inbound_at?: string | null;    // 0037: when they (or the AI on their behalf) last messaged Keel
  move_by?: string | null;            // 0038: the date they need to move by
  wants_outdoor?: boolean | null;     // 0038: wants a garden or a balcony
  sar_exempt?: boolean | null;        // 0039: exempt from the shared accommodation rate (true), checked and not (false)
  sar_exempt_reason?: SarReason | null; // 0039: why
  last_outreach_at?: string | null;     // 0043: when Keel last messaged them on WhatsApp
  outreach_status?: OutreachStatus | null; // 0043: what came of it
  created_at: string;
  updated_at: string;
}

export interface Property {
  id: string;
  address_line: string;
  postcode: string | null;
  borough: string | null;
  property_type: string | null;
  rent_pcm: number | null;
  lha_rate_pcm: number | null;
  landlord_id: string | null;
  status: 'void' | 'under_offer' | 'let' | 'withdrawn';
  available_from: string | null;
  notes: string | null;
  // Stock list import (0004_properties_import.sql)
  bedrooms: number | null;
  bills: string | null;
  furnished: string | null;
  rent_text: string | null;
  area: string | null;
  source_tag: string | null;
  lha_area?: string | null; // 0008: LHA area (BRMA) chosen by hand
  provider_id?: string | null; // 0010: who supplied it
  // 0019: what it is, who it suits and its safety papers (undefined until 0019 is run)
  accommodation_type?: AccommodationType | null;
  bills_included?: string[] | null;
  floor?: number | null;
  lift?: boolean | null;
  suitable_for?: string[] | null;
  gas_expiry?: string | null;
  no_gas?: boolean | null;
  eicr_expiry?: string | null;
  epc_rating?: string | null;
  epc_sap?: number | null;
  licence_needed?: boolean | null;
  licence_no?: string | null;
  licence_expiry?: string | null;
  alarms_checked?: string | null;
  photo_count?: number | null;
  photo_urls?: string[];          // 0024: up to 3 photo links, put in alerts
  not_ready_at?: string | null;   // 0025: marked not ready by hand (empty: ready, as the suppliers see to the checks)
  not_ready_note?: string | null;
  availability_confirmed_at?: string | null; // 0031: when the provider last said it is still free
  has_media?: boolean | null;     // 0032: photos or a video are in hand to send
  media_url?: string | null;      // 0032: a link to the photos or video
  female_only?: boolean | null;   // 0034: a women-only place
  landlord_criteria?: LandlordCriteria | null; // 0035: who the landlord will take
  bills_status?: BillsStatus | null; // 0036: bills included, excluded or some (the detail stays in `bills`)
  prs_landlord_id?: string | null;
  prs_property_id?: string | null;
  created_at: string;
  updated_at: string;
}

export type AccommodationType = 'self_contained' | 'shared_kitchen' | 'hmo_room';
export type BillsStatus = 'included' | 'excluded' | 'partial';
/** Why a client under 35 is exempt from the shared accommodation rate (0039). */
export type OutreachStatus = 'sent' | 'replied' | 'no_reply' | 'not_on_whatsapp' | 'ai_locked';
export type SarReason = 'hostel' | 'care_leaver' | 'domestic_abuse' | 'mappa' | 'pip' | 'other';
/** Who a landlord will take (0035): an age range and the benefits they accept (uc, pip, lcwra, hb, esa, working). Empty: anyone. */
export interface LandlordCriteria { min_age?: number | null; max_age?: number | null; benefits?: string[] | null }

export interface Activity {
  id: string;
  entity_type: string;
  entity_id: string;
  kind: string;
  body: string;
  inbox_item_id: string | null;
  actor?: string | null; // who did it (0006); empty for website intake
  created_at: string;
}

export type CallOutcome = 'answered' | 'no_answer' | 'voicemail' | 'busy' | 'wrong_number';

export interface Call {
  id: string;
  applicant_id: string;
  direction: 'outgoing' | 'incoming';
  outcome: CallOutcome;
  notes: string | null;
  created_by?: string | null; // who logged it (0006)
  created_at: string;
}

/** A property a client is going for, and how far it has got (0009). */
export type ViewingOutcome = 'viewed' | 'no_show' | 'offered' | 'declined' | 'signed';
export type ReasonLost = 'too_far' | 'too_small' | 'failed_affordability' | 'client_dropped_out' | 'property_issue' | 'other';
export type DealStatus = 'added' | 'sent' | 'interested' | 'viewing' | 'viewed' | 'offered' | 'accepted' | 'moved_in' | 'fell_through';
export interface Deal {
  id: string;
  applicant_id: string;
  property_id: string | null;
  address: string;
  status: DealStatus;
  viewing_at: string | null;
  move_in_on: string | null;
  fell_through_reason: string | null;
  notes: string | null;
  /** 0015: move-in checks ticked, check → the day it was ticked (YYYY-MM-DD) */
  checklist?: Record<string, string>;
  /** 0022: how the viewing went, why it was lost, when that was recorded, and when it went back to the housing officer */
  viewing_outcome?: ViewingOutcome | null;
  reason_lost?: ReasonLost | null;
  outcome_at?: string | null;
  outcome_sent_to_officer_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

/** What a provider will take (0010). All optional; an empty rule means anyone. */
export interface ProviderRules {
  benefits_required?: string[];  // any of: "PIP", "LCWRA", "UC", "HB", "Full-time"
  household_allowed?: string[];  // "Single", "Couple", "Family"
  max_rent?: number | null;
  boroughs?: string[];           // councils they take clients from
  furnished?: 'furnished' | 'unfurnished' | null;
  /** Their usual letting fee to Keel, and when it falls due after sign up (kept with the rules: no extra database column).
   *  A set amount (fee_amount), or worked out from the rent: fee_basis 'percent' or 'weeks' with fee_rate (50 for 50%, 1 for a week). */
  fee_amount?: number | null;
  fee_basis?: FeeBasis | null;
  fee_rate?: number | null;
  fee_due?: DueRule | null;
  /** Rent follows the LHA (refinement item 3): each property is let at the lower of max_rent and its own LHA rate for
   *  its size in its LHA area (AmPm: the lower of £1,070 and the 1 bed LHA). Set on pasted lists, and by Set rents. */
  rent_follows_lha?: boolean | null;
  /** How a council incentive is usually split with them (FIN-2): Keel's share, and who has the rest. Only ever suggested
   *  on a new placement; nothing is saved until someone presses Save there. */
  split_pct?: number | null;
  split_with?: string | null;
}

/** How a fee is worked out: a set amount, a percentage of the monthly rent, or a number of weeks' rent. */
export type FeeBasis = 'fixed' | 'percent' | 'weeks';

/** "1 month after sign up", or "7 days after the first month's rent is paid": when money falls due. */
export interface DueRule { n: number; unit: 'days' | 'weeks' | 'months'; from?: DueFrom }
/** What a due date counts from: the sign-up date, or the day the client's first month's rent is paid. */
export type DueFrom = 'sign_up' | 'first_rent';

export type ReceivableKind = 'letting_fee' | 'incentive';
export type ReceivableStatus = 'due' | 'invoiced' | 'chased' | 'paid' | 'to_claim' | 'submitted' | 'declined';

/** Money Keel is owed for a placement: a letting fee, or a council incentive (0012; the optional fields need 0013). */
export interface Receivable {
  id: string;
  kind: ReceivableKind;
  applicant_id: string;
  deal_id: string | null;
  property_address: string | null;
  payer: string;                 // 'Watermint', 'Zuber', 'Landlord', or the council for an incentive
  provider_id: string | null;
  amount: number | null;         // null until the amount is known
  sign_up_on: string | null;     // YYYY-MM-DD
  due_on: string | null;
  claim_submitted_on: string | null;
  status: ReceivableStatus;
  paid_on: string | null;
  notes: string | null;
  // 0013_finances.sql (undefined until that update is run)
  rent_pcm?: number | null;            // the rent a fee is worked out from
  fee_basis?: FeeBasis | null;         // how the amount was worked out; null means typed in
  fee_rate?: number | null;            // the percentage, or the number of weeks
  due_after?: DueFrom | null;          // what the due date counts from
  first_rent_due_on?: string | null;   // when the client's first month's rent is expected
  first_rent_paid_on?: string | null;  // when it was paid
  invoice_number?: string | null;      // e.g. KEEL-0007, once an invoice is raised
  invoiced_on?: string | null;
  bill_to?: string | null;             // who the invoice is addressed to, one line each
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

/** Who supplies properties: the source tag on a stock list (0010). */
export interface Provider {
  id: string;
  name: string;
  contact_first_name: string | null;
  company: string | null;
  tag: string;
  whatsapp: string | null; // digits only, e.g. 447700900123
  email: string | null;
  rules: ProviderRules;
  fee_terms: string | null;
  notes: string | null;
  active: boolean;
  /** 0055: their own colour on the map (#RRGGBB), and their office. Missing before it is run. */
  colour?: string | null;
  office_address?: string | null;
  office_postcode?: string | null;
  created_at: string;
  updated_at: string;
}

export type RequestType = 'availability' | 'viewing' | 'details';
export type RequestStatus = 'sent' | 'confirmed' | 'declined' | 'no_reply' | 'cancelled';

/** A request sent to a provider on WhatsApp (0010). */
export interface ProviderRequest {
  id: string;
  provider_id: string | null;
  property_id: string | null;
  property_address: string;
  client_ids: string[];
  type: RequestType;
  message: string;
  slots: string[];
  status: RequestStatus;
  sent_at: string;
  follow_up_at: string | null;
  outcome_note: string | null;
  override_reason: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

/** Someone who can sign in (0006). */
export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
  role?: 'owner' | 'member'; // 0007; the owner alone changes team settings
}
