import { lhaCheck } from '../../lib/lha';
import type { Property } from '../../lib/types';

/** A home's monthly rent as a figure, for its pin and for putting homes in order: the rent, else an "LHA rate" one worked out. */
export function homeRent(p: Property): number | null {
  if (p.rent_pcm != null) return p.rent_pcm;
  if (p.rent_text && /lha/i.test(p.rent_text)) return lhaCheck(p)?.rent ?? null;
  return null;
}
