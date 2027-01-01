import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { useApplicants, usePeople, useProperties, useProviders, useTasks } from '../../lib/hooks';
import { about, aboutWords, dueWord, isDone, isDue, isLate, isMine, sortTasks } from '../../lib/tasks';
import type { Task, TaskAbout } from '../../lib/tasks';
import { dayWord, todayIso } from '../../lib/calls';
import type { CallState } from '../../lib/calls';
import { timeAgo } from '../../lib/format';
import type { Applicant } from '../../lib/types';

const box = 'min-h-[40px] max-w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-2.5 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]';
const small = 'min-h-0 px-3 py-1.5 text-[13px]';

/** Add a task, or change one: what, by when and whose. */
export function TaskForm({ about: what = {}, task, onDone }: { about?: TaskAbout; task?: Task; onDone: () => void }) {
  const people = usePeople();
  const { save, remove } = useTasks();
  const { toast } = useToast();
  const [title, setTitle] = useState(task?.title ?? '');
  const [due, setDue] = useState(task?.due_on ?? todayIso());
  const [owner, setOwner] = useState(task ? task.owner_id ?? '' : people.meId ?? '');
  const fail = (e: unknown) => toast((e as Error).message, 'danger');
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !due) return;
    save.mutate({ id: task?.id, was: task, row: { ...(task ? {} : what), title: title.trim().slice(0, 200), due_on: due, owner_id: owner || null } }, {
      onSuccess: () => { toast(task ? 'Task changed' : 'Task added', 'success'); onDone(); }, onError: fail,
    });
  };
  return (
    <form onSubmit={go} className="keel-rise flex flex-wrap items-center gap-2 py-1">
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" aria-label="What needs doing" maxLength={200} autoFocus className={`${box} min-w-0 flex-1 basis-[220px]`} />
      <label className="flex items-center gap-1.5 text-[13px] text-[var(--quiet)]">By<input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={box} /></label>
      {people.members.length > 1 && (
        <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Whose task" className={box}>
          <option value="">Anyone</option>
          {people.members.map((m) => <option key={m.id} value={m.id}>{m.id === people.meId ? 'Me' : people.nameOf(m.id) ?? m.email}</option>)}
        </select>
      )}
      <span className="ml-auto flex gap-2">
        {task && <Button type="button" variant="danger" className={small} busy={remove.isPending} onClick={() => remove.mutate(task, { onSuccess: () => { toast('Task deleted', 'success'); onDone(); }, onError: fail })}>Delete</Button>}
        <Button type="button" className={small} onClick={onDone}>Cancel</Button>
        <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!title.trim() || !due}>{task ? 'Save' : 'Add task'}</Button>
      </span>
    </form>
  );
}

/** One task: tick it when it is done; tap its words to change it. */
function TaskRow({ task: t, showAbout }: { task: Task; showAbout?: boolean }) {
  const { finish } = useTasks();
  const people = usePeople();
  const { data: applicants = [] } = useApplicants();
  const { data: properties = [] } = useProperties();
  const { providers } = useProviders();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  if (editing) return <li className="py-1.5"><TaskForm task={t} onDone={() => setEditing(false)} /></li>;
  const of = showAbout ? aboutWords(t, { applicants, properties, providers }) : null;
  const late = isLate(t);
  const who = t.done_at ? people.whoOf(t.done_by) : t.owner_id && t.owner_id !== people.meId ? people.nameOf(t.owner_id) : !t.owner_id ? 'anyone' : null;
  const tick = () => finish.mutate({ task: t, done: !t.done_at }, {
    onSuccess: () => toast(t.done_at ? 'Back on the list' : 'Done', 'success'), onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <li className="flex items-start gap-3 py-2">
      <button type="button" role="checkbox" aria-checked={!!t.done_at} aria-label={`${t.done_at ? 'Not done' : 'Done'}: ${t.title}`} disabled={finish.isPending} onClick={tick}
        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded border-2 transition-colors ${t.done_at ? 'border-[var(--good)] bg-[var(--good)] text-[var(--page)]' : 'border-[var(--edge)] text-transparent hover:border-[var(--action)] hover:text-[var(--action)]'}`}>
        <Icon name="check" size={13} strokeWidth={3} />
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => setEditing(true)} title="Change this task" className={`block max-w-full text-left text-[15px] [overflow-wrap:anywhere] hover:underline ${t.done_at ? 'text-[var(--quiet)] line-through' : 'text-[var(--text)]'}`}>{t.title}</button>
        <p className="m-0 text-[13px] text-[var(--quiet)]">
          <span className={late ? 'keel-late' : ''}>{t.done_at ? `Done ${timeAgo(t.done_at)}` : late ? `Late: ${dueWord(t).replace(/^Was/, 'it was')}` : dueWord(t)}</span>
          {who && <>, {t.done_at ? `by ${who}` : `for ${who}`}</>}
          {of && <>, <Link to={of.href} className="text-[var(--action)] hover:underline">{of.words}</Link></>}
        </p>
      </div>
    </li>
  );
}

/** The tasks about one client, property, council or provider, with a quiet way to add one. Nothing before 0053. */
export function TasksFor({ about: what, className = '', add }: {
  about: TaskAbout; className?: string;
  /** adding is asked for from somewhere else (a More menu): no Add a task here, and nothing at all while there are none */
  add?: { on: boolean; done: () => void };
}) {
  const { tasks, ready } = useTasks();
  const [own, setOwn] = useState(false);
  const adding = add ? add.on : own;
  const stop = () => { setOwn(false); add?.done(); };
  const [showDone, setShowDone] = useState(false);
  if (!ready) return null;
  const mine = sortTasks(tasks.filter((t) => about(t, what)));
  const open = mine.filter((t) => !isDone(t)), done = mine.filter(isDone);
  return (
    <div className={className}>
      {open.length > 0 && <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">{open.map((t) => <TaskRow key={t.id} task={t} />)}</ul>}
      {adding ? <TaskForm about={what} onDone={stop} /> : (!add || done.length > 0) && (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {!add && <button type="button" onClick={() => setOwn(true)} className="inline-flex min-h-[36px] items-center gap-1 text-[14px] font-semibold text-[var(--action)] hover:underline"><Icon name="plus" size={13} />Add a task</button>}
          {done.length > 0 && <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="min-h-[32px] text-[13px] text-[var(--quiet)] hover:underline">{showDone ? 'Hide done' : `${done.length} done`}</button>}
        </span>
      )}
      {showDone && <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">{done.map((t) => <TaskRow key={t.id} task={t} />)}</ul>}
    </div>
  );
}

const FEW = 8;
/** Home: what to do today, tasks and clients' next steps in one list, late ones first; what is coming waits below. */
export function ToDoCard({ steps }: { steps: Array<{ a: Applicant; state: CallState }> }) {
  const { tasks, ready } = useTasks();
  const people = usePeople();
  const [adding, setAdding] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const [coming, setComing] = useState(false);
  const [all, setAll] = useState(false);
  const today = todayIso();
  const seen = useMemo(() => tasks.filter((t) => !isDone(t) && (everyone || isMine(t, people.meId))), [tasks, everyone, people.meId]);
  const rows = useMemo(() => [
    ...seen.filter((t) => isDue(t, today)).map((t) => ({ key: t.id, date: t.due_on, task: t, step: null })),
    ...steps.filter((s) => s.state.kind === 'due').map((s) => ({ key: s.a.id, date: (s.state as { date: string }).date, task: null, step: s })),
  ].sort((x, y) => x.date.localeCompare(y.date)), [seen, steps, today]);
  const later = sortTasks(seen.filter((t) => !isDue(t, today)));
  const others = tasks.some((t) => !isDone(t) && !isMine(t, people.meId));
  const late = rows.filter((r) => r.date < today).length;
  if (!ready && !rows.length) return null;
  const shown = all ? rows : rows.slice(0, FEW);
  return (
    <Card fold="home.v2.nextsteps" startsFolded>
      <CardHeader title="To do" help="tasks" late={late ? `${late} late` : undefined} sub={late ? undefined : rows.length ? 'today' : later.length ? `Nothing today, ${later.length} coming` : 'Nothing today'}
        badge={{ count: rows.length, late: late > 0, what: late ? `to do, ${late} late` : 'to do today' }}>
        {ready && <Button className={small} onClick={() => setAdding((v) => !v)} aria-expanded={adding}><Icon name="plus" size={14} />Task</Button>}
      </CardHeader>
      <div className="flex flex-col gap-1 pb-4 pt-1">
        {adding && <TaskForm onDone={() => setAdding(false)} />}
        {rows.length === 0 && !adding && <p className="m-0 py-1 text-[15px] text-[var(--quiet)]">Nothing is due. Tasks you add, and the next steps on your clients, show here on their day.</p>}
        <ul className="m-0 grid list-none gap-x-8 p-0 @2xl:grid-cols-2">
          {shown.map((r) => (r.task ? <TaskRow key={r.key} task={r.task} showAbout /> : <StepRow key={r.key} a={r.step!.a} date={r.date} late={r.date < today} />))}
        </ul>
        <div className="flex flex-wrap gap-x-4 text-[13px]">
          {rows.length > FEW && <button type="button" onClick={() => setAll((v) => !v)} className="min-h-[32px] text-[var(--action)] hover:underline">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
          {later.length > 0 && <button type="button" onClick={() => setComing((v) => !v)} aria-expanded={coming} className="min-h-[32px] text-[var(--action)] hover:underline">{coming ? 'Hide what is coming' : `${later.length} coming up`}</button>}
          {(others || everyone) && <button type="button" onClick={() => setEveryone((v) => !v)} className="min-h-[32px] text-[var(--action)] hover:underline">{everyone ? 'Only mine' : 'Show everyone\'s'}</button>}
        </div>
        {coming && <ul className="m-0 grid list-none gap-x-8 p-0 @2xl:grid-cols-2">{later.map((t) => <TaskRow key={t.id} task={t} showAbout />)}</ul>}
      </div>
    </Card>
  );
}

function StepRow({ a, date, late }: { a: Applicant; date: string; late: boolean }) {
  return (
    <li className="min-w-0 py-2">
      <Link to={`/applicants/${a.id}#nextstep`} className="flex items-start gap-3 rounded-md hover:bg-[var(--soft)]">
        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center text-[var(--quiet)]"><Icon name="user" size={15} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] text-[var(--text)]">{a.next_step?.trim() || 'Call'}: <strong className="font-medium">{a.full_name}</strong></span>
          <span className={`block text-[13px] ${late ? 'keel-late' : 'text-[var(--quiet)]'}`}>{late ? `Late: it was due ${dayWord(date)}` : 'Due today'}</span>
        </span>
      </Link>
    </li>
  );
}
