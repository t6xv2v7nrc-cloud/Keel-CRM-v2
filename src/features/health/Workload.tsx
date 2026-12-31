import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card, Help } from '../../components/ui';
import { useApplicants, useDeals, useLastContacts, usePeople, useTasks } from '../../lib/hooks';
import { workload } from '../../lib/workload';

/** Who has what: active clients, follow-ups overdue and tasks due for each person, adding up to every active client. */
export function Workload() {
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
