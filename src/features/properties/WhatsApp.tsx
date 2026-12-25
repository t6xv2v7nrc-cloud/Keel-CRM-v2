import { Icon } from '../../components/ui';
import { useAddDeals, useLogWhatsApp, usePeople } from '../../lib/hooks';
import type { SentOnWhatsApp } from '../../lib/hooks';
import { clockTime, shortDate, timeAgo } from '../../lib/format';
import { clientMessage, firstName, propertiesText, waLink, waNumber } from '../../lib/whatsapp';
import type { PropertyForMessage } from '../../lib/whatsapp';
import type { Applicant } from '../../lib/types';
import { askTheFloor, lhaFitOf } from '../../lib/matchRules';

/**
 * Opens WhatsApp with the property details typed in. With a client: a chat
 * with them, in the team's wording, and a note on their timeline. Without:
 * WhatsApp asks who to send it to.
 */
export function WhatsAppLink({ to, properties: all, label, icon = false }: {
  /** with a whole client record, each property says how its rent compares with their own LHA */
  to?: Pick<Applicant, 'id' | 'full_name' | 'phone'> | Applicant;
  properties: PropertyForMessage[];
  label?: string;
  icon?: boolean;
}) {
  const { myName } = usePeople();
  const log = useLogWhatsApp();
  const track = useAddDeals();
  // a property marked not ready (0025) is never sent: it drops out, and on its own there is nothing to send
  const properties = all.filter((p) => !(p as { not_ready_at?: string | null }).not_ready_at);
  if (properties.length === 0) return null;
  const number = to ? waNumber(to.phone) : null;
  const client = to && 'stage' in to ? to : null;
  const text = to ? clientMessage(to.full_name, properties, myName, undefined, client ? (p) => lhaFitOf(p, client) : undefined, client ? (p) => askTheFloor(p, client) : undefined) : propertiesText(properties);
  const what = properties.length === 1 ? 'this property' : `these ${properties.length} properties`;
  const title = !to ? `Send ${what} to anyone on WhatsApp`
    : number ? `Send ${what} to ${firstName(to.full_name)} on WhatsApp`
    : `No mobile number saved for ${firstName(to.full_name)}: WhatsApp will ask who to send it to`;
  const text_ = label ?? (to ? 'WhatsApp' : 'Share');

  return (
    <a href={waLink(number, text)} target="_blank" rel="noreferrer" title={title} aria-label={title}
      onClick={() => {
        if (!to) return;
        log.mutate({ applicantId: to.id, properties });
        // sending it starts tracking it on their Progress (quietly: the send is already on their timeline)
        track.mutate({ applicantId: to.id, properties, status: 'sent', quiet: true });
      }}
      className={icon
        ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--line)] px-2 text-[13px] font-medium text-[var(--accent-ink)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]'
        : 'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--line-strong)] px-3 text-[13px] font-medium text-[var(--accent-ink)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]'}>
      <Icon name={to ? 'chat' : 'share'} size={16} />
      {icon ? <span className="hidden sm:inline">{text_}</span> : text_}
    </a>
  );
}

/** "Sent 2d ago by [name]": so two people do not send the same client the same property. */
export function SentTag({ sent }: { sent: SentOnWhatsApp | undefined }) {
  const { whoOf } = usePeople();
  if (!sent) return null;
  const who = whoOf(sent.actor);
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] text-[var(--accent-ink)]" title={`Sent on WhatsApp ${shortDate(sent.at)}, ${clockTime(sent.at)}`}>
      <Icon name="check" size={12} strokeWidth={2.4} /> Sent {timeAgo(sent.at)}{who ? ` by ${who}` : ''}
    </span>
  );
}
