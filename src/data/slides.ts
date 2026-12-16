import sadoerWineRedImg from '../assets/images/sadoer_wine_red_1797420735061.jpg';
import sadoerPurpleMintImg from '../assets/images/sadoer_purple_mint_1797420735729.jpg';
import travertineLightImg from '../assets/images/travertine_light_1797420733740.jpg';
import botanicalSlateImg from '../assets/images/botanical_slate_1797420736958.jpg';
import terracottaObsidianImg from '../assets/images/terracotta_obsidian_1797420736425.jpg';
import maplePavilionImg from '../assets/images/maple_pavilion_1797420735282.jpg';

export type CollectionCategory = 'all' | 'campaigns' | 'architecture' | 'botanical';

export type TransitionStyle =
  | 'Crossfade'
  | 'Gentle Pan & Zoom'
  | 'Slide Push'
  | 'Instant Cut';

export type SlideIntervalSeconds = 5 | 8 | 12 | 20 | 30;
export type TransitionSpeedMs = 300 | 600 | 1000;

export type ScreenView = 'browser' | 'playback' | 'settings';

export const SLIDE_CONSTRAINTS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  TITLE_MAX: 140,
  LOCATION_MAX: 120,
  COLLECTION_LABEL_MAX: 60,
  SRC_MAX: 920000,
  SRC_PATTERN:
    /^(https?:\/\/.+|data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+|\/assets\/.+|\/src\/assets\/.+)$/,
  HIDDEN_BUILTINS_MAX: 20,
} as const;

export interface SlideItem {
  id: string;
  category: Exclude<CollectionCategory, 'all'>;
  collectionLabel: string;
  cardTitle: string;
  title: string;
  cardLocation: string;
  location: string;
  src: string;
  storagePath?: string;
  isCustom?: boolean;
  ownerId?: string;
  visibility?: 'public' | 'private';
  createdAtMs?: number;
  source?: 'builtin' | 'cloud' | 'local';
}

export type PlaqueColorTheme = 'navy' | 'yellow' | 'dark' | 'light';

export interface SlideshowSettings {
  transitionStyle: TransitionStyle;
  intervalSeconds: SlideIntervalSeconds;
  speedMs: TransitionSpeedMs;
  fitPhoto: boolean;
  continuousLoop: boolean;
  autoHideControls: boolean;
  showPlaque: boolean;
  shuffleOrder: boolean;
  plaqueTheme: PlaqueColorTheme;
}

export const DEFAULT_SETTINGS: SlideshowSettings = {
  transitionStyle: 'Crossfade',
  intervalSeconds: 12,
  speedMs: 600,
  fitPhoto: true,
  continuousLoop: true,
  autoHideControls: true,
  showPlaque: true,
  shuffleOrder: true,
  plaqueTheme: 'navy',
};

export function createShuffledDeck(length: number, firstIndex?: number): number[] {
  if (length <= 0) return [];
  const indices = Array.from({ length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  if (
    firstIndex !== undefined &&
    firstIndex >= 0 &&
    firstIndex < length &&
    indices[0] !== firstIndex
  ) {
    const pos = indices.indexOf(firstIndex);
    if (pos > 0) {
      [indices[0], indices[pos]] = [indices[pos], indices[0]];
    }
  }
  return indices;
}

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
    src: sadoerWineRedImg,
    source: 'builtin',
  },
  {
    id: 'sadoer-purple-mint',
    category: 'campaigns',
    collectionLabel: 'Studio Campaigns',
    cardTitle: 'Sadoer Purple Grass Mint',
    title: 'Sadoer Purple Grass Mint Relief',
    cardLocation: 'Botanical Lobby Display',
    location: 'Botanical Lobby Display',
    src: sadoerPurpleMintImg,
    source: 'builtin',
  },
  {
    id: 'travertine-light',
    category: 'architecture',
    collectionLabel: 'Art & Architecture',
    cardTitle: 'Travertine Light Study',
    title: 'Travertine Light & Bronze Study',
    cardLocation: 'Kunsthalle Zurich',
    location: 'Kunsthalle Gallery, Zurich',
    src: travertineLightImg,
    source: 'builtin',
  },
  {
    id: 'botanical-slate',
    category: 'botanical',
    collectionLabel: 'Botanical Studies',
    cardTitle: 'Botanical Slate Apothecary',
    title: 'Eucalyptus & Slate Apothecary',
    cardLocation: 'Atelier Copenhagen',
    location: 'Atelier North Wing, Copenhagen',
    src: botanicalSlateImg,
    source: 'builtin',
  },
  {
    id: 'terracotta-obsidian',
    category: 'architecture',
    collectionLabel: 'Art & Architecture',
    cardTitle: 'Terracotta & Obsidian Vessels',
    title: 'Terracotta & Obsidian Vessels',
    cardLocation: 'Design Pavilion, Milan',
    location: 'Design Pavilion, Milan',
    src: terracottaObsidianImg,
    source: 'builtin',
  },
  {
    id: 'maple-pavilion',
    category: 'architecture',
    collectionLabel: 'Art & Architecture',
    cardTitle: 'Maple Pavilion at Twilight',
    title: 'Maple Pavilion at Twilight',
    cardLocation: 'Higashiyama, Kyoto',
    location: 'Higashiyama Ward, Kyoto',
    src: maplePavilionImg,
    source: 'builtin',
  },
];

export function clampNonEmpty(value: string, fallback: string, maxLen: number): string {
  const trimmed = value.trim();
  const base = trimmed.length > 0 ? trimmed : fallback;
  return base.slice(0, maxLen);
}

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
