import { tierCount } from '../../lib/tiering';

/** The solid mark for a tier on the dots when they are too small to write it in: black ink for tier 1, then from strong to
 *  pale. The tier is always written in the key and in the figures. */
export function tierMark(tier: number, count = tierCount()): string {
  if (tier <= 1) return 'var(--text)';
  if (tier >= count && count > 2) return 'var(--chart-none)';
  const blues = count <= 4 ? ['var(--chart-step-3)', 'var(--chart-step-1)'] : ['var(--chart-step-4)', 'var(--chart-step-2)', 'var(--chart-step-1)'];
  return blues[Math.min(tier - 2, blues.length - 1)];
}
