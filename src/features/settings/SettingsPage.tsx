import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Avatar, Button, Card, CardHeader, Help, Icon, PageHeader, UpdateNote, useToast } from '../../components/ui';
import type { IconName } from '../../components/ui';
import {
  useApplicants, useBulkShare, useCalls, useHandOver, usePeople, useProviders, useReceivables, useSaveProfile, useSaveSettings, useSettings,
} from '../../lib/hooks';
import { invoiceNumber, missingDetails, nextInvoiceAtLeast } from '../../lib/invoice';
import type { Applicant, DueFrom, DueRule } from '../../lib/types';
import { DEFAULT_FEE_CHASE, DEFAULT_INVOICE_MESSAGE, DEFAULT_MOVE_IN_CHECKLIST, DEFAULT_SETTINGS, myPart, teamPart } from '../../lib/settings';
import type { AppSettings, InvoiceSettings, Target, Targets } from '../../lib/settings';
import { URGENCY_LABEL } from '../../lib/tiering';
import { TierLogicEditor } from './TierLogicEditor';
import { BackfillCard } from './Backfill';
import { LhaSettings } from './LhaSettings';
import { BusinessDetailsCard } from './BusinessDetails';
import { FocusBoroughs } from './FocusBoroughs';
import { WhatsAppSettings } from './WhatsAppSettings';
import { ProvidersTab } from './ProvidersTab';
import { RequestTemplates } from './RequestTemplates';
import { OutlookConnectCard, OutlookTeamCard } from '../outlook/Outlook';
import { PushCard } from '../notifications/PushCard';
import { isActive } from '../../lib/search';
import { addDays, isoDay } from '../../lib/calls';
import { money } from '../../lib/format';
import { openCard } from '../../lib/collapse';
import { targetClashes, targetsFromMonth } from '../../lib/targets';

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

type Tab = 'me' | 'team' | 'providers' | 'people';
const TABS: Array<{ key: Tab; label: string; icon: IconName; who: string }> = [
  { key: 'me', label: 'My settings', icon: 'user', who: 'Only you' },
  { key: 'team', label: 'Team settings', icon: 'users', who: 'Everyone' },
  { key: 'providers', label: 'Providers', icon: 'building', who: 'Everyone' },
  { key: 'people', label: 'Team', icon: 'users', who: '' },
];

/** My settings (only me), team settings (everyone) and who is on the team. */
export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = (['team', 'providers', 'people'] as const).find((t) => t === params.get('tab')) ?? 'me';
  const { settings, ready, isLoading } = useSettings();
  const people = usePeople();
  const save = useSaveSettings();
  const saveProfile = useSaveProfile();
  const { toast } = useToast();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [name, setName] = useState('');
  useEffect(() => { if (!isLoading) setDraft(settings); }, [settings, isLoading]);
  useEffect(() => { setName(people.myName ?? ''); }, [people.myName]);
  // a link such as /settings?tab=team#invoices lands on that card, opened
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash || isLoading) return;
    openCard(`settings.${hash}`);
    requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: 'start' }));
  }, [tab, isLoading]);

  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const nameDirty = people.ready && name.trim() !== (people.myName ?? '') && name.trim() !== '';
  const myDirty = !same(myPart(draft), myPart(settings)) || nameDirty;
  const teamDirty = !same(teamPart(draft), teamPart(settings));

  const saveMine = async () => {
    try {
      if (!same(myPart(draft), myPart(settings))) await save.mutateAsync({ scope: 'me', value: draft });
      if (nameDirty) await saveProfile.mutateAsync(name);
      toast('Your settings are saved. They only change Keel for you.', 'success');
    } catch (e) { toast(`Could not save: ${(e as Error).message}`, 'danger'); }
  };
  const saveTeam = () => save.mutate({ scope: 'team', value: draft }, {
    onSuccess: () => toast('Team settings saved. Tiers, urgent flags and matches now use them for everyone.', 'success'),
    onError: (e) => toast(`Could not save: ${(e as Error).message}`, 'danger'),
  });

  return (
    <div className="mx-auto flex max-w-[980px] flex-col gap-6 p-4 pb-32 sm:p-6 sm:pb-32">
      <PageHeader icon="sliders" title="Settings" sub="Your own preferences, the rules you both work to, and who is on the team." />

      {!ready && (
        <UpdateNote file="0005_calls_settings.sql" title="Settings cannot be saved yet.">The standard rules apply until then.</UpdateNote>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--paper-2)] p-1" role="tablist">
        {TABS.map((t) => {
          const on = t.key === tab;
          const dirty = t.key === 'me' ? myDirty : t.key === 'team' ? teamDirty : false;
          return (
            <button key={t.key} role="tab" aria-selected={on} onClick={() => setParams(t.key === 'me' ? {} : { tab: t.key }, { replace: true })}
              className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-[15px] transition-colors ${
                on ? 'bg-[var(--surface)] font-semibold text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
              <Icon name={t.icon} size={16} />
              {t.label}
              {t.who && <span className="hidden rounded bg-[var(--chip-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--chip-fg)] sm:inline">{t.who}</span>}
              {dirty && <span className="h-2 w-2 rounded-full bg-[var(--accent)]" title="Unsaved changes" />}
            </button>
          );
        })}
      </div>

      {tab === 'me' && (
        <MySettingsTab draft={draft} set={set} name={name} setName={setName} teamReady={people.ready}
          email={people.members.find((m) => m.id === people.meId)?.email ?? null} />
      )}
      {tab === 'team' && <TeamSettingsTab draft={draft} set={set} saved={settings} canEdit={people.canEditTeam} ownerName={people.ownerName} rolesReady={people.rolesReady} />}
      {tab === 'providers' && <ProvidersTab />}
      {tab === 'people' && <PeopleTab />}

      {(tab === 'me' || (tab === 'team' && people.canEditTeam)) && (
        <SaveBar
          dirty={tab === 'me' ? myDirty : teamDirty}
          who={tab === 'me' ? 'only you' : 'everyone'}
          saving={save.isPending || saveProfile.isPending}
          disabled={!ready}
          onUndo={() => { setDraft(settings); setName(people.myName ?? ''); }}
          onStandard={tab === 'team' ? () => setDraft({ ...draft, ...teamPart(DEFAULT_SETTINGS) }) : () => setDraft({ ...draft, ...myPart(DEFAULT_SETTINGS) })}
          standardLabel={tab === 'team' ? 'Use standard rules' : 'Use standard settings'}
          isStandard={tab === 'team' ? same(teamPart(draft), teamPart(DEFAULT_SETTINGS)) : same(myPart(draft), myPart(DEFAULT_SETTINGS))}
          onSave={tab === 'me' ? saveMine : saveTeam}
          saveLabel={tab === 'me' ? 'Save my settings' : 'Save team settings'}
        />
      )}
    </div>
  );
}

// ── My settings ────────────────────────────────────────────────────

const START_PAGES: Array<[AppSettings['startPage'], string]> = [
  ['/', 'Home'], ['/calls', 'Calls'], ['/pipeline', 'Pipeline'], ['/bin', 'The Bin'], ['/properties', 'Properties'],
];

function MySettingsTab({ draft, set, name, setName, teamReady, email }: {
  draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void;
  name: string; setName: (v: string) => void; teamReady: boolean; email: string | null;
}) {
  return (
    <>
      <WhoNote icon="user">These only change Keel for you. Your co-worker has their own.</WhoNote>
      <PushCard />
      <OutlookConnectCard />
      <Card id="you" fold="settings.you" startsFolded className="scroll-mt-28">
        <CardHeader icon="user" title="You" help="mySettings" />
        <div className="flex flex-col gap-5 p-5">
          <Row icon="pencil" title="Your name" text={`Shown to your co-worker next to calls and changes you make${email ? ` (signed in as ${email})` : ''}.`}>
            <input value={name} onChange={(e) => setName(e.target.value)} disabled={!teamReady} placeholder="Your first name" aria-label="Your name"
              className="h-10 w-48 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)] disabled:opacity-50" />
          </Row>
          {!teamReady && <UpdateNote file="0006_team.sql" title={'Names, assigning clients and "who did what" need a one-off database update.'} />}
          <Row icon="home" title="Start page" text="The page Keel opens on when you sign in.">
            <select value={draft.startPage} onChange={(e) => set('startPage', e.target.value as AppSettings['startPage'])} aria-label="Start page"
              className="h-10 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]">
              {START_PAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Row>
        </div>
      </Card>

      <Card fold="settings.yourcalls" startsFolded>
        <CardHeader icon="phone" title="Your calls" help="logCall" />
        <div className="flex flex-col gap-5 p-5">
          <Row icon="users" title="Calls page shows first" text="Everyone's clients, or only the ones assigned to you. You can switch on the Calls page at any time.">
            <Segmented value={draft.callsView} onChange={(v) => set('callsView', v)} options={[['everyone', 'Everyone'], ['mine', 'Only mine']]} />
          </Row>
          <Row icon="phoneMissed" title="Call again after no answer" text="Suggested follow-up when a call is not answered, goes to voicemail or is busy.">
            <NumberField label="Days" value={draft.callAgainAfterNoAnswer} min={0} onChange={(v) => set('callAgainAfterNoAnswer', v)} />
          </Row>
          <Row icon="check" title="Call again after a good call" text="Suggested follow-up when the client answers.">
            <NumberField label="Days" value={draft.callAgainAfterAnswered} min={0} onChange={(v) => set('callAgainAfterAnswered', v)} />
          </Row>
        </div>
      </Card>

      <Card fold="settings.yourmatches" startsFolded>
        <CardHeader icon="building" title="Your property matches" help="matchStrength" />
        <div className="flex flex-col gap-5 p-5">
          <Row icon="sparkle" title="Show Possible matches" text="Possible matches are a looser fit (another area, or area not stated). Turn off to see only Good and Strong.">
            <Switch on={draft.showPossibleMatches} onChange={(v) => set('showPossibleMatches', v)} label="Show Possible matches" />
          </Row>
          <Row icon="pound" title="Show properties over a client's LHA" text="As standard Keel hides anything whose rent is above the LHA the client is paid there. Turn on to see them too, marked in red.">
            <Switch on={draft.showOverLha} onChange={(v) => set('showOverLha', v)} label="Show properties over LHA" />
          </Row>
          <Row icon="pin" title="Show outside London to London officers' clients" text="As standard a client sent by a London housing officer is never offered anything outside Greater London. Turn on to see it, marked in amber.">
            <Switch on={draft.showOutsideLondon} onChange={(v) => set('showOutsideLondon', v)} label="Show outside London" />
          </Row>
        </div>
      </Card>

      <p className="m-0 flex items-center gap-2 text-[13px] text-[var(--ink-muted)]">
        <Icon name="moon" size={14} /> Light or dark mode is set on each device with the moon button at the top.
      </p>
    </>
  );
}

// ── Team settings ──────────────────────────────────────────────────

function TeamSettingsTab({ draft, set, saved, canEdit, ownerName, rolesReady }: {
  draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void; saved: AppSettings;
  canEdit: boolean; ownerName: string | null; rolesReady: boolean;
}) {
  const { data: applicants = [] } = useApplicants();
  const active = useMemo(() => applicants.filter(isActive), [applicants]);
  const urgentDraft = active.filter((a) => draft.urgentLevels.includes(a.urgency ?? '')).length;

  return (
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0">
      {canEdit ? (
        <WhoNote icon="users">
          These rules apply to everyone. Changing them updates tiers, urgent flags and matches for all of you straight away.
          {rolesReady ? ' Only you, as the owner, can change them.' : ''}
        </WhoNote>
      ) : (
        <WhoNote icon="key">Only {ownerName ?? 'the owner'} can change team settings. You can see them here, and set your own preferences under My settings.</WhoNote>
      )}
      {!rolesReady && <UpdateNote file="0007_owner.sql" title="To make team settings yours alone, run a one-off database update.">Until then anyone signed in can change them.</UpdateNote>}

      <Card fold="settings.tiers" startsFolded>
        <CardHeader icon="layers" title="Referral triage: tier logic" help="tiers" />
        <div className="flex flex-col gap-4 p-5">
          <p className="m-0 text-[15px] text-[var(--ink-muted)]">
            Tiers are checked from the top. A client gets the first tier whose conditions they meet; the last tier is everyone else.
            Add, rename, reorder or remove tiers as the business changes.
          </p>
          <TierLogicEditor logic={draft.tierLogic} saved={saved.tierLogic} onChange={(l) => set('tierLogic', l)} active={active} />
          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--line)] pt-4">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--paper-2)] text-[var(--ink-muted)]"><Icon name="pencil" size={16} /></span>
            <div className="min-w-[220px] flex-1">
              <div className="text-[15px] font-medium text-[var(--ink)]">Co-workers can set a tier by hand</div>
              <div className="text-[13px] text-[var(--ink-muted)]">When off, only the owner can override a client's tier on the client page.</div>
            </div>
            <Switch on={draft.membersCanSetTier} onChange={(v) => set('membersCanSetTier', v)} label="Co-workers can set a tier by hand" />
          </div>
        </div>
      </Card>

      <BackfillCard />

      <Card fold="settings.urgency" startsFolded>
        <CardHeader icon="alert" title="Referral triage: urgency" sub={`${urgentDraft} active flagged`} help="urgent" />
        <div className="flex flex-col gap-3 p-5">
          <p className="m-0 text-[15px] text-[var(--ink-muted)]">Urgent clients are flagged, sorted first in the pipeline and call list, and ranked higher for properties.</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(URGENCY_LABEL).filter(([k]) => k !== 'none').map(([k, label]) => (
              <Toggle key={k} on={draft.urgentLevels.includes(k)} label={label}
                onChange={(v) => set('urgentLevels', v ? [...draft.urgentLevels, k] : draft.urgentLevels.filter((x) => x !== k))} />
            ))}
          </div>
        </div>
      </Card>

      <Card fold="settings.matching" startsFolded>
        <CardHeader icon="building" title="Property matching" help="matchStrength" />
        <div className="flex flex-col gap-5 p-5">
          <Row icon="flag" title="Premium properties" text={`Anything over ${money(draft.premiumRent)} pcm is always offered to these clients, whatever their budget or area.`}>
            <NumberField label="Rent over" prefix="£" value={draft.premiumRent} min={0} step={50} onChange={(v) => set('premiumRent', v)} />
          </Row>
          <div className="flex flex-wrap gap-2 pl-12">
            <Toggle on={draft.premiumFor.pip} label="PIP (alone, or with UC or LCWRA)" onChange={(v) => set('premiumFor', { ...draft.premiumFor, pip: v })} />
            <Toggle on={draft.premiumFor.fullTime} label="Full-time work" onChange={(v) => set('premiumFor', { ...draft.premiumFor, fullTime: v })} />
            <Toggle on={draft.premiumFor.lcwra} label="LCWRA" onChange={(v) => set('premiumFor', { ...draft.premiumFor, lcwra: v })} />
            <Toggle on={draft.premiumFor.partTime} label="Part-time work" onChange={(v) => set('premiumFor', { ...draft.premiumFor, partTime: v })} />
          </div>
          <Row icon="pound" title="Limit for clients on UC alone"
            text={draft.ucOnlyCapFollowsLha
              ? `A client on UC with no PIP or LCWRA, and not working, is never matched above their own LHA where the property is (plus any top-up they said they can pay), even with Show over LHA on. Where a property's LHA area is not known, this figure is used instead. 0 turns the limit off.`
              : 'A client on UC with no PIP or LCWRA, and not working, is never matched to a property above this rent, whatever budget they gave. 0 turns the limit off.'}>
            <NumberField label="Rent up to" prefix="£" value={draft.ucOnlyRentCap} min={0} step={50} onChange={(v) => set('ucOnlyRentCap', v)} />
          </Row>
          <div className="flex flex-wrap gap-2 pl-12">
            <Toggle on={draft.ucOnlyCapFollowsLha} label="Follow their LHA where the property is" onChange={(v) => set('ucOnlyCapFollowsLha', v)} />
          </div>
          <Row icon="clock" title="Old referrals" text="On each property's list, a client referred longer ago than this sits below newer ones, unless they are a Good or Strong match. 0 turns it off.">
            <NumberField label="Days" value={draft.staleReferralDays} min={0} onChange={(v) => set('staleReferralDays', v)} />
          </Row>
          <Row icon="trash" title="Old property lists" text="The Saved lists panel offers to purge lists older than this.">
            <NumberField label="Days" value={draft.purgeAfterDays} min={1} onChange={(v) => set('purgeAfterDays', v)} />
          </Row>
        </div>
      </Card>

      <FocusBoroughs draft={draft} set={set} />

      <LhaSettings draft={draft} set={set} />

      <WhatsAppSettings draft={draft} set={set} />

      <RequestTemplates draft={draft} set={set} />

      <SharingSettings draft={draft} set={set} clients={active} />

      <MoneySettings draft={draft} set={set} />
      <InvoiceSettingsCard draft={draft} set={set} />
      <BusinessDetailsCard draft={draft} set={set} />
      <OutlookTeamCard draft={draft} set={set} />

      <Card fold="settings.progress" startsFolded>
        <CardHeader icon="flag" title="Client progress" help="progress" />
        <div className="flex flex-col gap-4 p-5">
          <p className="m-0 text-[15px] text-[var(--ink-muted)]">
            A client is flagged as stuck when nothing has moved for this many days: not their stage, and not any property they are going for.
            A viewing coming up always counts as moving. 0 turns the flag off for that stage.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(['lead', 'referred', 'viewing', 'offer'] as const).map((st) => (
              <div key={st} className="flex flex-col gap-1.5 rounded-lg bg-[var(--surface-2)] p-3">
                <span className="text-[15px] font-medium text-[var(--ink)]">{({ lead: 'Lead', referred: 'Referred', viewing: 'Viewing', offer: 'Offer' })[st]}</span>
                <NumberField label="Days" value={draft.stuckAfterDays[st]} min={0}
                  onChange={(v) => set('stuckAfterDays', { ...draft.stuckAfterDays, [st]: v })} />
              </div>
            ))}
          </div>
          <Row icon="clock" title="Leads go cold after" text="A lead or referral with no property in play, no next step booked and nothing moving for this long. Home offers to move them all to Lost in one tap (0 means never).">
            <NumberField label="Days" value={draft.coldAfterDays} min={0} onChange={(v) => set('coldAfterDays', v)} />
          </Row>
          <Row icon="chat" title="WhatsApp outreach: no reply after" text="A client messaged on WhatsApp with nothing back for this long shows No reply on the Pipeline and their page.">
            <NumberField label="Days" value={draft.outreach.noReplyDays} min={0} onChange={(v) => set('outreach', { ...draft.outreach, noReplyDays: v })} />
          </Row>
          <Row icon="trash" title="Move to Lost after no reply" text={draft.outreach.lostAfterDays > 0
            ? `Each morning, an active client with no reply to Keel's WhatsApp for ${draft.outreach.lostAfterDays} days moves to Lost, with a line on their timeline. Never one on ice, with a viewing booked or further, or with a note, call or message since. 0 turns it off.`
            : 'Off. Set the days and, each morning, an active client with no reply to Keel\'s WhatsApp for that long moves to Lost, with a line on their timeline. Never one on ice, with a viewing booked or further, or with a note, call or message since.'}>
            <NumberField label="Days" value={draft.outreach.lostAfterDays} min={0} onChange={(v) => set('outreach', { ...draft.outreach, lostAfterDays: Math.round(v) })} />
          </Row>
          <Row icon="mail" title="First reply to a housing officer" text="When an officer sends a client, the first reply is due within this many working hours. The viewing's outcome is due back to them the same day. Both show on Home under Waiting on us.">
            <NumberField label="Hours" value={draft.responses.replyHours} min={0} step={0.5} onChange={(v) => set('responses', { ...draft.responses, replyHours: v })} />
          </Row>
          <Row icon="clock" title="Working hours" text="Monday to Friday. Reply targets only count these hours, so a nomination at 5pm on Friday is due by Monday morning.">
            <span className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--ink-muted)]">
              <input type="time" value={draft.responses.dayStart} aria-label="Working day starts" onChange={(e) => e.target.value && set('responses', { ...draft.responses, dayStart: e.target.value })}
                className="h-10 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 font-mono text-[15px] text-[var(--ink)]" />
              to
              <input type="time" value={draft.responses.dayEnd} aria-label="Working day ends" onChange={(e) => e.target.value && set('responses', { ...draft.responses, dayEnd: e.target.value })}
                className="h-10 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 font-mono text-[15px] text-[var(--ink)]" />
            </span>
          </Row>
          <Row icon="calendar" title="Stop chasing after" text="Nominations and viewings older than this drop off Waiting on us.">
            <NumberField label="Days" value={draft.responses.watchDays} min={1} onChange={(v) => set('responses', { ...draft.responses, watchDays: v })} />
          </Row>
        </div>
      </Card>

      <TargetsSettings draft={draft} set={set} />

      <ChecklistSettings draft={draft} set={set} />

      <Card fold="settings.calls" startsFolded>
        <CardHeader icon="phone" title="Calls" help="calls" />
        <div className="flex flex-col gap-5 p-5">
          <Row icon="user" title="First call for new clients" text="A new client not called within this many days of arriving shows as overdue on the Calls page for both of you.">
            <NumberField label="Days" value={draft.firstCallWithinDays} min={0} onChange={(v) => set('firstCallWithinDays', v)} />
          </Row>
          <p className="m-0 pl-12 text-[13px] text-[var(--ink-muted)]">How long to wait before calling again is a personal setting, under My settings.</p>
        </div>
      </Card>
    </fieldset>
  );
}

/** Team settings: when letting fees and incentives fall due, when a first month's rent is expected, and the wording for chasing a fee. */
function MoneySettings({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const box = 'h-10 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]';
  const due = (key: 'feeDue' | 'incentiveDue' | 'officerIncentiveDue' | 'firstRentExpected', label: string, canWait: boolean) => (
    <span className="flex flex-wrap items-center gap-2">
      <input type="number" min={0} value={draft[key].n} aria-label={`${label}: how long`}
        onChange={(e) => set(key, { ...draft[key], n: Math.max(0, Number(e.target.value) || 0) })}
        className="h-10 w-20 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 font-mono text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
      <select value={draft[key].unit} aria-label={`${label}: unit`} onChange={(e) => set(key, { ...draft[key], unit: e.target.value as DueRule['unit'] })} className={box}>
        <option value="days">days</option><option value="weeks">weeks</option><option value="months">months</option>
      </select>
      {canWait ? (
        <select value={draft[key].from ?? 'sign_up'} aria-label={`${label}: counted from`} onChange={(e) => set(key, { ...draft[key], from: e.target.value as DueFrom })} className={box}>
          <option value="sign_up">after sign up</option>
          <option value="first_rent">after first rent is paid</option>
        </select>
      ) : <span className="text-[13px] text-[var(--ink-muted)]">after sign up</span>}
    </span>
  );
  return (
    <Card fold="settings.finances" startsFolded>
      <CardHeader icon="pound" title="Finances" help="money" />
      <div className="flex flex-col gap-5 p-5">
        <Row icon="calendar" title="Letting fees fall due" text="For the landlord, or a provider with no rule of its own. A provider's own rule (Settings, Providers) wins.">
          {due('feeDue', 'Letting fees fall due', true)}
        </Row>
        <Row icon="calendar" title="Council incentives should arrive by" text="Incentives claimed from the council, counted from the sign-up date. Anything not paid by then shows as overdue.">
          {due('incentiveDue', 'Incentives due', false)}
        </Row>
        <Row icon="calendar" title="Incentives that come with a housing officer's referral fall due" text="Nothing to claim: they are owed from sign up. 0 days means due on the sign-up date.">
          {due('officerIncentiveDue', 'Incentives with a referral due', false)}
        </Row>
        <Row icon="clock" title="First month's rent usually arrives" text="For fees that wait for it: the date it is expected goes on the calendar, and you are asked to check if it is late.">
          {due('firstRentExpected', 'First rent expected', false)}
        </Row>
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-4">
          <label htmlFor="fee-chase" className="text-[15px] font-medium text-[var(--ink)]">Wording when chasing a provider for a fee</label>
          <textarea id="fee-chase" rows={4} value={draft.feeChaseMessage} onChange={(e) => set('feeChaseMessage', e.target.value)}
            className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
          <p className="m-0 text-[12px] text-[var(--ink-muted)]">
            Placeholders: <code className="font-mono text-[var(--ink)]">{'{provider_first_name} {amount} {client_first_name} {property_address} {due_date} {my_name}'}</code>
          </p>
          {draft.feeChaseMessage !== DEFAULT_FEE_CHASE && (
            <button type="button" onClick={() => set('feeChaseMessage', DEFAULT_FEE_CHASE)} className="self-start text-[13px] text-[var(--link)] hover:underline">Use the standard wording</button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Team settings: Keel's details and bank details printed on invoices, numbering, VAT, and the WhatsApp wording. */
/** The team's targets: placements and fees for a week, a month and a year. 0 leaves a target out. */
function TargetsSettings({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const rows: Array<[keyof Targets, string]> = [['week', 'Each week'], ['month', 'Each month'], ['year', 'Each year']];
  const put = (k: keyof Targets, field: keyof Target, v: number) => set('targets', { ...draft.targets, [k]: { ...draft.targets[k], [field]: v } });
  const clashes = targetClashes(draft.targets, draft.monthlyGoal);
  return (
    <Card fold="settings.targets" startsFolded id="targets" className="scroll-mt-28">
      <CardHeader icon="flag" title="Targets" help="targets" />
      <div className="flex flex-col gap-3 p-5">
        <p className="m-0 text-[15px] text-[var(--ink-muted)]">
          Shown on Home as progress bars: the week on its own, the month and year in a card that opens. Placements are clients who moved in;
          fees are letting fees and incentives signed up. 0 leaves a target out.
        </p>
        {rows.map(([k, label]) => (
          <div key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-[var(--surface-2)] px-3 py-2.5">
            <span className="w-[110px] text-[15px] font-medium text-[var(--ink)]">{label}</span>
            <span className="flex items-center gap-2">
              <NumberField label="Placements" value={draft.targets[k].placements} min={0} onChange={(v) => put(k, 'placements', Math.round(v))} />
              <span className="text-[13px] text-[var(--ink-muted)] sm:hidden">placements</span>
            </span>
            <span className="flex items-center gap-2">
              <NumberField label="Fees" prefix="£" value={draft.targets[k].fees} min={0} step={100} onChange={(v) => put(k, 'fees', v)} />
              <span className="text-[13px] text-[var(--ink-muted)] sm:hidden">in fees</span>
            </span>
          </div>
        ))}
        {clashes.length > 0 && (
          <div className="flex flex-col gap-2 rounded-md px-3 py-2 text-[14px]" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
            <span className="flex items-start gap-2"><Icon name="alert" size={15} className="mt-[3px] shrink-0" />
              <span>These do not agree: {clashes.map((c, i) => <span key={c}>{i ? '; ' : ''}{c.charAt(0).toLowerCase() + c.slice(1)}</span>)}. Home shows On track or Behind pace from each, so they should tell the same story.</span>
            </span>
            {draft.targets.month.placements > 0 && (
              <span><Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => set('targets', targetsFromMonth(draft.targets))}>Work the week and year out from the month</Button></span>
            )}
          </div>
        )}
        <div className="flex flex-col gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2.5">
          <span className="text-[15px] font-medium text-[var(--ink)]">The month's goal, on Weekly numbers</span>
          <span className="flex flex-wrap items-center gap-2 text-[14px] text-[var(--ink-muted)]">
            <GoalBox label="Placements at least" value={draft.monthlyGoal.placementsMin} onChange={(v) => set('monthlyGoal', { ...draft.monthlyGoal, placementsMin: v })} />
            to
            <GoalBox label="Placements at most" value={draft.monthlyGoal.placementsMax} onChange={(v) => set('monthlyGoal', { ...draft.monthlyGoal, placementsMax: v })} />
            placements, at least
            <GoalBox label="With an incentive" value={draft.monthlyGoal.withIncentive} onChange={(v) => set('monthlyGoal', { ...draft.monthlyGoal, withIncentive: v })} />
            with an incentive
          </span>
        </div>
      </div>
    </Card>
  );
}

function GoalBox({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <input type="number" min={0} value={value} aria-label={label} onChange={(e) => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n)) onChange(Math.max(0, n)); }}
      className="h-10 w-20 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 font-mono text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
  );
}

const lines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);

/** The checks ticked off for every move-in, one per line. */
function ChecklistSettings({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const [text, setText] = useState(draft.moveInChecklist.join('\n'));
  // a reset (or the saved settings arriving) replaces what is typed
  useEffect(() => {
    setText((t) => (same(lines(t), draft.moveInChecklist) ? t : draft.moveInChecklist.join('\n')));
  }, [draft.moveInChecklist]);
  const standard = same(draft.moveInChecklist, DEFAULT_MOVE_IN_CHECKLIST);

  return (
    <Card fold="settings.checklist" startsFolded>
      <CardHeader icon="list" title="Move-in checklist" help="checklist" />
      <div className="flex flex-col gap-2 p-5">
        <label htmlFor="move-in-checklist" className="text-[15px] text-[var(--ink-muted)]">
          What to tick off for every move-in, once an offer is accepted. One check per line, in the order you do them.
        </label>
        <textarea id="move-in-checklist" rows={Math.max(6, lines(text).length + 1)} value={text}
          onChange={(e) => { setText(e.target.value); set('moveInChecklist', lines(e.target.value)); }}
          className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
        <p className="m-0 text-[12px] text-[var(--ink-muted)]">Renaming a check starts it unticked again for clients already moving in.</p>
        {!standard && (
          <button type="button" onClick={() => set('moveInChecklist', DEFAULT_MOVE_IN_CHECKLIST)} className="self-start text-[13px] text-[var(--link)] hover:underline">Use the standard checklist</button>
        )}
      </div>
    </Card>
  );
}

function InvoiceSettingsCard({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const inv = draft.invoice;
  const { receivables } = useReceivables();
  // the next number, past any already used with this prefix (KL-INV-0102 to 0104 raised by hand)
  const next = invoiceNumber(inv.prefix, nextInvoiceAtLeast(inv.prefix, inv.startAt, receivables.map((r) => r.invoice_number)));
  const missing = missingDetails(inv);
  const put = <K extends keyof InvoiceSettings>(k: K, v: InvoiceSettings[K]) => set('invoice', { ...inv, [k]: v });
  const box = 'h-10 w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]';
  const text = (k: 'businessName' | 'email' | 'phone' | 'companyNumber' | 'vatNumber' | 'bankName' | 'accountName' | 'sortCode' | 'accountNumber' | 'prefix', label: string, extra: { placeholder?: string; mono?: boolean } = {}) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-[var(--ink-muted)]">{label}</span>
      <input value={inv[k]} onChange={(e) => put(k, e.target.value)} placeholder={extra.placeholder} className={`${box} ${extra.mono ? 'font-mono' : ''}`} />
    </label>
  );
  return (
    <Card fold="settings.invoices" startsFolded id="invoices">
      <CardHeader icon="file" title="Invoices" help="invoices" />
      <div className="flex flex-col gap-5 p-5">
        <p className="m-0 text-[14px] text-[var(--ink-muted)]">Printed on every invoice. Raise one from the Invoice button next to a fee on Finances.</p>
        {missing.length > 0 && (
          <p className="m-0 flex gap-2 rounded-md px-3 py-2 text-[14px]" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
            <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
            <span>Your {missing.join(' and ')} {missing.length === 1 ? 'is' : 'are'} blank, so invoices go out without {missing.includes('bank details') ? 'anywhere to pay' : 'them'}. Fill {missing.length === 1 ? 'it' : 'them'} in below and save team settings.</span>
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {text('businessName', 'Business name')}
          {text('companyNumber', 'Company number', { placeholder: 'Optional', mono: true })}
          <label className="flex flex-col gap-1.5 sm:row-span-2">
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">Address (one line each)</span>
            <textarea rows={4} value={inv.address} onChange={(e) => put('address', e.target.value)} className={`${box} h-auto py-2`} />
          </label>
          {text('email', 'Email')}
          {text('phone', 'Phone', { mono: true })}
        </div>
        <div className="grid gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-2">
          {text('accountName', 'Account name')}
          {text('bankName', 'Bank', { placeholder: 'Optional' })}
          {text('sortCode', 'Sort code', { placeholder: '00-00-00', mono: true })}
          {text('accountNumber', 'Account number', { mono: true })}
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">Line under the bank details</span>
            <input value={inv.terms} onChange={(e) => put('terms', e.target.value)} className={box} />
          </label>
        </div>
        <div className="grid gap-4 border-t border-[var(--line)] pt-4 sm:grid-cols-2">
          {text('prefix', 'Invoice numbers start with', { mono: true })}
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-[var(--ink-muted)]">Lowest number to use</span>
            <input type="number" min={1} value={inv.startAt} onChange={(e) => put('startAt', Math.max(1, Math.floor(Number(e.target.value) || 1)))} className={`${box} font-mono`} />
            <span className="text-[12px] text-[var(--ink-muted)]">Next invoice: <strong className="font-mono text-[var(--ink)]">{next}</strong> (never a number already used; numbers are 4 digits, so start with KL-INV- for KL-INV-0105)</span>
          </label>
          <label className="flex items-center gap-2 text-[15px] text-[var(--ink)]">
            <input type="checkbox" checked={inv.vatRegistered} onChange={(e) => put('vatRegistered', e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            VAT registered (fees include VAT at 20%, shown on the invoice)
          </label>
          {inv.vatRegistered && text('vatNumber', 'VAT number', { mono: true })}
        </div>
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-4">
          <label htmlFor="invoice-message" className="text-[15px] font-medium text-[var(--ink)]">Wording when sending an invoice on WhatsApp</label>
          <textarea id="invoice-message" rows={4} value={draft.invoiceMessage} onChange={(e) => set('invoiceMessage', e.target.value)}
            className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
          <p className="m-0 text-[12px] text-[var(--ink-muted)]">
            Placeholders: <code className="font-mono text-[var(--ink)]">{'{provider_first_name} {invoice_number} {amount} {client_first_name} {property_address} {due_date} {account_name} {sort_code} {account_number} {my_name}'}</code>
          </p>
          {draft.invoiceMessage !== DEFAULT_INVOICE_MESSAGE && (
            <button type="button" onClick={() => set('invoiceMessage', DEFAULT_INVOICE_MESSAGE)} className="self-start text-[13px] text-[var(--link)] hover:underline">Use the standard wording</button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Team settings: whether clients are OK to share their details with landlords, for new clients and for everyone at once. */
function SharingSettings({ draft, set, clients }: {
  draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void; clients: Applicant[];
}) {
  const { ready } = useProviders();
  const bulk = useBulkShare();
  const { toast } = useToast();
  if (!ready) return null;
  const on = clients.filter((a) => a.share_with_landlords).length;
  const formYes = clients.filter((a) => a.consent === true).length;
  const run = (mode: 'on' | 'off' | 'form') => {
    const ask = mode === 'on'
      ? `Mark all ${clients.length} active clients as OK to share their details with landlords?\n\nOnly do this if every one of them has agreed.`
      : mode === 'off'
        ? `Mark all ${clients.length} active clients as not OK to share? Send client details will be blocked until you tick it again for each one.`
        : `Match the referral form? The ${formYes} who gave consent on it become OK to share; the other ${clients.length - formYes} become not OK.`;
    if (!window.confirm(ask)) return;
    bulk.mutate({ clients, mode }, {
      onSuccess: (n) => toast(n ? `Updated ${n} ${n === 1 ? 'client' : 'clients'}. Each one's timeline says so.` : 'Nothing to change', 'success'),
      onError: (e) => toast((e as Error).message, 'danger'),
    });
  };
  const small = 'min-h-0 px-3 py-1.5 text-[13px]';
  return (
    <Card fold="settings.sharing" startsFolded>
      <CardHeader icon="users" title="Sharing with landlords" sub={`${on} of ${clients.length} OK`} help="requests" />
      <div className="flex flex-col gap-5 p-5">
        <Row icon="plus" title="New clients start as OK to share"
          text="Only turn this on if your intake form asks clients to agree. Applies to every new client, website ones too, once the 0011 database update is run.">
          <Switch on={draft.shareWithLandlordsByDefault} onChange={(v) => set('shareWithLandlordsByDefault', v)} label="New clients start as OK to share" />
        </Row>
        <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-4">
          <div>
            <div className="text-[15px] font-medium text-[var(--ink)]">Everyone at once</div>
            <div className="text-[13px] text-[var(--ink-muted)]">
              {on} of {clients.length} active clients are OK to share now. These buttons change clients straight away; they are not part of Save team settings.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button busy={bulk.isPending} className={small} disabled={bulk.isPending} onClick={() => run('on')}>Turn on for everyone</Button>
            <Button busy={bulk.isPending} className={small} disabled={bulk.isPending} onClick={() => run('off')}>Turn off for everyone</Button>
            <Button busy={bulk.isPending} className={small} disabled={bulk.isPending} onClick={() => run('form')}>Match the referral form ({formYes} agreed)</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

// ── Team ───────────────────────────────────────────────────────────

function PeopleTab() {
  const people = usePeople();
  const { data: applicants = [] } = useApplicants();
  const { calls } = useCalls();
  const weekStart = addDays(-6);
  const stats = (id: string) => ({
    clients: applicants.filter((a) => a.assigned_to === id && isActive(a)).length,
    calls: calls.filter((c) => c.created_by === id && isoDay(new Date(c.created_at)) >= weekStart).length,
  });
  const unassigned = applicants.filter((a) => isActive(a) && !a.assigned_to).length;

  return (
    <>
      {!people.ready && <UpdateNote file="0006_team.sql" title="The team list, names and assigning clients need a one-off database update." />}

      <Card fold="settings.signin" startsFolded>
        <CardHeader icon="users" title="Who can sign in" sub={String(people.members.length)} help="team" />
        {people.members.length === 0 ? (
          <p className="m-0 p-5 text-[15px] text-[var(--ink-muted)]">Nobody yet. Each person appears here the first time they sign in after the update.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {people.members.map((m) => {
              const s = stats(m.id);
              const name = people.nameOf(m.id) ?? 'Someone';
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] px-5 py-3 last:border-b-0">
                  <Avatar name={name} size={40} accent={m.id === people.meId} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[15px] font-medium text-[var(--ink)]">
                      {name}
                      {m.id === people.meId && <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">You</span>}
                      {m.role === 'owner' && <span className="inline-flex items-center gap-1 rounded bg-[var(--ink)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--surface)]"><Icon name="key" size={11} />Owner</span>}
                    </div>
                    <div className="truncate text-[13px] text-[var(--ink-muted)]">{m.email}</div>
                  </div>
                  {people.isOwner && m.id !== people.meId && (
                    <HandOver toId={m.id} toName={name} meId={people.meId!} />
                  )}
                  <div className="flex gap-5 text-center">
                    <div><div className="font-mono text-[18px] font-semibold text-[var(--ink)]">{s.clients}</div><div className="text-[12px] text-[var(--ink-muted)]">clients</div></div>
                    <div><div className="font-mono text-[18px] font-semibold text-[var(--ink)]">{s.calls}</div><div className="text-[12px] text-[var(--ink-muted)]">calls this week</div></div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {people.ready && (
          <div className="border-t border-[var(--line)] px-5 py-3 text-[13px] text-[var(--ink-muted)]">
            {unassigned} active {unassigned === 1 ? 'client is' : 'clients are'} not assigned to anyone yet.
          </div>
        )}
      </Card>

      <Card fold="settings.addperson" startsFolded>
        <CardHeader icon="plus" title="Adding a co-worker">
          <Help title="Why invite only?">
            <p className="m-0">Keel holds clients' personal details, so only people you invite should be able to sign in. The sign-in page no longer creates new accounts.</p>
          </Help>
        </CardHeader>
        <ol className="m-0 flex list-none flex-col gap-3 p-5">
          {[
            'Open your Supabase project and go to Authentication, then Users.',
            'Choose Invite user and enter your co-worker\'s email. They get an email with a sign-in link.',
            'Once in, they can set a password from the round account button at the top right, and their name under My settings.',
            'In Authentication, then Sign In / Providers, turn off "Allow new users to sign up" so nobody else can create an account.',
          ].map((step, i) => (
            <li key={i} className="flex gap-3 text-[15px] text-[var(--ink)]">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[13px] font-semibold text-[var(--accent-ink)]">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}

// ── Pieces ─────────────────────────────────────────────────────────

function WhoNote({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 text-[15px] text-[var(--ink)]">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]"><Icon name={icon} size={16} /></span>
      {children}
    </div>
  );
}

function SaveBar({ dirty, who, saving, disabled, onUndo, onStandard, standardLabel, isStandard, onSave, saveLabel }: {
  dirty: boolean; who: string; saving: boolean; disabled: boolean; onUndo: () => void; onStandard: () => void;
  standardLabel: string; isStandard: boolean; onSave: () => void; saveLabel: string;
}) {
  return (
    <div className={`${dirty ? 'sticky bottom-4 z-10 shadow-[var(--shadow-pop)]' : 'shadow-[var(--shadow-card)]'} flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-5 py-3`}>
      <span className="text-[15px] text-[var(--ink-muted)]">{dirty ? `Unsaved changes. Saving affects ${who}.` : 'All changes saved.'}</span>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onStandard} disabled={isStandard}>{standardLabel}</Button>
        {dirty && <Button onClick={onUndo}>Undo changes</Button>}
        <Button variant="primary" onClick={onSave} disabled={!dirty || disabled || saving}>
          <Icon name="check" size={16} />{saving ? 'Saving…' : saveLabel}
        </Button>
      </div>
    </div>
  );
}

/** A pill that is ticked or not. */
function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!on)} aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
        on ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-[var(--line-strong)] text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
      <span className={`grid h-4 w-4 place-items-center rounded-full ${on ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'border border-[var(--line-strong)]'}`}>
        {on && <Icon name="check" size={11} strokeWidth={3} />}
      </span>
      {label}
    </button>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-[var(--accent)]' : 'bg-[var(--paper-2)]'}`}>
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-[var(--surface)] shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: Array<[T, string]> }) {
  return (
    <div className="inline-flex rounded-md border border-[var(--line-strong)] p-0.5">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} aria-pressed={v === value}
          className={`rounded px-3 py-1.5 text-[13px] font-medium transition-colors ${v === value ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Row({ icon, title, text, children }: { icon: IconName; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--paper-2)] text-[var(--ink-muted)]"><Icon name={icon} size={16} /></span>
      <div className="min-w-[220px] flex-1">
        <div className="text-[15px] font-medium text-[var(--ink)]">{title}</div>
        <div className="text-[13px] text-[var(--ink-muted)]">{text}</div>
      </div>
      {children}
    </div>
  );
}

function NumberField({ label, value, onChange, min, step = 1, prefix }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; step?: number; prefix?: string;
}) {
  return (
    <label className="flex items-center gap-2 text-[13px] text-[var(--ink-muted)]">
      <span className="sr-only sm:not-sr-only">{label}</span>
      <span className="flex items-center rounded-md border border-[var(--line-strong)] bg-[var(--surface)] focus-within:border-[var(--accent)]">
        {prefix && <span className="pl-2.5 font-mono text-[15px] text-[var(--ink-muted)]">{prefix}</span>}
        <input type="number" value={value} min={min} step={step} aria-label={label}
          onChange={(e) => { const n = Number(e.target.value); if (!Number.isNaN(n)) onChange(Math.max(min ?? -Infinity, n)); }}
          className="h-10 w-24 bg-transparent px-2.5 font-mono text-[15px] text-[var(--ink)] outline-none" />
      </span>
    </label>
  );
}

/** The owner hands control of team settings to someone else. */
function HandOver({ toId, toName, meId }: { toId: string; toName: string; meId: string }) {
  const hand = useHandOver();
  const { toast } = useToast();
  const go = () => {
    if (!window.confirm(`Make ${toName} the owner? They will control team settings (tier logic, urgency, matching rules) and you will become a member.`)) return;
    hand.mutate({ toId, meId }, {
      onSuccess: () => toast(`${toName} is now the owner`, 'success'),
      onError: (e) => toast(`Could not hand over: ${(e as Error).message}`, 'danger'),
    });
  };
  return (
    <button type="button" onClick={go} disabled={hand.isPending}
      className="rounded-md border border-[var(--line-strong)] px-2.5 py-1 text-[12px] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]">
      Make owner
    </button>
  );
}
