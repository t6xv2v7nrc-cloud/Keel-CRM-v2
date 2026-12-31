// Putting the officer list right from Data health. Nothing here opts anyone in to emails: that needs them to ask, on Officers.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui';
import { useAddCouncilMailboxes, useSaveOfficer, useSetOfficerStatus } from '../../lib/hooks';
import { useNameCouncil, useSayRight } from '../../lib/healthHooks';
import { councilNamed } from '../../lib/councilPlaces';
import type { OfficerRecord } from '../../lib/councils';
import type { ContactGap } from '../../lib/councilActivity';
import type { HealthCheck, HealthItem } from '../../lib/dataHealth';
import { isEmail } from '../../lib/email';
import { shortDate } from '../../lib/format';
import { Line, Quiet } from './pieces';
import { box, small, useSaid } from './styles';

const link = 'text-[13px] font-medium text-[var(--link)] underline-offset-2 hover:underline';
const listOf = (council: string) => `/councils?tab=officers&council=${encodeURIComponent(council)}`;

/** A council with homes and nobody Keel may email: its lettings mailbox answers both. */
export function MailboxFix({ council, gap }: { council: string; gap: ContactGap | undefined }) {
  const [v, setV] = useState(gap?.box?.address ?? '');
  const save = useSaveOfficer(), add = useAddCouncilMailboxes(), said = useSaid();
  const email = v.trim().toLowerCase();
  const go = () => {
    if (gap?.box && email === gap.box.address) { add.mutate([gap.box], said(`Added ${email}`)); return; }
    save.mutate({ before: null, patch: { name: null, email, council, status: 'active', route_type: 'procurement_mailbox', notes: 'Added on Data health' } }, said(`Added ${email}`));
  };
  return (
    <Line onSubmit={go}>
      <input type="email" value={v} onChange={(e) => setV(e.target.value)} placeholder="Their lettings mailbox" aria-label={`Lettings mailbox at ${council}`} autoCapitalize="none" spellCheck={false} className={`${box} flex-1 basis-[200px]`} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending || add.isPending} disabled={!isEmail(email)}>Add the mailbox</Button>
      {gap?.box && email === gap.box.address && <Quiet>You have written to it before.</Quiet>}
      <Link to={listOf(council)} className={link}>{gap?.why === 'not_allowed' ? 'See who is listed' : 'Add an officer instead'}</Link>
    </Line>
  );
}

/** Their email came back: the right address, or they have left. */
export function BouncedFix({ o }: { o: OfficerRecord }) {
  const [v, setV] = useState('');
  const save = useSaveOfficer(), status = useSetOfficerStatus(), said = useSaid();
  const email = v.trim().toLowerCase();
  return (
    <Line onSubmit={() => save.mutate({ before: o, patch: { email, status: 'active', bounce_count: 0 } }, said(`${o.name ?? email}: new address saved`))}>
      <input type="email" value={v} onChange={(e) => setV(e.target.value)} placeholder="Their right email" aria-label={`Right email for ${o.name ?? 'this officer'}`} autoCapitalize="none" spellCheck={false} className={`${box} flex-1 basis-[200px]`} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!isEmail(email) || email === o.email?.trim().toLowerCase()}>Save the address</Button>
      <Button type="button" className={small} busy={status.isPending} onClick={() => status.mutate({ officer: o, status: 'left' }, said(`${o.name ?? 'They'}: marked as left`))}>They have left</Button>
    </Line>
  );
}

/** Someone who has left: who took over, added to the list (not opted in), and the leaver is not asked about again. */
export function TookOverFix({ o, item, check }: { o: OfficerRecord; item: HealthItem; check: HealthCheck }) {
  const [name, setName] = useState(''), [email, setEmail] = useState('');
  const save = useSaveOfficer(), right = useSayRight(), said = useSaid();
  const to = email.trim().toLowerCase();
  const go = () => save.mutate({ before: null, patch: { name: name.trim() || null, email: to, council: o.council ?? null, borough: o.borough ?? null, status: 'active', route_type: o.route_type ?? 'housing_officer', notes: `Took over from ${o.name?.trim() || 'an officer who left'}` } },
    { ...said(`${name.trim() || to} added`), onSuccess: () => right.mutate({ check, item }, said(`${name.trim() || to} added to the officer list`)) });
  return (
    <Line onSubmit={go}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Who took over" aria-label="Name of who took over" className={`${box} flex-1 basis-[150px]`} />
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their email" aria-label="Email of who took over" autoCapitalize="none" spellCheck={false} className={`${box} flex-1 basis-[180px]`} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending || right.isPending} disabled={!isEmail(to)}>Add them</Button>
    </Line>
  );
}

/** One officer listed more than once: keep one, and the others are marked as left. Nothing is deleted. */
export function ListedTwiceFix({ officers }: { officers: OfficerRecord[] }) {
  const save = useSetOfficerStatus(), said = useSaid();
  const [busy, setBusy] = useState(false);
  const keep = async (o: OfficerRecord) => {
    const gone = officers.filter((x) => x.id !== o.id);
    if (!window.confirm(`Keep this one, and mark the other${gone.length > 1 ? 's' : ''} as left?\n\n${[o.name, o.email].filter(Boolean).join(', ')}\n\nNothing is deleted, and you can change it back on Officers.`)) return;
    setBusy(true);
    const words = said('One kept');
    try { for (const g of gone) await save.mutateAsync({ officer: g, status: 'left', note: 'the same person is on the list again' }); words.onSuccess(); } catch (e) { words.onError(e); } finally { setBusy(false); }
  };
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {officers.map((o) => (
        <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-l-2 border-[var(--line-strong)] pl-3 text-[13px]">
          <span className="min-w-0 flex-1 basis-[200px]">
            <span className="block break-words text-[14px] text-[var(--ink)]">{[o.name, o.email].filter(Boolean).join(', ') || 'No name'}</span>
            <span className="text-[var(--ink-muted)]">{[o.council, o.title, o.phone, o.opted_in_at ? `opted in ${shortDate(o.opted_in_at)}` : null].filter(Boolean).join(', ')}</span>
          </span>
          <Button type="button" className={small} disabled={busy} onClick={() => void keep(o)}>Keep this one</Button>
        </li>
      ))}
    </ul>
  );
}

/** One council written two ways: pick the way to write it. Whose records change is shown before anything is saved. */
export function CouncilNameFix({ item, officers }: { item: HealthItem; officers: ReadonlyMap<string, OfficerRecord> }) {
  const list = useMemo(() => (item.also ?? []).map((id) => officers.get(id)).filter((o): o is OfficerRecord => !!o), [item.also, officers]);
  const ways = useMemo(() => [...new Set([councilNamed(item.name)?.name ?? item.name, ...list.map((o) => (o.council ?? '').trim().replace(/\s+/g, ' '))])], [item.name, list]);
  const [to, setTo] = useState(ways[0]);
  const save = useNameCouncil(), said = useSaid();
  const change = list.filter((o) => (o.council ?? '') !== to);
  return (
    <div className="flex flex-col gap-2">
      <Line onSubmit={() => save.mutate({ officers: change, to }, said(`Written as ${to} on ${change.length === 1 ? '1 officer' : `${change.length} officers`}`))}>
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label={`How to write ${item.name}`} className={`${box} w-full sm:w-[300px]`}>{ways.map((w) => <option key={w} value={w}>{w}</option>)}</select>
        <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!change.length}>Write it this way</Button>
      </Line>
      <Quiet>{change.length ? `Changes ${change.map((o) => o.name?.trim() || o.email?.trim() || 'one with no name').join(', ')}.` : 'Everyone has it written this way.'}</Quiet>
    </div>
  );
}
