import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRoundDeck,
  clampRepeatCount,
  isVideoSrc,
  SlideIntervalSeconds,
  SlideItem,
  SlideshowSettings,
} from '../data/slides';
import { SlideImage } from './SlideImage';
import { NewSticker } from './NewSticker';
import { preloadCachedMedia } from '../utils/mediaCache';
import { playBackgroundSound, playTingChime, stopBackgroundSound } from '../utils/audio';

interface SlideshowPlaybackProps {
  slides: SlideItem[];
  currentIndex: number;
  settings: SlideshowSettings;
  onIndexChange: (nextIndex: number) => void;
  onUpdateSettings: (patch: Partial<SlideshowSettings>) => void;
  onOpenSettings: () => void;
  onBrowseAlbums: () => void;
}

const INTERVAL_CYCLE: SlideIntervalSeconds[] = [5, 8, 12, 20, 30];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export const SlideshowPlayback: React.FC<SlideshowPlaybackProps> = ({
  slides,
  currentIndex,
  settings,
  onIndexChange,
  onUpdateSettings,
  onOpenSettings,
  onBrowseAlbums,
}) => {
  const safeIndex =
    slides.length > 0 ? ((currentIndex % slides.length) + slides.length) % slides.length : 0;
  const activeSlide = slides[safeIndex];

  const [isPaused, setIsPaused] = useState(false);
  const [isPure, setIsPure] = useState(!settings.showPlaque);
  const [osdVisible, setOsdVisible] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());

  const lastPlayedSoundKeyRef = useRef<string>('');
  const [isSoundPopupVisible, setIsSoundPopupVisible] = useState(false);
  const popupShownAtRef = useRef<number>(0);
  const popupHideTimerRef = useRef<number | null>(null);
  const popupMaxTimerRef = useRef<number | null>(null);

  const clearPopupTimers = useCallback(() => {
    if (popupHideTimerRef.current !== null) {
      window.clearTimeout(popupHideTimerRef.current);
      popupHideTimerRef.current = null;
    }
    if (popupMaxTimerRef.current !== null) {
      window.clearTimeout(popupMaxTimerRef.current);
      popupMaxTimerRef.current = null;
    }
  }, []);

  const popupMediaUrl = settings.soundPopupImageUrl || '';
  const isPopupVideo = Boolean(popupMediaUrl && isVideoSrc(popupMediaUrl));
  const popupVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isPopupVideoMuted, setIsPopupVideoMuted] = useState(false);

  const dismissSoundPopup = useCallback(() => {
    clearPopupTimers();
    if (popupVideoRef.current) {
      try {
        popupVideoRef.current.pause();
      } catch {
        // Ignore pause errors
      }
    }
    setIsPopupVideoMuted(false);
    setIsSoundPopupVisible(false);
  }, [clearPopupTimers]);

  const startPopupVideoPlayback = useCallback(() => {
    const videoEl = popupVideoRef.current;
    if (!videoEl) return;
    const targetVol =
      typeof settings.backgroundSoundVolume === 'number'
        ? Math.max(0, Math.min(1, settings.backgroundSoundVolume))
        : 1;
    videoEl.volume = targetVol;
    videoEl.muted = targetVol <= 0;
    setIsPopupVideoMuted(targetVol <= 0);
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Smart TV browsers block unmuted autoplay before first click; retry muted so video is always visible
        videoEl.muted = true;
        setIsPopupVideoMuted(true);
        videoEl.play().catch(() => {});
      });
    }
  }, [settings.backgroundSoundVolume]);

  const triggerScheduledPopup = useCallback(() => {
    const hasPopupMedia = Boolean(popupMediaUrl);

    if (hasPopupMedia && isPopupVideo) {
      // Use the video's own built-in audio instead of playing a separate background track
      stopBackgroundSound();
      clearPopupTimers();
      popupShownAtRef.current = Date.now();
      setIsPopupVideoMuted(false);
      setIsSoundPopupVisible(true);
      // Safety cap so a stalled video never stays stuck forever
      popupMaxTimerRef.current = window.setTimeout(() => {
        dismissSoundPopup();
      }, 10 * 60_000);
      return;
    }

    if (hasPopupMedia) {
      clearPopupTimers();
      popupShownAtRef.current = Date.now();
      setIsSoundPopupVisible(true);
      popupMaxTimerRef.current = window.setTimeout(() => {
        setIsSoundPopupVisible(false);
      }, 60_000);
    }
    void playBackgroundSound({
      soundId: settings.backgroundSoundId || 'custom',
      volume:
        typeof settings.backgroundSoundVolume === 'number'
          ? settings.backgroundSoundVolume
          : 1,
      customUrl: settings.customSoundUrl,
      onEnded: () => {
        if (!hasPopupMedia) return;
        const elapsed = Date.now() - popupShownAtRef.current;
        const minDisplayMs = 6000;
        if (elapsed >= minDisplayMs) {
          dismissSoundPopup();
        } else {
          if (popupHideTimerRef.current !== null) {
            window.clearTimeout(popupHideTimerRef.current);
          }
          popupHideTimerRef.current = window.setTimeout(() => {
            dismissSoundPopup();
          }, minDisplayMs - elapsed);
        }
      },
    });
  }, [
    popupMediaUrl,
    isPopupVideo,
    clearPopupTimers,
    dismissSoundPopup,
    settings.backgroundSoundId,
    settings.backgroundSoundVolume,
    settings.customSoundUrl,
  ]);

  useEffect(() => {
    if (!isSoundPopupVisible || !isPopupVideo) return;
    startPopupVideoPlayback();
  }, [isSoundPopupVisible, isPopupVideo, startPopupVideoPlayback]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setCurrentTime(now);
      const totalMinutes = now.getHours() * 60 + now.getMinutes();
      const seconds = now.getSeconds();
      const intervalMins = settings.soundIntervalMinutes || 5;
      const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
      // Allow a 0..5s window so TV timer drift never skips the scheduled minute
      if (
        totalMinutes % intervalMins === 0 &&
        seconds <= 5 &&
        lastPlayedSoundKeyRef.current !== minuteKey
      ) {
        lastPlayedSoundKeyRef.current = minuteKey;
        triggerScheduledPopup();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [settings.soundIntervalMinutes, triggerScheduledPopup]);

  useEffect(() => {
    return () => {
      clearPopupTimers();
      stopBackgroundSound();
    };
  }, [clearPopupTimers]);


  const [isTransitioning, setIsTransitioning] = useState(false);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const [prevSlide, setPrevSlide] = useState<SlideItem | null>(null);

  const [playbackDeck, setPlaybackDeck] = useState<number[]>(() =>
    buildRoundDeck(slides, settings.shuffleOrder, safeIndex)
  );
  const [deckPos, setDeckPos] = useState<number>(0);
  const seenSlideIdsRef = useRef<Set<string>>(new Set(slides.map((s) => s.id)));
  const prevDeckKeyRef = useRef<string>(
    slides.map((s) => `${s.id}:${clampRepeatCount(s.repeatCount)}`).join('|')
  );
  const prevShuffleOrderRef = useRef<boolean>(settings.shuffleOrder);

  useEffect(() => {
    const prevSeen = seenSlideIdsRef.current;
    const shuffleChanged = prevShuffleOrderRef.current !== settings.shuffleOrder;
    prevShuffleOrderRef.current = settings.shuffleOrder;

    const nextDeckKey = slides
      .map((s) => `${s.id}:${clampRepeatCount(s.repeatCount)}`)
      .join('|');
    const deckKeyChanged = prevDeckKeyRef.current !== nextDeckKey;
    prevDeckKeyRef.current = nextDeckKey;

    const newlyAddedIndices: number[] = [];
    if (prevSeen.size > 0) {
      slides.forEach((slide, idx) => {
        if (!prevSeen.has(slide.id) && idx !== safeIndex) {
          newlyAddedIndices.push(idx);
        }
      });
    }

    seenSlideIdsRef.current = new Set(slides.map((s) => s.id));

    if (!shuffleChanged && !deckKeyChanged && playbackDeck.length > 0) {
      return;
    }

    if (newlyAddedIndices.length > 0 && slides.length > 1) {
      const baseDeck = buildRoundDeck(slides, settings.shuffleOrder, safeIndex);
      const newlyAddedSet = new Set(newlyAddedIndices);
      const withoutLeadingNew = baseDeck.filter((idx, pos) => pos === 0 || !newlyAddedSet.has(idx));
      const newSlots: number[] = [];
      newlyAddedIndices.forEach((idx) => {
        newSlots.push(idx);
      });
      // Place newly arrived slides right after the current active slide, then keep the rest of the weighted round
      const head = withoutLeadingNew[0] ?? safeIndex;
      const tail = withoutLeadingNew.slice(1);
      setPlaybackDeck([head, ...newSlots, ...tail]);
      setDeckPos(0);
      return;
    }

    setPlaybackDeck(buildRoundDeck(slides, settings.shuffleOrder, safeIndex));
    setDeckPos(0);
    // Re-seed deck when slide membership, repeat counts, or shuffle mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, settings.shuffleOrder]);

  // Preload upcoming image slides into browser cache to eliminate decoding/network delays and avoid black flashes
  useEffect(() => {
    if (slides.length <= 1) return;
    const nextIdx =
      playbackDeck.length > 0
        ? playbackDeck[(deckPos + 1) % playbackDeck.length]
        : (safeIndex + 1) % slides.length;
    const prevIdx =
      playbackDeck.length > 0
        ? playbackDeck[(deckPos - 1 + playbackDeck.length) % playbackDeck.length]
        : (safeIndex - 1 + slides.length) % slides.length;

    [nextIdx, prevIdx].forEach((idx) => {
      const targetSlide = slides[idx];
      if (targetSlide?.src) {
        preloadCachedMedia(
          targetSlide.src,
          isVideoSrc(targetSlide.src, targetSlide.mediaType)
        );
      }
    });
  }, [safeIndex, slides, playbackDeck, deckPos]);

  const idleTimerRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    setIsPure(!settings.showPlaque);
  }, [settings.showPlaque]);

  const revealOsdTemporarily = useCallback(() => {
    setOsdVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setOsdVisible(false);
    }, 3000);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
    revealOsdTemporarily();
  }, [revealOsdTemporarily]);

  useEffect(() => {
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const triggerSlideTransition = useCallback(
    (targetIdx: number, direction: 'next' | 'prev') => {
      if (slides.length <= 1) return;
      const normalized = ((targetIdx % slides.length) + slides.length) % slides.length;
      if (normalized === safeIndex) return;

      playTingChime();

      if (settings.transitionStyle === 'Instant Cut') {
        setPrevSlide(null);
        setIsTransitioning(false);
        onIndexChange(normalized);
        return;
      }

      setSlideDirection(direction);
      setPrevSlide(activeSlide);
      setIsTransitioning(true);
      onIndexChange(normalized);

      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      transitionTimerRef.current = window.setTimeout(() => {
        setIsTransitioning(false);
        setPrevSlide(null);
      }, settings.speedMs);
    },
    [slides.length, safeIndex, settings.transitionStyle, settings.speedMs, activeSlide, onIndexChange]
  );

  const goNext = useCallback(() => {
    if (slides.length === 0) return;

    if (slides.length > 1 && playbackDeck.length > 0) {
      const nextPos = deckPos + 1;
      if (nextPos >= playbackDeck.length) {
        if (!settings.continuousLoop) {
          setIsPaused(true);
          return;
        }
        const freshDeck = buildRoundDeck(slides, settings.shuffleOrder);
        if (freshDeck.length > 1 && freshDeck[0] === safeIndex) {
          const swapIdx = freshDeck.findIndex((val) => val !== safeIndex);
          if (swapIdx > 0) {
            [freshDeck[0], freshDeck[swapIdx]] = [freshDeck[swapIdx], freshDeck[0]];
          }
        }
        setPlaybackDeck(freshDeck);
        setDeckPos(0);
        triggerSlideTransition(freshDeck[0], 'next');
        return;
      }
      setDeckPos(nextPos);
      triggerSlideTransition(playbackDeck[nextPos], 'next');
      return;
    }

    if (!settings.continuousLoop && safeIndex >= slides.length - 1) {
      setIsPaused(true);
      return;
    }
    triggerSlideTransition(safeIndex + 1, 'next');
  }, [
    slides,
    settings.shuffleOrder,
    settings.continuousLoop,
    deckPos,
    playbackDeck,
    safeIndex,
    triggerSlideTransition,
  ]);

  const goPrev = useCallback(() => {
    if (slides.length === 0) return;
    if (slides.length > 1 && playbackDeck.length > 0) {
      const prevPos = (deckPos - 1 + playbackDeck.length) % playbackDeck.length;
      setDeckPos(prevPos);
      triggerSlideTransition(playbackDeck[prevPos], 'prev');
      return;
    }
    triggerSlideTransition(safeIndex - 1, 'prev');
  }, [slides.length, playbackDeck, deckPos, safeIndex, triggerSlideTransition]);

  const isActiveVideo = isVideoSrc(activeSlide?.src, activeSlide?.mediaType);

  useEffect(() => {
    if (isPaused || isSoundPopupVisible || slides.length <= 1 || isActiveVideo) return;
    const timer = window.setInterval(() => {
      goNext();
    }, settings.intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [isPaused, isSoundPopupVisible, slides.length, isActiveVideo, settings.intervalSeconds, goNext]);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
    revealOsdTemporarily();
  }, [revealOsdTemporarily]);

  const toggleFit = useCallback(() => {
    onUpdateSettings({ fitPhoto: !settings.fitPhoto });
    revealOsdTemporarily();
  }, [onUpdateSettings, settings.fitPhoto, revealOsdTemporarily]);

  const togglePure = useCallback(() => {
    setIsPure((prev) => !prev);
    revealOsdTemporarily();
  }, [revealOsdTemporarily]);

  const toggleShuffle = useCallback(() => {
    onUpdateSettings({ shuffleOrder: !settings.shuffleOrder });
    revealOsdTemporarily();
  }, [onUpdateSettings, settings.shuffleOrder, revealOsdTemporarily]);

  const cycleInterval = useCallback(() => {
    const idx = INTERVAL_CYCLE.indexOf(settings.intervalSeconds);
    const nextInterval = INTERVAL_CYCLE[(idx + 1) % INTERVAL_CYCLE.length];
    onUpdateSettings({ intervalSeconds: nextInterval });
    revealOsdTemporarily();
  }, [settings.intervalSeconds, onUpdateSettings, revealOsdTemporarily]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
        revealOsdTemporarily();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
        revealOsdTemporarily();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePause();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFit();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        togglePure();
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        toggleShuffle();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onBrowseAlbums();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    goNext,
    goPrev,
    togglePause,
    toggleFit,
    togglePure,
    toggleShuffle,
    onBrowseAlbums,
    revealOsdTemporarily,
  ]);

  if (!activeSlide) {
    return null;
  }

  const fitClass = settings.fitPhoto ? 'object-contain' : 'object-cover';
  const showDockNav = !isNativeFullscreen && (!settings.autoHideControls || isPaused);
  const progressPercent =
    playbackDeck.length > 0
      ? ((deckPos + 1) / playbackDeck.length) * 100
      : slides.length > 0
      ? ((safeIndex + 1) / slides.length) * 100
      : 100;

  return (
    <main
      id="tv-stage"
      data-paused={isPaused ? 'true' : 'false'}
      data-pure={isPure ? 'true' : 'false'}
      onMouseMove={revealOsdTemporarily}
      className="group relative w-full min-h-screen bg-dark-surface-container-lowest overflow-hidden flex flex-col justify-between"
    >
      {/* Full-Screen Centered 16:9 Photo Stage */}
      <div className="absolute inset-0 z-10 w-full h-full flex items-center justify-center overflow-hidden">
        {/* Outgoing frame during transition */}
        {isTransitioning && prevSlide && settings.transitionStyle === 'Slide Push' && (
          <div
            className="absolute inset-0 z-10 w-full h-full flex items-center justify-center pointer-events-none"
            style={{
              animation: `${
                slideDirection === 'next' ? 'slide-push-out-next' : 'slide-push-out-prev'
              } ${settings.speedMs}ms ease-in-out forwards`,
            }}
          >
            <SlideImage
              src={prevSlide.src}
              mediaType={prevSlide.mediaType}
              alt={prevSlide.title}
              title={prevSlide.title}
              location={prevSlide.location}
              className={`w-full h-full ${fitClass} object-center`}
            />
            {prevSlide.isNew && (
              <div
                className={`absolute right-6 md:right-12 z-30 pointer-events-none ${
                  showDockNav ? 'bottom-20 md:bottom-24' : 'bottom-8 md:bottom-12'
                }`}
              >
                <NewSticker className="w-24 md:w-32 lg:w-40 aspect-square" animated={false} />
              </div>
            )}
          </div>
        )}

        {isTransitioning && prevSlide && settings.transitionStyle !== 'Slide Push' && (
          <div
            className="absolute inset-0 z-10 w-full h-full flex items-center justify-center pointer-events-none opacity-100"
          >
            <SlideImage
              src={prevSlide.src}
              mediaType={prevSlide.mediaType}
              alt={prevSlide.title}
              title={prevSlide.title}
              location={prevSlide.location}
              className={`w-full h-full ${fitClass} object-center`}
            />
            {prevSlide.isNew && (
              <div
                className={`absolute right-6 md:right-12 z-30 pointer-events-none ${
                  showDockNav ? 'bottom-20 md:bottom-24' : 'bottom-8 md:bottom-12'
                }`}
              >
                <NewSticker className="w-24 md:w-32 lg:w-40 aspect-square" animated={false} />
              </div>
            )}
          </div>
        )}

        {/* Active Slide Frame */}
        <div
          key={activeSlide.id}
          className={`absolute inset-0 z-20 w-full h-full flex items-center justify-center ${
            settings.transitionStyle === 'Gentle Pan & Zoom' && !isPaused
              ? 'animate-gentle-pan'
              : ''
          }`}
          style={{
            animation:
              settings.transitionStyle === 'Slide Push' && isTransitioning
                ? `${
                    slideDirection === 'next' ? 'slide-push-in-next' : 'slide-push-in-prev'
                  } ${settings.speedMs}ms ease-in-out forwards`
                : (settings.transitionStyle === 'Crossfade' || settings.transitionStyle === 'Gentle Pan & Zoom') && isTransitioning
                ? `slide-fade-in ${settings.speedMs}ms ease-in-out forwards`
                : settings.transitionStyle === 'Gentle Pan & Zoom'
                ? isPaused
                  ? 'none'
                  : `gentle-pan-zoom ${settings.intervalSeconds}s ease-out forwards`
                : undefined,
          }}
        >
          <SlideImage
            src={activeSlide.src}
            mediaType={activeSlide.mediaType}
            alt={activeSlide.title}
            title={activeSlide.title}
            location={activeSlide.location}
            isPaused={isPaused || isSoundPopupVisible}
            onEnded={() => {
              if (isVideoSrc(activeSlide.src, activeSlide.mediaType)) {
                goNext();
              }
            }}
            className={`w-full h-full ${fitClass} object-center`}
          />
          {activeSlide.isNew && (
            <div
              className={`absolute right-6 md:right-12 z-30 pointer-events-none ${
                showDockNav ? 'bottom-20 md:bottom-24' : 'bottom-8 md:bottom-12'
              }`}
            >
              <NewSticker className="w-24 md:w-32 lg:w-40 aspect-square" animated={!isPaused} />
            </div>
          )}
        </div>
      </div>

      {/* Top Safe-Zone: Logo (Left) & Standalone Permanent Time Overlay (Right) */}
      <header className="relative z-20 w-full px-6 md:px-tv-safe pt-gutter-lg flex items-center justify-between shrink-0 pointer-events-none">
        {/* Top-Left: Brand Logo */}
        <div className="pointer-events-auto flex items-center">
          <img
            src="/assets/aistudio/500_854a9d28.png"
            alt="៥០០៛ ខ្មែរ Mart"
            className="w-16 h-16 md:w-20 md:h-20 lg:w-22 lg:h-22 object-contain rounded-2xl shadow-xl select-none transition-transform hover:scale-105"
          />
        </div>

        {/* Top-Right: Standalone Permanent Time Clock (Frosted glass blur background, dark blue text) */}
        <div className="pointer-events-auto flex items-center gap-2.5 py-2 px-5 -mr-[22px] mt-[8px] rounded-full bg-white/55 border border-white/60 shadow-2xl backdrop-blur-xl">
          <span className="material-symbols-outlined text-xl md:text-2xl text-[#032A7A]" aria-hidden="true">
            schedule
          </span>
          <span className="font-mono text-xl md:text-2xl font-bold text-[#032A7A] tabular-nums tracking-wide">
            {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
        </div>
      </header>

      {/* Bottom Safe-Zone: Auto-Hiding TV Control Dock (Right) */}
      <section className="relative z-20 w-full px-6 md:px-tv-safe pb-gutter-lg flex flex-col lg:flex-row lg:items-end justify-end gap-gutter-lg shrink-0">
        {/* Auto-Hiding Compact Floating TV Control Dock */}
        <nav
          aria-label="Slideshow playback controls"
          className={`shrink-0 flex flex-wrap items-center gap-1.5 p-1.5 rounded-full bg-dark-surface-container/95 border border-dark-outline-variant transition-opacity duration-osd-reveal ease-osd-reveal ${
            showDockNav
              ? 'opacity-100'
              : 'opacity-0 hover:opacity-100 focus-within:opacity-100'
          }`}
        >
          {/* Previous Slide */}
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => {
              goPrev();
              revealOsdTemporarily();
            }}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary-container hover:text-dark-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              skip_previous
            </span>
          </button>

          {/* Play / Pause */}
          <button
            type="button"
            aria-label={isPaused ? 'Resume slideshow' : 'Pause slideshow'}
            onClick={togglePause}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-dark-primary-container text-dark-on-primary-container transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary hover:text-dark-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {isPaused ? 'play_arrow' : 'pause'}
            </span>
          </button>

          {/* Next Slide */}
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => {
              goNext();
              revealOsdTemporarily();
            }}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary-container hover:text-dark-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              skip_next
            </span>
          </button>

          {/* Slide Progress Counter */}
          <div className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-secondary border border-dark-outline-variant font-mono text-label-sm tabular-nums">
            <span
              className={`w-2 h-2 rounded-full ${
                isPaused ? 'bg-dark-secondary' : 'bg-dark-tertiary'
              }`}
              aria-hidden="true"
            />
            <span>{pad2(safeIndex + 1)} / {pad2(slides.length)}</span>
          </div>

          <span className="w-px h-4 bg-dark-outline-variant mx-0.5 shrink-0" aria-hidden="true" />

          {/* Interval Chip */}
          <button
            type="button"
            title="Cycle slide interval"
            onClick={cycleInterval}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-sm transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
          >
            <span className="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">
              timer
            </span>
            <span className="tabular-nums">{settings.intervalSeconds}s</span>
          </button>

          {/* Fit / Fill Mode Toggle */}
          <button
            type="button"
            aria-pressed={settings.fitPhoto}
            title={settings.fitPhoto ? 'Fit photo' : 'Fill frame'}
            onClick={toggleFit}
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-sm transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer ${
              settings.fitPhoto ? 'border border-dark-secondary' : 'border border-dark-outline-variant'
            }`}
          >
            <span className="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">
              {settings.fitPhoto ? 'fit_screen' : 'crop_free'}
            </span>
            <span>{settings.fitPhoto ? 'Fit' : 'Fill'}</span>
          </button>

          {/* Toggle Pure Photo Mode */}
          <button
            type="button"
            aria-pressed={isPure}
            title={isPure ? 'Show Title' : 'Pure Photo'}
            onClick={togglePure}
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-sm transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer ${
              isPure ? 'border border-dark-secondary' : 'border border-dark-outline-variant'
            }`}
          >
            <span className="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">
              {isPure ? 'visibility' : 'visibility_off'}
            </span>
            <span>{isPure ? 'Title' : 'Pure'}</span>
          </button>

          {/* Shuffle Mode Toggle */}
          <button
            type="button"
            aria-pressed={settings.shuffleOrder}
            title={settings.shuffleOrder ? 'Shuffle On' : 'Shuffle Off'}
            onClick={toggleShuffle}
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-sm transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer ${
              settings.shuffleOrder ? 'border border-dark-secondary' : 'border border-dark-outline-variant'
            }`}
          >
            <span className="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">
              shuffle
            </span>
            <span>{settings.shuffleOrder ? 'Shuffle' : 'Order'}</span>
          </button>

          {/* Play Promo Video / Popup Now */}
          {popupMediaUrl && (
            <button
              type="button"
              aria-label={isPopupVideo ? 'Play promo video now' : 'Show promo now'}
              title={isPopupVideo ? 'Play promo video now' : 'Show promo now'}
              onClick={() => {
                triggerScheduledPopup();
                revealOsdTemporarily();
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-secondary font-label text-label-sm transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary-container hover:text-dark-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span className="material-symbols-outlined text-body-md text-dark-secondary" aria-hidden="true">
                {isPopupVideo ? 'smart_display' : 'campaign'}
              </span>
              <span>Promo</span>
            </button>
          )}

          {/* Transition Settings */}
          <button
            type="button"
            aria-label="Transition settings"
            title="Transition settings"
            onClick={onOpenSettings}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary-container hover:text-dark-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              tune
            </span>
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            aria-label={isNativeFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isNativeFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            onClick={toggleFullscreen}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary-container hover:text-dark-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {isNativeFullscreen ? 'fullscreen_exit' : 'fullscreen'}
            </span>
          </button>

          {/* Browse Albums */}
          <button
            type="button"
            onClick={onBrowseAlbums}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-sm transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
          >
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              grid_view
            </span>
            <span>Albums</span>
          </button>
        </nav>
      </section>

      {/* Ultra-Thin Bottom Progress Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-1 bg-dark-surface-container-highest/40">
        <div
          className="h-full bg-dark-primary-container transition-all duration-osd-reveal"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Scheduled Promo Video or Popup Image Overlay */}
      {isSoundPopupVisible && popupMediaUrl && (
        <div
          role="dialog"
          aria-label="Scheduled promotion"
          onClick={() => {
            if (isPopupVideo && isPopupVideoMuted && popupVideoRef.current) {
              const targetVol =
                typeof settings.backgroundSoundVolume === 'number'
                  ? Math.max(0.1, Math.min(1, settings.backgroundSoundVolume))
                  : 1;
              popupVideoRef.current.muted = false;
              popupVideoRef.current.volume = targetVol;
              popupVideoRef.current.play().catch(() => {});
              setIsPopupVideoMuted(false);
              return;
            }
            dismissSoundPopup();
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-3 md:p-6 cursor-pointer"
        >
          {isPopupVideo ? (
            <>
              <div className="relative w-[94vw] max-w-6xl aspect-video max-h-[88vh] rounded-lg border-2 border-[#FEAE01] shadow-2xl bg-black overflow-hidden">
                <video
                  ref={popupVideoRef}
                  src={popupMediaUrl}
                  autoPlay
                  playsInline
                  preload="auto"
                  onLoadedData={startPopupVideoPlayback}
                  onEnded={dismissSoundPopup}
                  className="w-full h-full object-contain bg-black"
                />
              </div>
              {isPopupVideoMuted && (
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/80 border border-[#FEAE01] text-white font-khmer text-sm">
                  <span className="material-symbols-outlined text-base text-[#FEAE01]" aria-hidden="true">
                    volume_off
                  </span>
                  <span>ចុចលើអេក្រង់ ឬ OK ដើម្បីបើកសម្លេង</span>
                </div>
              )}
            </>
          ) : (
            <img
              src={popupMediaUrl}
              alt="Announcement"
              className="max-h-[82vh] max-w-[90vw] w-auto rounded-lg border-2 border-[#FEAE01] shadow-2xl object-contain bg-black/30 animate-sound-popup"
            />
          )}
        </div>
      )}
    </main>
  );
};
