import React, { useEffect, useRef, useState } from 'react';
import {
  BackgroundSoundId,
  isVideoSrc,
  PlaqueColorTheme,
  SlideIntervalSeconds,
  SlideItem,
  SlideshowSettings,
  SoundIntervalMinutes,
  TransitionSpeedMs,
  TransitionStyle,
} from '../data/slides';
import { SlideImage } from './SlideImage';
import {
  BACKGROUND_SOUND_OPTIONS,
  playBackgroundSound,
  stopBackgroundSound,
} from '../utils/audio';
import {
  clearCustomSound,
  loadCustomSound,
  validateCustomSoundFile,
} from '../utils/soundStore';
import {
  deleteSharedAudioFile,
  uploadSharedAudioFile,
  uploadSharedSoundImage,
} from '../data/supabaseSlides';

interface TransitionSettingsProps {
  slides: SlideItem[];
  activeSlidesCount: number;
  settings: SlideshowSettings;
  onUpdateSettings: (patch: Partial<SlideshowSettings>) => void;
  onBackToPlayback: () => void;
  onSaveAndResume: () => void;
  onOpenBrowser: () => void;
}

const TRANSITION_OPTIONS: {
  id: TransitionStyle;
  icon: string;
  description: string;
}[] = [
  {
    id: 'Crossfade',
    icon: 'blur_on',
    description: 'Smooth opacity dissolve between frames',
  },
  {
    id: 'Gentle Pan & Zoom',
    icon: 'zoom_in',
    description: 'Subtle gallery drift across 16:9 photos',
  },
  {
    id: 'Slide Push',
    icon: 'swipe',
    description: 'Crisp horizontal widescreen glide',
  },
  {
    id: 'Instant Cut',
    icon: 'bolt',
    description: 'Zero-delay museum frame swap',
  },
];

const INTERVAL_OPTIONS: SlideIntervalSeconds[] = [5, 8, 12, 20, 30];
const SOUND_INTERVAL_OPTIONS: SoundIntervalMinutes[] = [5, 10, 15, 20, 30];

const SPEED_OPTIONS: { value: TransitionSpeedMs; label: string }[] = [
  { value: 300, label: 'Fast · 300ms' },
  { value: 600, label: 'Balanced · 600ms' },
  { value: 1000, label: 'Slow · 1000ms' },
];

const PLAQUE_THEME_OPTIONS: {
  id: PlaqueColorTheme;
  label: string;
  swatchClass: string;
}[] = [
  { id: 'navy', label: 'Navy & Gold', swatchClass: 'bg-[#032A7A] border-[#FEAE01]' },
  { id: 'yellow', label: 'Gold & Navy', swatchClass: 'bg-[#FEAE01] border-[#032A7A]' },
  { id: 'dark', label: 'Gallery Dark', swatchClass: 'bg-dark-surface-container border-dark-outline' },
  { id: 'light', label: 'Crisp White', swatchClass: 'bg-white border-black/30' },
];

export const TransitionSettings: React.FC<TransitionSettingsProps> = ({
  slides,
  activeSlidesCount,
  settings,
  onUpdateSettings,
  onBackToPlayback,
  onSaveAndResume,
  onOpenBrowser,
}) => {
  const previewPool = slides.slice(0, 3);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [prevPreviewIdx, setPrevPreviewIdx] = useState<number | null>(null);
  const [isAnimatingPreview, setIsAnimatingPreview] = useState(false);
  const timerRef = useRef<number | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const popupImageInputRef = useRef<HTMLInputElement | null>(null);
  const [isTestingSound, setIsTestingSound] = useState(false);
  const [isUploadingSound, setIsUploadingSound] = useState(false);
  const [isUploadingPopupImage, setIsUploadingPopupImage] = useState(false);
  const [customSoundError, setCustomSoundError] = useState('');
  const [customSoundFileName, setCustomSoundFileName] = useState(settings.customSoundName || '');

  useEffect(() => {
    if (settings.customSoundName) {
      setCustomSoundFileName(settings.customSoundName);
    }
  }, [settings.customSoundName]);

  useEffect(() => {
    if (settings.customSoundUrl || settings.customSoundName) return;
    let active = true;
    loadCustomSound().then((record) => {
      if (!active || !record?.name) return;
      setCustomSoundFileName(record.name);
    });
    return () => {
      active = false;
    };
  }, [settings.customSoundUrl, settings.customSoundName]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      stopBackgroundSound();
    };
  }, []);

  const activeSoundId: BackgroundSoundId = settings.backgroundSoundId || 'custom';
  const activeSoundVolume =
    typeof settings.backgroundSoundVolume === 'number' ? settings.backgroundSoundVolume : 1;
  const popupMediaUrl = settings.soundPopupImageUrl || '';
  const isPopupVideo = Boolean(popupMediaUrl && isVideoSrc(popupMediaUrl));
  const testVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (testVideoRef.current) {
      testVideoRef.current.volume = Math.max(0, Math.min(1, activeSoundVolume));
    }
  }, [activeSoundVolume, isTestingSound]);

  const handleToggleTestSound = async () => {
    if (isTestingSound) {
      stopBackgroundSound();
      if (testVideoRef.current) {
        testVideoRef.current.pause();
      }
      setIsTestingSound(false);
      return;
    }
    setCustomSoundError('');
    if (isPopupVideo) {
      stopBackgroundSound();
      setIsTestingSound(true);
      return;
    }
    setIsTestingSound(true);
    const started = await playBackgroundSound({
      soundId: activeSoundId,
      volume: activeSoundVolume,
      customUrl: settings.customSoundUrl,
      onEnded: () => setIsTestingSound(false),
    });
    if (!started) {
      setIsTestingSound(false);
    }
  };

  const handleCustomAudioPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationError = validateCustomSoundFile(file);
    if (validationError) {
      setCustomSoundError(validationError);
      return;
    }

    try {
      setCustomSoundError('');
      setIsUploadingSound(true);
      const prevStoragePath = settings.customSoundStoragePath;
      const uploaded = await uploadSharedAudioFile(file);
      if (prevStoragePath && prevStoragePath !== uploaded.storagePath) {
        await deleteSharedAudioFile(prevStoragePath).catch(() => {});
      }
      setCustomSoundFileName(file.name);
      onUpdateSettings({
        backgroundSoundId: 'custom',
        customSoundName: file.name,
        customSoundUrl: uploaded.url,
        customSoundStoragePath: uploaded.storagePath,
      });
      setIsTestingSound(true);
      const started = await playBackgroundSound({
        soundId: 'custom',
        volume: activeSoundVolume,
        customUrl: uploaded.url,
        onEnded: () => setIsTestingSound(false),
      });
      if (!started) setIsTestingSound(false);
    } catch (err) {
      setCustomSoundError(
        err instanceof Error ? err.message : 'Could not upload this audio file. Please try again.'
      );
    } finally {
      setIsUploadingSound(false);
    }
  };

  const handleRemoveCustomAudio = async () => {
    stopBackgroundSound();
    setIsTestingSound(false);
    setCustomSoundError('');
    const prevStoragePath = settings.customSoundStoragePath;
    await clearCustomSound();
    if (prevStoragePath) {
      await deleteSharedAudioFile(prevStoragePath).catch(() => {});
    }
    setCustomSoundFileName('');
    onUpdateSettings({
      customSoundName: '',
      customSoundUrl: '',
      customSoundStoragePath: '',
      backgroundSoundId: activeSoundId === 'custom' ? 'store_voice' : activeSoundId,
    });
  };

  const handlePopupImagePick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const isImage = file.type.startsWith('image/');
    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);

    if (!isImage && !isVideo) {
      setCustomSoundError('Please choose a valid video (MP4, WebM, MOV) or image file.');
      return;
    }

    try {
      setCustomSoundError('');
      setIsUploadingPopupImage(true);
      const prevStoragePath = settings.soundPopupImageStoragePath;
      const uploaded = await uploadSharedSoundImage(file);
      if (prevStoragePath && prevStoragePath !== uploaded.storagePath) {
        await deleteSharedAudioFile(prevStoragePath).catch(() => {});
      }
      onUpdateSettings({
        soundPopupImageUrl: uploaded.url,
        soundPopupImageStoragePath: uploaded.storagePath,
        soundPopupImageName: file.name,
      });
    } catch (err) {
      setCustomSoundError(
        err instanceof Error ? err.message : 'Could not upload popup media. Please try again.'
      );
    } finally {
      setIsUploadingPopupImage(false);
    }
  };

  const handleRemovePopupImage = async () => {
    setCustomSoundError('');
    const prevStoragePath = settings.soundPopupImageStoragePath;
    if (prevStoragePath) {
      await deleteSharedAudioFile(prevStoragePath).catch(() => {});
    }
    onUpdateSettings({
      soundPopupImageUrl: '',
      soundPopupImageStoragePath: '',
      soundPopupImageName: '',
    });
  };

  const triggerPreviewTest = () => {
    if (previewPool.length === 0) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);

    const nextIdx = (previewIdx + 1) % previewPool.length;
    if (settings.transitionStyle === 'Instant Cut') {
      setPrevPreviewIdx(null);
      setIsAnimatingPreview(false);
      setPreviewIdx(nextIdx);
      return;
    }

    setPrevPreviewIdx(previewIdx);
    setPreviewIdx(nextIdx);
    setIsAnimatingPreview(true);
    timerRef.current = window.setTimeout(() => {
      setIsAnimatingPreview(false);
      setPrevPreviewIdx(null);
    }, settings.speedMs);
  };

  const previewSlide = previewPool[previewIdx] || slides[0] || null;
  const outgoingPreviewSlide = prevPreviewIdx !== null ? previewPool[prevPreviewIdx] : null;
  const fitClass = settings.fitPhoto ? 'object-contain' : 'object-cover';

  const behaviorToggles: {
    key: keyof Pick<
      SlideshowSettings,
      'fitPhoto' | 'continuousLoop' | 'autoHideControls' | 'showPlaque' | 'shuffleOrder'
    >;
    label: string;
    value: boolean;
  }[] = [
    {
      key: 'shuffleOrder',
      label: 'Shuffle photo slides',
      value: settings.shuffleOrder,
    },
    {
      key: 'fitPhoto',
      label: 'Fit photo without cropping',
      value: settings.fitPhoto,
    },
    {
      key: 'continuousLoop',
      label: 'Continuous lobby loop',
      value: settings.continuousLoop,
    },
    {
      key: 'autoHideControls',
      label: 'Auto-hide controls on idle',
      value: settings.autoHideControls,
    },
    {
      key: 'showPlaque',
      label: 'Show title & location plaque',
      value: settings.showPlaque,
    },
  ];

  return (
    <div className="min-h-screen w-full bg-dark-surface px-6 md:px-tv-safe py-gutter-xl flex flex-col justify-between gap-gutter-lg">
      {/* Top TV Header */}
      <header className="flex flex-wrap items-center justify-between gap-gutter-lg shrink-0">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <button
            type="button"
            onClick={onBackToPlayback}
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Playback</span>
          </button>
          <div className="flex flex-col">
            <h1 className="font-headline text-headline-md text-dark-on-surface">
              Transition Settings
            </h1>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Configure 16:9 slide pacing, motion style, and display behavior
            </p>
          </div>
        </div>

        <div className="flex items-center gap-gutter-md shrink-0">
          <span className="shrink-0 font-mono text-mono-md text-dark-secondary px-3 py-1.5 rounded-full bg-dark-surface-container border border-dark-outline-variant tabular-nums whitespace-nowrap">
            16:9 · TV NATIVE
          </span>
          <button
            type="button"
            onClick={onSaveAndResume}
            className="shrink-0 inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary hover:text-dark-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              check
            </span>
            <span>Save &amp; Resume</span>
          </button>
        </div>
      </header>

      {/* Main 12-Column Settings Grid */}
      <main className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl flex-1 items-start">
        {/* Left 7 Columns: Transition Style, Timing & Display Toggles */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          {/* Section 1: Transition Style */}
          <section className="flex flex-col gap-gutter-md p-6 rounded-sm bg-dark-surface-container-low border border-dark-outline-variant">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-lg text-dark-on-surface">Transition Style</h2>
              <span className="font-mono text-mono-md text-dark-secondary">4 PRESETS</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {TRANSITION_OPTIONS.map((option) => {
                const active = settings.transitionStyle === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ transitionStyle: option.id })}
                    className={`text-left p-4 rounded-sm bg-dark-surface-container flex items-start gap-gutter-md transition-colors duration-focus-snap ease-focus-snap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer ${
                      active
                        ? 'border-2 border-dark-primary'
                        : 'border border-dark-outline-variant hover:border-dark-primary'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-title-lg shrink-0 ${
                        active ? 'text-dark-secondary' : 'text-dark-on-surface-variant'
                      }`}
                      aria-hidden="true"
                    >
                      {option.icon}
                    </span>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-dark-on-surface">
                        {option.id}
                      </span>
                      <span className="font-body text-body-md text-dark-on-surface-variant">
                        {option.description}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: Slide Interval & Transition Speed */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg p-6 rounded-sm bg-dark-surface-container-low border border-dark-outline-variant">
            <div className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-dark-on-surface">Slide Interval</h2>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                {INTERVAL_OPTIONS.map((sec) => {
                  const active = settings.intervalSeconds === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ intervalSeconds: sec })}
                      className={`shrink-0 px-4 py-2 rounded-full bg-dark-surface-container-high text-dark-on-surface font-mono text-mono-md tabular-nums transition-colors duration-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer ${
                        active
                          ? 'border-2 border-dark-primary'
                          : 'border border-dark-outline-variant'
                      }`}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-dark-on-surface">Transition Speed</h2>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                {SPEED_OPTIONS.map((opt) => {
                  const active = settings.speedMs === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ speedMs: opt.value })}
                      className={`shrink-0 px-4 py-2 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-sm transition-colors duration-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-2 border-dark-primary'
                          : 'border border-dark-outline-variant'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 3: Display & Loop Behavior */}
          <section className="flex flex-col gap-gutter-sm p-6 rounded-sm bg-dark-surface-container-low border border-dark-outline-variant">
            <h2 className="font-title text-title-lg text-dark-on-surface mb-1">
              Display &amp; Loop Behavior
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {behaviorToggles.map((toggle) => (
                <button
                  key={toggle.key}
                  type="button"
                  aria-pressed={toggle.value}
                  onClick={() => onUpdateSettings({ [toggle.key]: !toggle.value })}
                  className="flex items-center justify-between gap-gutter-md p-3.5 rounded-sm bg-dark-surface-container border border-dark-outline-variant hover:border-dark-primary transition-colors duration-focus-snap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary text-left cursor-pointer"
                >
                  <span className="font-body text-body-md text-dark-on-surface">
                    {toggle.label}
                  </span>
                  <span
                    className={`font-mono text-mono-md shrink-0 ${
                      toggle.value ? 'text-dark-tertiary' : 'text-dark-on-surface-variant'
                    }`}
                  >
                    {toggle.value ? 'ON' : 'OFF'}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-dark-outline-variant mt-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-title text-title-md text-dark-on-surface">
                  Background Sound
                </span>
                <span className="font-mono text-label-sm text-dark-secondary tabular-nums">
                  Every {settings.soundIntervalMinutes || 5} min
                </span>
              </div>

              <div className="flex flex-col gap-3.5 p-3.5 rounded-sm bg-dark-surface-container border border-dark-outline-variant">
                {/* Sound Picker Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  {BACKGROUND_SOUND_OPTIONS.map((option) => {
                    const active = activeSoundId === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={active}
                        title={option.description}
                        onClick={() => {
                          stopBackgroundSound();
                          setIsTestingSound(false);
                          setCustomSoundError('');
                          onUpdateSettings({ backgroundSoundId: option.id });
                          if (option.id === 'custom' && !customSoundFileName) {
                            audioInputRef.current?.click();
                          }
                        }}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-sm transition-colors duration-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer ${
                          active
                            ? 'border-2 border-dark-primary font-semibold'
                            : 'border border-dark-outline-variant'
                        }`}
                      >
                        <span
                          className="material-symbols-outlined text-body-md text-dark-secondary"
                          aria-hidden="true"
                        >
                          {option.icon}
                        </span>
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Audio Upload Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dark-outline-variant/60">
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
                    onChange={handleCustomAudioPick}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={isUploadingSound}
                      onClick={() => audioInputRef.current?.click()}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-dark-primary font-label text-label-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        {isUploadingSound ? 'progress_activity' : 'upload'}
                      </span>
                      <span>
                        {isUploadingSound
                          ? 'Uploading...'
                          : customSoundFileName
                          ? 'Change Audio'
                          : 'Upload Audio'}
                      </span>
                    </button>
                    {customSoundFileName ? (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-label-sm text-dark-on-surface-variant truncate max-w-[200px]">
                          {customSoundFileName}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove custom audio"
                          title="Remove custom audio"
                          onClick={handleRemoveCustomAudio}
                          className="shrink-0 inline-flex items-center justify-center w-6 h-6 rounded-full text-dark-on-surface-variant hover:text-dark-error hover:bg-dark-surface-container-highest transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </div>
                    ) : (
                      <span className="font-body text-label-sm text-dark-on-surface-variant">
                        MP3, WAV, M4A, OGG (max 20 MB)
                      </span>
                    )}
                  </div>
                </div>

                {customSoundError && (
                  <p className="font-body text-label-sm text-dark-error">{customSoundError}</p>
                )}

                {/* Volume Slider */}
                <label className="flex items-center gap-2.5 pt-2 border-t border-dark-outline-variant/60">
                  <span
                    className="material-symbols-outlined text-body-md text-dark-on-surface-variant"
                    aria-hidden="true"
                  >
                    {activeSoundVolume <= 0 ? 'volume_off' : activeSoundVolume < 0.5 ? 'volume_down' : 'volume_up'}
                  </span>
                  <span className="font-label text-label-sm text-dark-on-surface-variant shrink-0">
                    Volume
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(activeSoundVolume * 100)}
                    aria-label="Background sound volume"
                    onChange={(e) => {
                      const vol = Number(e.target.value) / 100;
                      onUpdateSettings({ backgroundSoundVolume: vol });
                    }}
                    className="flex-1 accent-dark-primary cursor-pointer"
                  />
                  <span className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums w-11 text-right">
                    {Math.round(activeSoundVolume * 100)}%
                  </span>
                </label>

                {/* Popup Video or Image Shown On Schedule */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dark-outline-variant/60">
                  <input
                    ref={popupImageInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
                    onChange={handlePopupImagePick}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {popupMediaUrl ? (
                      isPopupVideo ? (
                        <div className="relative w-16 h-12 rounded-xs overflow-hidden border border-dark-primary/70 shrink-0 bg-dark-surface-container-lowest">
                          <video
                            src={popupMediaUrl}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                            <span
                              className="material-symbols-outlined text-title-md text-white drop-shadow"
                              aria-hidden="true"
                            >
                              play_circle
                            </span>
                          </span>
                        </div>
                      ) : (
                        <img
                          src={popupMediaUrl}
                          alt="Sound popup preview"
                          className="w-12 h-12 rounded-xs object-cover border border-dark-outline-variant shrink-0 bg-dark-surface-container-lowest"
                        />
                      )
                    ) : (
                      <div className="w-12 h-12 rounded-xs border border-dashed border-dark-outline-variant shrink-0 flex items-center justify-center text-dark-on-surface-variant bg-dark-surface-container-high/50">
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          video_library
                        </span>
                      </div>
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className="font-label text-label-sm text-dark-on-surface">
                        {isPopupVideo
                          ? 'Promo Video (uses video audio)'
                          : 'Promo Video / Image (with sound)'}
                      </span>
                      <span className="font-mono text-label-sm text-dark-on-surface-variant truncate max-w-[220px]">
                        {settings.soundPopupImageName || 'No video or image selected'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isUploadingPopupImage}
                      onClick={() => popupImageInputRef.current?.click()}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-dark-primary font-label text-label-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        {isUploadingPopupImage ? 'progress_activity' : 'video_call'}
                      </span>
                      <span>
                        {isUploadingPopupImage
                          ? 'Uploading...'
                          : popupMediaUrl
                          ? 'Change'
                          : 'Upload Video / Image'}
                      </span>
                    </button>
                    {popupMediaUrl && (
                      <button
                        type="button"
                        aria-label="Remove promo video or image"
                        title="Remove promo video or image"
                        onClick={handleRemovePopupImage}
                        className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full text-dark-on-surface-variant hover:text-dark-error hover:bg-dark-surface-container-highest transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Interval Selector + Test Sound Button */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-dark-outline-variant/60">
                  <div className="flex flex-wrap items-center gap-2">
                    {SOUND_INTERVAL_OPTIONS.map((mins) => {
                      const active = (settings.soundIntervalMinutes || 5) === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onUpdateSettings({ soundIntervalMinutes: mins })}
                          className={`shrink-0 px-3.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface font-mono text-mono-md tabular-nums transition-colors duration-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer ${
                            active
                              ? 'border-2 border-dark-primary font-bold'
                              : 'border border-dark-outline-variant'
                          }`}
                        >
                          {mins}mn
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleTestSound}
                    className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      {isTestingSound ? 'stop' : isPopupVideo ? 'smart_display' : 'volume_up'}
                    </span>
                    <span>
                      {isTestingSound
                        ? 'Stop Preview'
                        : isPopupVideo
                        ? 'Test Promo Video'
                        : 'Test Sound'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-dark-outline-variant mt-gutter-sm">
              <span className="font-title text-title-md text-dark-on-surface">
                Caption Plaque Color
              </span>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                {PLAQUE_THEME_OPTIONS.map((theme) => {
                  const active = (settings.plaqueTheme || 'navy') === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ plaqueTheme: theme.id })}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-sm transition-colors duration-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer ${
                        active
                          ? 'border-2 border-dark-primary'
                          : 'border border-dark-outline-variant'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full border ${theme.swatchClass}`}
                        aria-hidden="true"
                      />
                      <span>{theme.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Right 5 Columns: Live 16:9 Transition Preview */}
        <aside className="lg:col-span-5 flex flex-col gap-gutter-md p-6 rounded-sm bg-dark-surface-container-low border border-dark-outline-variant">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-title-lg text-dark-on-surface">Live 16:9 Preview</h2>
            <span className="font-mono text-mono-md text-dark-secondary tabular-nums">
              {settings.transitionStyle} · {settings.speedMs}ms
            </span>
          </div>

          <div className="aspect-video w-full rounded-xs bg-dark-surface-container-lowest border border-dark-outline-variant overflow-hidden relative flex items-center justify-center">
            {isAnimatingPreview && outgoingPreviewSlide && settings.transitionStyle === 'Slide Push' && (
              <div
                className="absolute inset-0 z-10 w-full h-full flex items-center justify-center pointer-events-none"
                style={{
                  animation: `slide-push-out-next ${settings.speedMs}ms ease-in-out forwards`,
                }}
              >
                <SlideImage
                  src={outgoingPreviewSlide.src}
                  mediaType={outgoingPreviewSlide.mediaType}
                  alt="Outgoing preview slide"
                  title={outgoingPreviewSlide.title}
                  location={outgoingPreviewSlide.location}
                  className={`w-full h-full ${fitClass} object-center`}
                />
              </div>
            )}
            {isAnimatingPreview && outgoingPreviewSlide && settings.transitionStyle !== 'Slide Push' && (
              <div
                className="absolute inset-0 z-10 w-full h-full flex items-center justify-center pointer-events-none opacity-100"
              >
                <SlideImage
                  src={outgoingPreviewSlide.src}
                  mediaType={outgoingPreviewSlide.mediaType}
                  alt="Outgoing preview slide"
                  title={outgoingPreviewSlide.title}
                  location={outgoingPreviewSlide.location}
                  className={`w-full h-full ${fitClass} object-center`}
                />
              </div>
            )}
            {previewSlide && (
              <div
                key={previewSlide.id}
                className="absolute inset-0 z-20 w-full h-full flex items-center justify-center"
                style={{
                  animation:
                    settings.transitionStyle === 'Slide Push' && isAnimatingPreview
                      ? `slide-push-in-next ${settings.speedMs}ms ease-in-out forwards`
                      : (settings.transitionStyle === 'Crossfade' || settings.transitionStyle === 'Gentle Pan & Zoom') && isAnimatingPreview
                      ? `slide-fade-in ${settings.speedMs}ms ease-in-out forwards`
                      : settings.transitionStyle === 'Gentle Pan & Zoom'
                      ? `gentle-pan-zoom ${settings.intervalSeconds}s ease-out forwards`
                      : undefined,
                }}
              >
                <SlideImage
                  src={previewSlide.src}
                  mediaType={previewSlide.mediaType}
                  alt="Live 16:9 transition preview"
                  title={previewSlide.title}
                  location={previewSlide.location}
                  className={`w-full h-full ${fitClass} object-center`}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-xs">
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-md text-dark-on-surface">
                Active Configuration
              </span>
              <span className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
                {settings.transitionStyle} · {settings.intervalSeconds}s · {settings.speedMs}ms ·{' '}
                {settings.fitPhoto ? 'Fit' : 'Fill'}
              </span>
            </div>

            <button
              type="button"
              onClick={triggerPreviewTest}
              className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-title-md text-dark-secondary"
                aria-hidden="true"
              >
                play_circle
              </span>
              <span>Test Transition</span>
            </button>
          </div>
        </aside>
      </main>

      {/* Bottom TV Navigation Hint */}
      <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-dark-outline-variant shrink-0">
        <button
          type="button"
          onClick={onOpenBrowser}
          className="inline-flex items-center gap-2 font-label text-label-lg text-dark-on-surface-variant hover:text-dark-on-surface transition-colors duration-focus-snap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary rounded-sm cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            grid_view
          </span>
          <span>Open TV Album Browser</span>
        </button>
        <span className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
          Changes apply to all {activeSlidesCount} slides in the active lobby loop
        </span>
      </footer>
      {/* Test Promo Video / Popup Image Preview Overlay */}
      {isTestingSound && popupMediaUrl && (
        <div
          role="dialog"
          aria-label="Promo preview"
          onClick={() => {
            stopBackgroundSound();
            if (testVideoRef.current) {
              testVideoRef.current.pause();
            }
            setIsTestingSound(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full flex flex-col items-center gap-3 animate-sound-popup cursor-default"
          >
            {isPopupVideo ? (
              <video
                ref={testVideoRef}
                src={popupMediaUrl}
                autoPlay
                playsInline
                controls
                onLoadedMetadata={(e) => {
                  e.currentTarget.volume = Math.max(0, Math.min(1, activeSoundVolume));
                }}
                onEnded={() => setIsTestingSound(false)}
                className="max-h-[78vh] w-full rounded-lg border-2 border-[#FEAE01] shadow-2xl object-contain bg-black"
              />
            ) : (
              <img
                src={popupMediaUrl}
                alt="Promotion announcement"
                className="max-h-[78vh] w-auto max-w-full rounded-lg border-2 border-[#FEAE01] shadow-2xl object-contain bg-black/40"
              />
            )}
            <button
              type="button"
              onClick={() => {
                stopBackgroundSound();
                if (testVideoRef.current) {
                  testVideoRef.current.pause();
                }
                setIsTestingSound(false);
              }}
              className="px-4 py-1.5 rounded-full bg-dark-surface-container/95 border border-dark-outline-variant hover:border-dark-primary font-label text-label-sm text-dark-on-surface cursor-pointer"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
