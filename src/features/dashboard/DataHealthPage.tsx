import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Empty, Help, Icon, PageHeader, PageSkeleton, useToast } from '../../components/ui';
import { PROPERTY_STATUS_LABEL, useApplicants, useDeals, useKeptEmails, useNotDuplicates, useOfficers, usePeople, usePlacements, useProperties, useProviders, useReceivables, useSetPropertyStatus, useTasks } from '../../lib/hooks';
import { contactGaps } from '../../lib/councilActivity';
import { healthRows } from '../../lib/dataHealth';
import type { HealthRow } from '../../lib/dataHealth';
import { duplicateGroups } from '../../lib/duplicates';
import { placementsFrom } from '../../lib/placements';
import { statusClashes, clashWords } from '../../lib/propertyHealth';
import { workload } from '../../lib/workload';
import { useCouncilActivity } from '../councils/useCouncilActivity';
import { useBinWaiting, useLastContacts } from '../../lib/hooks';

const GROUPS: HealthRow['group'][] = ['Clients', 'Homes', 'Money', 'Councils'];

/** Data health: what is missing or wrong in Keel's records, each count opening the very list it counts. */
export function DataHealthPage() {
  const { data: applicants, isLoading } = useApplicants();
  const { data: properties = [] } = useProperties();
  const { deals } = useDeals();
  const { providers } = useProviders();
  const { officers } = useOfficers();
  const { receivables } = useReceivables();
  const { placements } = usePlacements();
  const binWaiting = useBinWaiting();
  const notSame = useNotDuplicates();
  const kept = useKeptEmails();
  const data = useCouncilActivity();
  const rows = useMemo(() => healthRows({
    applicants: applicants ?? [], deals, properties, providers, officers, keptEmails: kept,
    placements: placementsFrom(deals, placements, receivables, providers), duplicates: notSame.ready ? duplicateGroups(applicants ?? [], notSame.pairs).length : 0,
    binWaiting, contactGaps: contactGaps(data.councils),
  }), [applicants, deals, properties, providers, officers, kept, placements, receivables, notSame.pairs, notSame.ready, binWaiting, data.councils]);
  const clashes = useMemo(() => statusClashes(properties, deals), [properties, deals]);
  if (isLoading || data.loading) return <PageSkeleton />;
  const open = rows.filter((r) => r.count > 0);
  const done = rows.length - open.length;
  return (
    <div className="mx-auto flex max-w-[900px] flex-col gap-5 p-4 pb-24 sm:p-6">
      <PageHeader icon="check" title="Data health" help="dataHealth" sub={open.length ? `${open.length} things to put right, ${done} with nothing wrong` : 'Nothing to put right'} />
      {!open.length && <Card><Empty icon="check" title="Everything is in order">No missing answers, duplicates or gaps in the records.</Empty></Card>}
      {GROUPS.map((g) => {
        const mine = open.filter((r) => r.group === g);
        if (!mine.length) return null;
        return (
          <section key={g} className="flex flex-col gap-2">
            <h3 className="m-0 px-1 text-[15px] font-semibold text-[var(--ink)]">{g}</h3>
            <Card>
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {mine.map((r) => (
                  <li key={r.key}>
                    <Link to={r.href} className="flex min-h-[60px] items-center gap-4 px-4 py-3 text-[var(--ink)] hover:bg-[var(--surface-2)] sm:px-5">
                      <strong className="w-10 shrink-0 text-right text-[20px] font-semibold tabular-nums">{r.count}</strong>
                      <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{r.label}</span><span className="block text-[13px] text-[var(--ink-muted)]">{r.why}</span></span>
                      <Icon name="chevronRight" size={18} className="shrink-0 text-[var(--ink-muted)]" />
                    </Link>
                    {r.key === 'home_status' && <ClashList clashes={clashes} />}
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        );
      })}
      <Workload />
    </div>
  );
}

/** The homes whose status does not fit, with the one that would: changed only when pressed, one at a time. */
function ClashList({ clashes }: { clashes: ReturnType<typeof statusClashes> }) {
  const setStatus = useSetPropertyStatus();
  const { toast } = useToast();
  return (
    <ul className="m-0 flex list-none flex-col gap-2 px-4 pb-4 sm:px-5">
      {clashes.slice(0, 8).map((c) => (
        <li key={c.property.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md bg-[var(--surface-2)] px-3 py-2 text-[13px]">
          <span className="min-w-0 flex-1 basis-[200px] text-[var(--ink)]">{clashWords(c)}</span>
          <Button className="min-h-0 px-3 py-1.5 text-[13px]" busy={setStatus.isPending && setStatus.variables?.p.id === c.property.id} disabled={setStatus.isPending}
            onClick={() => setStatus.mutate({ p: c.property, status: c.to }, { onSuccess: () => toast(`${PROPERTY_STATUS_LABEL[c.to]}: ${c.property.address_line}`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>
            Mark as {PROPERTY_STATUS_LABEL[c.to].toLowerCase()}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Who has what: active clients, follow-ups overdue and tasks due for each person, adding up to every active client. */
function Workload() {
  const people = usePeople();
  const { data: applicants = [] } = useApplicants();
  const { deals } = useDeals();
  const { tasks } = useTasks();
  const last = useLastContacts();
  const rows = useMemo(() => workload(people.members.map((m) => m.id), applicants, deals, tasks, (id) => last.get(id)?.at ?? null), [people.members, applicants, deals, tasks, last]);
  if (rows.length < 2) return null;
  const total = rows.reduce((s, r) => s + r.active, 0);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 flex items-center gap-1.5 px-1 text-[15px] font-semibold text-[var(--ink)]">Who has what <Help topic="workload" /></h3>
      <Card className="overflow-hidden">
        <table className="w-full border-collapse text-left text-[14px]">
          <thead><tr className="border-b border-[var(--line)] text-[13px] text-[var(--ink-muted)]">
            <th className="px-4 py-2.5 font-medium sm:px-5">Person</th><th className="px-2 py-2.5 text-right font-medium">Active</th><th className="px-2 py-2.5 text-right font-medium">Overdue</th><th className="px-4 py-2.5 text-right font-medium sm:px-5">Tasks due</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id ?? 'none'} className="border-b border-[var(--line)] last:border-0">
                <td className="px-4 py-2.5 sm:px-5"><Link to={`/pipeline?owner=${r.id === null ? 'none' : r.id === people.meId ? 'me' : r.id}`} className="text-[var(--ink)] hover:underline">{r.id === null ? 'Nobody yet' : r.id === people.meId ? 'You' : people.nameOf(r.id) ?? 'Someone'}</Link></td>
                <td className="px-2 py-2.5 text-right tabular-nums">{r.active}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{r.overdue}</td>
                <td className="px-4 py-2.5 text-right tabular-nums sm:px-5">{r.tasks}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-[var(--line)] font-semibold"><td className="px-4 py-2.5 sm:px-5">Everyone</td><td className="px-2 py-2.5 text-right tabular-nums">{total}</td>
            <td className="px-2 py-2.5 text-right tabular-nums">{rows.reduce((s, r) => s + r.overdue, 0)}</td><td className="px-4 py-2.5 text-right tabular-nums sm:px-5">{rows.reduce((s, r) => s + r.tasks, 0)}</td></tr></tfoot>
        </table>
      </Card>
    </section>
  );
}
