/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CollectionCategory,
  loadSavedSettings,
  saveSettings,
  ScreenView,
  SlideItem,
  SLIDES,
  SlideshowSettings,
} from './data/slides';
import {
  deleteCustomSlide,
  loadCustomSlides,
  saveCustomSlide,
} from './data/customSlidesDb';
import { AlbumBrowser } from './components/AlbumBrowser';
import { SlideshowPlayback } from './components/SlideshowPlayback';
import { TransitionSettings } from './components/TransitionSettings';

const HIDDEN_BUILTINS_KEY = 'atelier_frame_hidden_builtins_v1';

function loadHiddenBuiltInIds(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_BUILTINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHiddenBuiltInIds(ids: string[]): void {
  try {
    window.localStorage.setItem(HIDDEN_BUILTINS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [screen, setScreen] = useState<ScreenView>('browser');
  const [activeFilter, setActiveFilter] = useState<CollectionCategory>('all');
  const [customSlides, setCustomSlides] = useState<SlideItem[]>([]);
  const [hiddenBuiltInIds, setHiddenBuiltInIds] = useState<string[]>(() =>
    loadHiddenBuiltInIds()
  );
  const [selectedSlideId, setSelectedSlideId] = useState<string>(SLIDES[0].id);
  const [playbackIndex, setPlaybackIndex] = useState<number>(0);
  const [settings, setSettings] = useState<SlideshowSettings>(() => loadSavedSettings());

  useEffect(() => {
    let active = true;
    loadCustomSlides().then((loaded) => {
      if (active && loaded.length > 0) {
        setCustomSlides(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const allSlides = useMemo(
    () => [...customSlides, ...SLIDES.filter((s) => !hiddenBuiltInIds.includes(s.id))],
    [customSlides, hiddenBuiltInIds]
  );

  const activePlaylist = useMemo(() => {
    if (activeFilter === 'all') return allSlides;
    return allSlides.filter((s) => s.category === activeFilter);
  }, [allSlides, activeFilter]);

  const handleUpdateSettings = useCallback((patch: Partial<SlideshowSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleFilterChange = useCallback(
    (filter: CollectionCategory) => {
      setActiveFilter(filter);
      const matching =
        filter === 'all' ? allSlides : allSlides.filter((s) => s.category === filter);
      if (matching.length > 0) {
        setSelectedSlideId((prevId) =>
          matching.some((s) => s.id === prevId) ? prevId : matching[0].id
        );
      }
    },
    [allSlides]
  );

  const handleAddSlides = useCallback(
    async (newSlides: SlideItem[]) => {
      if (newSlides.length === 0) return;
      setCustomSlides((prev) => [...newSlides, ...prev]);
      setSelectedSlideId(newSlides[0].id);
      if (activeFilter !== 'all' && activeFilter !== newSlides[0].category) {
        setActiveFilter('all');
      }
      await Promise.all(newSlides.map((slide) => saveCustomSlide(slide)));
    },
    [activeFilter]
  );

  const handleRemoveSlide = useCallback(
    async (slideId: string) => {
      const isBuiltIn = SLIDES.some((s) => s.id === slideId);
      if (isBuiltIn) {
        setHiddenBuiltInIds((prev) => {
          if (prev.includes(slideId)) return prev;
          const next = [...prev, slideId];
          saveHiddenBuiltInIds(next);
          return next;
        });
      } else {
        setCustomSlides((prev) => prev.filter((s) => s.id !== slideId));
        await deleteCustomSlide(slideId);
      }

      setSelectedSlideId((prevId) => {
        if (prevId !== slideId) return prevId;
        const remaining = allSlides.filter((s) => s.id !== slideId);
        return remaining[0]?.id || '';
      });
    },
    [allSlides]
  );

  const handleStartSlideshow = useCallback(
    (startSlideId?: string) => {
      const targetId = startSlideId || selectedSlideId;
      const idx = activePlaylist.findIndex((s) => s.id === targetId);
      setPlaybackIndex(idx >= 0 ? idx : 0);
      setScreen('playback');
    },
    [activePlaylist, selectedSlideId]
  );

  const handlePlaybackIndexChange = useCallback(
    (nextIndex: number) => {
      setPlaybackIndex(nextIndex);
      const slide = activePlaylist[nextIndex];
      if (slide) {
        setSelectedSlideId(slide.id);
      }
    },
    [activePlaylist]
  );

  if (screen === 'playback') {
    return (
      <SlideshowPlayback
        slides={activePlaylist}
        currentIndex={playbackIndex}
        settings={settings}
        onIndexChange={handlePlaybackIndexChange}
        onUpdateSettings={handleUpdateSettings}
        onOpenSettings={() => setScreen('settings')}
        onBrowseAlbums={() => setScreen('browser')}
      />
    );
  }

  if (screen === 'settings') {
    return (
      <TransitionSettings
        slides={allSlides}
        activeSlidesCount={activePlaylist.length}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onBackToPlayback={() => setScreen('playback')}
        onSaveAndResume={() => setScreen('playback')}
        onOpenBrowser={() => setScreen('browser')}
      />
    );
  }

  return (
    <AlbumBrowser
      slides={allSlides}
      activeFilter={activeFilter}
      selectedSlideId={selectedSlideId}
      settings={settings}
      onFilterChange={handleFilterChange}
      onSelectSlide={setSelectedSlideId}
      onStartSlideshow={handleStartSlideshow}
      onAddSlides={handleAddSlides}
      onRemoveSlide={handleRemoveSlide}
    />
  );
}
