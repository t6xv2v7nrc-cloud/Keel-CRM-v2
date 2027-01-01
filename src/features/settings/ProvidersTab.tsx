import { useState } from 'react';
import { TasksFor } from '../tasks/Tasks';
import type { ReactNode } from 'react';
import { Button, EmailProblem, Icon, Ruled, UpdateNote, useToast, WORD_LINK } from '../../components/ui';
import { useApplyRentRule, usePeople, useProperties, useProviders, useRequests, useSaveProvider } from '../../lib/hooks';
import type { ProviderDraft } from '../../lib/hooks';
import { placeKey } from '../../lib/geo';
import { asColour, colourOf, nextColour, officeWords, PROVIDER_COLOURS, whoHas } from '../../lib/providerColours';
import { providerFor, rentRuleChanges, rulesSummary } from '../../lib/requests';
import { moneyFee } from '../../lib/format';
import { BOROUGHS, canonicalBorough } from '../../lib/london';
import { useHelpFor } from '../../lib/helpHere';
import { usualFeeWords } from '../../lib/money';
import type { DueFrom, DueRule, FeeBasis, Provider, ProviderRules } from '../../lib/types';

const BENEFIT_CHOICES = ['PIP', 'LCWRA', 'UC', 'HB', 'Full-time'];
const HOUSEHOLD_CHOICES = ['Single', 'Couple', 'Family'];
const EMPTY: ProviderDraft = {
  name: '', contact_first_name: '', company: '', tag: '', whatsapp: '', email: '', rules: {}, fee_terms: '', notes: '', active: true,
  colour: null, office_address: '', office_postcode: '',
};
/** "447700900123" shown as "+44 7700 900123" */
const showNumber = (given: string | null) => { const d = (given ?? '').replace(/\D/g, ''); return d ? (d.startsWith('44') && d.length === 12 ? `+44 ${d.slice(2, 6)} ${d.slice(6)}` : `+${d}`) : null; };

/** Team settings: who supplies properties, how to reach them, and what they will take. */
export function ProvidersTab() {
  const { providers, ready } = useProviders();
  const { requests } = useRequests();
  const { data: properties = [] } = useProperties();
  const people = usePeople();
  const canEdit = people.canEditTeam;
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [tasking, setTasking] = useState<string | null>(null);
  useHelpFor('providers');
  const sorted = [...providers].sort((a, b) => Number(b.active) - Number(a.active) || a.tag.localeCompare(b.tag));

  if (!ready) {
    return (
      <UpdateNote title="Providers need a one-off database update." file="0010_providers_requests.sql">
        It adds your existing tags (BP, SR, ZUB and the rest) ready to fill in.
      </UpdateNote>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 max-w-[70ch] text-[15px] text-[var(--quiet)]">
        Who supplies your properties, by the tag on their lists. Their WhatsApp number is where requests go; their rules warn you before you send a client who does not fit.
        {!canEdit && ` Only ${people.ownerName ?? 'the owner'} can change them.`}
      </p>
      {canEdit && editing !== 'new' && <div><Button onClick={() => setEditing('new')}><Icon name="plus" size={16} />Add a provider</Button></div>}
      {editing === 'new' && <ProviderForm initial={{ ...EMPTY, colour: nextColour(providers) }} onDone={() => setEditing(null)} />}

      <Ruled title="Who supplies you" side={<span className="text-[14px] text-[var(--quiet)]">{sorted.filter((p) => p.active).length} switched on</span>}>
        <ul className="m-0 flex list-none flex-col p-0">
          {sorted.map((p) => {
            const count = properties.filter((x) => (x.status === 'void' || x.status === 'under_offer') && providerFor(x, providers)?.id === p.id).length;
            const open = requests.filter((r) => r.provider_id === p.id && r.status === 'sent').length;
            if (editing === p.id) return <li key={p.id} className="border-b border-[var(--line)] py-4"><ProviderForm initial={p} onDone={() => setEditing(null)} /></li>;
            return (
              <li key={p.id} className="flex flex-col gap-1 border-b border-[var(--line)] py-4 text-[15px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {/* their colour on the map, with their tag on it */}
                  <span className="grid min-h-7 min-w-[52px] place-items-center rounded px-2 text-[13px] font-bold text-white" style={{ background: colourOf(p, providers) }}>{p.tag}</span>
                  <strong className="min-w-0 text-[17px] font-semibold text-[var(--text)]">{p.name}</strong>
                  {!p.active && <span className="font-semibold text-[var(--text)]">Switched off</span>}
                  <span className="text-[var(--quiet)]">{count} available {count === 1 ? 'property' : 'properties'}{open ? `, ${open} open ${open === 1 ? 'request' : 'requests'}` : ''}</span>
                </div>
                <span className="text-[var(--text)]">{rulesSummary(p.rules)}</span>
                <span className="text-[14px] text-[var(--quiet)] [overflow-wrap:anywhere]">
                  {[p.contact_first_name, p.company, showNumber(p.whatsapp) ?? 'no WhatsApp number', p.email].filter(Boolean).join(', ')}
                  {officeWords(p) ? `. Office: ${officeWords(p)}` : ''}
                </span>
                {(usualFeeWords(p.rules) || p.fee_terms) && (
                  <span className="text-[14px] text-[var(--quiet)]">
                    {usualFeeWords(p.rules) ? `Usual fee: ${usualFeeWords(p.rules)}${p.rules.fee_due?.from === 'first_rent' ? ' after the first month\'s rent' : ''}` : ''}
                    {p.fee_terms ? `${usualFeeWords(p.rules) ? '. ' : ''}Fee: ${p.fee_terms}` : ''}
                  </span>
                )}
                <div className="flex flex-wrap items-center gap-x-5">
                  {canEdit && <button type="button" className={WORD_LINK} onClick={() => setEditing(p.id)}>Edit</button>}
                  {canEdit && <RentRuleButton provider={p} />}
                  {canEdit && !officeWords(p) && p.active && 'office_address' in p && <button type="button" onClick={() => setEditing(p.id)} className={WORD_LINK} title="Puts their office on the map">Add their office</button>}
                  <button type="button" className={WORD_LINK} onClick={() => setTasking(tasking === p.id ? null : p.id)}>Add a task</button>
                </div>
                <TasksFor about={{ provider_id: p.id }} add={{ on: tasking === p.id, done: () => setTasking(null) }} />
              </li>
            );
          })}
        </ul>
        {sorted.length === 0 && <p className="m-0 py-4 text-[15px] text-[var(--quiet)]">No providers yet.</p>}
      </Ruled>
    </div>
  );
}

/** Set the provider's available properties to the rent their rule says, after showing each change. */
function RentRuleButton({ provider }: { provider: Provider }) {
  const { data: properties = [] } = useProperties();
  const { providers } = useProviders();
  const apply = useApplyRentRule();
  const { toast } = useToast();
  const changes = provider.rules?.rent_follows_lha ? rentRuleChanges(provider, properties, providers) : [];
  if (!changes.length) return null;
  const run = () => {
    const lines = changes.slice(0, 12).map(({ property: p, rule }) => `${p.address_line.split(',').slice(0, 2).join(',')}: ${p.rent_pcm != null ? moneyFee(p.rent_pcm) : p.rent_text ?? 'no rent'} → ${moneyFee(rule.rent)}`);
    if (changes.length > 12) lines.push(`and ${changes.length - 12} more`);
    if (!window.confirm(`Set ${changes.length} ${changes.length === 1 ? 'rent' : 'rents'} by ${provider.tag}'s rule (the lower of ${provider.rules.max_rent ? moneyFee(provider.rules.max_rent) : 'no cap'} and each property's LHA)?\n\n${lines.join('\n')}`)) return;
    apply.mutate(changes, {
      onSuccess: (n) => toast(`Set ${n} ${n === 1 ? 'rent' : 'rents'} by ${provider.tag}'s rule`, 'success'),
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  return (
    <button type="button" disabled={apply.isPending} className={WORD_LINK} onClick={run}>{apply.isPending ? 'Setting…' : `Set rents (${changes.length})`}</button>
  );
}

function ProviderForm({ initial, onDone }: { initial: ProviderDraft | Provider; onDone: () => void }) {
  const save = useSaveProvider();
  const { toast } = useToast();
  const { data: properties = [] } = useProperties();
  const { providers } = useProviders();
  const [d, setD] = useState<ProviderDraft>({ ...initial, rules: { ...(initial.rules ?? {}) } });
  const [boroughText, setBoroughText] = useState((initial.rules?.boroughs ?? []).join(', '));
  const set = <K extends keyof ProviderDraft>(k: K, v: ProviderDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const rule = <K extends keyof ProviderRules>(k: K, v: ProviderRules[K]) => setD((x) => ({ ...x, rules: { ...x.rules, [k]: v } }));
  const toggle = (k: 'benefits_required' | 'household_allowed', v: string) => {
    const now = d.rules[k] ?? [];
    rule(k, now.includes(v) ? now.filter((x) => x !== v) : [...now, v]);
  };
  const isNew = !('id' in initial) || !initial.id;
  const mine = asColour(d.colour) ?? (isNew ? null : colourOf(initial as Provider, providers));
  const office = !!(d.office_address?.trim() || d.office_postcode?.trim());
  const placeable = !!placeKey({ postcode: d.office_postcode?.trim() || null, address_line: d.office_address ?? '' })?.includes(' ');
  const feeBasis: FeeBasis = d.rules.fee_basis ?? 'fixed';
  const due: DueRule | null = d.rules.fee_due ?? null;
  const setDue = (p: Partial<DueRule>) => rule('fee_due', { n: due?.n ?? 1, unit: due?.unit ?? 'months', from: due?.from ?? 'sign_up', ...p });

  const submit = (active = d.active) => {
    const boroughs = boroughText.split(',').map((b) => canonicalBorough(b) ?? b.trim()).filter(Boolean);
    const rules: ProviderRules = {
      ...(d.rules.benefits_required?.length ? { benefits_required: d.rules.benefits_required } : {}),
      ...(d.rules.household_allowed?.length ? { household_allowed: d.rules.household_allowed } : {}),
      ...(d.rules.max_rent ? { max_rent: d.rules.max_rent } : {}),
      ...(d.rules.rent_follows_lha ? { rent_follows_lha: true } : {}),
      ...(boroughs.length ? { boroughs } : {}),
      ...(d.rules.furnished ? { furnished: d.rules.furnished } : {}),
      ...(feeBasis === 'fixed' && d.rules.fee_amount ? { fee_amount: d.rules.fee_amount } : {}),
      ...(feeBasis !== 'fixed' && d.rules.fee_rate ? { fee_basis: feeBasis, fee_rate: d.rules.fee_rate } : {}),
      ...(d.rules.split_pct != null ? { split_pct: d.rules.split_pct, ...(d.rules.split_with?.trim() ? { split_with: d.rules.split_with.trim() } : {}) } : {}),
      ...(d.rules.fee_due && (d.rules.fee_due.n > 0 || d.rules.fee_due.from === 'first_rent') ? { fee_due: d.rules.fee_due } : {}),
    };
    const switchingOff = !isNew && initial.active && !active;
    if (switchingOff) {
      const id = 'id' in initial ? initial.id : undefined;
      const mine = properties.filter((x) => providerFor(x, providers)?.id === id);
      const available = mine.filter((x) => x.status === 'void').length;
      const held = mine.filter((x) => x.status === 'under_offer').length;
      const ok = window.confirm([
        `Switch off ${initial.tag}?`,
        available ? `Its ${available} available ${available === 1 ? 'property' : 'properties'} will be withdrawn too, so ${available === 1 ? 'it stops' : 'they stop'} matching and cannot be sent.` : 'It has no available properties to withdraw.',
        held ? `${held} under offer ${held === 1 ? 'stays' : 'stay'} as ${held === 1 ? 'it is' : 'they are'}, as a client may be moving in.` : '',
        'Switch it back on to bring them back.',
      ].filter(Boolean).join('\n\n'));
      if (!ok) return;
    }
    save.mutate({ ...d, active, rules }, {
      onSuccess: (p) => {
        toast(isNew ? `Added ${p.tag}`
          : switchingOff ? `${p.tag} switched off${p.withdrawn ? `. ${p.withdrawn} ${p.withdrawn === 1 ? 'property' : 'properties'} withdrawn` : ''}`
          : !initial.active && active ? `${p.tag} switched back on${p.restored ? `. ${p.restored} ${p.restored === 1 ? 'property' : 'properties'} available again` : ''}`
          : `Saved ${p.tag}`, 'success');
        onDone();
      },
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  const input = 'min-h-[44px] w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]';
  const chip = (on: boolean) => `min-h-[40px] rounded border px-3 text-[14px] font-semibold ${on ? 'border-[var(--text)] bg-[var(--picked)] text-[var(--text)]' : 'border-[var(--edge)] text-[var(--action)] hover:border-[var(--action)]'}`;

  return (
    <div className="flex flex-col gap-5 border-l-2 border-[var(--text)] pl-4 sm:pl-5">
      <h3 className="m-0 text-[17px] font-semibold text-[var(--text)]">{isNew ? 'New provider' : `Edit ${initial.tag}`}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Provider or company name" className={input} /></Field>
        <Field label="Tag on their lists"><input value={d.tag} onChange={(e) => set('tag', e.target.value.toUpperCase())} placeholder="e.g. ABC" maxLength={12} className={`${input} tabular-nums uppercase`} /></Field>
        <Field label="Contact first name"><input value={d.contact_first_name ?? ''} onChange={(e) => set('contact_first_name', e.target.value)} placeholder="Used to start messages: Salam [first name]" className={input} /></Field>
        <Field label="Company"><input value={d.company ?? ''} onChange={(e) => set('company', e.target.value)} className={input} /></Field>
        <Field label="WhatsApp"><input value={d.whatsapp ?? ''} onChange={(e) => set('whatsapp', e.target.value)} placeholder="07700 900123" inputMode="tel" className={`${input} tabular-nums`} /></Field>
        <Field label="Email"><input value={d.email ?? ''} onChange={(e) => set('email', e.target.value)} type="email" className={input} /><EmailProblem value={d.email} onFix={(v) => set('email', v)} /></Field>
        <Field label="Office address"><input value={d.office_address ?? ''} onChange={(e) => set('office_address', e.target.value)} placeholder="Number, building and street" autoComplete="off" className={input} /></Field>
        <Field label="Office postcode">
          <input value={d.office_postcode ?? ''} onChange={(e) => set('office_postcode', e.target.value)} placeholder="Puts the office on the map" autoComplete="off" className={`${input} uppercase placeholder:normal-case`} />
          {office && !placeable && <span className="text-[14px] keel-due">Add the full postcode and their office shows on the map.</span>}
        </Field>
        <ColourPicker value={mine} providers={providers} id={isNew ? undefined : (initial as Provider).id} onPick={(hex) => set('colour', hex)} />

        <div className="flex flex-col gap-3 pt-2 sm:col-span-2">
          <div className="text-[16px] font-semibold text-[var(--text)]">What they will take</div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[14px] text-[var(--quiet)]">Benefits (any of these; none ticked means anyone)</span>
            <div className="flex flex-wrap gap-1.5">
              {BENEFIT_CHOICES.map((b) => <button key={b} type="button" aria-pressed={(d.rules.benefits_required ?? []).includes(b)} onClick={() => toggle('benefits_required', b)} className={chip((d.rules.benefits_required ?? []).includes(b))}>{b}</button>)}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[14px] text-[var(--quiet)]">Household</span>
            <div className="flex flex-wrap gap-1.5">
              {HOUSEHOLD_CHOICES.map((h) => <button key={h} type="button" aria-pressed={(d.rules.household_allowed ?? []).includes(h)} onClick={() => toggle('household_allowed', h)} className={chip((d.rules.household_allowed ?? []).includes(h))}>{h}</button>)}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Max rent (pcm)">
              <input type="number" min={0} step={50} value={d.rules.max_rent ?? ''} onChange={(e) => rule('max_rent', e.target.value ? Number(e.target.value) : null)} placeholder="Any" className={`${input} tabular-nums`} />
            </Field>
            <Field label="Councils they take clients from">
              <input value={boroughText} onChange={(e) => setBoroughText(e.target.value)} list="keel-boroughs" placeholder="Any, or e.g. Brent, Barnet" className={input} />
              <datalist id="keel-boroughs">{BOROUGHS.map((b) => <option key={b} value={b} />)}</datalist>
            </Field>
            <Field label="Furnished">
              <select value={d.rules.furnished ?? ''} onChange={(e) => rule('furnished', (e.target.value || null) as ProviderRules['furnished'])} className={input}>
                <option value="">Either</option><option value="furnished">Furnished</option><option value="unfurnished">Unfurnished</option>
              </select>
            </Field>
          </div>
          <label className="flex items-start gap-2.5 text-[14px] text-[var(--text)]">
            <input type="checkbox" checked={!!d.rules.rent_follows_lha} onChange={(e) => rule('rent_follows_lha', e.target.checked || null)} className="mt-1 h-5 w-5 accent-[var(--action)]" />
            <span>
              Rent follows the LHA: each property is let at the lower of the max rent above and its own LHA rate
              <span className="block text-[14px] text-[var(--quiet)]">Set on every list you paste from them, and by Set rents on their card. Leave the max rent blank to use the LHA alone.</span>
            </span>
          </label>
        </div>

        <div className="flex flex-col gap-3 pt-2 sm:col-span-2">
          <div className="text-[16px] font-semibold text-[var(--text)]">Letting fee they pay Keel</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Usual fee">
              <div className="flex flex-wrap gap-2">
                <select value={feeBasis} aria-label="How the fee is worked out" className={`${input} w-auto`}
                  onChange={(e) => {
                    const b = e.target.value as FeeBasis;
                    setD((x) => ({ ...x, rules: { ...x.rules, fee_basis: b === 'fixed' ? null : b, fee_rate: b === 'fixed' ? null : x.rules.fee_rate ?? (b === 'weeks' ? 1 : 50) } }));
                  }}>
                  <option value="fixed">A set amount</option>
                  <option value="weeks">Weeks of rent</option>
                  <option value="percent">% of a month&apos;s rent</option>
                </select>
                {feeBasis === 'fixed' ? (
                  <input type="number" min={0} step={10} value={d.rules.fee_amount ?? ''} onChange={(e) => rule('fee_amount', e.target.value ? Number(e.target.value) : null)}
                    placeholder="£, if it is always the same" aria-label="Usual fee in pounds" className={`${input} w-40 tabular-nums`} />
                ) : (
                  <span className="flex items-center gap-2">
                    <input type="number" min={0} step={feeBasis === 'weeks' ? 0.5 : 5} value={d.rules.fee_rate ?? ''} onChange={(e) => rule('fee_rate', e.target.value ? Number(e.target.value) : null)}
                      aria-label={feeBasis === 'weeks' ? 'Weeks of rent' : 'Percentage of a month\'s rent'} className={`${input} w-20 tabular-nums`} />
                    <span className="text-[14px] text-[var(--quiet)]">{feeBasis === 'weeks' ? (d.rules.fee_rate === 1 ? 'week\'s rent' : 'weeks\' rent') : '% of a month\'s rent'}</span>
                  </span>
                )}
              </div>
            </Field>
            <Field label="When it is due">
              <div className="flex flex-wrap gap-2">
                <input type="number" min={0} value={due?.n ?? ''} placeholder="Standard" aria-label="How long"
                  onChange={(e) => (e.target.value === '' && due?.from !== 'first_rent' ? rule('fee_due', null) : setDue({ n: Math.max(0, Number(e.target.value) || 0) }))}
                  className={`${input} w-24 tabular-nums`} />
                <select value={due?.unit ?? 'months'} aria-label="Unit" disabled={!due} onChange={(e) => setDue({ unit: e.target.value as DueRule['unit'] })} className={`${input} w-auto`}>
                  <option value="days">days</option><option value="weeks">weeks</option><option value="months">months</option>
                </select>
                <select value={due?.from ?? 'sign_up'} aria-label="Counted from" className={`${input} w-auto`}
                  onChange={(e) => setDue({ from: e.target.value as DueFrom, ...(e.target.value === 'first_rent' && !due ? { n: 0, unit: 'days' as const } : {}) })}>
                  <option value="sign_up">after sign up</option>
                  <option value="first_rent">after first rent is paid</option>
                </select>
              </div>
            </Field>
            <p className="m-0 text-[14px] text-[var(--quiet)] sm:col-span-2">
              When a client moves in to one of their properties, the fee goes on Finances worked out from the rent, with its due date. If they only pay once the
              client&apos;s first month&apos;s rent is in, the fee waits for it and the date it is expected goes on the calendar. Leave blank to use the team standard.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 pt-2 sm:col-span-2">
          <h4 className="m-0 text-[16px] font-semibold text-[var(--text)]">Usual split of a council incentive</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Keel's share (%)">
              <input type="number" min={0} max={100} step={1} value={d.rules.split_pct ?? ''} placeholder="Not set"
                onChange={(e) => rule('split_pct', e.target.value === '' ? null : Math.min(100, Math.max(0, Number(e.target.value))))} className={`${input} tabular-nums`} />
            </Field>
            <Field label="Who has the rest"><input value={d.rules.split_with ?? ''} onChange={(e) => rule('split_with', e.target.value || null)} placeholder="This partner" className={input} /></Field>
            <p className="m-0 text-[14px] text-[var(--quiet)] sm:col-span-2">Offered on a placement with them, and saved only when someone presses Save there. Blank means Keel asks each time. Placements already recorded do not change.</p>
          </div>
        </div>

        <Field label="Fee terms"><textarea value={d.fee_terms ?? ''} onChange={(e) => set('fee_terms', e.target.value)} rows={2} className={`${input} h-auto py-2`} /></Field>
        <Field label="Notes"><textarea value={d.notes ?? ''} onChange={(e) => set('notes', e.target.value)} rows={2} className={`${input} h-auto py-2`} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button variant="primary" onClick={() => submit()} disabled={save.isPending || !d.name.trim() || !d.tag.trim()}>
          {save.isPending ? 'Saving…' : isNew ? 'Add provider' : `Save ${d.tag || 'provider'}`}
        </Button>
        <button type="button" className={WORD_LINK} onClick={onDone}>Cancel</button>
        {!isNew && (
          <button type="button" onClick={() => submit(!d.active)} disabled={save.isPending} className={`${WORD_LINK} sm:ml-auto`}>
            {d.active ? `Switch off ${initial.tag}` : `Switch ${initial.tag} back on`}
          </button>
        )}
      </div>
    </div>
  );
}

/** Their colour on the map and on every home of theirs. One already taken says whose it is. */
function ColourPicker({ value, providers, id, onPick }: { value: string | null; providers: Provider[]; id?: string; onPick: (hex: string) => void }) {
  const theirs = PROVIDER_COLOURS.find((c) => c.hex === value);
  const clash = value ? whoHas(value, providers, id) : null;
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2" role="radiogroup" aria-label="Their colour">
      <span className="text-[14px] font-medium text-[var(--quiet)]">Their colour on the map{theirs ? `: ${theirs.name.toLowerCase()}` : ''}</span>
      <div className="flex flex-wrap gap-1.5">
        {PROVIDER_COLOURS.map((c) => {
          const on = c.hex === value, other = whoHas(c.hex, providers, id);
          return (
            <button key={c.hex} type="button" role="radio" aria-checked={on} aria-label={other ? `${c.name}, ${other.tag} has it` : c.name} title={other ? `${c.name}: ${other.tag} has it` : c.name} onClick={() => onPick(c.hex)}
              className={`grid min-h-[44px] min-w-10 place-items-center rounded-lg px-1.5 text-[13px] font-semibold text-white ${on ? 'ring-2 ring-[var(--text)] ring-offset-2 ring-offset-[var(--card)]' : other ? 'opacity-55' : ''}`} style={{ background: c.hex }}>
              {on ? <Icon name="check" size={16} strokeWidth={2.8} /> : other ? other.tag : null}
            </button>
          );
        })}
      </div>
      {clash && <span className="text-[14px] keel-due">{clash.tag} has this colour too, so their homes will look the same on the map.</span>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[14px] font-medium text-[var(--quiet)]">{label}</span>
      {children}
    </label>
  );
}
