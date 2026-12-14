// Saved player designs. Shared contract with the campaign: localStorage "steel-tide.designs" holds a JSON array of ShipDesign.

import type { ShipDesign } from '../sim/types';

export const DESIGNS_KEY = 'steel-tide.designs';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const defaultStore = (): KeyValueStore | null => (typeof localStorage !== 'undefined' ? localStorage : null);

export function loadDesigns(store: KeyValueStore | null = defaultStore()): ShipDesign[] {
  if (!store) return [];
  try {
    const raw = store.getItem(DESIGNS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ShipDesign[]).filter((d) => d && typeof d.name === 'string' && Array.isArray(d.turrets)) : [];
  } catch {
    return [];
  }
}

function write(list: ShipDesign[], store: KeyValueStore | null): void {
  store?.setItem(DESIGNS_KEY, JSON.stringify(list));
}

/** Insert or replace by id (falls back to name). Returns the new list. */
export function saveDesign(d: ShipDesign, store: KeyValueStore | null = defaultStore()): ShipDesign[] {
  const key = d.id ?? d.name;
  const list = loadDesigns(store).filter((x) => (x.id ?? x.name) !== key);
  list.push(d);
  write(list, store);
  return list;
}

export function deleteDesign(id: string, store: KeyValueStore | null = defaultStore()): ShipDesign[] {
  const list = loadDesigns(store).filter((x) => (x.id ?? x.name) !== id);
  write(list, store);
  return list;
}
