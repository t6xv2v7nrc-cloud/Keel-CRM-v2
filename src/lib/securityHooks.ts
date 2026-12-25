// Reading and changing who is on the team, the log of who did what, and one person's data (0047 to 0049).
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import type { AuditRow, PersonRecord } from './privacy';
import type { Access } from './security';
import type { Applicant } from './types';

/** The function or table is not in the database yet. */
const notYet = (e: { code?: string; message?: string }) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(e.code ?? '') || /schema cache|does not exist/i.test(e.message ?? '');

export interface Account { user_id: string; email: string | null; created_at: string; last_sign_in_at: string | null; access: Access | 'owner' | null; active: boolean; has_code: boolean }

/** Every account that exists, for the owner to let in or shut out. */
export function useAccounts(on: boolean) {
  const q = useQuery({
    queryKey: ['accounts'], enabled: on,
    queryFn: async (): Promise<{ accounts: Account[]; ready: boolean }> => {
      const { data, error } = await supabase.rpc('keel_accounts');
      if (error) { if (notYet(error)) return { accounts: [], ready: false }; throw error; }
      return { accounts: (data ?? []) as Account[], ready: true };
    },
  });
  return { accounts: q.data?.accounts ?? [], ready: q.data?.ready ?? true, isLoading: on && q.isLoading, error: q.error as Error | null };
}

export function useSetAccess() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, access }: { userId: string; access: Access | 'none' }) => {
      const { error } = await supabase.rpc('keel_set_access', { p_user: userId, p_access: access });
      if (error) throw error;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['accounts'] }); void qc.invalidateQueries({ queryKey: ['audit'] }); },
  });
}

/** An invite link for a co-worker, made on the server (/api/invite). The person sends it themselves. */
export function useInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ email }: { email: string }): Promise<{ link: string }> => {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const res = await fetch('/api/invite', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token ?? ''}` }, body: JSON.stringify({ email }) });
      const out = (await res.json().catch(() => ({}))) as { link?: string; error?: string };
      if (!res.ok || !out.link) throw new Error(out.error ?? 'Keel could not make the link. Try again in a minute.');
      return { link: out.link };
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['accounts'] }); },
  });
}

/** Whether Supabase still lets strangers make accounts (they open nothing, but the switch should be off). null: cannot tell. */
export function useSignUpsOpen(on: boolean) {
  return useQuery({
    queryKey: ['sign-ups-open'], enabled: on, staleTime: 5 * 60_000,
    queryFn: async (): Promise<boolean | null> => {
      const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
      if (!url || !key) return null;
      try {
        const s = (await (await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })).json()) as { disable_signup?: boolean };
        return typeof s.disable_signup === 'boolean' ? !s.disable_signup : null;
      } catch { return null; }
    },
  }).data ?? null;
}

/** The newest lines of the log of who did what. The owner only. */
export function useAudit(on: boolean, who: string | null, limit: number) {
  const q = useQuery({
    // Show earlier asks for more of the same: the lines already there stay until the longer list is in
    queryKey: ['audit', who, limit], enabled: on, placeholderData: (before, asked) => (asked?.queryKey[1] === who ? before : undefined),
    queryFn: async (): Promise<{ rows: AuditRow[]; ready: boolean }> => {
      let ask = supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(limit);
      if (who === 'people') ask = ask.not('actor', 'is', null);
      else if (who === 'serious') ask = ask.in('action', ['deleted', 'erased', 'exported']);
      else if (who) ask = ask.eq('actor', who);
      const { data, error } = await ask;
      if (error) { if (notYet(error)) return { rows: [], ready: false }; throw error; }
      return { rows: (data ?? []) as AuditRow[], ready: true };
    },
  });
  return { rows: q.data?.rows ?? [], ready: q.data?.ready ?? true, isLoading: on && q.isLoading };
}

/** Notes that a client's page was opened, once in a while. Never in the way: no answer is needed. */
export function useNoteViewed(clientId: string | undefined) {
  useEffect(() => {
    if (!clientId) return;
    const t = setTimeout(() => { void supabase.rpc('keel_note', { p_action: 'viewed', p_client: clientId }).then(() => {}, () => {}); }, 1500);
    return () => clearTimeout(t);
  }, [clientId]);
}

export function usePersonRecord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clientId: string): Promise<PersonRecord> => {
      const { data, error } = await supabase.rpc('keel_person_record', { p_client: clientId });
      if (error) throw notYet(error) ? new Error('Run 0049_privacy.sql in the Supabase SQL Editor first.') : error;
      return data as PersonRecord;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['audit'] }),
  });
}

/** Erases one client everywhere, then their screenshots from the store. */
export function useEraseClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ client, why }: { client: Applicant; why: string }): Promise<{ keptMoney: boolean; picturesLeft: boolean }> => {
      const { data, error } = await supabase.rpc('keel_erase_client', { p_client: client.id, p_why: why });
      if (error) throw notYet(error) ? new Error('Run 0049_privacy.sql in the Supabase SQL Editor first.') : error;
      const out = data as { kept_money: boolean; images: string[] };
      let picturesLeft = false;
      if (out.images.length) {
        const gone = await supabase.storage.from('bin').remove(out.images);
        // what could not be deleted now is tried again whenever the Bin is opened (its cleaner looks for discarded items)
        if (gone.error) picturesLeft = true;
        else await supabase.from('inbox_items').update({ image_path: null }).in('image_path', out.images);
      }
      return { keptMoney: out.kept_money, picturesLeft };
    },
    onSuccess: () => { void qc.invalidateQueries(); },
  });
}

/** Give several clients to one person at once, each noted on their timeline. */
export function useAssignMany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clients, userId, name }: { clients: Applicant[]; userId: string; name: string }): Promise<number> => {
      let done = 0;
      for (let i = 0; i < clients.length; i += 100) {
        const ids = clients.slice(i, i + 100).map((a) => a.id);
        // only those still with nobody, in case a co-worker took one in the meantime
        const { data, error } = await supabase.from('applicants').update({ assigned_to: userId }).in('id', ids).is('assigned_to', null).select('id');
        if (error) throw error;
        const got = (data ?? []) as Array<{ id: string }>;
        done += got.length;
        if (got.length) await supabase.from('activities').insert(got.map((g) => ({ entity_type: 'applicant', entity_id: g.id, kind: 'updated', body: `Assigned to ${name}` })));
      }
      return done;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['applicants'] }); void qc.invalidateQueries({ queryKey: ['activities'] }); },
  });
}
