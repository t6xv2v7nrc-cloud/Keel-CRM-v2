import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Button, Empty, Icon, PageSkeleton, useShowMore } from '../../components/ui';
import { grouped, shortDate } from '../../lib/format';
import { billsWords } from '../../lib/whatsapp';
import { floorWords } from '../../lib/propertyChecks';
import { PROPERTY_TYPES, typeOf } from '../../lib/propertyMatch';
import type { PropertyTypeKey } from '../../lib/propertyMatch';
import { leaveKeel } from './session';
import logoWhite from '../../assets/brand/keel-lettings-white.webp';

/** What keel_homes (0050) hands over: nothing about clients, money coming in, suppliers or notes. */
interface Home {
  id: string; address: string; postcode: string | null; area: string | null; borough: string | null; property_type: string | null; accommodation_type: string | null; bedrooms: number | null;
  rent_pcm: number | null; rent_text: string | null; bills: string | null; bills_included: string[] | null; bills_status: 'included' | 'excluded' | 'partial' | null; furnished: string | null;
  floor: number | null; lift: boolean | null; available_from: string | null; media_url: string | null; photo_urls: string[] | null; confirmed_on: string | null;
}

/** All of Keel for someone new (0050): the homes available now. Shell, and everything it reads, is never drawn. The
 *  database holds the line: this only decides what to show. */
export default function HomesOnly() {
  const { data: homes = [], isLoading, error } = useQuery({
    queryKey: ['homes-only'],
    queryFn: async () => { const { data, error: e } = await supabase.rpc('keel_homes'); if (e) throw e; return (data ?? []) as Home[]; },
  });
  const [q, setQ] = useState('');
  const [type, setType] = useState<PropertyTypeKey | ''>('');
  const kinds = useMemo(() => new Map(homes.map((h) => [h.id, typeOf({ ...h, address_line: h.address, notes: null })])), [homes]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return homes.filter((h) => (!type || kinds.get(h.id) === type)
      && words.every((w) => `${h.address} ${h.postcode ?? ''} ${h.area ?? ''} ${h.borough ?? ''} ${h.property_type ?? ''}`.toLowerCase().includes(w)));
  }, [homes, kinds, q, type]);
  const more = useShowMore(shown.length, 40);
  return (
    <div className="keel-frame flex min-h-screen flex-col">
      <header className="keel-bar sticky top-0 z-30 flex items-center justify-between gap-3 px-4 pb-1.5 lg:pb-2">
        <img src={logoWhite} alt="Keel Lettings" width={64} height={36} className="block h-9 w-auto lg:h-10" />
        <button type="button" onClick={() => void leaveKeel('asked')} className="min-h-[40px] rounded-md px-3 text-[15px] font-medium text-white hover:bg-white/10">Sign out</button>
      </header>
      <main className="mx-auto w-full max-w-[1000px] flex-1 p-4 sm:p-6">
        {isLoading ? <PageSkeleton /> : error ? (
          <Empty icon="alert" title="Keel could not read the homes">Look at your signal, then reload the page.</Empty>
        ) : (
          <div className="keel-page flex flex-col gap-4">
            <div>
              <h1 className="m-0 font-[var(--font-display)] text-[26px] font-bold leading-tight text-[var(--ink)]">Homes available now</h1>
              <p className="m-0 mt-1 text-[15px] text-[var(--ink-muted)]">{homes.length} {homes.length === 1 ? 'home' : 'homes'}. You are new to Keel, so this is all that is open to you. The owner can open more.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input value={q} onChange={(e) => setQ(e.target.value)} type="search" aria-label="Search homes" placeholder="Search address or area"
                className="h-11 min-w-0 flex-1 basis-[220px] rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[16px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
              <select value={type} onChange={(e) => setType(e.target.value as PropertyTypeKey | '')} aria-label="Type of home"
                className="h-11 max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[16px] text-[var(--ink)]">
                <option value="">Any type</option>
                {PROPERTY_TYPES.filter((t) => [...kinds.values()].includes(t.key)).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </div>
            {shown.length === 0 ? <Empty icon="building" title={homes.length ? 'No home matches that' : 'No homes available today'}>{homes.length ? 'Try fewer words or any type.' : 'New ones show here as they come in.'}</Empty> : (
              <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">{shown.slice(0, more.limit).map((h) => <HomeCard key={h.id} h={h} />)}</ul>
            )}
            {more.more && <div ref={more.ref} className="py-3 text-center text-[14px] text-[var(--ink-muted)]">More below</div>}
          </div>
        )}
      </main>
    </div>
  );
}

function HomeCard({ h }: { h: Home }) {
  const link = h.media_url ?? h.photo_urls?.[0] ?? null;
  const from = h.available_from && h.available_from > new Date().toISOString().slice(0, 10) ? `Available from ${shortDate(h.available_from)}` : 'Available now';
  const facts = [h.property_type?.replace(/_/g, ' '), floorWords(h.floor, h.lift), billsWords(h), h.furnished].filter(Boolean).join(' · ');
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-[15px] font-medium text-[var(--ink)] [overflow-wrap:anywhere]">{h.address}</span>
        <span className="shrink-0 text-[17px] font-semibold text-[var(--ink)]">{h.rent_pcm ? `£${grouped(Math.round(h.rent_pcm))}` : h.rent_text ?? 'Ask'}</span>
      </div>
      <div className="text-[13px] text-[var(--ink-muted)]">{[...new Set([h.borough, h.postcode && !h.address.includes(h.postcode) ? h.postcode : null])].filter(Boolean).join(' · ')}</div>
      {facts && <div className="text-[14px] text-[var(--ink)]">{facts}</div>}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--ink-muted)]">
        <span>{from}{h.confirmed_on ? `, confirmed ${shortDate(h.confirmed_on)}` : ''}</span>
        {link && /^https?:/i.test(link) && <a href={link} target="_blank" rel="noreferrer" className="no-underline"><Button className="min-h-0 px-3 py-1.5 text-[13px]"><Icon name="share" size={14} />Photos or video</Button></a>}
      </div>
    </li>
  );
}
