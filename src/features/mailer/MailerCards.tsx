import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { moneyExact, shortDate } from '../../lib/format';
import { agoWords } from '../../lib/councilActivity';
import type { MailerResult, Unlisted } from '../../lib/councilActivity';
import { statusOf } from '../../lib/councils';
import type { OfficerRecord } from '../../lib/councils';
import { councilOfEmail } from '../../lib/councilPlaces';
import { NO_TYPE } from '../../lib/mailer';
import type { Sendable } from '../../lib/mailer';
import { areaDoubt } from '../../lib/lha';
import { AreaChoices } from '../properties/Lha';
import { mailAddress, mailRate } from '../../lib/mailerFormat';
import { bedsOfType, TYPE_OPTIONS } from '../../lib/propertyEdit';
import { useAddCouncilMailboxes, useSetOfficerStatus, useUpdateProperty } from '../../lib/hooks';
import { plural, small, tick } from './parts';

// The cards under the Mailer: council mailboxes found in Outlook, homes to check or finish before they can go, and what
// each past mailer brought back.

/** Council team mailboxes you have been writing to that Keel's list does not have, to add in one go. */
export function FoundMailboxes({ found }: { found: Unlisted[] }) {
  const add = useAddCouncilMailboxes();
  const { toast } = useToast();
  const [off, setOff] = useState<Set<string>>(new Set());
  const boxes = found.filter((u) => u.mailbox);
  const people = found.length - boxes.length;
  const chosen = boxes.filter((u) => !off.has(u.address));
  if (!boxes.length) return null;
  return (
    <Card fold="mailer.mailboxes.v2" startsFolded id="mailboxes" className="scroll-mt-[var(--land)]">
      <CardHeader title="Council mailboxes from your Outlook" badge={{ count: boxes.length, what: 'mailboxes to add' }} sub={`${plural(boxes.length, 'team mailbox', 'team mailboxes')} you write to, not on the list yet`} />
      <div className="flex flex-col gap-3 py-4">
        <p className="m-0 text-[14px] text-[var(--quiet)]">These are lettings and procurement inboxes, there for lists like yours. Once added, the Mailer reaches them and the map counts them.</p>
        <ul className="m-0 grid max-h-[360px] list-none gap-x-6 gap-y-1.5 overflow-y-auto p-0 sm:grid-cols-2">
          {boxes.map((u) => (
            <li key={u.address}>
              <label className="flex cursor-pointer items-start gap-2 text-[14px] text-[var(--text)]">
                <input type="checkbox" checked={!off.has(u.address)} className={tick} onChange={(e) => setOff((s) => { const n = new Set(s); if (e.target.checked) n.delete(u.address); else n.add(u.address); return n; })} />
                <span className="min-w-0"><span className="font-medium">{u.council ?? 'Not one of the councils on the map'}</span><span className="block break-all text-[13px] text-[var(--quiet)]">{u.address}, last {agoWords(u.last, Date.now())}</span></span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button busy={add.isPending} disabled={!chosen.length || add.isPending} onClick={() => add.mutate(chosen, {
            onSuccess: () => toast(`Added ${plural(chosen.length, 'mailbox', 'mailboxes')}: the Mailer reaches them now`, 'success'), onError: (e) => toast((e as Error).message, 'danger'),
          })}><Icon name="plus" size={14} />{`Add ${plural(chosen.length, 'mailbox', 'mailboxes')}`}</Button>
          {people > 0 && <span className="text-[14px] text-[var(--quiet)]">Also {plural(people, 'person', 'people')} not on the list: <Link to="/councils?tab=officers" className="text-[var(--action)] hover:underline">add them under Officers</Link></span>}
        </div>
      </div>
    </Card>
  );
}

const propertyLink = (s: Sendable) => `/properties?q=${encodeURIComponent(s.property.address_line)}`;

/** Homes that can go, but whose LHA area nobody is sure of: the rate printed is Keel's estimate until the right one is tapped. */
export function CheckFirst({ list }: { list: Sendable[] }) {
  if (!list.length) return null;
  return (
    <Card fold="mailer.check" startsFolded>
      <CardHeader title="LHA area to confirm" badge={{ count: list.length, what: 'to confirm' }} sub={`${plural(list.length, 'home')} not certain: the email prints Keel's estimate`} />
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {list.map((s) => { const r = mailRate(s.property, s.checks); return (
          <li key={s.property.id} className="flex flex-col items-start gap-1.5 py-3 text-[15px]">
            <Link to={propertyLink(s)} className="min-w-0 font-semibold text-[var(--action)] hover:underline">{mailAddress(s.property)}</Link>
            <span className="text-[14px] text-[var(--quiet)]">{areaDoubt(s.property)?.why}{r ? ` The email prints ${moneyExact(r.rate)}.` : ''}</span>
            <AreaChoices homes={[s.property]} options={areaDoubt(s.property)?.options ?? []} />
          </li>
        ); })}
      </ul>
    </Card>
  );
}

/** Homes held back, by what each is missing, with the one that comes up most (no type set) fixed here in one go. */
export function HeldBack({ held }: { held: Sendable[] }) {
  const groups = useMemo(() => {
    const m = new Map<string, Sendable[]>();
    for (const s of held) for (const b of s.blockers) m.set(b, [...(m.get(b) ?? []), s]);
    return [...m].sort((a, b) => Number(b[0] === NO_TYPE) - Number(a[0] === NO_TYPE) || b[1].length - a[1].length);
  }, [held]);
  if (!held.length) return null;
  return (
    <Card fold="mailer.held" startsFolded>
      <CardHeader title="Held back" badge={{ count: held.length, what: 'held back' }} sub={`${plural(held.length, 'home')} that cannot go yet: what each needs`} />
      <div className="flex flex-col divide-y divide-[var(--line)]">
        {groups.map(([why, homes]) => (
          <section key={why} className="flex flex-col gap-2 py-3">
            <h4 className="m-0 text-[14px] font-semibold text-[var(--text)]">{why} <span className="font-normal text-[var(--quiet)]">({homes.length})</span></h4>
            {why === NO_TYPE ? <SetTypes homes={homes} /> : (
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px]">{homes.map((s) => <li key={s.property.id}><Link to={propertyLink(s)} className="text-[var(--action)] hover:underline">{s.property.address_line}</Link></li>)}</ul>
            )}
          </section>
        ))}
      </div>
    </Card>
  );
}

function SetTypes({ homes }: { homes: Sendable[] }) {
  const update = useUpdateProperty();
  const { toast } = useToast();
  const [off, setOff] = useState<Set<string>>(new Set());
  const [type, setType] = useState('En-suite Studio');
  const [busy, setBusy] = useState(false);
  const chosen = homes.filter((s) => !off.has(s.property.id));
  const go = async () => {
    setBusy(true);
    let done = 0;
    try {
      for (const { property: p } of chosen) { await update.mutateAsync({ p, next: { ...p, property_type: type, bedrooms: bedsOfType(type) } }); done += 1; }
      toast(`${plural(done, 'home')} set to ${type}: ready to send`, 'success');
    } catch (e) {
      toast(`${done ? `${done} saved, then: ` : ''}${(e as Error).message}`, 'danger');
    } finally { setBusy(false); }
  };
  return (
    <>
      <ul className="m-0 grid list-none gap-x-6 gap-y-1 p-0 sm:grid-cols-2">
        {homes.map((s) => (
          <li key={s.property.id}><label className="flex cursor-pointer items-start gap-2 text-[14px] text-[var(--text)]"><input type="checkbox" checked={!off.has(s.property.id)} className={tick} onChange={(e) => setOff((d) => { const n = new Set(d); if (e.target.checked) n.delete(s.property.id); else n.add(s.property.id); return n; })} />
            <span className="min-w-0 break-words">{s.property.address_line}</span></label></li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] text-[var(--text)]">They are all</span>
        <select value={type} aria-label="Type" onChange={(e) => setType(e.target.value)} className="min-h-[44px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[14px] text-[var(--text)]">{TYPE_OPTIONS.map((t) => <option key={t}>{t}</option>)}</select>
        <Button busy={busy} disabled={busy || !chosen.length} onClick={go}>Set the type on {plural(chosen.length, 'home')}</Button>
        {type === 'En-suite Studio' && <span className="text-[13px] text-[var(--quiet)]">Prints as En-suite Studio (shared kitchen), on the 1 bed rate</span>}
      </div>
    </>
  );
}

/** Every list sent, from Outlook: how many councils it reached, who wrote back, and which addresses failed. */
export function PastMailers({ results, officers }: { results: MailerResult[]; officers: OfficerRecord[] }) {
  const setStatus = useSetOfficerStatus();
  const { toast } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  if (!results.length) return null;
  const shown = results.slice(0, more ? 20 : 4);
  const last = results[0];
  return (
    <Card fold="mailer.past.v2" startsFolded>
      <CardHeader title="Past mailers" help="pastMailers" sub={`Last one ${agoWords(last.at, Date.now())}: ${plural(last.replied.length, 'reply', 'replies')}`} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-3 text-[14px] text-[var(--quiet)]">
        {[['var(--chart-in)', 'Wrote back'], ['var(--chart-none)', 'No answer yet'], ['var(--chart-late)', 'Not delivered']].map(([c, w]) => <span key={w} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded" style={{ background: c }} />{w}</span>)}
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {shown.map((r) => {
          const total = r.addresses.length, back = Math.min(total, r.replied.length), failed = Math.min(total - back, r.bounced.length), silent = total - back - failed;
          const isOpen = open === r.key;
          const quiet = r.addresses.filter((a) => !r.replied.some((x) => x.address === a) && !r.bounced.includes(a));
          return (
            <li key={r.key} className="py-3">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.key)} className="flex w-full flex-col gap-1.5 text-left">
                <span className="flex flex-wrap items-baseline gap-x-2 text-[14px] text-[var(--text)]"><strong className="font-semibold">{shortDate(r.at)}</strong><span className="min-w-0 break-words text-[var(--quiet)]">{r.subject}</span><Icon name="chevronDown" size={18} className={`ml-auto shrink-0 self-center text-[var(--action)] ${isOpen ? 'rotate-180' : '-rotate-90'}`} /></span>
                <span aria-hidden className="flex h-3 w-full gap-[2px] overflow-hidden rounded">
                  {back > 0 && <span style={{ flexGrow: back, background: 'var(--chart-in)' }} />}{silent > 0 && <span style={{ flexGrow: silent, background: 'var(--chart-none)' }} />}{failed > 0 && <span style={{ flexGrow: failed, background: 'var(--chart-late)' }} />}
                </span>
                <span className="text-[14px] text-[var(--text)]">{plural(total, 'address', 'addresses')}{r.councils.length ? ` at ${plural(r.councils.length, 'council')}` : ''}, <strong className="font-semibold">{back} wrote back</strong>{failed ? `, ${failed} not delivered` : ''}{r.away ? `, ${plural(r.away, 'automatic reply', 'automatic replies')}` : ''}</span>
              </button>
              {isOpen && (
                <div className="keel-rise mt-2 flex flex-col gap-2 text-[14px] text-[var(--text)]">
                  {r.replied.length > 0 && <ul className="m-0 flex list-none flex-col gap-1 p-0">{r.replied.map((x) => <li key={x.address}>{x.link ? <a href={x.link} target="_blank" rel="noreferrer" className="font-medium text-[var(--action)] hover:underline">{x.who}</a> : <span className="font-medium">{x.who}</span>}{x.council ? `, ${x.council}` : ''} <span className="text-[var(--quiet)]">{agoWords(x.at, Date.now())}</span></li>)}</ul>}
                  {r.bounced.map((a) => {
                    const o = officers.find((y) => y.email?.toLowerCase() === a || y.send_to_mailbox?.toLowerCase() === a);
                    return <div key={a} className="flex flex-wrap items-center gap-2"><span className="keel-due break-all">{a} was not delivered</span>
                      {o && statusOf(o) === 'active' && <Button className={small} busy={setStatus.isPending} onClick={() => setStatus.mutate({ officer: o, status: 'bounced' }, { onSuccess: () => toast(`${o.name ?? a}: bounced`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>Mark as bounced</Button>}</div>;
                  })}
                  {quiet.length > 0 && <p className="m-0 text-[var(--quiet)]">No answer yet: {[...new Set(quiet.map((a) => councilOfEmail(a)?.name ?? a))].join(', ')}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {results.length > 4 && <button type="button" onClick={() => setMore((v) => !v)} className="min-h-[44px] self-start text-[15px] font-semibold text-[var(--action)] hover:underline">{more ? 'Show fewer' : `Show ${Math.min(results.length, 20) - 4} more`}</button>}
    </Card>
  );
}
