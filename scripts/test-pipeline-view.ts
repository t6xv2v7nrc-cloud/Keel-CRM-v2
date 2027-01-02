// Buckets or List (saved as `classic`, its first name): which way the Pipeline opens. Run: npx tsx scripts/test-pipeline-view.ts
import { bucketsCanShow, viewOf, visitView, withView } from '../src/lib/pipelineView';
import type { PipelineView } from '../src/lib/pipelineView';
import { DEFAULT_FILTERS, filtersFromParams } from '../src/lib/search';
import type { StageFilter } from '../src/lib/search';
import { mergeSettings, myPart, DEFAULT_SETTINGS } from '../src/lib/settings';

let failed = 0;
const check = (name: string, ok: boolean, seen?: unknown) => { if (!ok) failed += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got ${JSON.stringify(seen)}`}`); };
const p = (s: string) => new URLSearchParams(s);
/** what an address shows for someone whose own setting is `mine` */
const shows = (s: string, mine: PipelineView = 'buckets') => viewOf(filtersFromParams(p(s)), visitView(p(s)), mine);

check('Buckets is the standard, and it is each person\'s own', DEFAULT_SETTINGS.pipelineView === 'buckets' && 'pipelineView' in myPart(DEFAULT_SETTINGS) && mergeSettings({ pipelineView: 'classic' }, { pipelineView: 'buckets' }).pipelineView === 'buckets' && mergeSettings({}, { pipelineView: 'classic' }).pipelineView === 'classic');
check('a plain address follows the setting', shows('') === 'buckets' && shows('', 'classic') === 'classic');
check('a search on its own works in both', shows('q=example') === 'buckets' && shows('q=example', 'classic') === 'classic');
check('the tools open over either', ['duplicates=1', 'emails=1', 'officers=1', 'outreach=1'].every((x) => shows(x) === 'buckets' && shows(x, 'classic') === 'classic'));
for (const link of ['stage=lost', 'stage=lost&why=quiet', 'missing=1', 'owner=none', 'calls=due', 'progress=cold', 'progress=stuck', 'urgency=urgent', 'tier=2', 'stage=iced', 'stage=viewing', 'sort=triage', 'progress=iced']) {
  check(`a link with ${link} lands on the list`, shows(link) === 'classic', shows(link));
}
check('a link to starred or coloured clients, which Keel no longer has, is ignored', ['starred=1', 'colour=gold', 'starred=1&colour=gold'].every((x) => shows(x) === 'buckets' && shows(x, 'classic') === 'classic'));
check('a link to a bucket opens the buckets, whatever the setting', shows('bucket=cooled', 'classic') === 'buckets');
check('so does a link to the people behind part of a picture', shows('pick=council:Harrow', 'classic') === 'buckets');
check('?view= wins', shows('view=classic') === 'classic' && shows('view=buckets&tier=2') === 'buckets' && shows('view=buckets', 'classic') === 'buckets' && shows('view=sideways') === 'buckets');
check('people no longer being housed are only on the list', (['lost', 'housed', 'all', 'placed', 'fee_invoiced', 'fee_paid'] as StageFilter[]).every((stage) => !bucketsCanShow({ stage }) && viewOf({ stage }, 'buckets', 'buckets') === 'classic'));
check('everyone still being housed can be in the buckets', (['active', 'iced', 'lead', 'referred', 'viewing', 'offer'] as StageFilter[]).every((stage) => bucketsCanShow({ stage })) && bucketsCanShow(DEFAULT_FILTERS));
// the address written back always opens the same view again, and says so only when it has to
let same = 0, all = 0;
for (const rest of ['', 'q=a', 'tier=2', 'stage=lost', 'bucket=play', 'sort=name']) for (const visit of [null, 'buckets', 'classic'] as const) for (const mine of ['buckets', 'classic'] as const) {
  const out = withView(p(rest), visit, mine); all += 1;
  if (viewOf(filtersFromParams(out), visitView(out), mine) === viewOf(filtersFromParams(p(rest)), visit, mine)) same += 1;
}
check('a refresh or a bookmark opens the same view', same === all, [same, all]);
check('the address stays plain when it can', withView(p(''), null, 'buckets').toString() === '' && withView(p('q=a'), 'buckets', 'buckets').toString() === 'q=a' && withView(p('stage=lost'), 'classic', 'buckets').toString() === 'stage=lost' && withView(p(''), 'classic', 'buckets').toString() === 'view=classic');

console.log(failed ? `\n${failed} failed` : '\nAll pipeline view checks pass');
process.exit(failed ? 1 : 0);
