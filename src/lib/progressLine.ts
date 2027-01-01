// How far each client has got, as one slim line (December 2026, the owner's ask: "each pipeline client should have a
// progress bar of sorts"): a piece per station from received to housed, what has happened in words, and what is next.
// It draws what triage.ts already worked out (its stations and its one next action); nothing here decides anything.
//
// Pure: no React, no Supabase.

import type { Station, StationKey, Triage } from './triage';

export type SegmentState = 'done' | 'now' | 'late' | 'todo';
export interface Segment { key: StationKey; label: string; state: SegmentState; note: string | null }
export interface ProgressLine {
  segments: Segment[];
  /** pieces filled, of how many */
  done: number;
  of: number;
  /** the furthest piece they have got to, counted from 1 */
  step: number;
  /** "Homes sent", "Viewing booked, Tue 5 Jan, 2pm" */
  at: string;
  /** "Chase [client]", or null when nothing is owed */
  next: string | null;
  late: boolean;
  /** drawn grey: on ice or lost, so nothing is moving */
  still: boolean;
}

const REACHED: Record<StationKey, string> = {
  received: 'Just in', details: 'Details in', replied: 'Officer answered', matched: 'Homes found, none sent yet', sent: 'Homes sent',
  viewing: 'Viewed', offer: 'Offer made', housed: 'Housed',
};

/** The furthest piece they have got to: done, or a viewing or offer that is happening now. */
function furthest(shown: Station[]): Station {
  for (let i = shown.length - 1; i > 0; i--) {
    const s = shown[i];
    if (s.state === 'done' || ((s.key === 'viewing' || s.key === 'offer') && (s.state === 'now' || s.state === 'late'))) return s;
  }
  return shown[0];
}

function atWords(s: Station, shown: Station[], still: boolean): string {
  if (s.key === 'offer' && s.note) return s.note;
  if (s.key === 'viewing' && s.state === 'now') return s.note ? `Viewing booked, ${s.note}` : 'Viewing booked';
  if (s.key === 'viewing' && s.state === 'late') return 'Viewing to record';
  // nothing sent and nothing found: say what is holding them up (nobody looks for homes for someone paused or closed)
  if (!still && (s.key === 'received' || s.key === 'details' || s.key === 'replied')) {
    if (shown.find((x) => x.key === 'details')?.state === 'now') return 'Details to fill in';
    if (shown.find((x) => x.key === 'matched')?.state !== 'done') return 'No home fits yet';
  }
  return REACHED[s.key];
}

/** The line for one client. `why` greys it out: on ice, or closed (lost). */
export function progressLineOf(t: Pick<Triage, 'stations' | 'next' | 'late'>, why: { iced?: boolean; lost?: boolean } = {}): ProgressLine {
  const shown = t.stations.filter((s) => s.state !== 'skip');
  const still = !!why.iced || !!why.lost;
  const got = furthest(shown);
  const segments = shown.map((s): Segment => ({
    key: s.key, label: s.label, note: s.note,
    state: s.state === 'done' ? 'done' : still ? 'todo' : s.state === 'late' ? 'late' : s.state === 'now' ? 'now' : 'todo',
  }));
  const words = atWords(got, shown, still);
  return {
    segments, done: segments.filter((s) => s.state === 'done').length, of: segments.length, step: shown.indexOf(got) + 1,
    at: why.lost ? `Closed. Got as far as ${got.label.toLowerCase()}` : why.iced ? `On ice. ${words}` : words,
    next: still ? null : t.next?.words ?? null,
    late: !still && t.late, still,
  };
}

/** The whole line in one sentence, for a screen reader and the pointer. */
export function progressSentence(p: ProgressLine): string {
  const open = p.segments.filter((s) => s.state === 'now' || s.state === 'late').map((s) => `${s.label.toLowerCase()}${s.note ? ` (${s.note})` : ''}`);
  return [`${p.at}: ${p.done} of ${p.of} done`, open.length ? `open: ${open.join(', ')}` : null, p.next ? `next: ${p.next}` : null].filter(Boolean).join('. ');
}
