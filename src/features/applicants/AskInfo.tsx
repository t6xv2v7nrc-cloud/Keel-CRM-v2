// Ask a client for what is missing (lib/askInfo.ts): opened from any "Needs info" with askForInfo(id). The questions Keel has
// no answer to are ticked and written into a message to send on WhatsApp, by email or from Outlook. Mounted once in Shell.

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon, TierBadge, useToast } from '../../components/ui';
import { ASK_SUBJECT, askedNote, askedState, askText, questionsFor } from '../../lib/askInfo';
import type { AskKey, AskQuestion } from '../../lib/askInfo';
import { tierNeeds } from '../../lib/clientProfile';
import { CHANNEL_LABEL } from '../../lib/contacts';
import { timeAgo } from '../../lib/format';
import { useAddNote, useApplicant, useLastContacts, useOutlook, usePeople, useUpdateTriage } from '../../lib/hooks';
import { isEmail } from '../../lib/email';
import { waNumber } from '../../lib/whatsapp';
import { effectiveTier } from '../../lib/search';
import type { Applicant } from '../../lib/types';
import type { LastContact } from '../../lib/contacts';
import { ClientMessage } from './ClientMessage';

const EVENT = 'keel:ask-info';
/** `note`: how it goes on their timeline, when it is part of something else (a warm-up try). */
interface Asking { id: string; note?: (words: string) => string; /** asking several one at a time: everyone, and which this is */ line?: string[]; at?: number }
export const askForInfo = (id: string, note?: Asking['note']) => { window.dispatchEvent(new CustomEvent<Asking>(EVENT, { detail: { id, note } })); };
/** The same message for several clients, one at a time: each is looked at and sent by hand, or skipped. */
export const askOneByOne = (ids: string[]) => { if (ids.length) window.dispatchEvent(new CustomEvent<Asking>(EVENT, { detail: { id: ids[0], line: ids, at: 0 } })); };

/** A client's tier; while answers are missing, "Needs info" (or "Asked 2d ago"), which opens the message asking for them. */
export function NeedsBadge({ applicant, contact }: { applicant: Applicant; contact?: LastContact | null }) {
  const needs = tierNeeds(applicant);
  const asked = needs.length ? askedState(applicant, contact) : null;
  return <TierBadge tier={effectiveTier(applicant)} needs={needs} asked={asked ? timeAgo(asked.at) : undefined} onAsk={() => askForInfo(applicant.id)} who={applicant.full_name} />;
}

export function AskInfoHost() {
  const [ask, setAsk] = useState<Asking | null>(null);
  const id = ask?.id ?? null;
  useEffect(() => {
    const on = (e: Event) => setAsk((e as CustomEvent<Asking>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!id) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAsk(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [id]);
  if (!ask) return null;
  const at = ask.at ?? 0, n = ask.line?.length ?? 0;
  const next = ask.line ? () => setAsk(at + 1 < n ? { ...ask, id: ask.line![at + 1], at: at + 1 } : null) : undefined;
  return <AskSheet key={ask.id} id={ask.id} noteAs={ask.note} line={next && { words: `${at + 1} of ${n}`, last: at + 1 >= n, next }} onClose={() => setAsk(null)} />;
}

interface InLine { words: string; last: boolean; next: () => void }
function AskSheet({ id, noteAs, line, onClose }: { id: string; noteAs?: Asking['note']; line?: InLine; onClose: () => void }) {
  const { data: live } = useApplicant(id);
  if (!live) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Ask ${live.full_name} for what is missing`} onClick={(e) => e.stopPropagation()}
        className="keel-rise max-h-[92dvh] w-full overflow-y-auto overscroll-contain keel-float rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-[580px] sm:rounded-2xl sm:p-5">
        <AskForm applicant={live} noteAs={noteAs} line={line} onClose={onClose} />
      </div>
    </div>
  );
}

function AskForm({ applicant: a, noteAs = (words) => words, line, onClose }: { applicant: Applicant; noteAs?: Asking['note']; line?: InLine; onClose: () => void }) {
  const { myName } = usePeople();
  const { toast } = useToast();
  const note = useAddNote();
  const contact = useLastContacts().get(a.id);
  const outlook = useOutlook();
  // as they were when this opened, so nothing moves under the message while it is being sent
  const [{ missing, found, more }] = useState(() => questionsFor(a));
  const update = useUpdateTriage();
  const [saved, setSaved] = useState(false);
  const [before] = useState(() => askedState(a, contact));
  const [ticked, setTicked] = useState<Set<AskKey>>(() => new Set(missing.map((q) => q.key)));
  const [showMore, setShowMore] = useState(missing.length === 0);
  const [sent, setSent] = useState(false);
  const first = a.full_name.trim().split(/\s+/)[0] || 'them';
  const mobile = waNumber(a.phone), address = !!a.email && isEmail(a.email);
  const asking = useMemo(() => [...missing, ...more].filter((q) => ticked.has(q.key)), [missing, more, ticked]);
  const foundWords = found.map((s) => `${s.field} ${s.value}`).join(', ');
  const save = () => update.mutate({ applicant: a, patch: Object.assign({}, ...found.map((s) => s.patch)) as Partial<Applicant>, note: `Filled in from their notes: ${foundWords}` }, {
    onSuccess: () => { setSaved(true); toast('Saved to their details', 'success'); }, onError: (e) => toast(`Could not save: ${(e as Error).message}`, 'danger'),
  });
  const toggle = (k: AskKey) => setTicked((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const chip = (q: AskQuestion) => {
    const on = ticked.has(q.key);
    return (
      <button key={q.key} type="button" aria-pressed={on} title={q.ask} onClick={() => toggle(q.key)}
        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded border px-3 text-[13px] font-medium ${on ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
        <Icon name={on ? 'check' : 'plus'} size={14} strokeWidth={on ? 2.8 : 2} />{q.label}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[18px] font-semibold leading-snug text-[var(--ink)]">Ask {first} {missing.length ? 'for what is missing' : 'a question'}</h2>
          <p className="m-0 mt-0.5 text-[13px] text-[var(--ink-muted)]">
            {before ? `Asked ${timeAgo(before.at)} (${CHANNEL_LABEL[before.channel]}): ${before.what}. No answer yet. ` : ''}
            Know the answers? <Link to={`/applicants/${a.id}#details`} onClick={onClose} className="font-medium text-[var(--link)] hover:underline">Fill them in</Link>
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1.5 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)]"><Icon name="x" size={18} /></button>
      </div>
      {found.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-[14px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
          <Icon name={saved ? 'check' : 'file'} size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 basis-[180px]"><strong>{saved ? 'Saved from their notes' : 'Read from their notes, please check'}:</strong> {foundWords}</span>
          {!saved && <Button busy={update.isPending} disabled={update.isPending} className="min-h-0 px-3 py-1.5 text-[13px]" onClick={save}>Save {found.length === 1 ? 'it' : 'them'}</Button>}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="What to ask">
        {missing.map(chip)}
        {showMore ? more.map(chip) : more.length > 0 && (
          <button type="button" onClick={() => setShowMore(true)} className="inline-flex min-h-[40px] items-center px-2 text-[13px] font-medium text-[var(--link)] hover:underline">Ask something else too</button>
        )}
      </div>
      {asking.length ? (
        <ClientMessage applicant={a} draft={askText(a.full_name, asking, myName)} subject={ASK_SUBJECT} what="the questions" sticky
          onSent={(by) => { setSent(true); note.mutate({ applicantId: a.id, channel: by, text: noteAs(askedNote(asking)) }, { onError: (e) => toast(`Not noted on their timeline: ${(e as Error).message}`, 'danger') }); }} />
      ) : (
        <p className="m-0 rounded-lg bg-[var(--surface-2)] px-3 py-2.5 text-[14px] text-[var(--ink-muted)]">{missing.length === 0 && found.length > 0 ? 'Nothing else is missing. To ask something anyway, tick it and Keel writes the message.' : 'Tick what to ask, and Keel writes the message.'}</p>
      )}
      {(!mobile || !address) && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">
          {!mobile && !address ? `No mobile number or email saved for ${first}` : mobile ? `No email saved for ${first}, so WhatsApp only` : `No mobile number saved for ${first}, so email only`}. <Link to={`/applicants/${a.id}#details`} onClick={onClose} className="font-medium text-[var(--link)] hover:underline">Add {!mobile && !address ? 'one' : 'it'}</Link>
        </p>
      )}
      {address && !outlook.account && !outlook.checking && (
        <p className="m-0 text-[13px] text-[var(--ink-muted)]">Email opens your own email app. To send from your work Outlook here, <Link to={outlook.configured ? '/settings' : '/settings?tab=team#outlook'} onClick={onClose} className="font-medium text-[var(--link)] hover:underline">connect it in Settings</Link>.</p>
      )}
      <p className="m-0 rounded-lg bg-[var(--surface-2)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--ink-muted)]">
        <strong className="text-[var(--ink)]">When they answer:</strong> put a screenshot of the chat, or their email, in <Link to="/bin" onClick={onClose} className="font-medium text-[var(--link)] hover:underline">the Bin</Link> and Keel fills in their answers.
        On WhatsApp, Meta AI can carry on the chat if it is switched on in your WhatsApp Business app.
      </p>
      {line ? (
        <div className="flex items-center gap-3 border-t border-[var(--line)] pt-3.5">
          <span className="min-w-0 flex-1 text-[14px] text-[var(--ink-muted)]"><strong className="text-[var(--ink)] tabular-nums">{line.words}</strong>{sent ? ', noted on their timeline' : ''}</span>
          <Button variant={sent ? 'primary' : undefined} onClick={line.next}>{line.last ? 'Finish' : sent ? 'Next' : 'Skip'}</Button>
        </div>
      ) : sent && <div><Button variant="primary" onClick={onClose}>Done</Button></div>}
    </div>
  );
}
