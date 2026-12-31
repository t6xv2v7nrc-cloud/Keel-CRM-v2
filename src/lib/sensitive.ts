// Numbers that should not be kept in notes (31 December 2026, his brief): what looks like a National Insurance, passport,
// bank card, sort code or account number. This says only what KIND of number is there, and how many. It never returns the
// number, or where in the text it was, so no page, log or timeline line can print one. `redact` takes them out of a text,
// for someone who has pressed the button. Pure.

export type SensitiveKind = 'ni' | 'passport' | 'card' | 'sort_code' | 'account';
export const SENSITIVE_WORDS: Record<SensitiveKind, string> = {
  ni: 'National Insurance number', passport: 'passport number', card: 'bank card number', sort_code: 'sort code', account: 'bank account number',
};

const NI = /\b(?!BG|GB|KN|NK|NT|TN|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z][ -]?\d{2}[ -]?\d{2}[ -]?\d{2}[ -]?[A-D]\b/gi;
// the UK's are 9 digits, newer ones a letter and 8: only with the word beside them, as 9 digits alone could be anything
const PASSPORT = /\bpassport\b[^\n]{0,30}?\b(?:\d{9}|[A-Z]{1,2}\d{7,8})\b/gi;
const CARD = /(?<![\d+])(?:\d[ -]?){12,18}\d(?!\d)/g;
const SORT_NAMED = /\bsort\s*code\b[^\d\n]{0,12}\d{2}[ -]?\d{2}[ -]?\d{2}\b/gi;
// "20-00-00 12345678": the two together, however they are labelled
const SORT_THEN_ACCOUNT = /(?<!\d)\d{2}[ -]\d{2}[ -]\d{2}\b[^\d\n]{0,30}\b\d{8}\b/g;
const ACCOUNT = /\b(?:account|acc(?:t|ount)?|a\/c)\b\.?\s*(?:no\.?|number|num|#)?[^\d\n]{0,12}\b\d{8}\b/gi;

/** A card number passes a sum (Luhn) that a phone number or a reference mostly fails, and starts with 3 to 6. */
function isCard(raw: string): boolean {
  const d = raw.replace(/\D/g, '');
  if (d.length < 13 || d.length > 19 || !/^[3-6]/.test(d) || /^(\d)\1+$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i += 1) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

const times = (text: string, re: RegExp) => (text.match(re) ?? []).length;

/** The kinds of number some text looks to hold, and how many of each. Never the numbers. */
export function sensitiveIn(text: string | null | undefined): Array<{ kind: SensitiveKind; n: number }> {
  if (!text || !/\d{2}/.test(text)) return [];
  const both = times(text, SORT_THEN_ACCOUNT);
  const found: Array<{ kind: SensitiveKind; n: number }> = [
    { kind: 'ni', n: times(text, NI) }, { kind: 'passport', n: times(text, PASSPORT) }, { kind: 'card', n: (text.match(CARD) ?? []).filter(isCard).length },
    { kind: 'sort_code', n: Math.max(times(text, SORT_NAMED), both) }, { kind: 'account', n: Math.max(times(text, ACCOUNT), both) },
  ];
  return found.filter((f) => f.n > 0);
}

/** "a National Insurance number and a sort code": the words for a page, with no number in them. */
export function sensitiveWords(kinds: SensitiveKind[]): string {
  const w = [...new Set(kinds)].map((k) => `a ${SENSITIVE_WORDS[k]}`);
  return w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`;
}

export const TAKEN_OUT = '[number taken out]';
/** The same text with those numbers gone, and every other word left as it was: "sort code [number taken out]". */
export function redact(text: string): string {
  const digits = (m: string, re: RegExp) => m.replace(re, TAKEN_OUT);
  return text
    .replace(CARD, (m) => (isCard(m) ? TAKEN_OUT : m))
    .replace(SORT_THEN_ACCOUNT, (m) => digits(m, /(?<!\d)(?:\d{2}[ -]\d{2}[ -]\d{2}|\d{8})(?!\d)/g))
    .replace(SORT_NAMED, (m) => digits(m, /\d{2}[ -]?\d{2}[ -]?\d{2}$/))
    .replace(ACCOUNT, (m) => digits(m, /\d{8}$/))
    .replace(PASSPORT, (m) => digits(m, /\b(?:\d{9}|[A-Z]{1,2}\d{7,8})$/i))
    .replace(NI, TAKEN_OUT);
}
