import type { CouncilActivity, CouncilState } from '../../lib/councilActivity';

/** What the colour on the Councils map shows. */
export type Lens = 'activity' | 'emails' | 'clients' | 'homes';
const plural = (one: string, many = `${one}s`) => (n: number) => (n === 1 ? one : many);
export const LENS: Record<Lens, { label: string; unit: (n: number) => string; hint: string }> = {
  activity: { label: 'Where things stand', unit: () => '', hint: 'Who wrote last, and how long ago' },
  emails: { label: 'Emails', unit: plural('email'), hint: 'Sent and received in the last 90 days' },
  clients: { label: 'Clients sent', unit: plural('client'), hint: 'Clients their officers have sent you' },
  homes: { label: 'Homes there', unit: plural('home'), hint: 'Available homes you have in their area' },
};
export const lensValue = (c: CouncilActivity, lens: Lens) => (lens === 'emails' ? c.sent + c.received : lens === 'clients' ? c.clients : c.homes.length);
/** Four shades of one blue, by size; nothing has its own grey. */
export const stepOf = (v: number, max: number) => (v <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil((v / max) * 4))));
/** The top of each shade, for the key. */
export const stepRanges = (max: number): Array<{ step: number; words: string }> => {
  const out: Array<{ step: number; words: string }> = [];
  for (let step = 1; step <= 4; step++) {
    const from = Math.floor(((step - 1) / 4) * max) + 1, to = Math.floor((step / 4) * max);
    if (to >= from) out.push({ step, words: from === to ? `${to}` : `${from} to ${to}` });
  }
  return out;
};
export const STATE_COLOUR: Record<CouncilState, string> = {
  waiting: 'var(--chart-late)', talking: 'var(--chart-in)', no_reply: 'var(--chart-due)', quiet: 'var(--chart-none)', none: 'var(--card)',
};
