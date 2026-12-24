// Email addresses, checked wherever one is typed, pasted or shown (December 2026). An address that cannot be right is
// never quietly saved: Keel says what is wrong and, when it can tell, what was meant.

const SHAPE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i;

/** Tidied as an address book would: no mailto:, brackets, spaces round it or trailing punctuation, in lower case. */
export const cleanEmail = (raw: string | null | undefined): string =>
  (raw ?? '').trim().replace(/^.*<([^<>]+)>.*$/, '$1').replace(/^(?:mailto|email|e-mail|e)\s*:\s*/i, '').replace(/^[<("'\s]+|[>)"'\s.,;:]+$/g, '').toLowerCase();

export const isEmail = (raw: string | null | undefined): boolean => {
  const e = (raw ?? '').trim();
  return e.length <= 254 && SHAPE.test(e) && !e.includes('..') && !e.startsWith('.') && !e.includes('.@');
};

/** Endings people mistype. Only ones that cannot be a real address on their own. */
const SLIPS: Array<[RegExp, string]> = [
  [/@(?:gmial|gmai|gmal|gnail|gamil|gmaill|gmail)\.(?:com|con|cm|co|cim|comm)$/i, '@gmail.com'],
  [/@(?:gmail|googlemail)$/i, '@gmail.com'],
  [/@(?:hotmial|hotmal|hotmai|hotmail)\.(?:con|cm|cim|comm)$/i, '@hotmail.com'],
  [/@(?:outlok|outloo|outlook)\.(?:con|cm|cim|comm)$/i, '@outlook.com'],
  [/@(?:yaho|yahooo|yahoo)\.(?:con|cm|cim|comm)$/i, '@yahoo.com'],
  [/@(?:iclod|icoud|icloud)\.(?:con|cm|cim|comm)$/i, '@icloud.com'],
  [/\.gov\.(?:ukk|u|k|uj)$/i, '.gov.uk'],
  [/\.gov,uk$/i, '.gov.uk'],
  [/([a-z])gov\.uk$/i, '$1.gov.uk'],
  [/\.(?:con|cim|comm)$/i, '.com'],
];

/** What was probably meant, when the address as typed cannot be right; null when it looks fine or there is no telling. */
export function meantEmail(raw: string | null | undefined): string | null {
  const typed = (raw ?? '').trim();
  let e = cleanEmail(typed).replace(/\s+/g, '').replace(/,/g, '.').replace(/@{2,}/g, '@').replace(/\.{2,}/g, '.').replace(/\.@/, '@').replace(/@\./, '@');
  for (const [slip, right] of SLIPS) if (slip.test(e)) { e = e.replace(slip, right); break; }
  return isEmail(e) && e !== typed.toLowerCase() ? e : null;
}

/** What is wrong with an address, in words, or null when it is fine or blank. */
export function emailProblem(raw: string | null | undefined): string | null {
  const e = (raw ?? '').trim();
  if (!e) return null;
  const meant = meantEmail(e);
  if (isEmail(e) && !meant) return null;
  if (meant) return `Did you mean ${meant}?`;
  if (!e.includes('@')) return 'An email address needs an @ in it.';
  if (/\s/.test(e)) return 'An email address has no spaces in it.';
  if (!/@[^@]+\.[^@.]{2,}$/.test(e)) return 'The end is missing something, like .com or .gov.uk.';
  return 'This does not look like an email address.';
}
