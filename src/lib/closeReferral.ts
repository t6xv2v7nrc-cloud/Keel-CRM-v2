// Rejecting or closing a referral (December 2026, the owner's ask): from the client page, a client still being housed
// moves to Lost with the reason, either because Keel cannot help (the referral is rejected) or because they are lost
// (housed elsewhere, stopped replying). The reason goes on their timeline; for a housing officer's referral Keel drafts
// a short email telling the officer, client by first name only. Reopen brings them back.
//
// Pure: no React, no Supabase.

import { signature } from './business';
import { activeSettings } from './settings';
import { placeholder } from './template';
import { signedOff } from './whatsapp';
import type { ApplicantStage } from '../types/extraction';
import type { Applicant } from './types';

export type CloseKind = 'rejected' | 'lost';

export const CLOSE_KINDS: Record<CloseKind, { title: string; words: string }> = {
  rejected: { title: 'Reject the referral', words: 'Keel cannot help them' },
  lost: { title: 'Move to Lost', words: 'they went elsewhere or went quiet' },
};

/** Why, for each: short, plain, and what the officer would understand. */
export const CLOSE_REASONS: Record<CloseKind, readonly string[]> = {
  rejected: [
    'Outside the areas we cover',
    'Nothing we have fits their size',
    'Rents are above what they are paid',
    'Not eligible for our landlords',
    'Needs supported housing',
    'Already referred to us',
    'Other',
  ],
  lost: [
    'Found somewhere else',
    'The council placed them',
    'Stopped replying',
    'Changed their mind',
    'A duplicate of another client',
    'Other',
  ],
};

const firstOf = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || '';

/** The reason in words: the one picked, with their own words after it, or their own words for Other. */
export function reasonWords(reason: string, note = ''): string {
  const own = note.trim().replace(/\s+/g, ' ');
  if (!reason || reason === 'Other') return own || 'No reason given';
  return own ? `${reason} (${own})` : reason;
}

/** The line on their timeline. The stage they were at is kept, so Reopen can put them back. */
export function closeLine(kind: CloseKind, from: ApplicantStage, reason: string, note = ''): string {
  const what = kind === 'rejected' ? 'Referral rejected' : 'Moved to Lost';
  return `${what} (was ${from}): ${reasonWords(reason, note)}`;
}

/** Read a closing line back: whether it was rejected or lost, the stage before, and why. Null for any other line. */
export function readCloseLine(body: string | null | undefined): { kind: CloseKind; from: ApplicantStage | null; reason: string } | null {
  const m = /^(Referral rejected|Moved to Lost)(?: \(was (\w+)\))?: (.*)$/s.exec(body ?? '');
  if (!m) return null;
  return { kind: m[1] === 'Referral rejected' ? 'rejected' : 'lost', from: (m[2] as ApplicantStage) ?? null, reason: m[3] };
}

/** Where Reopen puts them: the stage they were at, else referred for an officer's referral, else a lead. Never
 *  past an offer (anything further is a move-in, done on Progress). */
export function reopenStage(from: ApplicantStage | null, officerReferral: boolean): ApplicantStage {
  if (from === 'lead' || from === 'referred' || from === 'viewing' || from === 'offer') return from;
  return officerReferral ? 'referred' : 'lead';
}

/** Each reason as the client would be told it, kindly and plainly. */
const TO_CLIENT: Record<string, string> = {
  'Outside the areas we cover': 'We do not have homes in the area you need.',
  'Nothing we have fits their size': 'We do not have a home of the size you need.',
  'Rents are above what they are paid': 'The homes we have cost more than the help with rent you would get.',
  'Not eligible for our landlords': 'The homes we have now are not ones you would qualify for.',
  'Needs supported housing': 'It sounds like you need a home that comes with support, and we do not offer that.',
};

/** Whether the client is told at all: not when they went elsewhere, nor when Keel already has them from before. */
export const tellsClient = (kind: CloseKind, reason: string): boolean => kind === 'rejected' && reason !== 'Already referred to us';

/** The message to the client Keel cannot help, in the team's wording. Your own words for "Other" are never put in it:
 *  they are for the timeline, and can be typed into the message. */
export function clientRejectText(a: Pick<Applicant, 'full_name'>, reason: string, myName?: string | null, template = activeSettings().rejectMessage): string {
  return signedOff(template
    .replace(placeholder('first name'), firstOf(a.full_name) || 'there')
    .replace(placeholder('reason'), TO_CLIENT[reason] ?? '')
    .replace(placeholder('my name'), myName?.trim() ?? ''));
}

/** The email to the referring officer: Keel cannot take this one, why, and to keep sending. First name only. */
export function rejectEmail(a: Pick<Applicant, 'full_name' | 'officer_name'>, kind: CloseKind, reason: string, myName?: string | null): { subject: string; body: string } {
  const name = firstOf(a.full_name) || 'your client';
  const hi = firstOf(a.officer_name);
  const why = reason && reason !== 'Other' ? reason.charAt(0).toLowerCase() + reason.slice(1) : '';
  const line = kind === 'rejected'
    ? `Thank you for referring ${name}. Unfortunately we are not able to help with this one${why ? `: ${why}` : ''}.`
    : `A quick update on ${name}: we have closed their referral with us${why ? `: ${why}` : ''}.`;
  const after = kind === 'rejected'
    ? 'If anything changes for them, or you have other clients we could help, please do send them over.'
    : 'If they need us again, just let us know and we will pick it back up.';
  return {
    subject: `Your referral: ${name}`,
    body: [`Hi ${hi || 'there'},`, '', line, '', after, '', 'Kind regards,', ...signature(myName)].join('\n'),
  };
}
