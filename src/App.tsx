/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel, User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import {
  clampRepeatCount,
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
  fetchSharedSlideMeta,
  fetchSupabasePublicSlides,
  getSlidesSignature,
  OptimizeSlideResult,
  optimizeSupabaseSlideToWebp,
  rowToSlideItem,
  saveSharedBackgroundSound,
  saveSharedSlideMetaEntries,
  SharedBackgroundSoundMeta,
  SupabaseSlideRow,
  updateSupabaseSlideIsNew,
  updateSupabaseSlideRepeatCount,
  updateSupabaseSlideTitle,
} from './data/supabaseSlides';
import { AlbumBrowser } from './components/AlbumBrowser';
import { SlideshowPlayback } from './components/SlideshowPlayback';
import { TransitionSettings } from './components/TransitionSettings';
import { pruneMediaCache } from './utils/mediaCache';

const HIDDEN_BUILTINS_KEY = 'atelier_frame_hidden_builtins_v1';
const SLIDE_REPEATS_KEY = 'atelier_frame_slide_repeats_v1';
const SLIDE_NEW_BADGES_KEY = 'atelier_frame_new_slides_v1';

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

function loadSlideRepeats(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(SLIDE_REPEATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, number> = {};
    for (const [id, val] of Object.entries(parsed)) {
      const clamped = clampRepeatCount(val);
      if (clamped > 1) {
        clean[id] = clamped;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveSlideRepeats(repeats: Record<string, number>): void {
  try {
    window.localStorage.setItem(SLIDE_REPEATS_KEY, JSON.stringify(repeats));
  } catch {
    // Ignore storage errors
  }
}

function loadNewSlideIds(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(SLIDE_NEW_BADGES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, boolean> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (val === true) clean[id] = true;
    }
    return clean;
  } catch {
    return {};
  }
}

function saveNewSlideIds(map: Record<string, boolean>): void {
  try {
    window.localStorage.setItem(SLIDE_NEW_BADGES_KEY, JSON.stringify(map));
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
  const [slideRepeats, setSlideRepeats] = useState<Record<string, number>>(() => loadSlideRepeats());
  const [newSlideIds, setNewSlideIds] = useState<Record<string, boolean>>(() => loadNewSlideIds());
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
  const slideRepeatsRef = useRef<Record<string, number>>(slideRepeats);
  const newSlideIdsRef = useRef<Record<string, boolean>>(newSlideIds);
  const lastMetaWriteAtRef = useRef<number>(0);
  const lastRefreshAtRef = useRef<number>(0);

  cloudSlidesRef.current = cloudSlides;
  localSlidesRef.current = localSlides;
  hiddenBuiltInsRef.current = localHiddenBuiltInIds;
  activeFilterRef.current = activeFilter;
  screenRef.current = screen;
  selectedSlideIdRef.current = selectedSlideId;
  playbackIndexRef.current = playbackIndex;
  slideRepeatsRef.current = slideRepeats;
  newSlideIdsRef.current = newSlideIds;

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
        | { action: 'repeat'; slideId: string; repeatCount: number }
        | { action: 'repeats_sync'; repeats: Record<string, number> }
        | { action: 'new_badge'; slideId: string; isNew: boolean }
        | { action: 'new_badges_sync'; newIds: Record<string, boolean> }
        | { action: 'sound_sync'; backgroundSound: SharedBackgroundSoundMeta }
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
    const fetchStartedAt = Date.now();
    lastRefreshAtRef.current = fetchStartedAt;
    const [res, metaRes] = await Promise.all([
      fetchSupabasePublicSlides(),
      fetchSharedSlideMeta(),
    ]);
    setNeedsTableSetup(res.needsTableSetup);
    if (res.errorMessage) {
      setActionNotice(res.errorMessage);
    } else {
      setActionNotice('');
      const metaIsFresh = fetchStartedAt >= lastMetaWriteAtRef.current;

      let effectiveRepeats = slideRepeatsRef.current;
      let effectiveNewIds = newSlideIdsRef.current;

      if (metaIsFresh && metaRes.found) {
        effectiveRepeats = metaRes.meta.repeats;
        effectiveNewIds = metaRes.meta.newBadges;

        slideRepeatsRef.current = effectiveRepeats;
        newSlideIdsRef.current = effectiveNewIds;

        setSlideRepeats((prev) => {
          const prevKeys = Object.keys(prev);
          const nextKeys = Object.keys(effectiveRepeats);
          const same =
            prevKeys.length === nextKeys.length &&
            nextKeys.every((k) => prev[k] === effectiveRepeats[k]);
          if (same) return prev;
          saveSlideRepeats(effectiveRepeats);
          return effectiveRepeats;
        });

        setNewSlideIds((prev) => {
          const prevKeys = Object.keys(prev);
          const nextKeys = Object.keys(effectiveNewIds);
          const same =
            prevKeys.length === nextKeys.length &&
            nextKeys.every((k) => Boolean(prev[k]) === Boolean(effectiveNewIds[k]));
          if (same) return prev;
          saveNewSlideIds(effectiveNewIds);
          return effectiveNewIds;
        });

        const sharedSound = metaRes.meta.backgroundSound;
        if (sharedSound) {
          setSettings((prev) => {
            const nextSoundId = sharedSound.soundId;
            const nextUrl = sharedSound.url !== undefined ? sharedSound.url : prev.customSoundUrl;
            const nextPath =
              sharedSound.storagePath !== undefined
                ? sharedSound.storagePath
                : prev.customSoundStoragePath;
            const nextName =
              sharedSound.name !== undefined ? sharedSound.name : prev.customSoundName;
            const nextVolume =
              typeof sharedSound.volume === 'number'
                ? sharedSound.volume
                : prev.backgroundSoundVolume;
            const nextInterval =
              sharedSound.intervalMinutes !== undefined
                ? sharedSound.intervalMinutes
                : prev.soundIntervalMinutes;
            const nextPopupUrl =
              sharedSound.popupImageUrl !== undefined
                ? sharedSound.popupImageUrl
                : prev.soundPopupImageUrl;
            const nextPopupPath =
              sharedSound.popupImageStoragePath !== undefined
                ? sharedSound.popupImageStoragePath
                : prev.soundPopupImageStoragePath;
            const nextPopupName =
              sharedSound.popupImageName !== undefined
                ? sharedSound.popupImageName
                : prev.soundPopupImageName;

            if (
              prev.backgroundSoundId === nextSoundId &&
              prev.customSoundUrl === nextUrl &&
              prev.customSoundStoragePath === nextPath &&
              prev.customSoundName === nextName &&
              prev.backgroundSoundVolume === nextVolume &&
              prev.soundIntervalMinutes === nextInterval &&
              prev.soundPopupImageUrl === nextPopupUrl &&
              prev.soundPopupImageStoragePath === nextPopupPath &&
              prev.soundPopupImageName === nextPopupName
            ) {
              return prev;
            }
            const next: SlideshowSettings = {
              ...prev,
              backgroundSoundId: nextSoundId,
              customSoundUrl: nextUrl,
              customSoundStoragePath: nextPath,
              customSoundName: nextName,
              backgroundSoundVolume: nextVolume,
              soundIntervalMinutes: nextInterval,
              soundPopupImageUrl: nextPopupUrl,
              soundPopupImageStoragePath: nextPopupPath,
              soundPopupImageName: nextPopupName,
            };
            saveSettings(next);
            return next;
          });
        }
      }

      const merged = res.slides.map((s) => ({
        ...s,
        repeatCount:
          s.repeatCount !== undefined
            ? s.repeatCount
            : effectiveRepeats[s.id] ?? 1,
        isNew:
          s.isNew !== undefined
            ? s.isNew
            : Boolean(effectiveNewIds[s.id]),
      }));
      commitCloudSlides(merged);
      void pruneMediaCache(new Set(merged.map((s) => s.src)));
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
          | { action: 'repeat'; slideId: string; repeatCount: number }
          | { action: 'repeats_sync'; repeats: Record<string, number> }
          | { action: 'new_badge'; slideId: string; isNew: boolean }
          | { action: 'new_badges_sync'; newIds: Record<string, boolean> }
          | { action: 'sound_sync'; backgroundSound: SharedBackgroundSoundMeta }
          | { action: 'delete'; slideId: string }
          | { action: 'refresh' };

        if (msg.action === 'add' && Array.isArray(msg.slides)) {
          const addedNewMap: Record<string, boolean> = {};
          msg.slides.forEach((s) => {
            if (s && s.id && s.isNew) {
              addedNewMap[s.id] = true;
            }
          });
          if (Object.keys(addedNewMap).length > 0) {
            lastMetaWriteAtRef.current = Date.now();
            setNewSlideIds((prev) => {
              const merged = { ...prev, ...addedNewMap };
              newSlideIdsRef.current = merged;
              saveNewSlideIds(merged);
              return merged;
            });
          }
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
        } else if (msg.action === 'repeat' && msg.slideId) {
          const clamped = clampRepeatCount(msg.repeatCount);
          lastMetaWriteAtRef.current = Date.now();
          setSlideRepeats((prev) => {
            const next = { ...prev };
            if (clamped <= 1) delete next[msg.slideId];
            else next[msg.slideId] = clamped;
            slideRepeatsRef.current = next;
            saveSlideRepeats(next);
            return next;
          });
          commitCloudSlides((prev) =>
            prev.map((s) =>
              s.id === msg.slideId ? { ...s, repeatCount: clamped } : s
            )
          );
        } else if (msg.action === 'repeats_sync' && msg.repeats && typeof msg.repeats === 'object') {
          const clean: Record<string, number> = {};
          for (const [id, val] of Object.entries(msg.repeats)) {
            const c = clampRepeatCount(val);
            if (c > 1) clean[id] = c;
          }
          setSlideRepeats((prev) => {
            const merged = { ...prev, ...clean };
            slideRepeatsRef.current = merged;
            saveSlideRepeats(merged);
            return merged;
          });
        } else if (msg.action === 'new_badge' && msg.slideId) {
          const flag = Boolean(msg.isNew);
          lastMetaWriteAtRef.current = Date.now();
          setNewSlideIds((prev) => {
            const next = { ...prev };
            if (flag) next[msg.slideId] = true;
            else delete next[msg.slideId];
            newSlideIdsRef.current = next;
            saveNewSlideIds(next);
            return next;
          });
          commitCloudSlides((prev) =>
            prev.map((s) =>
              s.id === msg.slideId ? { ...s, isNew: flag } : s
            )
          );
        } else if (msg.action === 'sound_sync' && msg.backgroundSound) {
          const bs = msg.backgroundSound;
          lastMetaWriteAtRef.current = Date.now();
          setSettings((prev) => {
            const next: SlideshowSettings = {
              ...prev,
              backgroundSoundId: bs.soundId,
              customSoundUrl: bs.url !== undefined ? bs.url : prev.customSoundUrl,
              customSoundStoragePath:
                bs.storagePath !== undefined ? bs.storagePath : prev.customSoundStoragePath,
              customSoundName: bs.name !== undefined ? bs.name : prev.customSoundName,
              backgroundSoundVolume:
                typeof bs.volume === 'number' ? bs.volume : prev.backgroundSoundVolume,
              soundIntervalMinutes:
                bs.intervalMinutes !== undefined ? bs.intervalMinutes : prev.soundIntervalMinutes,
              soundPopupImageUrl:
                bs.popupImageUrl !== undefined ? bs.popupImageUrl : prev.soundPopupImageUrl,
              soundPopupImageStoragePath:
                bs.popupImageStoragePath !== undefined
                  ? bs.popupImageStoragePath
                  : prev.soundPopupImageStoragePath,
              soundPopupImageName:
                bs.popupImageName !== undefined ? bs.popupImageName : prev.soundPopupImageName,
            };
            saveSettings(next);
            return next;
          });
        } else if (
          msg.action === 'new_badges_sync' &&
          msg.newIds &&
          typeof msg.newIds === 'object'
        ) {
          const clean: Record<string, boolean> = {};
          for (const [id, val] of Object.entries(msg.newIds)) {
            if (val === true) clean[id] = true;
          }
          setNewSlideIds((prev) => {
            const merged = { ...prev, ...clean };
            saveNewSlideIds(merged);
            return merged;
          });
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
              const hydrated: SlideItem = {
                ...incoming,
                repeatCount:
                  incoming.repeatCount !== undefined
                    ? incoming.repeatCount
                    : slideRepeatsRef.current[incoming.id] ?? 1,
                isNew:
                  incoming.isNew !== undefined
                    ? incoming.isNew
                    : Boolean(newSlideIdsRef.current[incoming.id]),
              };
              commitCloudSlides((prev) =>
                prev.some((s) => s.id === hydrated.id) ? prev : [hydrated, ...prev]
              );
            }
          } else if (change.eventType === 'UPDATE' && change.new) {
            const row = change.new as SupabaseSlideRow;
            const updated = rowToSlideItem(row);
            const hydrated: SlideItem = {
              ...updated,
              repeatCount:
                updated.repeatCount !== undefined
                  ? updated.repeatCount
                  : slideRepeatsRef.current[updated.id] ?? 1,
              isNew:
                updated.isNew !== undefined
                  ? updated.isNew
                  : Boolean(newSlideIdsRef.current[updated.id]),
            };
            commitCloudSlides((prev) =>
              row.visibility === 'public'
                ? prev.some((s) => s.id === hydrated.id)
                  ? prev.map((s) => (s.id === hydrated.id ? hydrated : s))
                  : [hydrated, ...prev]
                : prev.filter((s) => s.id !== hydrated.id)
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

    const REFRESH_COOLDOWN_MS = 30_000;

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastRefreshAtRef.current >= REFRESH_COOLDOWN_MS) {
          refreshCloudSlides();
        }
      }
    };

    const handleFocus = () => {
      if (Date.now() - lastRefreshAtRef.current >= REFRESH_COOLDOWN_MS) {
        refreshCloudSlides();
      }
    };

    const handleOnline = () => {
      refreshCloudSlides();
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);

    // Lightweight silent background sync fallback (Realtime handles instant live updates)
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshCloudSlides();
      }
    }, 300_000);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      syncChannelRef.current = null;
      supabase?.removeChannel(channel);
    };
  }, [refreshCloudSlides, commitCloudSlides]);

  const hiddenBuiltInSet = useMemo(() => new Set(localHiddenBuiltInIds), [localHiddenBuiltInIds]);

  const allSlides = useMemo(() => {
    const builtIns = SLIDES.filter((s) => !hiddenBuiltInSet.has(s.id));
    return [...cloudSlides, ...localSlides, ...builtIns].map((slide) => ({
      ...slide,
      repeatCount: clampRepeatCount(slide.repeatCount ?? slideRepeats[slide.id] ?? 1),
      isNew: Boolean(slide.isNew ?? newSlideIds[slide.id]),
    }));
  }, [cloudSlides, localSlides, hiddenBuiltInSet, slideRepeats, newSlideIds]);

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

  const soundSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (soundSyncTimerRef.current !== null) {
        window.clearTimeout(soundSyncTimerRef.current);
      }
    };
  }, []);

  const handleUpdateSettings = useCallback(
    (patch: Partial<SlideshowSettings>) => {
      const touchesSound =
        'backgroundSoundId' in patch ||
        'backgroundSoundVolume' in patch ||
        'soundIntervalMinutes' in patch ||
        'customSoundName' in patch ||
        'customSoundUrl' in patch ||
        'customSoundStoragePath' in patch ||
        'soundPopupImageUrl' in patch ||
        'soundPopupImageStoragePath' in patch ||
        'soundPopupImageName' in patch;

      setSettings((prev) => {
        const next = { ...prev, ...patch };
        saveSettings(next);

        if (touchesSound) {
          const payload: SharedBackgroundSoundMeta = {
            soundId: next.backgroundSoundId,
            url: next.customSoundUrl || '',
            storagePath: next.customSoundStoragePath || '',
            name: next.customSoundName || '',
            volume: next.backgroundSoundVolume,
            intervalMinutes: next.soundIntervalMinutes,
            popupImageUrl: next.soundPopupImageUrl || '',
            popupImageStoragePath: next.soundPopupImageStoragePath || '',
            popupImageName: next.soundPopupImageName || '',
            updatedAt: Date.now(),
          };
          lastMetaWriteAtRef.current = payload.updatedAt;
          const isVolumeOnly =
            Object.keys(patch).length === 1 && 'backgroundSoundVolume' in patch;

          const flush = () => {
            broadcastSlidesSync({ action: 'sound_sync', backgroundSound: payload });
            saveSharedBackgroundSound(payload).catch(() => {});
          };

          if (soundSyncTimerRef.current !== null) {
            window.clearTimeout(soundSyncTimerRef.current);
            soundSyncTimerRef.current = null;
          }

          if (isVolumeOnly) {
            soundSyncTimerRef.current = window.setTimeout(flush, 350);
          } else {
            flush();
          }
        }

        return next;
      });
    },
    [broadcastSlidesSync]
  );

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
        const repeatAdditions: Record<string, number> = {};
        const newBadgeAdditions: Record<string, boolean> = {};
        const metaEntries: Array<{ slideId: string; isNew?: boolean; repeatCount?: number }> = [];
        createdSlides.forEach((s) => {
          const r = clampRepeatCount(s.repeatCount);
          if (r > 1) repeatAdditions[s.id] = r;
          if (s.isNew) newBadgeAdditions[s.id] = true;
          if (r > 1 || s.isNew) {
            metaEntries.push({
              slideId: s.id,
              ...(s.isNew ? { isNew: true } : {}),
              ...(r > 1 ? { repeatCount: r } : {}),
            });
          }
        });
        if (metaEntries.length > 0) {
          lastMetaWriteAtRef.current = Date.now();
        }
        if (Object.keys(repeatAdditions).length > 0) {
          setSlideRepeats((prev) => {
            const next = { ...prev, ...repeatAdditions };
            slideRepeatsRef.current = next;
            saveSlideRepeats(next);
            return next;
          });
        }
        if (Object.keys(newBadgeAdditions).length > 0) {
          setNewSlideIds((prev) => {
            const next = { ...prev, ...newBadgeAdditions };
            newSlideIdsRef.current = next;
            saveNewSlideIds(next);
            return next;
          });
        }
        commitCloudSlides((prev) => [...createdSlides, ...prev]);
        setSelectedSlideId(createdSlides[0].id);
        setNeedsTableSetup(false);
        broadcastSlidesSync({ action: 'add', slides: createdSlides });
        if (metaEntries.length > 0) {
          saveSharedSlideMetaEntries(metaEntries).catch(() => {});
        }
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
          if (newSlideIdsRef.current[slideId] || slideRepeatsRef.current[slideId]) {
            lastMetaWriteAtRef.current = Date.now();
            setNewSlideIds((prev) => {
              if (!prev[slideId]) return prev;
              const next = { ...prev };
              delete next[slideId];
              newSlideIdsRef.current = next;
              saveNewSlideIds(next);
              return next;
            });
            setSlideRepeats((prev) => {
              if (!prev[slideId]) return prev;
              const next = { ...prev };
              delete next[slideId];
              slideRepeatsRef.current = next;
              saveSlideRepeats(next);
              return next;
            });
            saveSharedSlideMetaEntries([{ slideId, isNew: false, repeatCount: 1 }]).catch(() => {});
          }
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

  const handleUpdateSlideRepeatCount = useCallback(
    async (slideId: string, repeatCount: number) => {
      setActionNotice('');
      const clamped = clampRepeatCount(repeatCount);
      const target = allSlides.find((s) => s.id === slideId);
      if (!target) return;

      lastMetaWriteAtRef.current = Date.now();
      setSlideRepeats((prev) => {
        const next = { ...prev };
        if (clamped <= 1) delete next[slideId];
        else next[slideId] = clamped;
        slideRepeatsRef.current = next;
        saveSlideRepeats(next);
        return next;
      });

      if (target.source === 'cloud') {
        commitCloudSlides((prev) =>
          prev.map((s) => (s.id === slideId ? { ...s, repeatCount: clamped } : s))
        );
        broadcastSlidesSync({ action: 'repeat', slideId, repeatCount: clamped });
        try {
          await Promise.all([
            saveSharedSlideMetaEntries([{ slideId, repeatCount: clamped }]),
            updateSupabaseSlideRepeatCount(slideId, clamped).catch(() => ({ persistedToDb: false })),
          ]);
        } catch (err) {
          setActionNotice(
            err instanceof Error ? err.message : 'Failed to update repeat count.'
          );
        }
      } else {
        const updated = { ...target, repeatCount: clamped };
        setLocalSlides((prev) => prev.map((s) => (s.id === slideId ? updated : s)));
        await saveCustomSlide(updated);
      }
    },
    [allSlides, commitCloudSlides, broadcastSlidesSync]
  );

  const handleUpdateSlideIsNew = useCallback(
    async (slideId: string, isNew: boolean) => {
      setActionNotice('');
      const target = allSlides.find((s) => s.id === slideId);
      if (!target) return;

      lastMetaWriteAtRef.current = Date.now();
      setNewSlideIds((prev) => {
        const next = { ...prev };
        if (isNew) next[slideId] = true;
        else delete next[slideId];
        newSlideIdsRef.current = next;
        saveNewSlideIds(next);
        return next;
      });

      if (target.source === 'cloud') {
        commitCloudSlides((prev) =>
          prev.map((s) => (s.id === slideId ? { ...s, isNew } : s))
        );
        broadcastSlidesSync({ action: 'new_badge', slideId, isNew });
        try {
          await Promise.all([
            saveSharedSlideMetaEntries([{ slideId, isNew }]),
            updateSupabaseSlideIsNew(slideId, isNew).catch(() => ({ persistedToDb: false })),
          ]);
        } catch (err) {
          setActionNotice(
            err instanceof Error ? err.message : 'Failed to update ថ្មី!! sticker.'
          );
        }
      } else {
        const updated = { ...target, isNew };
        setLocalSlides((prev) => prev.map((s) => (s.id === slideId ? updated : s)));
        await saveCustomSlide(updated);
      }
    },
    [allSlides, commitCloudSlides, broadcastSlidesSync]
  );

  const handleOptimizeSlideToWebp = useCallback(
    async (slide: SlideItem): Promise<OptimizeSlideResult> => {
      const result = await optimizeSupabaseSlideToWebp(slide, user?.id ?? null);
      if (result.replaced && result.newSlide) {
        const newSlide = result.newSlide;
        const repeatCount = clampRepeatCount(slide.repeatCount);
        const isNew = Boolean(slide.isNew);
        const metaEntries: Array<{ slideId: string; isNew?: boolean; repeatCount?: number }> = [];

        if (isNew || repeatCount > 1) {
          metaEntries.push({ slideId: slide.id, isNew: false, repeatCount: 1 });
          metaEntries.push({
            slideId: newSlide.id,
            ...(isNew ? { isNew: true } : {}),
            ...(repeatCount > 1 ? { repeatCount } : {}),
          });
          lastMetaWriteAtRef.current = Date.now();
          if (isNew) {
            setNewSlideIds((prev) => {
              const next = { ...prev };
              delete next[slide.id];
              next[newSlide.id] = true;
              newSlideIdsRef.current = next;
              saveNewSlideIds(next);
              return next;
            });
          }
          if (repeatCount > 1) {
            setSlideRepeats((prev) => {
              const next = { ...prev };
              delete next[slide.id];
              next[newSlide.id] = repeatCount;
              slideRepeatsRef.current = next;
              saveSlideRepeats(next);
              return next;
            });
          }
          await saveSharedSlideMetaEntries(metaEntries).catch(() => {});
        }

        commitCloudSlides((prev) =>
          prev.map((s) => (s.id === slide.id ? newSlide : s))
        );
        setSelectedSlideId((prevId) => (prevId === slide.id ? newSlide.id : prevId));
        broadcastSlidesSync({ action: 'delete', slideId: slide.id });
        broadcastSlidesSync({ action: 'add', slides: [newSlide] });
      }
      return result;
    },
    [user?.id, commitCloudSlides, broadcastSlidesSync]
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
      onUpdateSlideRepeatCount={handleUpdateSlideRepeatCount}
      onUpdateSlideIsNew={handleUpdateSlideIsNew}
      onStartSlideshow={handleStartSlideshow}
      onAddSlides={handleAddSlides}
      onRemoveSlide={handleRemoveSlide}
      onOptimizeSlideToWebp={handleOptimizeSlideToWebp}
    />
  );
}
