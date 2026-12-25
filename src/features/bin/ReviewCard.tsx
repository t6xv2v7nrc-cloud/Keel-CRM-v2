import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Card, EmailField, Field, Help, Icon, TierBadge } from '../../components/ui';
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
import { HOUSEHOLD_LABEL, WORK_STATUS_LABEL, URGENCY_LABEL } from '../../lib/tiering';
import { isoDay, todayIso } from '../../lib/calls';
import { clockTime, shortDate, shortDay, timeAgo } from '../../lib/format';
import { binWait } from '../../lib/viewings';
import { receivedWords } from '../../lib/search';
import { confidenceWords, docTypeWords, matchReasonWords } from '../../lib/binWords';
import { BinTriage } from '../triage/Triage';
import { SOURCES, sourceOf } from '../../lib/newClient';
import type { SourceKey } from '../../lib/newClient';
import { useNewClientRule } from '../../lib/hooks';

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-[var(--chip-bg)] px-2.5 py-0.5 text-[13px] text-[var(--chip-fg)]">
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
  onDone: () => void;
  onDiscard: () => void;
  /** Reports the card's current draft and choice, so "Confirm all" saves exactly what the card shows. */
  onStateChange?: (itemId: string, state: CardState | null) => void;
  /** When the Bin received it: a new client is dated from then, not from when it is confirmed. */
  receivedAt: string;
  /** Another item waiting here from the same person */
  twin?: BinTwin;
  /** Where it came from: "Website enquiry", "Pasted text", an officer's email, or the hint typed with a screenshot. */
  sourceHint?: string | null;
}

/** One thing in the Bin to check (§5.3): what it is and how sure Keel is across the top, what was read on the left
 *  (folded away on a phone), the details and what should happen on the right, Discard and Confirm at the foot. */
export function ReviewCard({ itemId, imagePath, extraction, matches, onDone, onDiscard, onStateChange, receivedAt, sourceHint, twin }: ReviewCardProps) {
  const { toast } = useToast();
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Editable copy of the extraction
  const [draft, setDraft] = useState<Extraction>(() => prepared(extraction));

  // Match choices: start from the shared default (best match, else create)
  // until someone chooses, it follows what Keel knows now (the client list may still be loading, or one just confirmed)
  const [chosen, setApplicantTarget] = useState<string | null>(null);
  const standard = defaultChoice(draft, matches).applicantTarget;
  const applicantTarget = chosen ?? standard;
  const notClient = notAClient(draft);
  const [advanceStage, setAdvanceStage] = useState<ApplicantStage | ''>('');
  // a new client is dated from when they got in touch: when the Bin received it, unless changed here
  const [firstContactOn, setFirstContactOn] = useState(() => isoDay(new Date(receivedAt)));
  // age is a required question for a new client (it sets their rate): a date of birth, an age band, or "not given yet"
  const [ageNotGiven, setAgeNotGiven] = useState(false);
  // where they came from: worked out from how it arrived and who sent them, until it is corrected here
  const [sourceSet, setSourceSet] = useState<SourceKey | null>(null);
  const from = sourceSet ?? sourceOf(draft, sourceHint, !!imagePath);
  const assignee = useNewClientRule();
  // making a second record for someone already here is asked about first
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    onStateChange?.(itemId, { extraction: draft, choice: { applicantTarget, advanceStage: advanceStage || null, firstContactOn, ageNotGiven, source: sourceSet }, chosen: chosen !== null });
    return () => onStateChange?.(itemId, null);
  }, [itemId, draft, applicantTarget, advanceStage, firstContactOn, ageNotGiven, sourceSet, chosen, onStateChange]);

  useEffect(() => {
    if (imagePath) signedBinUrl(imagePath).then(setImgUrl);
  }, [imagePath]);

  const a = draft.applicant ?? {};
  const setA = (k: string, v: string | undefined) => setDraft((d) => ({ ...d, applicant: { ...d.applicant, [k]: v } }));
  const choiceNow: ConfirmChoice = { applicantTarget, advanceStage: advanceStage || null, firstContactOn, ageNotGiven, source: sourceSet };
  const needsAge = ageUnanswered(draft, choiceNow);
  const asksAge = applicantTarget === 'create' && (needsAge || !!a.age_band || !!a.date_of_birth || ageNotGiven);
  const creating = applicantTarget === 'create';

  const kind = docTypeWords(draft.doc_type);
  const sure = confidenceWords(draft.confidence);
  const wait = binWait(receivedAt);
  const received = receivedWords({ created_at: receivedAt, nominated_at: null });

  const confirmLabel = useMemo(() => {
    if (applicantTarget === 'create' && a.full_name) return `Confirm and create ${a.full_name.split(' ')[0]}`;
    if (applicantTarget !== 'create' && applicantTarget !== 'note_only') {
      const m = matches?.applicant.find((x) => x.id === applicantTarget);
      return `Confirm and update ${m?.label.split(' ')[0] ?? 'record'}`;
    }
    return 'Confirm and keep the note';
  }, [applicantTarget, a.full_name, matches]);

  const already = creating ? matches?.applicant.find(isSureMatch) : undefined;
  const handleConfirm = async (choice: ConfirmChoice = choiceNow, sureNew = false) => {
    if (already && choice.applicantTarget === 'create' && !sureNew) { setAsking(true); return; }
    setBusy(true);
    try {
      const out = await confirmInboxItem({ inboxItemId: itemId, extraction: draft, choice, assign: assignee() });
      toast(out.applicantName ? `Saved: ${out.applicantName}` : 'Saved', 'success');
      onDone();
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

  const suredStyle = sure.tone === 'sure'
    ? { background: 'var(--good-bg)', color: 'var(--good-fg)' }
    : { background: 'var(--note-bg)', color: 'var(--note-fg)' };

  return (
    <Card className="keel-rise overflow-clip">
      {/* What it is, how sure, when it came */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-[var(--line)] px-4 py-3 sm:px-5"
        style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--accent-soft) 75%, transparent), transparent 75%)' }}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--surface)] text-[var(--accent)] shadow-[var(--shadow-card)]">
          <Icon name={kind.icon} size={19} />
        </span>
        <div className="min-w-0 flex-1 basis-[200px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[16px] font-semibold text-[var(--ink)]">{kind.label}</span>
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold" style={suredStyle}
              title={`Keel is ${Math.round((draft.confidence ?? 0) * 100)}% sure of this read`}>
              <Icon name={sure.tone === 'sure' ? 'check' : 'alert'} size={12} strokeWidth={2.4} />{sure.label}
            </span>
          </div>
          {draft.summary && <p className="m-0 mt-1 text-[14px] text-[var(--ink)]">{draft.summary}</p>}
        </div>
        <div className="flex basis-full flex-wrap gap-x-3 text-[13px] text-[var(--ink-muted)] sm:basis-auto sm:flex-col sm:items-end sm:text-right">
          <span title={received}>{received.replace(/ \(.*\)$/, '')}</span>
          <span className={wait.late ? 'inline-flex items-center gap-1 font-semibold text-[var(--gold-ink)] sm:justify-end' : ''}>{wait.late && <Icon name="clock" size={12} />}{wait.words}{wait.late ? ', late' : ''}</span>
          {sourceHint && <span className="max-w-[220px] truncate" title={sourceHint}>{sourceHint}</span>}
        </div>
      </div>

      {twin && <TwinBand twin={twin} busy={busy} onDiscard={onDiscard} />}

      <div className="grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* What was read: beside the details on a wide screen, folded on a phone */}
        <aside className="hidden border-r border-[var(--line)] bg-[var(--surface-2)] p-4 md:block">
          <div className="sticky top-[132px] lg:top-[88px]">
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
          {/* Keel's first read of a new referral: how hot, what fits, what to do once it is confirmed */}
          {creating && draft.applicant && <BinTriage applicant={draft.applicant} receivedAt={receivedAt} />}

          <Part title="Their details">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name" value={a.full_name ?? ''} onChange={(e) => setA('full_name', e.target.value)} />
              <Field label="Phone" mono value={a.phone ?? ''} onChange={(e) => setA('phone', e.target.value)} />
              <div className="col-span-2"><EmailField value={a.email ?? ''} onChange={(v) => setA('email', v || undefined)} /></div>
              {!notClient && <><Field label="Borough or council" value={a.referring_borough ?? a.council ?? ''} onChange={(e) => setA('referring_borough', e.target.value)} />
              <Field label="Budget a month (£)" mono inputMode="numeric" value={a.budget_pcm != null ? String(a.budget_pcm) : ''} onChange={(e) => setA('budget_pcm', e.target.value)} /></>}
            </div>

            {/* Age: required for a new client (it sets the rent they are paid) */}
            {asksAge && (
              <div className="flex flex-col gap-2 rounded-md border px-3 py-2.5"
                style={{ borderColor: needsAge ? 'var(--note-fg)' : 'var(--line)', background: needsAge ? 'var(--note-bg)' : 'transparent' }}>
                <span className="text-[13px] font-medium" style={{ color: needsAge ? 'var(--note-fg)' : 'var(--ink-muted)' }}>
                  Age {needsAge ? '(needed: under 35 they are paid the shared rate, 35 or over the 1 bed rate)' : ''}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="date" value={a.date_of_birth ?? ''} max={todayIso()} aria-label="Date of birth"
                    onChange={(e) => setA('date_of_birth', e.target.value || undefined)}
                    className="min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]" />
                  <span className="text-[13px] text-[var(--ink-muted)]">or</span>
                  <select value={a.age_band ?? (ageNotGiven ? 'not_given' : '')} aria-label="Age band"
                    onChange={(e) => {
                      const v = e.target.value;
                      setAgeNotGiven(v === 'not_given');
                      setA('age_band', v === 'under_35' || v === '35_plus' ? v : undefined);
                    }}
                    className="min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]">
                    <option value="">Choose…</option>
                    <option value="under_35">Under 35</option>
                    <option value="35_plus">35 or over</option>
                    <option value="not_given">Not given yet: ask them</option>
                  </select>
                </div>
              </div>
            )}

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

          {/* What Keel read from it (read-only; every answer can be changed on the client page) */}
          {(a.tier != null || a.household_type || a.on_uc != null || a.officer_name || a.bedrooms_needed != null || a.move_by || a.anchor || a.female_only) && (
            <Part title="What Keel read from it">
              <div className="flex flex-wrap items-center gap-1.5">
                {a.tier != null && <TierBadge tier={a.tier} />}
                {a.household_type && <Chip>{HOUSEHOLD_LABEL[a.household_type] ?? a.household_type}</Chip>}
                {a.on_uc != null && <Chip>UC: {a.on_uc ? 'Yes' : 'No'}</Chip>}
                {a.pip != null && <Chip>PIP: {a.pip ? 'Yes' : 'No'}</Chip>}
                {a.lcwra != null && <Chip>LCWRA: {a.lcwra ? 'Yes' : 'No'}</Chip>}
                {a.council_registered != null && <Chip>On the council's list: {a.council_registered ? 'Yes' : 'No'}</Chip>}
                {a.work_status && <Chip>{WORK_STATUS_LABEL[a.work_status] ?? a.work_status}</Chip>}
                {a.urgency && a.urgency !== 'none' && <Chip>{URGENCY_LABEL[a.urgency] ?? a.urgency}</Chip>}
                {a.bedrooms_needed != null && <Chip>{a.bedrooms_needed === 0 ? 'Studio' : `${a.bedrooms_needed} bed`}</Chip>}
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

          {/* What should happen */}
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend className="mb-2 flex items-center gap-1.5 p-0 text-[13px] font-semibold text-[var(--ink-muted)]">What should happen? <Help topic="binChoice" /></legend>
            {matches?.applicant.map((m) => (
              <Choice key={m.id} name={`app-${itemId}`} checked={applicantTarget === m.id} onChange={() => setApplicantTarget(m.id)} icon="user"
                title={<>Add to <strong>{m.label}</strong></>}
                sub={`${isSureMatch(m) ? 'Already a client' : isLikelyMatch(m) ? 'May be the same person' : 'Not very alike'}: ${matchReasonWords(m.reason)}${m.sub ? `. ${m.sub}` : ''}`} />
            ))}
            {a.full_name && (
              <Choice name={`app-${itemId}`} checked={creating} onChange={() => setApplicantTarget('create')} icon="plus"
                title={<>New client: <strong>{a.full_name}</strong></>} sub={notClient ? 'Only if they are looking for a home themselves' : matches?.applicant.some(isLikelyMatch) ? 'Only if they are not the person above' : 'Starts a new record with these details'} />
            )}
            <Choice name={`app-${itemId}`} checked={applicantTarget === 'note_only'} onChange={() => setApplicantTarget('note_only')} icon="file"
              title="Just keep it as a note" sub="Changes no client. Kept in full under Notes, lower down this page" />

            {applicantTarget !== 'note_only' && (
              <div className="mt-1 flex flex-col gap-2 rounded-md bg-[var(--surface-2)] px-3 py-2.5">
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
                      {SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </select>
                  </label>
                )}
                <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
                  <span className="min-w-[128px] text-[var(--ink-muted)]">{creating ? 'Start them at' : 'Move them on to'}</span>
                  <select value={advanceStage} onChange={(e) => setAdvanceStage(e.target.value as ApplicantStage | '')}
                    className="min-h-[40px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]">
                    <option value="">{creating ? 'Referred (as standard)' : 'Leave where they are'}</option>
                    {STAGES.filter(([s]) => !(creating && s === 'referred')).map(([s, label]) => (
                      <option key={s} value={s}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </fieldset>
        </div>
      </div>

      {/* The same phone or email is on a client already: update them, or say it really is someone else */}
      {asking && already && (
        <div role="alertdialog" aria-label="Already a client" className="keel-rise flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--line)] px-4 py-3 text-[14px] sm:px-5" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <span className="min-w-0 flex-1 basis-[240px]"><strong>{already.label} is already a client</strong>, with {matchReasonWords(already.reason).toLowerCase()}{already.sub ? ` (${already.sub})` : ''}. Add this to them, or make a second record?</span>
          <span className="flex flex-wrap gap-2">
            <Button variant="primary" className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => { setAsking(false); setApplicantTarget(already.id); void handleConfirm({ ...choiceNow, applicantTarget: already.id }); }}>Add to {already.label.split(' ')[0]}</Button>
            <Button className="min-h-0 px-3 py-1.5 text-[13px]" disabled={busy} onClick={() => { setAsking(false); void handleConfirm(choiceNow, true); }}>Make a second record</Button>
          </span>
        </div>
      )}

      {/* Discard or confirm */}
      <div className="flex flex-col-reverse gap-2 border-t border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 sm:flex-row sm:items-center sm:px-5">
        <Button variant="danger" className="w-full sm:w-auto" onClick={onDiscard} disabled={busy}><Icon name="trash" size={15} />Discard</Button>
        <Button variant="primary" className="w-full sm:ml-auto sm:w-auto" onClick={() => handleConfirm()} busy={busy} disabled={needsAge} title={needsAge ? 'Answer their age first' : undefined}>
          {busy ? 'Saving…' : needsAge ? 'Answer their age first' : <><Icon name="check" size={16} strokeWidth={2.4} />{confirmLabel}</>}
        </Button>
      </div>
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
