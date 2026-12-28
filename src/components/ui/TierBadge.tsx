import { Icon } from './Icon';
import { tierCount, tierLabel, tierStyle } from '../../lib/tiering';

/** Priority badge with the tier's name from Team settings. Tier 1 = highest priority. A client in the last tier
 *  ("everyone else") because answers are missing shows "Needs info" and what is missing (`needs`, from tierNeeds). With
 *  `onAsk` that is a button: it opens the message asking them (features/applicants/AskInfo.tsx); `asked` is when they were. */
export function TierBadge({ tier, title, needs, onAsk, asked, who }: { tier: number | null | undefined; title?: string; needs?: string[]; onAsk?: () => void; asked?: string; who?: string }) {
  if (typeof tier !== 'number' || tier < 1 || tier > tierCount()) {
    return <span className="text-[13px] text-[var(--ink-muted)]">·</span>;
  }
  if (needs?.length) {
    const words = `Needs info: ${needs.join(', ')}`;
    if (onAsk) {
      return (
        <button type="button" onClick={onAsk} title={`${words}. ${asked ? `Asked ${asked}, no answer yet. ` : ''}Tap to ask on WhatsApp or by email`} aria-label={`${words}. Ask ${who ?? 'them'}`}
          className="keel-ask relative inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[13px] font-semibold hover:underline"
          style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <Icon name={asked ? 'clock' : 'chat'} size={13} />{asked ? `Asked ${asked}` : 'Needs info'}
        </button>
      );
    }
    return (
      <span className="inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-[13px] font-semibold"
        style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }} title={`${words}. ${tierLabel(tier)} until then.`} aria-label={words}>
        Needs info
      </span>
    );
  }
  const m = tierStyle(tier);
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-[13px] font-semibold"
      style={{ background: m.bg, color: m.fg }}
      title={title}
    >
      {tierLabel(tier)}
    </span>
  );
}
