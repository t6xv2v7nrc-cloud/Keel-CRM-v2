import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoVersion, locate } from './geo';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { isLocalProperty, localProperties, useLocalProperties } from './localProperties';
import { DEFAULT_SETTINGS, mergeSettings, myPart, teamPart } from './settings';
import type { AppSettings, MySettings } from './settings';
import { addDays, OUTCOME_LABEL, todayIso } from './calls';
import { DEAL_LABEL, isLive, shortAddress, shouldAdvance, stageFromDeals, stepAfter, takesOver, viewingWords } from './progress';
import { computeTier } from './tiering';
import { autoFill, fillWords } from './autoFill';
import type { BackfillRow } from './autoFill';
import { forgetHere, pairKey, pairsOf, rememberedHere, rememberHere } from './duplicates';
import { writeDropping } from './columns';
import { asColour } from './providerColours';
import { clockTime, moneyFee, shortDate } from './format';
import type {
  Activity, Applicant, Call, CallOutcome, Deal, DealStatus, OutreachStatus, Profile, Property, Provider, ProviderRequest, Receivable, RequestStatus, RequestType,
} from './types';
import { OUTREACH_WORDS } from './outreach';
import { followUpFrom, PROVIDER_OFF, PROVIDER_ON, providerFor, providerNumber, REQUEST_LABEL, ruleRent, tagOf, withdrawnBySwitchOff } from './requests';
import type { RuleRent } from './requests';
import { basisWords, describe, KIND_LABEL, lettingFeeFor, rentOf, signingUpWith, signUpPatch, STATUS_LABEL, statusOnInvoice } from './money';
import { invoiceNumber, nextInvoiceAtLeast } from './invoice';
import { CONTACT_KINDS, keptLastContacts, noteActivity } from './contacts';
import { changedFields, changeWords } from './propertyEdit';
import type { EditableProperty } from './propertyEdit';
import type { Channel } from './contacts';
import type { ReceivableDraft } from './money';
import { tableFromRows } from './lha';
import { boroughOf, recordFor, STATUS_WORDS } from './councils';
import { FEE_TYPE_WORDS, INVOICER_WORDS, ROUTE_WORDS } from './placements';
import type { Placement } from './placements';
import type { CouncilScheme, OfficerRecord, OfficerSend, OfficerStatus, SendKind } from './councils';
import type { LhaRateRow, LhaTable } from './lha';
import { MOVED_IN_ELSEWHERE, outcomeForMove, reasonCode } from './viewings';
import type { InboxItem } from '../features/bin/useInbox';
import type { ViewingOutcome } from './types';
import type { RuleOptions } from './matchRules';
import type { ApplicantStage } from '../types/extraction';
import { addressesSince, connectOutlook, disconnectOutlook, inboxSince, mailHeadersSince, messageByInternetId, outlookAccount, outlookConfigured, OutlookNeedsSignIn, sendFromOutlook } from './outlook';
import type { OutgoingMail } from './outlook';
import { receivedRows, sentRows } from './councilMail';
import type { CouncilMailRow } from './councilMail';
import { mailboxRow } from './councilActivity';
import type { Unlisted } from './councilActivity';
import { binText, officerAddresses, officerDomainsOf, officerRowFor, snippetOf, sortEmail, timelineWords } from './outlookMail';
import type { FoundAddress, GraphMessage, MailAddress } from './outlookMail';
import { assigneeFor } from './newClient';
import type { Task } from './tasks';
import { moveLine } from './stageRules';
import { mailboxKind, pastedRow } from './officerPaste';
import { keptProspectContext } from './prospects';
import type { ProspectContext } from './prospects';
import type { PastedOfficer } from './officerPaste';
import { orgOfEmail } from './search';
import { extractFromText } from './extract';
import { runMatching } from './matching';

// ── Applicants ──────────────────────────────────────────────────────
export function useApplicants() {
  return useQuery({
    queryKey: ['applicants'],
    queryFn: async (): Promise<Applicant[]> => {
      const { data, error } = await supabase
        .from('applicants')
        .select('*')
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data as Applicant[];
    },
  });
}

export function useApplicant(id: string | undefined) {
  return useQuery({
    queryKey: ['applicants', id],
    enabled: !!id,
    queryFn: async (): Promise<Applicant> => {
      const { data, error } = await supabase.from('applicants').select('*').eq('id', id).single();
      if (error) throw error;
      return data as Applicant;
    },
  });
}


/** Change triage answers or the tier, keep the stored tier in step with the
 *  rules (unless it was set by hand), and note the change on the timeline. */
export function useUpdateTriage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, patch, note }: { applicant: Applicant; patch: Partial<Applicant>; note: string }): Promise<{ filled: string | null }> => {
      // new words in their notes or must-haves: fill in any empty answers they give (never one already answered, or set now)
      const fill = 'notes' in patch || 'requirements' in patch
        ? autoFill({ ...applicant, ...patch }, { ageBand: 'age_band' in applicant, bedrooms: 'bedrooms_needed' in applicant })
        : { patch: {}, fills: [] };
      const fills = fill.fills.filter((f) => !(f.field in patch));
      const merged = { ...applicant, ...patch, ...Object.fromEntries(fills.map((f) => [f.field, f.to])) };
      const full: Partial<Applicant> = { ...patch, ...Object.fromEntries(fills.map((f) => [f.field, f.to])) };
      if (!('tier' in patch) && !merged.tier_locked) full.tier = computeTier(merged);
      // before an update has been run (0005's lock flag, 0023's age band, 0028's bedrooms), that column is left out
      const { error, dropped } = await writeDropping(full as Record<string, unknown>, (row) => supabase.from('applicants').update(row).eq('id', applicant.id));
      if (error) throw error;
      const kept = fills.filter((f) => !dropped.includes(f.field));
      const filled = kept.length ? fillWords(kept) : null;
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'updated', body: filled ? `${note}. Filled in from their notes: ${filled}` : note });
      return { filled };
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** The one-off backfill (A9): write exactly the rows shown on Settings, each change on the client's timeline. A tier
 *  set by hand stays; otherwise the tier follows the filled-in answers. Columns the database lacks are left out. */
export function useApplyBackfill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rows, applicants }: { rows: BackfillRow[]; applicants: Applicant[] }): Promise<{ done: number; failed: string[] }> => {
      const byId = new Map(applicants.map((a) => [a.id, a]));
      let done = 0;
      const failed: string[] = [];
      for (const r of rows) {
        const a = byId.get(r.id);
        if (!a) continue;
        const patch: Record<string, unknown> = Object.fromEntries(r.fills.map((f) => [f.field, f.to]));
        if (!a.tier_locked) patch.tier = computeTier({ ...a, ...patch });
        const { error, dropped } = await writeDropping(patch, (row) => supabase.from('applicants').update(row).eq('id', a.id));
        if (error) { failed.push(`${a.full_name}: ${error.message}`); continue; }
        const kept = r.fills.filter((f) => !dropped.includes(f.field));
        if (kept.length) await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: a.id, kind: 'updated', body: `Filled in from their notes (one-off): ${fillWords(kept)}` });
        done += 1;
      }
      return { done, failed };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

const ICE_UPDATE =
  'Putting a client on ice needs a one-off database update: run supabase/migrations/0017_on_ice.sql in the Supabase SQL Editor.';

/**
 * Put a client on ice (paused until they are ready, or until a date), or take them off. On ice, their next step
 * becomes checking in on the return date; taken off by hand, checking in today.
 */
export function useSetIce() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, on, until, reason }: { applicant: Applicant; on: boolean; until?: string | null; reason?: string | null }) => {
      const first = applicant.full_name.trim().split(/\s+/)[0];
      const why = reason?.trim() || null;
      const patch: Record<string, unknown> = on
        ? { iced_at: new Date().toISOString(), iced_until: until || null, iced_reason: why,
            next_step: until ? `Back from ice: check in with ${first}` : null, next_call_at: until || null }
        : { iced_at: null, iced_until: null, iced_reason: null, next_step: `Back from ice: check in with ${first}`, next_call_at: todayIso() };
      const { error } = await supabase.from('applicants').update(patch).eq('id', applicant.id);
      if (error) throw isMissingColumn(error) ? new Error(ICE_UPDATE) : error;
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: applicant.id, kind: 'updated',
        body: on ? `Put on ice${until ? ` until ${shortDate(until)}` : ''}${why ? `: ${why}` : ''}` : 'Taken off ice',
      });
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Delete an applicant and its activities. Calls, deals and receivables go with it (they cascade). */
export function useDeleteApplicant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // activities have no FK cascade — remove them explicitly first
      await supabase.from('activities').delete().eq('entity_type', 'applicant').eq('entity_id', id);
      const { error } = await supabase.from('applicants').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Advance/move an applicant's stage and log the activity in one go. */
export function useMoveStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, from, to, reason }: { id: string; from: ApplicantStage; to: ApplicantStage; reason?: string }) => {
      const body = moveLine(from, to, reason); // refuses a move back, or to Lost, that does not say why
      await updateApplicant(id, { stage: to, stage_changed_at: new Date().toISOString() });
      await supabase.from('activities').insert({
        entity_type: 'applicant',
        entity_id: id,
        kind: 'stage_change',
        body,
      });
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', vars.id] });
      qc.invalidateQueries({ queryKey: ['activities', 'applicant', vars.id] });
    },
  });
}

/** Reject a referral or move a client to Lost, with why on their timeline (closeReferral.ts); or reopen one, back to
 *  the stage they were at. Who did it is on the line, as with every activity. */
export function useCloseReferral() {
  const qc = useQueryClient();
  return useMutation({
    /** `also`: one more line, under the closing one (closed before the warm-up was done) */
    mutationFn: async ({ applicant, to, body, also }: { applicant: Applicant; to: ApplicantStage; body: string; also?: string }) => {
      await updateApplicant(applicant.id, { stage: to, stage_changed_at: new Date().toISOString() });
      const line = { entity_type: 'applicant', entity_id: applicant.id };
      const { error } = await supabase.from('activities').insert([{ ...line, kind: 'stage_change', body }, ...(also ? [{ ...line, kind: 'updated', body: also }] : [])]);
      if (error) throw error;
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** The timeline lines that moved clients to Lost, for why (stageRules.ts). Only asked for where they are shown. */
export function useLostLines(on: boolean) {
  const q = useQuery({
    queryKey: ['activities', 'lost'], enabled: on, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('activities').select('entity_id, body, created_at, actor').eq('kind', 'stage_change')
        .or('body.ilike.*lost*,body.ilike.Referral rejected*').order('created_at', { ascending: false }).limit(5000);
      if (error) throw error;
      return data as Array<Pick<Activity, 'entity_id' | 'body' | 'created_at' | 'actor'>>;
    },
  });
  return q.data ?? NO_LINES;
}
const NO_LINES: Array<Pick<Activity, 'entity_id' | 'body' | 'created_at' | 'actor'>> = [];

/** Move clients who have gone cold to Lost in one go, each with a line on their timeline saying why. */
export function useMarkCold() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clients: Array<{ id: string; stage: ApplicantStage; days: number }>) => {
      const now = new Date().toISOString();
      for (const ids of chunks(clients.map((c) => c.id))) {
        let res = await supabase.from('applicants').update({ stage: 'lost', stage_changed_at: now }).in('id', ids);
        if (res.error && isMissingColumn(res.error)) res = await supabase.from('applicants').update({ stage: 'lost' }).in('id', ids);
        if (res.error) throw res.error;
      }
      for (const part of chunks(clients, 200)) {
        await supabase.from('activities').insert(part.map((c) => ({
          entity_type: 'applicant', entity_id: c.id, kind: 'stage_change', body: `Stage ${c.stage} → lost (went cold: nothing for ${c.days} days)`,
        })));
      }
      return clients.length;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

// ── Duplicate clients (0014) ────────────────────────────────────────
const MERGE_UPDATE = 'Merging needs a one-off database update: run supabase/migrations/0014_merge_clients.sql in the Supabase SQL Editor.';
const noFunction = (e: { message?: string; code?: string }) => e.code === 'PGRST202' || /function|schema cache/i.test(e.message ?? '');
const NOBODY = '00000000-0000-0000-0000-000000000000';

/** Whether 0014 is in: merging a nobody into themselves does nothing, or fails if the function is missing. */
export function useMergeReady() {
  const q = useQuery({
    queryKey: ['merge-ready'],
    staleTime: 10 * 60_000,
    queryFn: async () => !(await supabase.rpc('merge_applicants', { keep: NOBODY, gone: NOBODY })).error,
  });
  return q.data ?? false;
}

/** Fold duplicate records into the one kept, in the database in one step each (see 0014). */
export function useMergeClients() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ keep, gone }: { keep: string; gone: string[] }) => {
      for (const id of gone) {
        const { error } = await supabase.rpc('merge_applicants', { keep, gone: id });
        if (error) throw noFunction(error) ? new Error(MERGE_UPDATE) : error;
      }
      return gone.length;
    },
    onSuccess: () => { void qc.invalidateQueries(); },
  });
}

/** Pairs of clients someone has said are not the same person: for the whole team (0052), else what this browser
 *  remembers. What the browser remembered from before is carried across once. */
export function useNotDuplicates() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['not-duplicates'],
    staleTime: 60_000,
    queryFn: async (): Promise<string[] | null> => {
      const read = async () => supabase.from('not_duplicates').select('applicant_id, other_id');
      let { data, error } = await read();
      if (error) return null; // before 0052
      const here = [...rememberedHere()];
      const known = new Set((data ?? []).map((r) => pairKey(r.applicant_id as string, r.other_id as string)));
      const carry = here.filter((p) => !known.has(p));
      if (carry.length) {
        // only pairs whose clients are both still here
        const ids = [...new Set(carry.flatMap((p) => p.split('|')))];
        const found = new Set(((await supabase.from('applicants').select('id').in('id', ids)).data ?? []).map((r) => r.id as string));
        const rows = carry.map((p) => p.split('|')).filter(([a, b]) => found.has(a) && found.has(b)).map(([applicant_id, other_id]) => ({ applicant_id, other_id }));
        const put = rows.length ? await supabase.from('not_duplicates').upsert(rows, { onConflict: 'applicant_id,other_id', ignoreDuplicates: true }) : { error: null };
        if (put.error) return [...known, ...here]; // a look-only person: theirs stay in this browser
        ({ data, error } = await read());
      }
      if (here.length) forgetHere();
      return (data ?? []).map((r) => pairKey(r.applicant_id as string, r.other_id as string));
    },
  });
  const pairs = useMemo(() => new Set(q.data ?? rememberedHere()), [q.data]);
  const say = useMutation({
    mutationFn: async (clients: Array<Pick<Applicant, 'id' | 'full_name'>>) => {
      const ids = clients.map((c) => c.id);
      if (q.data === null) { rememberHere(ids); return; }
      const { error } = await supabase.from('not_duplicates')
        .upsert(pairsOf(ids).map((p) => { const [applicant_id, other_id] = p.split('|'); return { applicant_id, other_id }; }), { onConflict: 'applicant_id,other_id', ignoreDuplicates: true });
      if (error) throw error;
      await supabase.from('activities').insert(clients.map((c) => ({ entity_type: 'applicant', entity_id: c.id, kind: 'updated',
        body: `Not the same person as ${clients.filter((o) => o.id !== c.id).map((o) => o.full_name).join(' or ')}` })));
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['not-duplicates'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
  return { pairs, say, shared: Array.isArray(q.data), ready: !q.isPending };
}

export interface ClientMerge { id: string; kept_id: string; gone_id: string; gone_name: string | null; merged_at: string; merged_by: string | null }

/** Merges that can still be undone (0051): the last 30 days, for the owner only. Empty for anyone else. */
export function useMerges(isOwner: boolean) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['client-merges'], enabled: isOwner, staleTime: 60_000,
    queryFn: async (): Promise<ClientMerge[]> => {
      const { data, error } = await supabase.from('client_merges').select('id, kept_id, gone_id, gone_name, merged_at, merged_by')
        .is('undone_at', null).not('gone', 'is', null).gte('merged_at', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('merged_at', { ascending: false });
      return error ? [] : (data as ClientMerge[]);
    },
  });
  const undo = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc('keel_undo_merge', { p_merge: id }); if (error) throw error; },
    onSuccess: () => { void qc.invalidateQueries(); },
  });
  return { merges: q.data ?? [], undo };
}

// ── Activities (per entity) ─────────────────────────────────────────
export function useActivities(entityType: string, entityId: string | undefined) {
  return useQuery({
    queryKey: ['activities', entityType, entityId],
    enabled: !!entityId,
    queryFn: async (): Promise<Activity[]> => {
      const { data, error } = await supabase
        .from('activities')
        .select('*')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Activity[];
    },
  });
}

/** Keel was in touch with a client just now (0037: last_contact_at): a contact note, a call, a WhatsApp send. Best
 *  effort, and quiet before 0037 is run; the timeline row is the record either way. */
export async function touchContact(applicantIds: string[], at = new Date().toISOString()) {
  for (const part of chunks([...new Set(applicantIds)])) {
    const { error } = await supabase.from('applicants').update({ last_contact_at: at }).in('id', part);
    if (error && !isMissingColumn(error)) throw error;
  }
}

/** A client got in touch just now (0037: last_inbound_at): a call Keel missed. Best effort, quiet before 0037.
 *  It answers Keel's WhatsApp too (0043). */
export async function touchInbound(applicantId: string, at = new Date().toISOString()) {
  const { error } = await supabase.from('applicants').update({ last_inbound_at: at }).eq('id', applicantId);
  if (error && !isMissingColumn(error)) throw error;
  const r = await supabase.from('applicants').update({ outreach_status: 'replied' }).eq('id', applicantId).in('outreach_status', ['sent', 'no_reply']);
  if (r.error && !isMissingColumn(r.error)) throw r.error;
}

/** Keel messaged clients on WhatsApp just now (0043): their outreach reads Messaged until they answer. Best effort,
 *  quiet before 0043. */
async function touchOutreach(applicantIds: string[], at = new Date().toISOString()) {
  for (const part of chunks([...new Set(applicantIds)])) {
    const { error } = await supabase.from('applicants').update({ last_outreach_at: at, outreach_status: 'sent' }).in('id', part);
    if (error && !isMissingColumn(error)) throw error;
  }
}

const OUTREACH_UPDATE = 'Outreach needs a one-off database update: run supabase/migrations/0043_outreach.sql in the Supabase SQL Editor.';

/** Mark what came of messaging clients on WhatsApp (0043): one client from their page, or many pasted on the Pipeline.
 *  Messaged also dates it now and counts as contact. Each goes on the client's timeline. */
export function useSetOutreach() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: OutreachStatus }) => {
      const now = new Date().toISOString();
      const patch = status === 'sent' ? { outreach_status: status, last_outreach_at: now } : { outreach_status: status };
      for (const part of chunks([...new Set(ids)])) {
        const { error } = await supabase.from('applicants').update(patch).in('id', part);
        if (error) throw isMissingColumn(error) ? new Error(OUTREACH_UPDATE) : error;
      }
      if (status === 'sent') await touchContact(ids, now);
      for (const part of chunks([...new Set(ids)], 200)) {
        await supabase.from('activities').insert(part.map((id) => ({
          entity_type: 'applicant', entity_id: id, kind: 'outreach', body: `WhatsApp outreach: ${OUTREACH_WORDS[status].toLowerCase()}`,
        })));
      }
      return ids.length;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Save a note on a client: how you spoke to them (or just a note) and what about. It goes on their timeline. */
export function useAddNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicantId, channel, text }: { applicantId: string; channel: Channel; text: string }) => {
      if (!text.trim()) throw new Error('Write the note first');
      const { error } = await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicantId, ...noteActivity(channel, text) });
      if (error) throw error;
      // speaking to them answers them (a plain note does not)
      if (channel !== 'note') await touchContact([applicantId]);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['activities'] });
      qc.invalidateQueries({ queryKey: ['applicants'] });
    },
  });
}

/** Note on a client's timeline that their details were shared with a landlord or agent, and how. Not a contact with the client. */
export function useLogShare() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, how }: { applicant: Pick<Applicant, 'id' | 'full_name'>; how: string }) => {
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: applicant.id, kind: 'shared',
        body: `Shared ${applicant.full_name.split(' ')[0]}'s details with a landlord or agent (${how})`,
      });
      // and on the log of who has seen or sent personal details (0048; nothing happens before it is run)
      await supabase.rpc('keel_note', { p_action: 'shared', p_client: applicant.id, p_note: how }).then(() => {}, () => {});
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  });
}

/** "Already answered": they were replied to outside Keel. Dated from their message, as when it happened is not known, so
 *  "last contact" never claims today; a plain line on the timeline says who said so. */
export function useAlreadyAnswered() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (who: Array<{ id: string; since: string }>): Promise<number> => {
      for (const w of who) {
        const { error } = await supabase.from('applicants').update({ last_contact_at: w.since }).eq('id', w.id);
        if (error) throw error;
      }
      for (const part of chunks(who, 200)) {
        await supabase.from('activities').insert(part.map((w) => ({ entity_type: 'applicant', entity_id: w.id, kind: 'updated', body: `Marked as already answered (their message of ${shortDate(w.since)})` })));
      }
      return who.length;
    },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['applicants'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

// ── Tasks (0053) ────────────────────────────────────────────────────

/** Every task still open, and the ones done in the last 60 days. `ready` is false until 0053 is run. */
export function useTasks() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['tasks'], staleTime: 30_000,
    queryFn: async (): Promise<Task[] | null> => {
      const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
      const { data, error } = await supabase.from('tasks').select('*').or(`done_at.is.null,done_at.gte.${since}`).order('due_on').limit(2000);
      if (error) { if (missingTable(error)) return null; throw error; }
      return data as Task[];
    },
  });
  const after = { onSuccess: () => { void qc.invalidateQueries({ queryKey: ['tasks'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); } };
  // on the timeline of what it is about, else its own
  const note = async (t: Pick<Task, 'id' | 'title' | 'applicant_id' | 'property_id' | 'provider_id'>, what: string) => {
    const [entity_type, entity_id] = t.applicant_id ? ['applicant', t.applicant_id] : t.property_id ? ['property', t.property_id] : t.provider_id ? ['provider', t.provider_id] : ['task', t.id];
    await supabase.from('activities').insert({ entity_type, entity_id, kind: 'task', body: `Task ${what}: ${t.title}` });
  };
  const save = useMutation({
    mutationFn: async ({ id, was, row }: { id?: string; was?: Task; row: Partial<Task> }) => {
      if (id && was) {
        const { error } = await supabase.from('tasks').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
        await note({ ...was, ...row, id }, row.due_on && row.due_on !== was.due_on ? `moved to ${shortDate(row.due_on)}` : 'changed');
        return;
      }
      const { data, error } = await supabase.from('tasks').insert(row).select('*').single();
      if (error) throw error;
      await note(data as Task, `added for ${shortDate((data as Task).due_on)}`);
    }, ...after,
  });
  const finish = useMutation({
    mutationFn: async ({ task, done }: { task: Task; done: boolean }) => {
      const me = (await supabase.auth.getSession()).data.session?.user.id ?? null;
      const { error } = await supabase.from('tasks').update({ done_at: done ? new Date().toISOString() : null, done_by: done ? me : null, updated_at: new Date().toISOString() }).eq('id', task.id);
      if (error) throw error;
      await note(task, done ? 'done' : 'put back');
    }, ...after,
  });
  const remove = useMutation({
    mutationFn: async (task: Task) => {
      const { error } = await supabase.from('tasks').delete().eq('id', task.id);
      if (error) throw error;
      await note(task, 'deleted');
    }, ...after,
  });
  return { tasks: q.data ?? NO_TASKS, ready: Array.isArray(q.data), save, finish, remove };
}
const NO_TASKS: Task[] = [];

/** When every client was last contacted (notes, calls, WhatsApp sends), for the Pipeline. */
const contactQuery = {
  queryKey: ['activities', 'contacts'],
  queryFn: async () => {
    const { data, error } = await supabase.from('activities').select('entity_type, entity_id, kind, body, created_at, actor')
      .eq('entity_type', 'applicant').in('kind', [...CONTACT_KINDS]).order('created_at', { ascending: false }).limit(5000);
    if (error) throw error;
    return data as ContactRow[];
  },
};
type ContactRow = Pick<Activity, 'entity_type' | 'entity_id' | 'kind' | 'body' | 'created_at' | 'actor'>;
const NO_CONTACTS: ContactRow[] = [];
export function useLastContacts() {
  const { calls } = useCalls();
  const rows = useQuery(contactQuery).data;
  return useMemo(() => keptLastContacts(rows, calls), [rows, calls]);
}
/** The same contacts line by line, with the calls: what a warm-up's tries are read from (warmUp.ts). */
export function useContactLines(): { rows: ContactRow[]; calls: Call[]; isLoading: boolean } {
  const { calls } = useCalls();
  const q = useQuery(contactQuery);
  return { rows: q.data ?? NO_CONTACTS, calls, isLoading: q.isLoading };
}

/** Most recent activity across all entities — for the dashboard feed. */
export function useRecentActivity(limit = 12) {
  return useQuery({
    queryKey: ['activities', 'recent', limit],
    queryFn: async (): Promise<Activity[]> => {
      const { data, error } = await supabase
        .from('activities')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as Activity[];
    },
  });
}

// ── WhatsApp ────────────────────────────────────────────────────────
const SENT = /^Sent (.+) on WhatsApp$/;
/** Key for "has this client been sent this property": client id and address. */
export const sentKey = (applicantId: string, address: string) => `${applicantId}|${address.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

/** Note on a client's timeline that properties were sent to them on WhatsApp (and by whom). */
export function useLogWhatsApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicantId, properties }: { applicantId: string; properties: Pick<Property, 'address_line'>[] }) => {
      const { error } = await supabase.from('activities').insert(properties.map((p) => ({
        entity_type: 'applicant', entity_id: applicantId, kind: 'whatsapp', body: `Sent ${p.address_line} on WhatsApp`,
      })));
      if (error) throw error;
      await touchContact([applicantId]);
      await touchOutreach([applicantId]);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['activities'] });
      qc.invalidateQueries({ queryKey: ['applicants'] });
    },
  });
}

export interface SentOnWhatsApp { at: string; actor: string | null }

/** Every property sent to a client on WhatsApp, by sentKey, most recent send kept. */
export function useSentOnWhatsApp() {
  const q = useQuery({
    queryKey: ['activities', 'whatsapp'],
    queryFn: async (): Promise<Activity[]> => {
      const { data, error } = await supabase.from('activities').select('*')
        .eq('kind', 'whatsapp').order('created_at', { ascending: false }).limit(2000);
      if (error) throw error;
      return data as Activity[];
    },
  });
  return useMemo(() => {
    const sent = new Map<string, SentOnWhatsApp>();
    for (const r of q.data ?? []) {
      const address = SENT.exec(r.body)?.[1];
      const key = address ? sentKey(r.entity_id, address) : null;
      if (key && !sent.has(key)) sent.set(key, { at: r.created_at, actor: r.actor ?? null });
    }
    return sent;
  }, [q.data]);
}

// ── Properties ──────────────────────────────────────────────────────
function useDbProperties() {
  return useQuery({
    queryKey: ['properties'],
    queryFn: async (): Promise<Property[]> => {
      const { data, error } = await supabase
        .from('properties')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Property[];
    },
  });
}

/** Every property: saved to the account (so on every device), plus any still only on this device. */
export function useProperties() {
  const db = useDbProperties();
  const local = useLocalProperties();
  const data = useMemo(() => [...local, ...(db.data ?? [])], [local, db.data]);
  return { data, isLoading: db.isLoading && local.length === 0 };
}

export type NewProperty = Pick<Property,
  'address_line' | 'postcode' | 'area' | 'borough' | 'property_type' | 'bedrooms' | 'rent_pcm' | 'rent_text'
  | 'bills' | 'furnished' | 'available_from' | 'notes' | 'source_tag'>;

/** A property to save; status and save time are kept when moving a list from this device. */
export type SavedProperty = NewProperty & Partial<Pick<Property, 'status' | 'created_at'>>;

/** Thrown when the properties table is missing the list columns (0004 not run yet). */
export class NeedsDatabaseUpdate extends Error {
  constructor() {
    super('Your database needs a one-off update before lists can sync. Run supabase/migrations/0004_properties_import.sql in the Supabase SQL Editor.');
  }
}
const isMissingColumn = (e: { message?: string; code?: string }) =>
  e.code === 'PGRST204' || /could not find the .+ column|schema cache/i.test(e.message ?? '');

/** In chunks, so a long list of ids never makes the request URL too long. */
const chunks = <T,>(xs: T[], size = 100) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, (i + 1) * size));

/** Save a pasted list to the account, so it shows on every device, and log each property. */
export function useAddProperties() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rows, source }: { rows: SavedProperty[]; source: string }): Promise<Property[]> => {
      // a list from a provider that is switched off comes in withdrawn, like the rest of its properties (before 0010 nothing is off)
      const provRes = await supabase.from('providers').select('*');
      const provs = (provRes.error ? [] : provRes.data ?? []) as Provider[];
      const off = new Set(provs.filter((x) => x.active === false).map((x) => tagOf(x.tag)));
      const isOff = (r: Pick<SavedProperty, 'source_tag'>) => off.has(tagOf(r.source_tag)) && tagOf(r.source_tag) !== '';
      // a provider whose rent follows the LHA: each property's rent is the lower of their cap and its LHA (refinement 3)
      const ruled = rows.map((r) => ruleRent(providerFor(r, provs), r));
      const toSave = rows.map((r, i) => ({
        status: 'void', ...r, ...(isOff(r) ? { status: 'withdrawn' } : {}),
        ...(ruled[i] ? { rent_pcm: ruled[i]!.rent, rent_text: null, lha_rate_pcm: ruled[i]!.lha } : {}),
      }));
      // one insert, so the whole list shares a save time (that is how Saved lists groups it)
      const { data, error } = await supabase.from('properties').insert(toSave).select();
      if (error) throw isMissingColumn(error) ? new NeedsDatabaseUpdate() : error;
      const added = data as Property[];
      await supabase.from('activities').insert(added.map((p, i) => ({
        entity_type: 'property',
        entity_id: p.id,
        kind: isOff(p) ? PROVIDER_OFF : 'created',
        body: `Added ${p.address_line} from a pasted list${source ? ` (${source})` : ''}${isOff(p) ? `, withdrawn: ${tagOf(p.source_tag)} is switched off` : ''}`
          + (ruled[i] ? `. Rent ${moneyFee(ruled[i]!.rent)} by ${ruled[i]!.words}` : ''),
      })));
      return added;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['properties'] }),
  });
}

/** Set a provider's available properties to the rent their rule says (refinement item 3), each change on the
 *  property's history. Properties only on this device are changed there. */
export function useApplyRentRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (changes: Array<{ property: Property; rule: RuleRent }>): Promise<number> => {
      let done = 0;
      for (const { property: p, rule } of changes) {
        const patch = { rent_pcm: rule.rent, rent_text: null, lha_rate_pcm: rule.lha };
        if (isLocalProperty(p.id)) { if (localProperties.update([p.id], patch)) done += 1; continue; }
        const { error } = await supabase.from('properties').update(patch).eq('id', p.id);
        if (error) throw error;
        await supabase.from('activities').insert({
          entity_type: 'property', entity_id: p.id, kind: 'updated',
          body: `${p.address_line}: rent ${p.rent_pcm != null ? moneyFee(p.rent_pcm) : p.rent_text ?? 'not set'} → ${moneyFee(rule.rent)} (${rule.words})`,
        });
        done += 1;
      }
      return done;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

export const PROPERTY_STATUS_LABEL: Record<Property['status'], string> = {
  void: 'Available', under_offer: 'Under offer', let: 'Let', withdrawn: 'Withdrawn',
};

export function useSetPropertyStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ p, status }: { p: Property; status: Property['status'] }) => {
      if (isLocalProperty(p.id)) { localProperties.setStatus([p.id], status); return; }
      const { error } = await supabase.from('properties').update({ status }).eq('id', p.id);
      if (error) throw error;
      await supabase.from('activities').insert({
        entity_type: 'property',
        entity_id: p.id,
        kind: 'updated',
        body: `${p.address_line}: ${PROPERTY_STATUS_LABEL[p.status]} → ${PROPERTY_STATUS_LABEL[status]}`,
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['properties'] }),
  });
}

/** Change a property's details (address, type, rent...). The change is noted on its history in words. */
export function useUpdateProperty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ p, next }: { p: Property; next: EditableProperty }): Promise<number> => {
      const patch = changedFields(p, next);
      if (Object.keys(patch).length === 0) return 0;
      if (!next.address_line.trim()) throw new Error('A property needs an address');
      if (isLocalProperty(p.id)) {
        if (!localProperties.update([p.id], patch)) throw new Error('This browser would not save the change');
        return Object.keys(patch).length;
      }
      const { error } = await supabase.from('properties').update(patch).eq('id', p.id);
      if (error) throw error;
      await supabase.from('activities').insert({
        entity_type: 'property', entity_id: p.id, kind: 'updated', body: `${p.address_line}: ${changeWords(p, patch)}`,
      });
      return Object.keys(patch).length;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

const READY_UPDATE = 'Marking a property not ready needs a one-off database update: run supabase/migrations/0025_ready_by_default.sql in the Supabase SQL Editor.';

/** Hold a property back from sending (marked not ready, with why), or mark it ready again. Ready is the standard. */
export function useSetPropertyReady() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ p, ready, note }: { p: Property; ready: boolean; note?: string | null }) => {
      const patch = ready ? { not_ready_at: null, not_ready_note: null } : { not_ready_at: new Date().toISOString(), not_ready_note: note?.trim() || null };
      if (isLocalProperty(p.id)) { if (!localProperties.update([p.id], patch)) throw new Error('This browser would not save the change'); return; }
      const { error } = await supabase.from('properties').update(patch).eq('id', p.id);
      if (error) throw isMissingColumn(error) ? new Error(READY_UPDATE) : error;
      await supabase.from('activities').insert({
        entity_type: 'property', entity_id: p.id, kind: 'updated',
        body: ready ? `${p.address_line}: marked ready to send` : `${p.address_line}: marked not ready${patch.not_ready_note ? `: ${patch.not_ready_note}` : ''}`,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Places these postcodes and districts (geo.ts: only property postcodes and districts are ever sent), for distances
 *  to a client's anchor (B6). Gives a number that goes up when new places are known, for useMemo to follow. */
export function useLocated(keys: Array<string | null>): number {
  const [version, setVersion] = useState(geoVersion());
  const wanted = useMemo(() => [...new Set(keys.filter((k): k is string => !!k))].sort().join('|'), [keys]);
  useEffect(() => {
    const list = wanted ? wanted.split('|') : [];
    if (!list.length) return;
    let live = true;
    locate(list).then(() => { if (live) setVersion(geoVersion()); }).catch(() => { /* offline: distances wait */ });
    return () => { live = false; };
  }, [wanted]);
  return version;
}

/** The provider has just said a property is still free (0031): matches stop asking to check it for 7 days. */
export function useConfirmAvailable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: Property) => {
      const patch = { availability_confirmed_at: new Date().toISOString() };
      if (isLocalProperty(p.id)) { if (!localProperties.update([p.id], patch)) throw new Error('This browser would not save the change'); return; }
      const { error } = await supabase.from('properties').update(patch).eq('id', p.id);
      if (error) throw isMissingColumn(error) ? new Error('Confirming a property is still available needs a one-off database update: run supabase/migrations/0031_availability_confirmed.sql in the Supabase SQL Editor.') : error;
      await supabase.from('activities').insert({ entity_type: 'property', entity_id: p.id, kind: 'updated', body: `${p.address_line}: confirmed still available` });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** How many homes keellettings.com is given right now: the website's own list, counted. Null until read, or without it. */
export function useWebsiteCount(): number | null {
  const q = useQuery({
    queryKey: ['properties', 'website'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('website_homes');
      return error || !Array.isArray(data) ? null : data.length;
    },
  });
  return q.data ?? null;
}

/** A supplier's answer about several homes at once: the ones still free are confirmed today, the ones gone are withdrawn
 *  (never deleted), each noted on its own history. */
export function useConfirmHomes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ free, gone, why = 'supplier says it has gone' }: { free: Property[]; gone: Property[]; /** why they came off, for their history */ why?: string }) => {
      const patch = { availability_confirmed_at: new Date().toISOString() };
      localProperties.update(free.filter((p) => isLocalProperty(p.id)).map((p) => p.id), patch);
      localProperties.setStatus(gone.filter((p) => isLocalProperty(p.id)).map((p) => p.id), 'withdrawn');
      const kept = free.filter((p) => !isLocalProperty(p.id));
      const off = gone.filter((p) => !isLocalProperty(p.id));
      for (const part of chunks(kept.map((p) => p.id))) {
        const { error } = await supabase.from('properties').update(patch).in('id', part);
        if (error) throw error;
      }
      for (const part of chunks(off.map((p) => p.id))) {
        const { error } = await supabase.from('properties').update({ status: 'withdrawn' }).in('id', part);
        if (error) throw error;
      }
      const lines = [
        ...kept.map((p) => ({ entity_type: 'property', entity_id: p.id, kind: 'updated', body: `${p.address_line}: confirmed still available` })),
        ...off.map((p) => ({ entity_type: 'property', entity_id: p.id, kind: 'updated', body: `${p.address_line}: ${PROPERTY_STATUS_LABEL[p.status]} → ${PROPERTY_STATUS_LABEL.withdrawn} (${why})` })),
      ];
      if (lines.length) await supabase.from('activities').insert(lines);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Set (or clear) the LHA area of some properties by hand, and note it on each. */
export function useSetLhaArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ properties, area }: { properties: Property[]; area: string | null }) => {
      const local = properties.filter((p) => isLocalProperty(p.id)).map((p) => p.id);
      if (local.length) localProperties.update(local, { lha_area: area });
      const ids = properties.filter((p) => !isLocalProperty(p.id)).map((p) => p.id);
      for (const part of chunks(ids)) {
        const { error } = await supabase.from('properties').update({ lha_area: area }).in('id', part);
        if (error) {
          throw /lha_area|schema cache/i.test(error.message)
            ? new Error('Setting a property\'s LHA area needs a one-off database update: run supabase/migrations/0008_lha_area.sql in the Supabase SQL Editor.')
            : error;
        }
      }
      if (ids.length) {
        await supabase.from('activities').insert(properties.filter((p) => !isLocalProperty(p.id)).map((p) => ({
          entity_type: 'property', entity_id: p.id, kind: 'updated', body: area ? `LHA area set to ${area}` : 'LHA area back to the estimate',
        })));
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['properties'] }),
  });
}

/** Delete properties (and their activity, for database ones). A linked placement keeps its record. */
export function useDeleteProperties() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (all: string[]) => {
      localProperties.remove(all.filter(isLocalProperty));
      for (const ids of chunks(all.filter((id) => !isLocalProperty(id)))) {
        await supabase.from('activities').delete().eq('entity_type', 'property').in('entity_id', ids);
        const { error } = await supabase.from('properties').delete().in('id', ids);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

// ── Settings (team row + one row per person; see settings.ts) ───────
const missingTable = (e: { message?: string; code?: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist|schema cache/i.test(e.message ?? '');

const myKey = (userId: string) => `user:${userId}`;
export const currentUserId = async () => (await supabase.auth.getSession()).data.session?.user.id ?? null;

/** Team rules with the signed-in person's own settings on top. `ready` is
 *  false until the 0005 update has been run. */
export function useSettings() {
  const q = useQuery({
    queryKey: ['settings'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ settings: AppSettings; ready: boolean }> => {
      const uid = await currentUserId();
      const { data, error } = await supabase.from('settings').select('key, value').in('key', uid ? ['app', myKey(uid)] : ['app']);
      if (error) {
        if (missingTable(error)) return { settings: DEFAULT_SETTINGS, ready: false };
        throw error;
      }
      const rows = (data ?? []) as Array<{ key: string; value: unknown }>;
      const team = rows.find((r) => r.key === 'app')?.value;
      const mine = uid ? rows.find((r) => r.key === myKey(uid))?.value : undefined;
      return { settings: mergeSettings(team, mine), ready: true };
    },
  });
  return { settings: q.data?.settings ?? DEFAULT_SETTINGS, ready: q.data?.ready ?? true, isLoading: q.isLoading };
}

// ── LHA rates and postcode areas kept in the database (0018) ─────────

export interface PostcodeBrmaRow { postcode_prefix: string; brma: string; manual_override: boolean; note: string | null; updated_at: string }
export const LHA_UPDATE = 'LHA rates with their source need a one-off database update: run 0018_lha_rates.sql in the Supabase SQL Editor.';

/** The LHA rates in force today (lha_rates: the latest start date on or before today) and the postcode corrections
 *  (postcode_brma). `ready` is false until 0018 is run, and the built-in rates are used meanwhile. `later` is the
 *  start date of rates already loaded for a later day. */
export function useLhaDatabase() {
  const q = useQuery({
    queryKey: ['lha'],
    staleTime: 30 * 60_000,
    queryFn: async (): Promise<{ ready: boolean; table: LhaTable | null; postcodes: PostcodeBrmaRow[]; later: string | null }> => {
      const today = todayIso();
      const latest = await supabase.from('lha_rates').select('effective_from').lte('effective_from', today).order('effective_from', { ascending: false }).limit(1);
      if (latest.error) {
        if (missingTable(latest.error)) return { ready: false, table: null, postcodes: [], later: null };
        throw latest.error;
      }
      const from = (latest.data as Array<{ effective_from: string }> | null)?.[0]?.effective_from ?? null;
      let table: LhaTable | null = null;
      if (from) {
        // one start date is about 760 rows (152 areas, 5 sizes): inside one page of results
        const rows = await supabase.from('lha_rates').select('brma, bedrooms, monthly_uc, source_url, effective_from').eq('effective_from', from).order('brma');
        if (rows.error) throw rows.error;
        table = tableFromRows((rows.data ?? []) as LhaRateRow[]);
      }
      const next = await supabase.from('lha_rates').select('effective_from').gt('effective_from', today).order('effective_from', { ascending: true }).limit(1);
      const pc = await supabase.from('postcode_brma').select('postcode_prefix, brma, manual_override, note, updated_at').order('postcode_prefix');
      return {
        ready: true, table,
        // only the ones checked by hand are corrections; the seeded estimates (0040, manual_override false) are the
        // same as Keel's own and stay estimates
        postcodes: pc.error ? [] : ((pc.data ?? []) as PostcodeBrmaRow[]).filter((r) => r.manual_override !== false),
        later: next.error ? null : (next.data as Array<{ effective_from: string }> | null)?.[0]?.effective_from ?? null,
      };
    },
  });
  return { ready: q.data?.ready ?? false, loading: q.isLoading, table: q.data?.table ?? null, postcodes: q.data?.postcodes ?? [], later: q.data?.later ?? null };
}

/** Load a gov.uk rates file: one row per area and size, with where it came from and the day it applies from. Owner only. */
export function useLoadLhaRates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ rows, areas }: { rows: LhaRateRow[]; areas: number }) => {
      if (!rows.length) throw new Error('Nothing to load.');
      let firstId: string | null = null;
      for (let i = 0; i < rows.length; i += 500) {
        const { data, error } = await supabase.from('lha_rates')
          .upsert(rows.slice(i, i + 500), { onConflict: 'brma,bedrooms,effective_from' }).select('id');
        if (error) throw missingTable(error) ? new Error(LHA_UPDATE) : error;
        firstId ??= (data as Array<{ id: string }> | null)?.[0]?.id ?? null;
      }
      const { source_url, effective_from } = rows[0];
      if (firstId) {
        await supabase.from('activities').insert({ entity_type: 'lha_rates', entity_id: firstId, kind: 'updated',
          body: `LHA rates loaded: ${areas} areas, applying from ${shortDate(effective_from)}, from ${source_url}` });
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['lha'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** Set which LHA area a postcode district or sector is in, checked by hand (null brma removes the correction). Owner only. */
export function useSetPostcodeBrma() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ prefix, brma, note }: { prefix: string; brma: string | null; note?: string | null }) => {
      const key = prefix.toUpperCase().replace(/\s+/g, ' ').trim();
      const res = brma
        ? await supabase.from('postcode_brma').upsert({ postcode_prefix: key, brma, manual_override: true, note: note ?? null, updated_at: new Date().toISOString() })
        : await supabase.from('postcode_brma').delete().eq('postcode_prefix', key);
      if (res.error) throw missingTable(res.error) ? new Error(LHA_UPDATE) : res.error;
      const uid = await currentUserId();
      if (uid) {
        await supabase.from('activities').insert({ entity_type: 'lha_area', entity_id: uid, kind: 'updated',
          body: brma ? `LHA area for ${key} set to ${brma}` : `LHA area correction for ${key} removed` });
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['lha'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

// ── Council contacts: officers (HELM's table) with send status, sends, schemes (0020) ──

export const COUNCILS_UPDATE = 'Send status and council schemes need a one-off database update: run 0020_council_contacts.sql in the Supabase SQL Editor.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** activities.entity_id is a uuid: an officer's own id when it is one, else the person doing it (the body names the officer). */
export async function officerActivity(o: Pick<OfficerRecord, 'id'> | null, body: string, kind = 'updated') {
  const id = o && UUID.test(String(o.id)) ? String(o.id) : await currentUserId();
  if (id) await supabase.from('activities').insert({ entity_type: 'officer', entity_id: id, kind, body });
}
/** How many Bin items nobody has confirmed or discarded yet: the bell's own reading of the Bin, not another one. */
export function useBinWaiting(): number {
  const { data = [] } = useQuery({
    queryKey: ['inbox'],
    queryFn: async () => {
      const { data: rows, error } = await supabase.from('inbox_items').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return rows as InboxItem[];
    },
  });
  return data.filter((i) => i.status === 'review').length;
}

/** Addresses that look wrong but someone has said are right as typed: read from the timeline, so the whole team sees it. */
export function useKeptEmails(): ReadonlySet<string> {
  const { data } = useQuery({
    queryKey: ['activities', 'kept-emails'], staleTime: 60_000,
    queryFn: async () => {
      const { data: rows, error } = await supabase.from('activities').select('body').eq('kind', 'email_kept').limit(1000);
      if (error) throw error;
      return (rows ?? []).map((r) => /: (\S+)$/.exec((r.body as string) ?? '')?.[1]?.toLowerCase() ?? '').filter(Boolean);
    },
  });
  return useMemo(() => new Set(data ?? []), [data]);
}

/** Says an odd-looking address is right as it is: a line on the client's or officer's timeline, and it is not asked again. */
export function useKeepEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicantId, officer, email }: { applicantId?: string | null; officer?: OfficerRecord | null; email: string }) => {
      const body = `Email checked and kept as typed: ${email.trim().toLowerCase()}`;
      if (applicantId) {
        const { error } = await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicantId, kind: 'email_kept', body });
        if (error) throw error;
      } else await officerActivity(officer ?? null, body, 'email_kept');
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}
const who = (o: Pick<OfficerRecord, 'name' | 'email'>) => o.name?.trim() || o.email || 'an officer';

/** The officer list. `ready` is false without the table; `sendStatus` is false until 0020 adds the send columns. */
export function useOfficers() {
  const q = useQuery({
    queryKey: ['officers'],
    queryFn: async (): Promise<{ officers: OfficerRecord[]; ready: boolean; sendStatus: boolean }> => {
      const { data, error } = await supabase.from('officers').select('*').order('name');
      if (error) {
        if (missingTable(error)) return { officers: [], ready: false, sendStatus: false };
        throw error;
      }
      const rows = (data ?? []) as OfficerRecord[];
      const sendStatus = rows.length ? 'status' in rows[0] : !(await supabase.from('officers').select('status').limit(1)).error;
      return { officers: rows, ready: true, sendStatus };
    },
  });
  return { officers: q.data?.officers ?? [], ready: q.data?.ready ?? false, sendStatus: q.data?.sendStatus ?? false, loading: q.isLoading };
}

/** Sends to officers in the last 60 days (enough to judge 30 days back and show the last one). */
export function useOfficerSends() {
  const q = useQuery({
    queryKey: ['officer_sends'],
    queryFn: async (): Promise<OfficerSend[]> => {
      const from = new Date(Date.now() - 60 * 86_400_000).toISOString();
      const { data, error } = await supabase.from('officer_sends').select('*').gte('sent_at', from).order('sent_at', { ascending: false });
      if (error) { if (missingTable(error)) return []; throw error; }
      return (data ?? []) as OfficerSend[];
    },
  });
  return q.data ?? [];
}

/** Add an officer or mailbox to the list, or change one. Every change is noted. */
export function useSaveOfficer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ before, patch }: { before: OfficerRecord | null; patch: Partial<OfficerRecord> }) => {
      if (before) {
        const { error } = await supabase.from('officers').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', before.id);
        if (error) throw isMissingColumn(error) ? new Error(COUNCILS_UPDATE) : error;
        const changed = Object.keys(patch).filter((k) => (before as unknown as Record<string, unknown>)[k] !== (patch as Record<string, unknown>)[k]);
        if (changed.length) await officerActivity(before, `${who(before)}: changed ${changed.map((k) => k.replace(/_/g, ' ')).join(', ')}`);
        return;
      }
      let res = await supabase.from('officers').insert(patch).select('id').single();
      // HELM may have left the id without a default: make one
      if (res.error && /null value in column "id"/i.test(res.error.message ?? '')) res = await supabase.from('officers').insert({ ...patch, id: crypto.randomUUID() }).select('id').single();
      if (res.error) throw isMissingColumn(res.error) ? new Error(COUNCILS_UPDATE) : res.error;
      await officerActivity({ id: (res.data as { id: string }).id }, `Added ${who({ name: patch.name ?? null, email: patch.email ?? patch.send_to_mailbox ?? null })} to the officer list${patch.council ? ` (${patch.council})` : ''}`, 'created');
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['officers'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** One click: opted out, left, on leave (until a day), bounced, or back to active. */
export function useSetOfficerStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ officer, status, leaveUntil, note }: { officer: OfficerRecord; status: OfficerStatus; leaveUntil?: string | null; note?: string | null }) => {
      const now = new Date().toISOString();
      const patch: Partial<OfficerRecord> = { status, status_date: todayIso() };
      if (status === 'opted_out') { patch.opted_out_at = now; if (note !== undefined) patch.opt_out_note = note; }
      if (status === 'on_leave') patch.leave_until = leaveUntil ?? null;
      if (status === 'active') patch.leave_until = null;
      if (status === 'bounced') { patch.bounce_count = (officer.bounce_count ?? 0) + 1; patch.last_bounce_at = now; }
      const { error } = await supabase.from('officers').update({ ...patch, updated_at: now }).eq('id', officer.id);
      if (error) throw isMissingColumn(error) ? new Error(COUNCILS_UPDATE) : error;
      const words = status === 'on_leave' && leaveUntil ? `on leave until ${shortDate(leaveUntil)}` : status === 'active' ? 'active again' : STATUS_WORDS[status].toLowerCase();
      await officerActivity(officer, `Marked ${who(officer)} as ${words}${note ? `: ${note}` : ''}`);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['officers'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** Record a send to officers (only ever to addresses that came through mailingList): the log, and each one's last sent. */
export function useLogOfficerSends() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ to, kind, note }: { to: Array<{ officer: OfficerRecord; address: string }>; kind: SendKind; note?: string | null }) => {
      if (!to.length) return;
      const { error } = await supabase.from('officer_sends').insert(to.map(({ officer, address }) => ({ officer_id: String(officer.id), kind, address, note: note ?? null })));
      if (error) throw missingTable(error) ? new Error(COUNCILS_UPDATE) : error;
      await supabase.from('officers').update({ last_sent_at: new Date().toISOString() }).in('id', to.map(({ officer }) => officer.id));
      await officerActivity(to.length === 1 ? to[0].officer : null,
        `${kind === 'alert' ? 'Property alert' : kind === 'digest' ? 'Borough list' : 'Bulk email'} recorded to ${to.length === 1 ? who(to[0].officer) : `${to.length} officers`}${note ? `: ${note}` : ''}`, 'sent');
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['officer_sends'] }); qc.invalidateQueries({ queryKey: ['officers'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** A Mailer email went out (an alert or a digest): one row per officer it went to, with its subject and properties (0024),
 *  their last-sent date, a line on each property's history and one on the officer's. Before 0024 the new columns are left out. */
const SEND_WORDS: Record<SendKind, { property: string; officer: string }> = {
  alert: { property: 'Alert', officer: 'Property alert' },
  digest: { property: 'In a borough list', officer: 'Borough list' },
  bulk: { property: 'In the full list', officer: 'Full property list' },
};

export function useRecordMailerSend() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ to, kind, subject, properties, channel = 'email', partner = null }: {
      to: Array<{ officer: OfficerRecord; address: string }>; kind: SendKind; subject: string; properties: Property[];
      /** on WhatsApp, `to` holds numbers; with nobody in it, it went to a chat or group picked in WhatsApp */
      channel?: 'email' | 'whatsapp';
      /** a partner agent it was emailed to, not on the officer list: noted on the properties */
      partner?: { name: string; email: string } | null;
    }) => {
      const ids = properties.map((p) => p.id).filter((id) => !isLocalProperty(id));
      const wa = channel === 'whatsapp';
      if (!to.length) {
        if ((wa || partner) && ids.length) {
          const where = partner ? `sent to ${partner.name.trim() || partner.email}, a partner agent` : 'shared on WhatsApp (a chat or group)';
          await supabase.from('activities').insert(ids.map((id) => ({ entity_type: 'property', entity_id: id, kind: 'sent', body: `${SEND_WORDS[kind].property} ${where}: ${subject}` })));
        }
        return;
      }
      const rows = to.map(({ officer, address }) => ({ officer_id: String(officer.id), kind, address, note: wa ? `WhatsApp: ${subject}` : subject, subject, property_ids: ids }));
      let res = await supabase.from('officer_sends').insert(rows);
      if (res.error && isMissingColumn(res.error)) res = await supabase.from('officer_sends').insert(rows.map(({ subject: _s, property_ids: _p, ...r }) => r));
      if (res.error) throw missingTable(res.error) ? new Error(COUNCILS_UPDATE) : res.error;
      await supabase.from('officers').update({ last_sent_at: new Date().toISOString() }).in('id', to.map(({ officer }) => officer.id));
      const n = new Set(to.map(({ address }) => address.toLowerCase())).size;
      const whom = to.length === 1 ? who(to[0].officer) : `${to.length} officers (${n} ${n === 1 ? 'address' : 'addresses'})`;
      if (ids.length) {
        await supabase.from('activities').insert(ids.map((id) => ({
          entity_type: 'property', entity_id: id, kind: 'sent', body: `${SEND_WORDS[kind].property} to ${whom}${wa ? ' on WhatsApp' : ''}: ${subject}`,
        })));
      }
      await officerActivity(to.length === 1 ? to[0].officer : null, `${SEND_WORDS[kind].officer} sent to ${whom}${wa ? ' on WhatsApp' : ''}: ${subject}`, 'sent');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['officer_sends'] });
      qc.invalidateQueries({ queryKey: ['officers'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Properties recommended for a client went to their officer on WhatsApp: noted on the client, and tracked as sent. */
export function useLogOfficerMatches() {
  const qc = useQueryClient();
  const track = useAddDeals();
  return useMutation({
    mutationFn: async ({ applicant, properties, officer }: { applicant: Pick<Applicant, 'id'>; properties: Property[]; officer: string }) => {
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: applicant.id, kind: 'progress',
        body: `Sent ${properties.length === 1 ? shortAddress(properties[0].address_line) : `${properties.length} matching properties`} to ${officer} on WhatsApp${properties.length > 1 ? `: ${properties.map((p) => shortAddress(p.address_line)).join('; ')}` : ''}`,
      });
      await track.mutateAsync({ applicantId: applicant.id, properties, status: 'sent', quiet: true }).catch(() => undefined);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  });
}

/** Each council's procurement or landlord scheme. `ready` is false until 0020. */
export function useCouncilSchemes() {
  const q = useQuery({
    queryKey: ['council_schemes'],
    queryFn: async (): Promise<{ schemes: CouncilScheme[]; ready: boolean }> => {
      const { data, error } = await supabase.from('council_schemes').select('*').order('council');
      if (error) { if (missingTable(error)) return { schemes: [], ready: false }; throw error; }
      return { schemes: ((data ?? []) as CouncilScheme[]).map((r) => ({ ...r, max_incentive: r.max_incentive == null ? null : Number(r.max_incentive) })), ready: true };
    },
  });
  return { schemes: q.data?.schemes ?? [], ready: q.data?.ready ?? false };
}

// ── Triage and the machine (0045) ─────────────────────────────────

export interface ClientTriageRow {
  applicant_id: string; priority: 'hot' | 'warm' | 'cool' | 'parked'; score: number; station: string | null;
  next_kind: string | null; next_words: string | null; next_due: string | null; late: boolean; verdict: string | null;
  triaged_at: string; changed_at: string;
}
export interface MachineTick { id: string; ran_at: string; checked: number; changed: number; hot: number; late: number; summary: string | null }

/** Each client's triage as the server last kept it (every 15 minutes): for the bell, and to say when Keel last ticked. */
export function useClientTriage() {
  const q = useQuery({
    queryKey: ['client_triage'],
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<{ rows: ClientTriageRow[]; ready: boolean }> => {
      const { data, error } = await supabase.from('client_triage').select('*');
      if (error) { if (missingTable(error)) return { rows: [], ready: false }; throw error; }
      return { rows: (data ?? []) as ClientTriageRow[], ready: true };
    },
  });
  return { rows: q.data?.rows ?? [], ready: q.data?.ready ?? false };
}

/** The machine's latest tick. */
export function useMachineTicks() {
  const q = useQuery({
    queryKey: ['machine_ticks'],
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<{ last: MachineTick | null; ready: boolean }> => {
      const { data, error } = await supabase.from('machine_ticks').select('id, ran_at, checked, changed, hot, late, summary').order('ran_at', { ascending: false }).limit(1);
      if (error) { if (missingTable(error)) return { last: null, ready: false }; throw error; }
      return { last: ((data ?? []) as MachineTick[])[0] ?? null, ready: true };
    },
  });
  return { last: q.data?.last ?? null, ready: q.data?.ready ?? false };
}

/** What matching needs to say what Keel could expect per match: providers' fees, council schemes, incentives on Finances. */
export function useMatchOptions(): RuleOptions {
  const { providers } = useProviders();
  const { schemes } = useCouncilSchemes();
  const { receivables } = useReceivables();
  const { deals } = useDeals();
  return useMemo(() => ({ providers, schemes, receivables, deals }), [providers, schemes, receivables, deals]);
}

/** What each match's chance of placing rests on: Keel's own deals, providers' records, incentives, last contact. */
export function useProspectContext(): ProspectContext {
  const { deals } = useDeals();
  const { data: properties = [] } = useProperties();
  const { receivables } = useReceivables();
  const contacts = useLastContacts();
  return useMemo(() => keptProspectContext(deals, properties, receivables, contacts), [deals, properties, receivables, contacts]);
}

/** Add or change a council scheme; every change is noted. */
export function useSaveScheme() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ before, patch }: { before: CouncilScheme | null; patch: Partial<CouncilScheme> }) => {
      const res = before
        ? await supabase.from('council_schemes').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', before.id).select('id').single()
        : await supabase.from('council_schemes').insert(patch).select('id').single();
      if (res.error) throw missingTable(res.error) ? new Error(COUNCILS_UPDATE) : res.error;
      const id = (res.data as { id: string }).id;
      const council = patch.council ?? before?.council ?? 'a council';
      const body = !before ? `Added the ${patch.scheme_name ?? 'scheme'} for ${council}`
        : patch.registered === true && !before.registered ? `Registered with ${council}${patch.scheme_name ?? before.scheme_name ? ` (${patch.scheme_name ?? before.scheme_name})` : ''}`
        : patch.last_contact && Object.keys(patch).length === 1 ? `Contacted ${council} about its scheme`
        : `${council} scheme: changed ${Object.keys(patch).map((k) => k.replace(/_/g, ' ')).join(', ')}`;
      await supabase.from('activities').insert({ entity_type: 'council_scheme', entity_id: id, kind: before ? 'updated' : 'created', body });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['council_schemes'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

// ── Placements: a client's moved-in deal, who invoices and the split (0021) ──

export const PLACEMENTS_UPDATE = 'Who invoices and the split need a one-off database update: run 0021_placements.sql in the Supabase SQL Editor.';

/** Every placement record. `full` is false until 0021 adds the deal, partner, invoicer and split columns. */
export function usePlacements() {
  const q = useQuery({
    queryKey: ['placements'],
    queryFn: async (): Promise<{ placements: Placement[]; full: boolean }> => {
      const { data, error } = await supabase.from('placements').select('*');
      if (error) { if (missingTable(error)) return { placements: [], full: false }; throw error; }
      const rows = ((data ?? []) as Placement[]).map((p) => ({ ...p, rent_pcm: p.rent_pcm == null ? null : Number(p.rent_pcm), keel_share_pct: p.keel_share_pct == null ? null : Number(p.keel_share_pct) }));
      const full = rows.length ? 'deal_id' in rows[0] : !(await supabase.from('placements').select('deal_id').limit(1)).error;
      return { placements: rows, full };
    },
  });
  return { placements: q.data?.placements ?? [], full: q.data?.full ?? false, isLoading: q.isLoading };
}

const placementWords = (k: string, v: unknown): string => {
  if (k === 'route') return `route ${v ? ROUTE_WORDS[v as keyof typeof ROUTE_WORDS].toLowerCase() : 'not set'}`;
  if (k === 'fee_type') return `paid by ${v ? FEE_TYPE_WORDS[v as keyof typeof FEE_TYPE_WORDS].toLowerCase() : 'not set'}`;
  if (k === 'invoiced_by') return `${v ? INVOICER_WORDS[v as keyof typeof INVOICER_WORDS] : 'Nobody yet'} invoices the council`;
  if (k === 'split_agreed_in_writing') return v ? 'split agreed in writing' : 'split not agreed in writing';
  if (k === 'split_document_url') return v ? 'agreement linked' : 'agreement link removed';
  if (k === 'keel_share_pct') return v == null ? "Keel's share cleared" : `Keel's share ${v}%`;
  if (k === 'renters_rights_sheet_on') return v ? `Renters' Rights information sheet given ${shortDate(String(v))}` : "Renters' Rights sheet date cleared";
  if (k === 'provider_id') return v ? 'partner set' : 'partner cleared';
  if (k === 'council') return `council ${v ?? 'not set'}`;
  if (k === 'fee_splits') {
    const first = Array.isArray(v) ? (v as Array<{ partner: string; pct: number }>)[0] : null;
    return first ? `split with ${first.partner} (${first.pct}% to them)` : 'split partner cleared';
  }
  return k.replace(/_/g, ' ');
};

/** Record or change a placement's details; the first save makes its record. Noted on the client's timeline. */
export function useSavePlacement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ deal, before, patch }: { deal: Deal; before: Placement | null; patch: Partial<Placement> }) => {
      const res = before
        ? await supabase.from('placements').update(patch).eq('id', before.id)
        : await supabase.from('placements').insert({ applicant_id: deal.applicant_id, property_id: deal.property_id, deal_id: deal.id, move_in_date: deal.move_in_on, ...patch });
      if (res.error) throw isMissingColumn(res.error) ? new Error(PLACEMENTS_UPDATE) : res.error;
      // a first save names only what was filled in; later ones name what changed
      const words = Object.entries(patch).filter(([k, v]) => (before ? JSON.stringify((before as unknown as Record<string, unknown>)[k] ?? null) !== JSON.stringify(v ?? null)
        : v != null && v !== false && v !== '' && !(Array.isArray(v) && v.length === 0)))
        .map(([k, v]) => placementWords(k, v));
      if (words.length) await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: deal.applicant_id, kind: 'money', body: `Placement at ${shortAddress(deal.address)}: ${words.join('; ')}` });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['placements'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** Save either my own settings or the team's. */
/** Star or unstar a client for this person (a personal setting, so each of you keeps your own): shown at once, then saved. */
export function useStarClient() {
  const qc = useQueryClient();
  type Cached = { settings: AppSettings; ready: boolean };
  return useMutation({
    onMutate: ({ id, on }: { id: string; on: boolean }) => {
      qc.setQueryData<Cached>(['settings'], (c) => {
        const now = c ?? { settings: DEFAULT_SETTINGS, ready: true };
        const list = now.settings.starredClients.filter((x) => x !== id);
        return { ...now, settings: { ...now.settings, starredClients: on ? [id, ...list] : list } };
      });
    },
    mutationFn: async () => {
      const uid = await currentUserId();
      if (!uid) throw new Error('Sign in again to star clients.');
      // the list as it stands after every tap so far
      const settings = qc.getQueryData<Cached>(['settings'])?.settings ?? DEFAULT_SETTINGS;
      const { error } = await supabase.from('settings').upsert({ key: myKey(uid), value: myPart(settings), updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onError: () => { qc.invalidateQueries({ queryKey: ['settings'] }); },
  });
}

/** Change some of this person's own settings (a client's colour, a colour's name, the Pipeline's shading): shown at
 *  once, then saved as their own row. Each change is worked out from the latest settings, so quick taps never undo
 *  each other. */
export function usePatchMySettings() {
  const qc = useQueryClient();
  type Cached = { settings: AppSettings; ready: boolean };
  return useMutation({
    onMutate: (patch: (s: AppSettings) => Partial<MySettings>) => {
      qc.setQueryData<Cached>(['settings'], (c) => {
        const now = c ?? { settings: DEFAULT_SETTINGS, ready: true };
        return { ...now, settings: { ...now.settings, ...patch(now.settings) } };
      });
    },
    mutationFn: async () => {
      const uid = await currentUserId();
      if (!uid) throw new Error('Sign in again to save your settings.');
      const settings = qc.getQueryData<Cached>(['settings'])?.settings ?? DEFAULT_SETTINGS;
      const { error } = await supabase.from('settings').upsert({ key: myKey(uid), value: myPart(settings), updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onError: () => { qc.invalidateQueries({ queryKey: ['settings'] }); },
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ scope, value }: { scope: 'me' | 'team'; value: AppSettings }) => {
      const uid = await currentUserId();
      if (scope === 'me' && !uid) throw new Error('Sign in again to save your settings.');
      const row = scope === 'team'
        ? { key: 'app', value: teamPart(value) }
        : { key: myKey(uid!), value: myPart(value) };
      const { error } = await supabase.from('settings').upsert({ ...row, updated_at: new Date().toISOString() });
      if (error) {
        if (error.code === '42501' || /row-level security/i.test(error.message)) {
          throw new Error(scope === 'team' ? 'Only the owner can change team settings.' : 'You can only change your own settings.');
        }
        throw error;
      }
      return value;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      // new copies so memoised tiers and matches are worked out again
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

// ── Team (profiles, who did what, assignment) ───────────────────────
const TEAM_UPDATE =
  'Working as a team needs a one-off database update: run supabase/migrations/0006_team.sql in the Supabase SQL Editor.';

/** Everyone who can sign in. `ready` is false until the 0006 update has been run. */
function useTeam() {
  const q = useQuery({
    queryKey: ['team'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ members: Profile[]; ready: boolean }> => {
      const { data, error } = await supabase.from('profiles').select('*').order('created_at');
      if (error) {
        if (missingTable(error)) return { members: [], ready: false };
        throw error;
      }
      return { members: data as Profile[], ready: true };
    },
  });
  return { members: q.data?.members ?? [], ready: q.data?.ready ?? true, isLoading: q.isLoading };
}

/** A friendly default name from an email address: "first.last@..." → "First". */
const nameFromEmail = (email: string | null | undefined) => {
  const first = (email ?? '').split('@')[0].split(/[._\-+]/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : 'Someone';
};

/** The signed-in person, the team, and a way to name anyone by id. */
export function usePeople() {
  const { members, ready } = useTeam();
  // One look-up shared by every component that names people (rows in long lists use this too)
  const { data: session = null } = useQuery({
    queryKey: ['session-user'],
    staleTime: Infinity,
    queryFn: async () => {
      const u = (await supabase.auth.getSession()).data.session?.user;
      return u ? { id: u.id, email: u.email ?? null } : null;
    },
  });
  return useMemo(() => {
    const byId = new Map(members.map((m) => [m.id, m]));
    const nameOf = (id: string | null | undefined): string | null => {
      if (!id) return null;
      const m = byId.get(id);
      return m?.display_name || nameFromEmail(m?.email) || null;
    };
    const meProfile = session ? byId.get(session.id) : undefined;
    // Roles arrive with the 0007 update; before that everyone may change team settings
    const rolesReady = members.some((m) => m.role !== undefined);
    const owner = members.find((m) => m.role === 'owner') ?? null;
    const isOwner = !!meProfile && meProfile.role === 'owner';
    return {
      rolesReady,
      owner,
      ownerName: owner ? nameOf(owner.id) : null,
      isOwner,
      /** May change team settings (tier logic, urgency, matching rules). */
      canEditTeam: !rolesReady || isOwner,
      ready,
      members,
      meId: session?.id ?? null,
      myName: meProfile?.display_name || (session ? nameFromEmail(session.email) : null),
      myProfile: meProfile ?? null,
      nameOf,
      /** "you" for the signed-in person, otherwise their name */
      whoOf: (id: string | null | undefined) => (id && id === session?.id ? 'you' : nameOf(id)),
    };
  }, [members, ready, session]);
}

/** Make sure the signed-in person has a profile, so the others see their name. */
export function useEnsureProfile() {
  const qc = useQueryClient();
  const { members, ready, isLoading } = useTeam();
  const tried = useRef(false);
  useEffect(() => {
    if (tried.current || isLoading || !ready) return;
    tried.current = true;
    (async () => {
      const u = (await supabase.auth.getSession()).data.session?.user;
      if (!u || members.some((m) => m.id === u.id)) return;
      const { error } = await supabase.from('profiles').insert({ id: u.id, email: u.email, display_name: nameFromEmail(u.email) });
      if (!error) qc.invalidateQueries({ queryKey: ['team'] });
    })();
  }, [members, ready, isLoading, qc]);
}

export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (displayName: string) => {
      const u = (await supabase.auth.getSession()).data.session?.user;
      if (!u) throw new Error('Sign in again to change your name.');
      const { error } = await supabase.from('profiles')
        .upsert({ id: u.id, email: u.email, display_name: displayName.trim() || nameFromEmail(u.email), updated_at: new Date().toISOString() });
      if (error) throw missingTable(error) ? new Error(TEAM_UPDATE) : error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['team'] }),
  });
}

/** The owner hands ownership (and control of team settings) to someone else. */
export function useHandOver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ toId, meId }: { toId: string; meId: string }) => {
      const { error } = await supabase.from('profiles').update({ role: 'owner' }).eq('id', toId);
      if (error) throw error;
      const { error: e2 } = await supabase.from('profiles').update({ role: 'member' }).eq('id', meId);
      if (e2) throw e2;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['team'] }),
  });
}

/** Give a client to one of the team (or nobody), and note it on the timeline. */
export function useAssign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, userId, name }: { applicant: Applicant; userId: string | null; name: string | null }) => {
      const { error } = await supabase.from('applicants').update({ assigned_to: userId }).eq('id', applicant.id);
      if (error) throw /assigned_to|schema cache/i.test(error.message) ? new Error(TEAM_UPDATE) : error;
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: applicant.id, kind: 'updated',
        body: userId ? `Assigned to ${name ?? 'a team member'}` : 'No longer assigned',
      });
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Who a client new from the Bin goes to, by the team's rule (Team settings, newClient.ts). Null: nobody yet. */
export function useNewClientRule() {
  const people = usePeople();
  const { data: applicants = [] } = useApplicants();
  const rule = useSettings().settings.newClients.assign;
  const team = useQuery({
    queryKey: ['team', 'may-change'], enabled: rule === 'fewest', staleTime: 5 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from('team_members').select('user_id').eq('active', true).eq('access', 'member');
      return error ? [] : (data as Array<{ user_id: string }>).map((m) => m.user_id);
    },
  });
  return useCallback((): { id: string; name: string | null } | null => {
    const ownerId = people.owner?.id ?? null;
    const id = assigneeFor(rule, { ownerId, meId: people.meId, team: [...new Set([ownerId, ...(team.data ?? [])].filter((x): x is string => !!x))], applicants });
    return id ? { id, name: people.nameOf(id) } : null;
  }, [rule, people, team.data, applicants]);
}

// ── Calls ───────────────────────────────────────────────────────────
const CALLS_UPDATE =
  'Call logging needs a one-off database update: run supabase/migrations/0005_calls_settings.sql in the Supabase SQL Editor.';

/** Every call, newest first. `ready` is false until the 0005 update has been run. */
export function useCalls() {
  const q = useQuery({
    queryKey: ['calls'],
    queryFn: async (): Promise<{ calls: Call[]; ready: boolean }> => {
      const { data, error } = await supabase.from('calls').select('*').order('created_at', { ascending: false }).limit(5000);
      if (error) {
        if (missingTable(error)) return { calls: [], ready: false };
        throw error;
      }
      return { calls: data as Call[], ready: true };
    },
  });
  return { calls: q.data?.calls ?? [], ready: q.data?.ready ?? true, isLoading: q.isLoading };
}

const callBody = (direction: Call['direction'], outcome: CallOutcome, notes: string, next: string | null) =>
  [`${direction === 'incoming' ? 'Incoming' : 'Outgoing'} call: ${OUTCOME_LABEL[outcome]}`, notes.trim(),
    next ? `Next call ${shortDate(next)}` : ''].filter(Boolean).join('. ');

/** Log a call, set (or clear) when to call next, and record it on the timeline. */
export function useLogCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, outcome, direction, notes, nextCallAt }: {
      applicant: Applicant; outcome: CallOutcome; direction: Call['direction']; notes: string; nextCallAt: string | null;
    }) => {
      const { error } = await supabase.from('calls').insert({ applicant_id: applicant.id, outcome, direction, notes: notes.trim() || null });
      if (error) throw missingTable(error) ? new Error(CALLS_UPDATE) : error;
      await updateApplicant(applicant.id, { next_call_at: nextCallAt, next_step: null });
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: applicant.id, kind: 'call', body: callBody(direction, outcome, notes, nextCallAt),
      });
      // an answered call is a reply; a call of theirs that was missed is them getting in touch
      if (outcome === 'answered' || direction === 'outgoing') await touchContact([applicant.id]);
      else await touchInbound(applicant.id);
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['calls'] });
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
    },
  });
}


// ── Client progress (0009) ──────────────────────────────────────────
const PROGRESS_UPDATE =
  'Tracking properties for each client needs a one-off database update: run supabase/migrations/0009_progress.sql in the Supabase SQL Editor.';
const PROGRESS_COLUMNS = ['next_step', 'stage_changed_at'];

/** Update a client. Before the 0009 update the progress columns are left out, so the rest still saves. */
async function updateApplicant(id: string, patch: Record<string, unknown>) {
  const { error } = await supabase.from('applicants').update(patch).eq('id', id);
  if (!error) return;
  if (!isMissingColumn(error)) throw error;
  const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !PROGRESS_COLUMNS.includes(k)));
  if (Object.keys(rest).length === 0) return;
  const retry = await supabase.from('applicants').update(rest).eq('id', id);
  if (retry.error) throw retry.error;
}

/** Every deal (a client going for a property), most recently moved first. `ready` is false until 0009 is run;
 *  `outcomes` is false until 0022 is (how each viewing went, and when it went back to the officer). */
export async function fetchDeals(): Promise<{ deals: Deal[]; ready: boolean; outcomes?: boolean }> {
  const { data, error } = await supabase.from('deals').select('*').order('updated_at', { ascending: false });
  if (error) {
    if (missingTable(error)) return { deals: [], ready: false, outcomes: false };
    throw error;
  }
  const rows = data as Deal[];
  const outcomes = rows.length ? 'viewing_outcome' in rows[0] : !(await supabase.from('deals').select('viewing_outcome').limit(1)).error;
  return { deals: rows, ready: true, outcomes };
}

export function useDeals() {
  const q = useQuery({ queryKey: ['deals'], queryFn: fetchDeals });
  return { deals: q.data?.deals ?? [], ready: q.data?.ready ?? true, outcomes: q.data?.outcomes ?? true, isLoading: q.isLoading };
}

const VIEWINGS_UPDATE =
  'Viewing outcomes and replies to officers need a one-off database update: run supabase/migrations/0022_viewings.sql in the Supabase SQL Editor.';
/** Columns added by 0022. Until it is run they are left out, so deals still move. */
const OUTCOME_COLUMNS = ['viewing_outcome', 'reason_lost', 'outcome_at', 'outcome_sent_to_officer_at'];

/** Change a deal. Before 0022 the outcome columns are dropped and it is tried again. */
async function updateDeal(id: string, patch: Record<string, unknown>) {
  const res = await supabase.from('deals').update(patch).eq('id', id);
  if (!res.error || !isMissingColumn(res.error)) return res;
  return supabase.from('deals').update(Object.fromEntries(Object.entries(patch).filter(([k]) => !OUTCOME_COLUMNS.includes(k)))).eq('id', id);
}

const NOT_SENT_UPDATE = 'Adding a home without sending it needs a one-off database update: run supabase/migrations/0054_not_sent_yet.sql in the Supabase SQL Editor.';

type DealProperty = { id?: string; address_line: string };
const dealPropertyId = (p: DealProperty) => (p.id && !isLocalProperty(p.id) ? p.id : null);

/** Start tracking properties for a client; ones already tracked are left as they are. */
export function useAddDeals() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicantId, properties, status = 'sent', quiet = false }: {
      applicantId: string; properties: DealProperty[]; status?: DealStatus; quiet?: boolean;
    }): Promise<Deal[]> => {
      const rows = properties.map((p) => ({ applicant_id: applicantId, property_id: dealPropertyId(p), address: p.address_line, status }));
      const { data, error } = await supabase.from('deals').upsert(rows, { onConflict: 'applicant_id,address', ignoreDuplicates: true }).select();
      if (error) throw missingTable(error) ? new Error(PROGRESS_UPDATE) : status === 'added' && error.code === '23514' ? new Error(NOT_SENT_UPDATE) : error;
      const added = (data ?? []) as Deal[];
      // one that was only added for them has now reached them
      if (status !== 'added') {
        const { error: e } = await supabase.from('deals').update({ status }).eq('applicant_id', applicantId).eq('status', 'added').in('address', rows.map((r) => r.address));
        if (e) throw e;
      }
      if (added.length && !quiet) {
        await supabase.from('activities').insert({
          entity_type: 'applicant', entity_id: applicantId, kind: 'progress',
          body: added.length === 1 ? `Tracking ${added[0].address} (${DEAL_LABEL[status].toLowerCase()})` : `Tracking ${added.length} properties`,
        });
      }
      return added;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/**
 * Move a deal on. The client's stage follows (forwards only), their next step
 * is set when the new one is sooner, and the property follows too: under offer
 * when accepted, let when they move in (and anyone else going for it is told
 * it was let to someone else).
 */
export function useMoveDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, deal, to, viewingAt, moveInOn, reason, allDeals, property, activityBody, outcome }: {
      applicant: Applicant; deal: Deal; to: DealStatus; allDeals: Deal[];
      viewingAt?: string | null; moveInOn?: string | null; reason?: string | null; activityBody?: string;
      property?: (Pick<Property, 'id' | 'status' | 'address_line'> & Partial<Omit<Property, 'id' | 'status' | 'address_line'>>) | null;
      /** how the viewing went, when picked by hand (0022); otherwise worked out from the move */
      outcome?: ViewingOutcome | null;
    }): Promise<{ stage: ApplicantStage | null; step: string | null; fee: string | null }> => {
      const patch: Partial<Deal> = { status: to };
      if (to === 'viewing') patch.viewing_at = viewingAt ?? deal.viewing_at;
      if (deal.status === 'viewing' && to === 'interested') patch.viewing_at = null;
      if (to === 'moved_in') patch.move_in_on = moveInOn ?? todayIso();
      if (to === 'fell_through') { patch.fell_through_reason = reason ?? null; patch.reason_lost = reasonCode(reason); }
      Object.assign(patch, outcomeForMove(deal, to, { picked: outcome, reason }) ?? {});
      const { error } = await updateDeal(deal.id, patch);
      if (error) throw missingTable(error) ? new Error(PROGRESS_UPDATE) : error;

      const body = activityBody ?? (outcome === 'no_show' ? `${deal.address}: did not turn up to the viewing`
        : to === 'viewing' && patch.viewing_at ? `Viewing booked at ${deal.address}: ${viewingWords(patch.viewing_at)}`
        : to === 'fell_through' ? `${deal.address} fell through${reason ? `: ${reason}` : ''}`
        : to === 'moved_in' ? `Moved in to ${deal.address}${patch.move_in_on ? ` on ${shortDate(patch.move_in_on)}` : ''}`
        : `${deal.address}: ${DEAL_LABEL[to].toLowerCase()}`);
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'progress', body });

      // The client's stage and next step
      const theirs = allDeals.filter((d) => d.applicant_id === applicant.id).map((d) => (d.id === deal.id ? { ...d, ...patch } : d));
      const target = stageFromDeals(theirs);
      const client: Record<string, unknown> = {};
      const stage = shouldAdvance(applicant.stage, target) ? target : null;
      if (stage) { client.stage = stage; client.stage_changed_at = new Date().toISOString(); }
      let next = stepAfter(to, deal.address, patch.viewing_at);
      if (outcome === 'no_show') next = { step: `Rebook the viewing at ${shortAddress(deal.address)}, or let it go`, on: addDays(1) };
      if (to === 'fell_through' && !theirs.some(isLive)) next = { step: 'Send more properties', on: addDays(1) };
      const stepTakesOver = next !== null && takesOver(applicant, next, deal.address);
      if (next && stepTakesOver) { client.next_step = next.step; client.next_call_at = next.on; }
      if (Object.keys(client).length) await updateApplicant(applicant.id, client);
      if (stage) {
        await supabase.from('activities').insert({
          entity_type: 'applicant', entity_id: applicant.id, kind: 'stage_change', body: `Stage ${applicant.stage} → ${stage} (${DEAL_LABEL[to].toLowerCase()})`,
        });
      }

      // The property
      const isProperty = property && !isLocalProperty(property.id);
      const setProperty = async (status: Property['status'], why: string) => {
        if (!property || !isProperty || property.status === status) return;
        await supabase.from('properties').update({ status }).eq('id', property.id);
        await supabase.from('activities').insert({ entity_type: 'property', entity_id: property.id, kind: 'updated', body: `${PROPERTY_STATUS_LABEL[status]}: ${why}` });
      };
      if (to === 'accepted' && property?.status === 'void') await setProperty('under_offer', `accepted for ${applicant.full_name}`);
      if (to === 'moved_in') {
        await setProperty('let', `${applicant.full_name} moved in`);
        const others = allDeals.filter((d) => d.id !== deal.id && d.applicant_id !== applicant.id && isLive(d)
          && ((deal.property_id && d.property_id === deal.property_id) || d.address === deal.address));
        for (const o of others) {
          await updateDeal(o.id, { status: 'fell_through', fell_through_reason: 'Let to someone else', reason_lost: 'property_issue', ...outcomeForMove(o, 'fell_through') });
          await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: o.applicant_id, kind: 'progress', body: `${o.address} fell through: Let to someone else` });
        }
        // and this client no longer needs their other properties (not a loss: they are housed)
        for (const o of theirs.filter((d) => d.id !== deal.id && isLive(d))) {
          await updateDeal(o.id, { status: 'fell_through', fell_through_reason: MOVED_IN_ELSEWHERE });
        }
      }

      // The letting fee is owed from now, so it goes on Receivables straight away (once; before 0012 this is skipped)
      let fee: string | null = null;
      if (to === 'moved_in') {
        const provs = await supabase.from('providers').select('*');
        const provider = property && !provs.error ? providerFor(property, (provs.data ?? []) as Provider[]) : null;
        // they have signed up: anything waiting for that (an incentive that came with the referral, a fee added at the offer) falls due from today
        const onDay = patch.move_in_on ?? todayIso();
        const theirs = await supabase.from('receivables').select('*').eq('applicant_id', applicant.id);
        if (!theirs.error) {
          for (const r of signingUpWith((theirs.data ?? []) as Receivable[], deal, onDay)) {
            const payer = r.provider_id && !provs.error ? ((provs.data ?? []) as Provider[]).find((p) => p.id === r.provider_id) ?? null : null;
            const next = signUpPatch(r, onDay, payer);
            const saved = await writeReceivable({ ...next, deal_id: deal.id, property_address: deal.address }, r.id);
            if (!saved.error) {
              await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'money', body: `Signed up: ${describe({ ...r, ...next })}` });
            }
          }
        }
        // the placement: who invoices and the split are filled in on the client's Finances card (best effort before 0021)
        const placed = await supabase.from('placements').select('id').eq('deal_id', deal.id).limit(1);
        if (!placed.error && (placed.data ?? []).length === 0) {
          const officer = Boolean(applicant.officer_name?.trim() || applicant.officer_email?.trim() || applicant.officer_phone?.trim());
          const made = await supabase.from('placements').insert({
            applicant_id: applicant.id, property_id: deal.property_id, deal_id: deal.id, council: applicant.council || applicant.referring_borough || null,
            move_in_date: onDay, rent_pcm: property?.rent_pcm ?? null, provider_id: provider?.id ?? null, route: officer ? 'officer' : null,
          });
          if (!made.error) {
            await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'money', body: `Placement recorded at ${shortAddress(deal.address)}: who invoices and the split still to fill in` });
          }
        }
        const had = await supabase.from('receivables').select('id').eq('deal_id', deal.id).eq('kind', 'letting_fee').limit(1);
        if (!had.error && (had.data ?? []).length === 0) {
          const rentPcm = property ? rentOf({
            address_line: property.address_line, postcode: property.postcode ?? null, borough: property.borough ?? null, property_type: property.property_type ?? null,
            bedrooms: property.bedrooms ?? null, rent_pcm: property.rent_pcm ?? null, rent_text: property.rent_text ?? null, lha_area: property.lha_area ?? null,
          }) : null;
          const draft = lettingFeeFor({ applicantId: applicant.id, dealId: deal.id, address: deal.address, signUpOn: patch.move_in_on ?? todayIso(), provider, rentPcm });
          const added = await writeReceivable({ ...draft });
          if (!added.error) {
            fee = describe(draft);
            await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'money', body: `${fee} added to Finances` });
          }
        }
      }
      return { stage, step: stepTakesOver ? next?.step ?? null : null, fee };
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['receivables'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** The viewing's outcome went back to the housing officer (0022), by the email Keel wrote or another way; or undo it. */
export function useOutcomeSent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ deal, sent, how, officer }: { deal: Deal; sent: boolean; how?: 'email' | 'other'; officer?: string | null }) => {
      const { error } = await supabase.from('deals').update({ outcome_sent_to_officer_at: sent ? new Date().toISOString() : null }).eq('id', deal.id);
      if (error) throw isMissingColumn(error) ? new Error(VIEWINGS_UPDATE) : error;
      const who = officer?.trim() || 'the officer';
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: deal.applicant_id, kind: 'progress',
        body: sent ? `Told ${who} how the viewing at ${shortAddress(deal.address)} went${how === 'email' ? ' (email)' : ''}` : `Undone: outcome of ${shortAddress(deal.address)} sent to ${who}`,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** When the officer's nomination arrived and when Keel first replied to it (0022). */
export function useOfficerReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, patch, officer }: { applicant: Applicant; patch: { officer_replied_at?: string | null; nominated_at?: string | null }; officer?: string | null }) => {
      const { error } = await supabase.from('applicants').update(patch).eq('id', applicant.id);
      if (error) throw isMissingColumn(error) ? new Error(VIEWINGS_UPDATE) : error;
      const who = officer?.trim() || 'the officer';
      const lines = [
        'officer_replied_at' in patch ? (patch.officer_replied_at ? `First reply to ${who} recorded: ${shortDate(patch.officer_replied_at)}, ${clockTime(patch.officer_replied_at)}` : `First reply to ${who} cleared`) : null,
        'nominated_at' in patch ? (patch.nominated_at ? `Nomination from ${who} dated ${shortDate(patch.nominated_at)}, ${clockTime(patch.nominated_at)}` : 'Nomination dated from when they got in touch') : null,
      ].filter(Boolean) as string[];
      for (const body of lines) await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'progress', body });
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Stop tracking a property for a client (added by mistake). */
export function useRemoveDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (deal: Deal) => {
      const { error } = await supabase.from('deals').delete().eq('id', deal.id);
      if (error) throw error;
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: deal.applicant_id, kind: 'progress', body: `Stopped tracking ${deal.address}` });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

const CHECKLIST_UPDATE =
  'The move-in checklist needs a one-off database update: run supabase/migrations/0015_move_in_checklist.sql in the Supabase SQL Editor.';

/** Tick or untick one move-in check on a deal ("Gas safety certificate given"). */
export function useTickMoveInCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ deal, item, done }: { deal: Deal; item: string; done: boolean }) => {
      const next = { ...(deal.checklist ?? {}) };
      if (done) next[item] = todayIso(); else delete next[item];
      const { error } = await supabase.from('deals').update({ checklist: next }).eq('id', deal.id);
      if (error) throw isMissingColumn(error) ? new Error(CHECKLIST_UPDATE) : error;
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: deal.applicant_id, kind: 'progress',
        body: `Move-in check ${done ? 'ticked' : 'unticked'} for ${shortAddress(deal.address)}: ${item}`,
      });
    },
    onMutate: async ({ deal, item, done }) => {
      // tick straight away; the refetch afterwards confirms it
      await qc.cancelQueries({ queryKey: ['deals'] });
      const before = qc.getQueryData<{ deals: Deal[]; ready: boolean }>(['deals']);
      if (before) {
        qc.setQueryData(['deals'], {
          ...before,
          deals: before.deals.map((d) => {
            if (d.id !== deal.id) return d;
            const checklist = { ...(d.checklist ?? {}) };
            if (done) checklist[item] = todayIso(); else delete checklist[item];
            return { ...d, checklist };
          }),
        });
      }
      return { before };
    },
    onError: (_e, _v, ctx) => { if (ctx?.before) qc.setQueryData(['deals'], ctx.before); },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Set what to do next for a client and when ("Chase documents", Thursday). */
export function useSetNextStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, step, date }: { applicant: Applicant; step: string | null; date: string | null }) => {
      const text = step?.trim() || null;
      await updateApplicant(applicant.id, { next_step: text, next_call_at: date });
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: applicant.id, kind: 'updated',
        body: date ? `Next step: ${text ?? 'Call'}, ${shortDate(date)}` : 'Next step cleared',
      });
    },
    onSuccess: (_d, { applicant }) => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['applicants', applicant.id] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

// ── Providers and requests (0010) ───────────────────────────────────
const PROVIDERS_UPDATE =
  'Providers and requests need a one-off database update: run supabase/migrations/0010_providers_requests.sql in the Supabase SQL Editor.';

/** Every provider, by tag. `ready` is false until 0010 is run. */
export function useProviders() {
  const q = useQuery({
    queryKey: ['providers'],
    queryFn: async (): Promise<{ providers: Provider[]; ready: boolean }> => {
      const { data, error } = await supabase.from('providers').select('*').order('tag');
      if (error) {
        if (missingTable(error)) return { providers: [], ready: false };
        throw error;
      }
      return { providers: (data as Provider[]).map((p) => ({ ...p, rules: p.rules ?? {} })), ready: true };
    },
  });
  return { providers: q.data?.providers ?? [], ready: q.data?.ready ?? false, isLoading: q.isLoading };
}

export type ProviderDraft = Omit<Provider, 'id' | 'created_at' | 'updated_at'> & { id?: string };

/** A saved provider, and how many of its properties were withdrawn (switched off) or brought back (switched on). */
export type SavedProvider = Provider & { withdrawn: number; restored: number };

/**
 * Add or change a provider, then link any properties carrying its tag.
 * Switching it off withdraws its available properties (under offer and let are left alone); switching it
 * back on brings back the ones that switching off withdrew. Each property's change goes on its activity.
 */
export function useSaveProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: ProviderDraft): Promise<SavedProvider> => {
      const tag = p.tag.trim().toUpperCase();
      if (!tag || !p.name.trim()) throw new Error('A provider needs a name and a tag.');
      const whatsapp = p.whatsapp?.trim() ? providerNumber(p.whatsapp) : null;
      if (p.whatsapp?.trim() && !whatsapp) throw new Error('That WhatsApp number does not look right. Use a UK mobile (07...) or +country code.');
      const row = {
        name: p.name.trim(), contact_first_name: p.contact_first_name?.trim() || null, company: p.company?.trim() || null, tag, whatsapp,
        email: p.email?.trim() || null, rules: p.rules ?? {}, fee_terms: p.fee_terms?.trim() || null, notes: p.notes?.trim() || null, active: p.active,
        // 0055: left out until it is run
        colour: asColour(p.colour), office_address: p.office_address?.trim() || null, office_postcode: p.office_postcode?.trim().toUpperCase() || null,
      };
      const before = p.id ? (await supabase.from('providers').select('active').eq('id', p.id).maybeSingle()).data as { active: boolean } | null : null;
      const id = p.id;
      const res = await writeDropping(row, (r) => (id
        ? supabase.from('providers').update(r).eq('id', id).select().single()
        : supabase.from('providers').insert(r).select().single()));
      if (res.error) {
        if (res.error.code === '42501') throw new Error('Only the owner can change providers.');
        if (res.error.code === '23505') throw new Error(`The tag ${tag} is already used by another provider.`);
        throw missingTable(res.error) ? new Error(PROVIDERS_UPDATE) : res.error;
      }
      const saved = res.data as Provider;
      // properties from lists tagged with it now belong to it
      await supabase.from('properties').update({ provider_id: saved.id }).is('provider_id', null).ilike('source_tag', tag);

      let withdrawn = 0;
      let restored = 0;
      if (before?.active && !saved.active) {
        // switched off: its available properties are withdrawn with it
        const off = await supabase.from('properties').update({ status: 'withdrawn' }).eq('provider_id', saved.id).eq('status', 'void').select('id, address_line');
        const rows = (off.data ?? []) as Array<{ id: string; address_line: string }>;
        withdrawn = rows.length;
        if (rows.length) {
          await supabase.from('activities').insert(rows.map((x) => ({
            entity_type: 'property', entity_id: x.id, kind: PROVIDER_OFF, body: `${x.address_line}: Available → Withdrawn (${tag} switched off)`,
          })));
        }
      } else if (before && !before.active && saved.active) {
        // switched back on: bring back what switching it off withdrew, not ones withdrawn by hand
        const gone = await supabase.from('properties').select('id, address_line').eq('provider_id', saved.id).eq('status', 'withdrawn');
        const rows = (gone.data ?? []) as Array<{ id: string; address_line: string }>;
        const history: Array<{ entity_id: string; kind: string; body: string; created_at: string }> = [];
        for (const ids of chunks(rows.map((x) => x.id))) {
          const a = await supabase.from('activities').select('entity_id, kind, body, created_at').eq('entity_type', 'property').in('entity_id', ids);
          history.push(...((a.data ?? []) as typeof history));
        }
        const back = new Set(withdrawnBySwitchOff(rows.map((x) => x.id), history));
        for (const ids of chunks([...back])) await supabase.from('properties').update({ status: 'void' }).in('id', ids).eq('status', 'withdrawn');
        const brought = rows.filter((x) => back.has(x.id));
        restored = brought.length;
        if (brought.length) {
          await supabase.from('activities').insert(brought.map((x) => ({
            entity_type: 'property', entity_id: x.id, kind: PROVIDER_ON, body: `${x.address_line}: Withdrawn → Available (${tag} switched back on)`,
          })));
        }
      }

      const what = p.id
        ? before?.active && !saved.active ? `Switched off provider ${tag} (${row.name})${withdrawn ? `; ${withdrawn} available ${withdrawn === 1 ? 'property' : 'properties'} withdrawn` : ''}`
          : before && !before.active && saved.active ? `Switched provider ${tag} (${row.name}) back on${restored ? `; ${restored} ${restored === 1 ? 'property' : 'properties'} available again` : ''}`
          : `Updated provider ${tag} (${row.name})`
        : `Added provider ${tag} (${row.name})`;
      await supabase.from('activities').insert({ entity_type: 'provider', entity_id: saved.id, kind: p.id ? 'updated' : 'created', body: what });
      return { ...saved, withdrawn, restored };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['providers'] });
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Every request to a provider, newest first. `ready` is false until 0010 is run. */
export function useRequests() {
  const q = useQuery({
    queryKey: ['requests'],
    queryFn: async (): Promise<{ requests: ProviderRequest[]; ready: boolean }> => {
      const { data, error } = await supabase.from('requests').select('*').order('sent_at', { ascending: false }).limit(1000);
      if (error) {
        if (missingTable(error)) return { requests: [], ready: false };
        throw error;
      }
      return { requests: (data as ProviderRequest[]).map((r) => ({ ...r, slots: Array.isArray(r.slots) ? r.slots : [], client_ids: r.client_ids ?? [] })), ready: true };
    },
  });
  return { requests: q.data?.requests ?? [], ready: q.data?.ready ?? false };
}

/**
 * Log a request as it is opened in WhatsApp: on the request list (to chase in
 * 24 hours), on each client's timeline and the property's. Asking for a
 * viewing or sending details also starts tracking the property for them.
 */
export function useCreateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ provider, property, clients, type, message, slots, overrideReason, problemsOf }: {
      provider: Provider; property: Pick<Property, 'id' | 'address_line'>; clients: Applicant[]; type: RequestType;
      message: string; slots: string[]; overrideReason: string | null;
      /** each client's rule problems (and the property's, under ''), for the timeline when sent anyway */
      problemsOf: Record<string, string[]>;
    }) => {
      const sent = new Date();
      const inDb = property.id && !isLocalProperty(property.id);
      const { error } = await supabase.from('requests').insert({
        provider_id: provider.id, property_id: inDb ? property.id : null, property_address: property.address_line,
        client_ids: clients.map((c) => c.id), type, message, slots, status: 'sent',
        sent_at: sent.toISOString(), follow_up_at: followUpFrom(sent).toISOString(), override_reason: overrideReason,
      });
      if (error) throw missingTable(error) ? new Error(PROVIDERS_UPDATE) : error;
      const what = `${REQUEST_LABEL[type].done} from ${provider.tag} for ${property.address_line}`;
      const override = (id: string) => {
        const theirs = [...(problemsOf[''] ?? []), ...(problemsOf[id] ?? [])];
        return overrideReason && theirs.length ? `. Sent although: ${theirs.join('; ')}. Reason: ${overrideReason}` : '';
      };
      if (clients.length) {
        await supabase.from('activities').insert(clients.map((c) => ({ entity_type: 'applicant', entity_id: c.id, kind: 'request', body: `${what}${override(c.id)}` })));
      }
      if (inDb) {
        await supabase.from('activities').insert({
          entity_type: 'property', entity_id: property.id, kind: 'request',
          body: `${REQUEST_LABEL[type].done} from ${provider.tag}${clients.length ? ` for ${clients.map((c) => c.full_name.split(' ')[0]).join(', ')}` : ''}`,
        });
      }
      if (type !== 'availability' && clients.length) {
        await supabase.from('deals').upsert(
          clients.map((c) => ({ applicant_id: c.id, property_id: inDb ? property.id : null, address: property.address_line, status: 'interested' })),
          { onConflict: 'applicant_id,address', ignoreDuplicates: true },
        ); // before 0009 there is no deals table; the request still counts
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['deals'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Record what a provider said (or that you chased them), on the request and each client's timeline. */
export function useUpdateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ request, tag, status, note, chased }: {
      request: ProviderRequest; tag: string; status?: RequestStatus; note?: string | null; chased?: boolean;
    }) => {
      const patch: Partial<ProviderRequest> = {};
      if (status) patch.status = status;
      if (note !== undefined) patch.outcome_note = note;
      if (chased) patch.follow_up_at = followUpFrom(new Date()).toISOString();
      const { error } = await supabase.from('requests').update(patch).eq('id', request.id);
      if (error) throw error;
      const body = chased ? `Chased ${tag} about ${request.property_address}`
        : status === 'confirmed' ? `${tag} confirmed ${request.property_address}${note ? `: ${note}` : ''}`
        : status === 'declined' ? `${tag} declined ${request.property_address}${note ? `: ${note}` : ''}`
        : status === 'no_reply' ? `No reply from ${tag} about ${request.property_address}`
        : status === 'cancelled' ? `Request to ${tag} about ${request.property_address} cancelled`
        : `Request to ${tag} updated`;
      if (request.client_ids.length) {
        await supabase.from('activities').insert(request.client_ids.map((id) => ({ entity_type: 'applicant', entity_id: id, kind: 'request', body })));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Say which provider supplies some properties (or none). */
export function useSetPropertyProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ properties, provider }: { properties: Pick<Property, 'id' | 'address_line'>[]; provider: Pick<Provider, 'id' | 'tag'> | null }) => {
      const onDevice = properties.filter((p) => isLocalProperty(p.id)).map((p) => p.id);
      if (onDevice.length) localProperties.update(onDevice, { provider_id: provider?.id ?? null, ...(provider ? { source_tag: provider.tag } : {}) });
      const inDb = properties.filter((p) => !isLocalProperty(p.id));
      for (const ids of chunks(inDb.map((p) => p.id))) {
        const { error } = await supabase.from('properties').update({ provider_id: provider?.id ?? null }).in('id', ids);
        if (error) throw isMissingColumn(error) || missingTable(error) ? new Error(PROVIDERS_UPDATE) : error;
      }
      if (inDb.length) {
        await supabase.from('activities').insert(inDb.map((p) => ({
          entity_type: 'property', entity_id: p.id, kind: 'updated', body: provider ? `Provider set to ${provider.tag}` : 'Provider cleared',
        })));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/**
 * Set "OK to share with landlords" for every active client at once: on, off,
 * or to match the consent answer on their referral form. Each client whose
 * answer changes gets a line on their timeline.
 */
export function useBulkShare() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clients, mode }: { clients: Applicant[]; mode: 'on' | 'off' | 'form' }): Promise<number> => {
      const want = (a: Applicant) => (mode === 'on' ? true : mode === 'off' ? false : a.consent === true);
      const changing = clients.filter((a) => (a.share_with_landlords ?? false) !== want(a));
      for (const value of [true, false]) {
        const ids = changing.filter((a) => want(a) === value).map((a) => a.id);
        for (const part of chunks(ids)) {
          const { error } = await supabase.from('applicants').update({ share_with_landlords: value }).in('id', part);
          if (error) throw isMissingColumn(error) ? new Error(PROVIDERS_UPDATE) : error;
        }
      }
      const why = mode === 'form' ? ' to match their referral form' : ' for everyone';
      for (const part of chunks(changing, 500)) {
        await supabase.from('activities').insert(part.map((a) => ({
          entity_type: 'applicant', entity_id: a.id, kind: 'updated',
          body: `${want(a) ? 'OK' : 'Not OK'} to share details with landlords (set${why})`,
        })));
      }
      return changing.length;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['applicants'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** A line on a client's timeline, e.g. "Told Anna the viewing moved". */
export function useClientNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicantId, kind = 'progress', body }: { applicantId: string; kind?: string; body: string }) => {
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicantId, kind, body });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  });
}

// ── Finances: receivables (0012, 0013; "money" in file and kind names) ──
const MONEY_UPDATE =
  'Finances need a one-off database update: run supabase/migrations/0012_money.sql in the Supabase SQL Editor.';
const FINANCES_UPDATE =
  'Invoices need a one-off database update: run supabase/migrations/0013_finances.sql in the Supabase SQL Editor.';
/** Columns added by 0013. Until it is run they are left out, so fees still save (without how they were worked out). */
const FINANCE_COLUMNS = ['rent_pcm', 'fee_basis', 'fee_rate', 'due_after', 'first_rent_due_on', 'first_rent_paid_on', 'invoice_number', 'invoiced_on', 'bill_to'];

/** Add (or, with an id, change) a receivable. Before 0013 the newer columns are dropped and it is tried again. */
async function writeReceivable(row: Record<string, unknown>, id?: string) {
  const run = (r: Record<string, unknown>) => (id ? supabase.from('receivables').update(r).eq('id', id) : supabase.from('receivables').insert(r));
  const res = await run(row);
  if (!res.error || !isMissingColumn(res.error)) return res;
  return run(Object.fromEntries(Object.entries(row).filter(([k]) => !FINANCE_COLUMNS.includes(k))));
}

const numberOrNull = (v: unknown) => (v == null ? null : Number(v));

/** Every letting fee and incentive, soonest due first. `ready` is false until 0012 is run;
 *  `full` is false until 0013 is (fees kept with how they were worked out, waiting for the first rent, invoices). */
export function useReceivables() {
  const q = useQuery({
    queryKey: ['receivables'],
    queryFn: async (): Promise<{ receivables: Receivable[]; ready: boolean; full: boolean }> => {
      const { data, error } = await supabase.from('receivables').select('*').order('due_on', { ascending: true, nullsFirst: false });
      if (error) {
        if (missingTable(error)) return { receivables: [], ready: false, full: false };
        throw error;
      }
      const rows = data as Receivable[];
      const full = rows.length ? 'due_after' in rows[0] : !(await supabase.from('receivables').select('invoice_number').limit(1)).error;
      return {
        receivables: rows.map((r) => ({ ...r, amount: numberOrNull(r.amount), rent_pcm: numberOrNull(r.rent_pcm), fee_rate: numberOrNull(r.fee_rate) })),
        ready: true,
        full,
      };
    },
  });
  return { receivables: q.data?.receivables ?? [], ready: q.data?.ready ?? false, full: q.data?.full ?? false, isLoading: q.isLoading };
}

/** Add or change a letting fee or incentive, and note it on the client's timeline. */
export function useSaveReceivable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ draft, was }: { draft: ReceivableDraft; was?: Receivable | null }) => {
      const payer = draft.payer.trim();
      if (!payer) throw new Error('Say who pays it.');
      const row = {
        kind: draft.kind, applicant_id: draft.applicant_id, deal_id: draft.deal_id, property_address: draft.property_address?.trim() || null,
        payer, provider_id: draft.provider_id, amount: draft.amount, sign_up_on: draft.sign_up_on || null, due_on: draft.due_on || null,
        claim_submitted_on: draft.claim_submitted_on || null, status: draft.status,
        paid_on: draft.status === 'paid' ? draft.paid_on || todayIso() : null, notes: draft.notes?.trim() || null,
        rent_pcm: draft.rent_pcm ?? null, fee_basis: draft.fee_basis ?? null, fee_rate: draft.fee_rate ?? null,
        due_after: draft.due_after ?? 'sign_up', first_rent_due_on: draft.first_rent_due_on || null, first_rent_paid_on: draft.first_rent_paid_on || null,
        bill_to: draft.bill_to?.trim() || null,
      };
      const res = await writeReceivable(row, draft.id);
      if (res.error) throw missingTable(res.error) ? new Error(MONEY_UPDATE) : res.error;

      const what = KIND_LABEL[row.kind].toLowerCase();
      const sum = row.amount != null ? ` of ${moneyFee(row.amount)}` : '';
      const how = basisWords(row);
      const body = !was ? `${describe(row)} added${how ? ` (${how})` : ''}`
        : was.status !== row.status
          ? row.status === 'paid' ? `${KIND_LABEL[row.kind]}${sum} from ${payer} paid`
            : row.status === 'chased' ? `Chased ${payer} for the ${what}${sum}`
            : row.status === 'submitted' ? `Incentive claim${sum} submitted to ${payer}`
            : row.status === 'declined' ? `${payer} declined the ${what}`
            : `${KIND_LABEL[row.kind]} from ${payer}: ${STATUS_LABEL[row.status].toLowerCase()}`
          : !was.first_rent_paid_on && row.first_rent_paid_on ? `First month's rent paid ${shortDate(row.first_rent_paid_on)}: ${describe(row)}`
          : !was.sign_up_on && row.sign_up_on ? `Signed up ${shortDate(row.sign_up_on)}: ${describe(row)}`
          : `${describe(row)} updated`;
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: row.applicant_id, kind: 'money', body });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['receivables'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Remove a fee or incentive added by mistake. */
export function useDeleteReceivable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: Receivable) => {
      const { error } = await supabase.from('receivables').delete().eq('id', r.id);
      if (error) throw error;
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: r.applicant_id, kind: 'money', body: `${describe(r)} removed` });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['receivables'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Give a fee or incentive its invoice number (from the database, so it is never shared or reused) and date. Returns the number. */
export function useRaiseInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ r, billTo, prefix, startAt }: { r: Receivable; billTo: string; prefix: string; startAt: number }): Promise<string> => {
      if (r.invoice_number) return r.invoice_number;
      // never a number already used with this prefix, even one typed in by hand (KL-INV-0102 means the next is 103 or more)
      const usedRes = await supabase.from('receivables').select('invoice_number').like('invoice_number', `${prefix.trim()}%`);
      const used = ((usedRes.error ? [] : usedRes.data ?? []) as Array<{ invoice_number: string | null }>).map((x) => x.invoice_number);
      const next = await supabase.rpc('next_invoice_no', { at_least: nextInvoiceAtLeast(prefix, startAt, used) });
      if (next.error) throw new Error(/function|schema cache|does not exist/i.test(next.error.message) ? FINANCES_UPDATE : next.error.message);
      const number = invoiceNumber(prefix, Number(next.data));
      // raising it moves it on: due to invoiced, to claim to claim submitted (refinement item 5)
      const moved = statusOnInvoice(r);
      const fields = { invoice_number: number, invoiced_on: todayIso(), bill_to: billTo.trim() || null };
      // only if nobody raised one for it in the meantime
      let res = await supabase.from('receivables').update({ ...fields, ...(moved ?? {}) })
        .eq('id', r.id).is('invoice_number', null).select('invoice_number');
      // before 0042 the status Invoiced is refused: the number and date still go on
      if (res.error && moved?.status === 'invoiced' && /check constraint|violates|23514/i.test(`${res.error.code} ${res.error.message}`)) {
        res = await supabase.from('receivables').update(fields).eq('id', r.id).is('invoice_number', null).select('invoice_number');
      }
      if (res.error) throw isMissingColumn(res.error) ? new Error(FINANCES_UPDATE) : res.error;
      if (!(res.data ?? []).length) {
        const theirs = await supabase.from('receivables').select('invoice_number').eq('id', r.id).single();
        return (theirs.data as { invoice_number: string | null } | null)?.invoice_number ?? number;
      }
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: r.applicant_id, kind: 'money',
        body: `Invoice ${number} raised to ${r.payer} for the ${KIND_LABEL[r.kind].toLowerCase()}${r.amount != null ? ` of ${moneyFee(r.amount)}` : ''}${moved ? `, now ${STATUS_LABEL[moved.status].toLowerCase()}` : ''}`,
      });
      return number;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['receivables'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

/** Change who an invoice is addressed to. */
export function useSetBillTo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ r, billTo }: { r: Receivable; billTo: string }) => {
      const text = billTo.trim() || null;
      const { error } = await supabase.from('receivables').update({ bill_to: text }).eq('id', r.id);
      if (error) throw isMissingColumn(error) ? new Error(FINANCES_UPDATE) : error;
      await supabase.from('activities').insert({
        entity_type: 'applicant', entity_id: r.applicant_id, kind: 'money',
        body: `${r.invoice_number ? `Invoice ${r.invoice_number}` : 'Invoice'} now addressed to ${text ? text.split('\n')[0] : r.payer}`,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['receivables'] });
      qc.invalidateQueries({ queryKey: ['activities'] });
    },
  });
}

// ── Outlook (outlook.ts reads and sends; outlookMail.ts sorts) ─────

export const OUTLOOK_UPDATE = 'Bringing officer emails in needs a one-off database update: run 0026_outlook.sql in the Supabase SQL Editor.';

/** Whether Outlook is set up for the team, who is connected on this device, and connecting or disconnecting. */
export function useOutlook() {
  const { settings } = useSettings();
  const app = settings.outlook;
  const configured = outlookConfigured(app);
  const qc = useQueryClient();
  const key = ['outlook', app.clientId, app.tenantId];
  const q = useQuery({ queryKey: key, enabled: configured, staleTime: Infinity, retry: false, queryFn: () => outlookAccount(app) });
  const connect = useMutation({ mutationFn: () => connectOutlook(app), onSuccess: (acc) => { if (acc) { qc.setQueryData(key, acc); qc.setQueryData(OUTLOOK_STATE, null); } } });
  const disconnect = useMutation({ mutationFn: () => disconnectOutlook(app), onSuccess: () => qc.setQueryData(key, null) });
  return { app, configured, account: configured ? q.data ?? null : null, checking: configured && q.isLoading, error: q.error as Error | null, connect, disconnect };
}

/** How the last reading of this person's Outlook went on this device, shared by every place that says so. */
export interface OutlookState { ok: boolean; at: string; needsSignIn: boolean; error: string | null }
const OUTLOOK_STATE = ['outlook_state'];
export function useOutlookState() {
  return useQuery<OutlookState | null>({ queryKey: OUTLOOK_STATE, queryFn: () => null, enabled: false, initialData: null }).data ?? null;
}
const outlookState = (err: unknown): OutlookState => ({
  ok: !err, at: new Date().toISOString(), needsSignIn: err instanceof OutlookNeedsSignIn, error: err ? (err as Error).message || 'Outlook could not be read' : null,
});

/** Send one email from the connected person's Outlook. */
export function useSendFromOutlook() {
  const { app } = useOutlook();
  return useMutation({ mutationFn: (m: OutgoingMail) => sendFromOutlook(app, m) });
}

export interface OutlookMessageRow {
  message_id: string; mailbox: string | null; from_address: string; from_name: string | null; subject: string | null; received_at: string;
  snippet: string | null; handled: 'pending' | 'reply' | 'bin' | 'ignored'; applicant_id: string | null; inbox_item_id: string | null;
}

/** Officer emails waiting to be filed, and whether the table exists yet (0026). */
export function useOutlookMessages() {
  const q = useQuery({
    queryKey: ['outlook_messages'],
    queryFn: async (): Promise<{ pending: OutlookMessageRow[]; ready: boolean }> => {
      const { data, error } = await supabase.from('outlook_messages').select('*').eq('handled', 'pending').order('received_at', { ascending: false }).limit(100);
      if (error) { if (missingTable(error)) return { pending: [], ready: false }; throw error; }
      return { pending: (data ?? []) as OutlookMessageRow[], ready: true };
    },
  });
  return { pending: q.data?.pending ?? [], ready: q.data?.ready ?? true, loading: q.isLoading };
}

export interface OutlookCheck { at: string; replies: number; bin: number; waiting: number; error: string | null }
const checkKey = (email: string) => `keel.outlook.check.${email.toLowerCase()}`;
const cursorKey = (email: string) => `keel.outlook.syncedTo.${email.toLowerCase()}`;
/** The last check of this person's Outlook on this device. */
export function lastOutlookCheck(email: string | null | undefined): OutlookCheck | null {
  if (!email) return null;
  try { return JSON.parse(localStorage.getItem(checkKey(email)) ?? 'null') as OutlookCheck | null; } catch { return null; }
}

/** A nomination email, as a Bin item to review: read like a pasted enquiry, with the sender as the officer. */
async function emailToBin(m: GraphMessage, from: MailAddress, council: string | null): Promise<string> {
  const who = from.name ?? from.address;
  const extraction = extractFromText(binText(m, from), `Email from ${who}${council ? ` (${council})` : ''}`);
  extraction.applicant = {
    ...extraction.applicant,
    officer_name: extraction.applicant?.officer_name ?? from.name ?? undefined,
    officer_email: extraction.applicant?.officer_email ?? from.address,
    council: extraction.applicant?.council ?? council ?? undefined,
  };
  const matches = await runMatching(extraction);
  const { data, error } = await supabase.from('inbox_items').insert({
    image_path: '', source_hint: `Outlook: email from ${who}`, status: 'review', detected_type: extraction.doc_type,
    raw_text: extraction.transcription, extraction, matches,
    // dated from when the email arrived, as every Bin item is dated from when it got in touch
    created_at: m.receivedDateTime ?? new Date().toISOString(),
  }).select('id').single();
  if (error) throw error;
  return (data as { id: string }).id;
}

// one check at a time on this device: the automatic one and a press of Check now share it
let outlookCheck: Promise<OutlookCheck> | null = null;

/** Check this person's inbox for officer emails since the last check (a week back the first time). Each email is
 *  claimed in outlook_messages before anything is done with it, so two devices never file the same one twice. */
export function useOutlookSync() {
  const { app, account } = useOutlook();
  const applicantsQ = useApplicants();
  const { officers, loading: officersLoading } = useOfficers();
  const qc = useQueryClient();
  const ready = !!account && applicantsQ.isSuccess && !officersLoading;

  const check = async (): Promise<OutlookCheck> => {
    if (!account) throw new OutlookNeedsSignIn();
    const applicants = applicantsQ.data ?? [];
    const probe = await supabase.from('outlook_messages').select('message_id').limit(1);
    if (probe.error) throw missingTable(probe.error) ? new Error(OUTLOOK_UPDATE) : probe.error;
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    let since = weekAgo;
    try { since = localStorage.getItem(cursorKey(account.email)) ?? weekAgo; } catch { /* a week back */ }
    const mail = await inboxSince(app, since, 200);
    const tally: OutlookCheck = { at: new Date().toISOString(), replies: 0, bin: 0, waiting: 0, error: null };
    // what is worth filing, and which of those Keel already has (from this device or another)
    const worth = mail.map((m) => ({ m, id: (m.internetMessageId || m.id).trim(), sorted: sortEmail(m, { applicants, officers, own: [account.email] }) }))
      .filter((x) => x.sorted.kind !== 'ignore');
    const seen = new Set<string>();
    for (let i = 0; i < worth.length; i += 50) {
      const { data } = await supabase.from('outlook_messages').select('message_id').in('message_id', worth.slice(i, i + 50).map((x) => x.id));
      for (const r of (data ?? []) as Array<{ message_id: string }>) seen.add(r.message_id);
    }
    for (const { m, id, sorted } of worth) {
      if (sorted.kind === 'ignore' || seen.has(id)) continue;
      seen.add(id);
      const claim = await supabase.from('outlook_messages').insert({
        message_id: id, mailbox: account.email, from_address: sorted.from.address, from_name: sorted.from.name, subject: m.subject ?? null,
        received_at: m.receivedDateTime ?? new Date().toISOString(), snippet: sorted.kind === 'other' ? snippetOf(m) : null, handled: 'pending',
      });
      if (claim.error) { if (claim.error.code === '23505') continue; throw claim.error; }
      const done = (patch: Partial<OutlookMessageRow>) => supabase.from('outlook_messages').update({ ...patch, handled_at: new Date().toISOString() }).eq('message_id', id);
      if (sorted.kind === 'reply') {
        const council = (sorted.officer ? boroughOf(sorted.officer) : null) ?? orgOfEmail(sorted.from.address);
        await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: sorted.applicant.id, kind: 'email', body: timelineWords(m, sorted.from, council) });
        await done({ handled: 'reply', applicant_id: sorted.applicant.id });
        tally.replies += 1;
      } else if (sorted.kind === 'nomination') {
        const item = await emailToBin(m, sorted.from, sorted.council);
        await done({ handled: 'bin', inbox_item_id: item });
        tally.bin += 1;
      } else {
        tally.waiting += 1;
      }
    }
    const latest = mail.reduce((x, m) => (m.receivedDateTime && m.receivedDateTime > x ? m.receivedDateTime : x), since);
    try { localStorage.setItem(cursorKey(account.email), latest); } catch { /* checked again next time */ }
    return tally;
  };

  const run = useMutation({
    mutationFn: (): Promise<OutlookCheck> => {
      outlookCheck ??= check().finally(() => { outlookCheck = null; });
      return outlookCheck;
    },
    onSettled: (tally, err) => {
      qc.setQueryData(OUTLOOK_STATE, outlookState(err));
      if (account) {
        const record: OutlookCheck = tally ?? { at: new Date().toISOString(), replies: 0, bin: 0, waiting: 0, error: (err as Error | null)?.message ?? 'Could not check Outlook' };
        try { localStorage.setItem(checkKey(account.email), JSON.stringify(record)); } catch { /* fine */ }
      }
      qc.invalidateQueries({ queryKey: ['outlook_messages'] });
      if (tally?.replies) qc.invalidateQueries({ queryKey: ['activities'] });
      if (tally?.bin) qc.invalidateQueries({ queryKey: ['inbox'] });
    },
  });
  return { ...run, ready, account };
}

// ── Emails with councils, for the Councils map (0046; councilMail.ts sorts, councilActivity.ts reads) ──

export const COUNCIL_MAIL_UPDATE = 'Showing council activity from Outlook needs a one-off database update: run 0046_council_emails.sql in the Supabase SQL Editor.';

/** A year of emails with councils (who, when, subject). Before 0046, the officer emails already brought in stand in. */
export function useCouncilMail() {
  const q = useQuery({ queryKey: ['council_emails'], staleTime: 60_000, queryFn: () => readCouncilMail(365) });
  return { mail: q.data?.mail ?? NO_MAIL, ready: q.data?.ready ?? true, loading: q.isLoading };
}

/** Only the last few weeks of it, for the count of councils waiting that More carries on every page: a small read, made
 *  once the page itself is up. */
export function useRecentCouncilMail(days: number, enabled: boolean): CouncilMailRow[] {
  const q = useQuery({ queryKey: ['council_emails', 'recent', days], staleTime: 300_000, enabled, queryFn: () => readCouncilMail(days) });
  return q.data?.mail ?? NO_MAIL;
}

async function readCouncilMail(days: number): Promise<{ mail: CouncilMailRow[]; ready: boolean }> {
  const from = new Date(Date.now() - days * 86_400_000).toISOString();
  const mail: CouncilMailRow[] = [];
  let ready = true;
  for (let i = 0; i < 20; i++) {
    const { data, error } = await supabase.from('council_emails').select('message_id,address,direction,name,at,subject,kind,thread,link')
      .gte('at', from).order('at', { ascending: false }).order('message_id').order('address').range(i * 1000, i * 1000 + 999);
    if (error) { if (missingTable(error)) { ready = false; break; } throw error; }
    mail.push(...(data ?? []) as CouncilMailRow[]);
    if ((data ?? []).length < 1000) break;
  }
  // the officer emails Keel brought in for the Bin and timelines: the same ones are not counted twice
  const have = new Set(mail.map((m) => m.message_id));
  const { data } = await supabase.from('outlook_messages').select('message_id,from_address,from_name,subject,received_at').gte('received_at', from).order('received_at', { ascending: false }).limit(1000);
  for (const r of (data ?? []) as Array<{ message_id: string; from_address: string; from_name: string | null; subject: string | null; received_at: string }>) {
    if (!have.has(r.message_id)) mail.push({ message_id: r.message_id, address: r.from_address, direction: 'received', name: r.from_name, at: r.received_at, subject: r.subject, kind: 'email', thread: null, link: null });
  }
  return { mail, ready };
}
const NO_MAIL: CouncilMailRow[] = [];

const councilCursor = (email: string, direction: 'sent' | 'received') => `keel.outlook.councils.${direction}.${email.toLowerCase()}`;
let councilMailCheck: Promise<number> | null = null;

/** Read this person's Outlook for emails with councils since the last time (a year back the first time, a page at a time,
 *  so leaving half way loses nothing). Only who, when and the subject are kept, and only for council addresses. */
export function useCouncilMailSync() {
  const { app, account } = useOutlook();
  const { officers, loading } = useOfficers();
  const qc = useQueryClient();
  const check = async (): Promise<number> => {
    if (!account) throw new OutlookNeedsSignIn();
    const probe = await supabase.from('council_emails').select('message_id').limit(1);
    if (probe.error) throw missingTable(probe.error) ? new Error(COUNCIL_MAIL_UPDATE) : probe.error;
    const own = new Set([account.email.toLowerCase()]);
    const domains = officerDomainsOf(officers);
    const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString();
    let kept = 0;
    for (const direction of ['sent', 'received'] as const) {
      let since: string | null = null;
      try { since = localStorage.getItem(councilCursor(account.email, direction)); } catch { /* ask the database */ }
      if (!since) {
        // another device may have read some already: carry on from the last one kept, with a day to spare
        const { data } = await supabase.from('council_emails').select('at').eq('mailbox', account.email.toLowerCase()).eq('direction', direction).order('at', { ascending: false }).limit(1);
        const last = (data?.[0] as { at: string } | undefined)?.at;
        since = last ? new Date(Date.parse(last) - 86_400_000).toISOString() : yearAgo;
      }
      if (since < yearAgo) since = yearAgo;
      await mailHeadersSince(app, direction, new Date(since).toISOString(), async (page) => {
        const rows = new Map<string, CouncilMailRow>();
        for (const m of page) for (const r of direction === 'sent' ? sentRows(m, domains, own) : receivedRows(m, domains, own)) rows.set(`${r.message_id}|${r.address}`, r);
        if (rows.size) {
          const { error } = await supabase.from('council_emails').upsert([...rows.values()].map((r) => ({ ...r, mailbox: account.email.toLowerCase() })), { onConflict: 'message_id,address,direction', ignoreDuplicates: true });
          if (error) throw error;
          kept += rows.size;
        }
        const last = page[page.length - 1];
        const at = direction === 'sent' ? last?.sentDateTime : last?.receivedDateTime;
        if (at) { try { localStorage.setItem(councilCursor(account.email, direction), at); } catch { /* read again next time */ } }
      });
    }
    return kept;
  };
  const run = useMutation({
    mutationFn: (): Promise<number> => {
      councilMailCheck ??= check().finally(() => { councilMailCheck = null; });
      return councilMailCheck;
    },
    onSuccess: (kept) => { if (kept) qc.invalidateQueries({ queryKey: ['council_emails'] }); },
    onSettled: (_kept, err) => { qc.setQueryData(OUTLOOK_STATE, outlookState(err)); },
  });
  return { ...run, ready: !!account && !loading, account };
}

/** Put council team mailboxes found in Outlook on the officer list, as mailboxes that lists may go to. Noted once. */
export function useAddCouncilMailboxes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (found: Unlisted[]) => {
      if (!found.length) return;
      const rows = found.map(mailboxRow);
      let res = await supabase.from('officers').insert(rows);
      if (res.error && /null value in column "id"/i.test(res.error.message ?? '')) res = await supabase.from('officers').insert(rows.map((r) => ({ ...r, id: crypto.randomUUID() })));
      if (res.error) throw isMissingColumn(res.error) ? new Error(COUNCILS_UPDATE) : res.error;
      await officerActivity(null, `Added ${found.length} council ${found.length === 1 ? 'mailbox' : 'mailboxes'} from Outlook to the officer list: ${found.slice(0, 12).map((f) => f.address).join(', ')}${found.length > 12 ? ` and ${found.length - 12} more` : ''}`, 'created');
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['officers'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** File a waiting officer email: on a client's timeline, to the Bin, or ignored. */
export function useFileOutlookMessage() {
  const { app, account } = useOutlook();
  const { officers } = useOfficers();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ row, to, applicant }: { row: OutlookMessageRow; to: 'client' | 'bin' | 'ignore'; applicant?: Applicant }) => {
      const done = (patch: Partial<OutlookMessageRow>) => supabase.from('outlook_messages').update({ ...patch, handled_at: new Date().toISOString() }).eq('message_id', row.message_id);
      const from: MailAddress = { name: row.from_name, address: row.from_address };
      const m: GraphMessage = { id: row.message_id, subject: row.subject, bodyPreview: row.snippet, receivedDateTime: row.received_at };
      const listed = recordFor({ email: row.from_address, phone: null }, officers);
      const council = (listed ? boroughOf(listed) : null) ?? orgOfEmail(from.address);
      if (to === 'client' && applicant) {
        await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'email', body: timelineWords(m, from, council) });
        await done({ handled: 'reply', applicant_id: applicant.id });
      } else if (to === 'bin') {
        // the whole email when Outlook is connected, else the preview kept here
        const full = account ? await messageByInternetId(app, row.message_id).catch(() => null) : null;
        const item = await emailToBin(full ?? m, from, council);
        await done({ handled: 'bin', inbox_item_id: item });
      } else {
        await done({ handled: 'ignored' });
      }
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['outlook_messages'] });
      if (v.to === 'client') qc.invalidateQueries({ queryKey: ['activities'] });
      if (v.to === 'bin') qc.invalidateQueries({ queryKey: ['inbox'] });
    },
  });
}

/** Look through the last 12 months of Outlook for council officers not on the list yet (addresses and dates only). */
export function useFindOutlookOfficers() {
  const { app, account } = useOutlook();
  const { officers } = useOfficers();
  return useMutation({
    mutationFn: async (): Promise<FoundAddress[]> => {
      if (!account) throw new OutlookNeedsSignIn();
      const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
      const { sent, received } = await addressesSince(app, since);
      return officerAddresses(sent, received, officers, [account.email]);
    },
  });
}

/** Add officers found in Outlook to the list in one go: housing officers, not opted in (so never emailed in bulk until
 *  they opt in or refer a client). Noted once, naming them. */
export function useAddOutlookOfficers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (found: FoundAddress[]) => {
      if (!found.length) return;
      // a team's lettings or procurement mailbox is there to be written to; a person waits until they opt in
      const rows = found.map((f) => (mailboxKind(f.address, f.name) === 'procurement_mailbox' ? { ...officerRowFor(f), name: null, route_type: 'procurement_mailbox' as const } : officerRowFor(f)));
      let res = await supabase.from('officers').insert(rows);
      // HELM may have left the id without a default: make them
      if (res.error && /null value in column "id"/i.test(res.error.message ?? '')) res = await supabase.from('officers').insert(rows.map((r) => ({ ...r, id: crypto.randomUUID() })));
      if (res.error) throw isMissingColumn(res.error) ? new Error(COUNCILS_UPDATE) : res.error;
      const names = found.map((f) => f.name ?? f.address);
      await officerActivity(null, `Added ${found.length} ${found.length === 1 ? 'officer' : 'officers'} from Outlook to the officer list: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ` and ${names.length - 12} more` : ''}`, 'created');
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['officers'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** Officers pasted in (Councils, Paste officers): new ones added (not opted in unless you say they asked), and blanks
 *  filled in for ones already on the list. Never changes what the list already holds. */
export function useAddPastedOfficers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ add, fill, optIn }: { add: PastedOfficer[]; fill: PastedOfficer[]; optIn: string | null }) => {
      const at = new Date().toISOString();
      const rows = add.map((p) => pastedRow(p, optIn ? { source: optIn, at } : null));
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        let res = await supabase.from('officers').insert(chunk);
        // HELM may have left the id without a default: make them
        if (res.error && /null value in column "id"/i.test(res.error.message ?? '')) res = await supabase.from('officers').insert(chunk.map((r) => ({ ...r, id: crypto.randomUUID() })));
        if (res.error) throw isMissingColumn(res.error) ? new Error(COUNCILS_UPDATE) : res.error;
      }
      for (const p of fill) {
        if (!p.existing || !Object.keys(p.fills).length) continue;
        const { error } = await supabase.from('officers').update({ ...p.fills, updated_at: at }).eq('id', p.existing.id);
        if (error) throw isMissingColumn(error) ? new Error(COUNCILS_UPDATE) : error;
        await officerActivity(p.existing, `${who(p.existing)}: filled in ${Object.keys(p.fills).map((k) => (k === 'title' ? 'job title' : k)).join(', ')} from a pasted list`);
      }
      if (add.length) {
        const names = add.map((p) => p.name ?? p.email ?? 'an officer');
        await officerActivity(null, `Added ${add.length} ${add.length === 1 ? 'officer' : 'officers'} from a pasted list${optIn ? ` (opted in: ${optIn})` : ', not opted in'}: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ` and ${names.length - 12} more` : ''}`, 'created');
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['officers'] }); qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}
