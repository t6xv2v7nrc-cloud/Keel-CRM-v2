import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, CardHeader, Empty, Help, Icon, Menu, PageHeader } from '../../components/ui';
import type { CardBadge, IconName } from '../../components/ui';
import { financesView } from '../../lib/places';
import type { FinancesView } from '../../lib/places';
import { useApplicants, useDeals, usePlacements, useProperties, useProviders, useReceivables } from '../../lib/hooks';
import { placementsFrom, placementToDo } from '../../lib/placements';
import { PlacementPanel } from './Placement';
import { money, moneyFee, shortDay } from '../../lib/format';
import { awaitingSignUp, financesCsv, fromHousingOfficer, ghostTotal, incentiveFor, isOpen, KIND_LABEL, lettingFeeFor, owed, periodDay, periods, placementOf, POTENTIAL_STEPS, potentials, potentialTotals, totals } from '../../lib/money';
import { saveFile } from '../../lib/files';
import type { ReceivableDraft } from '../../lib/money';
import { keelKeepsWords, keelMoney, splitsToRecord } from '../../lib/financesToDo';
import type { FinanceTask, KeelMoney } from '../../lib/financesToDo';
import { councilOf, isActive } from '../../lib/search';
import type { Applicant, Provider, Receivable, ReceivableKind } from '../../lib/types';
import { FinancesNeedsUpdate, MoneyNeedsUpdate, MoneyRow, ReceivableForm, StepAction, useMoneyActions } from './Money';
import { useFinanceTasks, useKeelParts } from './useFinanceTasks';
import { PotentialList } from './Potential';
import { MoneyCalendar } from './Calendar';
import { Tip } from '../guide/Guide';
import { FinanceCharts } from './Charts';

const select = 'min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]';

type View = FinancesView;
/** The pages of Finances, in its one menu. It opens on what is owed and what to do next. */
const VIEWS: Array<{ key: View; label: string; icon: IconName; blurb: string }> = [
  { key: 'owed', label: 'Owed', icon: 'pound', blurb: 'What is owed, and what to do next' },
  { key: 'glance', label: 'At a glance', icon: 'trend', blurb: 'Keel\'s money in pictures' },
  { key: 'potential', label: 'Potential', icon: 'trend', blurb: 'Offers and viewings, if they come good' },
  { key: 'paid', label: 'Paid', icon: 'check', blurb: 'What came in, and the accountant\'s file' },
  { key: 'placements', label: 'Placements', icon: 'home', blurb: 'Every move-in and its split' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar', blurb: 'When money falls due' },
];

const firstName = (a: Applicant | null | undefined) => a?.full_name.trim().split(/\s+/)[0] ?? 'the client';

/** Finances (December 2026 rework): Keel's money at the top (owed now, coming, came in, with Keel's part of split
 *  incentives), then what to do next, then the lists: owed, potential (offers and viewings), paid, placements, calendar. */
export function MoneyPage() {
  const [params, setParams] = useSearchParams();
  const view = financesView(params.get('view'));
  const openDeal = params.get('deal');
  const setView = (v: View, extra: Record<string, string> = {}) => setParams(v === 'owed' && !Object.keys(extra).length ? {} : { view: v, ...extra });
  const { receivables, ready, full } = useReceivables();
  const { data: applicants = [] } = useApplicants();
  const { providers } = useProviders();
  const { deals } = useDeals();
  const { data: properties = [] } = useProperties();
  const { placements, full: placementsFull } = usePlacements();
  const { partOf, partnerInvoices } = useKeelParts();
  const [kind, setKind] = useState<'all' | ReceivableKind>('all');
  const [payer, setPayer] = useState('any');
  const [adding, setAdding] = useState<ReceivableDraft | null>(null);
  const [addKind, setAddKind] = useState<ReceivableKind>('letting_fee');
  const [clientName, setClientName] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const byId = useMemo(() => new Map(applicants.map((a) => [a.id, a])), [applicants]);
  const t = totals(receivables);
  const pots = useMemo(() => potentials(deals, receivables, properties, providers), [deals, receivables, properties, providers]);
  const pt = potentialTotals(pots);
  const ghost = ghostTotal(receivables, pots);
  const keel = useMemo(() => keelMoney(receivables, partOf), [receivables, partOf]);
  const placed = useMemo(() => placementsFrom(deals, placements, receivables, providers), [deals, placements, receivables, providers]);
  const splits = useMemo(() => (placementsFull ? splitsToRecord(placed) : { views: [], amount: 0 }), [placed, placementsFull]);
  const tasks = useFinanceTasks();
  // active clients with no viewing booked yet: they have no fee to count
  const noViewing = applicants.filter((a) => isActive(a) && !deals.some((d) => d.applicant_id === a.id && POTENTIAL_STEPS.includes(d.status))).length;
  const waitingSignUp = useMemo(() => owed(receivables).filter((r) => awaitingSignUp(r)), [receivables]);
  const done = receivables.filter((r) => !isOpen(r));
  const list = useMemo(() => {
    const base = view === 'paid'
      ? receivables.filter((r) => !isOpen(r)).sort((a, b) => (b.paid_on ?? b.updated_at).localeCompare(a.paid_on ?? a.updated_at))
      : owed(receivables).filter((r) => !awaitingSignUp(r));
    return base.filter((r) => (kind === 'all' || r.kind === kind) && (payer === 'any' || r.payer === payer));
  }, [receivables, view, kind, payer]);
  const shown = view === 'paid' ? done : owed(receivables).filter((r) => !awaitingSignUp(r));
  const payers = [...new Set(shown.map((r) => r.payer))].sort();
  const providerOf = (r: Receivable) => providers.find((p) => p.id === r.provider_id) ?? null;

  /** Start a fee or incentive for a client, filled in from where they were placed. */
  const start = () => {
    const client = applicants.find((a) => a.full_name.toLowerCase() === clientName.trim().toLowerCase());
    if (!client) return;
    const { base, provider, rentPcm } = placementOf(client.id, deals, properties, providers);
    setAdding(addKind === 'letting_fee' ? lettingFeeFor({ ...base, provider, rentPcm }) : incentiveFor({ ...base, council: councilOf(client), fromOfficer: fromHousingOfficer(client) }));
    setAddOpen(false);
  };
  const addingFor = adding ? byId.get(adding.applicant_id) ?? null : null;
  // what is late or waiting on the pages put away, so the menu says so
  const lateTasks = tasks.filter((x) => x.late).length;
  const toFinish = placementsFull ? placed.filter((v) => placementToDo(v).length > 0) : [];
  const badges: Partial<Record<View, CardBadge>> = {
    // here it is on the page already, so it is only counted from the others
    owed: view === 'owed' ? undefined : { count: tasks.length, late: lateTasks > 0, what: lateTasks ? `to do, ${lateTasks} late` : 'to do' },
    potential: { count: waitingSignUp.length, what: 'waiting for sign up' },
    placements: { count: toFinish.length, late: toFinish.some((v) => v.flags.some((f) => f.tone === 'red')), what: toFinish.length === 1 ? 'sign-up to finish' : 'sign-ups to finish' },
  };
  const here = VIEWS.find((v) => v.key === view)!;

  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-5 p-4 pb-24 sm:p-6">
      <PageHeader icon="pound" title="Finances" help="money"
        sub={ready ? <>{money(t.owed)} owed{t.overdueCount > 0 && <> · <strong className="text-[var(--gold-ink)]">{money(t.overdue)} overdue</strong></>}{tasks.length > 0 && <> · {tasks.length} to do</>}</> : undefined}>
        {ready && (<>
          <Menu label={here.label} name="Finances page" icon={here.icon} items={VIEWS.map((v) => ({ key: v.key, label: v.label, sub: v.blurb, icon: v.icon, on: view === v.key, badge: badges[v.key],
            // a sign-up to finish is one of Do next's too
            counted: v.key === 'placements', onPick: () => setView(v.key) }))} />
          <Button variant="primary" onClick={() => setAddOpen((v) => !v)} aria-expanded={addOpen}><Icon name="plus" size={16} />Add a fee or incentive</Button>
        </>)}
      </PageHeader>

      {!ready && <MoneyNeedsUpdate />}
      {ready && !full && <FinancesNeedsUpdate />}

      {ready && (
        <>
          {addOpen && (
            <Card className="flex flex-wrap items-end gap-3 p-4">
              <label className="flex min-w-[200px] flex-1 flex-col gap-1">
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">Client</span>
                <input list="keel-money-clients" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Type their name" className={`${select} px-3`} />
                <datalist id="keel-money-clients">{[...applicants].sort((a, b) => a.full_name.localeCompare(b.full_name)).map((a) => <option key={a.id} value={a.full_name} />)}</datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-[var(--ink-muted)]">What</span>
                <select value={addKind} onChange={(e) => setAddKind(e.target.value as ReceivableKind)} className={select}>
                  <option value="letting_fee">Letting fee</option>
                  <option value="incentive">Council incentive</option>
                </select>
              </label>
              <Button variant="primary" disabled={!applicants.some((a) => a.full_name.toLowerCase() === clientName.trim().toLowerCase())} onClick={start}>Fill it in</Button>
            </Card>
          )}
          {adding && (
            <div className="flex flex-col gap-2">
              {addingFor && <div className="text-[13px] text-[var(--ink-muted)]">For {addingFor.full_name}</div>}
              <ReceivableForm initial={adding} council={addingFor ? councilOf(addingFor) : null} onDone={() => { setAdding(null); setClientName(''); }} />
            </div>
          )}

          {view === 'owed' && (<>
          <KeelSummary k={keel} t={t} potential={pt.total} potentialCount={pt.count} ghost={ghost.total} ghostUnknown={ghost.unknown} noViewing={noViewing}
            waitingCount={waitingSignUp.length} onView={setView} />

          <DoNext tasks={tasks} byId={byId} providerOf={providerOf} partnerInvoices={partnerInvoices}
            onPlacement={(dealId) => setView('placements', dealId ? { deal: dealId } : { flagged: '1' })} />

          <Tip id="finances" />
          </>)}

          {view === 'glance' && <FinanceCharts receivables={receivables} pots={pots} />}
          {view === 'potential' && (
            <div className="flex flex-col gap-4">
              {waitingSignUp.length > 0 && (
                <Card>
                  <CardHeader icon="clock" title="Offers, waiting for sign up" sub={`${money(waitingSignUp.reduce((s, r) => s + (r.amount ?? 0), 0))} · not owed until they sign`} />
                  <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] px-4 py-0 sm:px-5">
                    {waitingSignUp.map((r) => <MoneyRow key={r.id} r={r} client={byId.get(r.applicant_id) ?? null} provider={providerOf(r)} />)}
                  </ul>
                </Card>
              )}
              <PotentialList pots={pots} byId={byId} totals={pt} />
            </div>
          )}
          {view === 'placements' && <PlacementsList views={placed} splits={splits} full={placementsFull} providers={providers} nameOf={(id) => byId.get(id)?.full_name ?? 'Client'}
            openDeal={openDeal} startFlagged={params.get('flagged') === '1'} startUnfinished={params.get('flagged') === 'signup'} startGuide={params.get('splits') === '1'}
            councilOf={(id) => { const c = byId.get(id); return c ? councilOf(c) : null; }}
            providerOf={(v) => { const x = placementOf(v.deal.applicant_id, deals, properties, providers); return x.placed?.id === v.deal.id ? x.provider?.id ?? null : null; }}
            officerClient={(id) => { const c = byId.get(id); return c ? fromHousingOfficer(c) : false; }} />}
          {view === 'calendar' && <MoneyCalendar receivables={receivables} byId={byId} providers={providers} />}

          {(view === 'owed' || view === 'paid') && (
            <Card>
              {shown.length > 3 && (
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-3 sm:px-5">
                  <div role="group" aria-label="Fees or incentives" className="flex rounded-md border border-[var(--line-strong)] bg-[var(--surface-2)] p-0.5">
                    {([['all', 'All'], ['incentive', 'Incentives'], ['letting_fee', 'Letting fees']] as const).map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                        className={`rounded px-3 py-1.5 text-[13px] font-medium ${kind === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>{label}</button>
                    ))}
                  </div>
                  {payers.length > 1 && (
                    <select aria-label="Who pays" value={payer} onChange={(e) => setPayer(e.target.value)} className={`${select} min-w-0`}>
                      <option value="any">Anyone paying</option>
                      {payers.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  )}
                  {view === 'paid' && list.length > 0 && (
                    <span className="ml-auto text-[13px] text-[var(--ink-muted)]">
                      {moneyFee(list.filter((r) => r.status === 'paid').reduce((s, r) => s + (r.amount ?? 0), 0))} paid in this list
                    </span>
                  )}
                </div>
              )}
              {list.length === 0 ? (
                <Empty icon="check" title={receivables.length === 0 ? 'Nothing recorded yet' : view === 'paid' ? 'Nothing paid yet' : shown.length ? 'Nothing in this view' : 'Nothing owed right now'}>
                  {receivables.length === 0
                    ? 'When a client is marked as moved in on their Progress, the letting fee is added here by itself, with its due date. Add incentives from the client\'s page, or with Add a fee or incentive.'
                    : shown.length ? 'Change the filters above to see more.'
                      : view === 'owed' ? 'Everything signed up has been paid. Offers waiting for sign up are under Potential.' : 'Paid fees and incentives show here.'}
                </Empty>
              ) : (
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] px-4 py-0 sm:px-5">
                  {list.map((r) => <MoneyRow key={r.id} r={r} client={byId.get(r.applicant_id) ?? null} provider={providerOf(r)} />)}
                </ul>
              )}
            </Card>
          )}

          {view === 'paid' && <AccountantExport receivables={receivables} nameOf={(id) => byId.get(id)?.full_name ?? ''} />}
        </>
      )}
    </div>
  );
}

/** One figure on the summary: a button that opens its list. On a phone the label and figure share a line. */
function Figure({ label, value, sub, warn = false, onClick }: { label: string; value: string; sub: ReactNode; warn?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="flex min-w-0 flex-col gap-0.5 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)] sm:px-5 sm:py-4">
      <span className="flex items-baseline justify-between gap-3 sm:flex-col sm:items-start sm:gap-0.5">
        <span className="text-[13px] font-medium text-[var(--ink-muted)]">{label}</span>
        <span className="tabular-nums text-[22px] font-semibold leading-tight text-[var(--ink)] sm:text-[26px]">{value}</span>
      </span>
      <span className={`text-[13px] ${warn ? 'font-semibold text-[var(--gold-ink)]' : 'text-[var(--ink-muted)]'}`}>{sub}</span>
    </button>
  );
}

/** The top of Finances: owed now, coming, came in this month, each with Keel's part where a partner shares it, and the
 *  ghost total (everything owed plus every offer and viewing) on one line under them. */
function KeelSummary({ k, t, potential, potentialCount, ghost, ghostUnknown, noViewing, waitingCount, onView }: {
  k: KeelMoney; t: ReturnType<typeof totals>; potential: number; potentialCount: number; ghost: number; ghostUnknown: number; noViewing: number;
  waitingCount: number; onView: (v: View) => void;
}) {
  const coming = potential + k.signing;
  const owedSub = [
    t.overdueCount ? `${money(t.overdue)} overdue` : t.owedCount ? `${t.owedCount} ${t.owedCount === 1 ? 'item' : 'items'}, nothing overdue` : 'Nothing owed',
    keelKeepsWords(k.owed, k.owedKeel, k.owedUnrecorded),
  ].filter(Boolean).join(' · ');
  return (
    <Card className="overflow-hidden">
      <div className="grid divide-y divide-[var(--line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Figure label="Owed now" value={money(t.owed)} warn={t.overdueCount > 0} onClick={() => onView('owed')} sub={owedSub} />
        <Figure label="Coming" value={money(coming)} onClick={() => onView('potential')}
          sub={[waitingCount ? `${waitingCount} on ${waitingCount === 1 ? 'an offer' : 'offers'}, waiting for sign up` : null,
            potentialCount ? `fees from ${potentialCount} ${potentialCount === 1 ? 'client' : 'clients'} at a viewing or offer` : null].filter(Boolean).join(' · ') || 'No viewings or offers yet'} />
        <Figure label="Came in this month" value={money(k.paidMonth)} onClick={() => onView('paid')}
          sub={[keelKeepsWords(k.paidMonth, k.paidMonthKeel, k.paidMonthUnrecorded, true),
            `${money(k.paidYear)} since 6 April`].filter(Boolean).join(' · ')} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--line)] bg-[var(--surface-2)] px-4 py-2.5 text-[13px] text-[var(--ink-muted)] sm:px-5">
        <span>Ghost total <strong className="tabular-nums text-[var(--ink)]">{money(ghost)}</strong>: owed plus every offer and viewing, if they all came good.</span>
        {ghostUnknown > 0 && <span>{ghostUnknown} {ghostUnknown === 1 ? 'fee' : 'fees'} not known yet.</span>}
        {noViewing > 0 && <span>{noViewing} active {noViewing === 1 ? 'client has' : 'clients have'} no viewing yet.</span>}
        <Help topic="ghost" />
      </div>
    </Card>
  );
}

// ── Do next ─────────────────────────────────────────────────────────

/** The "Do next" card: money to chase, invoices to raise, claims to submit, rents to check, sign-ups to finish. The
 *  first five show; the rest open with Show all. */
function DoNext({ tasks, byId, providerOf, partnerInvoices, onPlacement }: {
  tasks: FinanceTask[]; byId: Map<string, Applicant>; providerOf: (r: Receivable) => Provider | null; partnerInvoices: (r: Receivable) => boolean;
  onPlacement: (dealId: string | null) => void;
}) {
  const [all, setAll] = useState(false);
  const late = tasks.filter((x) => x.late).length;
  if (!tasks.length) {
    return (
      <p className="m-0 flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[14px] text-[var(--ink-muted)]">
        <Icon name="check" size={16} className="text-[var(--accent)]" />Nothing to chase, invoice or claim right now.
      </p>
    );
  }
  const shown = all ? tasks : tasks.slice(0, 5);
  return (
    <Card>
      <CardHeader icon="bolt" title="Do next" help="moneyNext" badge={{ count: tasks.length, late: late > 0, what: late ? 'to do, some late' : 'to do' }}
        sub={late ? `${late} late` : undefined} />
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] px-4 py-0 sm:px-5">
        {shown.map((x) => x.r
          ? <MoneyTask key={x.key} task={x} r={x.r} client={byId.get(x.r.applicant_id) ?? null} provider={providerOf(x.r)} viaPartner={partnerInvoices(x.r)} />
          : (
            <li key={x.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <TaskIcon late={x.late} />
              <span className="min-w-0 flex-1 basis-[220px] text-[14px] text-[var(--ink)]">
                {x.view ? <>Finish <Link to={`/applicants/${x.view.deal.applicant_id}`} className="font-semibold hover:underline">{firstName(byId.get(x.view.deal.applicant_id))}</Link>&apos;s sign-up: {listWords(placementToDo(x.view))}</>
                  : <>{x.count} older {x.count === 1 ? 'placement is' : 'placements are'} missing sign-up details (who it is split with, the split in writing)</>}
              </span>
              <Button className="ml-10 min-h-0 px-3 py-1.5 text-[13px] sm:ml-0" onClick={() => onPlacement(x.view?.deal.id ?? null)}>{x.view ? 'Finish the sign-up' : 'See them'}</Button>
            </li>
          ))}
      </ul>
      {tasks.length > 5 && (
        <div className="border-t border-[var(--line)] px-4 py-2 sm:px-5">
          <button type="button" onClick={() => setAll((v) => !v)} className="text-[13px] font-medium text-[var(--link)] hover:underline">
            {all ? 'Show fewer' : `Show all ${tasks.length}`}
          </button>
        </div>
      )}
    </Card>
  );
}

function TaskIcon({ late }: { late: boolean }) {
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded"
      style={late ? { background: 'var(--gold-soft)', color: 'var(--gold-ink)' } : { background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
      <Icon name={late ? 'alert' : 'arrowRight'} size={14} strokeWidth={2.2} />
    </span>
  );
}

/** One money task in words, with the button that does it. */
function MoneyTask({ task, r, client, provider, viaPartner }: { task: FinanceTask; r: Receivable; client: Applicant | null; provider: Provider | null; viaPartner: boolean }) {
  const a = useMoneyActions(r, provider, client);
  const amount = r.amount != null ? moneyFee(r.amount) : 'the amount (not set yet)';
  const who = client ? <Link to={`/applicants/${client.id}`} className="font-semibold hover:underline">{firstName(client)}</Link> : 'the client';
  const what = KIND_LABEL[r.kind].toLowerCase();
  const days = task.days ?? 0;
  const lateWords = task.late ? `, ${days} ${days === 1 ? 'day' : 'days'} late` : r.due_on ? `, due ${shortDay(`${r.due_on}T12:00:00`)}` : '';
  const words = task.kind === 'chase' ? <>Chase {r.payer} for {amount} ({what} for {who}){lateWords}</>
    : task.kind === 'invoice' ? <>Raise the invoice to {r.payer} for {amount} ({what} for {who}){lateWords}</>
      : task.kind === 'claim' ? <>Claim the incentive from {r.payer}: {amount} for {who}</>
        : <>Check {who}&apos;s first month&apos;s rent came in: {r.payer}&apos;s fee of {amount} follows it</>;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <TaskIcon late={task.late} />
      <span className="min-w-0 flex-1 basis-[220px] text-[14px] text-[var(--ink)]">{words}</span>
      <div className="ml-10 flex flex-wrap items-center gap-2 sm:ml-0">
        <StepAction step={task.kind === 'first_rent' ? 'first_rent' : task.kind as 'chase' | 'invoice' | 'claim'} r={r} a={a} />
        {(task.kind === 'chase' || viaPartner) && (
          <Button busy={a.busy} className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => a.set('paid', { paid_on: new Date().toISOString().slice(0, 10) })}>
            <Icon name="check" size={14} />Mark paid
          </Button>
        )}
      </div>
    </li>
  );
}

const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Fees and incentives in a period as a spreadsheet for the accountant. */
function AccountantExport({ receivables, nameOf }: { receivables: Receivable[]; nameOf: (id: string) => string }) {
  const options = useMemo(() => periods(), []);
  const [key, setKey] = useState(options[0].key);
  const period = options.find((p) => p.key === key) ?? options[0];
  const count = receivables.filter((r) => { const d = periodDay(r); return d >= period.from && d <= period.to; }).length;
  const download = () => saveFile(`keel-finances-${period.key === 'all' ? 'all' : `${period.from}-to-${period.to}`}.csv`,
    financesCsv(receivables, period, nameOf), 'text/csv;charset=utf-8');
  return (
    <Card fold="finances.accountant">
      <CardHeader icon="file" title="For your accountant" help="accountant" />
      <div className="flex flex-wrap items-end gap-3 p-4 sm:px-5">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] font-medium text-[var(--ink-muted)]">Period</span>
          <select value={key} onChange={(e) => setKey(e.target.value)} className={select}>
            {options.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        <Button disabled={!count} onClick={download}><Icon name="download" size={16} />Download spreadsheet</Button>
        <span className="pb-2.5 text-[13px] text-[var(--ink-muted)]">{count} {count === 1 ? 'fee or incentive' : 'fees and incentives'}</span>
      </div>
    </Card>
  );
}

/** Every placement, newest move-in first: who invoices, the split in writing, Keel's share; the flagged ones are counted.
 *  `openDeal` (from Do next) opens that one's sign-up and scrolls to it. */
function PlacementsList({ views, splits, full, providers, nameOf, councilOf, providerOf, officerClient, openDeal, startFlagged, startUnfinished, startGuide }: {
  views: ReturnType<typeof placementsFrom>; splits: ReturnType<typeof splitsToRecord>; full: boolean; providers: Provider[]; nameOf: (id: string) => string; councilOf: (id: string) => string | null;
  providerOf: (v: ReturnType<typeof placementsFrom>[number]) => string | null; officerClient: (id: string) => boolean; openDeal: string | null; startFlagged: boolean; startUnfinished: boolean; startGuide: boolean;
}) {
  const [onlyFlagged, setOnlyFlagged] = useState(startFlagged);
  const [justSignUps, setJustSignUps] = useState(startUnfinished);
  const [guide, setGuide] = useState(startGuide);
  const [later, setLater] = useState<string[]>([]);
  useEffect(() => {
    if (!openDeal) return;
    const t = window.setTimeout(() => document.getElementById(`placement-${openDeal}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    return () => window.clearTimeout(t);
  }, [openDeal, views.length]);
  const red = views.filter((v) => v.flags.some((f) => f.tone === 'red'));
  const unfinished = full ? views.filter((v) => placementToDo(v).length > 0) : [];
  const shown = justSignUps ? unfinished : onlyFlagged ? views.filter((v) => v.flags.some((f) => f.tone !== 'grey') || unfinished.includes(v)) : views;
  if (!views.length) return <Card><Empty icon="check" title="No placements yet">When a client is marked as moved in on their Progress, their placement shows here.</Empty></Card>;
  const panel = (v: (typeof views)[number], open: boolean, onSaved?: () => void) => (
    <PlacementPanel view={v} full={full} providers={providers} clientName={nameOf(v.deal.applicant_id)} council={councilOf(v.deal.applicant_id)}
      defaultProviderId={providerOf(v)} defaultRoute={officerClient(v.deal.applicant_id) ? 'officer' : null} startOpen={open} onSaved={onSaved} />
  );
  // the guided list: one split at a time, the next opening once this one is saved or left for later
  const left = splits.views.filter((v) => !later.includes(v.deal.id));
  const now = guide ? left[0] ?? null : null;
  if (now) {
    return (
      <Card>
        <CardHeader icon="pound" title="Splits to record" sub={`${left.length} left · ${money(left.reduce((s, v) => s + (v.incentive?.amount ?? 0), 0))}`}>
          <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => setGuide(false)}>Stop here</Button>
        </CardHeader>
        <div className="flex flex-col gap-3 p-4">
          <p className="m-0 text-[13px] text-[var(--ink-muted)]">Who gets what of this incentive? Keel never guesses a split: it counts whole in Keel&apos;s part until you record it.</p>
          <div key={now.deal.id}>{panel(now, true)}</div>
          <button type="button" onClick={() => setLater((x) => [...x, now.deal.id])} className="w-fit text-[13px] font-medium text-[var(--link)] hover:underline">I don&apos;t know this one yet, show the next</button>
        </div>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {splits.views.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-4 py-3 text-[14px]" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <Icon name="alert" size={16} className="shrink-0" />
          <span className="min-w-0 flex-1 basis-[220px]">{splits.views.length} {splits.views.length === 1 ? 'incentive has' : 'incentives have'} no split recorded, {money(splits.amount)} in all. Until they do, Keel&apos;s part is shown as &quot;up to&quot;.</span>
          <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => { setLater([]); setGuide(true); }}>Record {splits.views.length === 1 ? 'it' : 'them one by one'}</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-[14px]">
        <span className="text-[var(--ink-muted)]">{views.length} {views.length === 1 ? 'placement' : 'placements'}</span>
        {red.length > 0 && <span className="font-semibold" style={{ color: 'var(--danger)' }}>{red.length} with an incentive and no split in writing</span>}
        {unfinished.length > 0 && <span style={{ color: 'var(--note-fg)' }}>{unfinished.length} {unfinished.length === 1 ? 'sign-up' : 'sign-ups'} to finish</span>}
        <label className="ml-auto flex items-center gap-2 text-[var(--ink)]">
          <input type="checkbox" checked={onlyFlagged || justSignUps} onChange={(e) => { setOnlyFlagged(e.target.checked); setJustSignUps(false); }} className="h-4 w-4 accent-[var(--accent)]" />
          Only those needing something
        </label>
      </div>
      {shown.map((v) => (
        <div key={v.deal.id} id={`placement-${v.deal.id}`} className="scroll-mt-[var(--land)]">
          {panel(v, v.deal.id === openDeal)}
        </div>
      ))}
    </div>
  );
}
