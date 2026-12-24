/** Words for the Bin (December 2026 revamp): what each kind of item is called, how sure the read was,
 *  the steps a screenshot goes through, and pasted text read as a website enquiry or any other message.
 *  Pure, so scripts/test-bin.ts can check it. */
import type { DocType, Extraction } from '../types/extraction';
import type { IconName } from '../components/ui/Icon';
import { extractFromText } from './extract';
import { parseEnquiryEmail } from './parseEnquiry';

const DOC_WORDS: Record<DocType, { label: string; icon: IconName }> = {
  applicant_referral: { label: 'Referral', icon: 'user' },
  property_details: { label: 'Property', icon: 'building' },
  officer_message: { label: "Officer's message", icon: 'mail' },
  fee_confirmation: { label: 'Fee or payment', icon: 'pound' },
  viewing_arrangement: { label: 'Viewing', icon: 'calendar' },
  landlord_offer: { label: "Landlord's offer", icon: 'key' },
  tenancy_doc: { label: 'Tenancy paper', icon: 'file' },
  partner_enquiry: { label: 'Partnership enquiry', icon: 'users' },
  unknown: { label: 'Not sure what this is', icon: 'sparkle' },
};

/** "Referral", "Property", ... with an icon; anything Keel does not know reads as "Not sure what this is". */
export function docTypeWords(type: string | null | undefined): { label: string; icon: IconName } {
  return DOC_WORDS[(type ?? 'unknown') as DocType] ?? DOC_WORDS.unknown;
}

export type Sureness = 'sure' | 'check' | 'unsure';

/** How sure the read was, in words, never a bare percentage. */
export function confidenceWords(confidence: number | null | undefined): { tone: Sureness; label: string } {
  const c = typeof confidence === 'number' && Number.isFinite(confidence) ? confidence : 0;
  if (c >= 0.8) return { tone: 'sure', label: 'Read clearly' };
  if (c >= 0.5) return { tone: 'check', label: 'Check the details' };
  return { tone: 'unsure', label: 'Not sure: check it all' };
}

/** The steps a screenshot goes through, shown one under another while it is read. */
export const BIN_STEPS = ['Making the picture smaller', 'Reading it', 'Matching it to your clients', 'Saving it to the Bin'] as const;

/** Share of the way through (0 to 1): finished steps, plus how far the current one is when it says. */
export function stepsDone(step: number, within = 0): number {
  const n = BIN_STEPS.length;
  const s = Math.min(Math.max(step, 0), n);
  const part = s < n ? Math.min(Math.max(within, 0), 1) : 0;
  return Math.min(1, (s + part) / n);
}

/** Why Keel thinks it is the same person, in words: "phone match" is "the same phone number", "name 0.62 + borough"
 *  is "a similar name in the same borough". */
export function matchReasonWords(reason: string | null | undefined): string {
  const r = (reason ?? '').toLowerCase();
  if (r.includes('different name')) return `the same ${r.startsWith('email') ? 'email' : 'phone number'}, but another name`;
  if (r === 'name 1.00') return 'the same name';
  if (r.startsWith('phone')) return 'the same phone number';
  if (r.startsWith('email')) return 'the same email';
  if (r.startsWith('postcode')) return 'the same postcode';
  if (r.startsWith('name')) return r.includes('borough') ? 'a similar name in the same borough' : 'a similar name';
  return r || 'it looks alike';
}

/** Pasted text: a keellettings.com enquiry is read field by field; any other message (an officer's referral email,
 *  a WhatsApp chat copied as text) is read like a screenshot's words. Null when there is nothing to read. */
export function readPastedText(text: string): { extraction: Extraction; source: string } | null {
  const t = text.trim();
  if (!t) return null;
  const enquiry = parseEnquiryEmail(t);
  if (enquiry) return { extraction: enquiry, source: 'Website enquiry' };
  return { extraction: extractFromText(t), source: 'Pasted text' };
}
