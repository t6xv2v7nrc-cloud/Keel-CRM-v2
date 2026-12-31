import { useMemo, useState } from 'react';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { useSetOutreach } from '../../lib/hooks';
import { activeSettings } from '../../lib/settings';
import { hasOutreach, OUTREACH_STATUSES, OUTREACH_WORDS, outreachOf, readOutreachPaste } from '../../lib/outreach';
import { shortDate } from '../../lib/format';
import type { Applicant, OutreachStatus } from '../../lib/types';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';

/** On a Pipeline row: only what needs doing differently (no reply, not on WhatsApp, AI locked). */
export function OutreachChip({ applicant: a }: { applicant: Applicant }) {
  const st = outreachOf(a, activeSettings().outreach.noReplyDays);
  if (!st || st.status === 'sent' || st.status === 'replied') return null;
  return (
    <span title={`WhatsApp outreach: ${st.words}`}
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-medium"
      style={st.status === 'no_reply' ? { background: 'var(--note-bg)', color: 'var(--note-fg)' } : { background: 'var(--chip-bg)', color: 'var(--chip-fg)' }}>
      <Icon name="chat" size={12} />{OUTREACH_WORDS[st.status]}{st.status === 'no_reply' && st.days !== null ? ` ${st.days}d` : ''}
    </span>
  );
}

/** On a client's Notes and contact card: what came of messaging them, and one tap to set it. */
export function OutreachRow({ applicant: a }: { applicant: Applicant }) {
  const set = useSetOutreach();
  const { toast } = useToast();
  if (!hasOutreach(a)) return null;
  const rules = activeSettings().outreach;
  const st = outreachOf(a, rules.noReplyDays);
  const first = a.full_name.split(' ')[0];
  const lostOn = st && (st.status === 'sent' || st.status === 'no_reply') && rules.lostAfterDays > 0 && a.last_outreach_at
    ? new Date(Date.parse(a.last_outreach_at) + rules.lostAfterDays * 86_400_000) : null;
  const pick = (status: OutreachStatus) => set.mutate({ ids: [a.id], status }, {
    onSuccess: () => toast(`WhatsApp outreach: ${OUTREACH_WORDS[status].toLowerCase()}`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-[var(--surface-2)] px-3 py-2">
      <div className="text-[14px] text-[var(--ink)]">
        <span className="font-medium">WhatsApp outreach:</span> {st ? st.words : `not messaged from Keel yet`}
        {lostOn && <span className="text-[var(--ink-muted)]"> · moves to Lost on {shortDate(lostOn)} unless {first} answers</span>}
      </div>
      <div role="group" aria-label="What came of messaging them" className="flex flex-wrap gap-1.5">
        {OUTREACH_STATUSES.map((s) => {
          const on = st?.status === s;
          return (
            <button key={s} type="button" aria-pressed={on} disabled={set.isPending || on} onClick={() => pick(s)}
              className={`inline-flex min-h-[32px] items-center rounded border px-3 text-[13px] font-medium ${on
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
              {OUTREACH_WORDS[s]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** On the Pipeline, under Tools: results of outreach sent outside Keel, pasted one client a line, marked in one go. */
export function OutreachPaste({ applicants, onClose }: { applicants: Applicant[]; onClose: () => void }) {
  const set = useSetOutreach();
  const { toast } = useToast();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<OutreachStatus>('no_reply');
  const read = useMemo(() => (text.trim() ? readOutreachPaste(text, applicants) : { matched: [], unmatched: [] }), [text, applicants]);
  const counts = useMemo(() => {
    const n = { no_reply: 0, not_on_whatsapp: 0, ai_locked: 0 };
    const days = activeSettings().outreach.noReplyDays;
    for (const a of applicants) {
      const st = outreachOf(a, days)?.status;
      if (st === 'no_reply' || st === 'not_on_whatsapp' || st === 'ai_locked') n[st]++;
    }
    return n;
  }, [applicants]);
  if (!applicants.some(hasOutreach)) return null;
  const sub = [counts.no_reply ? `${counts.no_reply} no reply` : null, counts.not_on_whatsapp ? `${counts.not_on_whatsapp} not on WhatsApp` : null,
    counts.ai_locked ? `${counts.ai_locked} AI locked` : null].filter(Boolean).join(' · ') || 'Mark who replied, who did not, and who is not on WhatsApp';
  const names = read.matched.map((id) => applicants.find((a) => a.id === id)?.full_name ?? '').filter(Boolean);
  const go = () => set.mutate({ ids: read.matched, status }, {
    onSuccess: (n) => { toast(`${n} ${n === 1 ? 'client' : 'clients'} marked ${OUTREACH_WORDS[status].toLowerCase()}`, 'success'); setText(''); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <Card>
      <CardHeader icon="chat" title="WhatsApp outreach results" help="outreach" sub={sub}>
        <button type="button" onClick={onClose} aria-label="Close outreach results" title="Close"
          className="grid h-9 w-9 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={17} /></button>
      </CardHeader>
      <div className="flex flex-col gap-3 px-5 py-4">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="Names or mobile numbers, one a line"
          placeholder={'One client a line: a mobile number, a name, or both\n07700 900123\nFirst Last'}
          className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[14px] text-[var(--ink)]">
            Mark them
            <select value={status} onChange={(e) => setStatus(e.target.value as OutreachStatus)}
              className="h-10 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]">
              {OUTREACH_STATUSES.map((s) => <option key={s} value={s}>{OUTREACH_WORDS[s]}</option>)}
            </select>
          </label>
          <Button busy={set.isPending} variant="primary" className={small} disabled={!read.matched.length || set.isPending} onClick={go}>
            {read.matched.length ? `Mark ${read.matched.length} ${read.matched.length === 1 ? 'client' : 'clients'} ${OUTREACH_WORDS[status].toLowerCase()}` : 'Mark them'}
          </Button>
        </div>
        {names.length > 0 && <p className="m-0 text-[13px] text-[var(--ink-muted)]">Found: {names.slice(0, 12).join(', ')}{names.length > 12 ? ` and ${names.length - 12} more` : ''}.</p>}
        {read.unmatched.length > 0 && (
          <p className="m-0 text-[13px]" style={{ color: 'var(--note-fg)' }}>
            Not found, or more than one client fits: {read.unmatched.slice(0, 8).join('; ')}{read.unmatched.length > 8 ? ` and ${read.unmatched.length - 8} more` : ''}.
          </p>
        )}
      </div>
    </Card>
  );
}
