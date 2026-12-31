import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { replyGroups, waitWords } from '../../lib/followUp';
import type { Awaiting, ReplyGroups } from '../../lib/followUp';
import { useAddNote, useAlreadyAnswered, usePeople } from '../../lib/hooks';
import { activeSettings } from '../../lib/settings';
import { waLink, waNumber } from '../../lib/whatsapp';
import type { LastContact } from '../../lib/contacts';
import type { Applicant } from '../../lib/types';

const FEW = 6;
const small = 'inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--line)] px-2 text-[13px] font-medium hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]';

/** At the top of the Pipeline (brief C1): everyone who messaged Keel and has had no reply, in three groups. Nobody drops
 *  off by themselves: a reply, a note of contact, a call or a WhatsApp send takes them off, or "Already answered". */
export function AwaitingReply({ applicants, contacts }: { applicants: Applicant[]; contacts: Map<string, LastContact> }) {
  const people = usePeople();
  const note = useAddNote();
  const answered = useAlreadyAnswered();
  const { toast } = useToast();
  const groups = useMemo(() => replyGroups(applicants, (id) => contacts.get(id)?.at ?? null), [applicants, contacts]);
  const [picked, setPicked] = useState<keyof ReplyGroups | null>(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false); // one line until it is opened
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const total = groups.overdue.length + groups.waiting.length + groups.unrecorded.length;
  if (!total) return null;
  const days = activeSettings().responses.watchDays;
  const TABS: Array<{ key: keyof ReplyGroups; label: string }> = [
    { key: 'overdue', label: 'Overdue' }, { key: 'waiting', label: 'Under 24 hours' }, { key: 'unrecorded', label: 'No reply recorded' },
  ];
  const first = groups.overdue.length ? 'overdue' : groups.waiting.length ? 'waiting' : 'unrecorded';
  const tab = picked && groups[picked].length ? picked : first;
  const list = groups[tab];
  const shown = more ? list : list.slice(0, FEW);
  const old = tab === 'unrecorded';
  const chosen = list.filter((w) => ticked.has(w.applicant.id));

  const mark = (who: Awaiting[]) => {
    if (who.length > 1 && !window.confirm(`Mark ${who.length} as already answered?\n\n${who.slice(0, 15).map((w) => w.applicant.full_name).join(', ')}${who.length > 15 ? ` and ${who.length - 15} more` : ''}\n\nEach gets a line on their timeline. Nothing is sent, and they come back here if they message again.`)) return;
    answered.mutate(who.map((w) => ({ id: w.applicant.id, since: w.since })), {
      onSuccess: (n) => { setTicked(new Set()); toast(n === 1 ? 'Marked as answered' : `Marked ${n} as answered`, 'success'); }, onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  const tick = (id: string) => setTicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Card>
      <CardHeader icon="chat" title="Awaiting reply" help="awaitingReply" open={open} onToggle={() => setOpen((v) => !v)}
        sub={[groups.overdue.length ? `${groups.overdue.length} over 24 hours` : null, groups.waiting.length ? `${groups.waiting.length} today` : null, groups.unrecorded.length ? `${groups.unrecorded.length} with no reply recorded` : null].filter(Boolean).join(' · ')}
        badge={{ count: groups.overdue.length + groups.waiting.length, late: groups.overdue.length > 0, what: 'waiting for a reply' }} />
      {open && (<>
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-1 pt-3 sm:px-5" role="tablist" aria-label="Awaiting reply">
        {TABS.filter((t) => groups[t.key].length > 0).map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setPicked(t.key); setMore(false); setTicked(new Set()); }}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded border px-2.5 text-[13px] font-medium ${tab === t.key
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
            {t.label} {groups[t.key].length}
          </button>
        ))}
      </div>
      {old && <p className="m-0 px-4 pt-1 text-[13px] text-[var(--ink-muted)] sm:px-5">Their last message is over {days} days old and Keel has no reply to it. If you answered outside Keel, tick them off.</p>}
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {shown.map((w) => {
          const a = w.applicant;
          const name = a.full_name.trim().split(/\s+/)[0];
          const number = waNumber(a.phone);
          const owner = a.assigned_to ? (people.whoOf(a.assigned_to) === 'you' ? 'yours' : people.nameOf(a.assigned_to)) : 'nobody\'s';
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 sm:px-5">
              {old && <input type="checkbox" checked={ticked.has(a.id)} onChange={() => tick(a.id)} aria-label={`Pick ${a.full_name}`} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />}
              <span className="min-w-0 flex-1 basis-[170px]">
                <Link to={`/applicants/${a.id}#notes`} className="block truncate text-[15px] font-medium text-[var(--ink)] hover:underline pointer-coarse:-my-2 pointer-coarse:py-2.5">{a.full_name}</Link>
                <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-[var(--ink-muted)]">
                  <span className={`inline-flex items-center gap-1 ${tab === 'overdue' ? 'font-semibold text-[var(--danger)]' : ''}`}><Icon name={tab === 'overdue' ? 'alert' : 'clock'} size={12} />{waitWords(w)}</span>
                  <span>· {owner}</span>
                </span>
              </span>
              <span className="flex gap-1.5">
                {number && (
                  <a href={waLink(number, `Hi ${name}, `)} target="_blank" rel="noreferrer" aria-label={`Reply to ${name} on WhatsApp`}
                    // replying is logged, like every WhatsApp send, and takes them off this list
                    onClick={() => note.mutate({ applicantId: a.id, channel: 'whatsapp', text: 'Replied to their message' })}
                    className={`${small} text-[var(--accent-ink)]`}>
                    <Icon name="chat" size={14} />Reply
                  </a>
                )}
                <button type="button" disabled={answered.isPending} onClick={() => mark([w])} title="You answered them outside Keel" className={`${small} text-[var(--ink-muted)]`}>
                  <Icon name="check" size={13} strokeWidth={2.6} />Answered
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {(list.length > FEW || old) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--line)] px-4 py-2 sm:px-5">
          {list.length > FEW && <button type="button" onClick={() => setMore((v) => !v)} className="min-h-[32px] text-[13px] font-medium text-[var(--link)] hover:underline">{more ? 'Show fewer' : `Show all ${list.length}`}</button>}
          {old && <button type="button" onClick={() => { setMore(true); setTicked(chosen.length === list.length ? new Set() : new Set(list.map((w) => w.applicant.id))); }} className="min-h-[32px] text-[13px] text-[var(--link)] hover:underline">{chosen.length === list.length ? 'Untick all' : 'Tick all'}</button>}
          {old && chosen.length > 0 && <Button className="min-h-0 px-3 py-1.5 text-[13px]" busy={answered.isPending} onClick={() => mark(chosen)}>Mark {chosen.length} as answered</Button>}
        </div>
      )}
      </>)}
    </Card>
  );
}
