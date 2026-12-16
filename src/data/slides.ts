export type CollectionCategory = 'all' | 'campaigns' | 'architecture' | 'botanical';

export type TransitionStyle =
  | 'Crossfade'
  | 'Gentle Pan & Zoom'
  | 'Slide Push'
  | 'Instant Cut';

export type SlideIntervalSeconds = 5 | 8 | 12 | 20 | 30;
export type TransitionSpeedMs = 300 | 600 | 1000;

export type ScreenView = 'browser' | 'playback' | 'settings';

export interface SlideItem {
  id: string;
  category: Exclude<CollectionCategory, 'all'>;
  collectionLabel: string;
  cardTitle: string;
  title: string;
  cardLocation: string;
  location: string;
  src: string;
  isCustom?: boolean;
}

export interface SlideshowSettings {
  transitionStyle: TransitionStyle;
  intervalSeconds: SlideIntervalSeconds;
  speedMs: TransitionSpeedMs;
  fitPhoto: boolean;
  continuousLoop: boolean;
  autoHideControls: boolean;
  showPlaque: boolean;
}

export const DEFAULT_SETTINGS: SlideshowSettings = {
  transitionStyle: 'Crossfade',
  intervalSeconds: 12,
  speedMs: 600,
  fitPhoto: true,
  continuousLoop: true,
  autoHideControls: true,
  showPlaque: true,
};

export const COLLECTION_FILTERS: { id: CollectionCategory; label: string }[] = [
  { id: 'all', label: 'All Collections' },
  { id: 'campaigns', label: 'Studio Campaigns' },
  { id: 'architecture', label: 'Art & Architecture' },
  { id: 'botanical', label: 'Botanical Studies' },
];

export const SLIDES: SlideItem[] = [
  {
    id: 'sadoer-wine-red',
    category: 'campaigns',
    collectionLabel: 'Studio Campaigns',
    cardTitle: 'Sadoer Wine Red Campaign',
    title: 'Sadoer Wine Red Hair Care Campaign',
    cardLocation: 'Seoul Flagship Studio',
    location: 'Seoul Flagship Studio',
    src: 'https://lh3.googleusercontent.com/aida/ALJJyrD9eywCfQozBzH-xMbg__lARTGxtmS9CjuRNxkoSPRlsItyC_h9SiNkSkxbAxwqskZ8r6Nbr29j6H0NgBg3FsLBSHXOWbKUprf3ID3Qmip8cRWEKfxkU6fFIvXjzUDWenrYVuwsLbHM7YXItR1AZmII5ojFZnonXB-Bfg53pspDNweKsyHQtux-VkwTqod5sjRUt8bzGxWHGrK19OhJsdyirldnZyKny5qZArT2RlB82PyP3bt1ukPA6Q=s0',
  },
  {
    id: 'sadoer-purple-mint',
    category: 'campaigns',
    collectionLabel: 'Studio Campaigns',
    cardTitle: 'Sadoer Purple Grass Mint',
    title: 'Sadoer Purple Grass Mint Relief',
    cardLocation: 'Botanical Lobby Display',
    location: 'Botanical Lobby Display',
    src: 'https://lh3.googleusercontent.com/aida/ALJJyrBs6TCxGwC61OzdLs03QwgiBfJ574tmCvnvyKfKIihPp6usEijeVz3T5C51tC9RStlcUeUCKyLtiAPjiru4tkqoxWMCXdvxs4bvJc62HzL9pSOrAj2ZUUz1XaSax7HRQggiuYIkQvBgIsne9K6z1V6Nss53BK5MiQbiMa4UJGt4HJSW-NoRiji1xOS-y2DxIh81-Rvc-M9owhFmgxVYrtrw4ekxxT6ART0ZZe_K0BO9ZYTLZ1j7JSgK=s0',
  },
  {
    id: 'travertine-light',
    category: 'architecture',
    collectionLabel: 'Art & Architecture',
    cardTitle: 'Travertine Light Study',
    title: 'Travertine Light & Bronze Study',
    cardLocation: 'Kunsthalle Zurich',
    location: 'Kunsthalle Gallery, Zurich',
    src: 'https://lh3.googleusercontent.com/aida/ALJJyrAovm_-f-NxWwVJngjz1axMxJX8RDER8L63L-BvmPRbxjYIrbXRahWsNtsGbQ5IwGVKEhcIHeZZ_ZzGOYlPkiMhfmNSJbn9uNQU_DA5w8OtOo9Mmw1bPCjresUY_SwNdMbukXo6v5tOViTjoI8bY4PDfSGEDtQjIZZtRwnFPG1-3BjQxnShR3q1VywXsWh0SkSXozM-zw7QorBmBU4xs2y7v8Ge9mYsHdKMSdoa2qHK98ttd6y_Wg2ozo6KyTAfa0KeIpv4F5s=s0',
  },
  {
    id: 'botanical-slate',
    category: 'botanical',
    collectionLabel: 'Botanical Studies',
    cardTitle: 'Botanical Slate Apothecary',
    title: 'Eucalyptus & Slate Apothecary',
    cardLocation: 'Atelier Copenhagen',
    location: 'Atelier North Wing, Copenhagen',
    src: 'https://lh3.googleusercontent.com/aida/ALJJyrAVTOHrCh5kNboZkYMIzgRkqknHwLVQL-7i9jPqGHz1fTu6PWBZSWM88hnaNnDAw2oP4o9cEdlk_5MAlSKz2y20MBCsweWS3AItZuucIOcwq7GXPoZTYHctAnGM3ofzCY54nHjgs4s76iYS0IoVDAZelC3UVimVhkZQBpvlECUAEMHD6NSbFHODA9cg8NkG8G8rrwhJMcgGmbN5Weal09_foA_2NiJXH_jdE21B8NS5yRt1KU_ltqNJSIgpwE6mlA=s0',
  },
  {
    id: 'terracotta-obsidian',
    category: 'architecture',
    collectionLabel: 'Art & Architecture',
    cardTitle: 'Terracotta & Obsidian Vessels',
    title: 'Terracotta & Obsidian Vessels',
    cardLocation: 'Design Pavilion, Milan',
    location: 'Design Pavilion, Milan',
    src: 'https://lh3.googleusercontent.com/aida/ALJJyrBytvKZGzWeBTP6YO3qnsSO8igKt-euo1cFZli7IZEfPHhWwEdSsQeL_kDh-dVVuMEIVrQBpnviw0XfpDu5pFAyVA7y35eaQPPuOYRhWgzeBVYil8Z_jMeQuBHbEgPi3UvyslFNXjomSViQZC8qXv9iLxIs5WqHGXe3dTyFAL5N0dhWdGSkrDIvSl7PVUlt2O0GAkFHKfrECJm9JIN7JfB3ikYwyS7fQKePYPeAdNxfTapDhQ1pb1EmohkHicpONFU=s0',
  },
  {
    id: 'maple-pavilion',
    category: 'architecture',
    collectionLabel: 'Art & Architecture',
    cardTitle: 'Maple Pavilion at Twilight',
    title: 'Maple Pavilion at Twilight',
    cardLocation: 'Higashiyama, Kyoto',
    location: 'Higashiyama Ward, Kyoto',
    src: 'https://lh3.googleusercontent.com/aida/ALJJyrBqqNbGpbVgZIe5G-Y-p9e7TloxDdq4F9gvyep3ZQ9hAuQnZ45laLiaSMRmYg5P1S7eEsoE8tLaRARBfLoXkpQxcRUu9VIwhoQoB-b4VEopffP-_AmFRmoLUJAFq5Zt1d30yIeJ0md4XbPy_QwxHwpP21GKlz3-HjptcPbk40b7pzZIGulPNi6Li2XDpScQjgdOiSLRu_u3x20SWdKAy_MdYmFoPrs0xmsD1na96VMG0zwnYAxYARmUvKIoFNZ7=s0',
  },
];

const SETTINGS_STORAGE_KEY = 'atelier_frame_settings_v1';

export function loadSavedSettings(): SlideshowSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SlideshowSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: SlideshowSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
