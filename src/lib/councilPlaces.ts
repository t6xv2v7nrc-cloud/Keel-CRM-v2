// Which council an email, an officer or a property belongs to, from the list of councils and their real offices
// (src/data/councils.ts). The email's domain decides first ("lbbd.gov.uk" is Barking & Dagenham), then the words on the
// record. Shared by the Councils map, the Outlook reading of council emails and the Mailer.

import { COUNCILS } from '../data/councils';
import type { Council } from '../data/councils';
import { boroughFromDistrict, canonicalBorough, districtOf, LONDON_BOROUGHS } from './london';
import type { Property } from './types';

const key = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
const byName = new Map(COUNCILS.map((c) => [key(c.name), c]));
const byDomain = new Map(COUNCILS.flatMap((c) => c.domains.map((d) => [d, c] as const)));
/** Other ways these councils are written on records and in stock lists. */
const ALIASES: Record<string, string> = {
  'east herts': 'East Hertfordshire', 'north herts': 'North Hertfordshire', 'st albans city': 'St Albans', 'welhat': 'Welwyn Hatfield',
  'bcp': 'Bournemouth, Christchurch and Poole', 'bournemouth': 'Bournemouth, Christchurch and Poole', 'bcp council': 'Bournemouth, Christchurch and Poole',
  'maidenhead': 'Windsor & Maidenhead', 'windsor': 'Windsor & Maidenhead', 'rbwm': 'Windsor & Maidenhead', 'southend': 'Southend-on-Sea',
  'tonbridge': 'Tonbridge & Malling', 'folkestone': 'Folkestone & Hythe', 'reigate': 'Reigate & Banstead', 'kent': 'Kent County Council',
  'bucks': 'Buckinghamshire', 'brighton': 'Brighton & Hove', 'hemel hempstead': 'Dacorum', 'grays': 'Thurrock', 'chatham': 'Medway', 'sheerness': 'Swale',
};
/** Longest first, so "Mid Sussex" is found before "Sussex" would be. */
const names = [...byName].sort((a, b) => b[0].length - a[0].length);

export const isLondonCouncil = (c: Council) => c.county === null;
export const councilByName = (name: string | null | undefined): Council | null => (name ? byName.get(key(name)) ?? null : null);

/** The council named in some text: "Dacorum (Herts)", "LB of Harrow", "Windsor & Maidenhead", "Kingston". */
export function councilNamed(text: string | null | undefined): Council | null {
  if (!text?.trim()) return null;
  const bare = key(text.replace(/\([^)]*\)/g, ' '));
  const plain = bare.replace(/\b(?:the|london|royal|city|district|borough|council|county|homes|housing|of|lb|rb|and)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const exact = byName.get(bare) ?? byName.get(plain) ?? councilByName(ALIASES[bare] ?? ALIASES[plain]);
  if (exact) return exact;
  const london = councilByName(canonicalBorough(text));
  if (london) return london;
  const padded = ` ${bare} `;
  // "Reading" is an everyday word: only when it is the whole answer (above)
  return names.find(([n]) => n !== 'reading' && padded.includes(` ${n} `))?.[1] ?? null;
}

/** The council an email address belongs to, by its domain (and any part of it: "mail.harrow.gov.uk"). `hint` is what the
 *  record says, for the one domain two councils share: Richmond and Wandsworth. */
export function councilOfEmail(email: string | null | undefined, hint?: string | null): Council | null {
  const domain = email?.split('@')[1]?.toLowerCase().trim().replace(/[>)\]\s]+$/, '');
  if (!domain) return null;
  if (domain === 'richmondandwandsworth.gov.uk') {
    const h = councilNamed(hint);
    return h && /^(Richmond upon Thames|Wandsworth)$/.test(h.name) ? h : councilByName('Wandsworth');
  }
  for (let d = domain; d.includes('.'); d = d.slice(d.indexOf('.') + 1)) {
    const c = byDomain.get(d);
    if (c) return c;
  }
  return null;
}

/** An officer's council: their email's, else their team mailbox's, else as written on the record. */
export const councilOfOfficer = (o: { email?: string | null; send_to_mailbox?: string | null; council?: string | null; borough?: string | null }): Council | null =>
  councilOfEmail(o.email, o.council ?? o.borough) ?? councilOfEmail(o.send_to_mailbox, o.council) ?? councilNamed(o.borough) ?? councilNamed(o.council);

// ── Properties ─────────────────────────────────────────────────────

type Where = Pick<Property, 'borough' | 'postcode' | 'address_line'> & Partial<Pick<Property, 'area'>>;
const districtFor = (p: Where) => districtOf(p.postcode ?? '') ?? districtOf(p.address_line) ?? /\b([A-Z]{1,2}\d{1,2}[A-Z]?)(?=\s*(?:\d[A-Z]{2}\b|[,(]|$))/.exec(p.address_line.toUpperCase())?.[1] ?? null;

/** The council a property is in: as recorded, else its postcode's London borough, else its town. */
export function councilOfProperty(p: Where): Council | null {
  const recorded = councilNamed(p.borough);
  if (recorded) return recorded;
  const b = boroughFromDistrict(districtFor(p));
  if (b) return councilByName(b);
  const town = councilNamed(p.area);
  if (town) return town;
  return countyOfDistrict(districtFor(p)) === 'Buckinghamshire' ? councilByName('Buckinghamshire') : null;
}

/** The borough or council a home is counted under, by one name however it was written ("Kingston", "Thurrock (Essex)"): the
 *  Properties page's borough filter and the map's boroughs both go by it. */
export const boroughOf = (p: Where): string | null => councilOfProperty(p)?.name ?? (p.borough?.trim() || null);

/** The county a postcode district outside London is mostly in. */
export function countyOfDistrict(district: string | null): string | null {
  const m = /^([A-Z]{1,2})(\d+)/.exec(district ?? '');
  if (!m) return null;
  const [, area, digits] = m;
  const n = Number(digits);
  switch (area) {
    case 'WD': case 'AL': case 'SG': case 'EN': return 'Hertfordshire';
    case 'HP': return n <= 4 || n === 23 ? 'Hertfordshire' : 'Buckinghamshire';
    case 'MK': return n >= 40 ? 'Bedfordshire' : 'Buckinghamshire';
    case 'LU': return 'Bedfordshire';
    case 'SL': return n === 0 || n === 7 || n === 8 || n === 9 ? 'Buckinghamshire' : 'Berkshire';
    case 'RG': return 'Berkshire';
    case 'GU': case 'KT': case 'SM': return 'Surrey';
    case 'TW': return n >= 15 ? 'Surrey' : null;
    case 'RH': return (n >= 10 && n <= 17) || n === 19 || n === 20 ? 'West Sussex' : 'Surrey';
    case 'SS': case 'CM': case 'CO': return 'Essex';
    case 'RM': return n >= 15 ? 'Essex' : null;
    case 'CT': case 'ME': case 'TN': return 'Kent';
    case 'DA': return n <= 4 || (n >= 9 && n <= 13) ? 'Kent' : null;
    case 'BH': return 'Dorset';
    default: return null;
  }
}

/** The county a property outside London is in, or null in London or where Keel cannot tell. */
export function countyOf(p: Where): string | null {
  const c = councilOfProperty(p);
  if (c) return c.county;
  const d = districtFor(p);
  return LONDON_BOROUGHS.has(boroughFromDistrict(d) ?? '') ? null : countyOfDistrict(d);
}

/** The postcode district in an address, any part of England: "WD24", "ME12", "NW11". */
export const districtOfProperty = (p: Where) => districtFor(p);
