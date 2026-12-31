import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Card, EmailField, Field, Help, Icon } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useToast } from '../../components/ui';
import type { ApplicantStage, Extraction } from '../../types/extraction';
import type { MatchResult } from '../../lib/matching';
import { signedBinUrl } from './capture';
import { confirmInboxItem } from './confirm';
import type { ConfirmChoice } from './confirm';
import { ageUnanswered, defaultChoice, notAClient, prepared } from './defaults';
import { isLikelyMatch, isSureMatch } from '../../lib/binDuplicates';
import type { BinTwin } from '../../lib/binDuplicates';
import type { CardState } from './defaults';
import { URGENCY_LABEL } from '../../lib/tiering';
import { isoDay, todayIso } from '../../lib/calls';
import { clockTime, shortDate, shortDay, timeAgo } from '../../lib/format';
import { binWait } from '../../lib/viewings';
import { receivedWords } from '../../lib/search';
import { confidenceWords, docTypeWords, matchReasonWords } from '../../lib/binWords';
import { SOURCES, sourceOf } from '../../lib/newClient';
import type { SourceKey } from '../../lib/newClient';
import { useApplicants, useNewClientRule } from '../../lib/hooks';
import { asClient, questionsOf } from '../../lib/binProcess';
import type { OpenInBin } from '../../lib/binProcess';
import { triageOf } from '../../lib/triage';
import { stillToHouse } from '../../lib/search';
import { shortAddress } from '../../lib/progress';
import { useTriageInputs } from '../triage/useTriage';
import { supabase } from '../../lib/supabase';
import type { Applicant } from '../../lib/types';
import { Questions } from './Questions';
import type { Answers } from './Questions';
import { hasMessage, RejectForm, StepFoot, StepsHead, useReject } from './BinSteps';

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded bg-[var(--chip-bg)] px-2.5 py-0.5 text-[13px] text-[var(--chip-fg)]">
      {children}
    </span>
  );
}

/** A small heading over each part of the card. */
function Part({ title, help, children }: { title: string; help?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-muted)]">{title}{help}</h3>
      {children}
    </section>
  );
}

const STAGES: Array<[ApplicantStage, string]> = [['lead', 'Lead'], ['referred', 'Referred'], ['viewing', 'Viewing'], ['offer', 'Offer'], ['placed', 'Placed']];

interface ReviewCardProps {
  itemId: string;
  imagePath: string | null;
  extraction: Extraction;
  matches: MatchResult | null;
  /** Saved, and nothing more to do with it here: kept as a note, or added to someone no longer being housed */
  onDone: () => void;
  /** Saved as a client (or added to one): on to their homes, or straight to the message when Keel cannot help */
  onSaved: (clientId: string, next: Pick<OpenInBin, 'step' | 'reject'>) => void;
  /** Put it back in the list, keeping what was typed */
  onClose: () => void;
  onDiscard: () => void;
  /** what was typed and chosen the last time it was open */
  kept?: CardState;
  /** Reports the card's current draft and choice, so "Confirm all" saves exactly what the card shows. */
  onStateChange?: (itemId: string, state: CardState | null) => void;
  /** When the Bin received it: a new client is dated from then, not from when it is confirmed. */
  receivedAt: string;
  /** Another item waiting here from the same person */
  twin?: BinTwin;
  /** Where it came from: "Website enquiry", "Pasted text", an officer's email, or the hint typed with a screenshot. */
  sourceHint?: string | null;
}

/** The first step of a client from the Bin: what came in on the left (folded away on a phone), their details and the
 *  questions that decide their homes on the right, then save them and see those homes, or say Keel cannot help. */
export function ReviewCard({ itemId, imagePath, extraction, matches, onDone, onSaved, onClose, onDiscard, onStateChange, receivedAt, sourceHint, twin, kept }: ReviewCardProps) {
  const { toast } = useToast();
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Editable copy of the extraction
  const [draft, setDraft] = useState<Extraction>(() => kept?.extraction ?? prepared(extraction));

  // Match choices: start from the shared default (best match, else create)
  // until someone chooses, it follows what Keel knows now (the client list may still be loading, or one just confirmed)
  const [chosen, setApplicantTarget] = useState<string | null>(kept?.chosen ? kept.choice.applicantTarget : null);
  const standard = defaultChoice(draft, matches).applicantTarget;
  const applicantTarget = chosen ?? standard;
  const notClient = notAClient(draft);
  const [advanceStage, setAdvanceStage] = useState<ApplicantStage | ''>(kept?.choice.advanceStage ?? '');
  // a new client is dated from when they got in touch: when the Bin received it, unless changed here
  const [firstContactOn, setFirstContactOn] = useState(() => kept?.choice.firstContactOn ?? isoDay(new Date(receivedAt)));
  // age is a required question for a new client (it sets their rate): a date of birth, an age band, or "not given yet"
  const [ageNotGiven, setAgeNotGiven] = useState(!!kept?.choice.ageNotGiven);
  // where they came from: worked out from how it arrived and who sent them, until it is corrected here
  const [sourceSet, setSourceSet] = useState<SourceKey | null>(kept?.choice.source ?? null);
  const from = sourceSet ?? sourceOf(draft, sourceHint, !!imagePath);
  const assignee = useNewClientRule();
  // making a second record for someone already here is asked about first
  const [asking, setAsking] = useState<'save' | 'reject' | null>(null);

  useEffect(() => {
    onStateChange?.(itemId, { extraction: draft, choice: { applicantTarget, advanceStage: advanceStage || null, firstContactOn, ageNotGiven, source: sourceSet }, chosen: chosen !== null });
  }, [itemId, draft, applicantTarget, advanceStage, firstContactOn, ageNotGiven, sourceSet, chosen, onStateChange]);

  useEffect(() => {
    if (imagePath) signedBinUrl(imagePath).then(setImgUrl);
  }, [imagePath]);

  const a = draft.applicant ?? {};
  const setA = (k: string, v: string | undefined) => setDraft((d) => ({ ...d, applicant: { ...d.applicant, [k]: v } }));
  // a cleared answer is one not given
  const answer = (patch: Answers) => setDraft((d) => ({ ...d, applicant: { ...d.applicant, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? undefined])) } }));
  const person = useMemo(() => asClient(draft.applicant ?? {}, receivedAt), [draft.applicant, receivedAt]);
  const choiceNow: ConfirmChoice = { applicantTarget, advanceStage: advanceStage || null, firstContactOn, ageNotGiven, source: sourceSet };
  const needsAge = ageUnanswered(draft, choiceNow);
  const creating = applicantTarget === 'create';

  const asNote = applicantTarget === 'note_only';
  const questions = useMemo(() => questionsOf(person), [person]);
  const answered = questions.filter((q) => q.answered || (q.key === 'age' && ageNotGiven)).length;
  const [rejecting, setRejecting] = useState(false);
  const reject = useReject();

  const kind = docTypeWords(draft.doc_type);
  const sure = confidenceWords(draft.confidence);
  const wait = binWait(receivedAt);
  const received = receivedWords({ created_at: receivedAt, nominated_at: null });

  const target = !creating && !asNote ? matches?.applicant.find((x) => x.id === applicantTarget)?.label ?? 'them' : null;
  const confirmLabel = asNote ? 'Keep it as a note' : target ? `Add to ${target.split(' ')[0]}` : 'Save and see their homes';
  const { data: clients = [] } = useApplicants();
  // someone already housed or closed is not turned away from here
  const canClose = creating || clients.some((c) => c.id === applicantTarget && stillToHouse(c));
  const needsName = creating && !a.full_name?.trim();
  const first = (target ?? a.full_name ?? '').trim().split(/\s+/)[0] || 'them';

  const already = creating ? matches?.applicant.find(isSureMatch) : undefined;
  /** Save what is on the card, then go on: to their homes, or (with a reason) close them and write to them. */
  const save = async (choice: ConfirmChoice = choiceNow, opts: { sureNew?: boolean; cannotHelp?: { reason: string; note: string } } = {}) => {
    if (already && choice.applicantTarget === 'create' && !opts.sureNew) { setAsking('save'); return; }
    setBusy(true);
    try {
      const out = await confirmInboxItem({ inboxItemId: itemId, extraction: draft, choice, assign: assignee() });
      if (!out.applicantId) { toast('Kept as a note', 'success'); onDone(); return; }
      const { data, error } = await supabase.from('applicants').select('*').eq('id', out.applicantId).single();
      if (error) throw error;
      const client = data as Applicant;
      if (opts.cannotHelp) {
        const done = await reject(client, opts.cannotHelp.reason, opts.cannotHelp.note);
        // saved either way: when closing them failed, the reason is asked for again on the saved client
        if (!done) onSaved(client.id, { step: 'reject', reject: null });
        else if (hasMessage(client, done.reason)) onSaved(client.id, { step: 'message', reject: done });
        else { toast(`${out.applicantName ?? 'Their'} referral closed`, 'success'); onDone(); }
      } else if (stillToHouse(client)) onSaved(client.id, { step: 'homes', reject: null });
      else { toast(out.applicantName ? `Saved: ${out.applicantName}` : 'Saved', 'success'); onDone(); }
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`, 'danger');
    } finally {
      setBusy(false);
    }
  };

  // What was read: the screenshot, or the words for an email or website enquiry
  const words = draft.transcription?.trim();
  const source = imagePath ? (
    <div className="flex flex-col gap-3">
      {imgUrl ? (
        <a href={imgUrl} target="_blank" rel="noreferrer" title="Open the screenshot full size">
          <img src={imgUrl} alt="The screenshot" className="max-h-[70vh] w-full rounded-md border border-[var(--line)] bg-[var(--surface)] object-contain" />
        </a>
      ) : (
        <div className="keel-skeleton h-48 rounded-md" aria-label="Loading the screenshot" />
      )}
      <details>
        <summary className="cursor-pointer text-[13px] font-medium text-[var(--ink-muted)]">The words Keel read</summary>
        <p className="m-0 mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-[var(--surface)] p-3 text-[14px] text-[var(--ink-muted)]">
          {words || 'No words found.'}
        </p>
      </details>
    </div>
  ) : (
    <p className="m-0 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-[var(--line)] bg-[var(--surface)] p-3 text-[14px] leading-relaxed text-[var(--ink)]">
      {words || 'No words.'}
    </p>
  );

  const title = notClient || asNote ? a.full_name?.trim() || kind.label : a.full_name?.trim() || 'New client';
  const head = (
    <StepsHead step={rejecting ? 'reject' : 'details'} rejecting={rejecting} title={title} onClose={onClose} closeWords="Put it back in the list"
      sub={[kind.label, received.replace(/ \(.*\)$/, ''), wait.late ? `${wait.words}, late` : wait.words, sourceHint, sure.tone === 'sure' ? null : sure.label.toLowerCase()].filter(Boolean).join(' · ')} />
  );

  // Who it is: first when it may be someone already here, or is not a client; otherwise a new client, with one line to say so
  const whoFirst = notClient || !a.full_name || !!matches?.applicant.length;
  const who = (
    <>
      {whoFirst || asNote ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 flex items-center gap-1.5 p-0 text-[13px] font-semibold text-[var(--ink-muted)]">Who is it? <Help topic="binChoice" /></legend>
          {matches?.applicant.map((m) => (
            <Choice key={m.id} name={`app-${itemId}`} checked={applicantTarget === m.id} onChange={() => setApplicantTarget(m.id)} icon="user"
              title={<>Add to <strong>{m.label}</strong></>}
              sub={`${isSureMatch(m) ? 'Already a client' : isLikelyMatch(m) ? 'May be the same person' : 'Not very alike'}: ${matchReasonWords(m.reason)}${m.sub ? `. ${m.sub}` : ''}`} />
          ))}
          {a.full_name && (
            <Choice name={`app-${itemId}`} checked={creating} onChange={() => setApplicantTarget('create')} icon="plus"
              title={<>New client: <strong>{a.full_name}</strong></>} sub={notClient ? 'Only if they are looking for a home themselves' : matches?.applicant.some(isLikelyMatch) ? 'Only if they are not the person above' : 'Starts a new record with these details'} />
          )}
          <Choice name={`app-${itemId}`} checked={asNote} onChange={() => setApplicantTarget('note_only')} icon="file"
            title="Just keep it as a note" sub="Changes no client. Kept in full under Notes, lower down this page" />
        </fieldset>
      ) : null}
      {!asNote && (
        <details className="group rounded-md border border-[var(--line)]">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 text-[14px] text-[var(--ink-muted)] [&::-webkit-details-marker]:hidden">
            <Icon name="chevronRight" size={15} className="shrink-0 transition-transform group-open:rotate-90" />
            <span className="min-w-0 truncate">{creating ? `In touch ${shortDate(firstContactOn)}, from ${(SOURCES.find((x) => x.key === from)?.label ?? 'elsewhere').toLowerCase()}, starts at ${advanceStage || 'referred'}` : advanceStage ? `Moves on to ${advanceStage}` : 'Stays at the stage they are at'}</span>
          </summary>
          <div className="flex flex-col gap-2 border-t border-[var(--line)] px-3 py-2.5">
            {/* When a new client first got in touch: they are dated from this, not from today */}
            {creating && (
              <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
                <span className="min-w-[128px] text-[var(--ink-muted)]">First got in touch</span>
                <input type="date" value={firstContactOn} max={todayIso()} onChange={(e) => setFirstContactOn(e.target.value || isoDay(new Date(receivedAt)))}
                  className="min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]" />
                <span className="text-[13px] text-[var(--ink-muted)]">
                  {firstContactOn === isoDay(new Date(receivedAt)) ? `when the Bin received it, ${timeAgo(receivedAt)}` : 'changed by hand'}
                </span>
              </label>
            )}
            {creating && (
              <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
                <span className="min-w-[128px] text-[var(--ink-muted)]">Came from</span>
                <select value={from} onChange={(e) => setSourceSet(e.target.value as SourceKey)}
                  className="min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]">
                  {SOURCES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                </select>
              </label>
            )}
            <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
              <span className="min-w-[128px] text-[var(--ink-muted)]">{creating ? 'Start them at' : 'Move them on to'}</span>
              <select value={advanceStage} onChange={(e) => setAdvanceStage(e.target.value as ApplicantStage | '')}
                className="min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]">
                <option value="">{creating ? 'Referred (as standard)' : 'Leave where they are'}</option>
                {STAGES.filter(([x]) => !(creating && x === 'referred')).map(([x, label]) => (
                  <option key={x} value={x}>{label}</option>
                ))}
              </select>
            </label>
            {creating && !whoFirst && (
              <button type="button" onClick={() => setApplicantTarget('note_only')} className="min-h-[36px] self-start text-[13px] text-[var(--link)] hover:underline">Not a client? Keep it as a note instead</button>
            )}
          </div>
        </details>
      )}
    </>
  );

  if (rejecting) {
    return (
      <Card className="keel-rise overflow-clip">
        {head}
        <RejectForm first={first} busy={busy} onBack={() => setRejecting(false)}
          onReject={(reason, note) => void save({ ...choiceNow, applicantTarget: asNote ? 'create' : applicantTarget, ageNotGiven: true }, { sureNew: true, cannotHelp: { reason, note } })} />
      </Card>
    );
  }

  return (
    <Card className="keel-rise overflow-clip">
      {head}

      {twin && <TwinBand twin={twin} busy={busy} onDiscard={onDiscard} />}

      <div className="grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* What was read: beside the details on a wide screen, folded on a phone */}
        <aside className="hidden border-r border-[var(--line)] bg-[var(--surface-2)] p-4 md:block">
          <div className="sticky top-[76px] lg:top-[88px]">
            <div className="mb-2 text-[13px] font-semibold text-[var(--ink-muted)]">{imagePath ? 'The screenshot' : 'What came in'}</div>
            {source}
          </div>
        </aside>
        <details className="border-b border-[var(--line)] bg-[var(--surface-2)] md:hidden">
          <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 px-4 text-[14px] font-medium text-[var(--ink)]">
            <Icon name={imagePath ? 'file' : 'chat'} size={16} className="text-[var(--accent)]" />
            {imagePath ? 'See the screenshot' : 'See what came in'}
          </summary>
          <div className="px-4 pb-4">{source}</div>
        </details>

        <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-5">
          {whoFirst && who}

          <Part title="Their details">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name" value={a.full_name ?? ''} onChange={(e) => setA('full_name', e.target.value)} />
              <Field label="Phone" figures value={a.phone ?? ''} onChange={(e) => setA('phone', e.target.value)} />
              <div className="col-span-2"><EmailField value={a.email ?? ''} onChange={(v) => setA('email', v || undefined)} /></div>
              {!notClient && <><Field label="Borough or council" value={a.referring_borough ?? a.council ?? ''} onChange={(e) => setA('referring_borough', e.target.value)} />
              <Field label="Budget a month (£)" figures inputMode="numeric" value={a.budget_pcm != null ? String(a.budget_pcm) : ''} onChange={(e) => setA('budget_pcm', e.target.value)} /></>}
            </div>

            {/* The client's own message, saved to their notes so it can be searched */}
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-[var(--ink-muted)]">{notClient ? 'What they said' : 'Notes: what they are looking for'}</span>
              <textarea
                value={a.notes ?? ''}
                onChange={(e) => setA('notes', e.target.value)}
                rows={3}
                placeholder="Area, bedrooms, move-in date, anything they mentioned"
                className="rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-2.5 text-[15px] text-[var(--ink)] outline-none transition-colors focus:border-[var(--accent)]"
              />
            </label>
          </Part>

          {/* The answers that decide which homes they get */}
          {creating && !notClient && (
            <Part title="What decides their homes" help={<span className="ml-auto font-normal">{answered} of {questions.length} answered</span>}>
              <Questions client={person} live onAnswer={answer} ageNotGiven={ageNotGiven} onAgeNotGiven={setAgeNotGiven} />
            </Part>
          )}

          {/* The rest of what Keel read (every answer can be changed on the client's page) */}
          {(a.officer_name || a.council_registered != null || (a.urgency && a.urgency !== 'none') || a.move_by || a.max_top_up != null || a.anchor || a.female_only || a.wants_outdoor) && (
            <Part title="Also read from it">
              <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
                {a.urgency && a.urgency !== 'none' && <Chip>{URGENCY_LABEL[a.urgency] ?? a.urgency}</Chip>}
                {a.council_registered != null && <Chip>On the council's list: {a.council_registered ? 'Yes' : 'No'}</Chip>}
                {a.move_by && <Chip>Move by {shortDate(a.move_by)}</Chip>}
                {a.max_top_up != null && <Chip>Top-up £{a.max_top_up}</Chip>}
                {a.anchor && <Chip>Near {a.anchor}{a.max_travel_mins ? `, ${a.max_travel_mins} min` : ''}</Chip>}
                {a.female_only && <Chip>Women only</Chip>}
                {a.wants_outdoor && <Chip>Garden or balcony</Chip>}
              </div>
              {a.officer_name && (
                <div className="flex flex-wrap items-center gap-x-1.5 text-[14px] text-[var(--ink-muted)]">
                  <Icon name="building" size={14} />
                  Officer: <span className="text-[var(--ink)]">{a.officer_name}</span>
                  {(a.officer_email || a.officer_phone) && <span className="min-w-0 break-all">· {[a.officer_email, a.officer_phone].filter(Boolean).join(' / ')}</span>}
                </div>
              )}
            </Part>
          )}

          {!whoFirst && who}
        </div>
      </div>

      {/* The same phone or email is on a client already: update them, or say it really is someone else */}
      {asking && already && (
        <div role="alertdialog" aria-label="Already a client" className="keel-rise flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--line)] px-4 py-3 text-[14px] sm:px-5" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <span className="min-w-0 flex-1 basis-[240px]"><strong>{already.label} is already a client</strong>, with {matchReasonWords(already.reason).toLowerCase()}{already.sub ? ` (${already.sub})` : ''}. Add this to them, or make a second record?</span>
          <span className="flex flex-wrap gap-2">
            <Button variant="primary" className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => { const next = asking; setAsking(null); setApplicantTarget(already.id); if (next === 'reject') setRejecting(true); else void save({ ...choiceNow, applicantTarget: already.id }); }}>Add to {already.label.split(' ')[0]}</Button>
            <Button className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => { const next = asking; setAsking(null); if (next === 'reject') setRejecting(true); else void save(choiceNow, { sureNew: true }); }}>Make a second record</Button>
          </span>
        </div>
      )}

      <StepFoot>
        <span className="flex items-center justify-between gap-1 sm:justify-start">
          <Button variant="ghost" className="min-h-[44px] px-2" onClick={onDiscard} disabled={busy}><Icon name="trash" size={15} />Discard</Button>
          {!asNote && !notClient && canClose && <Button variant="ghost" className="min-h-[44px] px-2" disabled={busy || needsName} onClick={() => (already ? setAsking('reject') : setRejecting(true))}>Can&apos;t help them</Button>}
        </span>
        <span className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          {creating && !notClient && <LiveFit person={person} />}
          <Button variant="primary" onClick={() => void save()} busy={busy} disabled={needsAge || needsName}>
            {busy ? 'Saving…' : needsName ? 'Give them a name first' : needsAge ? 'Answer their age first' : <>{confirmLabel}{!asNote && <Icon name="arrowRight" size={16} />}</>}
          </Button>
        </span>
      </StepFoot>
    </Card>
  );
}

/** The same person sent another one that is waiting here too: the later one can go, or waits for the first. */
function TwinBand({ twin, busy, onDiscard }: { twin: BinTwin; busy: boolean; onDiscard: () => void }) {
  const at = `${isoDay(new Date(twin.otherAt)) === todayIso() ? 'today' : shortDay(twin.otherAt)} at ${clockTime(twin.otherAt)}`;
  const how = twin.why === 'phone' ? 'the same phone number' : twin.why === 'email' ? 'the same email' : 'the same name';
  if (!twin.repeat) {
    return (
      <p className="m-0 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface-2)] px-4 py-2 text-[14px] text-[var(--ink-muted)] sm:px-5">
        <Icon name="layers" size={15} className="shrink-0 text-[var(--accent)]" />They sent {twin.same ? 'the same thing again' : 'another message'} {at}. It waits here too.
      </p>
    );
  }
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--line)] px-4 py-3 text-[14px] sm:px-5" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
      <span className="flex min-w-0 flex-1 basis-[240px] items-start gap-2"><Icon name="layers" size={16} className="mt-0.5 shrink-0" />
        <span>{twin.same ? <><strong>Sent twice.</strong> The very same words came {at}, and that one is waiting here as well.</>
          : <><strong>Two from one person.</strong> They have {how} as the one that came {at}. Confirm that one first, then this can be added to them.</>}</span>
      </span>
      {twin.same && <Button className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy} onClick={onDiscard}>Discard this copy</Button>}
    </div>
  );
}

function Choice({ name, checked, onChange, icon, title, sub }: {
  name: string; checked: boolean; onChange: () => void; icon: IconName; title: ReactNode; sub?: string;
}) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 transition-colors"
      style={{
        borderColor: checked ? 'var(--accent)' : 'var(--line)',
        background: checked ? 'color-mix(in srgb, var(--accent-soft) 70%, var(--surface))' : 'var(--surface)',
      }}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[15px] text-[var(--ink)]">
          <Icon name={icon} size={15} className="shrink-0 text-[var(--accent)]" />
          <span className="min-w-0 break-words">{title}</span>
        </span>
        {sub && <span className="mt-0.5 block text-[13px] text-[var(--ink-muted)]">{sub}</span>}
      </span>
    </label>
  );
}

/** What fits so far, changing as the answers do: the same rules as everywhere else in Keel. */
function LiveFit({ person }: { person: Applicant }) {
  const x = useTriageInputs();
  const t = useMemo(() => triageOf(person, { ...x, deals: [] }), [person, x.properties, x.opts, x.ctx, x.myName]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = t.matches.ready;
  return (
    <span aria-live="polite" className="min-w-0 text-center text-[13px] text-[var(--ink-muted)] sm:text-right" title={t.matches.best.map((b) => shortAddress(b.address)).join('\n') || undefined}>
      {n ? <><strong className="font-semibold text-[var(--ink)]">{n} {n === 1 ? 'home' : 'homes'}</strong> {n === 1 ? 'fits' : 'fit'} so far</> : 'No home fits so far'}
    </span>
  );
}
