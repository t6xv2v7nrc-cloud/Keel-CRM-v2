import { tierCount } from '../../lib/tiering';
import type { BucketKey } from '../../lib/buckets';

/** The solid mark for a tier in the buckets and their pictures: gold for tier 1 only, then blues from strong to pale, and
 *  grey for the last. The tier is always written beside it or in the Figures. */
export function tierMark(tier: number, count = tierCount()): string {
  if (tier <= 1) return 'var(--text)';
  if (tier >= count && count > 2) return 'var(--chart-none)';
  const blues = count <= 4 ? ['var(--chart-step-3)', 'var(--chart-step-1)'] : ['var(--chart-step-4)', 'var(--chart-step-2)', 'var(--chart-step-1)'];
  return blues[Math.min(tier - 2, blues.length - 1)];
}

/** A bucket's mark on the bar and on its tile: from the darkest for what needs someone first to grey for On ice. Never
 *  gold, which is only for tier 1 and late. */
export function bucketMark(b: BucketKey): { fill: string; ink: string; edge?: boolean } {
  switch (b) {
    case 'today': return { fill: 'var(--text)', ink: 'var(--card)' };
    case 'play': return { fill: 'var(--chart-step-4)', ink: 'var(--chart-on-strong)' };
    case 'cooled': return { fill: 'var(--chart-step-3)', ink: 'var(--chart-on-strong)' };
    case 'missing': return { fill: 'var(--chart-step-2)', ink: 'var(--chart-on-soft)' };
    case 'ready': return { fill: 'var(--chart-step-1)', ink: 'var(--chart-on-soft)' };
    default: return { fill: 'var(--chart-none)', ink: 'var(--chart-on-none)' };
  }
}
