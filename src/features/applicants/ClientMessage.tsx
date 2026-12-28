// A drafted message to a client: read it, change it, then send it on WhatsApp or by email, or copy it. Nothing goes
// until it is sent there. Used for the homes picked in the Bin, "nothing fits yet", and when Keel cannot help.

import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Icon, useToast } from '../../components/ui';
import { copyText } from '../../lib/clipboard';
import { isEmail } from '../../lib/email';
import { mailtoLink } from '../../lib/viewings';
import { waLink, waNumber, withoutStars } from '../../lib/whatsapp';
import { OutlookSendButton } from '../outlook/Outlook';
import type { Applicant } from '../../lib/types';

export type SentBy = 'whatsapp' | 'email' | 'text';
const SENT_WORDS: Record<SentBy, string> = { whatsapp: 'on WhatsApp', email: 'by email', text: 'by text' };
const small = 'min-h-0 px-3 py-1.5 text-[13px]';
const main = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-4 text-[15px] font-medium';

export function ClientMessage({ applicant, draft, subject, what, onSent, sticky = false }: {
  applicant: Applicant; draft: string; subject: string;
  /** "the homes", "the message": for the Outlook question */
  what: string;
  /** once for each way it is sent: note it on their timeline */
  onSent: (by: SentBy) => void;
  /** in a sheet: the buttons stay in sight at its foot, however long the message */
  sticky?: boolean;
}) {
  const { toast } = useToast();
  const [typed, setTyped] = useState<string | null>(null);
  const [sent, setSent] = useState<SentBy[]>([]);
  const [copied, setCopied] = useState(false);
  const first = applicant.full_name.trim().split(/\s+/)[0] || 'them';
  const text = typed ?? draft;
  // as tall as the message, so it reads in one go with nothing hidden inside the box
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const b = box.current; if (b) { b.style.height = 'auto'; b.style.height = `${Math.min(720, b.scrollHeight + 2)}px`; } }, [text]);
  const number = waNumber(applicant.phone);
  const email = applicant.email && isEmail(applicant.email) ? applicant.email.trim() : null;
  const mark = (by: SentBy) => { if (sent.includes(by)) return; setSent((s) => [...s, by]); setCopied(false); onSent(by); };
  const primary = 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-strong)]', plain = 'border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]';
  return (
    <div className="flex flex-col gap-3">
      <textarea ref={box} value={text} onChange={(e) => setTyped(e.target.value)} aria-label={`Message to ${first}`} rows={6}
        className="w-full resize-y rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[15px] leading-relaxed text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
      <div className={`flex flex-wrap items-center gap-2${sticky ? ' sticky bottom-0 z-10 -mx-2 rounded-xl bg-[var(--surface)] p-2 shadow-[var(--shadow-card)]' : ''}`}>
        {(number || !email) && (
          <a href={waLink(number, text)} target="_blank" rel="noreferrer" onClick={() => mark('whatsapp')} className={`${main} ${sent.length ? plain : primary} grow sm:grow-0`}
            title={number ? undefined : `No mobile number saved for ${first}: WhatsApp will ask who to send it to`}>
            <Icon name="chat" size={17} />{sent.includes('whatsapp') ? 'WhatsApp again' : 'Send on WhatsApp'}
          </a>
        )}
        {email && (
          <a href={mailtoLink(email, { subject, body: withoutStars(text) })} onClick={() => mark('email')} className={`${main} ${number || sent.length ? plain : primary} grow sm:grow-0`}>
            <Icon name="mail" size={17} />Email
          </a>
        )}
        {email && <OutlookSendButton to={[email]} subject={subject} body={withoutStars(text)} what={`${what} to ${first}`} onSent={() => mark('email')} />}
        <button type="button" className={`${main} ${plain}`} onClick={async () => { if (await copyText(withoutStars(text))) { toast('Message copied', 'success'); setCopied(true); } }}>
          <Icon name="file" size={17} />Copy
        </button>
        {typed !== null && typed !== draft && <button type="button" onClick={() => setTyped(null)} className="text-[13px] text-[var(--link)] hover:underline">Put the wording back</button>}
      </div>
      {copied && !sent.length && (
        <span className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-muted)]">Sent it another way? <Button className={small} onClick={() => mark('text')}>Mark it as sent</Button></span>
      )}
      {sent.length > 0 && (
        <span className="keel-rise inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--accent-ink)]"><Icon name="check" size={14} strokeWidth={2.6} />Noted on {first}&apos;s timeline: sent {sent.map((s) => SENT_WORDS[s]).join(' and ')}</span>
      )}
      {!number && !email && <span className="text-[13px] text-[var(--ink-muted)]">No mobile number or email saved for {first}: WhatsApp will ask who to send it to.</span>}
    </div>
  );
}
