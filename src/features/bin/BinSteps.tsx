// What happens to a client once their details are saved from the Bin: the homes they qualify for, best few ticked, or
// why Keel cannot help; then the message to them, and to the officer who sent them. The steps are src/lib/binProcess.ts.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Icon, useToast } from '../../components/ui';
import { useAddDeals, useAddNote, useCloseReferral, useLogWhatsApp, useMatchOptions, usePeople, useProperties, useSentOnWhatsApp, useUpdateTriage, sentKey } from '../../lib/hooks';
import { sizeKnown, stepsOf } from '../../lib/binProcess';
import type { BinStep, OpenInBin } from '../../lib/binProcess';
import { askTheFloor, backupsForApplicant, bestForClient, closeMatches, lhaFitOf, matchesForApplicant, overTheirLha } from '../../lib/matchRules';
import { matchingGaps } from '../../lib/clientProfile';
import { clientMessage, waitingMessage } from '../../lib/whatsapp';
import { rentShown } from '../../lib/lha';
import { shortAddress } from '../../lib/progress';
import { fromHousingOfficer } from '../../lib/money';
import { closeLine, tellsClient } from '../../lib/closeReferral';
import { replyState } from '../../lib/viewings';
import type { RuledPropertyMatch } from '../../lib/matchRules';
import { CloseList, FitBadge, RuleWarnings } from '../properties/MatchBits';
import { Backups, sizeNote, StopChips } from '../properties/Backups';
import { SentTag } from '../properties/WhatsApp';
import { ClientMessage } from '../applicants/ClientMessage';
import type { SentBy } from '../applicants/ClientMessage';
import { ReasonPicker, TellThem } from '../applicants/CloseReferral';
import { ReplyButtons } from '../triage/Triage';
import { asSentences } from '../../lib/format';
import { useTriage } from '../triage/useTriage';
import { Questions } from './Questions';
import type { SentOnWhatsApp } from '../../lib/hooks';
import type { Applicant, Property } from '../../lib/types';
import { questionsFor } from '../../lib/askInfo';
import { askForInfo } from '../applicants/AskInfo';

/** The three steps across the top, and a way out. */
export function StepsHead({ step, rejecting, title, sub, onClose, closeWords }: {
  step: BinStep; rejecting: boolean; title: string; sub?: string; onClose: () => void; closeWords: string;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-[var(--line)] px-4 py-3.5 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[20px] font-semibold leading-tight text-[var(--text)] [overflow-wrap:anywhere]">{title}</h2>
          {sub && <p className="m-0 mt-0.5 text-[14px] text-[var(--quiet)]">{sub}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label={closeWords} title={closeWords}
          className="-mr-1.5 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded text-[var(--quiet)] hover:bg-[var(--soft)] hover:text-[var(--text)]">
          <Icon name="x" size={18} />
        </button>
      </div>
      <ol aria-label="Steps" className="m-0 grid list-none grid-cols-3 gap-1.5 p-0">
        {stepsOf(step, rejecting).map((s, i) => (
          <li key={s.label} aria-current={s.state === 'now' ? 'step' : undefined} className="min-w-0">
            <span aria-hidden className="block h-[5px] rounded transition-colors duration-300"
              style={{ background: s.state === 'todo' ? 'var(--track)' : s.state === 'done' ? 'var(--chart)' : 'color-mix(in srgb, var(--chart) 60%, var(--track))' }} />
            <span className={`mt-1.5 flex items-center gap-1 text-[13px] ${s.state === 'now' ? 'font-semibold text-[var(--text)]' : 'text-[var(--quiet)]'}`}>
              {s.state === 'done' ? <Icon name="check" size={13} strokeWidth={2.8} className="text-[var(--good)]" /> : <span className="tabular-nums">{i + 1}</span>}{s.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StepFoot({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 border-t border-[var(--line)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">{children}</div>;
}

/** Saved: their homes or why not, then the message. `move` goes to another step. */
export function AfterSave({ applicant, open, move, onClose, next }: {
  applicant: Applicant; open: OpenInBin; move: (patch: Partial<OpenInBin>) => void; onClose: () => void;
  /** the next one waiting in the Bin, to go straight on to */
  next: { name: string; start: () => void } | null;
}) {
  const first = applicant.full_name.trim().split(/\s+/)[0];
  const t = useTriage(applicant);
  const lost = applicant.stage === 'lost';
  // sending is the thing to do here; once it has gone, going on to the next one is
  const [told, setTold] = useState(false);
  const onTold = () => setTold(true);
  return (
    <Card className="keel-rise overflow-clip">
      <StepsHead step={open.step} rejecting={open.step === 'reject' || !!open.reject} title={applicant.full_name} sub={lost ? 'Closed. Their record is kept' : t.who}
        onClose={onClose} closeWords={`Close. ${first} is saved`} />
      {open.step === 'homes' && <HomesStep applicant={applicant} picked={open.homes} move={move} />}
      {open.step === 'reject' && <RejectStep applicant={applicant} move={move} />}
      {open.step === 'message' && (
        <>
          <div className="flex flex-col gap-6 p-4 sm:p-5">
            {open.reject
              ? <TellThem applicant={applicant} kind="rejected" reason={open.reject.reason} owed={open.reject.owed} onTold={onTold} />
              : <TellHomes applicant={applicant} homes={open.homes} onTold={onTold} />}
          </div>
          <StepFoot>
            <span className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
              {!open.reject && <Button variant="ghost" className="min-h-[44px] px-2" onClick={() => move({ step: 'homes' })}><Icon name="chevronLeft" size={16} />Homes</Button>}
              <Link to={`/applicants/${applicant.id}`} className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-[15px] font-medium text-[var(--action)] no-underline hover:underline">Open {first}</Link>
            </span>
            <span className="flex gap-2">
              {next && <Button variant="ghost" onClick={onClose}>Finish</Button>}
              {next ? <Button variant={told ? 'primary' : 'secondary'} className="min-w-0 grow" onClick={next.start}><span className="truncate">Next: {next.name}</span><Icon name="arrowRight" size={16} /></Button>
                : <Button variant={told ? 'primary' : 'secondary'} className="grow" onClick={onClose}><Icon name="check" size={16} strokeWidth={2.4} />Finish</Button>}
            </span>
          </StepFoot>
        </>
      )}
    </Card>
  );
}

// ── The homes ──────────────────────────────────────────────────────

/** The homes they qualify for: the best few ticked, the rest that fit under them. Only what can be sent: never one marked
 *  not ready, nor one over their LHA. */
function HomesStep({ applicant, picked, move }: { applicant: Applicant; picked: string[]; move: (patch: Partial<OpenInBin>) => void }) {
  const { data: properties = [], isLoading } = useProperties();
  const isSuccess = !isLoading;
  const base = useMatchOptions();
  const sent = useSentOnWhatsApp();
  const answer = useUpdateTriage();
  const { toast } = useToast();
  const available = useMemo(() => properties.filter((p) => p.status === 'void' || p.status === 'under_offer'), [properties]);
  const opts = useMemo(() => ({ ...base, showOverLha: false, showOutsideLondon: false }), [base]);
  const fits = useMemo(() => matchesForApplicant(applicant, available, opts).filter((x) => !x.property.not_ready_at && !overTheirLha(x.match)), [applicant, available, opts]);
  const sure = fits.filter((x) => sizeKnown(x.match)), maybe = fits.length - sure.length;
  const best = bestForClient(applicant, sure.length ? sure : fits);
  // nothing fits: what comes close, and what to ask
  const close = useMemo(() => (fits.length ? [] : closeMatches(applicant, available, opts)), [applicant, available, opts, fits.length]);
  const [all, setAll] = useState(false);
  const wasSent = (address: string) => sent.get(sentKey(applicant.id, address));
  // the best few not sent before, until someone ticks for themselves
  const [ticked, setTicked] = useState<string[] | null>(picked.length ? picked : null);
  const on = ticked ?? best.filter((x) => sizeKnown(x.match) && !wasSent(x.property.address_line)).map((x) => x.property.id);
  // the ones a rule holds back, to tick as back-ups; those that come close are listed with what to ask
  const loadBackups = useCallback(() => backupsForApplicant(applicant, available, opts).filter((x) => !x.property.not_ready_at), [applicant, available, opts]);
  const going = available.filter((p) => on.includes(p.id) && !p.not_ready_at);
  const shown = all ? fits : fits.filter((x) => best.includes(x) || (ticked ?? []).includes(x.property.id));
  const toggle = (id: string) => setTicked(on.includes(id) ? on.filter((x) => x !== id) : [...on, id]);
  const first = applicant.full_name.trim().split(/\s+/)[0];
  const gaps = matchingGaps(applicant);

  return (
    <>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h4 className="m-0 text-[17px] font-semibold text-[var(--text)]">
            {!isSuccess ? 'Looking for homes…' : sure.length ? `${sure.length === 1 ? 'One home fits' : `${sure.length} homes fit`} ${first}` : maybe ? `Nothing certain for ${first} yet` : `Nothing we have fits ${first} yet`}
          </h4>
          <p className="m-0 mt-0.5 text-[14px] text-[var(--quiet)]">
            {sure.length ? `The right size, area and rent for them. Tick the ones to send.${maybe ? ` ${maybe} more might: nobody has recorded their size.` : ''}`
              : maybe ? `${maybe === 1 ? 'One home' : `${maybe} homes`} might fit, but nobody has recorded the size. Check before you tick.` : isSuccess ? `${available.length} available, each with something in the way. The back-ups below say what.` : ''}
          </p>
        </div>

        {shown.length > 0 && (
          <ul className="m-0 flex list-none flex-col border-t border-[var(--line)] p-0">
            {shown.map((x) => <li key={x.property.id}><HomeTick x={x} on={on.includes(x.property.id)} onToggle={() => toggle(x.property.id)} sent={wasSent(x.property.address_line)} /></li>)}
          </ul>
        )}
        {fits.length > shown.length && (
          <button type="button" onClick={() => setAll(true)} className="min-h-[40px] self-start text-[14px] font-medium text-[var(--action)] hover:underline">Show {fits.length - shown.length} more</button>
        )}

        {isSuccess && close.length > 0 && <CloseList items={close} />}

        {isSuccess && available.length > fits.length && (
          <Backups key={applicant.id} what="homes" sub="held back by the rules" load={loadBackups} stopsOf={(x) => x.match.stops} idOf={(x) => x.property.id} startOpen={!fits.length}>
            {(x) => <div><HomeTick x={x} backup on={on.includes(x.property.id)} onToggle={() => toggle(x.property.id)} sent={wasSent(x.property.address_line)} /></div>}
          </Backups>
        )}

        {gaps.length > 0 && (
          <div className="pt-2">
            <p className="m-0 text-[16px] font-semibold text-[var(--text)]">Still to ask {first}</p>
            <p className="m-0 mb-1 text-[14px] text-[var(--quiet)]">The homes above are a best guess until these are answered. They change as you answer.</p>
            <Questions client={applicant} only busy={answer.isPending}
              onAnswer={(patch, note) => answer.mutate({ applicant, patch, note }, { onError: (e) => toast((e as Error).message, 'danger') })} />
          </div>
        )}
      </div>
      <StepFoot>
        <Button variant="ghost" className="min-h-[44px] px-2" onClick={() => move({ step: 'reject' })}>Can&apos;t help them</Button>
        <Button variant="primary" disabled={!isSuccess} onClick={() => move({ step: 'message', homes: going.map((p) => p.id), reject: null })}>
          {going.length ? `Write the message with ${going.length === 1 ? 'this home' : `these ${going.length}`}` : fits.length ? 'Write to them without homes' : "Tell them we're looking"}<Icon name="arrowRight" size={16} />
        </Button>
      </StepFoot>
    </>
  );
}

/** One home to tick: what it is, why it fits, or for a back-up what is in the way. */
function HomeTick({ x: { property: p, match: m }, on, onToggle, sent, backup = false }: {
  x: RuledPropertyMatch<Property>; on: boolean; onToggle: () => void; sent: SentOnWhatsApp | undefined; backup?: boolean;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 border-b border-[var(--line)] px-2 py-3 transition-colors ${on ? 'bg-[var(--soft)]' : 'hover:bg-[var(--soft)]'}`}>
      <input type="checkbox" checked={on} onChange={onToggle} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--action)]" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[15px] font-medium text-[var(--text)]">{p.address_line}</span>
          <SentTag sent={sent} />
        </span>
        <span className="mt-0.5 block text-[14px] text-[var(--text)]">{[p.property_type, rentShown(p)].filter(Boolean).join(', ')}</span>
        {m.line && !backup && <span className="mt-0.5 block text-[13px] text-[var(--quiet)]">{asSentences(m.line)}</span>}
        {backup && sizeNote(m) && <span className="mt-0.5 block text-[13px] keel-due">{sizeNote(m)}</span>}
        {m.cautions.length > 0 && !backup && <span className="mt-0.5 block text-[13px] keel-due">{m.cautions.slice(0, 2).join('. ')}</span>}
        {(backup || m.warnings.length > 0) && <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">{backup && <StopChips stops={m.stops} />}<RuleWarnings warnings={m.warnings} brief /></span>}
      </span>
      {!backup && <span className="hidden sm:inline-flex"><FitBadge strength={m.strength} fit={null} flush /></span>}
    </label>
  );
}

/** The homes, or that Keel is looking, to the client; and the first reply to the officer who sent them, while it is owed. */
function TellHomes({ applicant, homes, onTold }: { applicant: Applicant; homes: string[]; onTold: () => void }) {
  const { data: properties = [] } = useProperties();
  const { myName } = usePeople();
  const log = useLogWhatsApp();
  const track = useAddDeals();
  const note = useAddNote();
  const t = useTriage(applicant);
  const picked = homes.map((id) => properties.find((p) => p.id === id)).filter((p): p is Property => !!p && !p.not_ready_at);
  const first = applicant.full_name.trim().split(/\s+/)[0];
  const missing = questionsFor(applicant).missing;
  // kept once it was owed when this opened, so the box does not vanish the moment it is answered
  const [owed] = useState(() => fromHousingOfficer(applicant) && !!replyState(applicant)?.waiting);
  const still = !!replyState(applicant)?.waiting;
  const draft = picked.length ? clientMessage(applicant.full_name, picked, myName, undefined, (p) => lhaFitOf(p, applicant), (p) => askTheFloor(p, applicant)) : waitingMessage(applicant.full_name, myName);
  const onSent = (by: SentBy) => {
    onTold();
    if (!picked.length) { note.mutate({ applicantId: applicant.id, channel: by, text: 'Told them Keel is looking for a home for them' }); return; }
    // the same record as a WhatsApp send anywhere else in Keel: a line for each home, and each one tracked on Progress
    if (by === 'whatsapp') log.mutate({ applicantId: applicant.id, properties: picked });
    else note.mutate({ applicantId: applicant.id, channel: by, text: `Sent ${picked.map((p) => shortAddress(p.address_line)).join('; ')}` });
    track.mutate({ applicantId: applicant.id, properties: picked, status: 'sent', quiet: true });
  };
  return (
    <>
      <section className="flex flex-col gap-2">
        <h4 className="m-0 text-[15px] font-semibold text-[var(--text)]">{picked.length ? `Send ${first} ${picked.length === 1 ? 'this home' : `these ${picked.length} homes`}` : `Tell ${first} we are looking`}</h4>
        <ClientMessage key={homes.join()} applicant={applicant} draft={draft} subject={picked.length === 1 ? 'A home for you' : picked.length ? 'Homes for you' : 'Your enquiry with Keel Lettings'} what={picked.length ? 'the homes' : 'the message'} onSent={onSent} />
        {missing.length > 0 && (
          <button type="button" onClick={() => askForInfo(applicant.id)} className="inline-flex min-h-[40px] items-center gap-1.5 self-start text-left text-[13px] font-medium text-[var(--action)] hover:underline">
            <Icon name="chat" size={14} className="shrink-0" />Still missing: {missing.map((q) => q.label).join(', ')}. Ask {first}
          </button>
        )}
      </section>
      {owed && t.reply && (
        <section className="flex flex-col gap-2">
          <h4 className="m-0 text-[15px] font-semibold text-[var(--text)]">Reply to {applicant.officer_name?.trim() || 'their officer'}</h4>
          {still ? <div className="flex flex-wrap items-center gap-2"><ReplyButtons applicant={applicant} triage={t} /></div>
            : <span className="keel-rise inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--good)]"><Icon name="check" size={14} strokeWidth={2.6} />First reply recorded</span>}
        </section>
      )}
    </>
  );
}

// ── Cannot help ────────────────────────────────────────────────────

/** Why Keel cannot help, then on to telling them. `reject` does it: here for someone saved, on the card for someone not yet. */
export function RejectForm({ first, busy, onBack, onReject }: { first: string; busy: boolean; onBack: () => void; onReject: (reason: string, note: string) => void }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const ready = !!reason && !(reason === 'Other' && !note.trim());
  return (
    <>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h4 className="m-0 text-[17px] font-semibold text-[var(--text)]">Why can&apos;t we help {first}?</h4>
          <p className="m-0 mt-0.5 text-[14px] text-[var(--quiet)]">Their record is kept, under Lost, with the reason. Keel writes the message next.</p>
        </div>
        <ReasonPicker kind="rejected" reason={reason} note={note} onReason={setReason} onNote={setNote} />
      </div>
      <StepFoot>
        <Button variant="ghost" className="min-h-[44px] px-2" onClick={onBack} disabled={busy}><Icon name="chevronLeft" size={16} />Back</Button>
        <Button variant="primary" busy={busy} disabled={!ready} onClick={() => onReject(reason, note)}>{ready ? <>Close it and write the message<Icon name="arrowRight" size={16} /></> : 'Pick why first'}</Button>
      </StepFoot>
    </>
  );
}

function RejectStep({ applicant, move }: { applicant: Applicant; move: (patch: Partial<OpenInBin>) => void }) {
  const reject = useReject();
  const [busy, setBusy] = useState(false);
  const go = async (reason: string, note: string) => {
    setBusy(true);
    const done = await reject(applicant, reason, note);
    setBusy(false);
    if (done) move({ step: 'message', homes: [], reject: done });
  };
  return <RejectForm first={applicant.full_name.trim().split(/\s+/)[0]} busy={busy} onBack={() => move({ step: 'homes' })} onReject={(r, n) => void go(r, n)} />;
}

/** Move someone to Lost as a rejected referral, with why on their timeline. Null (and a word on why) when it could not be saved. */
export function useReject() {
  const close = useCloseReferral();
  const { toast } = useToast();
  return async (applicant: Applicant, reason: string, note: string): Promise<OpenInBin['reject']> => {
    // taken before they move: a first reply still owed to their officer is answered by telling them
    const owed = fromHousingOfficer(applicant) && !!replyState(applicant)?.waiting;
    try {
      await close.mutateAsync({ applicant, to: 'lost', body: closeLine('rejected', applicant.stage, reason, note) });
      return { reason, owed };
    } catch (e) {
      toast(`Not closed: ${(e as Error).message}`, 'danger');
      return null;
    }
  };
}

/** Someone rejected has a message to write: to them, or to the officer who sent them. */
export const hasMessage = (applicant: Applicant, reason: string) => tellsClient('rejected', reason) || fromHousingOfficer(applicant);

/** Bring the open card to the top when a step changes, so each one starts at its beginning. */
export function useTopOf(ref: React.RefObject<HTMLElement | null>, key: string) {
  useEffect(() => { if (key) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
