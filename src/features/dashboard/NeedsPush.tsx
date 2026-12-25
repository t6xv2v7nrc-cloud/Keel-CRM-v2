import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { useDeals, useLastContacts, useMarkCold, usePeople } from '../../lib/hooks';
import { activeSettings } from '../../lib/settings';
import { PUSH_REASONS, pushRows, workQueue } from '../../lib/workQueue';
import type { PushReason } from '../../lib/workQueue';
import type { Applicant } from '../../lib/types';

const FEW = 8;
const chip = (on: boolean) => `inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 text-[13px] font-medium ${on
  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'}`;

/** Home: every client who needs someone, once each, with all the reasons and the one thing to do (lib/workQueue.ts). */
export function NeedsPush({ applicants }: { applicants: Applicant[] }) {
  const { deals, ready } = useDeals();
  const contacts = useLastContacts();
  const people = usePeople();
  const markCold = useMarkCold();
  const { toast } = useToast();
  const [reason, setReason] = useState<PushReason | 'all'>('all');
  const [whose, setWhose] = useState('any');
  const [all, setAll] = useState(false);
  const queue = useMemo(() => workQueue(applicants, deals, (id) => contacts.get(id)?.at ?? null), [applicants, deals, contacts]);
  const theirs = whose === 'any' ? queue : queue.filter((r) => (whose === 'none' ? !r.applicant.assigned_to : r.applicant.assigned_to === whose));
  const rows = pushRows(theirs, reason);
  const pressing = pushRows(queue, 'all').filter((r) => r.pressing).length;
  const cold = theirs.filter((r) => r.reasons.some((x) => x.key === 'cold'));
  const owners = [...new Set(queue.map((r) => r.applicant.assigned_to ?? null))];
  if (!ready) return null;

  const closeCold = () => {
    const days = activeSettings().coldAfterDays;
    const names = cold.slice(0, 12).map((r) => r.applicant.full_name).join(', ');
    if (!window.confirm(`Move ${cold.length} ${cold.length === 1 ? 'client' : 'clients'} to Lost? Nothing has moved for them in ${days} days or more and no next step is booked.\n\n${names}${cold.length > 12 ? ` and ${cold.length - 12} more` : ''}\n\nEach gets a line on their timeline saying they went cold, and you can reopen any of them on their page.`)) return;
    markCold.mutate(cold.map((r) => ({ id: r.applicant.id, stage: r.applicant.stage, days: r.reasons.find((x) => x.key === 'cold')!.days })), {
      onSuccess: (n) => toast(`Moved ${n} to Lost. Find them in Pipeline under Lost.`, 'success'), onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  const everyone = pushRows(queue, 'all').length;
  const shown = all ? rows : rows.slice(0, FEW);
  return (
    <Card fold="home.v2.push" startsFolded>
      <CardHeader icon="alert" title="Needs a push" help="needsPush" sub={everyone ? `${everyone} ${everyone === 1 ? 'client' : 'clients'}${pressing ? `, ${pressing} pressing` : ''}` : 'Everyone is moving'}
        badge={{ count: pressing, late: true, what: 'waiting on Keel or past their date' }} />
      <div className="flex flex-col gap-3 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Why">
          <button type="button" aria-pressed={reason === 'all'} className={chip(reason === 'all')} onClick={() => { setReason('all'); setAll(false); }}>All {pushRows(theirs, 'all').length}</button>
          {PUSH_REASONS.map((r) => {
            const n = pushRows(theirs, r.key).length;
            return n ? <button key={r.key} type="button" aria-pressed={reason === r.key} className={chip(reason === r.key)} onClick={() => { setReason(reason === r.key ? 'all' : r.key); setAll(false); }}>{r.label} {n}</button> : null;
          })}
          {owners.length > 1 && (
            <select value={whose} onChange={(e) => setWhose(e.target.value)} aria-label="Whose clients" className="min-h-[32px] max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)]">
              <option value="any">Everyone's clients</option>
              {owners.map((o) => <option key={o ?? 'none'} value={o ?? 'none'}>{o === null ? 'Nobody\'s' : o === people.meId ? 'Mine' : people.nameOf(o) ?? 'Someone\'s'}</option>)}
            </select>
          )}
        </div>
        {reason === 'cold' && cold.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-[var(--surface-2)] px-3 py-2.5 text-[14px] text-[var(--ink)]">
            <span className="min-w-0 flex-1 basis-[200px]">Nothing for {activeSettings().coldAfterDays} days or more. Check in with the ones worth it, then close the rest.</span>
            <Button className="min-h-0 px-3 py-1.5 text-[13px]" busy={markCold.isPending} onClick={closeCold}>Move {cold.length} to Lost</Button>
          </div>
        )}
        {rows.length === 0 ? (
          <p className="m-0 flex items-center gap-2 py-1 text-[15px] text-[var(--ink-muted)]"><Icon name="check" size={15} className="text-[var(--accent)]" />Nobody here needs chasing.</p>
        ) : (
          <ul className="m-0 grid list-none gap-x-8 divide-y divide-[var(--line)] p-0 md:grid-cols-2 md:divide-y-0">
            {shown.map((r) => (
              <li key={r.applicant.id} className="min-w-0">
                <Link to={`/applicants/${r.applicant.id}#${r.action.card}`} className="flex items-start gap-3 rounded-md px-1 py-2 hover:bg-[var(--surface-2)]">
                  <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: r.pressing ? 'var(--gold)' : 'var(--line-strong)' }} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2"><span className="truncate text-[15px] font-medium text-[var(--ink)]">{r.applicant.full_name}</span>
                      <span className="ml-auto shrink-0 text-[12px] text-[var(--ink-muted)]">{r.applicant.assigned_to ? people.whoOf(r.applicant.assigned_to) === 'you' ? 'yours' : people.nameOf(r.applicant.assigned_to) : 'nobody\'s'}</span></span>
                    <span className="block text-[14px] text-[var(--accent-ink)]">{r.action.words}</span>
                    <span className="block text-[13px] text-[var(--ink-muted)]">{r.reasons.map((x) => x.words).join(' · ')}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {rows.length > FEW && <button type="button" onClick={() => setAll((v) => !v)} className="self-start text-[13px] text-[var(--link)] hover:underline">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
      </div>
    </Card>
  );
}
