// Who a website message is really from (December 2026). The website files everything under "referral", so a housing
// charity asking to work together came in as a client. Shared with netlify/functions/intake.ts: no imports here.

export type EnquiryKind = 'client' | 'partner' | 'landlord';

const count = (text: string, signs: RegExp[]) => signs.filter((r) => r.test(text)).length;

/** Someone writing for an organisation. Two different signs are needed, as plenty of clients mention "my support worker". */
const PARTNER = [
  /\bwe(?:'re|’re| are) (?:a|an|the|part of)\b[^.]{0,70}\b(?:service|charity|provider|organisation|organization|association|agency|project|hostel|trust|company|team|partnership)\b/i,
  /\b(?:partnership with (?:you|keel)|partnering with|work(?:ing)? (?:together with|in partnership|alongside) (?:you|keel|your)|work(?:ing)? with (?:you|keel|your)|collaborat\w+|explore how we|build (?:a|an) (?:\w+ ){0,2}relationship)\b/i,
  /\bour (?:residents|clients|service users|young people|customers|tenants|organisation|organization|service|charity)\b/i,
  /\bI(?:'m|’m| am) (?:the|a|an)\b[^.]{0,60}\b(?:lead|manager|coordinator|co-ordinator|director|adviser|advisor|support worker|key ?worker|officer|case ?worker|consultant)\b/i,
  /\bI work with (?:residents|clients|people|young people|families|tenants)\b/i,
];
/** Someone with a home to let. One clear sign is enough. */
const LANDLORD = [
  /\bI(?:'m|’m| am) (?:a|the) (?:private )?landlord\b/i, /\bas a (?:private )?landlord\b/i, /\bguaranteed rent\b/i,
  /\b(?:rent|let) out my\b/i,
  /\bI (?:have|own) (?:a|an|two|three|several|some) (?:\w+[ -]){0,4}(?:property|properties|flat|flats|house|houses|studio|studios)\b[^.]{0,40}\b(?:to let|to rent out|to offer|for tenants|available to let)\b/i,
];
/** One person described or asking for themselves: a client, whoever wrote it. */
const ONE_CLIENT = /\b(?:my client|a client of (?:mine|ours)|referral for|I(?:'m|’m| am) (?:currently )?(?:on|receiving|claiming|looking for|homeless|living in|pregnant)|I (?:need|want|receive|claim)|for myself|for me and my)\b/i;

/** What the form's own Enquiry Type says, when it says something. */
function fromType(type: string): EnquiryKind | null {
  if (/landlord|property owner|let my/i.test(type)) return 'landlord';
  if (/partner|council|officer|charity|organi[sz]ation|professional|agent|agency/i.test(type)) return 'partner';
  return null;
}

export function enquiryKind(message: string | null | undefined, type?: string | null): EnquiryKind {
  const said = type ? fromType(type) : null;
  if (said) return said;
  const text = (message ?? '').replace(/\s+/g, ' ');
  if (ONE_CLIENT.test(text)) return 'client';
  if (count(text, LANDLORD)) return 'landlord';
  return count(text, PARTNER) >= 2 ? 'partner' : 'client';
}

/** "Partnership enquiry from [name]." for the top of the card. */
export const enquirySummary = (kind: EnquiryKind, who: string | null | undefined, where?: string | null): string =>
  `${kind === 'partner' ? 'Partnership enquiry' : kind === 'landlord' ? 'Landlord enquiry' : 'Website enquiry'} from ${who?.trim() || 'someone'}${where?.trim() ? ` (${where.trim()})` : ''}. Not a client.`;
