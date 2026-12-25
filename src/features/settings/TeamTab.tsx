import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Avatar, Button, Card, CardHeader, Field, Icon, UpdateNote, useToast } from '../../components/ui';
import { useApplicants, useHandOver, usePeople } from '../../lib/hooks';
import { useAccounts, useAssignMany, useInvite, useSetAccess } from '../../lib/securityHooks';
import type { Account } from '../../lib/securityHooks';
import { ACCESS_WORDS, opensClients } from '../../lib/security';
import type { Access } from '../../lib/security';
import { cleanEmail, emailProblem } from '../../lib/email';
import { copyText } from '../../lib/clipboard';
import { isActive } from '../../lib/search';
import { timeAgo } from '../../lib/format';
import { waLink } from '../../lib/whatsapp';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';
const pick = 'h-10 max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]';

/** Settings, Team: who is on it and what they may do, inviting someone, and clients nobody looks after. */
export function TeamTab() {
  const people = usePeople();
  const { data: applicants = [] } = useApplicants();
  const { accounts, ready, isLoading, error } = useAccounts(people.isOwner);
  const active = useMemo(() => applicants.filter((a) => isActive(a)), [applicants]);
  const clientsOf = (id: string) => active.filter((a) => a.assigned_to === id).length;

  // the owner sees every account, let in or not; everyone else sees who is on the team
  const team: Account[] = people.isOwner && accounts.length ? accounts.filter((a) => a.active)
    : people.members.map((m) => ({ user_id: m.id, email: m.email, created_at: '', last_sign_in_at: null, access: m.role === 'owner' ? 'owner' : null, active: true, has_code: false }));
  const outside = accounts.filter((a) => !a.active);

  return (
    <>
      {!people.ready && <UpdateNote file="0006_team.sql" title="The team list, names and assigning clients need a one-off database update." />}
      {!ready && <UpdateNote file="0047_members_only.sql" title="Letting people in and out needs a one-off database update." />}

      <Card id="people" fold="settings.signin" className="scroll-mt-[var(--land)]">
        <CardHeader icon="users" title="On the team" sub={String(team.length)} help="team" />
        {isLoading ? <div className="p-5"><div className="keel-skeleton h-12 rounded-md" /></div> : error ? (
          <p className="m-0 p-5 text-[15px] text-[var(--danger)]">Could not read the team: {error.message}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {team.map((m) => <Person key={m.user_id} account={m} name={people.members.some((p) => p.id === m.user_id) ? people.nameOf(m.user_id) ?? m.email ?? 'Someone' : m.email ?? 'Someone'} known={people.members.some((p) => p.id === m.user_id)} isMe={m.user_id === people.meId} meId={people.meId} canChange={people.isOwner && ready} clients={clientsOf(m.user_id)} />)}
          </ul>
        )}
      </Card>

      {people.isOwner && outside.length > 0 && (
        <Card id="waiting" fold="settings.waiting" className="scroll-mt-[var(--land)]">
          <CardHeader icon="alert" title="Accounts not on the team" sub="They open nothing in Keel" badge={{ count: outside.length, what: 'accounts to look at' }} />
          <ul className="m-0 list-none p-0">
            {outside.map((m) => <Outsider key={m.user_id} account={m} />)}
          </ul>
        </Card>
      )}

      {people.isOwner && ready && <InviteCard ownerName={people.myName} />}
      <Unassigned clients={active.filter((a) => !a.assigned_to)} />
    </>
  );
}

/** `known`: they have opened Keel properly, so their name is kept. Until then only their email is there. */
function Person({ account: m, name, known, isMe, meId, canChange, clients }: { account: Account; name: string; known: boolean; isMe: boolean; meId: string | null; canChange: boolean; clients: number }) {
  const { toast } = useToast();
  const setAccess = useSetAccess();
  const change = (access: Access | 'none') => {
    if (access !== 'none' && opensClients(access) && m.access === 'limited' && !window.confirm(`Open every client and all the figures to ${name}? They will see names, phone numbers, benefits, health and Finances${access === 'member' ? ', and can change them' : ''}.`)) return;
    if (access === 'none' && !window.confirm(`Shut ${name} out of Keel? They stop seeing everything straight away. What they did stays, and you can let them back in here.`)) return;
    setAccess.mutate({ userId: m.user_id, access }, {
      onSuccess: () => toast(access === 'none' ? `${name} can no longer open Keel` : `${name}: ${ACCESS_WORDS[access].toLowerCase()}`, 'success'),
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--line)] px-4 py-3 last:border-b-0 sm:px-5">
      <Avatar name={name} size={40} accent={isMe} />
      <div className="min-w-0 flex-1 basis-[180px]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-medium text-[var(--ink)]">
          <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
          {isMe && <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[12px] font-semibold text-[var(--accent-ink)]">You</span>}
          {m.access === 'owner' && <span className="inline-flex items-center gap-1 rounded bg-[var(--ink)] px-1.5 py-0.5 text-[12px] font-semibold text-[var(--surface)]"><Icon name="key" size={11} />Owner</span>}
          {canChange && (m.has_code
            ? <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--good-bg)', color: 'var(--good-fg)' }}><Icon name="check" size={11} strokeWidth={2.6} />Sign-in code</span>
            : <span className="rounded px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>No sign-in code</span>)}
        </div>
        <div className="text-[13px] text-[var(--ink-muted)] [overflow-wrap:anywhere]">
          {[name === m.email ? null : m.email, m.access === 'limited' ? 'sees no clients' : `${clients} active ${clients === 1 ? 'client' : 'clients'}`, m.last_sign_in_at ? `signed in ${timeAgo(m.last_sign_in_at)}` : null].filter(Boolean).join(' · ')}
        </div>
      </div>
      {canChange && !isMe && m.access !== 'owner' && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={m.access ?? 'limited'} aria-label={`What ${name} may do`} disabled={setAccess.isPending} onChange={(e) => change(e.target.value as Access)} className={pick}>
            {(['limited', 'viewer', 'member'] as const).map((a) => <option key={a} value={a}>{ACCESS_WORDS[a]}</option>)}
          </select>
          {m.access === 'member' && known && <HandOver toId={m.user_id} toName={name} meId={meId!} />}
          <Button variant="danger" className={small} disabled={setAccess.isPending} onClick={() => change('none')}>Shut out</Button>
        </div>
      )}
    </li>
  );
}

function Outsider({ account: m }: { account: Account }) {
  const { toast } = useToast();
  const setAccess = useSetAccess();
  const letIn = () => setAccess.mutate({ userId: m.user_id, access: 'limited' }, {
    onSuccess: () => toast(`${m.email ?? 'They'} can see available homes now, nothing else`, 'success'), onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--line)] px-4 py-3 last:border-b-0 sm:px-5">
      <div className="min-w-0 flex-1 basis-[200px]">
        <div className="text-[15px] font-medium text-[var(--ink)] [overflow-wrap:anywhere]">{m.email ?? 'No email'}</div>
        <div className="text-[13px] text-[var(--ink-muted)]">{m.access ? 'Shut out' : `Account made ${timeAgo(m.created_at)}`}{m.last_sign_in_at ? `, last tried ${timeAgo(m.last_sign_in_at)}` : ''}</div>
      </div>
      <Button className={small} disabled={setAccess.isPending} onClick={letIn}>Let in, homes only</Button>
    </li>
  );
}

function InviteCard({ ownerName }: { ownerName: string | null }) {
  const { toast } = useToast();
  const invite = useInvite();
  const [email, setEmail] = useState('');
  const [made, setMade] = useState<{ email: string; link: string } | null>(null);
  const problem = email.includes('@') ? emailProblem(email) : null;
  const go = async (e: FormEvent) => {
    e.preventDefault();
    const to = cleanEmail(email);
    const wrong = emailProblem(to);
    if (!to || wrong) { toast(wrong ?? 'Type their email first', 'danger'); return; }
    try {
      const { link } = await invite.mutateAsync({ email: to });
      setMade({ email: to, link }); setEmail('');
    } catch (err) { toast((err as Error).message, 'danger'); }
  };
  const words = made ? `Hi, ${ownerName ?? 'Keel Lettings'} has invited you to Keel, our CRM. Open this link to join: ${made.link}\n\nIt works once and runs out, so please open it today.` : '';
  return (
    <Card id="invite" fold="settings.addperson" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="plus" title="Invite a co-worker" sub="Make a link and send it to them" />
      <div className="flex flex-col gap-4 p-5">
        {made ? (
          <div className="keel-rise flex flex-col gap-3">
            <p className="m-0 text-[15px] text-[var(--ink)]"><strong>{made.email}</strong> is on the team, seeing available homes only. Send them this link so they can choose a password. It works once and runs out, so send it now.</p>
            <p className="m-0 select-all break-all rounded-md bg-[var(--surface-2)] p-3 font-mono text-[13px] text-[var(--ink)]">{made.link}</p>
            <div className="flex flex-wrap gap-2">
              <a href={waLink(null, words)} target="_blank" rel="noreferrer" className="no-underline"><Button variant="primary" className={small}><Icon name="chat" size={14} />Send on WhatsApp</Button></a>
              <a href={`mailto:${made.email}?subject=${encodeURIComponent('Your invite to Keel')}&body=${encodeURIComponent(words)}`} className="no-underline"><Button className={small}><Icon name="mail" size={14} />Email it</Button></a>
              <Button className={small} onClick={async () => toast(await copyText(made.link) ? 'Link copied' : 'Could not copy it: press and hold the link instead', 'success')}><Icon name="share" size={14} />Copy the link</Button>
              <Button variant="ghost" className={small} onClick={() => setMade(null)}>Invite someone else</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={go} noValidate className="flex flex-col gap-4">
            <Field label="Their work email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@keellettings.com" hint={problem ?? undefined} />
            <p className="m-0 flex items-start gap-2.5 rounded-md bg-[var(--surface-2)] px-3 py-2.5 text-[14px] text-[var(--ink)]">
              <Icon name="key" size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
              <span>They start with available homes only: no clients, no officers, no figures. When you are ready, open more to them under On the team, above.</span>
            </p>
            <div className="flex justify-end"><Button type="submit" variant="primary" busy={invite.isPending} disabled={!email.trim()}><Icon name="plus" size={16} />Make their invite link</Button></div>
          </form>
        )}
      </div>
    </Card>
  );
}

/** Active clients nobody looks after, given to one person in one go. */
function Unassigned({ clients }: { clients: ReturnType<typeof useApplicants>['data'] }) {
  const { toast } = useToast();
  const people = usePeople();
  const assign = useAssignMany();
  const [to, setTo] = useState('');
  const n = clients?.length ?? 0;
  const who = to || people.meId || '';
  if (!people.ready || !who) return null;
  const name = people.nameOf(who) ?? 'you';
  const go = () => {
    if (!clients?.length || !window.confirm(`Give all ${n} to ${who === people.meId ? 'yourself' : name}? Each client's timeline says so. You can change any of them on their page.`)) return;
    assign.mutate({ clients, userId: who, name }, {
      onSuccess: (done) => toast(`${done} ${done === 1 ? 'client' : 'clients'} given to ${who === people.meId ? 'you' : name}`, 'success'), onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  return (
    <Card id="unassigned" fold="settings.unassigned" className="scroll-mt-[var(--land)]">
      <CardHeader icon="user" title="Clients nobody looks after" sub={n ? `${n} active` : 'None: every active client has someone'} />
      {n > 0 && (
        <div className="flex flex-wrap items-center gap-3 p-5">
          <p className="m-0 min-w-0 flex-1 basis-[240px] text-[15px] text-[var(--ink)]">{n} active {n === 1 ? 'client has' : 'clients have'} nobody named on {n === 1 ? 'it' : 'them'}. Give them to one person, then share them out from each client&apos;s page as you like.</p>
          {people.members.length > 1 && (
            <select value={who} onChange={(e) => setTo(e.target.value)} aria-label="Who to give them to" className={pick}>
              {people.members.map((m) => <option key={m.id} value={m.id}>{m.id === people.meId ? 'Me' : people.nameOf(m.id)}</option>)}
            </select>
          )}
          <Button variant="primary" busy={assign.isPending} onClick={go}>{people.members.length > 1 && who !== people.meId ? `Give all ${n} to ${name}` : `Give all ${n} to me`}</Button>
        </div>
      )}
    </Card>
  );
}

/** The owner hands control of team settings to someone else. */
function HandOver({ toId, toName, meId }: { toId: string; toName: string; meId: string }) {
  const hand = useHandOver();
  const { toast } = useToast();
  const go = () => {
    if (!window.confirm(`Make ${toName} the owner? They will control team settings, who is on the team and the log of who did what, and you will become a member.`)) return;
    hand.mutate({ toId, meId }, {
      onSuccess: () => toast(`${toName} is now the owner`, 'success'),
      onError: (e) => toast(`Could not hand over: ${(e as Error).message}`, 'danger'),
    });
  };
  return <Button variant="ghost" className={small} disabled={hand.isPending} onClick={go}>Make owner</Button>;
}
