import type { ApplicantStage } from '../../types/extraction';

const STAGE_LABELS: Record<ApplicantStage, string> = {
  lead: 'Lead',
  referred: 'Referred',
  viewing: 'Viewing',
  offer: 'Offer',
  placed: 'Placed',
  fee_invoiced: 'Fee invoiced',
  fee_paid: 'Fee paid',
  lost: 'Lost',
};

// green ink once it is going well, quiet once it is over, black before that; the word always says which
const STAGE_INK: Record<ApplicantStage, string> = {
  lead: 'text', referred: 'text', viewing: 'good', offer: 'good', placed: 'good', fee_invoiced: 'good', fee_paid: 'good', lost: 'quiet',
};

/** Where a client has got to, as a small plain tag. */
export function StageBadge({ stage }: { stage: ApplicantStage }) {
  return (
    <span className="inline-flex items-center rounded bg-[var(--soft)] px-2 py-0.5 text-[13px] font-medium" style={{ color: `var(--${STAGE_INK[stage]})` }}>
      {STAGE_LABELS[stage]}
    </span>
  );
}

/** The same in plain words, on a line with other words. */
export function StageWords({ stage }: { stage: ApplicantStage }) {
  return <span style={{ color: `var(--${STAGE_INK[stage]})` }} className={STAGE_INK[stage] === 'good' ? 'font-semibold' : ''}>{STAGE_LABELS[stage]}</span>;
}

/** "New": a client who got in touch in the last 7 days. */
export function FreshWord() {
  return (
    <span title="Got in touch in the last 7 days"
      className="inline-flex items-center text-[13px] font-semibold text-[var(--new)]">
      New
    </span>
  );
}

/** "On ice", with the return date when there is one. */
export function IceBadge({ until }: { until?: string | null }) {
  return (
    <span title="Paused until they are ready: not matched, not flagged as stuck"
      className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[12px] font-semibold"
      style={{ background: 'var(--soft)', color: 'var(--text)' }}>
      On ice{until ? ` until ${until}` : ''}
    </span>
  );
}
