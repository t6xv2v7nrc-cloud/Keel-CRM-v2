import { OK_KIND, okWords } from '../../lib/healthOk';
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Button, Card, CardHeader, CountUp, DoFirst, Donut, Empty, FigureLink, HeadingOnly, Help, Icon, Legend, MAIN_BUTTON, Meter, PageHeader, PageSkeleton, Ruled, Sparkline, UrgentChip, WORD_LINK,
} from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useApplicants, useDeals, useMatchOptions, usePeople, useProperties, useProviders, useReceivables, useRecentActivity } from '../../lib/hooks';
import { longDay, money, timeAgo } from '../../lib/format';
import { ghostTotal, potentials, totals as moneyTotals } from '../../lib/money';
import { effectiveTier, isActive, isUrgent } from '../../lib/search';
import { matchesForProperty } from '../../lib/matchRules';
import { addDays, isoDay } from '../../lib/days';
import { stepsDue } from '../../lib/nextStep';
import { tierColor, tierCount, tierLabel, tierNumbers } from '../../lib/tiering';
import { clientCounts } from '../../lib/counts';
import type { StageFilter } from '../../lib/search';
import type { Activity } from '../../lib/types';
import { ThisWeek } from './ThisWeek';
import { MorningSummary } from './MorningSummary';
import { WaitingOnUs } from './WaitingOnUs';
import { LongerTargets, WeeklyTargets } from './Targets';
import { AwaitingProviders } from '../requests/AwaitingProviders';
import { MoneyOwedSummary } from '../money/Money';
import { GettingStarted, WhatsNewCard } from '../guide/Guide';
import { MachineCard } from '../triage/Triage';
import { useMachine } from '../triage/useTriage';
import { nextLink, nextSentence, nextWords } from '../../lib/nextThing';
import { ALL_IN } from '../../lib/names';
import { openCard } from '../../lib/collapse';
import { NeedsPush } from './NeedsPush';
import { ToDoCard } from '../tasks/Tasks';

const firstName = (a: { full_name: string }) => a.full_name.trim().split(/\s+/)[0] || 'them';
const FUNNEL: Array<{ stage: StageFilter; label: string }> = [
  { stage: 'lead', label: 'Lead' }, { stage: 'referred', label: 'Referred' }, { stage: 'viewing', label: 'Viewing' },
  { stage: 'offer', label: 'Offer' }, { stage: 'iced', label: 'On ice' }, { stage: 'housed', label: 'Housed' },
];

/** Home, once the clients and homes have been read: never "0 active clients" while they are on their way. */
export function DashboardPage() {
  const clients = useApplicants();
  const homes = useProperties();
  if (clients.isLoading || homes.isLoading) return <PageSkeleton />;
  if (!clients.data) return <HeadingOnly title="Home" />; // or it would say nothing is waiting
  return <Home />;
}

function Home() {
  const people = usePeople();
  const navigate = useNavigate();
  // Home opens on the one thing to do, then what needs someone and the four figures; the rest is behind More on Home
  // (/?more=1 opens it)
  const [params, setParams] = useSearchParams();
  const more = params.get('more') === '1';
  const { data: applicants = [] } = useApplicants();
  const { data: properties = [] } = useProperties();
  const { data: recent = [] } = useRecentActivity(10);

  const nameOf = useMemo(() => {
    const m = new Map(applicants.map((a) => [a.id, a.full_name]));
    return (id: string) => m.get(id) ?? null;
  }, [applicants]);

  const active = useMemo(() => applicants.filter((a) => isActive(a)), [applicants]); // on ice are paused
  const tiers = useMemo(() => {
    const counts = new Map<number, number>(tierNumbers().map((t) => [t, 0]));
    for (const a of active) counts.set(effectiveTier(a), (counts.get(effectiveTier(a)) ?? 0) + 1);
    return tierNumbers().map((t) => ({ label: tierLabel(t), value: counts.get(t) ?? 0, color: tierColor(t, tierCount()) }));
  }, [active]);
  const urgent = active.filter(isUrgent).length;

  // New clients per day, last 14 days
  const newPerDay = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => addDays(i - 13));
    const counts = new Map(days.map((d) => [d, 0]));
    for (const a of applicants) {
      const d = isoDay(new Date(a.created_at));
      if (counts.has(d)) counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    return days.map((d) => counts.get(d) ?? 0);
  }, [applicants]);
  const newThisWeek = newPerDay.slice(-7).reduce((s, n) => s + n, 0);

  // Next steps due today or earlier, set on a client's page or by their progress (a viewing to book, an answer to chase)
  const steps = useMemo(() => stepsDue(applicants), [applicants]);

  // Finances at a glance
  const { receivables, loaded: moneyLoaded, isLoading: moneyLoading } = useReceivables();
  const { deals } = useDeals();
  const { providers } = useProviders();
  const owedNow = moneyTotals(receivables);
  const ghost = useMemo(() => ghostTotal(receivables, potentials(deals, receivables, properties, providers)), [receivables, deals, properties, providers]);

  // the same options as Properties, so the matches worked out there are reused here
  const matchOptions = useMatchOptions();
  const available = properties.filter((p) => p.status === 'void' || p.status === 'under_offer');
  // properties at least one client is a strong match for: the ones worth sending today
  const strongCount = useMemo(
    () => available.filter((p) => matchesForProperty(p, applicants, matchOptions).some((m) => m.strength === 'strong')).length,
    [available, applicants, matchOptions],
  );
  // the same groups as the Pipeline's chips, so the two always agree
  const counts = useMemo(() => clientCounts(applicants), [applicants]);
  const housed = counts.housed;
  const byStage = (s: StageFilter) => (s === 'housed' || s === 'iced' || s === 'active' || s === 'all' ? counts[s] : counts.stage[s] ?? 0);
  // the one thing to do first: whoever is latest, then hottest (the machine's own order)
  const machine = useMachine();
  const start = machine.queue[0] ?? null;
  const others = (machine.late || machine.queue.length) - 1;
  const seeOthers = () => { openCard('home.v2.machine'); setTimeout(() => document.getElementById('home-machine')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const paste = (main: boolean) => <Button variant={main ? 'primary' : 'secondary'} className={main ? 'min-h-[50px] px-5' : 'w-full md:w-auto'} onClick={() => navigate('/bin')}><Icon name="inbox" size={17} />Paste a screenshot</Button>;
  const funnelMax = Math.max(1, ...FUNNEL.map((f) => byStage(f.stage)));

  return (
    <div className="keel-wide flex flex-col gap-7">
      <PageHeader title="Home" help="home" tip="home"
        sub={<>{longDay(new Date())}{urgent > 0 && <>, <Link to="/pipeline?urgency=urgent" className="font-semibold text-[var(--action)] hover:underline">{urgent} urgent</Link></>}</>}>
        {machine.queue.length > 0 && <span className="hidden md:block">{paste(false)}</span>}
      </PageHeader>
      <Help topic="counts" />

      <div className="keel-home">
        <div className="[grid-area:first]">
          {start ? (
            <DoFirst ring={machine.late ? `${machine.late} late` : undefined} title={`Start with ${firstName(start.applicant)}`}
              actions={<>
                <Link to={nextLink(start.applicant.id, start.triage.next!)} className={MAIN_BUTTON}>{nextWords(start.applicant, start.triage.next!).button}</Link>
                {others > 0 && <button type="button" onClick={seeOthers} className={WORD_LINK}>See the other {others}<Icon name="chevronRight" size={17} /></button>}
              </>}>
              {nextSentence(start.applicant, start.triage.next!)}
            </DoFirst>
          ) : (
            <DoFirst title="Nothing is waiting for you" actions={paste(true)}>Put a new referral in the Bin and it shows here.</DoFirst>
          )}
        </div>

        <Ruled title="Needs you now" className="[grid-area:list]">
          <MorningSummary applicants={applicants} />
          <WaitingOnUs applicants={applicants} />
          <MachineCard />
          <NeedsPush applicants={applicants} />
          <ToDoCard steps={steps} />
          <ThisWeek applicants={applicants} />
          <AwaitingProviders applicants={applicants} />
        </Ruled>

        {start && <div className="[grid-area:paste] md:hidden">{paste(false)}</div>}

        {/* four figures, each a way in */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 [grid-area:figures] lg:gap-y-10 lg:pt-4">
          <Link to="/pipeline"><FigureLink value={<CountUp value={active.length} />} label="Active clients" beside={<Sparkline values={newPerDay} />}
            hint={`${newThisWeek} new this week${housed ? `, ${housed} housed` : ''}`} /></Link>
          <Link to="/properties"><FigureLink value={<CountUp value={available.length} />} label="Available properties" hint={`${strongCount} with a strong match`} /></Link>
          <Link to="/finances"><FigureLink value={moneyLoaded ? money(owedNow.owed) : '\u00a0'} label="Owed"
            late={moneyLoaded && owedNow.overdueCount ? `${money(owedNow.overdue)} late` : undefined}
            hint={!moneyLoaded ? (moneyLoading ? undefined : 'Did not load') : owedNow.overdueCount ? undefined : `${owedNow.owedCount} ${owedNow.owedCount === 1 ? 'item' : 'items'}, none late`} /></Link>
          <Link to="/finances?view=potential"><FigureLink value={moneyLoaded ? money(ghost.total) : '\u00a0'} label={ALL_IN} hint="Owed, viewings and offers" /></Link>
        </div>

        {/* what is put away says so when money inside is late */}
        <Ruled className="[grid-area:more]">
          <Card>
            <CardHeader title={more ? 'Less on Home' : 'More on Home'} open={more} onToggle={() => setParams(more ? {} : { more: '1' }, { replace: true })}
              badge={{ count: moneyLoaded ? owedNow.overdueCount : 0, late: true, what: owedNow.overdueCount === 1 ? 'payment late' : 'payments late' }}
              late={moneyLoaded && owedNow.overdueCount ? `${owedNow.overdueCount} ${owedNow.overdueCount === 1 ? 'payment' : 'payments'} late` : undefined}
              sub={more ? undefined : 'money, targets, your clients, what is new'} />
          </Card>
        </Ruled>
      </div>

      {more && (<>
      <Section title="From Keel">
        <GettingStarted />
        <WhatsNewCard />
      </Section>

      <Section title="Money and targets">
        <MoneyOwedSummary applicants={applicants} />
        <WeeklyTargets />
        <LongerTargets />
      </Section>

      <Section title="Your clients">
          {/* Tiers */}
          <Card fold="home.v2.tiers" startsFolded>
            <CardHeader title="Tiers" sub={`${active.length} active`} help="tiers" badge={{ count: urgent, late: true, what: 'urgent' }}>
              {urgent > 0 && <Link to="/pipeline?urgency=urgent" className="hover:opacity-80"><UrgentChip /></Link>}
              <Link to="/settings" className="text-[13px] text-[var(--action)] hover:underline">Rules</Link>
            </CardHeader>
            <div className="flex flex-wrap items-center gap-6 p-5">
              <Donut size={150} centre={active.length} centreSub="active clients"
                slices={tiers} />
              <Legend slices={tiers}
                onPick={(label) => navigate(`/pipeline?tier=${tiers.findIndex((t) => t.label === label) + 1}`)} />
            </div>
          </Card>

          {/* Pipeline funnel */}
          <Card fold="home.v2.pipeline" startsFolded>
            <CardHeader title="Pipeline" sub={`${applicants.length} clients`}>
              <Link to="/pipeline" className="text-[13px] text-[var(--action)] hover:underline">Open</Link>
            </CardHeader>
            <div className="flex flex-col gap-0.5 p-3">
              {FUNNEL.map((f) => (
                <Meter key={f.stage} label={f.label} value={byStage(f.stage)} max={funnelMax} accent={f.stage === 'housed' || f.stage === 'offer'}
                  onClick={() => navigate(`/pipeline?stage=${f.stage}`)} />
              ))}
              <div className="mt-1 px-2 text-[13px] text-[var(--quiet)]">
                {counts.lost} lost, {counts.all} in all
              </div>
            </div>
          </Card>
      {/* Recent activity */}
      <Card fold="home.v2.activity" startsFolded>
        <CardHeader title="Recent activity" />
        {recent.length === 0 ? (
          <Empty title="No activity yet" action={<Button variant="primary" onClick={() => navigate('/bin')}><Icon name="inbox" size={16} />Open the Bin</Button>}>
            Paste a screenshot or a website enquiry into the Bin to begin: Keel reads it and files the client.
          </Empty>
        ) : (
          <ul className="m-0 grid list-none gap-x-6 p-0 pb-3 @2xl:grid-cols-2">
            {recent.map((act) => {
              const name = act.entity_type === 'applicant' ? nameOf(act.entity_id) : null;
              const inner = (
                <>
                  <Icon name={activityIcon(act)} size={18} className="text-[var(--quiet)]" />
                  <div className="min-w-0">
                    <div className="truncate text-[15px] text-[var(--text)]">{name && (act.kind === 'call' || act.kind === 'whatsapp') ? `${name}: ${act.body}` : act.kind === OK_KIND ? okWords(act.body) : act.body}</div>
                    <div className="text-[13px] text-[var(--quiet)]">{timeAgo(act.created_at)}{people.whoOf(act.actor) ? `, by ${people.whoOf(act.actor)}` : ''}</div>
                  </div>
                </>
              );
              return (
                <li key={act.id} className="min-w-0">
                  {name ? (
                    <Link to={`/applicants/${act.entity_id}`} className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-[var(--soft)]">{inner}</Link>
                  ) : (
                    act.entity_type === 'inbox'
                      ? <Link to="/bin" className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-[var(--soft)]">{inner}</Link>
                      : <div className="flex items-center gap-3 px-3 py-2">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      </Section>
      </>)}
    </div>
  );
}

/** A group of Home's cards under a small heading: two to a row on a wide screen, an opened one full width. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Ruled title={title} list={false}><div className="keel-tiles grid items-start gap-x-12 lg:grid-cols-2">{children}</div></Ruled>;
}

function activityIcon(a: Activity): IconName {
  if (a.kind === 'call') return 'phone';
  if (a.kind === 'whatsapp') return 'chat';
  if (a.kind === 'progress') return 'flag';
  if (a.kind === 'request') return 'send';
  if (a.kind === 'money') return 'pound';
  if (a.kind === 'stage_change') return 'arrowRight';
  if (a.entity_type === 'property') return 'building';
  if (a.kind === 'created') return a.inbox_item_id || a.body.includes('screenshot') ? 'inbox' : 'plus';
  return 'pencil';
}
