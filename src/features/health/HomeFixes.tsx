// Putting a home right from Data health. Each save is the one the home's own card makes, with its line on its history.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui';
import { PROPERTY_STATUS_LABEL, useConfirmHomes, useSetLhaArea, useSetPropertyProvider, useSetPropertyStatus, useUpdateProperty } from '../../lib/hooks';
import type { HealthItem } from '../../lib/dataHealth';
import { shortDate } from '../../lib/format';
import { ACCOMMODATION_LABEL } from '../../lib/propertyChecks';
import { bedsOfType, rentFrom, rentWords, TYPE_OPTIONS } from '../../lib/propertyEdit';
import { hasNumber } from '../../lib/propertyHealth';
import { providerFor } from '../../lib/requests';
import type { AccommodationType, Property, Provider } from '../../lib/types';
import { AreaChoices, BrmaSelect } from '../properties/Lha';
import { areaDoubt } from '../../lib/lha';
import { areasDisagree } from '../../lib/propertyHealth';
import { Do, Line, Pick, Quiet } from './pieces';
import { box, small, useSaid } from './styles';

export function StatusFix({ p, item }: { p: Property; item: HealthItem }) {
  const save = useSetPropertyStatus(), said = useSaid();
  const to = (item.suggest?.patch as Partial<Property> | undefined)?.status;
  if (!to) return null;
  return (
    <Line>
      <Do type="button" busy={save.isPending} onClick={() => save.mutate({ p, status: to }, said(`${p.address_line}: ${PROPERTY_STATUS_LABEL[to].toLowerCase()}`))}>{item.suggest!.words}</Do>
      <Quiet>It says {PROPERTY_STATUS_LABEL[p.status].toLowerCase()} now.</Quiet>
    </Line>
  );
}

export function StillThereFix({ p }: { p: Property }) {
  const save = useConfirmHomes(), said = useSaid();
  const going = save.isPending && !!save.variables?.gone.length;
  return (
    <Line>
      <Do type="button" busy={save.isPending && !going} disabled={save.isPending} onClick={() => save.mutate({ free: [p], gone: [] }, said(`${p.address_line}: confirmed`))}>Still available</Do>
      <Button type="button" className={small} busy={going} disabled={save.isPending} onClick={() => save.mutate({ free: [], gone: [p] }, said(`${p.address_line}: taken off`))}>It has gone</Button>
    </Line>
  );
}

export function ProviderFix({ p, providers }: { p: Property; providers: Provider[] }) {
  const save = useSetPropertyProvider(), said = useSaid();
  return <Pick label={`Provider of ${p.address_line}`} first="Pick whose it is" busy={save.isPending} options={providers.map((v): [string, string] => [v.id, v.active ? v.name : `${v.name} (switched off)`])}
    onPick={(id) => { const v = providers.find((x) => x.id === id); if (v) save.mutate({ properties: [p], provider: v }, said(`${p.address_line}: ${v.name}`)); }} />;
}

export function TypeFix({ p }: { p: Property }) {
  const save = useUpdateProperty(), said = useSaid();
  return <Pick label={`Type of ${p.address_line}`} first="Pick its type" busy={save.isPending} options={TYPE_OPTIONS.map((t): [string, string] => [t, t])}
    onPick={(t) => save.mutate({ p, next: { ...p, property_type: t, bedrooms: bedsOfType(t) } }, said(`${p.address_line}: ${t}`))} />;
}

export function RentFix({ p }: { p: Property }) {
  const [v, setV] = useState(rentWords(p));
  const save = useUpdateProperty(), said = useSaid();
  const rent = rentFrom(v);
  const ok = rent.rent_pcm != null || /lha/i.test(v);
  return (
    <Line onSubmit={() => save.mutate({ p, next: { ...p, ...rent } }, said(`${p.address_line}: rent saved`))}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Such as £1,100 pcm" aria-label={`Rent of ${p.address_line}`} className={`${box} flex-1 basis-[180px] sm:max-w-[240px]`} />
      <Do type="submit" busy={save.isPending} disabled={!ok || v.trim() === rentWords(p)}>Save the rent</Do>
    </Line>
  );
}

export function AreaFix({ p }: { p: Property }) {
  const save = useSetLhaArea(), said = useSaid();
  return <BrmaSelect value="" placeholder="Pick its LHA area" label={`LHA area of ${p.address_line}`} className={`${box} w-full sm:w-[260px]`} onChange={(area) => { if (area) save.mutate({ properties: [p], area }, said(`${p.address_line}: ${area}`)); }} />;
}

/** An area nobody is sure of, or set differently from a home nearby: the ones it could be, to tap. */
export function AreaDoubtFix({ p, homes }: { p: Property; homes: Property[] }) {
  return <AreaChoices homes={[p]} options={areaDoubt(p)?.options ?? areasDisagree(homes).find((x) => x.property.id === p.id)?.options ?? []} />;
}

export function KitchenFix({ p }: { p: Property }) {
  const save = useUpdateProperty(), said = useSaid();
  return <Line>{(Object.keys(ACCOMMODATION_LABEL) as AccommodationType[]).map((k) => (
    <Button type="button" key={k} className={small} busy={save.isPending && save.variables?.next.accommodation_type === k} disabled={save.isPending}
      onClick={() => save.mutate({ p, next: { ...p, accommodation_type: k } }, said(`${p.address_line}: ${ACCOMMODATION_LABEL[k].toLowerCase()}`))}>{ACCOMMODATION_LABEL[k]}</Button>
  ))}</Line>;
}

const FLOORS: Array<[string, string]> = [['0', 'Ground floor'], ...Array.from({ length: 20 }, (_, i): [string, string] => [String(i + 1), `Floor ${i + 1}`]), ['-1', 'Basement']];
/** The floor and the lift are saved together: picking the floor alone would take the home off the list with the lift unasked. */
export function FloorFix({ p }: { p: Property }) {
  const [floor, setFloor] = useState(p.floor == null ? '' : String(p.floor));
  const [lift, setLift] = useState(p.lift == null ? '' : p.lift ? 'yes' : 'no');
  const save = useUpdateProperty(), said = useSaid();
  return (
    <Line onSubmit={() => save.mutate({ p, next: { ...p, floor: floor === '' ? null : Number(floor), lift: lift === '' ? null : lift === 'yes' } }, said(`${p.address_line}: saved`))}>
      <select value={floor} onChange={(e) => setFloor(e.target.value)} aria-label={`Floor of ${p.address_line}`} className={box}>
        <option value="">Which floor</option>{FLOORS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {floor !== '0' && (
        <select value={lift} onChange={(e) => setLift(e.target.value)} aria-label={`Is there a lift at ${p.address_line}`} className={box}>
          <option value="">Lift not known</option><option value="yes">Has a lift</option><option value="no">No lift</option>
        </select>
      )}
      <Do type="submit" busy={save.isPending} disabled={floor === '' && lift !== 'yes'}>Save</Do>
    </Line>
  );
}

export function PhotosFix({ p }: { p: Property }) {
  const [link, setLink] = useState('');
  const save = useUpdateProperty(), said = useSaid();
  const url = link.trim();
  return (
    <Line onSubmit={() => save.mutate({ p, next: { ...p, has_media: true, media_url: url } }, said(`${p.address_line}: link saved`))}>
      <Button type="button" className={small} busy={save.isPending} onClick={() => save.mutate({ p, next: { ...p, has_media: true } }, said(`${p.address_line}: saved`))}>I have them</Button>
      <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="or paste a link to them" aria-label={`Photos or video of ${p.address_line}`} className={`${box} flex-1 basis-[180px]`} />
      <Button type="submit" className={small} disabled={save.isPending || !/^https?:\/\/\S+$/.test(url)}>Save the link</Button>
    </Line>
  );
}

/** One address on the list more than once, side by side: keep one (the others come off the list, nothing is deleted), or add
 *  the door numbers if they are two homes. */
export function SameAddressFix({ homes, providers }: { homes: Property[]; providers: Provider[] }) {
  const save = useConfirmHomes(), said = useSaid();
  const keep = (p: Property) => {
    const gone = homes.filter((x) => x.id !== p.id);
    if (window.confirm(`Keep this one and take the other${gone.length > 1 ? 's' : ''} off the list?\n\n${p.address_line}\n\nNothing is deleted: ${gone.length > 1 ? 'they are' : 'it is'} marked as withdrawn, and you can put ${gone.length > 1 ? 'them' : 'it'} back on Properties.`)) save.mutate({ free: [], gone, why: 'on the list twice, the other one kept' }, said('One kept, the rest taken off'));
  };
  return (
    <ul className="m-0 grid list-none gap-x-6 gap-y-4 p-0 sm:grid-cols-2">
      {homes.map((p) => {
        const facts: Array<[string, string]> = [['Rent', rentWords(p) || 'Not known'], ['Type', p.property_type ?? 'Not stated'], ['Provider', providerFor(p, providers)?.name ?? p.source_tag ?? 'Not set'],
          ['Added', shortDate(p.created_at)], ['Confirmed', p.availability_confirmed_at ? shortDate(p.availability_confirmed_at) : 'Never']];
        return (
          <li key={p.id} className="flex min-w-0 flex-col gap-2 border-l-2 border-[var(--edge)] pl-3">
            <span className="text-[14px] font-medium text-[var(--text)]">{p.address_line}</span>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
              {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-[var(--quiet)]">{k}</dt><dd className="m-0 min-w-0 break-words text-[var(--text)]">{v}</dd></div>)}
            </dl>
            <Line><Button type="button" className={small} disabled={save.isPending} onClick={() => keep(p)}>Keep this one</Button></Line>
            {!hasNumber(p) && <AddressFix p={p} />}
          </li>
        );
      })}
    </ul>
  );
}

function AddressFix({ p }: { p: Property }) {
  const [v, setV] = useState(p.address_line);
  const save = useUpdateProperty(), said = useSaid();
  return (
    <Line onSubmit={() => save.mutate({ p, next: { ...p, address_line: v.trim() } }, said('Address saved'))}>
      <input value={v} onChange={(e) => setV(e.target.value)} aria-label={`Full address of ${p.address_line}`} className={`${box} flex-1 basis-[180px]`} />
      <Button type="submit" className={small} busy={save.isPending} disabled={!v.trim() || v.trim() === p.address_line}>Save the address</Button>
    </Line>
  );
}

export const HomeLink = ({ p, children }: { p: Property; children: string }) => <Link to={`/properties?q=${encodeURIComponent(p.address_line)}`} className="font-medium text-[var(--text)] underline-offset-2 hover:underline">{children}</Link>;
