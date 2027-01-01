import { Fragment, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Beside, Button, DoFirst, Help, Icon, MAIN_BUTTON, Menu, FreshWord, PageHeader, PenBox, PenRule, StageWords, UrgentChip, useToast } from '../../components/ui';
import type { MenuItem } from '../../components/ui';
import { useAssign, useCloseReferral, useDeals, useDeleteApplicant, useLastContacts, usePeople, useProviders, useRequests, useSetIce } from '../../lib/hooks';
import { readCloseLine, reopenStage } from '../../lib/closeReferral';
import { fromHousingOfficer } from '../../lib/money';
import { money, phoneShown, shortDate } from '../../lib/format';
import { isFresh, isHoused, isIced, isUrgent, receivedWords, stillToHouse } from '../../lib/search';
import { URGENCY_LABEL } from '../../lib/tiering';
import { dayWord, todayIso } from '../../lib/calls';
import { nextWords } from '../../lib/nextThing';
import { stuckDays } from '../../lib/progress';
import { openCard } from '../../lib/collapse';
import { clientFold } from '../../lib/clientLayout';
import { progressLineOf } from '../../lib/progressLine';
import type { Triage } from '../../lib/triage';
import type { Activity, Applicant } from '../../lib/types';
import { ColourMark } from '../pipeline/Colour';
import { StarButton } from '../pipeline/Star';
import { StuckChip } from '../progress/Progress';
import { ProgressBar } from '../triage/ProgressBar';
import { ReplyFirst } from '../triage/Triage';
import { goToCard } from '../triage/useTriage';
import { RequestChip } from '../requests/RequestSheet';
import { askForInfo, NeedsBadge } from './AskInfo';
import { ClosePanel } from './CloseReferral';
import { IcePanel } from './IceClient';
import { ShareClient } from './ShareClient';

type Form = 'share' | 'ice' | 'close' | 'arrange';

/** Who they are, in two lines: the name, then what decides something about them as tags and the rest in words. */
export function ClientHeader({ applicant }: { applicant: Applicant }) {
  const navigate = useNavigate();
  const lastContact = useLastContacts().get(applicant.id);
  const { deals } = useDeals();
  const stuck = stuckDays(applicant, deals);
  const { requests } = useRequests();
  const { providers } = useProviders();
  const request = requests.find((r) => r.status === 'sent' && r.client_ids.includes(applicant.id)) ?? null;
  const council = applicant.council || applicant.referring_borough;
  const words: Array<[string, ReactNode]> = [
    ['stage', <StageWords stage={applicant.stage} />],
    ...(council ? [['council', council] as [string, ReactNode]] : []),
    ...(stuck !== null ? [['stuck', <StuckChip days={stuck} />] as [string, ReactNode]] : []),
    ...(request ? [['request', <RequestChip request={request} providers={providers} />] as [string, ReactNode]] : []),
  ];
  return (
    <PageHeader title={applicant.full_name} tip="client"
      above={(
        <button type="button" onClick={() => navigate('/pipeline')} className="-mt-2 inline-flex min-h-[44px] items-center gap-1.5 self-start text-[15px] font-semibold text-[var(--action)] hover:underline">
          <Icon name="chevronDown" size={17} className="-ml-1 rotate-90" />Pipeline
        </button>
      )}
      after={<span className="flex items-center gap-1"><StarButton applicant={applicant} size={21} /><ColourMark applicant={applicant} /></span>}
      sub={(
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
          <NeedsBadge applicant={applicant} contact={lastContact} />
          {isUrgent(applicant) && <UrgentChip reason={URGENCY_LABEL[applicant.urgency ?? '']} showReason />}
          {isFresh(applicant) && <FreshWord />}
          <span>{words.map(([key, node], i) => <Fragment key={key}>{i > 0 && ', '}{node}</Fragment>)}</span>
        </div>
      )} />
  );
}

/** The one thing to do for them, with everything else that can be done behind More. What is picked there opens in its place,
 *  so there is only ever one thing to press. */
export function ClientFirst({ applicant, activities, triage, arrange }: {
  applicant: Applicant; activities: Activity[]; triage: Triage;
  /** the panel that changes the order of the cards below */
  arrange: (done: () => void) => ReactNode;
}) {
  const navigate = useNavigate();
  const remove = useDeleteApplicant();
  const { toast } = useToast();
  const [form, setForm] = useState<Form | null>(null); // Reject referral stays open after the move, to tell the officer
  const top = useRef<HTMLDivElement>(null);
  const iced = isIced(applicant), lost = applicant.stage === 'lost';
  const first = applicant.full_name.split(' ')[0];
  const close = () => setForm(null);
  const open = (f: Form) => { setForm(f); setTimeout(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 40); };
  const edit = () => { openCard(clientFold('details')); setTimeout(() => document.getElementById('details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); };
  const del = () => {
    if (!window.confirm(`Delete ${applicant.full_name}? This removes their record, calls and activity. This cannot be undone.`)) return;
    remove.mutate(applicant.id, {
      onSuccess: () => { toast(`Deleted ${applicant.full_name}`, 'success'); navigate('/pipeline'); },
      onError: (e) => toast(`Delete failed: ${(e as Error).message}`, 'danger'),
    });
  };
  const items: MenuItem[] = [
    { key: 'edit', label: 'Edit details', icon: 'pencil', onPick: edit },
    { key: 'share', label: 'Share with a landlord', sub: 'Only once they have agreed', icon: 'share', onPick: () => open('share') },
    ...(stillToHouse(applicant) ? [
      ...(iced ? [] : [{ key: 'ice', label: 'Put on ice', sub: 'Pause them until a date you pick', icon: 'clock', onPick: () => open('ice') }]),
      { key: 'close', label: 'Reject referral', sub: 'We cannot help, or they went elsewhere', icon: 'x', onPick: () => open('close') },
    ] : []),
    { key: 'colour', label: 'Give them a colour', sub: 'Only you see it', icon: 'palette', onPick: () => window.dispatchEvent(new CustomEvent('keel:colour', { detail: applicant.id })) },
    { key: 'arrange', label: 'Arrange the cards', icon: 'layers', onPick: () => open('arrange') },
    { key: 'delete', label: remove.isPending ? 'Deleting…' : 'Delete', sub: 'Asks you first', icon: 'trash', danger: true, onPick: del },
  ];
  const more = <Menu label="More" name={`More for ${first}`} items={items} className="min-h-[50px] px-5 text-[16px]" />;
  const next = triage.next;
  const words = next && nextWords(applicant, next);

  return (
    <div ref={top} className="flex scroll-mt-[var(--land)] flex-col gap-5 [grid-area:first] lg:scroll-mt-20">
      {form ? (
        <section aria-label="What you picked" className="keel-rise relative px-4 pb-5 pt-5 sm:px-7 sm:pb-6">
          <PenBox />
          <div className="relative">
            {form === 'share' && <ShareClient applicant={applicant} onClose={close} />}
            {form === 'ice' && <IcePanel applicant={applicant} onClose={close} plain />}
            {form === 'close' && <ClosePanel applicant={applicant} onClose={close} plain />}
            {form === 'arrange' && arrange(close)}
          </div>
        </section>
      ) : lost ? <LostFirst applicant={applicant} activities={activities} more={more} />
        : iced ? <IceFirst applicant={applicant} more={more} />
        : next && words ? (
          <DoFirst title={words.heading} actions={next.kind === 'reply' && triage.reply ? <ReplyFirst applicant={applicant} triage={triage} more={more} /> : (
            <Beside>
              <button type="button" className={MAIN_BUTTON} onClick={() => (next.kind === 'ask' ? askForInfo(applicant.id) : goToCard(next.card))}>{words.button}</button>
              {more}
            </Beside>
          )}>
            {next.late && <span className="keel-late">Late. </span>}{words.line}
          </DoFirst>
        ) : (
          <DoFirst plain title={isHoused(applicant) ? 'Housed' : 'Nothing to do right now'} actions={more}>
            {isHoused(applicant) ? 'Nothing to do for them now' : 'Keel says here when something is due for them'}
          </DoFirst>
        )}
      <ProgressBar line={progressLineOf(triage, { iced, lost })} big />
    </div>
  );
}

/** On ice: until when and why, and the way back. */
function IceFirst({ applicant, more }: { applicant: Applicant; more: ReactNode }) {
  const ice = useSetIce();
  const { toast } = useToast();
  const first = applicant.full_name.split(' ')[0];
  return (
    <DoFirst plain title={`On ice${applicant.iced_until ? ` until ${shortDate(applicant.iced_until)}` : ''}`} actions={(
      <Beside>
        <Button busy={ice.isPending} className="keel-main min-h-[50px]" disabled={ice.isPending}
          onClick={() => ice.mutate({ applicant, on: false }, {
            onSuccess: () => toast(`${first} is back: next step is to check in today`, 'success'),
            onError: (e) => toast((e as Error).message, 'danger'),
          })}>
          Take {first} off ice
        </Button>
        {more}
      </Beside>
    )}>
      {[applicant.iced_reason, applicant.iced_until ? null : 'Until someone takes them off', applicant.iced_at ? `On ice since ${shortDate(applicant.iced_at)}` : null].filter(Boolean).join('. ')}
    </DoFirst>
  );
}

/** Closed: why, and Reopen, which puts them back where they were. */
function LostFirst({ applicant, activities, more }: { applicant: Applicant; activities: Activity[]; more: ReactNode }) {
  const reopen = useCloseReferral();
  const { toast } = useToast();
  const first = applicant.full_name.split(' ')[0];
  // their newest stage move (activities come newest first): its reason when it was a rejection or a move to Lost
  const last = activities.find((a) => a.kind === 'stage_change');
  const read = readCloseLine(last?.body);
  const to = reopenStage(read?.from ?? null, fromHousingOfficer(applicant));
  const go = () => reopen.mutate({ applicant, to, body: `Reopened: back to ${to}${read ? ` (was ${read.kind === 'rejected' ? 'rejected' : 'lost'}: ${read.reason})` : ''}` }, {
    onSuccess: () => toast(`${first} is back in the Pipeline`, 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  const at = last?.created_at ?? applicant.stage_changed_at;
  return (
    <DoFirst plain title={read?.kind === 'rejected' ? 'Referral rejected' : 'Lost'} actions={(
      <Beside>
        <Button busy={reopen.isPending} className="keel-main min-h-[50px]" disabled={reopen.isPending} onClick={go}>Reopen {first}</Button>
        {more}
      </Beside>
    )}>
      {[read?.reason, at ? shortDate(at) : null].filter(Boolean).join(', ')}
    </DoFirst>
  );
}

/** The facts someone looks up most, one to a line: beside the cards on a computer, above them on a phone. */
export function ClientFacts({ applicant }: { applicant: Applicant }) {
  const household = [
    applicant.adults ? `${applicant.adults} adult${applicant.adults > 1 ? 's' : ''}` : null,
    applicant.children ? `${applicant.children} child${applicant.children > 1 ? 'ren' : ''}` : null,
  ].filter(Boolean).join(', ');
  const next = applicant.next_call_at, due = !!next && next <= todayIso();
  const received = receivedWords(applicant).replace(/^Received:? /, '').replace(/ \(([^)]+)\)$/, ', $1');
  const link = 'inline-flex min-w-0 items-center gap-2 font-semibold text-[var(--action)] hover:underline [overflow-wrap:anywhere]';
  return (
    <section aria-label="About them" className="flex flex-col [grid-area:about]">
      <h2 className="m-0 pb-2 text-[20px] font-semibold leading-tight text-[var(--text)] max-[69.99rem]:sr-only">About them</h2>
      <PenRule />
      <dl className="m-0 flex flex-col">
        <Fact label="Phone">{applicant.phone ? <a href={`tel:${applicant.phone}`} className={`${link} tabular-nums`}><Icon name="phone" size={16} className="shrink-0" />{phoneShown(applicant.phone)}</a> : 'Not given'}</Fact>
        <Fact label="Email">{applicant.email ? <a href={`mailto:${applicant.email}`} className={link}><Icon name="mail" size={16} className="shrink-0" />{applicant.email}</a> : 'Not given'}</Fact>
        <Fact label="Council">{applicant.council || applicant.referring_borough || 'Not known'}</Fact>
        <Fact label="Received">{received.charAt(0).toUpperCase() + received.slice(1)}</Fact>
        <Fact label="Household">{household || 'Not known'}</Fact>
        <Fact label="Budget">{applicant.budget_pcm ? money(applicant.budget_pcm) : 'Not given'}</Fact>
        <Fact label="Next step">{next ? <span className={next < todayIso() ? 'keel-late' : due ? 'font-semibold' : ''}>{next < todayIso() ? 'Late: ' : ''}{applicant.next_step ? `${applicant.next_step}, ` : ''}{dayWord(next)}</span> : 'Not set'}</Fact>
        <AssignFact applicant={applicant} />
      </dl>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[43px] items-center justify-between gap-4 border-b border-[var(--line)] py-2 text-[15px] leading-snug">
      <dt className="shrink-0 text-[var(--quiet)]">{label}</dt>
      <dd className="m-0 flex min-w-0 justify-end text-right font-medium tabular-nums text-[var(--text)] [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** Who is looking after this client, and changing it. */
function AssignFact({ applicant }: { applicant: Applicant }) {
  const people = usePeople();
  const assign = useAssign();
  const { toast } = useToast();
  if (!people.ready || people.members.length === 0) return null;
  const change = (userId: string | null) => {
    const name = people.nameOf(userId);
    assign.mutate({ applicant, userId, name }, {
      onSuccess: () => toast(userId ? `Assigned to ${userId === people.meId ? 'you' : name}` : 'No longer assigned', 'success'),
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  return (
    <Fact label="Looked after by">
      <Help topic="assign" />
      <span className="relative inline-flex items-center">
        <select value={applicant.assigned_to ?? ''} onChange={(e) => change(e.target.value || null)} disabled={assign.isPending} aria-label="Looked after by"
          className="min-h-[36px] max-w-[210px] cursor-pointer appearance-none truncate bg-transparent pr-6 text-right font-semibold text-[var(--action)] pointer-coarse:min-h-[44px]">
          <option value="">Nobody yet</option>
          {people.members.map((m) => <option key={m.id} value={m.id}>{m.id === people.meId ? 'You' : people.nameOf(m.id)}</option>)}
        </select>
        <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-0 text-[var(--action)]" />
      </span>
    </Fact>
  );
}
