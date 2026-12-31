import { useState } from 'react';
import { Button, Icon, useToast } from '../../components/ui';
import { useConfirmAvailable, useSetPropertyReady } from '../../lib/hooks';
import { staleAvailability } from '../../lib/matchRules';
import { billsWords } from '../../lib/whatsapp';
import { criteriaWords } from '../../lib/propertyEdit';
import { dayWords } from '../../lib/format';
import { isLocalProperty } from '../../lib/localProperties';
import { ACCOMMODATION_LABEL, checksFor, floorWords, SUITS_LABEL } from '../../lib/propertyChecks';
import type { Flag } from '../../lib/propertyChecks';
import type { Property } from '../../lib/types';

const TONE: Record<Flag['tone'], { bg: string; fg: string; icon: 'alert' | 'clock' | 'x' }> = {
  red: { bg: 'var(--danger-soft)', fg: 'var(--danger)', icon: 'x' },
  amber: { bg: 'var(--chip-bg)', fg: 'var(--ink)', icon: 'alert' },
  grey: { bg: 'var(--chip-bg)', fg: 'var(--chip-fg)', icon: 'clock' },
};
const small = 'min-h-0 px-2.5 py-1 text-[13px]';

/** A flag in words, never colour alone: "£36 over LHA", "Marked not ready: waiting for the EICR". */
export function FlagChip({ flag, full = false }: { flag: Flag; full?: boolean }) {
  const t = TONE[flag.tone];
  return (
    <span className={`inline-flex max-w-full items-start gap-1 rounded px-1.5 py-0.5 text-[12px] font-semibold ${flag.tone === 'amber' ? 'keel-flag' : ''}`} style={{ background: t.bg, color: t.fg }} title={flag.detail}>
      <Icon name={t.icon} size={12} className="mt-[2px] shrink-0" />
      <span className="min-w-0">{flag.words}{full && flag.detail ? <span className="font-normal">: {flag.detail}</span> : null}</span>
    </span>
  );
}

/** Under the LHA line on a property card: the flags, then what kind of place it is, who it suits, and whether it is
 *  ready to send. Ready is the standard (the suppliers see to the checks); Mark not ready holds it back. */
export function PropertyChecks({ property }: { property: Property }) {
  const c = checksFor(property);
  const setReady = useSetPropertyReady();
  const { toast } = useToast();
  const [holding, setHolding] = useState(false);
  const [note, setNote] = useState('');
  // the kind of place only when set by hand (its type already says the rest), who it suits only when marked
  const facts = [
    c.accommodation && !c.accommodation.estimated ? ACCOMMODATION_LABEL[c.accommodation.type] : null,
    c.suits.length ? `Suits ${c.suits.map((s) => SUITS_LABEL[s]).join(', ')}` : null,
    floorWords(property.floor, property.lift),
    billsWords(property),
    property.female_only ? 'Women only' : null,
    property.landlord_criteria && criteriaWords(property.landlord_criteria) !== 'anyone' ? `Landlord: ${criteriaWords(property.landlord_criteria)}` : null,
  ].filter(Boolean);
  // over LHA is already the red badge on the LHA line above; not ready is the banner across the top of the card
  const shown = c.flags.filter((f) => f.key !== 'over_lha' && !(f.key === 'not_ready' && (property.status === 'void' || property.status === 'under_offer')));
  const held = !!property.not_ready_at;
  const overLha = c.flags.some((f) => f.key === 'over_lha');
  const available = property.status === 'void' || property.status === 'under_offer';
  // holding one back needs 0025 (a property only on this device can always hold it)
  const canMark = isLocalProperty(property.id) || 'not_ready_at' in property;
  // still free? confirmed by the provider in the last 7 days, else it asks (0031)
  const confirm = useConfirmAvailable();
  const canConfirm = isLocalProperty(property.id) || 'availability_confirmed_at' in property;
  const stale = staleAvailability(property);
  const confirmed = property.availability_confirmed_at ? dayWords(property.availability_confirmed_at) : null;
  const confirmIt = () => confirm.mutate(property, {
    onSuccess: () => toast('Confirmed still available', 'success'),
    onError: (e) => toast((e as Error).message, 'danger'),
  });
  const mark = (ready: boolean) => setReady.mutate({ p: property, ready, note }, {
    onSuccess: () => { toast(ready ? 'Marked ready to send' : 'Marked not ready: it will not be sent', 'success'); setHolding(false); setNote(''); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });

  return (
    <div className="mt-1.5 flex flex-col gap-1">
      {shown.length > 0 && (
        <div className="flex flex-wrap gap-1.5">{shown.map((f) => <FlagChip key={f.key} flag={f} full />)}</div>
      )}
      {facts.length > 0 && <div className="text-[13px] text-[var(--ink-muted)]">{facts.join(' · ')}</div>}
      {available && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          {held ? (
            <Button busy={setReady.isPending} className={small} disabled={setReady.isPending} onClick={() => mark(true)}><Icon name="check" size={13} />Mark ready</Button>
          ) : (
            <>
              <span className={`inline-flex items-center gap-1 font-medium ${overLha ? 'text-[var(--ink-muted)]' : 'text-[var(--accent-ink)]'}`}>
                <Icon name={overLha ? 'alert' : 'check'} size={13} />
                {/* over LHA still goes from the Mailer, marked red; clients see it only with Show over LHA */}
                {overLha ? 'Ready to send, marked over LHA' : `Ready to send${c.papers.known && c.papers.complete ? `, papers recorded${c.photos ? `, ${c.photos} photos` : ''}` : ''}`}
              </span>
              {!holding && canMark && <button type="button" onClick={() => setHolding(true)} className="text-[var(--link)] hover:underline">Mark not ready</button>}
            </>
          )}
        </div>
      )}
      {available && canConfirm && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          {stale ? <FlagChip flag={{ key: 'stale', tone: 'red', words: stale }} /> : confirmed && <span className="text-[var(--ink-muted)]">Confirmed available {confirmed}</span>}
          <Button busy={confirm.isPending} className={small} disabled={confirm.isPending} onClick={confirmIt}><Icon name="check" size={13} />Confirmed available</Button>
        </div>
      )}
      {holding && !held && (
        <div className="flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why, e.g. waiting for the EICR" aria-label="Why it is not ready"
            className="h-9 min-w-0 flex-1 basis-[200px] rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
          <Button busy={setReady.isPending} className={small} disabled={setReady.isPending} onClick={() => mark(false)}>Hold it back</Button>
          <button type="button" onClick={() => { setHolding(false); setNote(''); }} className="text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)]">Cancel</button>
        </div>
      )}
    </div>
  );
}
