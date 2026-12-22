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

export const small = 'min-h-0 px-3 py-1.5 text-[13px]';
export const tick = 'mt-[3px] h-4 w-4 shrink-0 accent-[var(--accent)]';
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// "On leave until 20 Nov 2026" reads "on leave until 20 Nov 2026" mid-sentence: only the first letter drops
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const TONES = {
  chip: { background: 'var(--chip-bg)', color: 'var(--chip-fg)' },
  good: { background: 'var(--good-bg)', color: 'var(--good-fg)' },
  note: { background: 'var(--note-bg)', color: 'var(--note-fg)' },
  danger: { background: 'var(--danger-soft)', color: 'var(--danger)' },
} as const;

export function Note({ tone, icon, children }: { tone: keyof typeof TONES; icon: 'alert' | 'x' | 'check'; children: ReactNode }) {
  return <p className="m-0 flex items-start gap-1.5 rounded-md px-3 py-2 text-[13px]" style={TONES[tone]}><Icon name={icon} size={14} strokeWidth={icon === 'alert' ? 1.8 : 3} className="mt-[2px] shrink-0" /><span className="min-w-0">{children}</span></p>;
}

/** What stands between Keel and sending: the gov.uk LHA rates (nothing goes without them) and the footer's business
 *  details (left out of the email until added). Gone once both are done. */
export function BeforeYouSend({ why, missing }: { why: string | null; missing: string[] }) {
  if (!why && !missing.length) return null;
  const items = (
    <ul className="m-0 flex list-none flex-col gap-2 px-5 py-3">
      {why && (
        <li className="flex items-start gap-2.5 text-[14px]">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}><Icon name="x" size={12} strokeWidth={3} /></span>
          <span className="min-w-0 text-[var(--ink)]">
            <strong className="font-semibold">Load the gov.uk LHA rates.</strong> Nothing can be sent until then, so an email never quotes the built-in figures.{' '}
            <Link to="/settings?tab=team#lha" className="font-medium text-[var(--link)] hover:underline">Team settings, LHA rates</Link>
          </span>
        </li>
      )}
      {missing.length > 0 && (
        <li className="flex items-start gap-2.5 text-[14px]">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}><Icon name="alert" size={12} /></span>
          <span className="min-w-0 text-[var(--ink)]">
            <strong className="font-semibold">Business details for the footer.</strong> Still to add: {missing.join(', ')}. Emails go without them until then.{' '}
            <Link to="/settings?tab=team#business" className="font-medium text-[var(--link)] hover:underline">Business details</Link>
          </span>
        </li>
      )}
    </ul>
  );
  const sub = why ? 'Nothing can be sent yet' : `${plural(missing.length, 'detail')} to add`;
  // the LHA rates hold everything back, so that card stays open; the footer alone can be folded away
  return why ? (
    <Card><CardHeader icon="flag" title="Before you send" sub={sub} />{items}</Card>
  ) : (
    <Card fold="mailer.before" startsFolded><CardHeader icon="flag" title="Before you send" sub={sub} />{items}</Card>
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
  const link = 'inline-flex items-center gap-1.5 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-[14px] font-medium text-[var(--accent-ink)] hover:border-[var(--accent)]';
  // copied to paste into a chat or group: noted on the properties like Pick a chat or group
  const copy = async () => {
    const ok = await copyText(group);
    if (!ok) { toast('Could not copy. Press and hold to copy instead.', 'danger'); return; }
    toast('WhatsApp message copied', 'success');
    if (!disabled && !done.has('copy')) log([], 'copy');
  };

  return (
    <div className="mt-1 flex flex-col gap-2 rounded-md border border-[var(--line)] bg-[var(--surface)]">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-2 px-3 py-2.5 text-left text-[14px] font-medium text-[var(--ink)]">
        <Icon name="chat" size={15} className="text-[var(--accent)]" />Or send it on WhatsApp
        <span className="ml-auto flex items-center gap-1 text-[13px] font-normal text-[var(--ink-muted)]">
          {people.length > 0 && <span className="hidden sm:inline">{people.length} with a mobile</span>}<Icon name="chevronDown" size={14} className={open ? 'rotate-180' : ''} />
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] px-3 pb-3 pt-2">
          <div className="max-h-[220px] overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-[var(--surface-2)] px-3 py-2 text-[13px] leading-relaxed text-[var(--ink)]">{group}</div>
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
            <p className="m-0 text-[12px] text-[var(--ink-muted)]">A long message: if WhatsApp opens without it, copy it and paste it into the chat.</p>
          )}
          {wa.left.length > 0 && <p className="m-0 text-[12px] text-[var(--ink-muted)]">Not on WhatsApp from here: {wa.left.map(({ officer, why }) => `${officer.name ?? 'Officer'} (${lower(why)})`).join(', ')}.</p>}
          <p className="m-0 text-[12px] text-[var(--ink-muted)]">Each officer you open it for is recorded as sent to, like the email. A chat or group you pick, or a copy, is noted on the properties.</p>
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
      <CardHeader icon="file" title="Still using the old Keel Mailer?" sub="Copy a clean list for its Restore box" />
      <div className="flex flex-col gap-3 px-5 py-4">
        <p className="m-0 text-[14px] text-[var(--ink)]">
          Sending from here is the safe way: Keel checks every property and every address as it writes the email. If you still use the separate Keel Mailer, this copies only the properties ready to send and the officers who can be emailed, for its Restore data box.
        </p>
        <p className="m-0 rounded-md px-3 py-2 text-[13px]" style={TONES.note}>
          The Keel Mailer keeps everyone already on its own list when you restore, so leavers and opt-outs already there stay until you remove them by hand (the × on each officer). It also uses its own LHA figures. Keel cannot change that tool.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button className={small} disabled={!canSend || ok.length === 0} onClick={copy}><Icon name="file" size={14} />Copy for the Keel Mailer</Button>
          <span className="text-[13px] text-[var(--ink-muted)]">{plural(ok.length, 'property', 'properties')}, {plural(mailing.addresses.length, 'address', 'addresses')}</span>
        </div>
      </div>
    </Card>
  );
}
