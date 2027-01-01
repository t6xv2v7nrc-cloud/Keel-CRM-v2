import { Link } from 'react-router-dom';
import { Card, CardHeader, Empty, Help, Ruled } from '../../components/ui';
import { money, moneyFee } from '../../lib/format';
import { basisRule, LANDLORD, POTENTIAL_STEPS } from '../../lib/money';
import type { Potential, PotentialTotals } from '../../lib/money';
import { DEAL_LABEL, shortAddress, viewingWhen } from '../../lib/progress';
import type { Applicant, DealStatus } from '../../lib/types';

/** Fees that could come in, furthest along first: accepted, offer made, viewed, viewing booked. */
export function PotentialList({ pots, byId, totals }: { pots: Potential[]; byId: Map<string, Applicant>; totals: PotentialTotals }) {
  if (pots.length === 0) {
    return (
      <Ruled title="Viewings and offers">
        <Empty title="No potential fees yet">
          When a viewing is booked for a client, the letting fee they could bring in shows here. Book viewings from a client's Progress.
        </Empty>
      </Ruled>
    );
  }
  const steps = [...POTENTIAL_STEPS].reverse() as DealStatus[];
  return (
    <Ruled title="Viewings and offers">
      <p className="m-0 border-b border-[var(--line)] py-3 text-[15px] leading-snug text-[var(--quiet)]">
        <strong className="text-[var(--text)]">{money(totals.total)}</strong> could come in from {totals.count} {totals.count === 1 ? 'client' : 'clients'} with a viewing booked or further
        {totals.likelyCount ? `, ${money(totals.likely)} of it from offers made or accepted` : ''}
        {totals.unpriced ? `. ${totals.unpriced} ${totals.unpriced === 1 ? 'fee is' : 'fees are'} not known yet (no usual fee for the payer, or no rent)` : ''}
        .{' '}
        <Help topic="potential" />
      </p>
      {steps.map((step) => {
        const group = pots.filter((p) => p.deal.status === step);
        if (!group.length) return null;
        const sum = group.reduce((s, p) => s + (p.amount ?? 0), 0);
        const unknown = group.filter((p) => p.amount == null).length;
        return (
          <Card fold={`finances.potential.${step}`} key={step}>
            <CardHeader title={DEAL_LABEL[step]} sub={`${group.length} ${group.length === 1 ? 'client' : 'clients'}, ${unknown === group.length ? 'fee not known' : `${money(sum)}${unknown ? ` and ${unknown} not known` : ''}`}`} />
            <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
              {group.map((p) => {
                const client = byId.get(p.deal.applicant_id);
                return (
                  <li key={p.deal.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                    <span className="min-w-[110px] tabular-nums text-[17px] font-semibold text-[var(--text)]">{p.amount != null ? moneyFee(p.amount) : 'Not known'}</span>
                    <div className="min-w-[200px] flex-1">
                      <div className="text-[15px] font-medium text-[var(--text)]">
                        {client ? <Link to={`/applicants/${client.id}`} className="font-semibold text-[var(--action)] hover:underline">{client.full_name}</Link> : 'Client'}, {shortAddress(p.deal.address)}
                      </div>
                      <div className="text-[13px] text-[var(--quiet)]">
                        {[p.payer === LANDLORD ? 'from the landlord' : `from ${p.payer}`,
                          p.basis && p.rate != null ? `${p.basis === 'fixed' ? 'usual fee' : basisRule(p.basis, p.rate)}${p.basis !== 'fixed' && p.rent ? ` at ${money(p.rent)} pcm` : ''}` : 'no usual fee set',
                          p.deal.status === 'viewing' && p.deal.viewing_at ? `viewing ${viewingWhen(p.deal.viewing_at)}` : null,
                        ].filter(Boolean).join(', ')}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </Ruled>
  );
}
