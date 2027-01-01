import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon, Menu, FreshWord, UrgentChip, WordSelect, useToast } from '../../components/ui';
import type { MenuItem } from '../../components/ui';
import { PROPERTY_STATUS_LABEL, sentKey, useProviders, useSetPropertyProvider, useSetPropertyReady } from '../../lib/hooks';
import type { SentOnWhatsApp } from '../../lib/hooks';
import { isLocalProperty } from '../../lib/localProperties';
import type { Deal, Property } from '../../lib/types';
import { bestFew, brief } from '../../lib/propertyMatch';
import type { Strength } from '../../lib/propertyMatch';
import { aboutTheHome, overTheirLha } from '../../lib/matchRules';
import type { RuledMatch } from '../../lib/matchRules';
import { FitBadge, GapsNote, IncomeTag, ProspectTag, ProspectWhy, RuleWarnings } from './MatchBits';
import { Backups, sizeNote, StopChips } from './Backups';
import { isGoing } from '../../lib/progress';
import { chanceWords, gapsOf } from '../../lib/prospects';
import type { Prospect, ProspectContext } from '../../lib/prospects';
import { LandlordShareLink, ROW_LINK } from './ShareLinks';
import { activeSettings } from '../../lib/settings';
import { areaDoubt, rentShown } from '../../lib/lha';
import { LhaChip, LhaLine } from './Lha';
import { SentTag, WhatsAppLink } from './WhatsApp';
import { DealChip } from '../progress/Progress';
import { openRequest } from '../requests/RequestSheet';
import { TasksFor } from '../tasks/Tasks';
import { lookOf } from '../../lib/providerColours';
import { ProviderDot, ProviderTag } from './ProviderTag';
import { NeedsBadge } from '../applicants/AskInfo';
import { providerFor } from '../../lib/requests';
import { isFresh, isStaleReferral, isUrgent, receivedAt, referralAgeDays } from '../../lib/search';
import { tierLabel } from '../../lib/tiering';
import { asSentences, dayWords, money, shortDate } from '../../lib/format';
import { EditProperty } from './EditProperty';
import { FlagWords, HoldBack, PropertyChecks } from './Checks';
import { HomePhoto } from './HomePhoto';
import { checksFor } from '../../lib/propertyChecks';

const isAvailable = (p: Property) => p.status === 'void' || p.status === 'under_offer';
const firstOf = (name: string) => name.split(' ')[0];

/** Across the top of a home held back by hand: why, since when, and the way to let it go again. */
function NotReadyBanner({ p }: { p: Property }) {
  const note = p.not_ready_note?.trim();
  const setReady = useSetPropertyReady();
  const { toast } = useToast();
  return (
    <div className="keel-note flex flex-wrap items-center gap-x-4 gap-y-2 text-[14.5px]" role="note">
      <span className="min-w-0 flex-1 basis-[240px]">
        <strong className="font-semibold">Not ready{note ? `: ${note}` : ''}.</strong> Since {shortDate(p.not_ready_at!)}. It is not sent to clients, officers or the Mailer until you mark it ready.
      </span>
      <Button busy={setReady.isPending} disabled={setReady.isPending} className="min-h-0 px-3 py-1.5 text-[14px]"
        onClick={() => setReady.mutate({ p, ready: true, note: '' }, { onSuccess: () => toast('Marked ready to send', 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>Mark ready</Button>
    </div>
  );
}

/** One home: its photo, rent and where it stands, one button and More, then the best few clients it suits. */
export function PropertyCard({ p, scored, heldBack, ctx, deals, names, sent, openRequests, isNew, folded, onFold, selected, onToggle, onStatus, onDelete }: {
  p: Property; scored: Array<{ item: RuledMatch; prospect: Prospect }>; heldBack: (p: Property) => RuledMatch[]; ctx: ProspectContext; deals: Deal[]; names: Map<string, string>; sent: Map<string, SentOnWhatsApp>; openRequests: number; isNew: boolean;
  folded: boolean; onFold: () => void; selected: boolean;
  onToggle: () => void; onStatus: (s: Property['status']) => void; onDelete: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<'details' | 'photos' | null>(null);
  const [holding, setHolding] = useState(false);
  const [tasking, setTasking] = useState(false);
  const matches = scored.map((x) => x.item);
  // recommended only from the clients it fits: over their LHA (shown with Show over LHA) waits under Show all
  const fits = matches.filter((m) => !overTheirLha(m));
  const over = matches.length - fits.length;
  const prospectOf = new Map(scored.map((x) => [x.item.applicant.id, x.prospect]));
  const top = scored.find((x) => !overTheirLha(x.item));
  // the best few, and the best bet with them when it is not already one of them
  const few = bestFew(fits, (m) => m.strength);
  const best = top && !few.includes(top.item) ? [top.item, ...few] : few;
  const shown = showAll ? matches : best;
  const hidden = matches.length - best.length;
  const counts = [...(['strong', 'good', 'possible'] as const)
    .map((st: Strength) => [st, fits.filter((m) => m.strength === st).length] as const)
    .filter(([, c]) => c > 0)
    .map(([st, c]) => `${c} ${st}`), ...(over ? [`${over} over their LHA`] : [])]
    .join(', ');
  const loadBackups = useCallback(() => heldBack(p), [heldBack, p]);
  const { providers, ready: providersReady } = useProviders();
  const from = providerFor(p, providers) ? lookOf(p, providers) : null;
  const facts = [
    p.property_type,
    p.area && !/^london$/i.test(p.area) ? p.area : null,
    p.borough && p.borough.toLowerCase() !== p.area?.toLowerCase() ? p.borough : null,
    p.bills ? `bills: ${p.bills.charAt(0).toLowerCase()}${p.bills.slice(1)}` : null, p.furnished ? p.furnished.toLowerCase() : null,
    p.available_from ? `from ${shortDate(p.available_from)}` : null,
  ].filter(Boolean);
  // the chevron stays with the last word, never on a line of its own
  const cut = p.address_line.lastIndexOf(' '), start = p.address_line.slice(0, Math.max(0, cut)), last = p.address_line.slice(cut + 1);
  const held = !!p.not_ready_at;
  // holding one back needs 0025 (a property only on this device can always hold it)
  const canMark = isAvailable(p) && !held && (isLocalProperty(p.id) || 'not_ready_at' in p);
  const open = () => { if (folded) onFold(); };
  const items: MenuItem[] = [
    ...(providersReady ? [{ key: 'ask', label: 'Ask the provider', icon: 'send', sub: 'Is it free, a viewing, or client details',
      badge: openRequests ? { count: openRequests, what: openRequests === 1 ? 'request waiting for a reply' : 'requests waiting for a reply' } : undefined,
      onPick: () => openRequest({ property: p }) }] : []),
    { key: 'edit', label: 'Edit details', icon: 'pencil', sub: 'Rent, type, photos, papers and who it suits', onPick: () => { open(); setEditing('details'); } },
    ...(!isLocalProperty(p.id) ? [{ key: 'task', label: 'Add a task', icon: 'plus', onPick: () => { open(); setTasking(true); } }] : []),
    ...(canMark ? [{ key: 'hold', label: 'Mark not ready', icon: 'alert', sub: 'Hold it back until you say', onPick: () => { open(); setHolding(true); } }] : []),
    { key: 'delete', label: 'Delete this home', icon: 'trash', danger: true, onPick: onDelete },
  ];

  return (
    <article className={`keel-unit ${folded ? 'is-folded' : ''}`} aria-label={p.address_line}>
      <label className="keel-unit-tick">
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Select ${p.address_line}`} className="h-5 w-5 accent-[var(--action)]" />
      </label>
      <h3 className="keel-unit-name m-0 text-[17px] font-semibold leading-snug text-[var(--text)] lg:text-[18px]">
        <button type="button" onClick={onFold} aria-expanded={!folded} title={folded ? 'Open this home' : 'Fold this home'}
          className="inline text-left font-[inherit] [font-family:inherit] hover:underline">
          {start && `${start} `}<span className="whitespace-nowrap">{last}<Icon name="chevronDown" size={17} strokeWidth={2.2} className={`ml-1.5 inline align-[-3px] text-[var(--action)] transition-transform ${folded ? '-rotate-90' : ''}`} /></span>
        </button>
        {isNew && <span className="ml-2 text-[13px] font-semibold text-[var(--new)]">Just added</span>}
        {isLocalProperty(p.id) && <span className="ml-2"><DeviceOnlyTag /></span>}
      </h3>
      {!folded && <div className="keel-unit-photo"><HomePhoto p={p} onAdd={() => setEditing('photos')} /></div>}
      <div className="keel-unit-facts">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <strong className="text-[17px] font-semibold text-[var(--text)]">{rentShown(p) ?? 'Rent not known'}</strong>
          <LhaChip property={p} />
          {isAvailable(p) && areaDoubt(p) && <span className="keel-due text-[13px]">LHA area not certain</span>}
        </div>
        <div className="text-[14.5px] leading-snug text-[var(--text)]">{facts.length ? facts.join(', ') : 'No details yet'}</div>
        <div className="flex flex-wrap items-center gap-x-4 text-[14px] text-[var(--quiet)]">
          {folded ? <span>{[PROPERTY_STATUS_LABEL[p.status], from ? null : p.source_tag ? `from ${p.source_tag}` : null].filter(Boolean).join(', ')}{from && <span className="ml-2"><ProviderTag look={from} /></span>}</span> : (
            <>
              <WordSelect label={`Status of ${p.address_line}`} value={p.status} onChange={(v) => onStatus(v as Property['status'])}>
                {(Object.keys(PROPERTY_STATUS_LABEL) as Property['status'][]).map((s) => <option key={s} value={s}>{PROPERTY_STATUS_LABEL[s]}</option>)}
              </WordSelect>
              <ProviderPicker property={p} />
            </>
          )}
          <span title={`Added ${shortDate(p.created_at)}`}>Added {dayWords(p.created_at)}</span>
        </div>
        {folded && <FoldedSummary p={p} matches={fits} deals={deals} top={top} />}
      </div>
      {/* folded on a phone, the buttons wait until it is opened */}
      <div className={`keel-unit-acts ${folded ? 'hidden md:flex' : 'flex'} items-start gap-2.5`}>
        <WhatsAppLink properties={[p]} label="Share" />
        <Menu label="More" name={p.address_line} items={items} className="min-h-[44px]" />
      </div>

      {((held && isAvailable(p)) || holding) && (
        <div className="keel-unit-rest">{held ? <NotReadyBanner p={p} /> : <HoldBack property={p} onDone={() => setHolding(false)} />}</div>
      )}
      {editing && <div className="keel-unit-rest"><EditProperty p={p} at={editing} onDone={() => setEditing(null)} /></div>}

      {!folded && (
        <div className="keel-unit-rest flex flex-col gap-1.5">
          <LhaLine property={p} />
          <PropertyChecks property={p} />
          <InPlay deals={deals} names={names} />
          {!isLocalProperty(p.id) && <TasksFor about={{ property_id: p.id }} add={{ on: tasking, done: () => setTasking(false) }} />}
        </div>
      )}

      {isAvailable(p) && !folded && (
        <div className="keel-unit-rest">
          {fits.length === 0 ? (
            <p className="m-0 py-1 text-[14.5px] text-[var(--quiet)]">{over ? 'No client fits it within their LHA.' : 'No client qualifies for it yet.'}</p>
          ) : top && <BestBet top={top} n={fits.length} />}
          {matches.length > 0 && (
            <>
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
                {shown.map((m) => <li key={m.applicant.id}><MatchRow m={m} p={p} sent={sent.get(sentKey(m.applicant.id, p.address_line))}
                  deal={deals.find((d) => d.applicant_id === m.applicant.id)} prospect={prospectOf.get(m.applicant.id) ?? null} ctx={ctx} /></li>)}
              </ul>
              {hidden > 0 && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className="min-h-[40px] text-left text-[14px] font-semibold text-[var(--action)] hover:underline">
                  {showAll ? 'Show only the best' : fits.length ? `Show all ${matches.length} (${counts})` : `Show ${over} over their LHA`}
                </button>
              )}
            </>
          )}
          <Backups what="clients" sub="held back by the rules" load={loadBackups} stopsOf={stopsOfClient} idOf={idOfClient}>
            {(m) => <MatchRow m={m} p={p} backup sent={sent.get(sentKey(m.applicant.id, p.address_line))}
              deal={deals.find((d) => d.applicant_id === m.applicant.id)} prospect={null} ctx={ctx} />}
          </Backups>
        </div>
      )}
    </article>
  );
}

/** A folded home in a line: anything red or held back, and how many clients fit or are going for it. */
function FoldedSummary({ p, matches, deals, top }: { p: Property; matches: RuledMatch[]; deals: Deal[]; top?: { item: RuledMatch; prospect: Prospect } }) {
  const flags = checksFor(p).flags.filter((f) => f.tone === 'grey' || (f.tone === 'red' && f.key !== 'over_lha'));
  const strong = matches.filter((m) => m.strength === 'strong').length;
  const going = deals.filter(isGoing).length;
  const words = [
    isAvailable(p) ? (matches.length ? `${matches.length} ${matches.length === 1 ? 'client fits' : 'clients fit'}${strong ? `, ${strong} strong` : ''}` : 'No matching clients yet') : null,
    going ? `${going} going for it` : null,
    isAvailable(p) && top ? `Best bet ${firstOf(top.item.applicant.full_name)}, ${chanceWords(top.prospect)}${top.prospect.expected ? `, about ${money(top.prospect.expected)}` : ''}` : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[14px] text-[var(--quiet)]">
      {words.length > 0 && <span>{words.join('. ')}</span>}
      {flags.map((f) => <FlagWords key={f.key} flag={f} />)}
    </div>
  );
}

/** Who supplies this home: picked from the providers, or worked out from the list's tag. */
function ProviderPicker({ property }: { property: Property }) {
  const { providers, ready } = useProviders();
  const setProvider = useSetPropertyProvider();
  const { toast } = useToast();
  if (!ready || providers.length === 0) return property.source_tag ? <span>From {property.source_tag}</span> : null;
  const who = providerFor(property, providers);
  const byTagOnly = who && !property.provider_id;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={byTagOnly ? 'Worked out from the tag on its list; pick one to set it for good' : undefined}>
      {who && <ProviderDot hex={lookOf(property, providers).hex} />}
      <WordSelect label={`Provider of ${property.address_line}`} value={who?.id ?? ''} disabled={setProvider.isPending}
        onChange={(v) => {
          const pr = providers.find((x) => x.id === v) ?? null;
          setProvider.mutate({ properties: [property], provider: pr }, {
            onSuccess: () => toast(pr ? `${property.address_line.split(',')[0]} is from ${pr.tag}` : 'Provider cleared', 'success'),
            onError: (err) => toast((err as Error).message, 'danger'),
          });
        }}>
        <option value="">{who ? 'No provider' : 'Set the provider'}</option>
        {providers.filter((x) => x.active || x.id === who?.id).map((pr) => <option key={pr.id} value={pr.id}>{pr.tag}{pr.name !== pr.tag ? `, ${pr.name}` : ''}</option>)}
      </WordSelect>
    </span>
  );
}

/** Who is going for this home beyond being sent it: "Anna, viewing Thu 2 Oct, 2pm. Diana, offer made". */
function InPlay({ deals, names }: { deals: Deal[]; names: Map<string, string> }) {
  const going = deals.filter(isGoing);
  if (going.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
      <span className="text-[var(--quiet)]">Going for it:</span>
      {going.map((d) => (
        <Link key={d.id} to={`/applicants/${d.applicant_id}`} className="inline-flex items-center gap-1.5 hover:underline">
          <span className="font-semibold text-[var(--action)]">{firstOf(names.get(d.applicant_id) ?? 'A client')}</span>
          <DealChip deal={d} />
        </Link>
      ))}
    </div>
  );
}

/** How many clients it fits and the best bet among them: who, how likely, and what it is worth. */
function BestBet({ top, n }: { top: { item: RuledMatch; prospect: Prospect }; n: number }) {
  const x = top.prospect;
  return (
    <p className="m-0 border-b border-[var(--line)] pb-2 text-[15px] text-[var(--text)]">
      <strong className="font-semibold">{n === 1 ? 'One client fits' : `${n} clients fit`}.</strong> Best bet {firstOf(top.item.applicant.full_name)}, {chanceWords(x)} likely to move in{x.expected ? `, worth about ${money(x.expected)}` : ''}.
    </p>
  );
}

const stopsOfClient = (m: RuledMatch) => m.stops;
const idOfClient = (m: RuledMatch) => m.applicant.id;

/** One client: how well they fit, who, the reasons in brief (all of them on hover), and ways to reach them. What is true of
 *  the home itself (not confirmed, no photos) is said once, on the home. */
function MatchRow({ m, p, sent, deal, prospect, ctx, backup = false }: { backup?: boolean; m: RuledMatch; p: Property; sent: SentOnWhatsApp | undefined; deal: Deal | undefined; prospect: Prospect | null; ctx: ProspectContext }) {
  const [why, setWhy] = useState(false);
  const a = m.applicant;
  // tier and urgency already show; the one line says why it fits
  const reasons = m.line ? asSentences(m.line) : m.reasons.filter((r) => r !== tierLabel(1) && !r.startsWith('Urgent:')).map(brief).join('. ');
  const urgentWhy = m.reasons.find((r) => r.startsWith('Urgent:'));
  const detail = [...m.reasons, ...m.warnings.map((w) => w.words), ...m.cautions.map((c) => `Check: ${c}`), m.income.words ? `Keel could expect: ${m.income.words}` : null].filter(Boolean).join('\n');
  const gaps = gapsOf(a);
  const theirs = m.warnings.filter((w) => !aboutTheHome(w, p));
  const warnings = gaps.includes('Age band') ? theirs.filter((w) => !w.words.startsWith('Age not known')) : theirs;
  const check = backup ? (sizeNote(m) ? brief(sizeNote(m)!) : null) : !theirs.length && m.cautions[0] ? brief(m.cautions[0]) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      {!backup && <span className="hidden self-start pt-0.5 sm:inline-flex"><FitBadge strength={m.strength} fit={prospect?.fit ?? null} /></span>}
      <div className="min-w-0 flex-1 basis-[260px]" title={detail}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <Link to={`/applicants/${a.id}`} className="text-[15.5px] font-semibold text-[var(--action)] hover:underline">{a.full_name}</Link>
          <NeedsBadge applicant={a} />
          {!backup && <span className="sm:hidden"><FitBadge strength={m.strength} fit={prospect?.fit ?? null} /></span>}
          {isFresh(a) && <FreshWord />}
          {isStaleReferral(a) && (
            <span title={`Referral received ${shortDate(receivedAt(a))}: older than ${activeSettings().staleReferralDays} days, so it sits lower unless it is a good match`}
              className="whitespace-nowrap text-[13px] text-[var(--quiet)]">
              {referralAgeDays(a)} days old
            </span>
          )}
          {isUrgent(a) && <UrgentChip reason={urgentWhy?.replace(/^Urgent:\s*/, '')} />}
          {deal && deal.status !== 'sent' ? <DealChip deal={deal} /> : <SentTag sent={sent} />}
        </div>
        <div className="text-[14px] leading-snug text-[var(--quiet)]">{[reasons, check].filter(Boolean).length > 0 && <>{reasons}{check && <>{reasons ? '. ' : ''}<span className="keel-due">{check}</span></>}</>}</div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          {prospect && <ProspectTag prospect={prospect} open={why} onToggle={() => setWhy((v) => !v)} />}
          <IncomeTag income={m.income} prospect={prospect} />
        </div>
        {(backup || warnings.length > 0 || gaps.length > 0) && <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5">{backup && <StopChips stops={m.stops} />}<RuleWarnings warnings={warnings} /><GapsNote gaps={gaps} id={a.id} /></div>}
        {why && prospect && <ProspectWhy prospect={prospect} ctx={ctx} />}
      </div>
      <div className="flex shrink-0 items-center gap-x-5">
        <WhatsAppLink to={a} properties={[p]} icon />
        <LandlordShareLink applicant={a} property={p} />
        {a.phone && <a href={`tel:${a.phone}`} title={`Call ${a.full_name} (${a.phone})`} aria-label={`Call ${a.full_name}`} className={ROW_LINK}><Icon name="phone" size={15} />Call</a>}
      </div>
    </div>
  );
}

export function DeviceOnlyTag() {
  return (
    <span className="inline-flex items-center gap-1 text-[13px] keel-due" title="Saved only in this browser, so it is not on your phone yet. See the note at the top of the page.">
      <Icon name="monitor" size={13} /> This device only
    </span>
  );
}
