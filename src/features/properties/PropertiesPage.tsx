import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, CountBadge, HeadingOnly, Help, Icon, Menu, PageHeader, PageSkeleton, useLandOn, useShowMore, useToast, WORD_LINK } from '../../components/ui';
import {
  PROPERTY_STATUS_LABEL, useAddProperties, useApplicants, useDeleteProperties, useProperties,
  useDeals, useLocated, useMatchOptions, useProspectContext, useProviders, useRequests, useSentOnWhatsApp, useSetPropertyProvider, useSetPropertyStatus,
} from '../../lib/hooks';
import { anchorKey, placeKey } from '../../lib/geo';
import { isLocalProperty, localProperties } from '../../lib/localProperties';
import type { NewProperty, SavedProperty } from '../../lib/hooks';
import type { Applicant, Deal, Property } from '../../lib/types';
import { parsePropertyList } from '../../lib/parseProperties';
import type { ParsedProperty } from '../../lib/parseProperties';
import { PROPERTY_TYPES, typeOf } from '../../lib/propertyMatch';
import type { PropertyTypeKey, Strength } from '../../lib/propertyMatch';
import { backupsForProperty, matchesForProperty, overTheirLha } from '../../lib/matchRules';
import { prospectFor, ranked } from '../../lib/prospects';
import { BOROUGHS, LONDON_BOROUGHS } from '../../lib/london';
import { canOffer, homePlace, homesIn, homeSize, homesWords, isOutside, isSize, ofSize, sizeLabel } from '../../lib/penMap';
import type { SizePick } from '../../lib/penMap';
import { boroughOf } from '../../lib/councilPlaces';
import { activeSettings } from '../../lib/settings';
import { lhaCheck, rentShown } from '../../lib/lha';
import { LhaChip } from './Lha';
import { WhatsAppLink } from './WhatsApp';
import { clientNamed, MapFilters, MapView, useMapChoices } from '../map/MapView';
import { PenMap } from '../map/PenMap';
import { providerFor } from '../../lib/requests';
import { grouped, shortDate } from '../../lib/format';
import { bedsOfType, TYPE_OPTIONS } from '../../lib/propertyEdit';
import { DeviceOnlyTag, PropertyCard } from './PropertyCard';
import { homesToFix, PROPERTY_FIXES } from '../../lib/propertyHealth';
import type { PropertyFix } from '../../lib/propertyHealth';
import { propertyCounts } from '../../lib/counts';
import { ThingsToCheck } from './ThingsToCheck';

const normAddr = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const STRENGTH: Record<Strength, { label: string; fg: string }> = {
  strong: { label: 'Strong', fg: 'var(--good)' }, good: { label: 'Good', fg: 'var(--text)' }, possible: { label: 'Possible', fg: 'var(--quiet)' },
};

/** The list, London drawn in pen, or the street map that opens from it. */
type View = 'list' | 'map' | 'street';
const LHA_WORDS = { within: 'At or under LHA', over: 'Over LHA', unknown: 'LHA not worked out' } as const;
const isAvailable = (p: Property) => p.status === 'void' || p.status === 'under_offer';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A property saved on this device, ready to move to the account (keeps its status and save time). */
const toSaved = (p: Property): SavedProperty => ({
  address_line: p.address_line, postcode: p.postcode, area: p.area, borough: p.borough, property_type: p.property_type,
  bedrooms: p.bedrooms, rent_pcm: p.rent_pcm, rent_text: p.rent_text, bills: p.bills, furnished: p.furnished,
  available_from: p.available_from, notes: p.notes, source_tag: p.source_tag, status: p.status, created_at: p.created_at,
});

/** Properties (§8.4): paste a stock list, see every property matched to clients. */
export function PropertiesPage() {
  const homes = useProperties();
  const { data: properties = [], isLoading } = homes;
  const { data: applicants = [] } = useApplicants();
  const setStatus = useSetPropertyStatus();
  const del = useDeleteProperties();
  const add = useAddProperties();
  const sent = useSentOnWhatsApp();
  const { deals } = useDeals();
  const { requests } = useRequests();
  const names = useMemo(() => new Map(applicants.map((a) => [a.id, a.full_name])), [applicants]);
  // each property's deals, by id (or address for properties only on this device)
  const dealsOf = useMemo(() => {
    const m = new Map<string, Deal[]>();
    for (const d of deals) {
      const k = d.property_id ?? `addr:${d.address}`;
      m.set(k, [...(m.get(k) ?? []), d]);
    }
    return (p: Property) => [...(m.get(p.id) ?? []), ...(m.get(`addr:${p.address_line}`) ?? [])];
  }, [deals]);
  const { toast } = useToast();

  // Lists saved before syncing existed live only in this browser: move them to the account once.
  const deviceOnly = properties.filter((p) => isLocalProperty(p.id));
  const moveToAccount = async (ps: Property[]) => {
    try {
      await add.mutateAsync({ rows: ps.map(toSaved), source: '' });
      localProperties.remove(ps.map((p) => p.id));
      toast(`Moved ${plural(ps.length, 'property', 'properties')} from this device to your account. They now show on your phone too.`, 'success');
    } catch (e) {
      toast(`Could not move saved properties to your account: ${(e as Error).message}`, 'danger');
    }
  };
  const moveTried = useRef(false);
  useEffect(() => {
    if (moveTried.current || isLoading || deviceOnly.length === 0) return;
    moveTried.current = true;
    void moveToAccount(deviceOnly);
  });

  const [pasteOpen, setPasteOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [justAdded, setJustAdded] = useState<Set<string>>(new Set());
  const [status, setStatusFilter] = useState<'available' | Property['status'] | 'all'>(() => (new URLSearchParams(window.location.search).get('fix') === 'status' ? 'all' : 'available'));
  // on a phone the filters sit behind one button, so the list starts on the first screen
  const [filtersOpen, setFiltersOpen] = useState(false);
  // a list opened from elsewhere on the page (homes not on the website, say): only these
  const [only, setOnly] = useState<{ label: string; ids: Set<string> } | null>(null);
  // Data health opens the homes with one problem (?fix=provider): worked out live, so one put right leaves the list
  const [fix, setFix] = useState<PropertyFix | null>(() => { const k = new URLSearchParams(window.location.search).get('fix'); return PROPERTY_FIXES.find((x) => x.key === k)?.key ?? null; });
  const [borough, setBorough] = useState(() => new URLSearchParams(window.location.search).get('borough') || 'all'); // the Councils map links here with ?borough=Harrow
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [lhaFilter, setLhaFilter] = useState<'any' | 'within' | 'over' | 'unknown'>('any');
  const [providerFilter, setProviderFilter] = useState<string>('any'); // 'any', 'none' or a provider id
  const [types, setTypes] = useState<Set<PropertyTypeKey>>(new Set()); // none picked: every type
  const toggleType = (k: PropertyTypeKey) => setTypes((t) => { const n = new Set(t); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const { providers } = useProviders();
  const setProvider = useSetPropertyProvider();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Always the list first, and the map a tap away. Only Back from the clients it opened lands on the map again: the address
  // keeps the place and size it had open (?map=Lewisham&size=2)
  const [asked] = useState(() => new URLSearchParams(window.location.search));
  const onMapBefore = asked.has('map');
  const [view, setView] = useState<View>(() => (onMapBefore ? 'map' : 'list'));
  const [fresh, setFresh] = useState(false); // opened from the Map button, so the drawing draws itself
  const [picked, setPicked] = useState<string | null | undefined>(() => asked.get('map') || undefined); // undefined: the borough in Filters
  const [size, setSize] = useState<SizePick>(() => { const s = asked.get('size') ?? ''; return isSize(s) ? s : 'any'; });
  // "See the homes" on the map: the list is then exactly the homes the number counted
  const [listed, setListed] = useState<{ place: string; size: SizePick } | null>(null);
  const [heldToo, setHeldToo] = useState(false); // under offer and not ready, on the street map
  // Cards open or folded to a line or two; the choice for all is remembered on this device, one card's for now
  const [foldAll, setFoldAllState] = useState(() => {
    try { return localStorage.getItem('keel-properties-folded') === '1'; } catch { return false; }
  });
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const setFoldAll = (v: boolean) => { setFoldAllState(v); setFlipped(new Set()); try { localStorage.setItem('keel-properties-folded', v ? '1' : '0'); } catch { /* fine */ } };
  const flip = (id: string) => setFlipped((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const matchOptions = useMatchOptions();
  // clients who must live near someone or something: place their districts and the properties, for how far (B6)
  const anchorKeys = useMemo(() => {
    const anchors = applicants.filter((a) => a.anchor || a.anchor_postcode).map(anchorKey);
    return anchors.some(Boolean) ? [...anchors, ...properties.filter(isAvailable).map((p) => placeKey(p))] : [];
  }, [applicants, properties]);
  const located = useLocated(anchorKeys);
  const matches = useMemo(
    () => new Map(properties.map((p) => [p.id, isAvailable(p) ? matchesForProperty(p, applicants, matchOptions) : []])),
    [properties, applicants, matchOptions, located],
  );

  // each match's fit, chance of placing and expected money; best bets first
  const pctx = useProspectContext();
  const scored = useMemo(
    () => new Map(properties.map((p) => [p.id, ranked(matches.get(p.id) ?? [], (m) => m, (m) => prospectFor(m, p, pctx))] as const)),
    [properties, matches, pctx],
  );
  // a property marked not ready cannot go out yet, so it is nobody's best bet today
  const notReady = useMemo(() => new Set(properties.filter((p) => p.not_ready_at).map((p) => p.id)), [properties]);
  // the best bet is someone it fits: never a client it is over the LHA for
  const bestBet = (id: string) => (notReady.has(id) ? null : scored.get(id)?.find((x) => !overTheirLha(x.item))?.prospect ?? null);
  // the clients the rules hold back from a property, for its back-ups
  const heldBack = useCallback((p: Property) => backupsForProperty(p, applicants, matchOptions), [applicants, matchOptions, located]); // eslint-disable-line react-hooks/exhaustive-deps
  // the order of the list, remembered on this device: most money likely first, as standard
  const [order, setOrderState] = useState<'money' | 'clients' | 'newest'>(() => {
    try { const v = localStorage.getItem('keel-properties-order'); return v === 'clients' || v === 'newest' ? v : 'money'; } catch { return 'money'; }
  });
  const setOrder = (v: typeof order) => { setOrderState(v); try { localStorage.setItem('keel-properties-order', v); } catch { /* fine */ } };

  const counts = propertyCounts(properties);
  const totalMatches = [...matches.values()].reduce((s, m) => s + m.length, 0);
  // each home's borough or council by one name, however it was typed ("Kingston", "Thurrock (Essex)")
  const boroughsOf = useMemo(() => new Map(properties.map((p) => [p.id, boroughOf(p)])), [properties]);
  const boroughs = [...new Set([...boroughsOf.values(), borough === 'all' ? null : borough].filter((b): b is string => Boolean(b)))].sort();

  const inStatus = useMemo(() => properties.filter((p) => status === 'all' || (status === 'available' ? isAvailable(p) : p.status === status)), [properties, status]);
  // how many of each type in what is shown (Available, Let...), for the Type buttons
  const typeCounts = useMemo(() => {
    const c = new Map<PropertyTypeKey, number>();
    for (const p of inStatus) { const t = typeOf(p); c.set(t, (c.get(t) ?? 0) + 1); }
    return c;
  }, [inStatus]);

  const toFix = useMemo(() => (fix ? new Set(homesToFix(fix, properties, { providers, deals }).map((p) => p.id)) : null), [fix, properties, providers, deals]);
  // everything but the provider and the borough: the map's key counts each provider's homes from these
  const everyones = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inStatus
      .filter((p) => (toFix ? toFix.has(p.id) : !only || only.ids.has(p.id)))
      .filter((p) => types.size === 0 || types.has(typeOf(p)))
      .filter((p) => {
        if (lhaFilter === 'any') return true;
        const c = lhaCheck(p);
        if (lhaFilter === 'unknown') return !c || c.status === 'unknown';
        if (!c || c.status === 'unknown') return false;
        return lhaFilter === 'over' ? c.status === 'over' : c.status !== 'over';
      })
      .filter((p) => !needle || [p.address_line, p.area, p.borough, p.postcode, p.property_type, p.source_tag]
        .some((x) => x?.toLowerCase().includes(needle)))
      .sort((a, b) => Number(justAdded.has(b.id)) - Number(justAdded.has(a.id))
        || (order === 'money' ? (bestBet(b.id)?.expected ?? 0) - (bestBet(a.id)?.expected ?? 0) || (bestBet(b.id)?.chance ?? 0) - (bestBet(a.id)?.chance ?? 0) : 0)
        || (order !== 'newest' ? (matches.get(b.id)?.length ?? 0) - (matches.get(a.id)?.length ?? 0) : 0)
        || b.created_at.localeCompare(a.created_at));
  }, [inStatus, only, toFix, types, q, justAdded, matches, lhaFilter, order, scored]); // eslint-disable-line react-hooks/exhaustive-deps
  // everything but the borough: the map counts each borough's homes from these
  const found = useMemo(() => (providerFilter === 'any' ? everyones : everyones.filter((p) => (providerFor(p, providers)?.id ?? 'none') === providerFilter)), [everyones, providerFilter, providers]);
  const rows = useMemo(() => {
    const here = borough === 'all' ? found : found.filter((p) => boroughsOf.get(p.id) === borough);
    return listed ? homesIn(here, listed.place, listed.size) : here;
  }, [found, borough, boroughsOf, listed]);

  // Search, Filters and Map, and nothing else above the list: what to show, the types, the order and the cards are all
  // behind Filters. The map takes the room, with the rest of the page under it (his briefs, 26 and 31 December 2026)
  const onMap = view !== 'list';
  const choices = useMapChoices();
  const forClient = onMap ? clientNamed(applicants, choices.client) : null;
  // on the map a London borough in Filters is the one that is open, with the rest of London round it; picking another on the map
  // takes that filter off
  const inLondon = LONDON_BOROUGHS.has(borough);
  const place = picked === undefined ? (inLondon ? borough : null) : picked;
  const setPlace = (p: string | null) => { setPicked(p); if (inLondon) setBorough('all'); };
  const mapped = useMemo(() => (borough === 'all' || inLondon ? found : rows), [borough, inLondon, found, rows]);
  const suited = useMemo(() => (forClient ? mapped.filter((p) => matches.get(p.id)?.some((m) => m.applicant.id === forClient.id)) : mapped), [forClient, mapped, matches]);
  // the street map has the same homes as the drawing, and the ones under offer or not ready when asked. Outside London it is
  // opened on one county, which has no outline to open there
  const limits = useMemo(() => {
    const here = (p: Property) => ofSize(homeSize(p), size) && (!isOutside(place) || homePlace(p) === place);
    const offered = status === 'available' || status === 'void';
    return { here, show: (p: Property) => here(p) && (!offered || heldToo || canOffer(p)) };
  }, [size, place, status, heldToo]);
  const street = useMemo(() => mapped.filter(limits.show), [mapped, limits]);
  const heldOff = mapped.filter(limits.here).length - street.length;
  // Back lands on the map again, on what was open
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    p.delete('map'); p.delete('size');
    if (onMap) { p.set('map', place ?? ''); if (size !== 'any') p.set('size', size); }
    const to = `${window.location.pathname}${p.toString() ? `?${p.toString()}` : ''}`;
    if (window.location.pathname.startsWith('/properties') && to !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', to);
  }, [onMap, place, size]);
  const toList = () => { setView('list'); window.setTimeout(() => document.getElementById('property-list')?.scrollIntoView({ block: 'start' }), 60); };
  // what is on, in words: beside the list as chips that take it off, and counted on the Filters button
  const inUse: Array<{ key: string; label: string; off: () => void }> = [
    ...(status !== 'available' ? [{ key: 'status', label: status === 'all' ? 'Every status' : PROPERTY_STATUS_LABEL[status], off: () => setStatusFilter('available') }] : []),
    ...[...types].map((k) => ({ key: `type-${k}`, label: PROPERTY_TYPES.find((t) => t.key === k)!.label, off: () => toggleType(k) })),
    ...(listed ? [{ key: 'listed', label: homesWords(listed.place, listed.size), off: () => setListed(null) }] : []),
    ...(borough !== 'all' ? [{ key: 'borough', label: borough, off: () => setBorough('all') }] : []),
    ...(lhaFilter !== 'any' ? [{ key: 'lha', label: LHA_WORDS[lhaFilter], off: () => setLhaFilter('any') }] : []),
    ...(providerFilter !== 'any' ? [{ key: 'provider', label: providers.find((x) => x.id === providerFilter)?.tag ?? 'No provider set', off: () => setProviderFilter('any') }] : []),
    ...(forClient ? [{ key: 'client', label: `Homes for ${forClient.full_name}`, off: () => choices.setClient('') }] : []),
  ];
  const activeFilters = inUse.length;
  // over the map: the client has a line of their own there, and a London borough is the one that is open
  const shownInUse = onMap ? inUse.filter((f) => f.key !== 'client' && !(f.key === 'borough' && inLondon)) : inUse;
  const clearFilters = () => { setBorough('all'); setListed(null); setLhaFilter('any'); setProviderFilter('any'); setStatusFilter('available'); setTypes(new Set()); choices.setClient(''); };
  // the first cards straight away, the rest as you scroll
  const more = useShowMore(rows.length, 12, 20);
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectedRows = rows.filter((p) => selected.has(p.id));

  const bulkDelete = () => {
    if (!window.confirm(`Delete ${selectedRows.length} ${selectedRows.length === 1 ? 'property' : 'properties'}? This cannot be undone.`)) return;
    del.mutate(selectedRows.map((p) => p.id), {
      onSuccess: () => { toast(`Deleted ${selectedRows.length}`, 'success'); setSelected(new Set()); },
      onError: (e) => toast(`Delete failed: ${(e as Error).message}`, 'danger'),
    });
  };
  const bulkLet = async () => {
    const going = selectedRows.filter((p) => p.status !== 'let');
    if (going.length > 1 && !window.confirm(`Mark these ${going.length} properties as let?\n\n${going.slice(0, 12).map((p) => p.address_line).join('\n')}${going.length > 12 ? `\nand ${going.length - 12} more` : ''}`)) return;
    for (const p of selectedRows) if (p.status !== 'let') await setStatus.mutateAsync({ p, status: 'let' });
    toast(`Marked ${selectedRows.length} as let`, 'success');
    setSelected(new Set());
  };

  useLandOn('property-list', fix !== null, !isLoading);
  if (isLoading) return <PageSkeleton />;
  if (!homes.data) return <HeadingOnly title="Properties" />; // did not load, which is not the same as none

  const showPaste = pasteOpen || properties.length === 0;
  const card = (p: Property) => (
    <PropertyCard
      p={p}
      scored={scored.get(p.id) ?? []}
      heldBack={heldBack}
      ctx={pctx}
      deals={dealsOf(p)}
      names={names}
      openRequests={requests.filter((r) => r.status === 'sent' && (r.property_id === p.id || r.property_address === p.address_line)).length}
      sent={sent}
      isNew={justAdded.has(p.id)}
      folded={!justAdded.has(p.id) && foldAll !== flipped.has(p.id)}
      onFold={() => flip(p.id)}
      selected={selected.has(p.id)}
      onToggle={() => toggle(p.id)}
      onStatus={(s) => setStatus.mutate({ p, status: s }, { onSuccess: () => toast(`${PROPERTY_STATUS_LABEL[s]}: ${p.address_line}`, 'success') })}
      onDelete={() => {
        if (!window.confirm(`Delete ${p.address_line}? This cannot be undone.`)) return;
        del.mutate([p.id], { onSuccess: () => toast('Property deleted', 'success') });
      }}
    />
  );

  // under the map these open at the top of the page
  const toTop = () => { if (onMap) window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const actions = (<>
    {!showPaste && <Button onClick={() => { setPasteOpen(true); toTop(); }}><Icon name="plus" size={16} />Paste properties</Button>}
    {properties.length > 0 && (
      <Menu label="Tools" name="Properties" icon="cog" items={[
        ...(counts.available > 0 ? [{ key: 'send', label: 'Send all properties', icon: 'send', to: '/councils?tab=mailer', sub: 'Everything ready to go, by email or WhatsApp' }] : []),
        { key: 'lists', label: listsOpen ? 'Hide saved lists' : 'Saved lists', icon: 'layers', on: listsOpen, onPick: () => { setListsOpen((v) => !v); toTop(); }, sub: 'Each list you pasted, and clearing old ones' },
      ]} />
    )}
  </>);
  const checks = (
    <ThingsToCheck properties={properties} providers={providers} onShow={(reason, homes) => {
      setFix(null); setView('list'); setListed(null); setStatusFilter('available'); setTypes(new Set()); setOnly({ label: reason, ids: new Set(homes.map((p) => p.id)) });
      window.setTimeout(() => document.getElementById('property-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }} />
  );
  const statusChips = (
              <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
                {([
                  // one Available button while nothing is under offer
                  ['available', counts.under_offer ? 'Available and under offer' : 'Available', counts.available + counts.under_offer],
                  ...(counts.under_offer ? [['void', 'Available', counts.available] as [typeof status, string, number]] : []),
                  ['under_offer', 'Under offer', counts.under_offer],
                  ['let', 'Let', counts.let],
                  ['withdrawn', 'Withdrawn', counts.withdrawn],
                  ['all', 'All', properties.length],
                ] as Array<[typeof status, string, number]>).filter(([k, , n]) => n > 0 || k === status || k === 'available' || k === 'all').map(([k, label, n]) => {
                  const on = status === k;
                  return (
                    <button key={k} type="button" aria-pressed={on} onClick={() => setStatusFilter(k)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded border px-3 text-[14px] font-medium transition-colors"
                      style={{ borderColor: on ? 'var(--text)' : 'var(--edge)', background: on ? 'var(--picked)' : 'var(--card)', color: 'var(--text)' }}>
                      {label}<span className="text-[13px] font-semibold text-[var(--quiet)]">{n}</span>
                    </button>
                  );
                })}
              </div>
  );
  const typeChips = (
            <div role="group" aria-label="Type" className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-[13px] font-medium text-[var(--quiet)]">Type</span>
              <button type="button" aria-pressed={types.size === 0} onClick={() => setTypes(new Set())}
                className="inline-flex min-h-[36px] items-center rounded border px-2.5 text-[14px] font-medium transition-colors"
                style={{ borderColor: types.size === 0 ? 'var(--text)' : 'var(--edge)', background: types.size === 0 ? 'var(--picked)' : 'var(--card)', color: 'var(--text)' }}>
                Any type
              </button>
              {PROPERTY_TYPES.filter((t) => (typeCounts.get(t.key) ?? 0) > 0 || types.has(t.key)).map((t) => {
                const on = types.has(t.key);
                return (
                  <button key={t.key} type="button" aria-pressed={on} onClick={() => toggleType(t.key)}
                    title={on ? `Stop showing only ${t.label.toLowerCase()}` : `Show ${t.label.toLowerCase()}`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded border px-2.5 text-[14px] font-medium transition-colors"
                    style={{ borderColor: on ? 'var(--text)' : 'var(--edge)', background: on ? 'var(--picked)' : 'var(--card)', color: 'var(--text)' }}>
                    {on && <Icon name="check" size={13} strokeWidth={2.6} />}
                    {t.label}<span className="text-[12px] font-semibold text-[var(--quiet)]">{typeCounts.get(t.key) ?? 0}</span>
                  </button>
                );
              })}
            </div>
  );

  return (
    <div className="keel-wide flex flex-col gap-5">
      <PageHeader title="Properties" help="properties" tip="properties" sub={<>{[`${counts.available} available`, counts.under_offer ? `${counts.under_offer} under offer` : null, counts.let ? `${counts.let} let` : null].filter(Boolean).join(', ')}
        {totalMatches > 0 && <span className={onMap ? 'hidden sm:inline' : ''}>, {grouped(totalMatches)} client matches</span>}<Help topic="counts" /><Help topic="matchStrength" /></>}>
        {!onMap && actions}
      </PageHeader>

      {listsOpen && (
        <SavedLists properties={properties} onClose={() => setListsOpen(false)}
          onMove={(ps) => void moveToAccount(ps)} moving={add.isPending} />
      )}

      {showPaste && (
        <PasteImport
          existing={properties}
          applicants={applicants}
          canClose={properties.length > 0}
          onClose={() => setPasteOpen(false)}
          onAdded={(added) => {
            setJustAdded(new Set(added.map((p) => p.id)));
            setPasteOpen(false);
            setStatusFilter('available');
            const found = added.reduce((s, p) => s + matchesForProperty(p, applicants).length, 0);
            toast(`Saved ${plural(added.length, 'property', 'properties')} to your account, so they show on your phone too. ${plural(found, 'client match', 'client matches')}`, 'success');
          }}
        />
      )}

      {properties.length > 0 && (
        <>
          {/* Search, Filters and Map: everything else about the list is behind Filters */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-0 flex-1 basis-[130px]">
                <span className="sr-only">Search properties</span>
                <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-[13px] text-[var(--quiet)]" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search homes" title="By address, area, postcode, type or source"
                  className="min-h-[44px] w-full rounded-lg border border-[var(--edge)] bg-[var(--card)] pl-10 pr-3 text-[15px] text-[var(--text)] outline-none transition-colors focus:border-[var(--action)]" />
              </label>
              <Button aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)} className={filtersOpen ? 'border-[var(--action)]' : ''}>
                <Icon name="sliders" size={16} className="hidden sm:block" />Filters
                <CountBadge badge={activeFilters ? { count: activeFilters, what: activeFilters === 1 ? 'filter on' : 'filters on' } : undefined} />
              </Button>
              <Button onClick={() => { setView(onMap ? 'list' : 'map'); setFresh(!onMap); if (!onMap) { setFiltersOpen(false); setListed(null); } }} aria-label={onMap ? 'Back to the list' : 'Show the map'}>
                <Icon name={onMap ? 'list' : 'pin'} size={16} />{onMap ? 'List' : 'Map'}
              </Button>
            </div>

            {filtersOpen && (
              <Card className="keel-rise flex flex-col gap-4 p-4">
                {statusChips}
                {typeChips}
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[13px] font-medium text-[var(--quiet)]">Borough</span>
                  <select value={borough} onChange={(e) => { setBorough(e.target.value); setPicked(undefined); setListed(null); }}
                    className="min-h-[40px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
                    <option value="all">All boroughs</option>
                    {boroughs.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--quiet)]">LHA <Help topic="lha" /></span>
                  <select value={lhaFilter} onChange={(e) => setLhaFilter(e.target.value as typeof lhaFilter)}
                    className="min-h-[40px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
                    <option value="any">Any rent</option>
                    <option value="within">At or under LHA</option>
                    <option value="over">Over LHA</option>
                    <option value="unknown">LHA not worked out</option>
                  </select>
                </label>
                {providers.length > 0 && (
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--quiet)]">Provider <Help topic="providers" /></span>
                    <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}
                      className="min-h-[40px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
                      <option value="any">Any provider</option>
                      {providers.map((pr) => <option key={pr.id} value={pr.id}>{pr.tag}{pr.name !== pr.tag ? `, ${pr.name}` : ''}</option>)}
                      <option value="none">No provider set</option>
                    </select>
                  </label>
                )}
                {!onMap && (<>
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--quiet)]">Order <Help topic="prospects" /></span>
                    <select value={order} onChange={(e) => setOrder(e.target.value as typeof order)}
                      className="min-h-[40px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
                      <option value="money">Most money likely</option>
                      <option value="clients">Most clients</option>
                      <option value="newest">Newest</option>
                    </select>
                  </label>
                  <label className="flex min-w-0 flex-col gap-1">
                    <span className="text-[13px] font-medium text-[var(--quiet)]">Cards</span>
                    <select value={foldAll ? 'folded' : 'open'} onChange={(e) => setFoldAll(e.target.value === 'folded')}
                      className="min-h-[40px] w-full min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
                      <option value="open">Open</option>
                      <option value="folded">Folded</option>
                    </select>
                  </label>
                </>)}
                </div>
                {onMap && <MapFilters choices={choices} applicants={applicants} providers={providers} street={view === 'street'} />}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
                  {activeFilters > 0 && (
                    <Button variant="ghost" className="min-h-0 px-3 py-1.5 text-[14px]"
                      onClick={clearFilters}>Clear filters</Button>
                  )}
                  <Button variant="primary" className="min-h-0 px-3 py-1.5 text-[14px]" onClick={() => { setFiltersOpen(false); toTop(); }}>{view === 'map' ? `Show ${homesIn(suited, null, size).length} on the map` : view === 'street' ? `Show ${street.length} on the map` : 'Done'}</Button>
                </div>
              </Card>
            )}
          </div>

          {!onMap && checks}

          {selectedRows.length > 0 && (
            <div className="sticky top-[var(--land)] z-10 flex flex-wrap items-center gap-2.5 border border-[var(--text)] bg-[var(--card)] px-4 py-2.5">
              <span className="text-[15px] font-semibold text-[var(--text)]">{selectedRows.length} ticked</span>
              <select value="" aria-label="Set the provider for the selected properties"
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  const pr = v === 'none' ? null : providers.find((x) => x.id === v) ?? null;
                  setProvider.mutate({ properties: selectedRows, provider: pr }, {
                    onSuccess: () => toast(`${selectedRows.length} ${selectedRows.length === 1 ? 'property' : 'properties'} now ${pr ? `from ${pr.tag}` : 'with no provider'}`, 'success'),
                    onError: (err) => toast((err as Error).message, 'danger'),
                  });
                }}
                className="h-11 min-w-0 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]">
                <option value="">Set the provider…</option>
                {providers.filter((x) => x.active).map((pr) => <option key={pr.id} value={pr.id}>{pr.tag}{pr.name !== pr.tag ? `, ${pr.name}` : ''}</option>)}
                <option value="none">No provider</option>
              </select>
              <WhatsAppLink properties={selectedRows} label={`Share ${selectedRows.length === 1 ? 'it' : `all ${selectedRows.length}`} on WhatsApp`} />
              <Button onClick={bulkLet}>Mark as let</Button>
              <Button variant="danger" onClick={bulkDelete}><Icon name="trash" size={16} />Delete {selectedRows.length}</Button>
              <button type="button" onClick={() => setSelected(new Set())} className={`${WORD_LINK} ml-auto`}>Untick {selectedRows.length === 1 ? 'it' : 'them all'}</button>
            </div>
          )}

          <div id="property-list" className={`-mt-2 scroll-mt-[var(--land)] ${onMap && !fix && !only && !selectedRows.length && !shownInUse.length ? '-mb-5' : ''}`} />
          {shownInUse.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" aria-live="polite">
              {!onMap && <span className="text-[13px] text-[var(--quiet)]">{plural(rows.length, 'home', 'homes')}</span>}
              {shownInUse.map((f) => (
                <button key={f.key} type="button" onClick={f.off} aria-label={`Remove filter ${f.label}`}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[var(--text)] bg-[var(--picked)] px-3 text-[13px] font-medium text-[var(--text)]">
                  {f.label} <Icon name="x" size={12} />
                </button>
              ))}
            </div>
          )}
          {fix && (
            <div className="flex">
              <button type="button" onClick={() => { setFix(null); setStatusFilter('available'); }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[var(--text)] bg-[var(--picked)] px-3 text-[13px] font-medium text-[var(--text)]">
                {PROPERTY_FIXES.find((x) => x.key === fix)?.label} ({toFix?.size ?? 0}) <Icon name="x" size={12} />
              </button>
            </div>
          )}
          {only && !fix && (
            <div className="flex">
              <button type="button" onClick={() => setOnly(null)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-[var(--text)] bg-[var(--picked)] px-3 text-[13px] font-medium text-[var(--text)]">
                Not on the website: {only.label.toLowerCase()} ({only.ids.size}) <Icon name="x" size={12} />
              </button>
            </div>
          )}
          {view === 'map' && (
            <PenMap homes={suited} client={forClient} onClient={() => choices.setClient('')} place={place} onPlace={setPlace} size={size} onSize={setSize} fresh={fresh}
              filtered={shownInUse.length > 0 || !!q.trim() || !!fix || !!only} onHomes={(at) => { setListed({ place: at, size }); toList(); }}
              onStreet={(at) => { setPlace(at); setFresh(false); setView('street'); toTop(); }} />
          )}
          {view === 'street' && (
            <div className="flex flex-col gap-1">
              {/* one line on any phone: the map under it fills what is left of the screen */}
              <div className="-mt-1 flex items-center gap-x-4">
                <button type="button" onClick={() => setView('map')} className={`${WORD_LINK} shrink-0`}><Icon name="chevronLeft" size={16} /><span className="sm:hidden">The drawing</span><span className="hidden sm:inline">Back to the drawing</span></button>
                {(isOutside(place) || size !== 'any') && (
                  <button type="button" onClick={() => { setSize('any'); if (isOutside(place)) setPlace(null); }} title="Show every home" className="inline-flex min-h-[36px] min-w-0 items-center gap-1.5 rounded border border-[var(--text)] bg-[var(--picked)] px-3 text-[13px] font-medium text-[var(--text)]">
                    <span className="truncate">Only {[isOutside(place) ? place : null, size === 'any' ? null : sizeLabel(size).toLowerCase()].filter(Boolean).join(', ')}</span><Icon name="x" size={12} className="shrink-0" />
                  </button>
                )}
              </div>
              <MapView properties={street} everyone={everyones.filter(limits.show)} provider={providerFilter === 'any' ? null : providerFilter} onProvider={(k) => setProviderFilter(k ?? 'any')}
                borough={isOutside(place) ? null : place} onBorough={setPlace} onList={() => { if (place) setListed({ place, size }); toList(); }}
                matches={matches} applicants={applicants} providers={providers} choices={choices} renderCard={card} />
              {(heldOff > 0 || (heldToo && (status === 'available' || status === 'void'))) && (
                <p className="m-0 text-[14px] text-[var(--text)]">
                  {heldOff > 0 ? `${heldOff} more ${heldOff === 1 ? 'is' : 'are'} under offer or not ready.` : 'Homes under offer and not ready are on the map too.'}{' '}
                  <button type="button" onClick={() => setHeldToo((v) => !v)} className="min-h-[44px] font-semibold text-[var(--action)] hover:underline">{heldOff > 0 ? `Show ${heldOff === 1 ? 'it' : 'them'} too` : 'Only homes to offer'}</button>
                </p>
              )}
            </div>
          )}
          {onMap ? (<>
            <div className="flex flex-wrap gap-2">{actions}</div>
            {checks}
          </>
          ) : (
            <div className="flex flex-col">
              {rows.slice(0, more.limit).map((p) => <div key={p.id}>{card(p)}</div>)}
              {more.more && (
                <p ref={more.ref} className="m-0 border-t border-[var(--line)] py-4 text-center text-[14px] text-[var(--quiet)]">
                  Showing {more.limit} of {rows.length}.{' '}
                  <button type="button" onClick={more.showAll} className="min-h-[40px] font-semibold text-[var(--action)] hover:underline">Show all {rows.length}</button>
                </p>
              )}
              {rows.length === 0 && (
                <p className="m-0 text-[15px] text-[var(--quiet)]">
                  {activeFilters > 0 || q.trim() || only || fix ? 'No homes match that.' : 'No homes available. Paste a list to add some.'}{' '}
                  {(activeFilters > 0 || q.trim() || only || fix) && (
                    <button type="button" className="min-h-[40px] font-semibold text-[var(--action)] hover:underline"
                      onClick={() => { clearFilters(); setQ(''); setOnly(null); setFix(null); }}>
                      Clear the search and filters
                    </button>
                  )}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Saved lists and purging ────────────────────────────────────────


function SavedLists({ properties, onClose, onMove, moving }: {
  properties: Property[]; onClose: () => void; onMove: (ps: Property[]) => void; moving: boolean;
}) {
  const { toast } = useToast();
  // deleting is red words with a bin, not a row of red boxes
  const bin = 'min-h-0 border-transparent px-2 py-1.5 text-[14px]';
  const del = useDeleteProperties();
  // one list opened to pick single properties out of it
  const [openList, setOpenList] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const pick = (id: string, on: boolean) => setPicked((x) => { const n = new Set(x); if (on) n.add(id); else n.delete(id); return n; });
  // Each paste is saved in one go, so a list is the properties sharing a save time and source.
  const lists = useMemo(() => {
    const by = new Map<string, Property[]>();
    for (const p of properties) {
      const key = `${p.created_at}|${p.source_tag ?? ''}|${isLocalProperty(p.id)}`;
      by.set(key, [...(by.get(key) ?? []), p]);
    }
    return [...by.values()].sort((a, b) => b[0].created_at.localeCompare(a[0].created_at));
  }, [properties]);
  const purgeDays = activeSettings().purgeAfterDays;
  const cutoff = new Date(Date.now() - purgeDays * 86_400_000).toISOString();
  const old = properties.filter((p) => p.created_at < cutoff);
  const done = properties.filter((p) => p.status === 'let' || p.status === 'withdrawn');

  const purge = (ps: Property[], what: string, after?: () => void) => {
    if (ps.length === 0) return;
    if (!window.confirm(`Delete ${what} (${plural(ps.length, 'property', 'properties')})? This takes them off every device and cannot be undone.`)) return;
    del.mutate(ps.map((p) => p.id), {
      onSuccess: () => { toast(`Deleted ${plural(ps.length, 'property', 'properties')}`, 'success'); after?.(); },
      onError: (e) => toast(`Could not delete them: ${(e as Error).message}`, 'danger'),
    });
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-[18px] font-semibold text-[var(--text)]">Saved lists <Help topic="savedLists" /></h2>
          <p className="m-0 mt-1 max-w-[720px] text-[15px] text-[var(--quiet)]">
            Lists are saved to your account, so they show on your phone and any other device you sign in on. Delete them when they go out of date.
          </p>
        </div>
        <button type="button" onClick={onClose} className={`${WORD_LINK} -mt-2 shrink-0`}>Close</button>
      </div>

      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] border-y border-[var(--line)] p-0">
        {lists.map((ps) => {
          const available = ps.filter((p) => p.status === 'void' || p.status === 'under_offer').length;
          const onDevice = ps.filter((p) => isLocalProperty(p.id));
          const key = `${ps[0].created_at}|${ps[0].source_tag ?? ''}|${onDevice.length > 0}`;
          const isOpen = openList === key;
          const chosen = ps.filter((p) => picked.has(p.id));
          const allOn = chosen.length === ps.length;
          return (
            <li key={key} className="flex flex-col">
              <div className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-[200px]">
                  <div className="flex flex-wrap items-center gap-2 text-[15px] font-medium text-[var(--text)]">
                    {ps[0].source_tag ? `From ${ps[0].source_tag}` : 'List'}, saved {shortDate(ps[0].created_at)}
                    {onDevice.length > 0 && <DeviceOnlyTag />}
                  </div>
                  <div className="text-[14px] text-[var(--quiet)]">
                    {ps.length} {ps.length === 1 ? 'property' : 'properties'}, {available} still available
                  </div>
                </div>
                {onDevice.length > 0 && (
                  <Button className="min-h-0 px-3 py-1.5 text-[14px]" disabled={moving} onClick={() => onMove(onDevice)}>
                    Move to your account
                  </Button>
                )}
                <Button className="min-h-0 px-3 py-1.5 text-[14px]" aria-expanded={isOpen}
                  onClick={() => { setOpenList(isOpen ? null : key); setPicked(new Set()); }}>
                  <Icon name="list" size={14} />{isOpen ? 'Done choosing' : 'Choose properties'}
                </Button>
                <Button busy={del.isPending} variant="danger" className={bin} disabled={del.isPending}
                  onClick={() => purge(ps, ps[0].source_tag ? `the list from ${ps[0].source_tag}` : 'this list')}>
                  <Icon name="trash" size={14} />Delete this list
                </Button>
              </div>
              {isOpen && (
                <div className="keel-rise mb-3 flex flex-col gap-2 border-l-2 border-[var(--text)] pl-4">
                  <label className="flex min-h-[40px] items-center gap-2.5 px-3 text-[14px] font-medium text-[var(--text)]">
                    <input type="checkbox" checked={allOn} onChange={(e) => setPicked(e.target.checked ? new Set(ps.map((p) => p.id)) : new Set())}
                      className="h-5 w-5 accent-[var(--action)]" />
                    Tick all {ps.length}
                  </label>
                  <ul className="m-0 flex max-h-[360px] list-none flex-col divide-y divide-[var(--line)] overflow-y-auto border-y border-[var(--line)] p-0">
                    {ps.map((p) => (
                      <li key={p.id}>
                        <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-[14px] hover:bg-[var(--soft)]">
                          <input type="checkbox" checked={picked.has(p.id)} onChange={(e) => pick(p.id, e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--action)]" />
                          <span className="min-w-0">
                            <span className="block break-words text-[var(--text)]">{p.address_line}</span>
                            <span className="block text-[12px] text-[var(--quiet)]">
                              {[p.property_type, rentShown(p), PROPERTY_STATUS_LABEL[p.status]].filter(Boolean).join(', ')}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button busy={del.isPending} variant="danger" className={bin} disabled={!chosen.length || del.isPending}
                      onClick={() => purge(chosen, chosen.length === 1 ? chosen[0].address_line : 'the ticked properties', () => setPicked(new Set()))}>
                      <Icon name="trash" size={14} />{chosen.length ? `Delete ${plural(chosen.length, 'property', 'properties')}` : 'Tick the ones to delete'}
                    </Button>
                    <span className="text-[12px] text-[var(--quiet)]">The rest of the list stays.</span>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button variant="danger" className={bin} disabled={done.length === 0} onClick={() => purge(done, 'let and withdrawn properties')}>
          <Icon name="trash" size={14} />Delete let and withdrawn ({done.length})
        </Button>
        <Button variant="danger" className={bin} disabled={old.length === 0} onClick={() => purge(old, `properties saved over ${purgeDays} days ago`)}>
          <Icon name="trash" size={14} />Delete saved over {purgeDays} days ago ({old.length})
        </Button>
        <Button variant="danger" className={bin} onClick={() => purge(properties, 'every saved property')}>
          <Icon name="trash" size={14} />Delete everything ({properties.length})
        </Button>
      </div>
    </Card>
  );
}

// ── Paste + preview ────────────────────────────────────────────────

type Draft = ParsedProperty & { key: string; include: boolean; duplicate: boolean };

function PasteImport({ existing, applicants, canClose, onClose, onAdded }: {
  existing: Property[];
  applicants: Applicant[];
  canClose: boolean;
  onClose: () => void;
  onAdded: (added: Property[]) => void;
}) {
  const { toast } = useToast();
  const add = useAddProperties();
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const { providers } = useProviders();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [shared, setShared] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);

  const read = () => {
    const r = parsePropertyList(text);
    const have = new Set(existing.map((p) => normAddr(p.address_line)));
    setDrafts(r.properties.map((p, i) => {
      const duplicate = have.has(normAddr(p.address_line));
      return { ...p, key: `${i}-${p.address_line}`, include: !duplicate, duplicate };
    }));
    setShared(r.sharedNotes);
    setSkipped(r.skipped);
  };

  const edit = (key: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds && ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  const chosen = (drafts ?? []).filter((d) => d.include);

  const rows = (): NewProperty[] => chosen.map((d) => ({
    address_line: d.address_line, postcode: d.postcode, area: d.area, borough: d.borough,
    property_type: d.property_type, bedrooms: d.bedrooms, rent_pcm: d.rent_pcm, rent_text: d.rent_text,
    bills: d.bills, furnished: d.furnished, available_from: d.available_from, notes: d.notes,
    source_tag: source.trim() || null,
  }));
  const save = () => add.mutate({ rows: rows(), source: source.trim() }, {
    onSuccess: (added) => { setText(''); setDrafts(null); onAdded(added); },
    onError: (e) => toast(`Could not save the list: ${(e as Error).message}`, 'danger'),
  });

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-[18px] font-semibold text-[var(--text)]">Paste your available properties <Help topic="properties" /></h2>
          <p className="m-0 mt-1 max-w-[720px] text-[15px] text-[var(--quiet)]">
            One property per line or per block, or rows copied from a spreadsheet. Notes that apply to every property,
            like "They are all en-suite rooms" or "Rent is 1-bed LHA", are applied to each one. Lines marked let,
            taken or under offer are skipped. Lists are saved to your account, so they show on your phone too.
          </p>
        </div>
        {canClose && <button type="button" onClick={onClose} className={`${WORD_LINK} -mt-2 shrink-0`}>Close</button>}
      </div>

      {!drafts && (
        <>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder={'Flat 2, 14 Bruce Grove, Tottenham, N17 6RA - Studio - £950 pcm bills inc\n45 Ballards Lane, North Finchley, N12 0DA - 1 bed flat - £1,300 pcm - available now\nUnits 1 & 2, 10 Kings Road, Edmonton N18 2AB - en-suite rooms - 1-bed LHA'}
            className="w-full rounded-md border border-[var(--edge)] bg-[var(--card)] p-3 tabular-nums text-[13px] text-[var(--text)] outline-none focus:border-[var(--action)]"
          />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-[var(--quiet)]">Who is this list from? (optional)</span>
              <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Their tag, e.g. ABC" list="keel-provider-tags"
                className="min-h-[40px] w-[260px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
              <datalist id="keel-provider-tags">{providers.filter((x) => x.active).map((pr) => <option key={pr.id} value={pr.tag}>{pr.name}</option>)}</datalist>
              {source.trim() && providers.length > 0 && (
                <span className="text-[12px] text-[var(--quiet)]">
                  {providerFor({ source_tag: source }, providers) ? `Properties will be from ${providerFor({ source_tag: source }, providers)!.tag} (${providerFor({ source_tag: source }, providers)!.name})` : 'No provider with this tag yet: add one in Settings, Providers'}
                </span>
              )}
            </label>
            <Button variant="primary" onClick={read} disabled={!text.trim()}>Read list and find matches</Button>
          </div>
        </>
      )}

      {drafts && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
            <span className="text-[var(--text)]">Found <strong>{drafts.length}</strong> {drafts.length === 1 ? 'property' : 'properties'}</span>
            {drafts.some((d) => d.duplicate) && <span className="text-[var(--quiet)]">{drafts.filter((d) => d.duplicate).length} already on your list (unticked)</span>}
            {skipped.length > 0 && <span className="text-[var(--quiet)]" title={skipped.join('\n')}>{skipped.length} skipped as let or taken</span>}
            <button type="button" onClick={() => setDrafts(null)} className={`${WORD_LINK} sm:ml-auto`}>Change the text</button>
          </div>

          {shared.length > 0 && (
            <div className="keel-note text-[14px]">
              <strong>Applied to every property: </strong>{shared.join('. ')}
            </div>
          )}

          {drafts.length === 0 && (
            <p className="m-0 text-[15px] text-[var(--quiet)]">
              No properties found. Each property needs an address with a postcode or street, or a type and rent with an area.
            </p>
          )}

          <div className="flex flex-col divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {drafts.map((d) => {
              const top = matchesForProperty(d, applicants);
              return (
                <div key={d.key} className={`flex flex-col gap-2 py-3 ${d.include ? '' : 'opacity-60'}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <input type="checkbox" checked={d.include} onChange={(e) => edit(d.key, { include: e.target.checked })}
                      aria-label={`Include ${d.address_line}`} className="h-5 w-5 accent-[var(--action)]" />
                    <input value={d.address_line} onChange={(e) => edit(d.key, { address_line: e.target.value })}
                      aria-label="Address"
                      className="min-h-[40px] min-w-[220px] flex-1 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 text-[15px] text-[var(--text)]" />
                    {d.duplicate && <span className="keel-due text-[14px]">Already on your list</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-8 text-[13px]">
                    <select value={d.property_type ?? ''} aria-label="Type"
                      onChange={(e) => edit(d.key, { property_type: e.target.value || null, bedrooms: e.target.value ? bedsOfType(e.target.value) : null })}
                      className="min-h-[40px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-1.5 text-[14px] text-[var(--text)]">
                      <option value="">Type not found</option>
                      {[...new Set([...(d.property_type ? [d.property_type] : []), ...TYPE_OPTIONS])].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <input
                      value={d.rent_text ?? ''}
                      aria-label="Rent"
                      placeholder="Rent, e.g. £950 pcm or 1-Bed LHA"
                      onChange={(e) => {
                        const v = e.target.value;
                        const pounds = /£?\s?([\d,]+)/.exec(v);
                        const weekly = /\bp\/?w\b|week/i.test(v);
                        const pcm = /lha/i.test(v) || !pounds ? null : Math.round(Number(pounds[1].replace(/,/g, '')) * (weekly ? 52 / 12 : 1));
                        edit(d.key, { rent_text: v || null, rent_pcm: pcm });
                      }}
                      className="min-h-[40px] w-[190px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-2 tabular-nums text-[14px] text-[var(--text)]"
                    />
                    <LhaChip property={d} />
                    <select value={d.borough ?? ''} aria-label="Borough" onChange={(e) => edit(d.key, { borough: e.target.value || null })}
                      className="min-h-[40px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-1.5 text-[14px] text-[var(--text)]">
                      <option value="">Borough not found</option>
                      {BOROUGHS.map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                    {d.area && <span className="text-[var(--quiet)]">{d.area}</span>}
                    {d.bills && <span className="text-[var(--quiet)]">Bills: {d.bills}</span>}
                    {d.furnished && <span className="text-[var(--quiet)]">{d.furnished}</span>}
                    {d.available_from && <span className="text-[var(--quiet)]">From {shortDate(d.available_from)}</span>}
                    {d.warnings.map((w) => (
                      <span key={w} className="keel-due">{w}</span>
                    ))}
                  </div>
                  <div className="pl-8 text-[13px]">
                    {top.length === 0 ? (
                      <span className="text-[var(--quiet)]">No matching clients yet</span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text)]">
                        {top.slice(0, 3).map((m) => (
                          <span key={m.applicant.id} className="inline-flex items-center gap-1.5">
                            <StrengthBadge s={m.strength} /> {m.applicant.full_name}
                          </span>
                        ))}
                        {top.length > 3 && <span className="text-[var(--quiet)]">and {top.length - 3} more</span>}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Stays on screen while scrolling a long list, so Save is always in reach */}
          <div className="sticky bottom-[var(--dock)] z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-[var(--line)] bg-[var(--card)] px-5 py-3">
            <span className="mr-auto text-[15px] text-[var(--text)]">
              <strong>{chosen.length}</strong> of {plural(drafts.length, 'property', 'properties')} ticked
            </span>
            <Button onClick={() => setDrafts(null)}>Back</Button>
            <Button busy={add.isPending} variant="primary" onClick={save} disabled={chosen.length === 0 || add.isPending}>
              {add.isPending ? 'Saving…' : `Save ${plural(chosen.length, 'property', 'properties')}`}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

function StrengthBadge({ s }: { s: Strength }) {
  return <span className="shrink-0 font-semibold" style={{ color: STRENGTH[s].fg }}>{STRENGTH[s].label}</span>;
}
