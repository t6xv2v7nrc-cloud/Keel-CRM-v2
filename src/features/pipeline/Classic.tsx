import { Fragment, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { usePeople, useProviders, useRequests, useSettings } from '../../lib/hooks';
import { CHANNEL_LABEL } from '../../lib/contacts';
import type { LastContact } from '../../lib/contacts';
import { NeedsBadge } from '../applicants/AskInfo';
import { Card, Help, IceBadge, Icon, NewBadge, UrgentChip, useShowMore } from '../../components/ui';
import { StarButton } from './Star';
import { ColourAvatar, ColourLegend, ShadeSelect } from './Colour';
import { colourHex, coloursInUse, shadeColour, shadeFor, shadingOf } from '../../lib/clientColours';
import { useStageChange } from '../applicants/StageAsk';
import { stageAgeWords } from '../../lib/stageRules';
import type { lostReasons } from '../../lib/stageRules';
import { OutreachChip } from './Outreach';
import { outreachOf } from '../../lib/outreach';
import { activeSettings } from '../../lib/settings';
import { callState, dayLabel, dayWord, todayIso } from '../../lib/calls';
import type { CallState, lastCallMap } from '../../lib/calls';
import { readNotes } from '../../lib/readNotes';
import type { ApplicantStage } from '../../types/extraction';
import type { Applicant, Deal, ProviderRequest } from '../../lib/types';
import { RequestChip } from '../requests/RequestSheet';
import { DealChip, StuckChip } from '../progress/Progress';
import { clockTime, money, shortDate, timeAgo } from '../../lib/format';
import { URGENCY_LABEL } from '../../lib/tiering';
import {
  areaOf, benefitsOf, councilOf, effectiveTier, hasOfficer, householdOf, isFresh, isIced, isUrgent, officerName, officerOrg, previewText, receivedAt, receivedWords, referralAgeDays,
  sortApplicants, starredFirst,
} from '../../lib/search';
import type { PipelineFilters, SortKey } from '../../lib/search';
import { PriorityChip } from '../triage/Triage';
import { ProgressBar } from '../triage/ProgressBar';
import type { useTriageInputs } from '../triage/useTriage';
import { progressLineOf } from '../../lib/progressLine';
import { heatOf, triageOf } from '../../lib/triage';
import type { Triage } from '../../lib/triage';
import { PICKABLE_STAGES, SORT_OPTIONS, STAGE_LABEL } from './words';

const TYPE_SHORT: Record<string, string> = { single: 'Single', couple: 'Couple', family: 'Family', other: 'Other' };

/** What the page hands over: the clients the search and filters leave, and what it already knows about them. */
export interface ClassicProps {
  applicants: Applicant[];
  /** after the search and every filter but the colour, which the legend needs the counts of */
  scoped: Applicant[];
  /** scoped, with the colour filter */
  shown: Applicant[];
  terms: string[];
  filters: PipelineFilters;
  update: (patch: Partial<PipelineFilters>) => void;
  setFilters: (f: (now: PipelineFilters) => PipelineFilters) => void;
  clearAll: () => void;
  pills: Array<{ label: string; remove: (f: PipelineFilters) => PipelineFilters }>;
  scopeCount: number;
  scopeLabel: string;
  /** how many more the search finds at other stages */
  elsewhere: number;
  starred: Set<string>;
  starredCount: number;
  sort: { key: SortKey; dir: 1 | -1 };
  setSort: (s: { key: SortKey; dir: 1 | -1 } | ((now: { key: SortKey; dir: 1 | -1 }) => { key: SortKey; dir: 1 | -1 })) => void;
  contacts: Map<string, LastContact>;
  last: ReturnType<typeof lastCallMap>;
  triaged: Map<string, Triage>;
  tx: ReturnType<typeof useTriageInputs>;
  progressOf: (a: Applicant) => { stuck: number | null; lead: Deal | null; any: boolean };
  lostWhy: ReturnType<typeof lostReasons>;
}

/** The Pipeline as a list, one row a client: exactly as it was before the buckets (moved here 31 December 2026). */
export function Classic({
  applicants, scoped, shown, terms, filters, update, setFilters, clearAll, pills, scopeCount, scopeLabel, elsewhere, starred, starredCount, sort, setSort,
  contacts, last, triaged, tx, progressOf, lostWhy,
}: ClassicProps) {
  const { requests } = useRequests();
  const { providers } = useProviders();
  // each client's latest request still waiting on a provider
  const openRequestOf = useMemo(() => {
    const m = new Map<string, ProviderRequest>();
    for (const r of requests) if (r.status === 'sent') for (const id of r.client_ids) if (!m.has(id)) m.set(id, r);
    return m;
  }, [requests]);
  const people = usePeople();
  // Their progress line, for the rows on screen: housed, paused and lost clients have one too (no matching is done for them)
  const lineOf = useMemo(() => {
    const byClient = new Map<string, typeof tx.deals>();
    for (const d of tx.deals) byClient.set(d.applicant_id, [...(byClient.get(d.applicant_id) ?? []), d]);
    return (a: Applicant) => {
      try {
        return progressLineOf(triaged.get(a.id) ?? triageOf(a, { ...tx, deals: byClient.get(a.id) ?? [] }), { iced: isIced(a), lost: a.stage === 'lost' });
      } catch { return null; }
    };
  }, [triaged, tx.deals]); // eslint-disable-line react-hooks/exhaustive-deps

  // How many form answers a client's own notes could fill in. Read only for the rows on screen, as they are drawn:
  // reading all 500 clients' notes before showing anything is what froze the page on a phone.
  const fromNotes = useMemo(() => {
    const kept = new Map<string, number>();
    return (a: Applicant) => {
      let n = kept.get(a.id);
      if (n === undefined) {
        try {
          const r = readNotes(a);
          n = r.suggestions.filter((s) => s.confidence >= 0.55).length + r.flags.filter((f) => f.fix).length;
        } catch (e) {
          console.error(`Keel: could not read the notes of client ${a.id}`, e);
          n = 0; // one odd record only loses its chip, never the list
        }
        kept.set(a.id, n);
      }
      return n;
    };
  }, [applicants]);
  const stageChange = useStageChange();
  const { settings } = useSettings();
  // this person's colours, and how the rows are shaded
  const colours = settings.clientColours;
  const shading = shadingOf(settings.pipelineShading);

  const { key: sortKey, dir } = sort;
  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  // the colours in use among them (before the colour filter, so every colour stays tappable)
  const inUse = useMemo(() => coloursInUse(colours, scoped.map((a) => a.id), settings.colourNames), [scoped, colours, settings.colourNames]);
  const rows = useMemo(() => starredFirst(sortApplicants(shown,
    sortKey, dir, (a) => contacts.get(a.id)?.at ?? null, (a) => { const t = triaged.get(a.id); return t ? heatOf(t) : null; }), starred),
  [shown, sortKey, dir, contacts, starred, triaged]);
  const starredShown = rows.filter((a) => starred.has(a.id)).length;
  // the first rows straight away, the rest as you scroll: a long list still opens quickly
  const more = useShowMore(rows.length, 40, 60);

  return (
    <>
      {/* Result summary */}
      <div className="flex flex-wrap items-center gap-2 text-[13px]" aria-live="polite">
        <span className="text-[var(--ink-muted)]">
          Showing <strong className="text-[var(--ink)]">{rows.length}</strong> of {scopeCount} {scopeLabel}
        </span>
        {starredCount > 0 && !filters.starred && (
          <button type="button" onClick={() => update({ starred: true })} className="inline-flex items-center gap-1 text-[var(--link)] hover:underline">
            <Icon name="star" size={13} filled className="text-[var(--accent)]" />{starredCount} starred
          </button>
        )}
        {elsewhere > 0 && (
          <button type="button" onClick={() => update({ stage: 'all' })} className="text-[var(--link)] hover:underline">
            {elsewhere} more in other stages
          </button>
        )}
        {pills.map((p) => (
          <button
            key={p.label}
            onClick={() => setFilters(p.remove)}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-[var(--accent-ink)] hover:bg-[var(--surface)]"
            aria-label={`Remove filter ${p.label}`}
          >
            {p.label} <Icon name="x" size={12} />
          </button>
        ))}
        {pills.length > 0 && (
          <button onClick={clearAll} className="text-[var(--link)] hover:underline">Clear all</button>
        )}
        <span className="ml-auto inline-flex flex-wrap items-center gap-x-3 gap-y-2">
        <ShadeSelect />
        <label className="inline-flex items-center gap-1.5 text-[var(--ink-muted)]">
          Sort by
          <select value={sortKey} onChange={(e) => setSort({ key: e.target.value as SortKey, dir: 1 })} aria-label="Sort by"
            className="h-8 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-1.5 text-[13px] text-[var(--ink)]">
            {SORT_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <button type="button" onClick={() => setSort((x) => ({ ...x, dir: x.dir === 1 ? -1 : 1 }))}
            aria-label={dir === 1 ? 'Reverse the order' : 'Back to the usual order'} title={dir === 1 ? 'Reverse the order' : 'Back to the usual order'}
            className="grid h-8 w-8 place-items-center rounded-md border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]">
            {dir === 1 ? '↓' : '↑'}
          </button>
        </label>
        </span>
      </div>

      <ColourLegend colours={inUse} active={filters.colour} onPick={(colour) => update({ colour })} />

      <Card className="overflow-hidden">
        {/* Column names on wide screens; the blocks stack on narrower ones, so there is never any sideways scrolling */}
        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1fr)_150px] gap-x-5 bg-[var(--surface-2)] px-5 py-2 text-[13px] text-[var(--ink-muted)] xl:grid">
          <SortLabel k="name" sortKey={sortKey} dir={dir} onSort={toggleSort}>Client</SortLabel>
          <SortLabel k="area" sortKey={sortKey} dir={dir} onSort={toggleSort}>Looking for</SortLabel>
          <span className="inline-flex items-center gap-1.5">
            <SortLabel k="officer" sortKey={sortKey} dir={dir} onSort={toggleSort}>Housing officer</SortLabel> and next step <Help topic="pipelineCalls" />
          </span>
          <SortLabel k="stage" sortKey={sortKey} dir={dir} onSort={toggleSort}>Stage</SortLabel>
        </div>
        <ul className="m-0 list-none p-0">
          {rows.slice(0, more.limit).map((a, i) => {
            const preview = terms.length ? previewText(a, terms) : '';
            const household = householdOf(a);
            const benefits = benefitsOf(a);
            const pr = progressOf(a);
            const req = openRequestOf.get(a.id);
            const needs = [household ? TYPE_SHORT[household] : null, a.budget_pcm ? `${money(a.budget_pcm)} budget` : null].filter(Boolean).join(' · ');
            // a label above the starred clients, and above everyone else once they end
            const label = starredShown > 0 && starredShown < rows.length && (i === 0 || i === starredShown)
              ? (i === 0 ? `Starred (${starredShown})` : 'Everyone else') : null;
            const outreach = outreachOf(a, activeSettings().outreach.noReplyDays);
            const found = fromNotes(a);
            // their colour as a bar down the left; how hot or how new as a solid strip down the right
            const t = triaged.get(a.id);
            // the tier and the two most pressing of these are pills; what is left over is said in words under the name
            const flags = [isUrgent(a) && 'urgent', t?.priority === 'hot' && 'hot', isIced(a) && 'ice', isFresh(a) && 'new'].filter(Boolean) as Array<'urgent' | 'hot' | 'ice' | 'new'>;
            const pilled = flags.slice(0, 2), inWords = flags.slice(2);
            const chips = pr.stuck !== null || (pr.lead && pr.lead.status !== 'sent') || req || found > 0 || a.assigned_to || inWords.length > 0
              || (outreach && outreach.status !== 'sent' && outreach.status !== 'replied');
            const line = lineOf(a);
            const hex = colourHex(colours[a.id]);
            const shade = shadeColour(shadeFor(shading, shading === 'age'
              ? { ageDays: referralAgeDays(a), staleDays: settings.staleReferralDays }
              : { priority: t?.priority ?? null, score: t?.score ?? null, late: t?.late }));
            return (
              <Fragment key={a.id}>
                {label && (
                  <li className="flex items-center gap-1.5 border-t border-[var(--line)] bg-[var(--surface-2)] px-5 py-1.5 text-[12px] font-semibold text-[var(--ink-muted)] first:border-t-0 xl:first:border-t">
                    {i === 0 && <Icon name="star" size={12} filled className="text-[var(--accent)]" />}{label}
                  </li>
                )}
              <li style={{ boxShadow: [hex && `inset 4px 0 0 ${hex}`, shade && `inset -4px 0 0 ${shade}`].filter(Boolean).join(', ') || undefined }}
                className="grid gap-x-5 gap-y-2.5 border-t border-[var(--line)] px-4 py-3.5 first:border-t-0 hover:bg-[var(--surface-2)] sm:px-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1fr)_150px] xl:first:border-t">
                {/* Who: the star sits at the end on a phone (top right of the card), before the name on a wide screen */}
                <div className="flex min-w-0 items-start gap-3">
                  <StarButton applicant={a} className="order-last -mr-1 -mt-1 xl:order-first xl:-ml-2 xl:mr-0" />
                  <ColourAvatar applicant={a} size={34} accent={effectiveTier(a) === 1} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link to={`/applicants/${a.id}`} className="text-left text-[15px] font-semibold text-[var(--ink)] hover:underline">
                        <Highlight text={a.full_name} terms={terms} />
                      </Link>
                      <NeedsBadge applicant={a} contact={contacts.get(a.id)} />
                      {pilled.map((k) => (k === 'urgent' ? <UrgentChip key={k} reason={URGENCY_LABEL[a.urgency ?? '']} />
                        : k === 'ice' ? <IceBadge key={k} until={a.iced_until ? shortDate(a.iced_until) : null} />
                          : k === 'new' ? <NewBadge key={k} /> : null))}
                      {t && t.priority !== 'cool' && !inWords.includes('hot') && <PriorityChip priority={t.priority} score={t.score} title={t.next ? `Do next: ${t.next.words}` : undefined} />}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1" title={`${shortDate(receivedAt(a))}, ${clockTime(receivedAt(a))}`}>
                        <Icon name="inbox" size={13} className="shrink-0" />{receivedWords(a)}
                      </span>
                      {a.phone && <a href={`tel:${a.phone}`} className="tabular-nums hover:text-[var(--link)]">{a.phone}</a>}
                    </div>
                    {chips && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[var(--ink)]">
                        {inWords.map((k) => <span key={k}>{k === 'hot' ? `Hot ${t?.score ?? ''}` : k === 'ice' ? `On ice${a.iced_until ? ` until ${shortDate(a.iced_until)}` : ''}` : 'New'}</span>)}
                        {pr.stuck !== null && <StuckChip days={pr.stuck} />}
                        {pr.lead && pr.lead.status !== 'sent' && <span title={pr.lead.address}><DealChip deal={pr.lead} /></span>}
                        {req && <RequestChip request={req} providers={providers} />}
                        <OutreachChip applicant={a} />
                        {found > 0 && (
                          <Link to={`/applicants/${a.id}#details`} title="Answers Keel read from their notes. Nobody has confirmed them yet"
                            className="keel-ask relative text-[var(--link)] hover:underline">
                            {found} read from notes, to check
                          </Link>
                        )}
                        {a.assigned_to && (
                          <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                            <Icon name="user" size={13} />{people.whoOf(a.assigned_to) === 'you' ? 'You' : people.nameOf(a.assigned_to)}
                          </span>
                        )}
                      </div>
                    )}
                    {preview && (
                      <div className="mt-1 truncate text-[13px] text-[var(--ink-muted)]" title={a.notes || a.requirements || ''}>
                        <Highlight text={preview} terms={terms} />
                      </div>
                    )}
                  </div>
                </div>

                {/* How far they have got: under their name on a phone, along the foot of the row on a wider screen */}
                {line && <ProgressBar line={line} className="pl-[46px] md:order-last md:col-span-full md:pl-0 xl:pl-[82px]" />}

                {/* Looking for */}
                <div className="min-w-0 pl-[46px] text-[14px] md:pl-0">
                  <div className="text-[var(--ink)]">
                    {[needs, benefits.map((b) => b.label).join(', ')].filter(Boolean).join(' · ') || <span className="text-[var(--ink-muted)]">Type and benefits not known</span>}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[13px] text-[var(--ink-muted)]" title={areaOf(a) || undefined}>
                    {areaOf(a) || 'Area not given'}
                  </div>
                </div>

                {/* Housing officer and next step */}
                <div className="flex min-w-0 flex-col gap-1 pl-[46px] text-[14px] xl:pl-0">
                  {hasOfficer(a) ? (
                    <div className="min-w-0" title={[a.officer_name, a.officer_email, a.officer_phone].filter(Boolean).join('\n')}>
                      <div className="flex items-center gap-1.5 truncate text-[var(--ink)]">
                        <Icon name="user" size={13} className="shrink-0 text-[var(--ink-muted)]" />
                        <span className="truncate">{officerName(a) ?? a.officer_email ?? a.officer_phone}</span>
                        {officerOrg(a) && <span className="truncate text-[13px] text-[var(--ink-muted)]">{officerOrg(a)}</span>}
                      </div>
                      {councilOf(a) && councilOf(a) !== officerOrg(a) && (
                        <div className="truncate pl-[19px] text-[12px] text-[var(--ink-muted)]">Client's council: {councilOf(a)}</div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[13px] text-[var(--ink-muted)]">No housing officer</div>
                  )}
                  <CallCell state={callState(a, last.get(a.id))} contact={contacts.get(a.id) ?? null} />
                </div>

                {/* Stage */}
                <div className="pl-[46px] md:col-span-2 xl:col-span-1 xl:pl-0">
                  <select
                    value={a.stage}
                    onChange={(e) => stageChange.change(a, e.target.value as ApplicantStage)}
                    aria-label={`Stage for ${a.full_name}`}
                    className="min-h-[36px] w-full max-w-[220px] rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[13px] text-[var(--ink)] xl:max-w-none"
                  >
                    {(PICKABLE_STAGES.includes(a.stage) ? PICKABLE_STAGES : [...PICKABLE_STAGES, a.stage]).map((s) => (
                      <option key={s} value={s}>{STAGE_LABEL[s]}</option>
                    ))}
                  </select>
                  <div className="mt-1 text-[12px] text-[var(--ink-muted)]">
                    {a.stage === 'lost' ? lostWhy.get(a.id)?.words ?? stageAgeWords(a) : stageAgeWords(a)}
                  </div>
                </div>
              </li>
              </Fragment>
            );
          })}
          {more.more && (
            <li ref={more.ref} className="border-t border-[var(--line)] px-5 py-4 text-center text-[13px] text-[var(--ink-muted)]">
              Showing {more.limit} of {rows.length}.{' '}
              <button type="button" onClick={more.showAll} className="font-medium text-[var(--link)] hover:underline">Show all {rows.length}</button>
            </li>
          )}
          {rows.length === 0 && (
            <li className="px-5 py-10 text-center text-[var(--ink-muted)]">
              {filters.starred && starredCount === 0 ? 'No starred clients yet. Tap the star on any client to pin them here.' : 'No clients match this search.'}{' '}
              {pills.length > 0 && <button onClick={clearAll} className="text-[var(--link)] hover:underline">Clear all filters</button>}
            </li>
          )}
        </ul>
      </Card>
    </>
  );
}

function SortLabel({ k, sortKey, dir, onSort, children }: {
  k: SortKey; sortKey: SortKey; dir: 1 | -1; onSort: (k: SortKey) => void; children: React.ReactNode;
}) {
  const active = k === sortKey;
  return (
    <button type="button" onClick={() => onSort(k)} aria-sort={active ? (dir === 1 ? 'ascending' : 'descending') : 'none'}
      className={`inline-flex items-center gap-1 self-start font-medium hover:text-[var(--ink)] ${active ? 'text-[var(--ink)]' : ''}`}>
      {children}
      {active && <span aria-hidden>{dir === 1 ? '↑' : '↓'}</span>}
    </button>
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Marks the searched words inside a piece of text. */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const words = [...new Set(terms.flatMap((t) => t.split(' ')))].filter((w) => w.length > 1);
  if (words.length === 0) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.map(escapeRe).join('|')})`, 'ig'));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? <mark key={i} className="rounded-sm bg-[var(--accent-soft)] px-0.5 text-[var(--ink)]">{p}</mark> : p,
      )}
    </>
  );
}

/** When the next step is due, and the last call if there was one, for a pipeline row. Quiet on purpose: new clients show nothing. */
function CallCell({ state, contact }: { state: CallState; contact: LastContact | null }) {
  const today = todayIso();
  const next = state.kind === 'due' || state.kind === 'scheduled' ? state.date : null;
  const dueNow = state.kind === 'due' || (state.kind === 'first' && state.date <= today);
  return (
    <div className="flex min-w-[130px] flex-col gap-0.5 text-[13px]">
      {next ? (
        <span className={`inline-flex items-center gap-1 ${dueNow ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--ink)]'}`}>
          <Icon name="calendar" size={13} /> {next < today ? `Overdue, ${dayWord(next)}` : dayLabel(next)}
        </span>
      ) : null}
      <span className="truncate text-[var(--ink-muted)]" title={contact ? contact.text : undefined}>
        {contact ? `Last contact ${timeAgo(contact.at)} (${CHANNEL_LABEL[contact.channel]})` : 'Not contacted yet'}
      </span>
    </div>
  );
}
