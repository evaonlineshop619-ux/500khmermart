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
    /^(https?:\/\/.+|data:(image\/(jpeg|jpg|png|webp|gif)|video\/(mp4|webm|quicktime|ogg));base64,[A-Za-z0-9+/=]+|\/assets\/.+|\/src\/assets\/.+|blob:.+)$/,
  HIDDEN_BUILTINS_MAX: 20,
} as const;

export function isVideoSrc(src?: string, mediaType?: 'image' | 'video'): boolean {
  if (mediaType === 'video') return true;
  if (mediaType === 'image') return false;
  if (!src) return false;
  if (src.startsWith('data:video/')) return true;
  const clean = src.split('?')[0].split('#')[0].toLowerCase();
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.m4v') ||
    clean.endsWith('.ogg') ||
    clean.endsWith('.ogv') ||
    clean.endsWith('.mkv')
  );
}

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
  mediaType?: 'image' | 'video';
  repeatCount?: number;
  isNew?: boolean;
}

export const MAX_REPEAT_PER_ROUND = 10;

export function clampRepeatCount(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.max(1, Math.min(MAX_REPEAT_PER_ROUND, Math.round(num)));
}

export type PlaqueColorTheme = 'navy' | 'yellow' | 'dark' | 'light';

export type SoundIntervalMinutes = 5 | 10 | 15 | 20 | 30;

export type BackgroundSoundId =
  | 'store_voice'
  | 'soft_chime'
  | 'crystal_ding'
  | 'golden_arpeggio'
  | 'custom';

export const DEFAULT_PROMO_SOUND_URL =
  'https://pub-c204c682f57040d0b52c9db77c369c2a.r2.dev/public/slide-1798272781678-a4dadb45118f.mp3';
export const DEFAULT_PROMO_SOUND_STORAGE_PATH =
  'r2:public/slide-1798272781678-a4dadb45118f.mp3';
export const DEFAULT_PROMO_VIDEO_URL =
  'https://tzucpzuvqegwozfozsdw.supabase.co/storage/v1/object/public/album-photos/public/promo-tv-1798640879120.mp4';
export const DEFAULT_PROMO_VIDEO_STORAGE_PATH =
  'public/promo-tv-1798640879120.mp4';
export const DEFAULT_PROMO_VIDEO_FALLBACK_URL =
  'https://pub-c204c682f57040d0b52c9db77c369c2a.r2.dev/public/slide-1798640879435-514618964b4a.mp4';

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
  soundIntervalMinutes: SoundIntervalMinutes;
  backgroundSoundId: BackgroundSoundId;
  backgroundSoundVolume: number;
  customSoundName: string;
  customSoundUrl?: string;
  customSoundStoragePath?: string;
  soundPopupImageUrl?: string;
  soundPopupImageStoragePath?: string;
  soundPopupImageName?: string;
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
  soundIntervalMinutes: 5,
  backgroundSoundId: 'custom',
  backgroundSoundVolume: 1,
  customSoundName: 'Promotion Mon - Fri.mp3',
  customSoundUrl: DEFAULT_PROMO_SOUND_URL,
  customSoundStoragePath: DEFAULT_PROMO_SOUND_STORAGE_PATH,
  soundPopupImageUrl: DEFAULT_PROMO_VIDEO_URL,
  soundPopupImageStoragePath: DEFAULT_PROMO_VIDEO_STORAGE_PATH,
  soundPopupImageName: 'tuesday-luck-16x9-final.mp4',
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

export function buildRoundDeck(
  slides: SlideItem[],
  shuffleOrder: boolean,
  firstIndex?: number
): number[] {
  const n = slides.length;
  if (n <= 0) return [];
  if (n === 1) return [0];

  const hasRepeats = slides.some((s) => clampRepeatCount(s.repeatCount) > 1);
  if (!hasRepeats) {
    if (shuffleOrder) {
      return createShuffledDeck(n, firstIndex);
    }
    const start =
      firstIndex !== undefined && firstIndex >= 0 && firstIndex < n ? firstIndex : 0;
    return Array.from({ length: n }, (_, offset) => (start + offset) % n);
  }

  const entries: { idx: number; pos: number }[] = [];
  for (let i = 0; i < n; i += 1) {
    const count = clampRepeatCount(slides[i].repeatCount);
    const phase = shuffleOrder ? Math.random() : (i + 0.5) / n;
    for (let k = 0; k < count; k += 1) {
      const jitter = shuffleOrder ? (Math.random() - 0.5) * (0.25 / count) : 0;
      const basePos = shuffleOrder ? ((k + phase) / count) % 1 : (k + phase) / count;
      entries.push({ idx: i, pos: basePos + jitter });
    }
  }

  entries.sort((a, b) => a.pos - b.pos);
  const deck = entries.map((e) => e.idx);

  // Reduce back-to-back duplicate slides within the round
  for (let i = 1; i < deck.length; i += 1) {
    if (deck[i] === deck[i - 1]) {
      for (let j = 0; j < deck.length; j += 1) {
        if (j === i || j === i - 1) continue;
        const candidate = deck[j];
        const prevOk = candidate !== deck[i - 1];
        const nextOk = i + 1 >= deck.length || candidate !== deck[i + 1];
        const targetPrevOk = j === 0 || deck[i] !== deck[j - 1];
        const targetNextOk = j + 1 >= deck.length || deck[i] !== deck[j + 1];
        if (prevOk && nextOk && targetPrevOk && targetNextOk) {
          [deck[i], deck[j]] = [deck[j], deck[i]];
          break;
        }
      }
    }
  }

  if (
    firstIndex !== undefined &&
    firstIndex >= 0 &&
    firstIndex < n &&
    deck[0] !== firstIndex
  ) {
    const pos = deck.indexOf(firstIndex);
    if (pos > 0) {
      deck.splice(pos, 1);
      deck.unshift(firstIndex);
    }
    if (deck.length > 2 && deck[0] === deck[1]) {
      const swapIdx = deck.findIndex((val, idx) => idx > 1 && val !== deck[0]);
      if (swapIdx > 1) {
        [deck[1], deck[swapIdx]] = [deck[swapIdx], deck[1]];
      }
    }
  }

  return deck;
}

export const COLLECTION_FILTERS: { id: CollectionCategory; label: string }[] = [
  { id: 'all', label: 'All Collections' },
  { id: 'campaigns', label: 'Studio Campaigns' },
  { id: 'architecture', label: 'Art & Architecture' },
  { id: 'botanical', label: 'Botanical Studies' },
];

export const SLIDES: SlideItem[] = [];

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
