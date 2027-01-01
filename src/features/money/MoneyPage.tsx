import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, DoFirst, Empty, Help, Icon, MAIN_BUTTON, Menu, PageHeader, PenRule, Ruled, Tabs, WordSelect, WORD_LINK } from '../../components/ui';
import type { CardBadge, IconName } from '../../components/ui';
import { financesView } from '../../lib/places';
import type { FinancesView } from '../../lib/places';
import { useApplicants, useDeals, usePlacements, useProperties, useProviders, useReceivables } from '../../lib/hooks';
import { placementsFrom, placementToDo } from '../../lib/placements';
import { PlacementPanel } from './Placement';
import { money, moneyFee } from '../../lib/format';
import { ALL_IN } from '../../lib/names';
import { awaitingSignUp, financesCsv, fromHousingOfficer, ghostTotal, incentiveFor, isOpen, lettingFeeFor, owed, periodDay, periods, placementOf, POTENTIAL_STEPS, potentials, potentialTotals, totals } from '../../lib/money';
import { saveFile } from '../../lib/files';
import type { MoneyStep, ReceivableDraft } from '../../lib/money';
import { keelKeepsWords, keelMoney, splitsToRecord, taskWords } from '../../lib/financesToDo';
import type { FinanceTask, KeelMoney } from '../../lib/financesToDo';
import type { KeelPart } from '../../lib/placements';
import { councilOf, isActive } from '../../lib/search';
import type { Applicant, Provider, Receivable, ReceivableKind } from '../../lib/types';
import { FinancesNeedsUpdate, MoneyNeedsUpdate, MarkPaid, MoneyRow, ReceivableForm, StepAction, useMoneyActions } from './Money';
import { useFinanceTasks, useKeelParts } from './useFinanceTasks';
import { PotentialList } from './Potential';
import { MoneyCalendar } from './Calendar';
import { FinanceCharts } from './Charts';

const select = 'min-h-[40px] max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]';

type View = FinancesView;
/** The pages of Finances, in its one menu. It opens on what is owed and what to do next. */
const VIEWS: Array<{ key: View; label: string; icon: IconName; blurb: string }> = [
  { key: 'owed', label: 'Owed', icon: 'pound', blurb: 'What is owed, and what to do next' },
  { key: 'glance', label: 'At a glance', icon: 'trend', blurb: 'Charts of what came in and what is owed' },
  { key: 'potential', label: 'Potential', icon: 'trend', blurb: 'Offers and viewings, if they go ahead' },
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
  const add = () => setAddOpen((v) => !v);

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
    <div className="keel-wide flex flex-col gap-5">
      <PageHeader title="Finances" help="money" tip="finances" tight
        sub={ready ? <>{money(t.owed)} owed{t.overdueCount > 0 && <>, <strong className="keel-late">{money(t.overdue)} late</strong></>}</> : undefined}>
        {ready && (<>
          <Menu label={here.label} before={<span className={view === 'owed' ? '' : 'max-sm:hidden'}>View: </span>} name="Finances page" items={VIEWS.map((v) => ({ key: v.key, label: v.label, sub: v.blurb, icon: v.icon, on: view === v.key, badge: badges[v.key],
            // a sign-up to finish is one of the things to do too
            counted: v.key === 'placements', onPick: () => setView(v.key) }))} />
          {/* on a phone it waits further down, with the list it adds to */}
          <Button onClick={add} aria-expanded={addOpen} className="max-md:hidden"><Icon name="plus" size={17} />Add a fee or incentive</Button>
        </>)}
      </PageHeader>

      {!ready && <MoneyNeedsUpdate />}
      {ready && !full && <FinancesNeedsUpdate />}

      {ready && (
        <div className="keel-money">
          {view === 'owed' && (<>
            <ToDo tasks={tasks} byId={byId} providerOf={providerOf} partOf={partOf} partnerInvoices={partnerInvoices}
              onPlacement={(dealId) => setView('placements', dealId ? { deal: dealId } : { flagged: '1' })} />
            <KeelSummary k={keel} t={t} potential={pt.total} potentialCount={pt.count} ghost={ghost.total} ghostUnknown={ghost.unknown} noViewing={noViewing}
              waitingCount={waitingSignUp.length} onView={setView} onOwed={() => document.getElementById('who-owes')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          </>)}

          {view === 'glance' && <div className="is-full"><FinanceCharts receivables={receivables} pots={pots} /></div>}
          {view === 'potential' && (
            <div className="is-full flex flex-col gap-8">
              {waitingSignUp.length > 0 && (
                <Ruled title="Offers, waiting for sign up" side={<span className="text-[15px] text-[var(--quiet)]">{keel.signing > 0 && `${money(keel.signing)}, `}not owed until they sign</span>}>
                  <ul className="m-0 list-none p-0">
                    {waitingSignUp.map((r) => <MoneyRow key={r.id} r={r} client={byId.get(r.applicant_id) ?? null} provider={providerOf(r)} />)}
                  </ul>
                </Ruled>
              )}
              <PotentialList pots={pots} byId={byId} totals={pt} />
            </div>
          )}
          {view === 'placements' && <div className="is-full"><PlacementsList views={placed} splits={splits} full={placementsFull} providers={providers} nameOf={(id) => byId.get(id)?.full_name ?? 'Client'}
            openDeal={openDeal} startFlagged={params.get('flagged') === '1'} startUnfinished={params.get('flagged') === 'signup'} startGuide={params.get('splits') === '1'}
            councilOf={(id) => { const c = byId.get(id); return c ? councilOf(c) : null; }}
            providerOf={(v) => { const x = placementOf(v.deal.applicant_id, deals, properties, providers); return x.placed?.id === v.deal.id ? x.provider?.id ?? null : null; }}
            officerClient={(id) => { const c = byId.get(id); return c ? fromHousingOfficer(c) : false; }} /></div>}
          {view === 'calendar' && <div className="is-full"><MoneyCalendar receivables={receivables} byId={byId} providers={providers} /></div>}

          <Button onClick={add} aria-expanded={addOpen} className="is-full min-h-[50px] md:hidden"><Icon name="plus" size={17} />Add a fee or incentive</Button>
          {(addOpen || adding) && (
            <div className="is-full is-add flex flex-col gap-5">
              {addOpen && (
                <Ruled title="Add a fee or incentive" list={false} side={<button type="button" onClick={() => setAddOpen(false)} className={WORD_LINK}>Close</button>}>
                  <div className="flex flex-wrap items-end gap-3 pt-4">
                    <label className="flex min-w-[200px] flex-1 flex-col gap-1">
                      <span className="text-[14px] text-[var(--quiet)]">Client</span>
                      <input autoFocus list="keel-money-clients" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Type their name" className={`${select} px-3`} />
                      <datalist id="keel-money-clients">{[...applicants].sort((a, b) => a.full_name.localeCompare(b.full_name)).map((a) => <option key={a.id} value={a.full_name} />)}</datalist>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[14px] text-[var(--quiet)]">What</span>
                      <select value={addKind} onChange={(e) => setAddKind(e.target.value as ReceivableKind)} className={select}>
                        <option value="letting_fee">Letting fee</option>
                        <option value="incentive">Council incentive</option>
                      </select>
                    </label>
                    <Button disabled={!applicants.some((a) => a.full_name.toLowerCase() === clientName.trim().toLowerCase())} onClick={start}>Fill it in</Button>
                  </div>
                </Ruled>
              )}
              {adding && (
                <Ruled title={addingFor ? `For ${addingFor.full_name}` : undefined} list={false}>
                  <div className="pt-4"><ReceivableForm initial={adding} council={addingFor ? councilOf(addingFor) : null} onDone={() => { setAdding(null); setClientName(''); }} /></div>
                </Ruled>
              )}
            </div>
          )}

          {(view === 'owed' || view === 'paid') && (
            <div id="who-owes" className="is-full scroll-mt-[var(--land)]">
              <Ruled title={view === 'owed' ? 'Who owes what' : 'What came in'} side={shown.length > 3 ? (
                <div className="flex flex-wrap items-center gap-x-5">
                  <Tabs label="Fees or incentives" value={kind} onPick={setKind} options={[{ key: 'all', label: 'All' }, { key: 'incentive', label: 'Incentives' }, { key: 'letting_fee', label: 'Letting fees' }]} />
                  {payers.length > 1 && (
                    <WordSelect label="Who pays" value={payer} onChange={setPayer}>
                      <option value="any">Anyone paying</option>
                      {payers.map((p) => <option key={p} value={p}>{p}</option>)}
                    </WordSelect>
                  )}
                </div>
              ) : undefined}>
                {view === 'paid' && shown.length > 3 && list.length > 0 && (
                  <p className="m-0 border-b border-[var(--line)] py-3 text-[15px] text-[var(--quiet)]">
                    <strong className="tabular-nums text-[var(--text)]">{moneyFee(list.filter((r) => r.status === 'paid').reduce((s, r) => s + (r.amount ?? 0), 0))}</strong> paid in this list
                  </p>
                )}
                {list.length === 0 ? (
                  <Empty title={receivables.length === 0 ? 'Nothing recorded yet' : view === 'paid' ? 'Nothing paid yet' : shown.length ? 'Nothing in this view' : 'Nothing owed right now'}>
                    {receivables.length === 0
                      ? 'When a client is marked as moved in on their Progress, the letting fee is added here by itself, with its due date. Add incentives from the client\'s page, or with Add a fee or incentive.'
                      : shown.length ? 'Pick All, or anyone paying, above to see more.'
                        : view === 'owed' ? 'Everything signed up has been paid. Offers waiting for sign up are under Potential.' : 'Paid fees and incentives show here.'}
                  </Empty>
                ) : (
                  <ul className="m-0 list-none p-0">
                    {list.map((r) => <MoneyRow key={r.id} r={r} client={byId.get(r.applicant_id) ?? null} provider={providerOf(r)} />)}
                  </ul>
                )}
              </Ruled>
            </div>
          )}

          {view === 'paid' && <div className="is-full"><AccountantExport receivables={receivables} nameOf={(id) => byId.get(id)?.full_name ?? ''} /></div>}
        </div>
      )}
    </div>
  );
}

/** One figure, and the way in to its list: across the page on a computer, a row with the figure at its end on a phone. */
function Figure({ label, value, late, children, onClick }: { label: string; value: string; late?: string; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="keel-figure group text-left">
      <span className="inline-flex items-center gap-2 text-[15.5px] font-semibold text-[var(--text)] [grid-area:label] group-hover:underline lg:text-[var(--action)]">{label}<Icon name="arrowRight" size={17} className="shrink-0 max-lg:hidden" /></span>
      <span className="text-[22px] font-bold leading-none tabular-nums text-[var(--text)] [grid-area:value] lg:text-[30px]" style={{ fontFamily: 'var(--font-display)' }}>{value}</span>
      <span className="min-w-0 text-[14.5px] leading-snug text-[var(--quiet)] [grid-area:words]">{late && <><span className="keel-late">{late}</span>{'. '}</>}{children}</span>
      <Icon name="arrowRight" size={19} className="text-[var(--action)] [grid-area:go] lg:hidden" />
    </button>
  );
}

/** Keel's money in four figures: owed now, coming, came in this month, each with Keel's part where a partner shares it, and
 *  what it comes to if every offer and viewing goes ahead. */
function KeelSummary({ k, t, potential, potentialCount, ghost, ghostUnknown, noViewing, waitingCount, onView, onOwed }: {
  k: KeelMoney; t: ReturnType<typeof totals>; potential: number; potentialCount: number; ghost: number; ghostUnknown: number; noViewing: number;
  waitingCount: number; onView: (v: View) => void; onOwed: () => void;
}) {
  // one sentence after another, each with its full stop but the last
  const say = (...parts: Array<string | null | false>) => parts.filter(Boolean).join('. ');
  return (
    <section aria-label="Keel's money" className="keel-figures is-full">
      <div className="[grid-column:1/-1] lg:hidden"><PenRule /></div>
      <Help topic="ghost" />
      <Figure label="Owed now" value={money(t.owed)} late={t.overdueCount ? `${money(t.overdue)} late` : undefined} onClick={onOwed}>
        {say(!t.overdueCount && (t.owedCount ? `${t.owedCount} ${t.owedCount === 1 ? 'item' : 'items'}, none late` : 'Nothing owed'), keelKeepsWords(k.owed, k.owedKeel, k.owedUnrecorded))}
      </Figure>
      <Figure label="Coming" value={money(potential + k.signing)} onClick={() => onView('potential')}>
        {say(waitingCount > 0 && `${waitingCount} ${waitingCount === 1 ? 'offer' : 'offers'} waiting for sign up`,
          potentialCount > 0 && `Fees from ${potentialCount} ${potentialCount === 1 ? 'client' : 'clients'} at a viewing or offer`) || 'No viewings or offers yet'}
      </Figure>
      <Figure label="Came in this month" value={money(k.paidMonth)} onClick={() => onView('paid')}>
        {say(keelKeepsWords(k.paidMonth, k.paidMonthKeel, k.paidMonthUnrecorded, true), `${money(k.paidYear)} since 6 April`)}
      </Figure>
      <Figure label={ALL_IN} value={money(ghost)} onClick={() => onView('glance')}>
        {say('Owed, viewings and offers', ghostUnknown > 0 && `${ghostUnknown} ${ghostUnknown === 1 ? 'fee' : 'fees'} not known yet`,
          noViewing > 0 && `${noViewing} ${noViewing === 1 ? 'client has' : 'clients have'} no viewing yet`)}
      </Figure>
    </section>
  );
}

// ── What to do ──────────────────────────────────────────────────────

const MORE = 4;
type TaskProps = { tasks: FinanceTask[]; byId: Map<string, Applicant>; providerOf: (r: Receivable) => Provider | null; partOf: (r: Receivable) => KeelPart; partnerInvoices: (r: Receivable) => boolean;
  onPlacement: (dealId: string | null) => void };

/** The first thing to do in its box (money to chase, an invoice to raise, a claim to submit, a rent to check, a sign-up to
 *  finish), then the rest as a list beside it: the first four, and the others behind one button. */
function ToDo({ tasks, byId, onPlacement, ...p }: TaskProps) {
  const [all, setAll] = useState(false);
  const [first, ...rest] = tasks;
  if (!first) {
    return <DoFirst plain className="is-full" title={<span className="inline-flex items-center gap-2.5"><Icon name="check" size={24} strokeWidth={2.4} className="text-[var(--good)]" />Nothing to do here</span>}>Nothing to chase, invoice or claim right now.</DoFirst>;
  }
  const late = rest.filter((x) => x.late).length, clientOf = (x: FinanceTask) => (x.applicantId ? byId.get(x.applicantId) ?? null : null);
  return (
    <>
      <Help topic="moneyNext" />
      <FirstTask task={first} client={clientOf(first)} onPlacement={onPlacement} {...p} />
      {rest.length > 0 && (
        <Ruled title={<>Then these <span className="ml-1.5 whitespace-nowrap text-[15px] font-normal text-[var(--quiet)]" style={{ fontFamily: 'var(--font-body)' }}>{rest.length} more{late ? `, ${late} late` : ''}</span></>}>
          {(all ? rest : rest.slice(0, MORE)).map((x) => <NextTask key={x.key} task={x} client={clientOf(x)} onPlacement={onPlacement} {...p} />)}
          {rest.length > MORE && (
            <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={`${WORD_LINK} self-start`}>
              {all ? 'Show fewer' : `Show the other ${rest.length - MORE}`}<Icon name="chevronDown" size={16} className={all ? 'rotate-180' : ''} />
            </button>
          )}
        </Ruled>
      )}
    </>
  );
}

type OneTask = Omit<TaskProps, 'tasks' | 'byId'> & { task: FinanceTask; client: Applicant | null };
const NO_MONEY = { kind: 'letting_fee', payer: '' } as Receivable; // a sign-up to finish has no fee of its own; its buttons are never drawn

function FirstTask({ task, client, providerOf, partOf, partnerInvoices, onPlacement }: OneTask) {
  const r = task.r, a = useMoneyActions(r ?? NO_MONEY, r ? providerOf(r) : null, client);
  const w = taskWords(task, firstName(client), r && partOf(r));
  return (
    <DoFirst className="self-start" label="Do this first" title={w.title} late={w.late ?? undefined} actions={<>
      {r ? <StepAction main step={task.kind as MoneyStep} r={r} a={a} />
        : <button type="button" className={MAIN_BUTTON} onClick={() => onPlacement(task.view?.deal.id ?? null)}>{task.view ? 'Finish the sign-up' : 'See them'}</button>}
      {r && (task.kind === 'chase' || partnerInvoices(r)) && <MarkPaid a={a} />}
      {client && <Link to={`/applicants/${client.id}`} className={WORD_LINK}>Open {firstName(client)}<Icon name="arrowRight" size={17} /></Link>}
    </>}>{w.line}</DoFirst>
  );
}

/** One of the rest. An invoice to raise or a sign-up to finish opens its page, so the whole line is the way in; what is done
 *  right here has its buttons in words under it. */
function NextTask({ task, client, providerOf, partOf, partnerInvoices, onPlacement }: OneTask) {
  const r = task.r, a = useMoneyActions(r ?? NO_MONEY, r ? providerOf(r) : null, client);
  const w = taskWords(task, firstName(client), r && partOf(r));
  const line = (
    <span className="min-w-0 flex-1">
      <span className="block text-[16px] font-semibold text-[var(--text)]">{w.title}</span>
      <span className="block text-[14.5px] leading-snug text-[var(--quiet)]">{w.late && <><span className="keel-late">{w.late}</span>{'. '}</>}{w.line}</span>
    </span>
  );
  const look = 'flex w-full items-center gap-4 border-b border-[var(--line)] py-3 text-left', go = <Icon name="arrowRight" size={19} className="shrink-0 text-[var(--action)]" />;
  if (!r) return <button type="button" className={look} onClick={() => onPlacement(task.view?.deal.id ?? null)}>{line}{go}</button>;
  if (task.kind === 'invoice') return <Link to={`/finances/invoice/${r.id}`} className={look}>{line}{go}</Link>;
  return (
    <div className="border-b border-[var(--line)] pb-1 pt-3">
      {line}
      <div className="flex flex-wrap gap-x-5">
        <StepAction step={task.kind as MoneyStep} r={r} a={a} />
        {(task.kind === 'chase' || partnerInvoices(r)) && <MarkPaid a={a} />}
      </div>
    </div>
  );
}

/** Fees and incentives in a period as a spreadsheet for the accountant. */
function AccountantExport({ receivables, nameOf }: { receivables: Receivable[]; nameOf: (id: string) => string }) {
  const options = useMemo(() => periods(), []);
  const [key, setKey] = useState(options[0].key);
  const period = options.find((p) => p.key === key) ?? options[0];
  const count = receivables.filter((r) => { const d = periodDay(r); return d >= period.from && d <= period.to; }).length;
  const download = () => saveFile(`keel-finances-${period.key === 'all' ? 'all' : `${period.from}-to-${period.to}`}.csv`,
    financesCsv(receivables, period, nameOf), 'text/csv;charset=utf-8');
  return (
    <Ruled title="For your accountant" list={false}>
      <Help topic="accountant" />
      <div className="flex flex-wrap items-end gap-3 pt-4">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] font-medium text-[var(--quiet)]">Period</span>
          <select value={key} onChange={(e) => setKey(e.target.value)} className={select}>
            {options.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        <Button disabled={!count} onClick={download}><Icon name="download" size={16} />Download spreadsheet</Button>
        <span className="pb-2.5 text-[13px] text-[var(--quiet)]">{count} {count === 1 ? 'fee or incentive' : 'fees and incentives'}</span>
      </div>
    </Ruled>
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
  if (!views.length) return <Ruled title="Placements"><Empty title="No placements yet">When a client is marked as moved in on their Progress, their placement shows here.</Empty></Ruled>;
  const panel = (v: (typeof views)[number], open: boolean, onSaved?: () => void) => (
    <PlacementPanel view={v} full={full} providers={providers} clientName={nameOf(v.deal.applicant_id)} council={councilOf(v.deal.applicant_id)}
      defaultProviderId={providerOf(v)} defaultRoute={officerClient(v.deal.applicant_id) ? 'officer' : null} startOpen={open} onSaved={onSaved} />
  );
  // the guided list: one split at a time, the next opening once this one is saved or left for later
  const left = splits.views.filter((v) => !later.includes(v.deal.id));
  const now = guide ? left[0] ?? null : null;
  if (now) {
    return (
      <Ruled title="Splits to record" list={false} side={<span className="flex flex-wrap items-center gap-x-5 text-[15px] text-[var(--quiet)]">{left.length} left, {money(left.reduce((s, v) => s + (v.incentive?.amount ?? 0), 0))}
        <button type="button" className={WORD_LINK} onClick={() => setGuide(false)}>Stop here</button></span>}>
        <div className="flex flex-col gap-3 pt-4">
          <p className="m-0 text-[15px] text-[var(--quiet)]">Who gets what of this incentive? Keel never guesses a split: it counts whole in Keel&apos;s part until you record it.</p>
          <div key={now.deal.id}>{panel(now, true)}</div>
          <button type="button" onClick={() => setLater((x) => [...x, now.deal.id])} className={`${WORD_LINK} w-fit`}>I don&apos;t know this one yet, show the next</button>
        </div>
      </Ruled>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {splits.views.length > 0 && (
        <div className="keel-note flex flex-wrap items-center gap-x-4 gap-y-2 py-1 text-[15px]">
          <span className="min-w-0 flex-1 basis-[220px]">{splits.views.length} {splits.views.length === 1 ? 'incentive has' : 'incentives have'} no split recorded, {money(splits.amount)} in all. Until they do, Keel&apos;s part is shown as &quot;up to&quot;.</span>
          <Button onClick={() => { setLater([]); setGuide(true); }}>Record {splits.views.length === 1 ? 'it' : 'them one by one'}</Button>
        </div>
      )}
      <Ruled title="Placements" side={
        <label className="flex min-h-[44px] items-center gap-2.5 text-[15px] text-[var(--text)]">
          <input type="checkbox" checked={onlyFlagged || justSignUps} onChange={(e) => { setOnlyFlagged(e.target.checked); setJustSignUps(false); }} className="h-5 w-5 accent-[var(--action)]" />
          Only those needing something
        </label>}>
        <p className="m-0 border-b border-[var(--line)] py-3 text-[15px] text-[var(--quiet)]">
          {views.length} {views.length === 1 ? 'placement' : 'placements'}
          {red.length > 0 && <>, <strong className="font-semibold text-[var(--late)]">{red.length} with an incentive and no split in writing</strong></>}
          {unfinished.length > 0 && <>, <strong className="font-semibold text-[var(--text)]">{unfinished.length} {unfinished.length === 1 ? 'sign-up' : 'sign-ups'} to finish</strong></>}
        </p>
        {shown.map((v) => (
          <div key={v.deal.id} id={`placement-${v.deal.id}`} className="scroll-mt-[var(--land)] border-b border-[var(--line)] py-3">
            {panel(v, v.deal.id === openDeal)}
          </div>
        ))}
      </Ruled>
    </div>
  );
}
