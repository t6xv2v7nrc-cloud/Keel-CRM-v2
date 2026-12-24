// What a Bin item does if you confirm it without changing anything. Shared by
// the review card (its starting state) and "Confirm all" (items you have not
// opened or changed), so both always agree.

import type { Extraction } from '../../types/extraction';
import type { MatchResult } from '../../lib/matching';
import type { ConfirmChoice } from './confirm';
import { isSureMatch } from '../../lib/binDuplicates';
import { enquiryKind, enquirySummary } from '../../lib/enquiryKind';
import { readAgeText, readHouseholdText } from '../../lib/readNotes';

/** Items filed before notes were captured still carry the client's message in
 *  their source text; lift it into the notes so it is not lost. */
export function withMessageNotes(ex: Extraction): Extraction {
  if (!ex.applicant || ex.applicant.notes) return ex;
  const m = ex.transcription.match(/Message:\s*([\s\S]+)$/i);
  return m && m[1].trim() ? { ...ex, applicant: { ...ex.applicant, notes: m[1].trim() } } : ex;
}

/** A website message filed as a referral that is really an organisation or a landlord writing (enquiryKind.ts): called what it is. */
function rightKind(ex: Extraction): Extraction {
  const a = ex.applicant;
  if (ex.doc_type !== 'applicant_referral' || !a?.notes || a.officer_name) return ex;
  const kind = enquiryKind(a.notes);
  if (kind === 'client') return ex;
  return { ...ex, doc_type: kind === 'partner' ? 'partner_enquiry' : 'landlord_offer', summary: enquirySummary(kind, a.full_name, a.council ?? a.referring_borough) };
}
/** Someone who is not looking for a home for themselves: kept as a note unless you say otherwise. */
export const notAClient = (ex: Extraction): boolean => ex.doc_type === 'partner_enquiry' || (ex.doc_type === 'landlord_offer' && /not a client/i.test(ex.summary ?? ''));

/** The card as it starts: called what it is, the message in the notes, and an age band from any age they gave
 *  ("I'm 28", "over 35"). */
export function prepared(ex: Extraction): Extraction {
  const e = rightKind(withMessageNotes(ex));
  if (notAClient(e)) return e;
  const a = e.applicant;
  if (!a || a.date_of_birth || a.age_band) return e;
  const age = readAgeText([a.notes, a.requirements].filter(Boolean).join('\n'));
  return age?.band ? { ...e, applicant: { ...a, age_band: age.band } } : e;
}

/** Age is a required question for a new client whose rate depends on it (anyone but a family or a couple): answered with
 *  a date of birth, an age band, or "not given yet". True while it is still unanswered. */
export function ageUnanswered(ex: Extraction, choice: ConfirmChoice): boolean {
  const a = ex.applicant;
  if (choice.applicantTarget !== 'create' || !a || a.date_of_birth || a.age_band || choice.ageNotGiven) return false;
  const household = a.household_type ?? readHouseholdText([a.notes, a.requirements].filter(Boolean).join('\n'))?.type ?? null;
  return household !== 'family' && household !== 'couple';
}

/** The client this is, when that is sure (the same phone or email); someone new otherwise, with the ones it may be
 *  offered beside. A note only when there is no name, or it is not a client writing. */
export function defaultChoice(ex: Extraction, matches: MatchResult | null): ConfirmChoice {
  const same = matches?.applicant.find(isSureMatch);
  return {
    applicantTarget: notAClient(ex) ? 'note_only' : same ? same.id : ex.applicant?.full_name?.trim() ? 'create' : 'note_only',
    advanceStage: null,
  };
}

export interface CardState {
  extraction: Extraction;
  choice: ConfirmChoice;
  /** Someone chose what should happen on the card themselves */
  chosen?: boolean;
}
