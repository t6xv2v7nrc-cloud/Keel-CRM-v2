import { WHATS_NEW } from '../../lib/guide';

// What of What's new this person has seen, kept on their device. More shows the word New until it is all seen.

const NEW_KEY = 'keel.whatsnew.seen';
export const readSeen = (key: string): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[]); } catch { return new Set(); } };
export const writeSeen = (key: string, set: Set<string>) => { try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* fine */ } };

/** Told when that changes. */
export const NEWS_SEEN = 'keel:news-seen';
export const seenNews = () => readSeen(NEW_KEY);
export const hasNews = () => { const seen = seenNews(); return WHATS_NEW.some((n) => !seen.has(n.id)); };
export const sawNews = () => { const all = new Set(WHATS_NEW.map((n) => n.id)); writeSeen(NEW_KEY, all); window.dispatchEvent(new Event(NEWS_SEEN)); return all; };
