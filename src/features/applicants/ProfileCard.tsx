import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { useCouncilSchemes, useMatchOptions, useProperties, useUpdateTriage } from '../../lib/hooks';
import { openCard, useFold } from '../../lib/collapse';
import { clientFold } from '../../lib/clientLayout';
import { matchingGaps, profileOf, RATE_TYPE_WORDS, SAR_REASON_WORDS, sarSuggestion } from '../../lib/clientProfile';
import type { Known, Source } from '../../lib/clientProfile';
import { sizeWords } from '../../lib/lha';
import { money } from '../../lib/format';
import { HOUSEHOLD_LABEL } from '../../lib/tiering';
import { sharedRateExempt } from '../../lib/search';
import type { Applicant } from '../../lib/types';
import { askForInfo } from './AskInfo';

const SOURCE_WORDS: Record<Source, string> = { recorded: 'recorded', read: 'read from their message', 'worked out': 'worked out', 'not known': 'not known' };

/** Everything known or worked out about a client, and where they can be placed: the client's profile. */
export function ProfileCard({ applicant: a }: { applicant: Applicant }) {
  const { data: properties = [] } = useProperties();
  const { schemes } = useCouncilSchemes();
  const rules = useMatchOptions();
  const triage = useUpdateTriage();
  const { toast } = useToast();
  const fold = useFold(clientFold('profile'), false);
  const p = useMemo(() => profileOf(a, { properties, schemes, rules }), [a, properties, schemes, rules]);
  const gaps = useMemo(() => matchingGaps(a), [a]);
  const sar = useMemo(() => sarSuggestion(a), [a]);
  const toDetails = () => {
    openCard(clientFold('details'));
    setTimeout(() => document.getElementById('details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const fillIn = () => {
    const patch = Object.assign({}, ...p.sureAnswers.map((s) => s.patch)) as Partial<Applicant>;
    const note = `Filled in from their notes: ${p.sureAnswers.map((s) => `${s.field} ${s.value}`).join(', ')}`;
    triage.mutate({ applicant: a, patch, note }, {
      onSuccess: () => toast(note, 'success'),
      onError: (e) => toast(`Could not save: ${(e as Error).message}`, 'danger'),
    });
  };
  const fit = p.places.reduce((s, x) => s + x.fits, 0);
  const sub = [
    p.household.value ? HOUSEHOLD_LABEL[p.household.value] : null,
    p.size.value ? `${sizeWords(p.size.value)} rate` : null,
    fit ? `${fit} ${fit === 1 ? 'home fits' : 'homes fit'}` : null,
    gaps.length ? `${gaps.length} needed for matching` : p.toAsk.length ? `${p.toAsk.length} to ask` : null,
  ].filter(Boolean).join(', ');

  return (
    <Card>
      <CardHeader title="Profile" sub={sub || undefined} help="profile" open={fold.open} onToggle={fold.toggle}
        badge={{ count: (gaps.length || p.toAsk.length) + (p.householdCheck ? 1 : 0) + (sar ? 1 : 0), what: 'to ask or check' }} />
      {fold.open && (
        <div className="flex flex-col gap-4 px-4 pb-4 pt-2 sm:px-5">
          <p className="m-0 text-[15px] leading-relaxed text-[var(--text)]">{p.summary}</p>

          {sar && (
            <div className="keel-note flex flex-wrap items-center gap-2 text-[14px]">
              <Icon name="alert" size={15} />
              <span className="min-w-0 flex-1 basis-[220px]">May be exempt from the shared rate: {sar.why.toLowerCase()}. Exempt, they are paid the 1 bed rate, so studios and 1 beds fit.</span>
              <Button busy={triage.isPending} className="min-h-0 px-3 py-1.5 text-[13px]" disabled={triage.isPending}
                onClick={() => triage.mutate({ applicant: a, patch: { sar_exempt: true, sar_exempt_reason: sar.reason }, note: `Exempt from the shared rate: ${SAR_REASON_WORDS[sar.reason].toLowerCase()}` }, {
                  onSuccess: () => toast('Marked exempt from the shared rate', 'success'),
                  onError: (e) => toast(`Could not save: ${(e as Error).message}`, 'danger'),
                })}>Mark exempt</Button>
            </div>
          )}

          {p.householdCheck && (
            <div className="keel-note flex flex-wrap items-center gap-2 text-[14px]">
              <Icon name="alert" size={15} />
              <span className="min-w-0 flex-1 basis-[220px]">{p.householdCheck}. Matching uses what is recorded until it is changed.</span>
              <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={toDetails}>Check Client details</Button>
            </div>
          )}

          {gaps.length > 0 && (
            <div className="keel-note flex flex-wrap items-center gap-2 text-[14px]">
              <Icon name="alert" size={15} />
              <span className="min-w-0 flex-1 basis-[220px]">Needed for matching: {gaps.join(', ')}. Until then matches are a best guess.</span>
              <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => askForInfo(a.id)}><Icon name="chat" size={14} />Ask {a.full_name.split(' ')[0]}</Button>
              <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={toDetails}>Fill in Client details</Button>
            </div>
          )}

          {p.sureAnswers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[14px] text-[var(--text)]">
              <Icon name="file" size={15} />
              <span className="min-w-0 flex-1 basis-[220px]">Read from their notes, please check: {p.sureAnswers.map((s) => `${s.field.toLowerCase()} ${s.value.toLowerCase()}`).join(', ')}.</span>
              <Button busy={triage.isPending} className="min-h-0 px-3 py-1.5 text-[13px]" disabled={triage.isPending} onClick={fillIn}>Fill {p.sureAnswers.length === 1 ? 'it' : 'them'} in</Button>
            </div>
          )}

          <dl className="m-0 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <Fact label="Household" known={p.household} value={p.household.value ? HOUSEHOLD_LABEL[p.household.value] : null} />
            <Fact label="Age" known={p.age} value={p.age.value != null ? `${p.age.value}` : p.ageBand.value ? (p.ageBand.value === 'under_35' ? 'Under 35' : '35 or over') : null}
              extra={p.age.value != null ? (p.age.value < 35 ? 'under 35' : '35 or over') : undefined} />
            <Fact label="Paid at" known={p.size} value={p.size.value ? `The ${sizeWords(p.size.value)} rate` : null}
              extra={p.rateType.value ? RATE_TYPE_WORDS[p.rateType.value] : p.size.why} />
            <Fact label="Benefits" known={{ value: 1, how: 'recorded' }} hideSource
              value={[p.benefits.uc ? 'UC' : p.benefits.uc === false ? 'Not on UC' : 'UC not known', p.benefits.pip ? 'PIP' : null, p.benefits.lcwra ? 'LCWRA' : null,
                p.benefits.working ? 'working' : null, p.benefits.rentCap == null ? null : p.benefits.capLimit != null ? 'on UC alone' : p.benefits.capFollowsLha ? 'on UC alone, so up to their LHA' : `on UC alone, so up to ${money(p.benefits.rentCap)}`,
                p.benefits.cap === 'capped' ? (p.benefits.capLimit != null ? `benefit cap applies, so rent up to ${money(p.benefits.capLimit)}, or their LHA where that is lower` : 'benefit cap applies') : p.benefits.cap === 'exempt' ? `exempt from the benefit cap${p.benefits.capWhy ? ` (${p.benefits.capWhy})` : ''}` : p.benefits.cap === 'not_capped' ? 'not capped' : null].filter(Boolean).join(', ')} />
            <Fact label="Wants" known={{ value: 1, how: 'read' }} hideSource
              value={[p.wants.beds, p.wants.areas.length ? p.wants.areas.slice(0, 4).join(', ') : p.wants.anywhere ? 'anywhere' : null,
                p.wants.selfContained ? 'nothing shared' : null, p.wants.stepFree ? 'step-free' : null].filter(Boolean).join(', ') || null} />
            <Fact label="Council" known={{ value: 1, how: 'recorded' }} hideSource
              value={[p.council.name ?? 'Not known', p.council.route === 'housing officer' ? 'via a housing officer' : null].filter(Boolean).join(', ')}
              extra={p.council.incentive ?? undefined} />
          </dl>

          {p.exemptions.length > 0 && p.ageBand.value !== '35_plus' && !sharedRateExempt(a) && a.sar_exempt == null && !sar && (
            <p className="keel-due m-0 text-[13px]">
              May be exempt from the shared rate: {p.exemptions.join('; ')}. Check before relying on it.
            </p>
          )}

          <Block title="Where to place them">
            {p.places.length === 0 ? (
              <p className="m-0 text-[14px] text-[var(--quiet)]">No LHA area to suggest yet: add where they can live, or properties in their areas.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {p.places.map((x) => (
                  <li key={x.brma} className="flex flex-wrap items-baseline gap-x-2 text-[14px]">
                    <span className="font-medium text-[var(--text)]">{x.focus ? '★ ' : ''}{x.brma}</span>
                    {x.rate != null && (
                      <span className="tabular-nums text-[13px] text-[var(--quiet)]">LHA {money(x.rate)}{p.benefits.capLimit !== null && x.rate > p.benefits.capLimit && `, capped at ${money(p.benefits.capLimit)}`}</span>
                    )}
                    <span className={x.fits ? 'text-[var(--good)]' : 'text-[var(--quiet)]'}>
                      {x.fits ? `${x.fits} ${x.fits === 1 ? 'property fits' : 'properties fit'}` : 'nothing in stock fits yet'}
                    </span>
                    {x.best && <span className="min-w-0 text-[13px] text-[var(--quiet)]">cheapest {x.best.address.split(',')[0]} at {money(x.best.rent)}</span>}
                    {x.unsure > 0 && <span className="keel-due text-[13px]">{x.unsure === x.fits ? (x.fits === 1 ? 'its LHA area is not certain' : 'their LHA areas are not certain') : `${x.unsure} with an LHA area not certain`}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Block>

          {p.toAsk.length > 0 && (
            <Block title="Ask next">
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {p.toAsk.map((q) => (
                  <li key={q.what} className="text-[14px] text-[var(--text)]">
                    <Icon name="chat" size={13} className="mr-1.5 inline text-[var(--quiet)]" />{q.what}<span className="text-[var(--quiet)]">: {q.why}</span>
                  </li>
                ))}
              </ul>
              {gaps.length === 0 && <Button className="mt-2 min-h-0 px-3 py-1.5 text-[13px]" onClick={() => askForInfo(a.id)}><Icon name="chat" size={14} />Ask {a.full_name.split(' ')[0]}</Button>}
            </Block>
          )}
        </div>
      )}
    </Card>
  );
}

function Fact<T>({ label, known, value, extra, hideSource = false }: { label: string; known: Known<T>; value: string | null; extra?: string; hideSource?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-[12px] font-semibold text-[var(--quiet)]">{label}</dt>
      <dd className="m-0 text-[15px] text-[var(--text)]">
        {value ?? <span className="text-[var(--quiet)]">Not known</span>}
        {extra && <span className="text-[13px] text-[var(--quiet)]">, {extra}</span>}
        {!hideSource && value && known.how !== 'recorded' && (
          <span className="text-[12px] text-[var(--quiet)]" title={known.why}> ({SOURCE_WORDS[known.how]}{known.why ? `: ${known.why}` : ''})</span>
        )}
      </dd>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="text-[13px] font-semibold text-[var(--quiet)]">{title}</div>
      {children}
    </div>
  );
}
