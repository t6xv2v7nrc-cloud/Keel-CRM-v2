// Putting the money right from Data health: the same forms Finances has, and two placement records side by side.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui';
import { useMoveDeal, useSaveReceivable } from '../../lib/hooks';
import { useKeepPlacement, useLinkPlacement } from '../../lib/healthHooks';
import { openCard } from '../../lib/collapse';
import { clientFold } from '../../lib/clientLayout';
import { todayIso } from '../../lib/calls';
import { money, shortDate } from '../../lib/format';
import { fromHousingOfficer, incentiveFor, lettingFeeFor, placementOf } from '../../lib/money';
import type { ReceivableDraft } from '../../lib/money';
import { FEE_TYPE_WORDS, INVOICER_WORDS, ROUTE_WORDS } from '../../lib/placements';
import type { Placement, PlacementView } from '../../lib/placements';
import { isLive, shortAddress } from '../../lib/progress';
import { councilOf } from '../../lib/search';
import type { HealthItem } from '../../lib/dataHealth';
import type { Applicant, Deal, Receivable } from '../../lib/types';
import { PlacementPanel } from '../money/Placement';
import { ReceivableForm } from '../money/Money';
import type { HealthData } from './useHealth';
import { Line, Pick, Quiet } from './pieces';
import { box, small, useSaid } from './styles';

export function PlacementFix({ a, view, h, open }: { a: Applicant; view: PlacementView; h: HealthData; open: boolean }) {
  const [adding, setAdding] = useState<ReceivableDraft | null>(null);
  const [filling, setFilling] = useState(false);
  const { base } = placementOf(a.id, h.deals, h.properties, h.providers);
  const officer = fromHousingOfficer(a);
  if (!open && !filling) return <Line><Button type="button" className={small} onClick={() => setFilling(true)}>Finish the sign-up</Button><Quiet>{shortAddress(view.deal.address)}{view.deal.move_in_on ? `, moved in ${shortDate(view.deal.move_in_on)}` : ''}</Quiet></Line>;
  return (
    <div className="flex flex-col gap-3">
      {adding && <ReceivableForm initial={adding} council={councilOf(a)} onDone={() => setAdding(null)} />}
      <PlacementPanel bare view={view} full={h.placementsFull} providers={h.providers} council={councilOf(a)} defaultRoute={officer ? 'officer' : null} startOpen onSaved={() => setFilling(false)}
        onAddIncentive={adding ? undefined : () => setAdding(incentiveFor({ ...base, council: councilOf(a), fromOfficer: officer }))} />
    </div>
  );
}

/** A placement with nothing on Finances: add its fee or incentive, or the amount that is missing. */
export function AmountFix({ a, view, h }: { a: Applicant; view: PlacementView; h: HealthData }) {
  const [form, setForm] = useState<{ draft: ReceivableDraft; was: Receivable | null } | null>(null);
  const { base, provider, rentPcm } = placementOf(a.id, h.deals, h.properties, h.providers);
  const own = { ...base, dealId: view.deal.id, address: view.deal.address, signUpOn: view.deal.move_in_on ?? base.signUpOn };
  const add = (r: Receivable | null, draft: ReceivableDraft) => setForm({ draft: r ?? draft, was: r });
  if (form) return <ReceivableForm initial={form.draft} was={form.was} council={councilOf(a)} onDone={() => setForm(null)} />;
  return (
    <Line>
      <Button type="button" className={small} onClick={() => add(view.fee, lettingFeeFor({ ...own, provider, rentPcm }))}>{view.fee ? 'Fill in the letting fee' : 'Add the letting fee'}</Button>
      <Button type="button" className={small} onClick={() => add(view.incentive, incentiveFor({ ...own, council: councilOf(a), fromOfficer: fromHousingOfficer(a) }))}>{view.incentive ? 'Fill in the incentive' : 'Add the incentive'}</Button>
    </Line>
  );
}

/** Someone placed with no home marked as moved in: say which one and when, as Progress does, and the record is made. */
export function MovedInFix({ a, h }: { a: Applicant; h: HealthData }) {
  const navigate = useNavigate();
  const theirs = h.deals.filter((d) => d.applicant_id === a.id && isLive(d));
  const [id, setId] = useState(theirs.length === 1 ? theirs[0].id : '');
  const [on, setOn] = useState('');
  const move = useMoveDeal(), said = useSaid();
  const page = () => { openCard(clientFold('progress')); navigate(`/applicants/${a.id}`); };
  if (!theirs.length) return <Line><Quiet>No home is marked as theirs yet.</Quiet><Button type="button" className={small} onClick={page}>Add it on their page</Button></Line>;
  const deal = theirs.find((d) => d.id === id);
  const go = () => {
    if (!deal) return;
    const property = h.properties.find((p) => (deal.property_id ? p.id === deal.property_id : p.address_line === deal.address)) ?? null;
    move.mutate({ applicant: a, deal, to: 'moved_in', moveInOn: on, allDeals: h.deals, property }, said(`${a.full_name}: moved in, and their placement recorded`));
  };
  return (
    <Line onSubmit={go}>
      <Pick label={`Where ${a.full_name} moved in`} first="Where they moved in" value={id} options={theirs.map((d): [string, string] => [d.id, shortAddress(d.address)])} onPick={setId} />
      <input type="date" value={on} max={todayIso()} onChange={(e) => setOn(e.target.value)} aria-label="The day they moved in" className={box} />
      <Button type="submit" variant="primary" className={small} busy={move.isPending} disabled={!deal || !on}>They moved in</Button>
    </Line>
  );
}

/** A date that is missing on a fee or incentive: when it is due, or the day it was paid. */
export function OwedDateFix({ r, field }: { r: Receivable; field: 'due_on' | 'paid_on' }) {
  const [v, setV] = useState('');
  const save = useSaveReceivable(), said = useSaid();
  const paid = field === 'paid_on';
  return (
    <Line onSubmit={() => save.mutate({ draft: { ...r, [field]: v }, was: r }, said(`${paid ? 'Paid' : 'Due'} ${shortDate(v)}`))}>
      <input type="date" value={v} max={paid ? todayIso() : undefined} onChange={(e) => setV(e.target.value)} aria-label={paid ? 'The day it was paid' : 'The day it is due'} className={box} />
      <Button type="submit" variant="primary" className={small} busy={save.isPending} disabled={!v}>{paid ? 'Save the day it was paid' : 'Save the due date'}</Button>
    </Line>
  );
}

const facts = (p: Placement, deals: Deal[], provider: string | null): Array<[string, string]> => {
  const deal = deals.find((d) => d.id === p.deal_id);
  return [
    ['Home', deal ? shortAddress(deal.address) : 'Not on a move-in'], ['Moved in', p.move_in_date ? shortDate(p.move_in_date) : 'Not set'], ['Rent', p.rent_pcm != null ? money(p.rent_pcm) : 'Not set'],
    ['Partner', provider ?? 'Not set'], ['Route', p.route ? ROUTE_WORDS[p.route] : 'Not set'], ['Keel is paid', p.fee_type ? FEE_TYPE_WORDS[p.fee_type] : 'Not set'],
    ['Invoices the council', p.invoiced_by ? INVOICER_WORDS[p.invoiced_by] : 'Not set'], ["Keel's share", p.keel_share_pct != null ? `${p.keel_share_pct}%` : 'Not set'],
    ['Split in writing', p.split_agreed_in_writing ? 'Yes' : 'No'], ['Council', p.council ?? 'Not set'], ['Made', shortDate(p.created_at)],
  ];
};

/** Two placement records for one client, side by side. What differs is in bold; the one taken off is written on their timeline first. */
export function TwoPlacementsFix({ a, h }: { a: Applicant; h: HealthData }) {
  const save = useKeepPlacement(), said = useSaid();
  const rows = h.placementRows.filter((p) => p.applicant_id === a.id);
  const nameOf = (p: Placement) => h.providers.find((v) => v.id === p.provider_id)?.name ?? null;
  const shown = rows.map((p) => facts(p, h.deals, nameOf(p)));
  const differs = (i: number) => new Set(shown.map((f) => f[i][1])).size > 1;
  const deal = h.deals.find((d) => d.applicant_id === a.id && d.status === 'moved_in') ?? null;
  const keep = (p: Placement) => {
    const gone = rows.filter((x) => x.id !== p.id);
    const held = gone.map((g) => [...facts(g, h.deals, nameOf(g)).filter(([, v]) => v !== 'Not set' && v !== 'Not on a move-in').map(([k, v]) => `${k.toLowerCase()} ${v}`), g.notes?.trim() ? `notes "${g.notes.trim()}"` : null].filter(Boolean).join(', ')).join('; ');
    if (window.confirm(`Keep this record and delete the other${gone.length > 1 ? 's' : ''}?\n\nEverything the other${gone.length > 1 ? 's hold' : ' holds'} is written on ${a.full_name}'s timeline first. Their fees and incentives on Finances are not touched.`)) save.mutate({ keep: p, gone, deal, held }, said('One record kept'));
  };
  return (
    <ul className="m-0 grid list-none gap-x-6 gap-y-4 p-0 sm:grid-cols-2">
      {rows.map((p, r) => (
        <li key={p.id} className="flex min-w-0 flex-col gap-2 border-l-2 border-[var(--line-strong)] pl-3">
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
            {shown[r].map(([k, v], i) => <div key={k} className="contents"><dt className="text-[var(--ink-muted)]">{k}</dt><dd className={`m-0 min-w-0 break-words text-[var(--ink)] ${differs(i) ? 'font-semibold' : ''}`}>{v}</dd></div>)}
          </dl>
          <Line><Button type="button" className={small} disabled={save.isPending} onClick={() => keep(p)}>Keep this one</Button></Line>
        </li>
      ))}
    </ul>
  );
}

/** A placement record on no move-in: put it on the client's own, when they have one. */
export function LooseFix({ a, item, h }: { a: Applicant; item: HealthItem; h: HealthData }) {
  const navigate = useNavigate();
  const save = useLinkPlacement(), said = useSaid();
  const row = h.placementRows.find((p) => p.id === item.also?.[0]);
  const taken = new Set(h.placementRows.map((p) => p.deal_id));
  const deal = h.deals.find((d) => d.applicant_id === a.id && d.status === 'moved_in' && !taken.has(d.id));
  if (row && deal) return <Line><Button type="button" variant="primary" className={small} busy={save.isPending} onClick={() => save.mutate({ placement: row, deal }, said('Put with their move-in'))}>Put it with their move-in at {shortAddress(deal.address)}</Button></Line>;
  return <Line><Quiet>Mark the home they moved into on Progress, and the two can be put together.</Quiet><Button type="button" className={small} onClick={() => { openCard(clientFold('progress')); navigate(`/applicants/${a.id}`); }}>Open their page</Button></Line>;
}
