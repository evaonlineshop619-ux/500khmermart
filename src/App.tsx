/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel, User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import {
  CollectionCategory,
  loadSavedSettings,
  saveSettings,
  ScreenView,
  SlideItem,
  SLIDES,
  SlideshowSettings,
} from './data/slides';
import { deleteCustomSlide, loadCustomSlides, saveCustomSlide } from './data/customSlidesDb';
import {
  createSupabaseSlide,
  CreateSupabaseSlideInput,
  deleteSupabaseSlide,
  fetchSupabasePublicSlides,
  getSlidesSignature,
  rowToSlideItem,
  SupabaseSlideRow,
  updateSupabaseSlideTitle,
} from './data/supabaseSlides';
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
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string>('');
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [needsTableSetup, setNeedsTableSetup] = useState(false);

  const [cloudSlides, setCloudSlides] = useState<SlideItem[]>([]);
  const [localSlides, setLocalSlides] = useState<SlideItem[]>([]);
  const [localHiddenBuiltInIds, setLocalHiddenBuiltInIds] = useState<string[]>(() =>
    loadHiddenBuiltInIds()
  );
  const [selectedSlideId, setSelectedSlideId] = useState<string>(SLIDES[0]?.id || '');
  const [playbackIndex, setPlaybackIndex] = useState<number>(0);
  const [settings, setSettings] = useState<SlideshowSettings>(() => loadSavedSettings());
  const [actionNotice, setActionNotice] = useState<string>('');

  const syncChannelRef = useRef<RealtimeChannel | null>(null);
  const cloudSlidesRef = useRef<SlideItem[]>(cloudSlides);
  const lastCloudSigRef = useRef<string>('');
  const localSlidesRef = useRef<SlideItem[]>(localSlides);
  const hiddenBuiltInsRef = useRef<string[]>(localHiddenBuiltInIds);
  const activeFilterRef = useRef<CollectionCategory>(activeFilter);
  const screenRef = useRef<ScreenView>(screen);
  const selectedSlideIdRef = useRef<string>(selectedSlideId);
  const playbackIndexRef = useRef<number>(playbackIndex);

  cloudSlidesRef.current = cloudSlides;
  localSlidesRef.current = localSlides;
  hiddenBuiltInsRef.current = localHiddenBuiltInIds;
  activeFilterRef.current = activeFilter;
  screenRef.current = screen;
  selectedSlideIdRef.current = selectedSlideId;
  playbackIndexRef.current = playbackIndex;

  const commitCloudSlides = useCallback(
    (updater: SlideItem[] | ((prev: SlideItem[]) => SlideItem[])) => {
      const prevCloud = cloudSlidesRef.current;
      const nextCloud =
        typeof updater === 'function' ? updater(prevCloud) : updater;
      const nextSig = getSlidesSignature(nextCloud);
      if (nextSig === lastCloudSigRef.current) {
        return;
      }

      const hiddenSet = new Set(hiddenBuiltInsRef.current);
      const builtIns = SLIDES.filter((s) => !hiddenSet.has(s.id));
      const buildPlaylist = (cloudList: SlideItem[]) => {
        const merged = [...cloudList, ...localSlidesRef.current, ...builtIns];
        return activeFilterRef.current === 'all'
          ? merged
          : merged.filter((s) => s.category === activeFilterRef.current);
      };

      const prevPlaylist = buildPlaylist(prevCloud);
      const nextPlaylist = buildPlaylist(nextCloud);
      const currentlyPlayingId =
        screenRef.current === 'playback'
          ? prevPlaylist[playbackIndexRef.current]?.id || selectedSlideIdRef.current
          : selectedSlideIdRef.current;

      lastCloudSigRef.current = nextSig;
      cloudSlidesRef.current = nextCloud;
      setCloudSlides(nextCloud);

      if (screenRef.current === 'playback' && currentlyPlayingId && nextPlaylist.length > 0) {
        const preservedIdx = nextPlaylist.findIndex((s) => s.id === currentlyPlayingId);
        if (preservedIdx >= 0 && preservedIdx !== playbackIndexRef.current) {
          setPlaybackIndex(preservedIdx);
        } else if (preservedIdx < 0) {
          const clamped = Math.min(playbackIndexRef.current, nextPlaylist.length - 1);
          setPlaybackIndex(clamped);
          setSelectedSlideId(nextPlaylist[clamped].id);
        }
      } else if (!selectedSlideIdRef.current && nextPlaylist.length > 0) {
        setSelectedSlideId(nextPlaylist[0].id);
      }
    },
    []
  );

  const broadcastSlidesSync = useCallback(
    (
      payload:
        | { action: 'add'; slides: SlideItem[] }
        | { action: 'update'; slideId: string; title: string }
        | { action: 'delete'; slideId: string }
        | { action: 'refresh' }
    ) => {
      const channel = syncChannelRef.current;
      if (!channel) return;
      channel
        .send({
          type: 'broadcast',
          event: 'slides_sync',
          payload,
        })
        .catch(() => {});
    },
    []
  );

  const refreshCloudSlides = useCallback(async () => {
    const res = await fetchSupabasePublicSlides();
    setNeedsTableSetup(res.needsTableSetup);
    if (res.errorMessage) {
      setActionNotice(res.errorMessage);
    } else {
      setActionNotice('');
      commitCloudSlides(res.slides);
    }
  }, [commitCloudSlides]);

  // Track Supabase Auth session
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthReady(true);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  // Load any legacy local IndexedDB slides
  useEffect(() => {
    let active = true;
    loadCustomSlides().then((loaded) => {
      if (active && loaded.length > 0) {
        setLocalSlides(loaded.map((s) => ({ ...s, source: 'local' as const })));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Load Supabase public slides + subscribe to instant cross-device realtime sync
  useEffect(() => {
    refreshCloudSlides();
    if (!supabase) return;

    const channel = supabase
      .channel('public-slides-sync', {
        config: {
          broadcast: { self: false },
        },
      })
      .on('broadcast', { event: 'slides_sync' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const msg = payload as
          | { action: 'add'; slides: SlideItem[] }
          | { action: 'update'; slideId: string; title: string }
          | { action: 'delete'; slideId: string }
          | { action: 'refresh' };

        if (msg.action === 'add' && Array.isArray(msg.slides)) {
          commitCloudSlides((prev) => {
            const existingIds = new Set(prev.map((s) => s.id));
            const incoming = msg.slides.filter((s) => s && s.id && !existingIds.has(s.id));
            return incoming.length > 0 ? [...incoming, ...prev] : prev;
          });
        } else if (msg.action === 'update' && msg.slideId) {
          commitCloudSlides((prev) =>
            prev.map((s) =>
              s.id === msg.slideId ? { ...s, title: msg.title, cardTitle: msg.title } : s
            )
          );
        } else if (msg.action === 'delete' && msg.slideId) {
          commitCloudSlides((prev) => prev.filter((s) => s.id !== msg.slideId));
        } else if (msg.action === 'refresh') {
          refreshCloudSlides();
        }
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'slides' },
        (change) => {
          if (change.eventType === 'INSERT' && change.new) {
            const row = change.new as SupabaseSlideRow;
            if (row.visibility === 'public') {
              const incoming = rowToSlideItem(row);
              commitCloudSlides((prev) =>
                prev.some((s) => s.id === incoming.id) ? prev : [incoming, ...prev]
              );
            }
          } else if (change.eventType === 'UPDATE' && change.new) {
            const row = change.new as SupabaseSlideRow;
            const updated = rowToSlideItem(row);
            commitCloudSlides((prev) =>
              row.visibility === 'public'
                ? prev.some((s) => s.id === updated.id)
                  ? prev.map((s) => (s.id === updated.id ? updated : s))
                  : [updated, ...prev]
                : prev.filter((s) => s.id !== updated.id)
            );
          } else if (change.eventType === 'DELETE' && change.old) {
            const oldId = (change.old as { id?: string }).id;
            if (oldId) {
              commitCloudSlides((prev) => prev.filter((s) => s.id !== oldId));
            }
          } else {
            refreshCloudSlides();
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          refreshCloudSlides();
        }
      });

    syncChannelRef.current = channel;

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        refreshCloudSlides();
      }
    };

    const handleFocus = () => {
      refreshCloudSlides();
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    // Lightweight silent background sync fallback for kiosk/TV screens
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshCloudSlides();
      }
    }, 8000);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      syncChannelRef.current = null;
      supabase?.removeChannel(channel);
    };
  }, [refreshCloudSlides, commitCloudSlides]);

  const hiddenBuiltInSet = useMemo(() => new Set(localHiddenBuiltInIds), [localHiddenBuiltInIds]);

  const allSlides = useMemo(() => {
    const builtIns = SLIDES.filter((s) => !hiddenBuiltInSet.has(s.id));
    return [...cloudSlides, ...localSlides, ...builtIns];
  }, [cloudSlides, localSlides, hiddenBuiltInSet]);

  const activePlaylist = useMemo(() => {
    if (activeFilter === 'all') return allSlides;
    return allSlides.filter((s) => s.category === activeFilter);
  }, [allSlides, activeFilter]);

  const handleSignInWithEmail = useCallback(
    async (email: string, password: string, mode: 'signin' | 'signup'): Promise<boolean> => {
      if (!supabase) {
        setAuthError('Supabase is not configured.');
        return false;
      }
      setAuthError('');
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) {
          setAuthError(error.message);
          return false;
        }
        if (!data.session) {
          setActionNotice('Account created. Please check your email to confirm, then sign in.');
          return true;
        }
        return true;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setAuthError(error.message);
          return false;
        }
        return true;
      }
    },
    []
  );

  const handleSignOut = useCallback(async () => {
    if (!supabase) return;
    setAuthError('');
    await supabase.auth.signOut();
  }, []);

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
    async (inputs: Omit<CreateSupabaseSlideInput, 'ownerId'>[]) => {
      if (inputs.length === 0) return;
      setActionNotice('');

      const createdSlides: SlideItem[] = [];
      for (const item of inputs) {
        const created = await createSupabaseSlide({
          ...item,
          ownerId: user?.id ?? null,
        });
        createdSlides.push(created);
      }

      if (createdSlides.length > 0) {
        commitCloudSlides((prev) => [...createdSlides, ...prev]);
        setSelectedSlideId(createdSlides[0].id);
        setNeedsTableSetup(false);
        broadcastSlidesSync({ action: 'add', slides: createdSlides });
      }

      if (activeFilter !== 'all') {
        setActiveFilter('all');
      }
    },
    [activeFilter, user?.id, commitCloudSlides, broadcastSlidesSync]
  );

  const handleSyncLocalSlides = useCallback(async () => {
    if (localSlides.length === 0) return;
    setIsSyncingLocal(true);
    setActionNotice('');
    try {
      for (const slide of localSlides) {
        if (slide.src.startsWith('data:image/') || slide.src.startsWith('data:video/')) {
          const res = await fetch(slide.src);
          const blob = await res.blob();
          const ext = blob.type.split('/')[1] || (blob.type.startsWith('video/') ? 'mp4' : 'jpg');
          const file = new File([blob], `${slide.id}.${ext}`, {
            type: blob.type || (ext === 'mp4' ? 'video/mp4' : 'image/jpeg'),
          });
          await createSupabaseSlide({
            file,
            title: slide.title,
            location: slide.location,
            ownerId: user?.id ?? null,
          });
        } else {
          await createSupabaseSlide({
            url: slide.src,
            title: slide.title,
            location: slide.location,
            ownerId: user?.id ?? null,
          });
        }
        await deleteCustomSlide(slide.id);
      }
      setLocalSlides([]);
      await refreshCloudSlides();
      broadcastSlidesSync({ action: 'refresh' });
      setActionNotice('All local photos are now published to Supabase.');
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : 'Failed to publish local photos.'
      );
    } finally {
      setIsSyncingLocal(false);
    }
  }, [localSlides, user?.id, refreshCloudSlides, broadcastSlidesSync]);

  const handleRemoveSlide = useCallback(
    async (slideId: string) => {
      setActionNotice('');
      const target = allSlides.find((s) => s.id === slideId);
      const isBuiltIn = SLIDES.some((s) => s.id === slideId);

      if (isBuiltIn) {
        setLocalHiddenBuiltInIds((prev) => {
          if (prev.includes(slideId)) return prev;
          const next = [...prev, slideId];
          saveHiddenBuiltInIds(next);
          return next;
        });
      } else if (target?.source === 'cloud') {
        try {
          await deleteSupabaseSlide(target);
          commitCloudSlides((prev) => prev.filter((s) => s.id !== slideId));
          broadcastSlidesSync({ action: 'delete', slideId });
        } catch (err) {
          setActionNotice(
            err instanceof Error
              ? err.message
              : 'Unable to delete photo. Check Supabase permissions or sign in.'
          );
          return;
        }
      } else {
        setLocalSlides((prev) => prev.filter((s) => s.id !== slideId));
        await deleteCustomSlide(slideId);
      }

      setSelectedSlideId((prevId) => {
        if (prevId !== slideId) return prevId;
        const remaining = allSlides.filter((s) => s.id !== slideId);
        return remaining[0]?.id || '';
      });
    },
    [allSlides, commitCloudSlides, broadcastSlidesSync]
  );

  const handleUpdateSlideTitle = useCallback(
    async (slideId: string, newTitle: string) => {
      setActionNotice('');
      const target = allSlides.find((s) => s.id === slideId);
      if (!target) return;
      const trimmed = newTitle.trim() || 'Untitled Frame';
      if (target.source === 'cloud') {
        try {
          await updateSupabaseSlideTitle(slideId, trimmed);
          commitCloudSlides((prev) =>
            prev.map((s) => (s.id === slideId ? { ...s, title: trimmed, cardTitle: trimmed } : s))
          );
          broadcastSlidesSync({ action: 'update', slideId, title: trimmed });
        } catch (err) {
          setActionNotice(err instanceof Error ? err.message : 'Failed to update title.');
        }
      } else {
        const updated = { ...target, title: trimmed, cardTitle: trimmed };
        setLocalSlides((prev) => prev.map((s) => (s.id === slideId ? updated : s)));
        await saveCustomSlide(updated);
      }
    },
    [allSlides, commitCloudSlides, broadcastSlidesSync]
  );

  const handleStartSlideshow = useCallback(
    (startSlideId?: string) => {
      if (!startSlideId && settings.shuffleOrder && activePlaylist.length > 1) {
        const randomIdx = Math.floor(Math.random() * activePlaylist.length);
        setPlaybackIndex(randomIdx);
        if (activePlaylist[randomIdx]) {
          setSelectedSlideId(activePlaylist[randomIdx].id);
        }
        setScreen('playback');
        return;
      }
      const targetId = startSlideId || selectedSlideId;
      const idx = activePlaylist.findIndex((s) => s.id === targetId);
      const resolvedIdx = idx >= 0 ? idx : 0;
      setPlaybackIndex(resolvedIdx);
      if (activePlaylist[resolvedIdx]) {
        setSelectedSlideId(activePlaylist[resolvedIdx].id);
      }
      setScreen('playback');
    },
    [activePlaylist, selectedSlideId, settings.shuffleOrder]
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
      authReady={authReady}
      user={user}
      authError={authError}
      actionNotice={actionNotice}
      needsTableSetup={needsTableSetup}
      localUnsyncedCount={localSlides.length}
      isSyncingLocal={isSyncingLocal}
      onAuthSubmit={handleSignInWithEmail}
      onSignOut={handleSignOut}
      onRetryCloudLoad={refreshCloudSlides}
      onSyncLocalSlides={handleSyncLocalSlides}
      onFilterChange={handleFilterChange}
      onSelectSlide={setSelectedSlideId}
      onUpdateSettings={handleUpdateSettings}
      onOpenSettings={() => setScreen('settings')}
      onUpdateSlideTitle={handleUpdateSlideTitle}
      onStartSlideshow={handleStartSlideshow}
      onAddSlides={handleAddSlides}
      onRemoveSlide={handleRemoveSlide}
    />
  );
}
