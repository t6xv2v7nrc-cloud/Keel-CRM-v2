// The photo beside a home on Properties. There is room for one on every home, always the same size, so nothing jumps.
// Keel's security rules (netlify.toml) only let the page show pictures kept in Keel's own storage; a link to an album or
// another site opens instead, and is never shown as a broken picture.

import type { Property } from './types';

type HasPhotos = Partial<Pick<Property, 'photo_urls' | 'media_url' | 'has_media' | 'photo_count'>>;

export interface HomePhoto {
  /** a picture Keel can show */
  src: string | null;
  /** photos or a video kept somewhere else */
  link: string | null;
  /** someone has them, but there is no link to them yet */
  inHand: boolean;
}

const PICTURE = /\.(jpe?g|png|webp|gif|avif)$/i;
const isWeb = (x: string) => /^https?:\/\/\S+$/i.test(x);

/** Whether the page may show this address as a picture: kept in Keel's own storage (`ours`, its address), and a picture. */
export function canShow(link: string, ours: string): boolean {
  try {
    const u = new URL(link);
    return u.protocol === 'https:' && !!ours && u.host === new URL(ours).host && PICTURE.test(u.pathname);
  } catch { return false; }
}

export function photoOf(p: HasPhotos, ours: string): HomePhoto {
  const links = [...(p.photo_urls ?? []), p.media_url].map((x) => x?.trim() ?? '').filter(isWeb);
  const src = links.find((l) => canShow(l, ours)) ?? null;
  return { src, link: src ? null : links[0] ?? null, inHand: !links.length && (p.has_media === true || (p.photo_count ?? 0) > 0) };
}
