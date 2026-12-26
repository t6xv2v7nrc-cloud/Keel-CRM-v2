import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Help, Icon, UpdateNote, useToast } from '../../components/ui';
import {
  useAddDeals, useDeals, useMoveDeal, usePeople, useProperties, useRemoveDeal, useSetNextStep, useSettings, useTickMoveInCheck,
} from '../../lib/hooks';
import { addDays, dayLabel, dayWord, todayIso } from '../../lib/calls';
import { timeAgo, shortDate } from '../../lib/format';
import { matchesForApplicant } from '../../lib/matchRules';
import {
  checklistProgress, DEAL_LABEL, DEAL_STEPS, isLive, isPlaced, needsChecklist, nextMove, shortAddress, stuckDays,
  viewingShort, viewingWords,
} from '../../lib/progress';
import { OUTCOMES, outcomeBack, outcomeStep, responsesDue } from '../../lib/viewings';
import { LostReasonSelect, OfficerReply, OutcomeBackRow } from './Responses';
import { RecommendKeelLink } from '../properties/ShareLinks';
import { WhatsAppLink } from '../properties/WhatsApp';
import { reminderMessage, waLink, waNumber } from '../../lib/whatsapp';
import { openCard, useFold } from '../../lib/collapse';
import { clientFold } from '../../lib/clientLayout';
import { openViewingChange } from './ViewingChange';
import type { ApplicantStage } from '../../types/extraction';
import type { Applicant, Deal, DealStatus, Property, ViewingOutcome } from '../../lib/types';

export const STAGE_NAME: Record<ApplicantStage, string> = {
  lead: 'Lead', referred: 'Referred', viewing: 'Viewing', offer: 'Offer', placed: 'Placed',
  fee_invoiced: 'Placed', fee_paid: 'Placed', lost: 'Lost',
};
const STRIP: ApplicantStage[] = ['lead', 'referred', 'viewing', 'offer', 'placed'];
const first = (name: string) => name.split(' ')[0];
const short = shortAddress;

/** Lead · Referred · Viewing · Offer · Placed, filled up to where the client is. */
function StageStrip({ stage }: { stage: ApplicantStage }) {
  const at = STRIP.indexOf(isPlaced(stage) ? 'placed' : stage);
  return (
    <ol className="m-0 grid list-none grid-cols-5 gap-1 p-0" aria-label={`Stage: ${STAGE_NAME[stage]}`}>
      {STRIP.map((s, i) => (
        <li key={s} className="flex flex-col gap-1">
          <span className={`h-1.5 rounded-full ${stage !== 'lost' && i <= at ? 'bg-[var(--accent)]' : 'bg-[var(--paper-2)]'}`} />
          <span className={`text-[12px] ${i === at ? 'font-semibold text-[var(--ink)]' : 'text-[var(--ink-muted)]'}`}>{STAGE_NAME[s]}</span>
        </li>
      ))}
    </ol>
  );
}

/** Seven small segments: how far a deal has got. */
function DealSteps({ status }: { status: DealStatus }) {
  const at = DEAL_STEPS.findIndex((s) => s.key === status);
  return (
    <div className="flex items-center gap-1" role="img" aria-label={status === 'fell_through' ? 'Fell through' : `Step ${at + 1} of ${DEAL_STEPS.length}: ${DEAL_LABEL[status]}`}>
      {DEAL_STEPS.map((s, i) => (
        <span key={s.key} title={s.label} className={`h-1.5 flex-1 rounded-full ${status !== 'fell_through' && i <= at ? 'bg-[var(--accent)]' : 'bg-[var(--paper-2)]'}`} />
      ))}
    </div>
  );
}

/** "Viewing Thu 2 Oct, 2pm", "Offer made", "Moved in". */
export function dealWords(d: Deal): string {
  if (d.status === 'viewing' && d.viewing_at) return `Viewing ${viewingShort(d.viewing_at)}`;
  if (d.status === 'interested' && d.viewing_outcome === 'no_show') return 'Did not turn up: rebook';
  if (d.status === 'moved_in' && d.move_in_on) return `Moved in ${shortDate(d.move_in_on)}`;
  if (d.status === 'fell_through') return `Fell through${d.fell_through_reason ? `: ${d.fell_through_reason}` : ''}`;
  return DEAL_LABEL[d.status];
}

export function DealChip({ deal }: { deal: Deal }) {
  const strong = deal.status === 'offered' || deal.status === 'accepted' || deal.status === 'moved_in' || deal.status === 'viewing';
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-medium ${
      deal.status === 'fell_through' ? 'bg-[var(--chip-bg)] text-[var(--chip-fg)] line-through decoration-1' : strong ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'}`}>
      {deal.status === 'viewing' && <Icon name="calendar" size={12} />}{dealWords(deal)}
    </span>
  );
}

export function StuckChip({ days }: { days: number }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-semibold"
      style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }} title={`Nothing has moved for ${days} days`}>
      <Icon name="clock" size={12} strokeWidth={2.2} /> Stuck {days}d
    </span>
  );
}

/** WhatsApp the client a reminder of their viewing. */
export function ReminderLink({ applicant, deal, label = false }: { applicant: Pick<Applicant, 'full_name' | 'phone'>; deal: Deal; label?: boolean }) {
  const { myName } = usePeople();
  if (!deal.viewing_at) return null;
  const text = reminderMessage(applicant.full_name, deal.address, viewingWords(deal.viewing_at), myName);
  const title = `Remind ${first(applicant.full_name)} on WhatsApp`;
  return (
    <a href={waLink(waNumber(applicant.phone), text)} target="_blank" rel="noreferrer" title={title} aria-label={title}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--line)] px-2 text-[13px] font-medium text-[var(--accent-ink)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]">
      <Icon name="chat" size={15} />{label && <span className="hidden sm:inline">Remind</span>}
    </a>
  );
}

/** "YYYY-MM-DDTHH:mm" for tomorrow at 11am, the default viewing time. */
const tomorrowAt11 = () => `${addDays(1)}T11:00`;

// ── The client page card ───────────────────────────────────────────

/** Where the client is: their stage, each property they are going for and how far it has got. */
export function ProgressCard({ applicant }: { applicant: Applicant }) {
  const { deals: all, ready, outcomes } = useDeals();
  const fold = useFold(clientFold('progress'), false);
  const [adding, setAdding] = useState(false);
  const [showGone, setShowGone] = useState(false);
  const mine = all.filter((d) => d.applicant_id === applicant.id);
  const order = (d: Deal) => DEAL_STEPS.findIndex((s) => s.key === d.status);
  const live = mine.filter((d) => d.status !== 'fell_through').sort((a, b) => order(b) - order(a) || b.updated_at.localeCompare(a.updated_at));
  const gone = mine.filter((d) => d.status === 'fell_through');
  const stuck = ready ? stuckDays(applicant, all) : null;
  const { data: properties = [] } = useProperties();
  const byId = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);
  const propertyOf = (d: Deal) => (d.property_id ? byId.get(d.property_id) : properties.find((p) => p.address_line === d.address)) ?? null;

  const inPlay = live.filter(isLive);
  // what is owed here: the first reply to their officer, viewings to record, outcomes to send back (before 0022, recording only)
  const owedHere = useMemo(() => responsesDue([applicant], all).filter((i) => outcomes || i.kind === 'record'), [applicant, all, outcomes]);
  const owedLate = owedHere.some((i) => i.overdue);
  // folded away, the header still says where things stand: "1 in play · West Green Road: Viewing today, 4pm"
  const summary = [
    inPlay.length ? `${inPlay.length} in play` : null,
    !fold.open && live[0] ? `${short(live[0].address)}: ${dealWords(live[0])}` : null,
    !fold.open && stuck !== null ? `stuck ${stuck}d` : null,
  ].filter(Boolean).join(' · ') || undefined;

  return (
    <Card>
      <CardHeader icon="flag" title="Progress" sub={summary} help="progress" open={fold.open} onToggle={fold.toggle}
        badge={{ count: owedHere.length + (stuck !== null ? 1 : 0), late: owedLate, what: owedLate ? 'to do, one overdue' : 'to do' }}>
        {stuck !== null && <StuckChip days={stuck} />}
        {ready && (
          <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => setAdding((v) => !v)}>
            <Icon name="plus" size={14} />{adding ? 'Cancel' : 'Add a property'}
          </Button>
        )}
      </CardHeader>
      {fold.open && <div className="flex flex-col gap-4 p-5">
        <StageStrip stage={applicant.stage} />

        {isPlaced(applicant.stage) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-[var(--ink-muted)]">
            <span className="min-w-0 flex-1 basis-[200px]">Settled in? Friends of happy clients are the best referrals.</span>
            <RecommendKeelLink applicant={applicant} />
          </div>
        )}

        <OfficerReply applicant={applicant} />

        {!ready && (
          <UpdateNote title="Tracking each property needs a one-off database update." file="0009_progress.sql" />
        )}

        {stuck !== null && (
          <p className="m-0 rounded-md bg-[var(--note-bg)] px-3 py-2 text-[13px] text-[var(--note-fg)]">
            Nothing has moved for {stuck} days at {STAGE_NAME[applicant.stage]}.
            {live.filter(isLive).length ? ' Chase the property they are going for, or set a next step.' : ' Send them a property from Suitable properties below.'}
          </p>
        )}

        {adding && <AddDeal applicant={applicant} tracked={mine} onDone={() => setAdding(false)} />}

        {ready && live.length === 0 && !adding && (
          <p className="m-0 text-[13px] text-[var(--ink-muted)]">
            No properties in play yet. Sending one on WhatsApp puts it here, or use Add a property to line one up without sending it.
          </p>
        )}

        {live.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {live.map((d) => <DealRow key={d.id} applicant={applicant} deal={d} all={all} property={propertyOf(d)} />)}
          </ul>
        )}

        {gone.filter((d) => outcomeBack(d, applicant)?.waiting).map((d) => <OutcomeBackRow key={d.id} applicant={applicant} deal={d} showAddress />)}

        {gone.length > 0 && (
          <div className="text-[13px]">
            <button type="button" onClick={() => setShowGone((v) => !v)} className="text-[var(--link)] hover:underline">
              {showGone ? 'Hide' : 'Show'} {gone.length} that fell through
            </button>
            {showGone && (
              <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-[var(--ink-muted)]">
                {gone.map((d) => (
                  <li key={d.id}><span className="text-[var(--ink)]">{d.address}</span> · {d.fell_through_reason ?? 'no reason given'} · {timeAgo(d.updated_at)}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>}
    </Card>
  );
}

function DealRow({ applicant, deal, all, property }: { applicant: Applicant; deal: Deal; all: Deal[]; property: Property | null }) {
  const move = useMoveDeal();
  const remove = useRemoveDeal();
  const { whoOf } = usePeople();
  const { toast } = useToast();
  const [mode, setMode] = useState<null | 'viewing' | 'moved_in' | 'fell_through'>(null);
  const [when, setWhen] = useState(deal.viewing_at ? toLocalInput(deal.viewing_at) : tomorrowAt11());
  const [moveIn, setMoveIn] = useState(todayIso());
  const [reason, setReason] = useState<string>('Client said no');
  const [picked, setPicked] = useState<ViewingOutcome | null>(null);
  const next = nextMove(deal.status);
  const busy = move.isPending || remove.isPending;
  // once the viewing's time has passed, ask how it went instead of offering the next step
  const viewingPassed = deal.status === 'viewing' && !!deal.viewing_at && new Date(deal.viewing_at) <= new Date();

  const go = (to: DealStatus, extra: { viewingAt?: string; moveInOn?: string; reason?: string; outcome?: ViewingOutcome | null } = {}) =>
    move.mutate({ applicant, deal, to, allDeals: all, property, ...extra }, {
      onSuccess: (r) => {
        setMode(null);
        setPicked(null);
        toast([`${short(deal.address)}: ${extra.outcome === 'no_show' ? 'did not turn up' : DEAL_LABEL[to]}`, r.stage ? `${first(applicant.full_name)} is now at ${STAGE_NAME[r.stage]}` : null,
          r.step ? `Next step: ${r.step}` : null, r.fee ? `${r.fee} added to Finances` : null,
          to === 'moved_in' ? 'Finish the sign-up on Finances' : null].filter(Boolean).join(' · '), 'success');
        // moved in: the client's Finances card opens on the sign-up step (partner, incentive, split, who invoices)
        if (to === 'moved_in') openCard(clientFold('finances'));
      },
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  const onNext = () => {
    if (!next) return;
    if (next.to === 'viewing') setMode('viewing');
    else if (next.to === 'moved_in') setMode('moved_in');
    else go(next.to);
  };
  const onOutcome = (o: ViewingOutcome) => {
    setPicked(o);
    if (o === 'signed') setMode('moved_in');
    else if (o === 'declined') setMode('fell_through');
    else go(outcomeStep(o), { outcome: o });
  };
  const onPick = (v: string) => {
    if (v === 'remove') {
      if (window.confirm(`Stop tracking ${deal.address} for ${first(applicant.full_name)}?`)) remove.mutate(deal, { onSuccess: () => toast('Stopped tracking it', 'success') });
    } else if (v === 'fell_through') { setPicked(null); setMode('fell_through'); }
    else if (v === 'viewing') setMode('viewing');
    else if (v === 'moved_in') setMode('moved_in');
    else if (v) go(v as DealStatus);
  };
  const who = whoOf(deal.created_by);

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-[220px]">
          <div className="text-[15px] font-medium text-[var(--ink)]">{deal.address}</div>
          <div className="text-[13px] text-[var(--ink-muted)]">
            <span className={deal.status === 'viewing' || deal.status === 'offered' || deal.status === 'accepted' ? 'font-semibold text-[var(--accent-ink)]' : ''}>{dealWords(deal)}</span>
            {' · '}added {timeAgo(deal.created_at)}{who ? ` by ${who}` : ''}
            {property && property.status !== 'void' && ` · property ${property.status === 'under_offer' ? 'under offer' : property.status}`}
          </div>
        </div>
        {deal.status === 'viewing' && <ReminderLink applicant={applicant} deal={deal} label />}
        {deal.status === 'viewing' && deal.viewing_at && (
          <button type="button" onClick={() => openViewingChange(deal.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--line)] px-2 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--accent)]">
            <Icon name="calendar" size={14} /><span className="hidden sm:inline">Move or cancel</span>
          </button>
        )}
        {deal.status === 'added' && property && <WhatsAppLink to={applicant} properties={[property]} label="Send on WhatsApp" />}
        {next && deal.status !== 'moved_in' && !viewingPassed && (
          <Button variant={deal.status === 'added' ? 'secondary' : 'primary'} className="min-h-0 px-3 py-1.5 text-[13px]" onClick={onNext} disabled={busy}>{next.label}</Button>
        )}
        <select value="" onChange={(e) => onPick(e.target.value)} aria-label={`More for ${deal.address}`} disabled={busy}
          className="h-8 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-1.5 text-[13px] text-[var(--ink-muted)]">
          <option value="">More…</option>
          <optgroup label="Set the step">
            {deal.status === 'sent' && <option value="added">Not sent yet</option>}
            {DEAL_STEPS.filter((s) => s.key !== deal.status).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </optgroup>
          <option value="fell_through">It fell through…</option>
          <option value="remove">Stop tracking</option>
        </select>
      </div>
      <DealSteps status={deal.status} />
      {viewingPassed && mode === null && (
        <div className="flex flex-col gap-2 rounded-md border border-[var(--accent)] bg-[var(--surface)] px-3 py-2.5 text-[13px]">
          <span className="font-medium text-[var(--ink)]">How did the viewing go? <span className="font-normal text-[var(--ink-muted)]">It was {viewingShort(deal.viewing_at!).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}.</span></span>
          <div className="flex flex-wrap gap-1.5">
            {OUTCOMES.map((o) => (
              <Button key={o.key} variant={o.key === 'viewed' ? 'primary' : 'secondary'} className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy}
                onClick={() => onOutcome(o.key)}>
                {o.label}{o.key === 'declined' ? '…' : ''}
              </Button>
            ))}
          </div>
        </div>
      )}
      <OutcomeBackRow applicant={applicant} deal={deal} />
      {needsChecklist(deal) && <MoveInChecklist deal={deal} />}

      {mode === 'viewing' && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <label className="flex items-center gap-2">Viewing on
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)}
              className="h-8 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)]" />
          </label>
          <Button variant="primary" className="min-h-0 px-3 py-1.5 text-[13px]" disabled={!when || busy}
            onClick={() => go('viewing', { viewingAt: new Date(when).toISOString() })}>Book the viewing</Button>
          <button type="button" onClick={() => setMode(null)} className="text-[var(--ink-muted)] hover:text-[var(--ink)]">Cancel</button>
        </div>
      )}
      {mode === 'moved_in' && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <label className="flex items-center gap-2">Moved in on
            <input type="date" value={moveIn} onChange={(e) => setMoveIn(e.target.value)}
              className="h-8 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)]" />
          </label>
          <Button variant="primary" className="min-h-0 px-3 py-1.5 text-[13px]" disabled={!moveIn || busy} onClick={() => go('moved_in', { moveInOn: moveIn, outcome: picked })}>
            Confirm {first(applicant.full_name)} {picked === 'signed' ? 'signed up' : 'moved in'}
          </Button>
          <button type="button" onClick={() => { setMode(null); setPicked(null); }} className="text-[var(--ink-muted)] hover:text-[var(--ink)]">Cancel</button>
          <span className="w-full text-[12px] text-[var(--ink-muted)]">The property is marked as let, and anyone else going for it is told it was let. The letting fee, and anything waiting for {first(applicant.full_name)} to sign up, falls due from that day.</span>
        </div>
      )}
      {mode === 'fell_through' && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-[var(--ink-muted)]">{picked === 'declined' ? 'Why is it not going ahead?' : 'Why did it fall through?'}</span>
          <LostReasonSelect value={reason} onChange={setReason} />
          <Button className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => go('fell_through', { reason, outcome: picked })}>Mark as fell through</Button>
          <button type="button" onClick={() => { setMode(null); setPicked(null); }} className="text-[var(--ink-muted)] hover:text-[var(--ink)]">Cancel</button>
        </div>
      )}
    </li>
  );
}

/** The checks to tick off for a move-in (right to rent, deposit, gas safety...), from the team's list in Settings. */
function MoveInChecklist({ deal }: { deal: Deal }) {
  const { settings } = useSettings();
  const tick = useTickMoveInCheck();
  const { toast } = useToast();
  const items = settings.moveInChecklist;
  const { done, total } = checklistProgress(deal, items);
  const [open, setOpen] = useState(deal.status === 'accepted' && done < total);
  if (total === 0) return null;
  const ready = deal.checklist !== undefined;
  const complete = done === total;

  return (
    <div className="rounded-md border border-[var(--line)] bg-[var(--surface)] text-[13px]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium text-[var(--ink)]">
          <Icon name={complete ? 'check' : 'list'} size={14} />
          <span>Move-in checklist</span>
          <span className={complete ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'}>{done} of {total}</span>
          <span className="text-[var(--link)]">{open ? 'Hide' : 'Show'}</span>
        </button>
        <Help topic="checklist" />
      </div>
      {open && (
        <div className="flex flex-col gap-1 border-t border-[var(--line)] px-3 py-2">
          {!ready && <UpdateNote title="Ticking these off needs a one-off database update." file="0015_move_in_checklist.sql" />}
          {items.map((item) => {
            const on = deal.checklist?.[item];
            return (
              <label key={item} className="flex items-start gap-2 py-1">
                <input type="checkbox" checked={!!on} disabled={!ready}
                  onChange={(e) => tick.mutate({ deal, item, done: e.target.checked }, { onError: (err) => toast((err as Error).message, 'danger') })}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
                <span className={`min-w-0 flex-1 ${on ? 'text-[var(--ink-muted)]' : 'text-[var(--ink)]'}`}>{item}</span>
                {on && <span className="shrink-0 text-[12px] text-[var(--ink-muted)]">{shortDate(on)}</span>}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** "2026-10-02T14:00" from an ISO time, for a datetime-local input. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Pick an available property to track for this client: the ones that suit them first. */
function AddDeal({ applicant, tracked, onDone }: { applicant: Applicant; tracked: Deal[]; onDone: () => void }) {
  const { data: properties = [] } = useProperties();
  const add = useAddDeals();
  const { toast } = useToast();
  const [pick, setPick] = useState('');
  const [status, setStatus] = useState<DealStatus>('added');
  const have = new Set(tracked.map((d) => d.address));
  const available = properties.filter((p) => (p.status === 'void' || p.status === 'under_offer') && !have.has(p.address_line));
  const suited = matchesForApplicant(applicant, available, { deals: tracked });
  const suitedIds = new Set(suited.map((x) => x.property.id));
  const others = available.filter((p) => !suitedIds.has(p.id)).sort((a, b) => a.address_line.localeCompare(b.address_line));
  const chosen = available.find((p) => p.id === pick);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--surface)] p-3 text-[13px] shadow-[0_0_0_4px_var(--accent-soft)]">
      <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Property"
        className="h-9 min-w-[240px] flex-1 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[14px] text-[var(--ink)]">
        <option value="">Choose a property…</option>
        {suited.length > 0 && (
          <optgroup label="Suits them">
            {suited.map(({ property: p, match: m }) => <option key={p.id} value={p.id}>{p.address_line} ({m.strength})</option>)}
          </optgroup>
        )}
        {others.length > 0 && (
          <optgroup label="Other available properties">
            {others.map((p) => <option key={p.id} value={p.id}>{p.address_line}</option>)}
          </optgroup>
        )}
      </select>
      <select value={status} onChange={(e) => setStatus(e.target.value as DealStatus)} aria-label="How far it has got"
        className="h-9 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[14px] text-[var(--ink)]">
        <option value="added">Not sent yet</option>
        <option value="sent">I have sent it</option>
        <option value="interested">They are interested</option>
      </select>
      <Button busy={add.isPending} variant="primary" className="min-h-0 px-3 py-2 text-[13px]" disabled={!chosen || add.isPending}
        onClick={() => chosen && add.mutate({ applicantId: applicant.id, properties: [chosen], status }, {
          onSuccess: () => { toast(status === 'added' ? `Added ${short(chosen.address_line)} for ${first(applicant.full_name)}, not sent yet` : `Tracking ${short(chosen.address_line)} for ${first(applicant.full_name)}`, 'success'); onDone(); },
          onError: (e) => toast((e as Error).message, 'danger'),
        })}>
        Add it
      </Button>
      {available.length === 0 && <span className="w-full text-[var(--ink-muted)]">No other available properties. <Link to="/properties" className="text-[var(--link)] hover:underline">Paste a list</Link> first.</span>}
    </div>
  );
}

// ── Next step (on the client's Next step card) ─────────────────────

const STEP_IDEAS = ['Call', 'Chase documents', 'Send more properties', 'Book a viewing', 'Chase the landlord', 'Chase the council', 'Check in after move-in'];

/** What to do next for a client, and when. It shows in Next steps due on Home on the day. */
export function NextStepRow({ applicant }: { applicant: Applicant }) {
  const { ready } = useDeals();
  const setStep = useSetNextStep();
  const { toast } = useToast();
  const [text, setText] = useState(applicant.next_step ?? '');
  const date = applicant.next_call_at ?? null;
  const overdue = date !== null && date < todayIso();
  const save = (step: string | null, on: string | null) => setStep.mutate({ applicant, step, date: on }, {
    onSuccess: () => toast(on ? `Next step ${dayWord(on)}: ${step?.trim() || 'Call'}` : 'Next step cleared', 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  const saveText = () => { if (text.trim() !== (applicant.next_step ?? '')) save(text, date ?? addDays(1)); };

  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 ${overdue ? 'bg-[var(--note-bg)]' : 'bg-[var(--surface-2)]'}`}>
      <Icon name="calendar" size={18} className={overdue ? 'text-[var(--note-fg)]' : 'text-[var(--accent)]'} />
      <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-2 text-[15px] text-[var(--ink)]">
        <span className="whitespace-nowrap">Next step</span>
        {ready ? (
          <>
            <input value={text} onChange={(e) => setText(e.target.value)} onBlur={saveText} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              list="keel-step-ideas" placeholder="Call" aria-label="Next step"
              className="h-8 min-w-[160px] flex-1 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <datalist id="keel-step-ideas">{STEP_IDEAS.map((s) => <option key={s} value={s} />)}</datalist>
          </>
        ) : null}
        <strong className="whitespace-nowrap">{date ? dayLabel(date) : 'Not set'}</strong>
        {overdue && <span className="text-[var(--note-fg)]">overdue</span>}
        <Help topic="nextCall" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {[1, 3, 7].map((d) => (
          <button key={d} type="button" onClick={() => save(text || applicant.next_step || null, addDays(d))} disabled={setStep.isPending}
            className="rounded-full border border-[var(--line-strong)] px-2.5 py-0.5 text-[13px] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]">
            {d === 1 ? 'Tomorrow' : d === 7 ? 'Next week' : `In ${d} days`}
          </button>
        ))}
        <input type="date" value={date ?? ''} min={todayIso()} aria-label="Next step date" onChange={(e) => save(text || applicant.next_step || null, e.target.value || null)}
          className="rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 text-[13px] text-[var(--ink)]" />
        {date && (
          <button type="button" onClick={() => { setText(''); save(null, null); }} title="Clear next step" aria-label="Clear next step"
            className="grid h-6 w-6 place-items-center rounded text-[var(--ink-muted)] hover:bg-[var(--paper-2)] hover:text-[var(--ink)]">
            <Icon name="x" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
