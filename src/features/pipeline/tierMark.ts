import { tierCount } from '../../lib/tiering';

/** The solid mark for a tier in the buckets and their pictures: gold for tier 1 only, then blues from strong to pale, and
 *  grey for the last. The tier is always written beside it or in the Figures. */
export function tierMark(tier: number, count = tierCount()): string {
  if (tier <= 1) return 'var(--gold)';
  if (tier >= count && count > 2) return 'var(--viz-none)';
  const blues = count <= 4 ? ['var(--viz-step-3)', 'var(--viz-step-1)'] : ['var(--viz-step-4)', 'var(--viz-step-2)', 'var(--viz-step-1)'];
  return blues[Math.min(tier - 2, blues.length - 1)];
}
