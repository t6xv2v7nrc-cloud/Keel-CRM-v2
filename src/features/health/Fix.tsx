// The fix that goes with each check on Data health. `open`: going through them one at a time, so nothing is behind a button.

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui';
import { useSayRight, useTakeOut } from '../../lib/healthHooks';
import type { HealthCheck, HealthItem } from '../../lib/dataHealth';
import { FixEmail } from '../pipeline/EmailsToFix';
import { GroupCard } from '../pipeline/Duplicates';
import { viewFor } from './useHealth';
import type { HealthData } from './useHealth';
import { AssignFix, BinFix, BirthFix, CouncilFix, GapsFix, HouseholdFix, IceFix, PageLink, PhoneFix, SpokenFix, StepFix, TakeSuggestion } from './ClientFixes';
import { areaDoubt } from '../../lib/lha';
import { AreaDoubtFix, AreaFix, FloorFix, HomeLink, KitchenFix, PhotosFix, ProviderFix, RentFix, SameAddressFix, StatusFix, StillThereFix, TypeFix } from './HomeFixes';
import { AmountFix, LooseFix, MovedInFix, OwedDateFix, PlacementFix, TwoPlacementsFix } from './MoneyFixes';
import { BouncedFix, CouncilNameFix, ListedTwiceFix, MailboxFix, TookOverFix } from './CouncilFixes';
import { Line } from './pieces';
import { small, useSaid } from './styles';

const link = 'text-[13px] font-medium text-[var(--action)] underline-offset-2 hover:underline';

function fixFor(check: HealthCheck, item: HealthItem, h: HealthData, open: boolean): ReactNode {
  const a = item.entity === 'applicant' ? h.clients.get(item.id) : undefined;
  const p = item.entity === 'property' ? h.homes.get(item.id) : undefined;
  const o = item.entity === 'officer' ? h.officers.get(item.id) : undefined;
  const email = check.key === 'emails' ? h.emails.get(item.also?.[0] ?? '') : undefined;
  if (email) return <FixEmail b={email} />;
  if (check.key === 'sensitive') return a ? <TakeOutFix entity="applicant" record={a} /> : p ? <TakeOutFix entity="property" record={p} /> : null;
  if (a) {
    const view = check.group === 'Money' ? viewFor(item, h) : null;
    const owed = h.receivables.find((r) => r.id === item.also?.[0]);
    switch (check.key) {
      case 'gaps': return <GapsFix a={a} open={open} />;
      case 'phone': return <PhoneFix a={a} />;
      case 'birth': return <BirthFix a={a} />;
      case 'age_band': return <div className="flex flex-col gap-2"><Line><TakeSuggestion a={a} item={item} note="Age group changed to fit their date of birth" /></Line><BirthFix a={a} clear={false} /></div>;
      case 'household': return <HouseholdFix a={a} item={item} open={open} />;
      case 'no_reply': return <SpokenFix a={a} />;
      case 'step_undated': case 'no_step': return <StepFix a={a} />;
      case 'council': case 'council_officer': return <CouncilFix a={a} item={item} />;
      case 'ice': return <IceFix a={a} />;
      case 'unassigned': return <AssignFix a={a} />;
      case 'duplicates': { const g = h.duplicates.get(a.id); return g ? <GroupCard bare g={g} ready={h.mergeReady} canUndo={h.isOwner} /> : null; }
      case 'placed_twice': return <TwoPlacementsFix a={a} h={h} />;
      case 'placed_loose': return <LooseFix a={a} item={item} h={h} />;
      case 'placed_none': { const v = h.placements.find((x) => x.deal.applicant_id === a.id); return v ? <PlacementFix a={a} view={v} h={h} open={open} /> : <MovedInFix a={a} h={h} />; }
      case 'no_amount': return view ? <AmountFix a={a} view={view} h={h} /> : null;
      case 'no_split_written': case 'splits': case 'signups': return view ? <PlacementFix a={a} view={view} h={h} open={open} /> : null;
      case 'owed_undated': return owed ? <OwedDateFix r={owed} field="due_on" /> : null;
      case 'paid_undated': return owed ? <OwedDateFix r={owed} field="paid_on" /> : null;
      default: return null;
    }
  }
  if (p) {
    switch (check.key) {
      case 'home_status': return <StatusFix p={p} item={item} />;
      case 'home_long': case 'home_stale': return <StillThereFix p={p} />;
      case 'home_provider': return <ProviderFix p={p} providers={h.providers} />;
      case 'home_type': return <TypeFix p={p} />;
      case 'home_rent': case 'home_odd_rent': return <RentFix p={p} />;
      case 'home_area': return areaDoubt(p)?.options.length ? <AreaDoubtFix p={p} homes={[]} /> : <AreaFix p={p} />;
      case 'home_doubt': case 'home_area_two': return <AreaDoubtFix p={p} homes={[...h.homes.values()]} />;
      case 'home_kitchen': return <KitchenFix p={p} />;
      case 'home_floor': return <FloorFix p={p} />;
      case 'home_photos': return <PhotosFix p={p} />;
      case 'home_twice': return <SameAddressFix homes={[p, ...(item.also ?? []).map((id) => h.homes.get(id)).filter((x) => !!x)]} providers={h.providers} />;
      default: return null;
    }
  }
  if (o) {
    switch (check.key) {
      case 'officer_bounced': return <BouncedFix o={o} />;
      case 'officer_left': return <TookOverFix o={o} item={item} check={check} />;
      case 'officer_twice': return <ListedTwiceFix officers={[o, ...(item.also ?? []).map((id) => h.officers.get(id)).filter((x) => !!x)]} />;
      default: return null;
    }
  }
  if (item.entity === 'council') return check.key === 'council_names' ? <CouncilNameFix item={item} officers={h.officers} /> : <MailboxFix council={item.id} gap={h.gaps.get(item.id)} />;
  if (item.entity === 'inbox') { const i = h.inbox.get(item.id); return i ? <BinFix i={i} /> : null; }
  if (item.id === 'lha') return <Link to="/settings?tab=team#lha" className={link}>Load the rates in Team settings</Link>;
  if (item.id === 'website') return <a href="https://keellettings.com" target="_blank" rel="noreferrer" className={link}>Open the website and try the form</a>;
  return <span className="text-[13px] text-[var(--quiet)]">They run on Netlify by themselves. If this stays for a day, tell whoever looks after Keel.</span>;
}

/** Who or what it is: the name opens their page. */
export function ItemName({ item, h }: { item: HealthItem; h: HealthData }) {
  if (item.entity === 'applicant') return <PageLink to={`/applicants/${item.id}`}>{item.name}</PageLink>;
  const p = item.entity === 'property' ? h.homes.get(item.id) : null;
  if (p) return <HomeLink p={p}>{item.name}</HomeLink>;
  const said = item.entity === 'inbox' ? h.inbox.get(item.id)?.extraction?.applicant?.full_name?.trim() : null;
  return <span className="font-medium text-[var(--text)]">{said ? `${said}, ${item.name.replace(/^Arrived/, 'arrived')}` : item.name}</span>;
}

export function Fix({ check, item, h, open = false }: { check: HealthCheck; item: HealthItem; h: HealthData; open?: boolean }) {
  return <>{fixFor(check, item, h, open)}{check.mayBeRight && <Right check={check} item={item} />}</>;
}

/** "That's right": Keel has got it wrong, so it stops asking. */
function Right({ check, item }: { check: HealthCheck; item: HealthItem }) {
  const save = useSayRight(), said = useSaid();
  return (
    <button type="button" disabled={save.isPending} onClick={() => save.mutate({ check, item }, said(`${item.name}: Keel will not ask again`))}
      className="self-start rounded py-1 text-left text-[13px] font-medium text-[var(--action)] underline-offset-2 hover:underline disabled:opacity-50 pointer-coarse:min-h-[44px]">
      {save.isPending ? 'Saving…' : "That's right, stop asking"}
    </button>
  );
}

function TakeOutFix({ entity, record }: Parameters<ReturnType<typeof useTakeOut>['mutate']>[0]) {
  const save = useTakeOut(), said = useSaid();
  const go = () => { if (window.confirm('Take the number out of their notes and timeline?\n\nIt cannot be brought back. Every other word stays. If you still need it, look at their page first.')) save.mutate({ entity, record }, said('Taken out')); };
  return <Line><Button type="button" variant="danger" className={small} busy={save.isPending} onClick={go}>Take it out</Button></Line>;
}
