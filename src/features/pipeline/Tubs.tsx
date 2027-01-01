// The buckets themselves (1 January 2027, from Ridwan's ballpoint drawing): each one a tub in its own ink, filled to how
// many are in it beside the fullest, with the number, the name and what it holds written under it, so nothing is told by
// the picture or its colour alone. They draw themselves once. On a phone Do today has the first line to itself, with the
// page's one filled button under it.

import { useMemo } from 'react';
import { Drawing, Icon, PenPicture, PenRing } from '../../components/ui';
import type { Ink } from '../../components/ui';
import { BUCKETS, bucketHint, BUCKET_LABEL, lateIn, tierSplit } from '../../lib/buckets';
import type { BucketKey, Placed } from '../../lib/buckets';
import { bucketLevel, bucketPicture } from '../../lib/pen';
import { grouped } from '../../lib/format';
import { tierLabel } from '../../lib/tiering';

/** Blue is for what Ridwan starts, green for what is going well, black for paperwork, red for what has cooled off. */
const INK: Record<BucketKey, Ink> = { today: 'action', play: 'good', cooled: 'late', missing: 'text', ready: 'action', ice: 'quiet' };

/** One tub, filled. */
export function Tub({ bucket, n, most, className = '' }: { bucket: BucketKey; n: number; most: number; className?: string }) {
  const level = Math.round(bucketLevel(n, most) * 100) / 100;
  const picture = useMemo(() => bucketPicture(level), [level]);
  return <PenPicture picture={picture} name={`bucket-${bucket}`} main={INK[bucket]} className={className} />;
}

export function Tubs({ held, boat, open, onOpen, start, foot }: {
  held: ReadonlyMap<BucketKey, Placed[]>; /** sailing in on Do today, just emptied */ boat: 'drawn' | 'finished' | null; open: BucketKey | null; onOpen: (b: BucketKey) => void; start: React.ReactNode; foot: React.ReactNode;
}) {
  const most = Math.max(1, ...BUCKETS.map((b) => held.get(b.key)!.length));
  return (
    <div role="group" aria-label="Buckets" className="keel-tubs">
      {BUCKETS.map(({ key }) => {
        const list = held.get(key)!, late = key === 'today' ? lateIn(list) : 0, on = open === key, split = tierSplit(list);
        return (
          <button key={key} type="button" aria-expanded={on} onClick={() => onOpen(key)} className={`keel-tub is-${key}`}
            title={split.length ? split.map((t) => `${tierLabel(t.tier)}: ${t.n}`).join(', ') : undefined}>
            <span className="keel-tub-art">{key === 'today' && boat && !list.length ? <Drawing moment="done" how={boat} className="keel-tub-boat" /> : <Tub bucket={key} n={list.length} most={most} className="h-full" />}</span>
            <span className="keel-tub-words">
              <span className="keel-tub-number">
                <strong className={list.length ? '' : 'text-[var(--quiet)]'}>{grouped(list.length)}</strong>
                {late > 0 && <PenRing className="text-[15px] font-semibold">{late} late</PenRing>}
              </span>
              <span className="keel-tub-name">{BUCKET_LABEL[key]}<Icon name="chevronDown" size={17} strokeWidth={2.2} className={`shrink-0 text-[var(--action)] transition-transform ${on ? 'rotate-180' : '-rotate-90'}`} /></span>
              <span className="keel-tub-hint">{bucketHint(key)}</span>
            </span>
          </button>
        );
      })}
      {start && <div className="keel-tubs-start">{start}</div>}
      <div className="keel-tubs-foot">{foot}</div>
    </div>
  );
}
