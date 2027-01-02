// Homes saved in this browser (localStorage) only, from before lists were saved to the account. Nothing new is kept here: the
// Properties page moves anything found to the account as soon as it can.

import { useSyncExternalStore } from 'react';
import type { Property } from './types';

const KEY = 'keel.properties.v1';
const listeners = new Set<() => void>();
let cache: Property[] | null = null;

export const isLocalProperty = (id: string) => id.startsWith('local-');

function read(): Property[] {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    cache = Array.isArray(parsed) ? (parsed as Property[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

/** Returns false when the browser would not store it (private window, storage full). */
function write(next: Property[]): boolean {
  cache = next;
  let saved = true;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { saved = false; }
  listeners.forEach((l) => l());
  return saved;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // keep other tabs in step
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; listener(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(listener); window.removeEventListener('storage', onStorage); };
}

export function useLocalProperties(): Property[] {
  return useSyncExternalStore(subscribe, read, () => []);
}

export const localProperties = {
  setStatus(ids: string[], status: Property['status']): boolean {
    const now = new Date().toISOString();
    return write(read().map((p) => (ids.includes(p.id) ? { ...p, status, updated_at: now } : p)));
  },
  update(ids: string[], patch: Partial<Property>): boolean {
    const now = new Date().toISOString();
    return write(read().map((p) => (ids.includes(p.id) ? { ...p, ...patch, updated_at: now } : p)));
  },
  remove(ids: string[]): boolean {
    return write(read().filter((p) => !ids.includes(p.id)));
  },
};
