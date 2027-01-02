import { useState } from 'react';
import { Card, CardHeader, Tabs } from '../../components/ui';
import { usePeople } from '../../lib/hooks';
import { DEFAULT_REQUEST_TEMPLATES } from '../../lib/settings';
import type { AppSettings } from '../../lib/settings';
import { askForHomes, HOMES_PLACEHOLDERS, REQUEST_PLACEHOLDERS, requestMessage } from '../../lib/requests';
import type { Applicant } from '../../lib/types';

type Key = keyof AppSettings['requestTemplates'];
const KINDS: Array<[Key, string]> = [
  ['availability', 'Check availability'], ['viewing', 'Book viewing'], ['details', 'Send client details'], ['chase', 'Chase'],
  ['reschedule', 'Viewing moved'], ['cancel', 'Viewing cancelled'], ['homes', 'Ask for homes'],
];

const sample = (p: Partial<Applicant>): Applicant => ({
  id: 's', full_name: 'X', phone: null, email: null, date_of_birth: null, adults: 1, children: 0, benefit_type: null, referring_borough: null,
  source: null, referred_by: null, stage: 'referred', budget_pcm: null, lha_band: null, requirements: null, notes: null, on_uc: null, pip: null,
  lcwra: null, council_registered: null, work_status: null, household_type: null, urgency: null, council: null, officer_name: null,
  officer_email: null, officer_phone: null, housing_situation: null, consent: null, tier: null, created_at: '', updated_at: '', ...p,
});
const SAMPLE_CLIENTS = [
  sample({ full_name: '[Client]', on_uc: true, household_type: 'single' }),
  sample({ full_name: '[Client]', on_uc: true, pip: true, household_type: 'couple' }),
];

/** Team settings: the wording of requests to providers, one per type. */
export function RequestTemplates({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const [kind, setKind] = useState<Key>('viewing');
  const { myName } = usePeople();
  const value = draft.requestTemplates[kind];
  const slots = [new Date(Date.now() + 86_400_000).setHours(14, 0, 0, 0), new Date(Date.now() + 2 * 86_400_000).setHours(11, 0, 0, 0)].map((t) => new Date(t).toISOString());
  const preview = kind === 'homes' ? askForHomes({ template: value, provider: { name: '[Provider]', contact_first_name: '[Provider]' }, size: '2', where: 'Croydon', myName: myName ?? '[Your name]' }) : requestMessage({
    type: kind, template: value, provider: { name: '[Provider]', contact_first_name: '[Provider]' },
    property: { address_line: 'Broadfield Close, London NW2 6NR', rent_pcm: 1436, rent_text: null },
    clients: kind === 'reschedule' || kind === 'cancel' ? SAMPLE_CLIENTS.slice(0, 1) : SAMPLE_CLIENTS, slots, myName: myName ?? '[Your name]',
    oldTime: slots[0], newTime: slots[1],
  });

  return (
    <Card fold="settings.requests" startsFolded>
      <CardHeader title="Requests to providers" sub="What providers are asked" help="requests" />
      <div className="flex flex-col gap-4 p-5">
        <label className="flex flex-wrap items-center gap-3 text-[15px] text-[var(--text)]">
          <span className="min-w-[200px] flex-1">
            <span className="text-[16px] font-semibold">Chase a provider after</span>
            <span className="block text-[14px] text-[var(--quiet)]">A request with no reply by then goes to the top of Awaiting providers on Home.</span>
          </span>
          <span className="flex items-center gap-2 text-[14px] text-[var(--quiet)]">
            <input type="number" min={1} max={168} value={draft.requestFollowUpHours} aria-label="Hours before a chase is due"
              onChange={(e) => set('requestFollowUpHours', Math.min(168, Math.max(1, Number(e.target.value) || 24)))}
              className="min-h-[44px] w-20 rounded-md border border-[var(--edge)] bg-[var(--card)] px-2.5 tabular-nums text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
            hours
          </span>
        </label>
        <Tabs small label="Request type" value={kind} onPick={setKind} options={KINDS.map(([key, label]) => ({ key, label }))} />
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <textarea rows={6} value={value} aria-label={`Wording for ${kind}`}
              onChange={(e) => set('requestTemplates', { ...draft.requestTemplates, [kind]: e.target.value })}
              className="w-full rounded-md border border-[var(--edge)] bg-[var(--card)] p-3 text-[14px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
            <p className="m-0 text-[13px] text-[var(--quiet)]">
              {kind === 'homes' ? 'Sent from the map on Properties, when a borough is short of homes. Nothing about a client goes in it.'
                : 'A line with a client placeholder is written once per client. There is no placeholder for phone numbers, surnames or health: they never go to providers.'}
            </p>
            <ul className="m-0 grid list-none gap-0.5 p-0 text-[13px] text-[var(--quiet)]">
              {(kind === 'homes' ? HOMES_PLACEHOLDERS : REQUEST_PLACEHOLDERS).map(([k, v]) => <li key={k}><code className="text-[var(--text)]">{k}</code> {v}</li>)}
            </ul>
            {value !== DEFAULT_REQUEST_TEMPLATES[kind] && (
              <button type="button" onClick={() => set('requestTemplates', { ...draft.requestTemplates, [kind]: DEFAULT_REQUEST_TEMPLATES[kind] })}
                className="min-h-[40px] self-start text-[14px] font-semibold text-[var(--action)] hover:underline">Use the standard wording</button>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-[14px] font-medium text-[var(--quiet)]">How it looks{kind === 'reschedule' || kind === 'cancel' || kind === 'homes' ? '' : ', with two clients'}</span>
            <div className="whitespace-pre-wrap border-l-2 border-[var(--edge)] pl-4 text-[14px] leading-relaxed text-[var(--text)]">{preview}</div>
          </div>
        </div>
      </div>
    </Card>
  );
}
