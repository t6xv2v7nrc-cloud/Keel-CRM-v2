import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Help, WORD_LINK } from '../../components/ui';
import { useApplicants, useDeals, useLastContacts, usePeople, useTasks } from '../../lib/hooks';
import { workload } from '../../lib/workload';

const num = 'py-2.5 pl-2 text-right tabular-nums';
const red = (n: number) => (n ? 'font-semibold text-[var(--late)]' : '');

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
  const late = rows.reduce((s, r) => s + r.overdue, 0);
  return (
    <section className="min-w-0">
      <Help topic="workload" />
      <h2 className="m-0 pb-1 text-[20px] font-semibold leading-tight text-[var(--text)]">Who has what</h2>
      <table className="w-full border-collapse text-left text-[15px] text-[var(--text)]">
        <thead><tr className="border-b border-[var(--line)] text-[14px] text-[var(--quiet)]">
          <th className="py-2.5 pr-2 font-normal">Person</th><th className={`${num} font-normal`}>Active</th><th className={`${num} font-normal`}>Late</th><th className={`${num} font-normal`}>Tasks due</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id ?? 'none'} className="border-b border-[var(--line)]">
              <td className="pr-2"><Link to={`/pipeline?owner=${r.id === null ? 'none' : r.id === people.meId ? 'me' : r.id}`} className={WORD_LINK}>{r.id === null ? 'Nobody yet' : r.id === people.meId ? 'You' : people.nameOf(r.id) ?? 'Someone'}</Link></td>
              <td className={num}>{r.active}</td>
              <td className={`${num} ${red(r.overdue)}`}>{r.overdue}</td>
              <td className={num}>{r.tasks}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-b border-[var(--line)] font-semibold"><td className="py-2.5 pr-2">Everyone</td><td className={num}>{total}</td>
          <td className={`${num} ${red(late)}`}>{late}</td><td className={num}>{rows.reduce((s, r) => s + r.tasks, 0)}</td></tr></tfoot>
      </table>
    </section>
  );
}
