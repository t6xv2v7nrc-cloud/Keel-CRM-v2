// Who a home is from, in their own colour (lib/providerColours.ts): the dot, the dot with a name, and the key to the map.

import type { CSSProperties } from 'react';
import { Icon } from '../../components/ui';
import type { Look, Share } from '../../lib/providerColours';

export function ProviderDot({ hex, size = 10 }: { hex: string; size?: number }) {
  return <span aria-hidden className="keel-provider-dot inline-block shrink-0 rounded-full" style={{ '--p': hex, width: size, height: size } as CSSProperties} />;
}

export function ProviderTag({ look, long = false }: { look: Look; long?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap" title={look.key === 'none' ? 'No provider set' : `From ${look.name}`}>
      <ProviderDot hex={look.hex} /><span className="truncate">{long ? look.name : look.tag}</span>
    </span>
  );
}

/** Whose colour is whose, with how many homes each has. Given `onPick`, each is a button: tap one to see only theirs, again
 *  for everyone's. */
export function ProviderKey({ shares, picked = null, onPick }: { shares: Share[]; picked?: string | null; onPick?: (key: string | null) => void }) {
  if (!onPick) {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ink-muted)]">
        {shares.map((s) => <ProviderTag key={s.key} look={s} />)}
      </span>
    );
  }
  return (
    <>
      {shares.map((s) => {
        const on = picked === s.key;
        return (
          <button key={s.key} type="button" aria-pressed={on} onClick={() => onPick(on ? null : s.key)}
            title={on ? 'Show everyone\'s homes again' : `Show only the homes from ${s.name}`}
            className={`pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 bg-[var(--surface)] px-2.5 text-[13px] font-semibold text-[var(--ink)] shadow-[var(--shadow-card)] transition-opacity ${on ? 'border-[var(--ink)]' : 'border-transparent hover:border-[var(--line-strong)]'} ${picked && !on ? 'opacity-70' : ''}`}>
            <ProviderDot hex={s.hex} size={12} />{s.tag}<span className="font-medium tabular-nums text-[var(--ink-muted)]">{s.n}</span>
            {on && <Icon name="x" size={12} />}
          </button>
        );
      })}
    </>
  );
}
