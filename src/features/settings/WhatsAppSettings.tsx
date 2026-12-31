import { Card, CardHeader } from '../../components/ui';
import { usePeople } from '../../lib/hooks';
import { useState } from 'react';
import { DEFAULT_ASK, DEFAULT_RECOMMEND, DEFAULT_REJECT, DEFAULT_VIEWING_CANCELLED, DEFAULT_VIEWING_MOVED, DEFAULT_WAITING, DEFAULT_WARM_UP, DEFAULT_WHATSAPP_MESSAGE, DEFAULT_WHATSAPP_REMINDER } from '../../lib/settings';
import type { AppSettings } from '../../lib/settings';
import { clientMessage, propertiesText, viewingMessage, waitingMessage } from '../../lib/whatsapp';
import { DRAFTS, warmUpText } from '../../lib/warmUp';
import type { DraftKind } from '../../lib/warmUp';
import { clientRejectText } from '../../lib/closeReferral';
import { recommendText } from '../../lib/shareWhatsApp';
import { askText, questionsFor } from '../../lib/askInfo';
import type { Applicant } from '../../lib/types';

type ViewingKey = 'whatsappReminder' | 'whatsappViewingMoved' | 'whatsappViewingCancelled';
const VIEWING_KINDS: Array<[ViewingKey, string, string]> = [
  ['whatsappReminder', 'Reminder', DEFAULT_WHATSAPP_REMINDER],
  ['whatsappViewingMoved', 'Viewing moved', DEFAULT_VIEWING_MOVED],
  ['whatsappViewingCancelled', 'Viewing cancelled', DEFAULT_VIEWING_CANCELLED],
];

type AnswerKey = 'askMessage' | 'waitingMessage' | 'rejectMessage';
/** Asking for what is missing, and what a new client is told when there is no home to send them */
const ANSWER_KINDS: Array<[AnswerKey, string, string]> = [
  ['askMessage', 'Asking for details', DEFAULT_ASK],
  ['waitingMessage', 'Nothing fits yet', DEFAULT_WAITING],
  ['rejectMessage', 'Keel cannot help', DEFAULT_REJECT],
];

const SAMPLE = {
  address_line: 'Ballards Lane, North Finchley N12 0DA', postcode: 'N12 0DA', borough: 'Barnet', property_type: 'Studio',
  bedrooms: 0, rent_pcm: 1100, rent_text: '£1,100 pcm', bills: 'Included', furnished: 'Furnished', available_from: null,
};

/** What someone with nothing recorded is asked, the first three */
const sampleQuestions = () => questionsFor({ id: 'sample', full_name: '[Client]', stage: 'referred', created_at: '2026-01-01T00:00:00Z', benefit_cap: null } as Applicant).missing.slice(0, 3);

/** Someone who has cooled off and has not said much, for the warm-up messages */
const SAMPLE_CLIENT = { id: 'sample', full_name: '[Client]', stage: 'referred', created_at: '2026-01-01T00:00:00Z', benefit_cap: null } as Applicant;
const WARM_KINDS = Object.keys(DRAFTS) as DraftKind[];

const PLACEHOLDERS: Array<[string, string]> = [
  ['{first name}', "the client's first name"],
  ['{a property}', '"a property", or "3 properties" when sending several'],
  ['{properties}', 'the details: type, address, rent, bills'],
  ['{my name}', 'whoever sends it (their name under My settings)'],
];

const RECOMMEND_PLACEHOLDERS: Array<[string, string]> = [
  ['{first name}', "the client's first name"],
  ['{keel contact}', 'how to reach Keel: "on WhatsApp" and a link to the phone under Invoices, else "by email" and the email there'],
  ['{website}', 'the website under Business details'],
  ['{my name}', 'whoever sends it'],
];

/** Team settings: the wording used when a property is sent to a client on WhatsApp, viewing messages, and the
 *  message a housed client is asked to forward to friends. */
export function WhatsAppSettings({ draft, set }: { draft: AppSettings; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => void }) {
  const { myName } = usePeople();
  const [viewingKind, setViewingKind] = useState<ViewingKey>('whatsappReminder');
  const [answerKind, setAnswerKind] = useState<AnswerKey>('askMessage');
  const [warmKind, setWarmKind] = useState<DraftKind>('never');
  const [, answerLabel, answerDefault] = ANSWER_KINDS.find(([k]) => k === answerKind)!;
  const [, viewingLabel, viewingDefault] = VIEWING_KINDS.find(([k]) => k === viewingKind)!;
  return (
    <Card fold="settings.whatsapp" startsFolded>
      <CardHeader icon="chat" title="WhatsApp message" help="whatsapp" />
      <div className="grid gap-5 p-5 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="wa-message" className="text-[15px] font-medium text-[var(--ink)]">Wording for clients</label>
          <textarea id="wa-message" rows={8} value={draft.whatsappMessage} onChange={(e) => set('whatsappMessage', e.target.value)}
            className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-[var(--ink-muted)]">
            {PLACEHOLDERS.map(([k, v]) => <li key={k}><code className="font-mono text-[var(--ink)]">{k}</code> {v}</li>)}
          </ul>
          {draft.whatsappMessage !== DEFAULT_WHATSAPP_MESSAGE && (
            <button type="button" onClick={() => set('whatsappMessage', DEFAULT_WHATSAPP_MESSAGE)} className="self-start text-[13px] text-[var(--link)] hover:underline">
              Use the standard wording
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[15px] font-medium text-[var(--ink)]">How it looks</span>
          <div className="whitespace-pre-wrap rounded-lg bg-[var(--accent-soft)] p-3 text-[14px] leading-relaxed text-[var(--ink)]">
            {/* WhatsApp shows *this* in bold */}
            {clientMessage('[Client]', [SAMPLE], myName ?? '[Your name]', draft.whatsappMessage).split(/\*([^*\n]+)\*/)
              .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
          </div>
          <p className="m-0 text-[13px] text-[var(--ink-muted)]">
            WhatsApp opens with this typed in. Nothing is sent until you press send there. Sharing a property without a client sends only the details.
          </p>
        </div>
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-5 md:col-span-2 md:grid md:grid-cols-2 md:gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-[15px] font-medium text-[var(--ink)]">Viewing messages to clients</span>
            <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--paper-2)] p-1" role="tablist" aria-label="Viewing message">
              {VIEWING_KINDS.map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={viewingKind === k} onClick={() => setViewingKind(k)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-[13px] font-medium ${viewingKind === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)]'}`}>
                  {label}
                </button>
              ))}
            </div>
            <textarea rows={4} value={draft[viewingKind]} onChange={(e) => set(viewingKind, e.target.value)} aria-label={`Wording for ${viewingLabel.toLowerCase()}`}
              className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <p className="m-0 text-[13px] text-[var(--ink-muted)]">
              <code className="font-mono text-[var(--ink)]">{'{address}'}</code> the property, <code className="font-mono text-[var(--ink)]">{'{when}'}</code> the day and time,{' '}
              <code className="font-mono text-[var(--ink)]">{'{old when}'}</code> the time before it moved or was cancelled.
              Sent from a booked viewing on the client's page or on Home.
            </p>
            {draft[viewingKind] !== viewingDefault && (
              <button type="button" onClick={() => set(viewingKind, viewingDefault)} className="self-start text-[13px] text-[var(--link)] hover:underline">
                Use the standard wording
              </button>
            )}
          </div>
          <div className="whitespace-pre-wrap self-start rounded-lg bg-[var(--accent-soft)] p-3 text-[14px] leading-relaxed text-[var(--ink)]">
            {viewingMessage(draft[viewingKind], { clientName: '[Client]', address: 'Ballards Lane, North Finchley N12 0DA', when: 'Thursday 2 October, 2pm', oldWhen: 'Wednesday 1 October, 11am', myName: myName ?? '[Your name]' })}
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-5 md:col-span-2 md:grid md:grid-cols-2 md:gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-[15px] font-medium text-[var(--ink)]">Messages to new clients</span>
            <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--paper-2)] p-1" role="tablist" aria-label="Message to a new client">
              {ANSWER_KINDS.map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={answerKind === k} onClick={() => setAnswerKind(k)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-[13px] font-medium ${answerKind === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)]'}`}>
                  {label}
                </button>
              ))}
            </div>
            <textarea rows={8} value={draft[answerKind]} onChange={(e) => set(answerKind, e.target.value)} aria-label={`Wording for ${answerLabel.toLowerCase()}`}
              className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <p className="m-0 text-[13px] text-[var(--ink-muted)]">
              <code className="font-mono text-[var(--ink)]">{'{first name}'}</code> the client, <code className="font-mono text-[var(--ink)]">{'{my name}'}</code> whoever sends it
              {answerKind === 'rejectMessage' && <>, <code className="font-mono text-[var(--ink)]">{'{reason}'}</code> a kind sentence for the reason picked (your own notes never go in it)</>}
              {answerKind === 'askMessage' && <>, <code className="font-mono text-[var(--ink)]">{'{questions}'}</code> only what is missing for that client, numbered</>}.
              {answerKind === 'askMessage' ? ' Opened by tapping Needs info on a client.' : ' Used in the Bin, and when a referral is rejected on a client\'s page.'}
            </p>
            {draft[answerKind] !== answerDefault && (
              <button type="button" onClick={() => set(answerKind, answerDefault)} className="self-start text-[13px] text-[var(--link)] hover:underline">Use the standard wording</button>
            )}
          </div>
          <div className="whitespace-pre-wrap self-start rounded-lg bg-[var(--accent-soft)] p-3 text-[14px] leading-relaxed text-[var(--ink)]">
            {answerKind === 'askMessage' ? askText('[Client]', sampleQuestions(), myName ?? '[Your name]', draft.askMessage) : answerKind === 'waitingMessage' ? waitingMessage('[Client]', myName ?? '[Your name]', draft.waitingMessage)
              : clientRejectText({ full_name: '[Client]' }, 'Outside the areas we cover', myName ?? '[Your name]', draft.rejectMessage)}
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-5 md:col-span-2 md:grid md:grid-cols-2 md:gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-[15px] font-medium text-[var(--ink)]">Warm-up messages to clients who have cooled off</span>
            <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--paper-2)] p-1" role="tablist" aria-label="Warm-up message">
              {WARM_KINDS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={warmKind === k} onClick={() => setWarmKind(k)}
                  className={`flex-1 rounded-md px-3 py-1.5 text-[13px] font-medium ${warmKind === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-card)]' : 'text-[var(--ink-muted)]'}`}>
                  {DRAFTS[k].label}
                </button>
              ))}
            </div>
            <textarea rows={8} value={draft.warmUpMessages[warmKind]} onChange={(e) => set('warmUpMessages', { ...draft.warmUpMessages, [warmKind]: e.target.value })} aria-label={`Wording for ${DRAFTS[warmKind].label.toLowerCase()}`}
              className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <p className="m-0 text-[13px] text-[var(--ink-muted)]">
              {'{first name}'} the client, {'{my name}'} whoever sends it
              {warmKind === 'home' && <>, {'{homes}'} "a home" or "2 homes", {'{properties}'} the homes that fit</>}
              {warmKind === 'details' && <>, {'{questions}'} what is missing for that client</>}.
              Used in Warm up, in Cooled off on the Pipeline. Keep health out of them.
            </p>
            {draft.warmUpMessages[warmKind] !== DEFAULT_WARM_UP[warmKind] && (
              <button type="button" onClick={() => set('warmUpMessages', { ...draft.warmUpMessages, [warmKind]: DEFAULT_WARM_UP[warmKind] })} className="self-start text-[13px] text-[var(--link)] hover:underline">Use the standard wording</button>
            )}
          </div>
          <div className="whitespace-pre-wrap self-start rounded-lg bg-[var(--accent-soft)] p-3 text-[14px] leading-relaxed text-[var(--ink)]">
            {warmUpText(warmKind, SAMPLE_CLIENT, { myName: myName ?? '[Your name]', homes: { n: 1, text: propertiesText([SAMPLE]) }, template: draft.warmUpMessages[warmKind] }).replace(/\*([^*\n]+)\*/g, '$1')}
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-5 md:col-span-2 md:grid md:grid-cols-2 md:gap-5">
          <div className="flex flex-col gap-2">
            <label htmlFor="wa-recommend" className="text-[15px] font-medium text-[var(--ink)]">Asking a client to recommend Keel</label>
            <textarea id="wa-recommend" rows={7} value={draft.whatsappRecommend} onChange={(e) => set('whatsappRecommend', e.target.value)}
              className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[14px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-[var(--ink-muted)]">
              {RECOMMEND_PLACEHOLDERS.map(([k, v]) => <li key={k}><code className="font-mono text-[var(--ink)]">{k}</code> {v}</li>)}
            </ul>
            <p className="m-0 text-[13px] text-[var(--ink-muted)]">
              Sent from a housed client's Progress card, for them to forward to friends. Keep council incentives out of it: it goes to the public.
            </p>
            {draft.whatsappRecommend !== DEFAULT_RECOMMEND && (
              <button type="button" onClick={() => set('whatsappRecommend', DEFAULT_RECOMMEND)} className="self-start text-[13px] text-[var(--link)] hover:underline">
                Use the standard wording
              </button>
            )}
          </div>
          <div className="whitespace-pre-wrap self-start rounded-lg bg-[var(--accent-soft)] p-3 text-[14px] leading-relaxed text-[var(--ink)] [overflow-wrap:anywhere]">
            {recommendText({ full_name: '[Client]' }, myName ?? '[Your name]', draft)}
          </div>
        </div>
      </div>
    </Card>
  );
}
