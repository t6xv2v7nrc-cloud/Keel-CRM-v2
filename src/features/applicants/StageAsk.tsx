import { useCallback, useEffect, useState } from 'react';
import { Button, Icon, useToast } from '../../components/ui';
import { useApplicant, useMoveStage } from '../../lib/hooks';
import { isHoused } from '../../lib/search';
import { BACK_REASONS, moveKind } from '../../lib/stageRules';
import type { Applicant } from '../../lib/types';
import type { ApplicantStage } from '../../types/extraction';
import { ClosePanel } from './CloseReferral';

const NAME: Record<ApplicantStage, string> = { lead: 'Lead', referred: 'Referred', viewing: 'Viewing', offer: 'Offer', placed: 'Placed', fee_invoiced: 'Fee invoiced', fee_paid: 'Fee paid', lost: 'Lost' };
const EVENT = 'keel:stage-ask';
type Ask = { id: string; to: ApplicantStage };

/** Every hand-made stage move goes through here: forward and out of Lost happen at once, back and Lost ask why first. */
export function useStageChange(): { change: (a: Applicant, to: ApplicantStage) => void; pending: boolean } {
  const move = useMoveStage();
  const { toast } = useToast();
  const change = useCallback((a: Applicant, to: ApplicantStage) => {
    const kind = moveKind(a.stage, to);
    if (kind === 'same') return;
    if (kind === 'back' || kind === 'lost') { window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail: { id: a.id, to } })); return; }
    move.mutate({ id: a.id, from: a.stage, to }, {
      onSuccess: () => toast(kind === 'reopen' ? `${a.full_name.split(' ')[0]} is back in the Pipeline` : `${a.full_name.split(' ')[0]} → ${NAME[to]}`, 'success', { draw: to === 'placed' && !isHoused(a) ? 'moved' : undefined }),
      onError: (e) => toast(`Could not change the stage: ${(e as Error).message}`, 'danger'),
    });
  }, [move, toast]);
  return { change, pending: move.isPending };
}

/** Mounted once in the app shell. */
export function StageAskHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    const on = (e: Event) => setAsk((e as CustomEvent<Ask>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!ask) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAsk(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [ask]);
  return ask ? <StageSheet key={`${ask.id}${ask.to}`} ask={ask} onClose={() => setAsk(null)} /> : null;
}

function StageSheet({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const { data: live } = useApplicant(ask.id);
  // as they were when asked: once closed they are Lost, but the email to their officer still needs them
  const [applicant, setApplicant] = useState<Applicant | null>(null);
  useEffect(() => { if (live && !applicant) setApplicant(live); }, [live, applicant]);
  if (!applicant) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Move ${applicant.full_name} to ${NAME[ask.to]}`} onClick={(e) => e.stopPropagation()}
        className="keel-rise max-h-[92vh] w-full overflow-y-auto keel-float rounded-t-2xl p-4 pt-0 sm:max-w-[560px] sm:rounded-2xl">
        {ask.to === 'lost' ? <ClosePanel applicant={applicant} onClose={onClose} /> : <BackPanel applicant={applicant} to={ask.to} onClose={onClose} />}
      </div>
    </div>
  );
}

function BackPanel({ applicant, to, onClose }: { applicant: Applicant; to: ApplicantStage; onClose: () => void }) {
  const move = useMoveStage();
  const { toast } = useToast();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const first = applicant.full_name.split(' ')[0];
  const why = [reason === 'Other' ? '' : reason, note.trim()].filter(Boolean).join(', ');
  const go = () => move.mutate({ id: applicant.id, from: applicant.stage, to, reason: why }, {
    onSuccess: () => { toast(`${first} moved back to ${NAME[to]}`, 'success'); onClose(); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <div className="flex flex-col gap-3 pt-4">
      <div className="flex items-center gap-2">
        <h2 className="m-0 flex-1 text-[17px] font-semibold text-[var(--text)]">Move {first} back from {NAME[applicant.stage]} to {NAME[to]}?</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-md text-[var(--quiet)] hover:bg-[var(--soft)]"><Icon name="x" size={17} /></button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Why">
        {BACK_REASONS.map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)}
            className={`inline-flex min-h-[36px] items-center rounded border px-3 text-[13px] font-medium ${reason === r ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] bg-[var(--card)] text-[var(--quiet)] hover:text-[var(--text)]'}`}>{r}</button>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} aria-label={reason === 'Other' ? 'Say why' : 'Anything to add'} placeholder={reason === 'Other' ? 'Say why' : 'Anything to add (optional)'}
        className="h-10 rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
      <p className="m-0 text-[13px] text-[var(--quiet)]">Why goes on their timeline. Their properties stay as they are on Progress.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" busy={move.isPending} disabled={!why || !reason} onClick={go}>Move {first} back</Button>
        <Button onClick={onClose}>Keep them at {NAME[applicant.stage]}</Button>
      </div>
    </div>
  );
}
