// Putting a client's record right from Data health: the answer typed, picked, or Keel's suggestion pressed. Each save is the
// same one the client's own page makes, with its line on the timeline.

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui';
import { useAssign, usePeople, useSetIce, useSetNextStep, useUpdateTriage } from '../../lib/hooks';
import { useSpokenAlready } from '../../lib/healthHooks';
import type { InboxItem } from '../bin/useInbox';
import { Questions } from '../bin/Questions';
import { askForInfo } from '../applicants/AskInfo';
import { COUNCILS } from '../../data/councils';
import { addDays, isoDay, todayIso } from '../../lib/calls';
import { CHANNELS } from '../../lib/contacts';
import type { Channel } from '../../lib/contacts';
import { birthProblem, meantPhone, phoneProblem } from '../../lib/dataHealth';
import type { HealthItem } from '../../lib/dataHealth';
import { shortDate, toE164 } from '../../lib/format';
import type { Applicant } from '../../lib/types';
import { Line, Pick, Quiet } from './pieces';
import { box, small, useSaid } from './styles';

const first = (a: Applicant) => a.full_name.trim().split(/\s+/)[0];

/** Keel's suggestion for a client, taken with one press. */
export function TakeSuggestion({ a, item, note, primary = true }: { a: Applicant; item: HealthItem; note: string; primary?: boolean }) {
  const save = useUpdateTriage(), said = useSaid();
  if (!item.suggest) return null;
  return <Button type="button" variant={primary ? 'primary' : 'secondary'} className={small} busy={save.isPending} onClick={() => save.mutate({ applicant: a, patch: item.suggest!.patch as Partial<Applicant>, note }, said(`${a.full_name}: saved`))}>{item.suggest.words}</Button>;
}

/** The answers matching needs: tapped in here, or asked for by message. */
export function GapsFix({ a, open }: { a: Applicant; open: boolean }) {
  const [filling, setFilling] = useState(false);
  const save = useUpdateTriage(), said = useSaid();
  const show = open || filling;
  return (
    <div className="flex flex-col gap-2">
      <Line>
        {!open && <Button type="button" className={small} aria-expanded={filling} onClick={() => setFilling((v) => !v)}>{filling ? 'Close' : 'Fill in'}</Button>}
        <Button type="button" className={small} onClick={() => askForInfo(a.id)}>Ask them</Button>
      </Line>
      {show && <Questions client={a} only busy={save.isPending} onAnswer={(patch, note) => save.mutate({ applicant: a, patch, note }, said('Saved'))} />}
    </div>
  );
}

export function PhoneFix({ a }: { a: Applicant }) {
  const meant = meantPhone(a.phone);
  const [v, setV] = useState(meant ?? a.phone ?? '');
  const save = useUpdateTriage(), said = useSaid();
  const wrong = phoneProblem(v), typed = v.trim();
  return (
    <Line onSubmit={() => save.mutate({ applicant: a, patch: { phone: toE164(typed) ?? typed }, note: 'Phone number corrected' }, said(`${a.full_name}: number saved`))}>
      <input type="tel" value={v} onChange={(e) => setV(e.target.value)} aria-label={`Right phone number for ${a.full_name}`} className={`${box} flex-1 basis-[200px] tabular-nums`} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!typed || !!wrong}>Save the number</Button>
      <Quiet>{wrong ?? (meant && typed === meant ? 'What they probably meant. Change it if not.' : '')}</Quiet>
    </Line>
  );
}

/** Their date of birth, typed again; or cleared, when nobody knows it. */
export function BirthFix({ a, clear = true }: { a: Applicant; clear?: boolean }) {
  const [v, setV] = useState(a.date_of_birth?.slice(0, 10) ?? '');
  const save = useUpdateTriage(), said = useSaid();
  const wrong = v ? birthProblem(v) : 'Pick a date';
  return (
    <Line onSubmit={() => save.mutate({ applicant: a, patch: { date_of_birth: v }, note: 'Date of birth corrected' }, said(`${a.full_name}: date of birth saved`))}>
      <input type="date" value={v} max={todayIso()} onChange={(e) => setV(e.target.value)} aria-label={`Date of birth of ${a.full_name}`} className={box} />
      <Button type="submit" className={small} busy={save.isPending} disabled={!!wrong || v === a.date_of_birth?.slice(0, 10)}>Save the date</Button>
      {clear && <Button type="button" className={small} disabled={save.isPending} onClick={() => save.mutate({ applicant: a, patch: { date_of_birth: null }, note: 'Date of birth cleared: it could not be right' }, said(`${a.full_name}: date cleared, to ask again`))}>Clear it</Button>}
    </Line>
  );
}

export function HouseholdFix({ a, item, open }: { a: Applicant; item: HealthItem; open: boolean }) {
  const [changing, setChanging] = useState(false);
  const save = useUpdateTriage(), said = useSaid();
  return (
    <div className="flex flex-col gap-2">
      <Line>
        <TakeSuggestion a={a} item={item} note={`Household put right: ${item.suggest?.words.replace(/^Change to /, '').toLowerCase()}`} />
        {!open && <Button type="button" className={small} aria-expanded={changing} onClick={() => setChanging((v) => !v)}>{changing ? 'Close' : 'Something else'}</Button>}
      </Line>
      {(open || changing) && <Questions client={a} just={['household']} busy={save.isPending} onAnswer={(patch, note) => save.mutate({ applicant: a, patch, note }, said('Saved'))} />}
    </div>
  );
}

/** "We've already spoken": when and how, for a chat nobody wrote down. */
export function SpokenFix({ a, onDone }: { a: Applicant; onDone?: () => void }) {
  // no day to start with: today by mistake would make a chat from weeks ago look like this morning's
  const [day, setDay] = useState('');
  const [how, setHow] = useState<Exclude<Channel, 'note'>>('whatsapp');
  const [what, setWhat] = useState('');
  const save = useSpokenAlready(), said = useSaid();
  const came = isoDay(new Date(a.created_at)), early = !!day && day < came;
  return (
    <Line onSubmit={() => save.mutate({ applicant: a, day, channel: how, text: what.trim() || 'Spoke to them (written down later)' }, said(`${a.full_name}: logged`, onDone))}>
      <span role="group" aria-label="When you spoke" className="flex flex-wrap items-center gap-1.5">
        <Tap on={day === came} onClick={() => setDay(came)}>The day they wrote</Tap>
        {came !== todayIso() && <Tap on={day === todayIso()} onClick={() => setDay(todayIso())}>Today</Tap>}
      </span>
      <input type="date" value={day} max={todayIso()} onChange={(e) => setDay(e.target.value)} aria-label={`The day you spoke to ${a.full_name}`} className={box} />
      <select value={how} onChange={(e) => setHow(e.target.value as typeof how)} aria-label="How you spoke" className={box}>
        {CHANNELS.filter((c) => c.key !== 'note').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select>
      <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="What was said, if you like" aria-label="What was said" className={`${box} flex-1 basis-[180px]`} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!day || day > todayIso()}>We've already spoken</Button>
      {early && <Quiet>That is before they got in touch on {shortDate(a.created_at)}.</Quiet>}
    </Line>
  );
}

const Tap = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={`min-h-[36px] rounded border px-3 text-[13px] font-medium pointer-coarse:min-h-[44px] ${on ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]' : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'}`}>{children}</button>
);

const SOON: Array<[number, string]> = [[1, 'Tomorrow'], [3, 'In 3 days'], [7, 'In a week']];
export function StepFix({ a, onDone }: { a: Applicant; onDone?: () => void }) {
  const [step, setStep] = useState(a.next_step?.trim() || `Call ${first(a)}`);
  const [date, setDate] = useState('');
  const save = useSetNextStep(), said = useSaid();
  return (
    <Line onSubmit={() => save.mutate({ applicant: a, step, date }, said(`${a.full_name}: ${shortDate(date)}`, onDone))}>
      <input value={step} onChange={(e) => setStep(e.target.value)} aria-label={`Next step for ${a.full_name}`} className={`${box} flex-1 basis-[180px]`} />
      <span role="group" aria-label="When" className="flex flex-wrap gap-1.5">
        {SOON.map(([n, words]) => <Tap key={n} on={date === addDays(n)} onClick={() => setDate(addDays(n))}>{words}</Tap>)}
      </span>
      <input type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} aria-label="Another day" className={box} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!date || !step.trim()}>Book it</Button>
    </Line>
  );
}

const COUNCIL_GROUPS = [
  { group: 'London', options: COUNCILS.filter((c) => !c.county).map((c): [string, string] => [c.name, c.name]) },
  { group: 'Around London', options: COUNCILS.filter((c) => c.county).map((c): [string, string] => [c.name, c.name]) },
];
export function CouncilFix({ a, item }: { a: Applicant; item: HealthItem }) {
  const save = useUpdateTriage(), said = useSaid();
  const set = (name: string) => save.mutate({ applicant: a, patch: { council: name, referring_borough: name }, note: `Council set to ${name}` }, said(`${a.full_name}: ${name}`));
  const found = (item.suggest?.patch as Partial<Applicant> | undefined)?.council;
  return (
    <Line>
      {found && <Button type="button" variant="primary" className={small} busy={save.isPending} onClick={() => set(found)}>{item.suggest!.words}</Button>}
      <Pick label={`Council for ${a.full_name}`} first={found ? 'Or pick another' : 'Pick their council'} options={COUNCIL_GROUPS} busy={save.isPending} onPick={set} />
    </Line>
  );
}

export function IceFix({ a }: { a: Applicant }) {
  const [until, setUntil] = useState('');
  const save = useSetIce(), said = useSaid();
  return (
    <Line onSubmit={() => save.mutate({ applicant: a, on: true, until, reason: a.iced_reason }, said(`${a.full_name}: on ice until ${shortDate(until)}`))}>
      <Button type="button" variant="primary" className={small} busy={save.isPending && save.variables?.on === false} onClick={() => save.mutate({ applicant: a, on: false }, said(`${a.full_name} is back`))}>Bring back now</Button>
      <Quiet>or back on</Quiet>
      <input type="date" value={until} min={addDays(1)} onChange={(e) => setUntil(e.target.value)} aria-label={`The day ${a.full_name} comes back`} className={box} />
      <Button type="submit" className={small} busy={save.isPending && save.variables?.on === true} disabled={!until}>Save the date</Button>
    </Line>
  );
}

export function AssignFix({ a }: { a: Applicant }) {
  const people = usePeople(), save = useAssign(), said = useSaid();
  const give = (id: string) => save.mutate({ applicant: a, userId: id, name: people.nameOf(id) }, said(`${a.full_name}: ${people.whoOf(id) === 'you' ? 'yours' : people.nameOf(id) ?? 'given to them'}`));
  return (
    <Line>
      {people.meId && <Button type="button" variant="primary" className={small} busy={save.isPending} onClick={() => give(people.meId!)}>Give to me</Button>}
      <Pick label={`Who has ${a.full_name}`} first="Or someone else" busy={save.isPending} onPick={give} options={people.members.filter((m) => m.id !== people.meId).map((m): [string, string] => [m.id, people.nameOf(m.id) ?? 'Someone'])} />
    </Line>
  );
}

export function BinFix({ i }: { i: InboxItem }) {
  const navigate = useNavigate();
  return <Line><Button type="button" variant="primary" className={small} onClick={() => navigate(`/bin?item=${i.id}`)}>Open in the Bin</Button></Line>;
}

/** Words for their page, on every row. */
export const PageLink = ({ to, children }: { to: string; children: string }) => <Link to={to} className="font-medium text-[var(--ink)] underline-offset-2 hover:underline">{children}</Link>;
