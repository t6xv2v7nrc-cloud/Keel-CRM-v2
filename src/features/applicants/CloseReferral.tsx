import { useMemo, useState } from 'react';
import { Button, Help, Icon, useToast } from '../../components/ui';
import { useAddNote, useCloseReferral, useOfficerReply, useOfficers, usePeople } from '../../lib/hooks';
import { CLOSE_KINDS, CLOSE_REASONS, clientRejectText, closeLine, readCloseLine, rejectEmail, reopenStage, tellsClient } from '../../lib/closeReferral';
import type { CloseKind } from '../../lib/closeReferral';
import { closedEarly } from '../../lib/warmUp';
import { fromHousingOfficer } from '../../lib/money';
import { caseworkAddress, mailtoLink, replyState } from '../../lib/viewings';
import { copyText } from '../../lib/clipboard';
import { shortDate } from '../../lib/format';
import { OutlookSendButton } from '../outlook/Outlook';
import type { Activity, Applicant } from '../../lib/types';
import { ClientMessage } from './ClientMessage';

const chip = (on: boolean) => `inline-flex min-h-[36px] pointer-coarse:min-h-[44px] items-center rounded border px-3 text-[13px] font-medium ${on
  ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] bg-[var(--card)] text-[var(--quiet)] hover:text-[var(--text)]'}`;
const small = 'min-h-0 px-3 py-1.5 text-[13px]';

/** Closing from Warm up (lib/warmUp.ts): what is still to do before this reason is fair, and whether to ask once more. */
export interface CloseGuard { check: (reason: string | null) => { ok: boolean; left: string[] }; /** "homeless tonight" */ sure: string | null }

/** Reject a referral (Keel cannot help) or move the client to Lost (they went elsewhere), with why; then, for a housing
 *  officer's referral, tell the officer. Opened from Reject referral in the client's header, and from Warm up, where `guard`
 *  shows what is left first and `plain` leaves off the box, as it is already in one. */
export function ClosePanel({ applicant, onClose, guard, plain = false }: { applicant: Applicant; onClose: () => void; guard?: CloseGuard; plain?: boolean }) {
  const close = useCloseReferral();
  const { toast } = useToast();
  const officerReferral = fromHousingOfficer(applicant);
  const [kind, setKind] = useState<CloseKind>(officerReferral && (applicant.stage === 'lead' || applicant.stage === 'referred') ? 'rejected' : 'lost');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState<{ kind: CloseKind; reason: string } | null>(null);
  // taken before they move: a first reply still owed is answered by telling the officer
  const owed = useMemo(() => !!replyState(applicant)?.waiting, []); // eslint-disable-line react-hooks/exhaustive-deps
  const first = applicant.full_name.split(' ')[0];
  const needsWords = reason === 'Other' && !note.trim();
  const [asking, setAsking] = useState(false); // once more, for someone with nowhere to go
  const { ok, left } = guard?.check(reason || null) ?? { ok: true, left: [] };
  const frame = plain ? '' : 'mt-6';

  const go = () => close.mutate({ applicant, to: 'lost', body: closeLine(kind, applicant.stage, reason, note), also: ok ? undefined : closedEarly(left) }, {
    onSuccess: () => {
      toast(kind === 'rejected' ? `${first}'s referral rejected` : `${first} moved to Lost`, 'success');
      if (officerReferral || tellsClient(kind, reason)) setDone({ kind, reason }); else onClose();
    },
    onError: (e) => toast((e as Error).message, 'danger'),
  });

  if (done) {
    return (
      <div className={`keel-rise flex flex-col gap-5 ${frame}`}>
        <TellThem applicant={applicant} kind={done.kind} reason={done.reason} owed={owed} />
        <div><Button onClick={onClose}>Finish</Button></div>
      </div>
    );
  }

  return (
    <div className={`keel-rise flex flex-col gap-3 ${frame}`}>
      {!ok && (
        <div className="border-l-2 border-[var(--text)] pl-3 text-[14px] text-[var(--text)]" role="status">
          <p className="m-0 font-semibold">Still to do before closing {first}</p>
          <ul className="m-0 mt-1 list-none p-0">{left.map((l) => <li key={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</li>)}</ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-semibold text-[var(--text)]">Close {first}'s referral</span>
        <Help topic="closeReferral" />
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-8 w-8 place-items-center rounded-md pointer-coarse:h-11 pointer-coarse:w-11 text-[var(--quiet)] hover:bg-[var(--card)] hover:text-[var(--text)]">
          <Icon name="x" size={16} />
        </button>
      </div>

      <div role="radiogroup" aria-label="What happened" className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(CLOSE_KINDS) as CloseKind[]).map((k) => {
          const on = kind === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} onClick={() => { setKind(k); setReason(''); setAsking(false); }}
              className={`flex min-h-[56px] flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${on
                ? 'border-[var(--text)] bg-[var(--soft)]' : 'border-[var(--edge)] bg-[var(--card)] hover:border-[var(--action)]'}`}>
              <span className={`text-[14px] font-semibold ${on ? 'text-[var(--text)]' : 'text-[var(--text)]'}`}>{CLOSE_KINDS[k].title}</span>
              <span className="text-[13px] text-[var(--quiet)]">{CLOSE_KINDS[k].words}</span>
            </button>
          );
        })}
      </div>

      <ReasonPicker kind={kind} reason={reason} note={note} onReason={setReason} onNote={setNote} />
      <p className="m-0 text-[13px] text-[var(--quiet)]">
        {first} moves to Lost: no longer matched, chased or counted as active. The reason goes on their timeline, and Reopen brings them back.
        {[tellsClient(kind, reason) ? first : null, officerReferral ? applicant.officer_name?.trim() || 'the officer' : null].filter(Boolean).length
          ? ` Next, Keel drafts a message to ${[tellsClient(kind, reason) ? first : null, officerReferral ? applicant.officer_name?.trim() || 'the officer' : null].filter(Boolean).join(' and one to ')}.` : ''}
      </p>
      {asking && guard?.sure ? (
        <div className="keel-rise flex flex-col gap-2 border-l-2 border-[var(--text)] pl-3" role="alertdialog" aria-label={`Close ${first}?`}>
          <p className="m-0 text-[15px] font-semibold text-[var(--text)]">{first} is {guard.sure}. Close them all the same?</p>
          <div className="flex flex-wrap gap-2">
            <Button autoFocus onClick={() => setAsking(false)}>Keep {first} open</Button>
            <Button busy={close.isPending} disabled={close.isPending} onClick={go}>Yes, close {first}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button busy={close.isPending} variant={ok ? 'primary' : 'secondary'} disabled={close.isPending || !reason || needsWords} onClick={guard?.sure ? () => setAsking(true) : go}>
            {!ok ? 'Close anyway' : kind === 'rejected' ? `Reject ${first}'s referral` : `Move ${first} to Lost`}
          </Button>
          <Button disabled={close.isPending} onClick={onClose}>Cancel</Button>
          {!reason && <span className="text-[13px] text-[var(--quiet)]">Pick why first.</span>}
        </div>
      )}
    </div>
  );
}

/** Why, from the list, with anything to add in their own words (needed for Other). */
export function ReasonPicker({ kind, reason, note, onReason, onNote }: { kind: CloseKind; reason: string; note: string; onReason: (v: string) => void; onNote: (v: string) => void }) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-[var(--quiet)]">Why</span>
        <div className="flex flex-wrap gap-1.5">
          {CLOSE_REASONS[kind].map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} className={chip(reason === r)} onClick={() => onReason(reason === r ? '' : r)}>{r}</button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-[var(--quiet)]">{reason === 'Other' ? 'Say why' : 'Anything to add (optional, kept on their timeline)'}</span>
        <input value={note} onChange={(e) => onNote(e.target.value)} maxLength={200}
          placeholder={kind === 'rejected' ? 'e.g. family of 6, nothing over 3 bed' : 'e.g. moved in with family in Luton'}
          className="h-10 rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
      </label>
    </>
  );
}

/** After closing: the drafted message to the client (only when Keel cannot help them), and the one to their officer. */
export function TellThem({ applicant, kind, reason, owed }: { applicant: Applicant; kind: CloseKind; reason: string; owed: boolean }) {
  const { myName } = usePeople();
  const addNote = useAddNote();
  const first = applicant.full_name.split(' ')[0];
  return (
    <>
      {tellsClient(kind, reason) && (
        <section className="flex flex-col gap-2">
          <h4 className="m-0 text-[15px] font-semibold text-[var(--text)]">Tell {first}</h4>
          <ClientMessage applicant={applicant} draft={clientRejectText(applicant, reason, myName)} subject="Your enquiry with Keel Lettings" what="the message"
            onSent={(by) => addNote.mutate({ applicantId: applicant.id, channel: by, text: 'Told them Keel cannot help at the moment' })} />
        </section>
      )}
      {fromHousingOfficer(applicant) && <TellOfficer applicant={applicant} kind={kind} reason={reason} owed={owed} />}
    </>
  );
}

/** The drafted email to the officer who sent them, to send or copy. Sending it answers a first reply still owed. */
function TellOfficer({ applicant, kind, reason, owed }: { applicant: Applicant; kind: CloseKind; reason: string; owed: boolean }) {
  const { officers } = useOfficers();
  const { myName } = usePeople();
  const reply = useOfficerReply();
  const addNote = useAddNote();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const officer = applicant.officer_name?.trim() || 'the officer';
  const to = caseworkAddress(applicant, officers);
  const draft = rejectEmail(applicant, kind, reason, myName);
  const told = () => {
    if (done) return;
    setDone(true);
    if (owed) reply.mutate({ applicant, patch: { officer_replied_at: new Date().toISOString() }, officer });
    else addNote.mutate({ applicantId: applicant.id, channel: 'note', text: `Told ${officer} by email that the referral is closed` });
  };
  return (
    <section className="flex flex-col gap-2">
      <h4 className="m-0 text-[15px] font-semibold text-[var(--text)]">Tell {officer}</h4>
      <div className="flex flex-wrap items-center gap-2">
        {to.address && (
          <a href={mailtoLink(to.address, draft)} onClick={told}
            className={`inline-flex items-center gap-1.5 rounded-md bg-[var(--action)] font-medium text-[var(--on-action)] hover:bg-[var(--action-hover)] pointer-coarse:min-h-[44px] ${small}`}>
            <Icon name="mail" size={14} />Email {officer === 'the officer' ? 'the officer' : officer.split(' ')[0]}
          </a>
        )}
        {to.address && <OutlookSendButton to={[to.address]} subject={draft.subject} body={draft.body} what={`the email to ${officer}`} onSent={told} />}
        <Button className={small} onClick={async () => { if (await copyText(draft.body)) toast('Email copied', 'success'); }}><Icon name="file" size={14} />Copy</Button>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-[13px] text-[var(--action)] hover:underline">
          {open ? 'Hide the email' : 'See the email'}
        </button>
      </div>
      {to.note && <span className="text-[12px] text-[var(--quiet)]">{to.note}</span>}
      {!to.address && !to.note && <span className="text-[12px] text-[var(--quiet)]">No email saved for {officer}: copy it into a message instead.</span>}
      {done && <span className="keel-rise inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--good)]"><Icon name="check" size={14} strokeWidth={2.6} />Noted on their timeline</span>}
      {open && <pre className="keel-rise m-0 whitespace-pre-wrap break-words rounded-md border border-[var(--line)] bg-[var(--card)] p-3 font-sans text-[13px] text-[var(--text)]">{draft.body}</pre>}
    </section>
  );
}

/** On a client who is Lost: rejected or lost, why and when (from their timeline), and Reopen. */
export function LostBand({ applicant, activities }: { applicant: Applicant; activities: Activity[] }) {
  const reopen = useCloseReferral();
  const { toast } = useToast();
  const first = applicant.full_name.split(' ')[0];
  // their newest stage move (activities come newest first): its reason when it was a rejection or a move to Lost
  const last = activities.find((a) => a.kind === 'stage_change');
  const read = readCloseLine(last?.body);
  const to = reopenStage(read?.from ?? null, fromHousingOfficer(applicant));
  const go = () => reopen.mutate({ applicant, to, body: `Reopened: back to ${to}${read ? ` (was ${read.kind === 'rejected' ? 'rejected' : 'lost'}: ${read.reason})` : ''}` }, {
    onSuccess: () => toast(`${first} is back in the Pipeline`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] text-[var(--text)]">
      <Icon name="x" size={16} />
      <span className="min-w-0 flex-1 basis-[220px]">
        <strong>{read?.kind === 'rejected' ? 'Referral rejected' : 'Lost'}</strong>
        {read ? `: ${read.reason}` : ''}
        {last || applicant.stage_changed_at ? <span className="opacity-80"> ({shortDate(last?.created_at ?? applicant.stage_changed_at!)})</span> : null}
      </span>
      <Button busy={reopen.isPending} className={small} disabled={reopen.isPending} onClick={go}>Reopen {first}</Button>
    </div>
  );
}

