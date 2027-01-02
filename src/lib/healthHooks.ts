// Saving what is put right on Data health (features/health) and in Warm up: every one is pressed by a person, and every one
// puts a line on the timeline of the record it changed. Nothing here runs by itself.

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { currentUserId, officerActivity, touchContact, touchInbound } from './hooks';
import { CHANNEL_LABEL, noteActivity, whenSpoken } from './contacts';
import type { Channel } from './contacts';
import { OK_KIND, okLine, readOk } from './healthOk';
import type { HealthCheck, HealthItem } from './dataHealth';
import { redact, sensitiveIn, sensitiveWords } from './sensitive';
import type { OfficerRecord } from './councils';
import type { Placement } from './placements';
import { shortDate } from './format';
import type { Activity, Applicant, Deal, Property } from './types';

/** Everything someone has said is right as it is (`okKey`). */
export function useHealthOk(): { ok: ReadonlySet<string>; loading: boolean } {
  const q = useQuery({
    queryKey: ['activities', 'health-ok'], staleTime: 60_000,
    queryFn: async () => {
      const all: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('activities').select('entity_type, entity_id, body').eq('kind', OK_KIND).order('created_at').order('id').range(from, from + 999);
        if (error) throw error;
        for (const l of (data ?? []) as Array<Pick<Activity, 'entity_type' | 'entity_id' | 'body'>>) { const k = readOk(l); if (k) all.push(k); }
        if ((data ?? []).length < 1000) return all;
      }
    },
  });
  return { ok: useMemo(() => new Set(q.data ?? []), [q.data]), loading: q.isLoading };
}

/** "That's right": a line on the record it is about. */
export function useSayRight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ check, item }: { check: Pick<HealthCheck, 'key' | 'label'>; item: HealthItem }) => {
      // a council has no record of its own, so its line is kept under the person who said it
      const own = item.entity === 'applicant' || item.entity === 'property' || item.entity === 'officer';
      const entity_id = own ? item.id : await currentUserId();
      const { error } = await supabase.from('activities').insert({ entity_type: item.entity, entity_id, kind: OK_KIND, body: okLine(check, item) });
      if (error) throw error;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** "We've already spoken": a chat nobody wrote down, put on the timeline on the day it happened. */
export function useSpokenAlready() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, day, channel, text }: { applicant: Applicant; day: string; channel: Exclude<Channel, 'note'>; text: string }) => {
      const at = whenSpoken(day, applicant.last_inbound_at ?? applicant.created_at);
      const { error } = await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, ...noteActivity(channel, text), created_at: at });
      if (error) throw error;
      if (!applicant.last_contact_at || Date.parse(applicant.last_contact_at) < Date.parse(at)) await touchContact([applicant.id], at);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['activities'] }); void qc.invalidateQueries({ queryKey: ['applicants'] }); },
  });
}

/** They replied somewhere Keel cannot see (Warm up): when, how, and what they said if anyone wants it kept. It is their word
 *  and not ours, so it never counts as us answering them: Awaiting reply on the Pipeline picks it up from here. */
export function useTheyReplied() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ applicant, day, channel, text }: { applicant: Applicant; day: string; channel: Exclude<Channel, 'note'>; text: string }) => {
      const at = whenSpoken(day, null), said = text.trim();
      const { error } = await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: applicant.id, kind: 'replied', body: `They replied (${CHANNEL_LABEL[channel]})${said ? `: ${said}` : ''}`, created_at: at });
      if (error) throw error;
      if (!applicant.last_inbound_at || Date.parse(applicant.last_inbound_at) < Date.parse(at)) await touchInbound(applicant.id, at);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['activities'] }); void qc.invalidateQueries({ queryKey: ['applicants'] }); },
  });
}

/** Timeline lines on clients with enough digits in them to be a number worth checking: 6 or more together, spaces and
 *  dashes aside. The database looks, so the rest never leave it. */
export function useDigitLines() {
  const q = useQuery({
    queryKey: ['activities', 'digit-lines'], staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('activities').select('entity_type, entity_id, body').eq('entity_type', 'applicant')
        .filter('body', 'match', '([0-9][ -]?){6}').order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data ?? []) as Array<Pick<Activity, 'entity_type' | 'entity_id' | 'body'>>;
    },
  });
  return { lines: q.data, ready: !q.isPending };
}

/** Take the numbers that should not be kept out of one record: its notes, what they need, and its timeline. Everything else
 *  written there stays. The line left behind says what kind it was, never the number. */
export function useTakeOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ entity, record }: { entity: 'applicant' | 'property'; record: Applicant | Property }) => {
      const kinds = new Set<Parameters<typeof sensitiveWords>[0][number]>();
      const cleaned = (t: string | null | undefined) => {
        const found = sensitiveIn(t);
        found.forEach((f) => kinds.add(f.kind));
        return found.length ? redact(t!) : null;
      };
      const patch: Record<string, string> = {};
      const notes = cleaned(record.notes), needs = 'requirements' in record ? cleaned(record.requirements) : null;
      if (notes !== null) patch.notes = notes;
      if (needs !== null) patch.requirements = needs;
      if (Object.keys(patch).length) {
        const { error } = await supabase.from(entity === 'applicant' ? 'applicants' : 'properties').update(patch).eq('id', record.id);
        if (error) throw error;
      }
      const { data, error } = await supabase.from('activities').select('id, body').eq('entity_type', entity).eq('entity_id', record.id).limit(1000);
      if (error) throw error;
      for (const l of (data ?? []) as Array<{ id: string; body: string }>) {
        const body = cleaned(l.body);
        if (body === null) continue;
        const done = await supabase.from('activities').update({ body }).eq('id', l.id);
        if (done.error) throw done.error;
      }
      if (!kinds.size) return;
      await supabase.from('activities').insert({ entity_type: entity, entity_id: record.id, kind: 'updated', body: `Took out what looked like ${sensitiveWords([...kinds])}: Keel does not need to keep it` });
    },
    onSuccess: () => { for (const k of ['applicants', 'properties', 'activities']) void qc.invalidateQueries({ queryKey: [k] }); },
  });
}

/** Two placement records for one client: keep one. What the other held goes on the timeline first, then it is deleted. */
export function useKeepPlacement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ keep, gone, deal, held }: { keep: Placement; gone: Placement[]; deal: Deal | null; held: string }) => {
      const line = await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: keep.applicant_id, kind: 'money', body: `Kept one placement record of ${gone.length + 1}. The one taken off held: ${held}` });
      if (line.error) throw line.error;
      // the kept one belongs to their move-in, or Finances would not show it
      if (deal && keep.deal_id !== deal.id) {
        for (const g of gone.filter((p) => p.deal_id === deal.id)) { const freed = await supabase.from('placements').update({ deal_id: null }).eq('id', g.id); if (freed.error) throw freed.error; }
        const { error } = await supabase.from('placements').update({ deal_id: deal.id, move_in_date: keep.move_in_date ?? deal.move_in_on ?? null }).eq('id', keep.id);
        if (error) throw error;
      }
      const { error } = await supabase.from('placements').delete().in('id', gone.map((g) => g.id));
      if (error) throw error;
    },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['placements'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** A placement record that is on no move-in, put on the client's own. */
export function useLinkPlacement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ placement, deal }: { placement: Placement; deal: Deal }) => {
      const { error } = await supabase.from('placements').update({ deal_id: deal.id }).eq('id', placement.id);
      if (error) throw error;
      await supabase.from('activities').insert({ entity_type: 'applicant', entity_id: placement.applicant_id, kind: 'money', body: `Placement record put with their move-in at ${deal.address}${deal.move_in_on ? ` on ${shortDate(deal.move_in_on)}` : ''}` });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['placements'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}

/** One way of writing a council's name on the officers it is written differently for. */
export function useNameCouncil() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ officers, to }: { officers: OfficerRecord[]; to: string }) => {
      for (const o of officers) {
        const { error } = await supabase.from('officers').update({ council: to, updated_at: new Date().toISOString() }).eq('id', o.id);
        if (error) throw error;
        await officerActivity(o, `Council written as ${to} (was ${o.council?.trim() || 'empty'})`);
      }
    },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ['officers'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}
