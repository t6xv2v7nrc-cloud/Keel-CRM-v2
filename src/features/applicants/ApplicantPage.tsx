import { OK_KIND, okWords } from '../../lib/healthOk';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useNoteViewed } from '../../lib/securityHooks';
import { Button, Card, CardHeader, Empty, Help, Ruled, WORD_LINK, Icon, PageSkeleton, useToast } from '../../components/ui';
import { sentKey, useActivities, useApplicant, useApplicants, useCalls, useLocated, useMatchOptions, useNotDuplicates, usePeople, useProperties, useProspectContext, useProviders, useSaveSettings, useSentOnWhatsApp, useSettings, useTasks } from '../../lib/hooks';
import { brief } from '../../lib/propertyMatch';
import { backupsForApplicant, bestForClient, closeMatches, matchesForApplicant, ruledMatch } from '../../lib/matchRules';
import { AskChip, FitBadge, GapsNote, IncomeTag, ProspectTag, ProspectWhy, RuleWarnings } from '../properties/MatchBits';
import { Backups, sizeNote, StopChips } from '../properties/Backups';
import { gapsOf, prospectFor } from '../../lib/prospects';
import { billsWords } from '../../lib/whatsapp';
import type { Prospect, ProspectContext } from '../../lib/prospects';
import type { Hidden, RuledPropertyMatch } from '../../lib/matchRules';
import { OfficerMatchesLink } from '../properties/ShareLinks';
import { activeSettings } from '../../lib/settings';
import { asSentences, timeAgo } from '../../lib/format';
import { isActive, isIced } from '../../lib/search';
import { callState, dayWord } from '../../lib/calls';
import type { Activity, Applicant, Property } from '../../lib/types';
import { CallsNeedUpdate } from '../calls/CallsPage';
import { ClientDetails } from './ClientDetails';
import { ClientFacts, ClientFirst, ClientHeader } from './ClientTop';
import { ProfileCard } from './ProfileCard';
import { NotesCard } from './NotesCard';
import { CHANNEL_ICON } from './channelIcon';
import { CHANNEL_LABEL, readNote } from '../../lib/contacts';
import { LhaChip } from '../properties/Lha';
import { rentShown } from '../../lib/lha';
import { SentTag, WhatsAppLink } from '../properties/WhatsApp';
import { AreaKey, LazyMap } from '../map/MapView';
import { ProviderKey } from '../properties/ProviderTag';
import { lookOf, sharesOf } from '../../lib/providerColours';
import { NextStepRow, ProgressCard } from '../progress/Progress';
import { RequestButton } from '../requests/RequestSheet';
import { MoneyCard } from '../money/Money';
import { duplicateGroups } from '../../lib/duplicates';
import { openCard, useFold } from '../../lib/collapse';
import { TasksFor } from '../tasks/Tasks';
import { isDue, isLate } from '../../lib/tasks';
import { CLIENT_CARDS, cardOrder, clientFold, isStandardOrder, moveCard } from '../../lib/clientLayout';
import type { ClientCard } from '../../lib/clientLayout';
import { anchorKey, clientAreas, placeKey } from '../../lib/geo';
import { TriageCard } from '../triage/Triage';
import { useTriage } from '../triage/useTriage';

export function ApplicantPage() {
  const { id } = useParams<{ id: string }>();
  const { data: applicant, isLoading } = useApplicant(id);
  useNoteViewed(applicant?.id); // who opened whose record, for the activity log in Settings
  if (isLoading) return <PageSkeleton />;
  if (!applicant) return <div className="grid min-h-[50vh] place-items-center text-[var(--quiet)]">Client not found.</div>;
  return <ClientPage key={applicant.id} applicant={applicant} />;
}

function ClientPage({ applicant }: { applicant: Applicant }) {
  const { id } = applicant;
  const triage = useTriage(applicant);
  const { data: activities = [] } = useActivities('applicant', id);
  const { calls, ready: callsReady } = useCalls();
  const { settings } = useSettings();
  const save = useSaveSettings();
  const { toast } = useToast();
  const [order, setOrder] = useState<ClientCard[] | null>(null); // while arranging, ahead of the saved setting
  const { hash } = useLocation();
  useEffect(() => {
    // "/applicants/x#notes" opens that card: how Home's lists land on the thing to do
    const key = hash.slice(1) as ClientCard;
    if (!CLIENT_CARDS.some((c) => c.key === key)) return;
    openCard(clientFold(key));
    setTimeout(() => document.getElementById(`card-${key}`)?.scrollIntoView({ block: 'start' }), 80);
  }, [hash]);

  const mine = calls.filter((c) => c.applicant_id === applicant.id);
  const cards = order ?? cardOrder(settings.clientPageOrder);
  const arrange = (next: ClientCard[]) => {
    setOrder(next);
    save.mutate({ scope: 'me', value: { ...settings, clientPageOrder: next } }, {
      onError: (e) => toast(`Could not save the order: ${(e as Error).message}`, 'danger'),
    });
  };

  const card: Record<ClientCard, ReactNode> = {
    profile: <ProfileCard applicant={applicant} />,
    notes: <NotesCard applicant={applicant} activities={activities} calls={mine} />,
    progress: <ProgressCard applicant={applicant} />,
    finances: <MoneyCard applicant={applicant} />,
    suitable: <SuitablePropertiesCard applicant={applicant} />,
    details: <ClientDetails applicant={applicant} />,
    nextstep: <NextStepCard applicant={applicant} ready={callsReady} />,
    timeline: <TimelineCard activities={activities} />,
  };

  return (
    <div className="keel-wide flex flex-col gap-6">
      <ClientHeader applicant={applicant} />
      <div className="keel-client">
        <ClientFirst applicant={applicant} activities={activities} triage={triage}
          arrange={(done) => <ArrangePanel order={cards} onChange={arrange} onDone={done} />} />
        <ClientFacts applicant={applicant} />
        <div className="flex min-w-0 flex-col gap-5 [grid-area:cards]">
          <DuplicateNote applicant={applicant} />
          <Ruled>
            {/* Keel's read of them: how hot, where on the line, everything to do in order */}
            <TriageCard applicant={applicant} />
            {cards.map((k) => <div key={k} id={`card-${k}`} className="scroll-mt-[var(--land)] empty:hidden lg:scroll-mt-20">{card[k]}</div>)}
          </Ruled>
        </div>
      </div>
    </div>
  );
}

/** Move the client page's cards up and down; the order is this person's own and follows them between devices. */
function ArrangePanel({ order, onChange, onDone }: { order: ClientCard[]; onChange: (next: ClientCard[]) => void; onDone: () => void }) {
  const label = (k: ClientCard) => CLIENT_CARDS.find((c) => c.key === k)?.label ?? k;
  const arrow = 'grid h-9 w-9 place-items-center rounded-md border border-[var(--edge)] text-[var(--text)] hover:border-[var(--action)] disabled:opacity-30';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">Arrange the cards</h2><Help topic="arrange" />
        <Button variant="primary" onClick={onDone}>Done</Button>
      </div>
      <ol className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {order.map((k, i) => (
          <li key={k} className="flex items-center gap-2 py-1.5">
            <span className="w-5 text-right tabular-nums text-[13px] text-[var(--quiet)]">{i + 1}</span>
            <span className="min-w-0 flex-1 text-[15px] text-[var(--text)]">{label(k)}</span>
            <button type="button" className={arrow} disabled={i === 0} onClick={() => onChange(moveCard(order, k, -1))} aria-label={`Move ${label(k)} up`}>
              <Icon name="chevronDown" size={16} className="rotate-180" />
            </button>
            <button type="button" className={arrow} disabled={i === order.length - 1} onClick={() => onChange(moveCard(order, k, 1))} aria-label={`Move ${label(k)} down`}>
              <Icon name="chevronDown" size={16} />
            </button>
          </li>
        ))}
      </ol>
      {!isStandardOrder(order) && (
        <button type="button" onClick={() => onChange(cardOrder([]))} className={`${WORD_LINK} self-start`}>Use the standard order</button>
      )}
    </div>
  );
}

/** Everything that has happened with the client, newest first. */
function TimelineCard({ activities }: { activities: Activity[] }) {
  const fold = useFold(clientFold('timeline'), false);
  return (
    <Card>
      <CardHeader title="Timeline" sub={`${activities.length} events`} help="timeline" open={fold.open} onToggle={fold.toggle} />
      {fold.open && (
        <div className="p-4 sm:p-5">
          {activities.length === 0 ? (
            <p className="m-0 text-[15px] text-[var(--quiet)]">Nothing on their timeline yet. Save a note and it shows here.</p>
          ) : (
            <ul className="relative m-0 flex list-none flex-col gap-4 p-0">
              <span aria-hidden className="absolute bottom-1 left-[4px] top-1 w-px bg-[var(--edge)]" />
              {activities.map((act) => <TimelineRow key={act.id} act={act} />)}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function TimelineRow({ act }: { act: Activity }) {
  const { whoOf } = usePeople();
  const who = whoOf(act.actor);
  const fromScreenshot = act.body.includes('screenshot') || act.inbox_item_id != null;
  const isCall = act.kind === 'call';
  const isWhatsApp = act.kind === 'whatsapp';
  const isProgress = act.kind === 'progress' || act.kind === 'request' || act.kind === 'money';
  const note = act.kind === 'contact' || act.kind === 'note' ? readNote(act) : null;
  return (
    <li className="relative flex gap-3 pl-5">
      <span aria-hidden className="absolute left-0 top-1.5 h-[9px] w-[9px] rounded-full ring-2 ring-[var(--card)]"
        style={{ background: isCall || isWhatsApp || isProgress || note ? 'var(--chart)' : fromScreenshot ? 'var(--quiet)' : 'var(--edge)' }} />
      <div className="min-w-0 flex-1">
        <LongText text={note ? note.text : act.kind === OK_KIND ? okWords(act.body) : act.body} />
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--quiet)]">
          {note && <Icon name={CHANNEL_ICON[note.channel]} size={12} />}
          <span>{note ? (note.channel === 'note' ? 'Note' : CHANNEL_LABEL[note.channel]) : isCall ? 'Call' : isWhatsApp ? 'WhatsApp' : act.kind === 'request' ? 'Request' : act.kind === 'shared' ? 'Shared' : act.kind === 'money' ? 'Finances' : isProgress ? 'Progress' : act.kind === OK_KIND ? 'Checked' : act.kind.replace('_', ' ')}</span>
          <span>{timeAgo(act.created_at)}{who ? `, by ${who}` : ''}</span>
          {fromScreenshot && <span className="rounded bg-[var(--soft)] px-1.5 py-0.5 text-[12px] text-[var(--text)]">from the Bin</span>}
        </div>
      </div>
    </li>
  );
}

/** A timeline line, cut short when it is long (a whole pasted message), with Show more. */
function LongText({ text, max = 220 }: { text: string; max?: number }) {
  const [all, setAll] = useState(false);
  const long = text.length > max;
  return (
    <div className="whitespace-pre-wrap break-words text-[15px] text-[var(--text)]">
      {long && !all ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text}
      {long && (
        <button type="button" onClick={() => setAll((v) => !v)} className="ml-1.5 whitespace-nowrap text-[13px] text-[var(--action)] hover:underline">
          {all ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

// ── Possibly the same person as another client ─────────────────────

function DuplicateNote({ applicant }: { applicant: Applicant }) {
  const { data: all = [] } = useApplicants();
  const { pairs, ready } = useNotDuplicates();
  const group = useMemo(() => (ready ? duplicateGroups(all, pairs).find((g) => g.clients.some((c) => c.id === applicant.id)) : undefined), [all, applicant.id, pairs, ready]);
  if (!group) return null;
  const others = group.clients.filter((c) => c.id !== applicant.id);
  return (
    <div role="note" className="keel-note flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-[14px]">
      <Icon name="layers" size={16} className="shrink-0" />
      <span className="min-w-0 flex-1 basis-[220px]">
        {group.sure ? 'Looks like the same person as ' : 'May be the same person as '}
        {others.map((c, i) => (
          <span key={c.id}>{i ? ' and ' : ''}<Link to={`/applicants/${c.id}`} className="font-medium underline">{c.full_name}</Link></span>
        ))}
        {' '}({group.reasons.join(', ')}).
      </span>
      <Link to="/pipeline?duplicates=1" className="inline-block font-medium underline">Review and merge</Link>
    </div>
  );
}

// ── Next step, and calls kept quietly underneath ───────────────────

function NextStepCard({ applicant, ready }: { applicant: Applicant; ready: boolean }) {
  const fold = useFold(clientFold('nextstep'), false);
  const next = applicant.next_call_at;
  const state = callState(applicant, undefined); // due today or before (never while on ice)
  const due = state.kind === 'due' ? state : null;
  const { tasks } = useTasks();
  const theirs = tasks.filter((t) => t.applicant_id === applicant.id && !t.done_at);
  const dueTasks = theirs.filter((t) => isDue(t));
  const late = !!due?.overdue || dueTasks.some((t) => isLate(t));
  const n = (due ? 1 : 0) + dueTasks.length;
  const summary = !fold.open ? [next ? `${applicant.next_step ? `${applicant.next_step}, ` : ''}${dayWord(next)}` : 'Not set', theirs.length ? `${theirs.length} ${theirs.length === 1 ? 'task' : 'tasks'}` : null].filter(Boolean).join(', ') : undefined;
  return (
    <Card>
      <CardHeader title="Next step and tasks" sub={summary} help="nextCall" open={fold.open} onToggle={fold.toggle}
        badge={{ count: n, late, what: late ? 'due, some of it late' : 'due today' }} />
      {fold.open && (
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {!ready && <CallsNeedUpdate />}
          {ready && <NextStepRow key={`${applicant.next_step ?? ''}|${applicant.next_call_at ?? ''}`} applicant={applicant} />}
          <TasksFor about={{ applicant_id: applicant.id }} />
        </div>
      )}
    </Card>
  );
}

// ── Suitable properties ────────────────────────────────────────────


/** The rules My settings lets go from the start, in the back-ups. */
const letGoAtStart = (): Hidden[] => {
  const s = activeSettings();
  return [...(s.showOverLha ? ['over_lha', 'over_budget'] as const : []), ...(s.showOutsideLondon ? ['outside_london'] as const : [])];
};

/** The available properties this client could suit: the best few first, the rest on request, and under them the ones the
 *  rules hold back, for when nothing fits or a back-up is wanted. */
function SuitablePropertiesCard({ applicant }: { applicant: Applicant }) {
  const { data: properties = [] } = useProperties();
  const sent = useSentOnWhatsApp();
  const [showAll, setShowAll] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [pinned, setPinned] = useState<string[] | null>(null);
  const available = useMemo(() => properties.filter((p) => p.status === 'void' || p.status === 'under_offer'), [properties]);
  const base = useMatchOptions();
  // the list is what fits; anything a rule holds back is a back-up under it
  const opts = useMemo(() => ({ ...base, showOverLha: false, showOutsideLondon: false }), [base]);
  const pctx = useProspectContext();
  // who or what they must live near: its district and the properties' places, for how far each is (B6)
  const anchored = !!(applicant.anchor || applicant.anchor_postcode);
  const located = useLocated(anchored ? [anchorKey(applicant), ...available.map((p) => placeKey(p))] : []);
  // in the order of the matching rules (B10: self-contained first, nearest, with photos, most room under their LHA),
  // each with its fit, chance of placing and expected money
  const scored = useMemo(() => matchesForApplicant(applicant, available, opts).map((item) => ({ item, prospect: prospectFor(item.match, item.property, pctx) })),
    [applicant, available, opts, pctx, located]);
  const all = scored.map((x) => x.item);
  const prospectOf = new Map(scored.map((x) => [x.item.property.id, x.prospect]));
  // the suggestion is the best 1 to 3, never the whole list (B11)
  // never a property marked not ready (damp, say), nor one over their LHA: both stay in Show all, marked red
  const best = bestForClient(applicant, all);
  const housing = isActive(applicant) && !isIced(applicant);
  // nothing fits: what comes close, and what to ask about each
  const close = useMemo(() => (housing && !scored.length ? closeMatches(applicant, available, opts) : []), [applicant, available, opts, scored.length, housing]);
  // those that come close have their own list, with what to ask
  const loadBackups = useCallback(() => backupsForApplicant(applicant, available, opts).filter((x) => !close.some((c) => c.property.id === x.property.id)),
    [applicant, available, opts, close, located]); // eslint-disable-line react-hooks/exhaustive-deps
  const held = useMemo(() => (housing ? available.filter((p) => !ruledMatch(p, applicant, opts).match).length - close.length : 0), [applicant, available, opts, close, housing, located]); // eslint-disable-line react-hooks/exhaustive-deps
  const backups = held > 0 && (
    <Backups key={applicant.id} what="homes" sub={`${held} with something in the way`} load={loadBackups} stopsOf={stopsOfMatch} idOf={idOfMatch}
      start={letGoAtStart()} startOpen={scored.length === 0}>
      {(x) => <SuitableRow x={x} backup applicant={applicant} prospect={null} ctx={pctx} sent={sent.get(sentKey(applicant.id, x.property.address_line))} />}
    </Backups>
  );
  const onMap = useMemo(() => scored.map((x) => x.item.property), [scored]); // the map shows what the list does: homes that fit
  const { providers } = useProviders();
  const look = useMemo(() => (p: Property) => lookOf(p, providers), [providers]);
  const whose = useMemo(() => sharesOf(onMap.map(look)), [onMap, look]);
  const matches = pinned ? all.filter((x) => pinned.includes(placeKey(x.property) ?? '')) : showAll || !best.length ? all : best;
  const first = applicant.full_name.split(' ')[0];
  const fold = useFold(clientFold('suitable'), false);
  // the best few not yet sent to them: what wants doing here, while they are still being housed
  const unsent = isActive(applicant) ? best.filter((x) => !sent.get(sentKey(applicant.id, x.property.address_line))).length : 0;
  return (
    <Card>
      <CardHeader title="Suitable properties" sub={available.length ? `${all.length} of ${available.length} available ${all.length === 1 ? 'fits' : 'fit'}${unsent ? `, ${unsent === 1 ? 'the best one' : `the best ${unsent}`} not sent yet` : ''}` : undefined} help="suitable"
        open={fold.open} onToggle={fold.toggle} badge={{ count: unsent, what: unsent === 1 ? 'best match not sent yet' : 'best matches not sent yet' }}>
        {available.length > 0 && (
          <button type="button" onClick={() => { setMapOpen((v) => !v); setPinned(null); }} aria-pressed={mapOpen}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors ${
              mapOpen ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] text-[var(--text)] hover:border-[var(--action)]'}`}>
            <Icon name="pin" size={15} />{mapOpen ? 'Hide the map' : 'Map'}
          </button>
        )}
        {best.length > 0 && (
          <WhatsAppLink to={applicant} properties={best.map((x) => x.property)}
            label={best.length === 1 ? 'Send it on WhatsApp' : `Send the best ${best.length} on WhatsApp`} />
        )}
        {best.length > 0 && <OfficerMatchesLink applicant={applicant} items={best} />}
      </CardHeader>
      {fold.open && (<>
      {mapOpen && available.length > 0 && (
        <div className="flex flex-col gap-2 px-4 pt-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text)]">{clientAreas(applicant).label}</span>
            <AreaKey />
          </div>
          <LazyMap properties={onMap} focus={applicant} selected={pinned} onSelect={setPinned} height={380} look={look} />
          {whose.length > 0 && <ProviderKey shares={whose} />}
          {pinned && matches.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--quiet)]">
              <span>{matches.map((x) => x.property.address_line).join('. ')}</span>
              <button type="button" onClick={() => setPinned(null)} className="text-[var(--action)] hover:underline">Show the list again</button>
            </div>
          )}
        </div>
      )}
      {available.length === 0 ? (
        <Empty title="No properties saved yet" action={<Link to="/properties" className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-[var(--action)] px-4 text-[15px] font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)]"><Icon name="plus" size={16} />Paste a property list</Link>}>
          Paste a supplier's list on Properties and Keel shows here which ones suit this client, best first.
        </Empty>
      ) : pinned && matches.length === 0 ? (
        <div className="pb-2" />
      ) : matches.length === 0 ? (
        <>
          <Empty title={isIced(applicant) ? `${first} is on ice` : housing ? 'Nothing fits yet' : 'Not matched'}>
            {isIced(applicant) ? 'Homes are matched again when they are back.'
              : !housing ? 'Homes are matched while a client is still being housed.'
              : `${available.length} available, and nothing fits ${first} as things stand.${close.length ? ` ${close.length === 1 ? 'This one comes' : 'These come'} close: ask, fill in the answer, and Keel looks again.` : ''}`}
          </Empty>
          {housing && (
            <div className="flex flex-col gap-3 px-4 pb-4 sm:px-5">
              {gapsOf(applicant).length > 0 && <div><GapsNote gaps={gapsOf(applicant)} id={applicant.id} /></div>}
              {close.length > 0 && (
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                  {close.map((x) => <li key={x.property.id}><SuitableRow x={x} ask={x.ask} applicant={applicant} prospect={null} ctx={pctx} sent={sent.get(sentKey(applicant.id, x.property.address_line))} /></li>)}
                </ul>
              )}
              {backups}
            </div>
          )}
        </>
      ) : (
        <div className="px-4 pb-3 pt-1 sm:px-5">
          {gapsOf(applicant).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 text-[13px] text-[var(--quiet)]"><GapsNote gaps={gapsOf(applicant)} id={applicant.id} />These are a best guess until {first}&apos;s answers are filled in.</div>
          )}
          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
            {matches.map((x) => (
              <li key={x.property.id}>
                <SuitableRow x={x} applicant={applicant} prospect={prospectOf.get(x.property.id) ?? null} ctx={pctx} sent={sent.get(sentKey(applicant.id, x.property.address_line))} />
              </li>
            ))}
          </ul>
          {!pinned && best.length > 0 && all.length > best.length && (
            <button onClick={() => setShowAll((v) => !v)} className="mt-1 text-[13px] text-[var(--action)] hover:underline">
              {showAll ? 'Show only the best' : `Show all ${all.length} that fit`}
            </button>
          )}
          {!pinned && <div className="mt-3">{backups}</div>}
        </div>
      )}
      </>)}
    </Card>
  );
}

const stopsOfMatch = (x: RuledPropertyMatch<Property>) => x.match.stops;
const idOfMatch = (x: RuledPropertyMatch<Property>) => x.property.id;

/** One property for this client: fit, the chance it ends in a placement (tap for why), what it could bring. */
function SuitableRow({ x, applicant, prospect, ctx, sent, ask, backup = false }: {
  /** held back by the rules: what is in the way instead of how well it fits */
  backup?: boolean;
  /** what to ask first, for a home that only comes close */
  ask?: string;
  x: RuledPropertyMatch<Property>; applicant: Applicant; prospect: Prospect | null; ctx: ProspectContext; sent: ReturnType<ReturnType<typeof useSentOnWhatsApp>['get']>;
}) {
  const [why, setWhy] = useState(false);
  const { property: p, match: m } = x;
  const check = backup ? (sizeNote(m) ? brief(sizeNote(m)!) : null) : !m.warnings.length && m.cautions[0] ? brief(m.cautions[0]) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      {!ask && !backup && <span className="hidden self-start pt-0.5 sm:inline-flex"><FitBadge strength={m.strength} fit={prospect?.fit ?? null} /></span>}
      <div className="min-w-0 flex-1 basis-[260px]" title={[m.line, ...m.warnings.map((w) => w.words), ...m.cautions.map((c) => `Check: ${c}`), m.income.words ? `Keel could expect: ${m.income.words}` : null].filter(Boolean).join('\n')}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="text-[15.5px] font-semibold text-[var(--text)]">{p.address_line}</span>
          {!ask && !backup && <span className="sm:hidden"><FitBadge strength={m.strength} fit={prospect?.fit ?? null} /></span>}
          <SentTag sent={sent} />
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 text-[14px] leading-snug text-[var(--text)]">
          <span>{[p.property_type, rentShown(p), billsWords(p)?.toLowerCase()].filter(Boolean).join(', ')}</span>
          {/* the line under it, or what to ask, already says how far over */}
          {!m.lha?.withinTopUp && !ask && !backup && <LhaChip property={p} />}
        </div>
        {(m.line || check) && <div className="text-[14px] leading-snug text-[var(--quiet)]">{m.line && asSentences(m.line)}{check && <>{m.line ? '. ' : ''}<span className="keel-due">{check}</span></>}</div>}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {prospect && <ProspectTag prospect={prospect} open={why} onToggle={() => setWhy((v) => !v)} />}
          <IncomeTag income={m.income} prospect={prospect} />
        </div>
        {(m.warnings.length > 0 || ask || backup) && <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">{ask && <AskChip ask={ask} />}{backup && <StopChips stops={m.stops} />}<RuleWarnings warnings={m.warnings} /></div>}
        {why && prospect && <ProspectWhy prospect={prospect} ctx={ctx} />}
      </div>
      <div className="flex shrink-0 items-center gap-x-5">
        <WhatsAppLink to={applicant} properties={[p]} icon />
        <RequestButton property={p} client={applicant} compact />
      </div>
    </div>
  );
}
