import { useState } from 'react';
import { Icon } from '../../components/ui';
import { photoOf } from '../../lib/homePhoto';
import type { Property } from '../../lib/types';

const OURS = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
const words = 'flex h-full w-full flex-col items-center justify-center gap-1 px-1.5 text-center text-[13px] font-semibold leading-tight text-[var(--action)] hover:underline';

/** The space beside a home for its photo, the same size with or without one, so nothing jumps: a blurred preview while the
 *  photo loads, a way to open photos kept somewhere else, or a way to add one. */
export function HomePhoto({ p, onAdd }: { p: Property; onAdd: () => void }) {
  const { src, link, inHand } = photoOf(p, OURS);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  if (src && state !== 'failed') {
    return (
      <a href={src} target="_blank" rel="noreferrer" className="keel-photo" aria-label={`Open the photo of ${p.address_line}`}>
        <img src={src} alt="" loading="lazy" decoding="async" data-ready={state === 'ready'} onLoad={() => setState('ready')} onError={() => setState('failed')} />
      </a>
    );
  }
  if (link || src) {
    return (
      <span className="keel-photo">
        <a href={(link ?? src)!} target="_blank" rel="noreferrer" className={words} aria-label={`See the photos of ${p.address_line}`}><Icon name="picture" size={22} />See photos</a>
      </span>
    );
  }
  return (
    <span className="keel-photo">
      <button type="button" onClick={onAdd} className={words} aria-label={`${inHand ? 'Add a link to the photos' : 'Add a photo'} of ${p.address_line}`}>
        <Icon name="picture" size={22} />{inHand ? 'Add the link' : 'Add a photo'}
      </button>
    </span>
  );
}
