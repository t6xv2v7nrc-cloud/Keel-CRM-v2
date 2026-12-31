import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Empty, Icon, StageBadge, UpdateNote, useToast } from '../../components/ui';
import { useMergeClients, useMergeReady, useMerges, useNotDuplicates, usePeople } from '../../lib/hooks';
import type { ClientMerge } from '../../lib/hooks';
import { fullDate, shortDate, timeAgo } from '../../lib/format';
import { groupId } from '../../lib/duplicates';
import type { DuplicateGroup } from '../../lib/duplicates';
import type { Applicant } from '../../lib/types';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Clients who look like the same person entered twice: fold them into one record, or say they are two people (kept for
 *  the whole team, 0052). Under them, the owner's merges of the last 30 days, each with Undo (0051). */
export function DuplicatesBox({ groups, applicants, onClose }: { groups: DuplicateGroup[]; applicants: Applicant[]; onClose: () => void }) {
  const ready = useMergeReady();
  const people = usePeople();
  const { merges } = useMerges(people.isOwner);
  const sure = groups.filter((g) => g.sure).length;
  return (
    <Card fold="pipeline.duplicates">
      <CardHeader icon="users" title="Possible duplicates" help="duplicates"
        sub={groups.length ? [sure ? `${sure} very likely` : null, groups.length - sure ? `${groups.length - sure} to check` : null].filter(Boolean).join(', ') : 'None to look at'}>
        <button type="button" onClick={onClose} aria-label="Close duplicates" title="Close"
          className="grid h-8 w-8 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
          <Icon name="x" size={16} />
        </button>
      </CardHeader>
      <div className="flex flex-col gap-3 p-4">
        {!ready && <UpdateNote title="Merging needs a one-off database update." file="0014_merge_clients.sql" />}
        {groups.length === 0
          ? <Empty icon="check" title="No duplicates">Nobody shares a phone, email or name with another client.</Empty>
          : groups.map((g) => <GroupCard key={groupId(g)} g={g} ready={ready} canUndo={people.isOwner} />)}
        {merges.length > 0 && <MergedLately merges={merges} applicants={applicants} />}
      </div>
    </Card>
  );
}

/** One person twice, to merge or keep apart. `bare` leaves out its box, for a list that already has one (Data health). */
export function GroupCard({ g, ready, canUndo, bare = false }: { g: DuplicateGroup; ready: boolean; canUndo: boolean; bare?: boolean }) {
  const merge = useMergeClients();
  const { say, shared } = useNotDuplicates();
  const { toast } = useToast();
  const [keep, setKeep] = useState(g.keep.id);
  const kept = g.clients.find((c) => c.id === keep) ?? g.keep;
  const others = g.clients.filter((c) => c.id !== kept.id);
  const first = (n: string) => n.split(' ')[0];
  const busy = merge.isPending || say.isPending;

  const go = () => {
    const names = others.map((c) => c.full_name).join(' and ');
    if (!window.confirm(`Merge ${names} into ${kept.full_name}?\n\nTheir calls, homes, fees, tasks and timeline move across, missing details are filled in, and notes are joined. The other record goes.\n\n${canUndo ? 'You can undo it here for 30 days.' : 'Only the owner can undo it, for 30 days.'}`)) return;
    merge.mutate({ keep: kept.id, gone: others.map((c) => c.id) }, {
      onSuccess: (n) => toast(`Merged ${n} ${n === 1 ? 'record' : 'records'} into ${kept.full_name}`, 'success'),
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  const notSame = () => say.mutate(g.clients, {
    onSuccess: () => toast(shared ? 'Kept as separate people, for everyone on the team' : 'Kept as separate people on this device', 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });

  return (
    <div className={`flex flex-col gap-2 ${bare ? '' : 'rounded-lg border border-[var(--line)] p-3'}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[13px] font-semibold text-[var(--ink)]">{g.sure ? 'Very likely the same person' : 'Check before merging'}</span>
        {g.reasons.map((r) => (
          <span key={r} className="rounded px-1.5 py-0.5 text-[12px] font-semibold"
            style={g.sure && (r === 'same phone' || r === 'same email') ? { background: 'var(--note-bg)', color: 'var(--note-fg)' } : { background: 'var(--chip-bg)', color: 'var(--chip-fg)' }}>
            {cap(r)}
          </span>
        ))}
        {!g.sure && <span className="text-[12px] text-[var(--ink-muted)]">Two people can share a name.</span>}
      </div>
      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="mb-1 text-[13px] text-[var(--ink-muted)]">Keep</legend>
        {g.clients.map((c) => (
          <label key={c.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1.5 ${c.id === kept.id ? 'bg-[var(--accent-soft)]' : ''}`}>
            <input type="radio" name={`keep-${groupId(g)}`} checked={c.id === kept.id} onChange={() => setKeep(c.id)} className="h-4 w-4 accent-[var(--accent)]" />
            <span className="min-w-0 flex-1 basis-[160px] text-[15px] font-medium text-[var(--ink)]">{c.full_name}</span>
            <StageBadge stage={c.stage} />
            <span className="text-[13px] text-[var(--ink-muted)]">
              {[c.phone, c.email, c.date_of_birth ? `born ${fullDate(c.date_of_birth)}` : null, `added ${shortDate(c.created_at)}`].filter(Boolean).join(' · ')}
            </span>
            <Link to={`/applicants/${c.id}`} className="text-[13px] text-[var(--link)] hover:underline">Open</Link>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button busy={merge.isPending} variant="primary" className={small} disabled={!ready || busy} onClick={go}>
          {merge.isPending ? 'Merging…' : `Merge into ${first(kept.full_name)}`}
        </Button>
        <Button busy={say.isPending} className={small} disabled={busy} onClick={notSame}>Not the same person</Button>
      </div>
    </div>
  );
}

/** The owner's way back: every merge of the last 30 days, newest first. */
function MergedLately({ merges, applicants }: { merges: ClientMerge[]; applicants: Applicant[] }) {
  const { undo } = useMerges(true);
  const people = usePeople();
  const { toast } = useToast();
  const nameOf = (id: string) => applicants.find((a) => a.id === id)?.full_name ?? 'another client';
  const go = (m: ClientMerge) => {
    const gone = m.gone_name ?? 'the other record';
    if (!window.confirm(`Undo this merge?\n\n${gone} gets their own record back, with the calls, homes, fees, tasks and timeline that moved. ${nameOf(m.kept_id)} goes back to how they were, except for anything changed since.`)) return;
    undo.mutate(m.id, { onSuccess: () => toast(`${gone} has their own record again`, 'success'), onError: (e) => toast((e as Error).message, 'danger') });
  };
  return (
    <section className="flex flex-col gap-1.5 border-t border-[var(--line)] pt-3">
      <h3 className="m-0 text-[13px] font-semibold text-[var(--ink-muted)]">Merged in the last 30 days</h3>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {merges.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-[var(--surface-2)] px-3 py-2 text-[14px] text-[var(--ink)]">
            <span className="min-w-0 flex-1 basis-[200px]">
              {m.gone_name ?? 'A client'} into <Link to={`/applicants/${m.kept_id}`} className="font-medium hover:underline">{nameOf(m.kept_id)}</Link>
              <span className="text-[13px] text-[var(--ink-muted)]"> {timeAgo(m.merged_at)}{m.merged_by ? `, by ${people.whoOf(m.merged_by) ?? 'someone'}` : ''}</span>
            </span>
            <Button className={small} busy={undo.isPending && undo.variables === m.id} disabled={undo.isPending} onClick={() => go(m)}><Icon name="undo" size={14} />Undo</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
