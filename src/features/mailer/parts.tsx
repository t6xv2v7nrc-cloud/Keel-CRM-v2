import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { copyText } from '../../lib/clipboard';
import type { mailingList, OfficerRecord, SendKind } from '../../lib/councils';
import { oldMailerBackup } from '../../lib/mailer';
import type { Sendable } from '../../lib/mailer';
import { whatsappRecipients } from '../../lib/shareWhatsApp';
import { waLink } from '../../lib/whatsapp';
import { usePeople, useRecordMailerSend } from '../../lib/hooks';
import type { Property } from '../../lib/types';

// The smaller pieces of the Mailer: what must be done before sending, the WhatsApp version, and the copy for the old
// Keel Mailer. The composer itself is MailerPage.tsx.

export const small = 'min-h-0 px-3 py-1.5 text-[14px]';
export const tick = 'mt-px h-5 w-5 shrink-0 accent-[var(--action)]';
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// "On leave until 20 Nov 2026" reads "on leave until 20 Nov 2026" mid-sentence: only the first letter drops
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Something to know before it goes: in red when it is a problem, and the words always say what. */
export function Note({ tone, children }: { tone: 'danger' | 'note'; children: ReactNode }) {
  return <p className="keel-note m-0 text-[14px]">{tone === 'danger' ? <span className="text-[var(--late)]">{children}</span> : children}</p>;
}

/** Nothing goes until the gov.uk LHA rates are in: said at the top, until it is done. */
export function RatesFirst({ why }: { why: string | null }) {
  if (!why) return null;
  return (
    <p className="keel-note m-0 text-[15px]">
      <strong className="keel-late">Nothing can be sent yet.</strong> <strong className="font-semibold">Load the gov.uk LHA rates</strong> first, so an email never quotes the built-in figures.{' '}
      <Link to="/settings?tab=team#lha" className="font-semibold text-[var(--action)] hover:underline">Team settings, LHA rates</Link>
    </p>
  );
}

/** The business details the footer goes without until someone adds them. Gone once they are all there. */
export function BusinessToAdd({ missing }: { missing: string[] }) {
  if (!missing.length) return null;
  return (
    <Card fold="mailer.before" startsFolded>
      <CardHeader title="Before you send" badge={{ count: missing.length, what: 'business details to add' }} sub={`${plural(missing.length, 'detail')} to add to the foot of the email`} />
      <p className="m-0 py-3 text-[15px] text-[var(--text)]">
        Still to add: {missing.join(', ')}. Emails go without them until then.{' '}
        <Link to="/settings?tab=team#business" className="font-semibold text-[var(--action)] hover:underline">Business details</Link>
      </p>
    </Card>
  );
}

/** The same alert or digest for WhatsApp: to each officer allowed to receive it who has a mobile (each recorded), or
 *  to a chat or group picked in WhatsApp. Same rules as the email: the ticks above, nobody left out by the list. */
export function WhatsAppVersion({ kind, to, off, subject, text, properties, disabled }: {
  kind: SendKind; to: ReturnType<typeof mailingList>; off: Set<string>; subject: string; properties: Property[];
  text: (greeting: string | null, myName: string | null) => string; disabled: boolean;
}) {
  const { myName } = usePeople();
  const record = useRecordMailerSend();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const wa = useMemo(() => whatsappRecipients(to), [to]);
  const people = wa.to.filter(({ officer }) => !off.has(String(officer.id)));
  const group = text(null, myName);
  const log = (who: Array<{ officer: OfficerRecord; number: string }>, key: string) => record.mutate(
    { to: who.map(({ officer, number }) => ({ officer, address: `+${number}` })), kind, subject, properties, channel: 'whatsapp' },
    { onSuccess: () => setDone((d) => new Set(d).add(key)), onError: (e) => toast((e as Error).message, 'danger') },
  );
  const link = 'inline-flex items-center gap-1.5 rounded-md border border-[var(--edge)] bg-[var(--card)] min-h-[44px] px-3.5 text-[15px] font-semibold text-[var(--action)] hover:border-[var(--action)]';
  // copied to paste into a chat or group: noted on the properties like Pick a chat or group
  const copy = async () => {
    const ok = await copyText(group);
    if (!ok) { toast('Could not copy. Press and hold to copy instead.', 'danger'); return; }
    toast('WhatsApp message copied', 'success');
    if (!disabled && !done.has('copy')) log([], 'copy');
  };

  return (
    <div className="flex flex-col border-y border-[var(--line)]">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-[52px] items-center gap-2 text-left text-[16px] font-semibold text-[var(--text)] hover:bg-[var(--soft)]">
        <span className="min-w-0 flex-1">Or send it on WhatsApp{people.length > 0 && <span className="text-[14px] font-normal text-[var(--quiet)]">, {people.length} with a mobile</span>}</span>
        <Icon name="chevronDown" size={19} strokeWidth={2.1} className={`text-[var(--action)] ${open ? 'rotate-180' : '-rotate-90'}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 pb-4 pt-1">
          <div className="max-h-[220px] overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-[var(--edge)] pl-4 text-[14px] leading-relaxed text-[var(--text)]">{group}</div>
          <div className="flex flex-wrap gap-2">
            {people.map(({ officer, number }) => {
              const key = String(officer.id);
              return (
                <a key={key} href={disabled ? undefined : waLink(number, text(officer.name, myName))} target="_blank" rel="noreferrer" aria-disabled={disabled}
                  onClick={() => !disabled && !done.has(key) && log([{ officer, number }], key)} className={`${link} ${disabled ? 'pointer-events-none opacity-40' : ''}`}>
                  <Icon name={done.has(key) ? 'check' : 'chat'} size={14} />{officer.name ?? 'Officer'}
                </a>
              );
            })}
            <a href={disabled ? undefined : waLink(null, group)} target="_blank" rel="noreferrer" aria-disabled={disabled}
              onClick={() => !disabled && !done.has('group') && log([], 'group')} className={`${link} ${disabled ? 'pointer-events-none opacity-40' : ''}`}
              title="Opens WhatsApp to pick a chat or group">
              <Icon name={done.has('group') ? 'check' : 'share'} size={14} />Pick a chat or group
            </a>
            <Button className={small} onClick={copy}><Icon name={done.has('copy') ? 'check' : 'file'} size={14} />Copy the message</Button>
          </div>
          {group.length > 3000 && (
            <p className="m-0 text-[14px] text-[var(--quiet)]">A long message: if WhatsApp opens without it, copy it and paste it into the chat.</p>
          )}
          {wa.left.length > 0 && <p className="m-0 text-[14px] text-[var(--quiet)]">Not on WhatsApp from here: {wa.left.map(({ officer, why }) => `${officer.name ?? 'Officer'} (${lower(why)})`).join(', ')}.</p>}
          <p className="m-0 text-[14px] text-[var(--quiet)]">Each officer you open it for is recorded as sent to, like the email. A chat or group you pick, or a copy, is noted on the properties.</p>
        </div>
      )}
    </div>
  );
}

// ── Officers: who can be emailed, from Councils; and the old Keel Mailer ──

/** For the separate Keel Mailer's Restore box: only the properties ready to send and the officers who can be emailed.
 *  Folded under Councils, Officers (?tab=old opens it). */
export function OldMailer({ list, canSend, mailing }: { list: Sendable[]; canSend: boolean; mailing: ReturnType<typeof mailingList> }) {
  const { toast } = useToast();
  const ok = list.filter((s) => s.blockers.length === 0);
  const copy = async () => {
    const done = await copyText(oldMailerBackup(ok, mailing));
    toast(done ? `Copied ${ok.length} properties and ${mailing.addresses.length} addresses. Paste them into Restore data in the Keel Mailer` : 'Could not copy', done ? 'success' : 'danger');
  };
  return (
    <Card fold="mailer.old" startsFolded>
      <CardHeader title="Still using the old Keel Mailer?" sub="Copy a clean list for its Restore box" />
      <div className="flex flex-col gap-3 py-4">
        <p className="m-0 text-[14px] text-[var(--text)]">
          Sending from here is the safe way: Keel checks every property and every address as it writes the email. If you still use the separate Keel Mailer, this copies only the properties ready to send and the officers who can be emailed, for its Restore data box.
        </p>
        <p className="keel-note m-0 text-[14px]">
          The Keel Mailer keeps everyone already on its own list when you restore, so leavers and opt-outs already there stay until you remove them by hand (the × on each officer). It also uses its own LHA figures. Keel cannot change that tool.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button className={small} disabled={!canSend || ok.length === 0} onClick={copy}><Icon name="file" size={14} />Copy for the Keel Mailer</Button>
          <span className="text-[14px] text-[var(--quiet)]">{plural(ok.length, 'property', 'properties')}, {plural(mailing.addresses.length, 'address', 'addresses')}</span>
        </div>
      </div>
    </Card>
  );
}
