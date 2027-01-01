// Checks for moving clients between stages, why they were lost, how long they have waited, and the funnel (December
// 2026). Made-up people only. Run with: npx tsx scripts/test-stage-rules.ts
import { daysAtStage, iceToReview, lostCounts, lostFrom, lostReasons, moveKind, moveLine, needsReason } from '../src/lib/stageRules';
import { closeLine, CLOSE_REASONS, reopenStage } from '../src/lib/closeReferral';
import { funnelOf, furthest } from '../src/lib/funnel';
import { clientCounts } from '../src/lib/counts';
import { applyFilters, councilOf, DEFAULT_FILTERS, filtersFromParams, filtersToParams, isActive, sortApplicants } from '../src/lib/search';
import { binOrder, binWait } from '../src/lib/viewings';
import { DEFAULT_SETTINGS, setActiveSettings } from '../src/lib/settings';
import type { Applicant, Deal } from '../src/lib/types';

let failed = 0;
const check = (label: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `  (${detail})`}`); if (!ok) failed += 1; };
const throws = (f: () => unknown) => { try { f(); return false; } catch { return true; } };
setActiveSettings(DEFAULT_SETTINGS);
const now = new Date();
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
let n = 0;
const client = (p: Partial<Applicant>) => ({ id: `s${++n}`, full_name: `Client Number${n}`, stage: 'referred', created_at: ago(20), updated_at: ago(1), source: 'website', ...p }) as Applicant;
const deal = (a: Applicant, p: Partial<Deal>) => ({ id: `d${++n}`, applicant_id: a.id, address: '1 Example Road', status: 'sent', viewing_at: null, created_at: ago(10), updated_at: ago(5), ...p }) as Deal;

// ── Moves ──
check('forward needs no reason', moveKind('referred', 'viewing') === 'forward' && !needsReason('referred', 'viewing') && moveLine('referred', 'viewing') === 'Stage referred → viewing');
check('moving back without a reason is refused', throws(() => moveLine('offer', 'viewing')) && throws(() => moveLine('offer', 'viewing', '   ')));
check('with one, it is on the line', moveLine('offer', 'viewing', 'The offer fell through') === 'Stage offer → viewing: The offer fell through');
check('Lost without a reason is refused', throws(() => moveLine('lead', 'lost')));
check('out of Lost is a reopening, back to where they were', moveKind('lost', 'viewing') === 'reopen' && moveLine('lost', 'viewing').startsWith('Reopened: back to viewing') && reopenStage('viewing', false) === 'viewing');

// ── Why lost ──
const g = (b: string) => lostFrom(b)?.group;
check('a rejected referral is "Keel cannot help"', g(closeLine('rejected', 'referred', 'Outside the areas we cover')) === 'cannot');
check('every reason offered has a group of its own, none falls to "No reason recorded"', CLOSE_REASONS.lost.concat(CLOSE_REASONS.rejected).every((r) => g(closeLine('lost', 'lead', r, r === 'Other' ? 'long story' : '')) !== 'none'));
check('found somewhere else, went cold, a duplicate, changed their mind', g(closeLine('lost', 'lead', 'Found somewhere else')) === 'elsewhere' && g('Stage referred → lost (went cold: nothing for 34 days)') === 'quiet'
  && g(closeLine('lost', 'lead', 'A duplicate of another client')) === 'duplicate' && g(closeLine('lost', 'lead', 'Changed their mind')) === 'changed');
check('older wording still reads', g(closeLine('lost', 'viewing', 'Housed elsewhere')) === 'elsewhere' && g('Stage referred → lost') === 'none');
check('lines about other moves are not a loss', lostFrom('Stage lost → referred') === null && lostFrom('Reopened: back to referred (was lost: Stopped replying)') === null);
const a = client({ stage: 'lost' }), b = client({ stage: 'lost' }), c = client({ stage: 'referred' });
const why = lostReasons([a, b, c], [
  { entity_id: a.id, body: closeLine('lost', 'lead', 'Stopped replying'), created_at: ago(9), actor: 'u1' }, { entity_id: a.id, body: closeLine('lost', 'lead', 'Changed their mind'), created_at: ago(2), actor: 'u2' },
  { entity_id: c.id, body: closeLine('lost', 'lead', 'Stopped replying'), created_at: ago(9), actor: 'u1' }]);
check('the newest reason counts, with who and when', why.get(a.id)?.group === 'changed' && why.get(a.id)?.by === 'u2' && why.get(a.id)?.at === ago(2));
check('a reopened client is no longer lost', !why.has(c.id) && isActive(c));
check('the groups add up to the Lost figure', lostCounts(why.values()).reduce((s, x) => s + x.n, 0) === clientCounts([a, b, c]).lost);

// ── Waiting ──
check('days at a stage come from the last move', daysAtStage({ stage_changed_at: ago(12.5), created_at: ago(90) }, now) === 12 && daysAtStage({ stage_changed_at: null, created_at: ago(3.1) }, now) === 3);
const old = client({ stage_changed_at: ago(40) }), newer = client({ stage_changed_at: ago(2) });
check('longest at their stage first, and the filter', sortApplicants([newer, old], 'instage', 1)[0].id === old.id && applyFilters([newer, old], { ...DEFAULT_FILTERS, atStage: '30' }).map((x) => x.id).join() === old.id);
const f = { ...DEFAULT_FILTERS, stage: 'lost' as const, lost: 'quiet' as const, atStage: '14' as const };
check('the new filters survive a refresh', JSON.stringify(filtersFromParams(filtersToParams(f))) === JSON.stringify(f));
const iced = client({ iced_at: ago(45), iced_until: null }), dated = client({ iced_at: ago(45), iced_until: '2099-01-01' }), fresh = client({ iced_at: ago(5), iced_until: null });
check('on ice with no date for 30 days is listed; with a date, or newer, is not', iceToReview([iced, dated, fresh], 30, now).map((x) => x.id).join() === iced.id && !iceToReview([iced], 0, now).length);
check('the Bin: late after 4 working hours, not over a weekend', binWait(new Date(2026, 9, 20, 9, 0).toISOString(), new Date(2026, 9, 20, 14, 0)).late && !binWait(new Date(2026, 9, 23, 17, 0).toISOString(), new Date(2026, 9, 26, 9, 30)).late);
{
  const now = new Date(2026, 9, 21, 14, 0);
  const came = (id: string, h: number) => ({ id, created_at: new Date(2026, 9, 21, 14 - h, 0).toISOString() });
  const day = (id: string, d: number) => ({ id, created_at: new Date(2026, 9, d, 10, 0).toISOString() });
  check('the Bin: waiting too long comes first, the longest wait at the top, the rest as they came',
    binOrder([came('new', 1), day('tue', 20), came('newer', 2), day('mon', 19)], now).map((x) => x.id).join() === 'mon,tue,new,newer');
  check('the Bin: nobody is lost from the order', binOrder([came('a', 0), came('b', 3)], now).length === 2 && binOrder([], now).length === 0);
}

// ── Funnel ──
const f1 = client({ source: 'officer' }), f2 = client({}), f3 = client({ stage: 'lost' }), f4 = client({ stage: 'placed', source: 'officer' }), f5 = client({ created_at: ago(200) });
const deals = [deal(f1, { status: 'viewing', viewing_at: ago(1) }), deal(f3, { status: 'fell_through', viewing_at: ago(4), viewing_outcome: 'offered' }), deal(f4, { status: 'moved_in', move_in_on: ago(2) })];
const all = [f1, f2, f3, f4, f5];
const fn = funnelOf(all, deals, { from: new Date(now.getTime() - 90 * 86_400_000), to: new Date(now.getTime() + 1000) }, councilOf);
check('each step holds everyone who got that far, whatever came after', fn.steps.map((s) => s.n).join() === '4,3,3,2,1', fn.steps.map((s) => s.n).join());
check('a lost client still counts for the offer they reached', furthest(f3, [deals[1]]) === 3);
const whole = funnelOf(all, deals, { from: null, to: new Date(now.getTime() + 1000) }, councilOf);
check('"where they are now" is the Pipeline\'s own count', JSON.stringify(whole.now) === JSON.stringify(clientCounts(all)));
check('by source: how many came and how many moved in', fn.sources.find((s) => s.key === 'officer')?.n === 2 && fn.sources.find((s) => s.key === 'officer')?.moved === 1);
check('days to moving in: from coming in to the day', fn.steps[4].days === 18, String(fn.steps[4].days));

console.log(failed ? `\n${failed} failed` : '\nAll stage and funnel checks passed');
process.exit(failed ? 1 : 0);
