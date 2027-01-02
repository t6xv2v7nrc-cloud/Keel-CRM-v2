// Which way the Pipeline opens (31 December 2026, his brief): Buckets (where everyone is) or List (saved as `classic`), kept per
// person (`pipelineView`, one of their own settings) and in the address (?view=). Search, the stage and the filters belong
// to both. Two things decide for a visit, without touching the setting:
//
//   a link that asks for a list   ?missing=1, ?owner=none, ?sort=triage and so on, from Home, Data health or a bookmark:
//                                 List, so it lands on the very list it always did (`visitView`)
//   people no longer being housed Lost, Housed and All are not in any bucket, so List shows them (`bucketsCanShow`)
//
// Pure: scripts/test-pipeline-view.ts.

import { filtersFromParams, filtersToParams } from './search';
import type { PipelineFilters, StageFilter } from './search';

export type PipelineView = 'buckets' | 'classic';
const isView = (v: string | null): v is PipelineView => v === 'buckets' || v === 'classic';

const HOUSING: ReadonlySet<StageFilter> = new Set<StageFilter>(['active', 'iced', 'lead', 'referred', 'viewing', 'offer']);
/** Buckets hold everyone still being housed and nobody else. */
export const bucketsCanShow = (f: Pick<PipelineFilters, 'stage'>): boolean => HOUSING.has(f.stage);

/** The view an address asks for: its own ?view=, else what it carries; null leaves it to the person's setting. A search on
 *  its own works in both. */
export function visitView(p: URLSearchParams): PipelineView | null {
  const v = p.get('view');
  if (isView(v)) return v;
  if (p.has('sort') || p.has('dir')) return 'classic';
  if ([...filtersToParams({ ...filtersFromParams(p), q: '' }).keys()].length) return 'classic';
  return p.has('bucket') || p.has('pick') ? 'buckets' : null;
}

/** What is shown. */
export const viewOf = (f: Pick<PipelineFilters, 'stage'>, visit: PipelineView | null, mine: PipelineView): PipelineView =>
  (bucketsCanShow(f) ? visit ?? mine : 'classic');

/** ?view= is written only when the rest of the address would not open the same view by itself. */
export function withView(p: URLSearchParams, visit: PipelineView | null, mine: PipelineView): URLSearchParams {
  p.delete('view');
  const want = visit ?? mine;
  if ((visitView(p) ?? mine) !== want) p.set('view', want);
  return p;
}
