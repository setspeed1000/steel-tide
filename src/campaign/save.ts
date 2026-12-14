import { loadDesigns } from '../design/storage';
import type { ShipDesign } from '../sim/types';
import type { CampaignState } from './types';

const SAVE_KEY = 'steel-tide.campaign';

const store = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage);

export function saveCampaign(s: CampaignState): void {
  try {
    store()?.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    // storage full or blocked: the game keeps running without a save
  }
}

export function loadCampaign(): CampaignState | null {
  try {
    const raw = store()?.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as CampaignState;
    return s.version === 1 ? s : null;
  } catch {
    return null;
  }
}

export function hasSave(): boolean {
  return loadCampaign() !== null;
}

export function deleteSave(): void {
  store()?.removeItem(SAVE_KEY);
}

/** Player designs saved by the ship designer (shared contract: JSON array of ShipDesign). */
export function loadCustomDesigns(): ShipDesign[] {
  return loadDesigns();
}
