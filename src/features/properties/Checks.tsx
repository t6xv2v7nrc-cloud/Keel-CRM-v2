import { useState } from 'react';
import { Button, Icon, useToast } from '../../components/ui';
import { useConfirmAvailable, useSetPropertyReady } from '../../lib/hooks';
import { availabilityOf, daysSinceConfirmed } from '../../lib/recheck';
import { billsWords } from '../../lib/whatsapp';
import { criteriaWords } from '../../lib/propertyEdit';
import { dayWords } from '../../lib/format';
import { isLocalProperty } from '../../lib/localProperties';
import { ACCOMMODATION_LABEL, checksFor, floorWords, SUITS_LABEL } from '../../lib/propertyChecks';
import type { Flag } from '../../lib/propertyChecks';
import type { Property } from '../../lib/types';

/** A flag in words, never colour alone: "Papers lapsed", "Marked not ready: waiting for the EICR". */
export function FlagWords({ flag }: { flag: Flag }) {
  const red = flag.tone === 'red';
  return (
    <span className={`inline-flex max-w-full items-start gap-1.5 text-[14px] font-medium ${red ? 'text-[var(--danger)]' : 'keel-due'}`} title={flag.detail}>
      {red && <Icon name="alert" size={14} className="mt-[3px] shrink-0" />}
      <span className="min-w-0">{flag.words}{flag.detail ? <span className="font-normal">: {flag.detail}</span> : null}</span>
    </span>
  );
}

/** Under a home's rent: anything to check, what kind of place it is, whether it is ready to send (that is the standard: the
 *  suppliers see to the papers) and when it was last confirmed as still free. */
export function PropertyChecks({ property }: { property: Property }) {
  const c = checksFor(property);
  const { toast } = useToast();
  // the kind of place only when set by hand (its type already says the rest), who it suits only when marked
  const facts = [
    c.accommodation && !c.accommodation.estimated ? ACCOMMODATION_LABEL[c.accommodation.type] : null,
    c.suits.length ? `Suits ${c.suits.map((s) => SUITS_LABEL[s]).join(', ')}` : null,
    floorWords(property.floor, property.lift),
    billsWords(property),
    property.female_only ? 'Women only' : null,
    property.landlord_criteria && criteriaWords(property.landlord_criteria) !== 'anyone' ? `Landlord: ${criteriaWords(property.landlord_criteria)}` : null,
  ].filter(Boolean);
  // over LHA is already in red beside the rent; not ready is the note above
  const available = property.status === 'void' || property.status === 'under_offer';
  const shown = c.flags.filter((f) => f.key !== 'over_lha' && !(f.key === 'not_ready' && available));
  const held = !!property.not_ready_at;
  const overLha = c.flags.some((f) => f.key === 'over_lha');
  // still free? confirmed by the provider in the last 7 days, else it asks (0031)
  const confirm = useConfirmAvailable();
  const canConfirm = isLocalProperty(property.id) || 'availability_confirmed_at' in property;
  const fresh = availabilityOf(property);
  const days = daysSinceConfirmed(property);
  const confirmIt = () => confirm.mutate(property, {
    onSuccess: () => toast('Marked as still free', 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });

  return (
    <div className="flex flex-col gap-1 text-[14px] leading-snug">
      {shown.length > 0 && <div className="flex flex-wrap gap-x-4 gap-y-1">{shown.map((f) => <FlagWords key={f.key} flag={f} />)}</div>}
      {facts.length > 0 && <div className="text-[var(--text)]">{facts.join('. ')}</div>}
      {available && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
          {!held && (
            <span className={`inline-flex items-center gap-1.5 font-medium ${overLha ? 'text-[var(--text)]' : 'text-[var(--good)]'}`}>
              {!overLha && <Icon name="check" size={14} strokeWidth={2.4} />}
              {/* over LHA still goes from the Mailer, marked red; clients see it only with Show over LHA */}
              {overLha ? 'Ready to send, marked over LHA' : `Ready to send${c.papers.known && c.papers.complete ? `, papers recorded${c.photos ? `, ${c.photos} photos` : ''}` : ''}`}
            </span>
          )}
          {canConfirm && (
            <span className="inline-flex flex-wrap items-center gap-x-2.5">
              {fresh === 'long' ? <span className="keel-late">Late: not confirmed for {days} days</span>
                : fresh === 'check' ? <span className="keel-due">Not confirmed for {days} days</span>
                : <span className="text-[var(--quiet)]">{property.availability_confirmed_at ? `Confirmed ${dayWords(property.availability_confirmed_at)}` : 'New, so taken as free'}</span>}
              <button type="button" disabled={confirm.isPending} aria-busy={confirm.isPending || undefined} onClick={confirmIt}
                className="inline-flex min-h-[36px] items-center font-semibold text-[var(--action)] hover:underline disabled:opacity-50 pointer-coarse:min-h-[44px]">{fresh === 'confirmed' ? 'Confirm again' : 'Mark as still free'}</button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Holding a home back (More, Mark not ready): why, in a few words, then it waits until it is marked ready. */
export function HoldBack({ property, onDone }: { property: Property; onDone: () => void }) {
  const setReady = useSetPropertyReady();
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const hold = () => setReady.mutate({ p: property, ready: false, note }, {
    onSuccess: () => { toast('Marked not ready: it will not be sent', 'success'); onDone(); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why, e.g. waiting for the EICR" aria-label="Why it is not ready" autoFocus
        className="h-11 min-w-0 flex-1 basis-[220px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
      <Button busy={setReady.isPending} disabled={setReady.isPending} onClick={hold}>Hold it back</Button>
      <button type="button" onClick={onDone} className="min-h-[44px] px-1 text-[15px] font-semibold text-[var(--action)] hover:underline">Cancel</button>
    </div>
  );
}
