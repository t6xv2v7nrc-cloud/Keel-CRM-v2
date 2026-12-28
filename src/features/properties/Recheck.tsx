import { useMemo, useState } from 'react';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { useConfirmHomes, usePeople, useTasks } from '../../lib/hooks';
import { dueWord } from '../../lib/tasks';
import { copyText } from '../../lib/clipboard';
import { daysSinceConfirmed, freshWords, recheckGroups, recheckMessage } from '../../lib/recheck';
import type { RecheckGroup } from '../../lib/recheck';
import { colourOf, NO_PROVIDER } from '../../lib/providerColours';
import { providerNumber } from '../../lib/requests';
import { activeSettings } from '../../lib/settings';
import { addDays } from '../../lib/calls';
import { waLink } from '../../lib/whatsapp';
import type { Property, Provider } from '../../lib/types';
import { ProviderDot } from './ProviderTag';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';
const ASK_AGAIN = 'Ask again whether they are still available:';
const homesWords = (n: number) => `${n} ${n === 1 ? 'home' : 'homes'}`;

/** On Properties: the homes nobody has confirmed for over a week, by supplier. Ask about them all in one message, then
 *  tick off the answer. Hidden when everything is fresh. */
export function RecheckCard({ properties, providers }: { properties: Property[]; providers: Provider[] }) {
  const groups = useMemo(() => recheckGroups(properties, providers), [properties, providers]);
  const total = groups.reduce((s, g) => s + g.homes.length, 0);
  if (!total) return null;
  const oldest = Math.max(...groups.map((g) => g.oldestDays));
  return (
    <Card fold="properties.recheck" startsFolded>
      <CardHeader icon="clock" title="Still available?" help="recheck" badge={{ count: total, late: activeSettings().availability.longDays > 0 && oldest > activeSettings().availability.longDays, what: 'to check with suppliers' }}
        sub={`${homesWords(total)} not confirmed for over a week, from ${groups.length} ${groups.length === 1 ? 'supplier' : 'suppliers'}`} />
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
        {groups.map((g) => <SupplierRow key={g.key} g={g} hex={g.provider ? colourOf(g.provider, providers) : NO_PROVIDER} />)}
      </ul>
    </Card>
  );
}

function SupplierRow({ g, hex }: { g: RecheckGroup; hex: string }) {
  const { myName, meId } = usePeople();
  const { toast } = useToast();
  const confirm = useConfirmHomes();
  const tasks = useTasks();
  // asked and heard nothing: a task brings them back in 3 days
  const asked = tasks.tasks.find((t) => t.provider_id === g.provider?.id && !t.done_at && t.title.startsWith(ASK_AGAIN));
  const askAgain = () => tasks.save.mutate({ row: { title: `${ASK_AGAIN} ${homesWords(g.homes.length)}`, due_on: addDays(3), owner_id: meId, provider_id: g.provider!.id } }, {
    onSuccess: () => toast(`${g.name}: on your to do list in 3 days`, 'success'), onError: (e) => toast((e as Error).message, 'danger'),
  });
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const text = recheckMessage(g, myName);
  const number = providerNumber(g.provider?.whatsapp);
  const free = g.homes.filter((p) => !gone.has(p.id));
  const left = g.homes.filter((p) => gone.has(p.id));
  const toggle = (id: string) => setGone((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const save = () => confirm.mutate({ free, gone: left }, {
    onSuccess: () => { toast([free.length ? `${homesWords(free.length)} confirmed` : null, left.length ? `${homesWords(left.length)} taken off` : null].filter(Boolean).join(', '), 'success'); setOpen(false); setGone(new Set()); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <li className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-[180px]">
          <div className="flex items-center gap-1.5 text-[15px] font-medium text-[var(--ink)]"><ProviderDot hex={hex} />{g.name}</div>
          <div className="text-[13px] text-[var(--ink-muted)]">{homesWords(g.homes.length)} to check, longest wait {g.oldestDays} days. {freshWords(g)}.</div>
        </div>
        <a href={waLink(number, text)} target="_blank" rel="noreferrer" title={number ? undefined : 'No WhatsApp number saved for them: WhatsApp asks who to send it to'}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[14px] font-medium text-[var(--on-accent)] hover:opacity-90">
          <Icon name="send" size={14} />Ask on WhatsApp
        </a>
        <Button className={small} onClick={async () => { const ok = await copyText(text); toast(ok ? 'Message copied' : 'Could not copy', ok ? 'success' : 'danger'); }}>Copy</Button>
        <Button className={small} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Close' : 'They answered'}</Button>
        {g.provider && tasks.ready && (asked
          ? <span className="text-[13px] text-[var(--ink-muted)]">Ask again: {dueWord(asked).toLowerCase()}</span>
          : <Button className={small} busy={tasks.save.isPending} disabled={tasks.save.isPending} onClick={askAgain} title="Adds a task to ask them again in 3 days">No answer</Button>)}
      </div>
      {open && (
        <div className="keel-rise flex flex-col gap-3 rounded-lg bg-[var(--surface-2)] p-3">
          <p className="m-0 text-[13px] text-[var(--ink-muted)]">Tick any that have gone. The rest are marked as confirmed today.</p>
          <ul className="m-0 flex max-h-[360px] list-none flex-col gap-0.5 overflow-y-auto p-0">
            {g.homes.map((p) => (
              <li key={p.id}>
                <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-md px-2 hover:bg-[var(--surface)]">
                  <input type="checkbox" checked={gone.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
                  <span className={`min-w-0 flex-1 text-[14px] [overflow-wrap:anywhere] ${gone.has(p.id) ? 'text-[var(--ink-muted)] line-through' : 'text-[var(--ink)]'}`}>{p.address_line}</span>
                  <span className="shrink-0 text-[12px] text-[var(--ink-muted)]">{gone.has(p.id) ? 'Gone' : `${daysSinceConfirmed(p)} days`}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" busy={confirm.isPending} disabled={confirm.isPending} onClick={save}>
              {left.length === 0 ? `Confirm all ${g.homes.length} still available` : free.length === 0 ? `Take ${left.length} off` : `Confirm ${free.length}, take ${left.length} off`}
            </Button>
            {left.length > 0 && <span className="text-[13px] text-[var(--ink-muted)]">Homes taken off are withdrawn, not deleted. You can bring one back from its card.</span>}
          </div>
        </div>
      )}
    </li>
  );
}
