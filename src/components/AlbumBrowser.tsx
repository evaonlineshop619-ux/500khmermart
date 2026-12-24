import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  clampRepeatCount,
  CollectionCategory,
  createShuffledDeck,
  isVideoSrc,
  MAX_REPEAT_PER_ROUND,
  SLIDE_CONSTRAINTS,
  SlideItem,
  SlideshowSettings,
} from '../data/slides';
import {
  CreateSupabaseSlideInput,
  isOptimizableCloudImage,
  OptimizeSlideResult,
} from '../data/supabaseSlides';
import { SlideImage } from './SlideImage';
import { NewSticker } from './NewSticker';
import { ChristmasFrame } from './ChristmasFrame';

interface AlbumBrowserProps {
  slides: SlideItem[];
  activeFilter: CollectionCategory;
  selectedSlideId: string;
  settings: SlideshowSettings;
  authReady: boolean;
  user: User | null;
  authError: string;
  actionNotice: string;
  needsTableSetup: boolean;
  localUnsyncedCount: number;
  isSyncingLocal: boolean;
  onAuthSubmit: (
    email: string,
    password: string,
    mode: 'signin' | 'signup'
  ) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onRetryCloudLoad: () => Promise<void>;
  onSyncLocalSlides: () => Promise<void>;
  onFilterChange: (filter: CollectionCategory) => void;
  onSelectSlide: (slideId: string) => void;
  onUpdateSettings: (patch: Partial<SlideshowSettings>) => void;
  onOpenSettings: () => void;
  onStartSlideshow: (startSlideId?: string) => void;
  onUpdateSlideTitle: (slideId: string, newTitle: string) => void | Promise<void>;
  onUpdateSlideRepeatCount: (slideId: string, repeatCount: number) => void | Promise<void>;
  onUpdateSlideIsNew: (slideId: string, isNew: boolean) => void | Promise<void>;
  onAddSlides: (inputs: Omit<CreateSupabaseSlideInput, 'ownerId'>[]) => Promise<void>;
  onRemoveSlide: (slideId: string) => void | Promise<void>;
  onOptimizeSlideToWebp: (slide: SlideItem) => Promise<OptimizeSlideResult>;
}

const SUPABASE_SETUP_SQL = `create table if not exists public.slides (
  id text primary key,
  title text not null,
  card_title text not null,
  location text not null default 'Published Album',
  card_location text not null default 'Published Album',
  category text not null default 'campaigns',
  collection_label text not null default 'Studio Campaigns',
  src text not null,
  storage_path text,
  visibility text not null default 'public',
  owner_id uuid references auth.users(id),
  repeat_count integer not null default 1,
  is_new boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.slides add column if not exists card_title text not null default 'Untitled Frame';
alter table public.slides add column if not exists location text not null default 'Published Album';
alter table public.slides add column if not exists card_location text not null default 'Published Album';
alter table public.slides add column if not exists category text not null default 'campaigns';
alter table public.slides add column if not exists collection_label text not null default 'Studio Campaigns';
alter table public.slides add column if not exists storage_path text;
alter table public.slides add column if not exists visibility text not null default 'public';
alter table public.slides add column if not exists owner_id uuid references auth.users(id);
alter table public.slides add column if not exists repeat_count integer not null default 1;
alter table public.slides add column if not exists is_new boolean not null default false;
alter table public.slides add column if not exists created_at timestamptz not null default now();

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.slides to anon, authenticated;

alter table public.slides enable row level security;

drop policy if exists "Public read slides" on public.slides;
create policy "Public read slides" on public.slides
  for select to anon, authenticated using (visibility = 'public');

drop policy if exists "Allow insert slides" on public.slides;
create policy "Allow insert slides" on public.slides
  for insert to anon, authenticated with check (true);

drop policy if exists "Allow update slides" on public.slides;
create policy "Allow update slides" on public.slides
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow delete slides" on public.slides;
create policy "Allow delete slides" on public.slides
  for delete to anon, authenticated using (true);

do $$
begin
  alter publication supabase_realtime add table public.slides;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

drop policy if exists "Public read album-photos" on storage.objects;
create policy "Public read album-photos" on storage.objects
  for select to anon, authenticated using (bucket_id = 'album-photos');

drop policy if exists "Allow upload album-photos" on storage.objects;
create policy "Allow upload album-photos" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'album-photos');

drop policy if exists "Allow delete album-photos" on storage.objects;
create policy "Allow delete album-photos" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'album-photos');`;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatFilenameToTitle(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'Uploaded Frame';
  return base
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .slice(0, SLIDE_CONSTRAINTS.TITLE_MAX);
}

function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AlbumBrowser: React.FC<AlbumBrowserProps> = ({
  slides,
  activeFilter,
  selectedSlideId,
  settings,
  authReady,
  user,
  authError,
  actionNotice,
  needsTableSetup,
  localUnsyncedCount,
  isSyncingLocal,
  onAuthSubmit,
  onSignOut,
  onRetryCloudLoad,
  onSyncLocalSlides,
  onSelectSlide,
  onUpdateSettings,
  onOpenSettings,
  onStartSlideshow,
  onUpdateSlideTitle,
  onUpdateSlideRepeatCount,
  onUpdateSlideIsNew,
  onAddSlides,
  onRemoveSlide,
  onOptimizeSlideToWebp,
}) => {
  const filteredSlides = useMemo(() => {
    if (activeFilter === 'all') return slides;
    return slides.filter((s) => s.category === activeFilter);
  }, [slides, activeFilter]);

  const optimizableSlides = useMemo(
    () => slides.filter((s) => isOptimizableCloudImage(s)),
    [slides]
  );
  const [isOptimizeModalOpen, setIsOptimizeModalOpen] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeDone, setOptimizeDone] = useState(false);
  const [optimizeProgress, setOptimizeProgress] = useState({
    current: 0,
    total: 0,
    converted: 0,
    skipped: 0,
    failed: 0,
    savedBytes: 0,
    currentTitle: '',
    lastError: '',
  });
  const cancelOptimizeRef = useRef(false);

  const openOptimizeModal = () => {
    setOptimizeDone(false);
    setOptimizeProgress({
      current: 0,
      total: optimizableSlides.length,
      converted: 0,
      skipped: 0,
      failed: 0,
      savedBytes: 0,
      currentTitle: '',
      lastError: '',
    });
    setIsOptimizeModalOpen(true);
  };

  const handleStartBatchOptimize = async () => {
    const queue = [...optimizableSlides];
    if (queue.length === 0) return;

    cancelOptimizeRef.current = false;
    setIsOptimizing(true);
    setOptimizeDone(false);

    let converted = 0;
    let skipped = 0;
    let failed = 0;
    let savedBytes = 0;
    let lastError = '';

    setOptimizeProgress({
      current: 0,
      total: queue.length,
      converted: 0,
      skipped: 0,
      failed: 0,
      savedBytes: 0,
      currentTitle: queue[0]?.cardTitle || '',
      lastError: '',
    });

    for (let i = 0; i < queue.length; i += 1) {
      if (cancelOptimizeRef.current) break;
      const slide = queue[i];
      setOptimizeProgress({
        current: i + 1,
        total: queue.length,
        converted,
        skipped,
        failed,
        savedBytes,
        currentTitle: slide.cardTitle || slide.title,
        lastError,
      });

      try {
        const res = await onOptimizeSlideToWebp(slide);
        if (res.replaced) {
          converted += 1;
          savedBytes += res.savedBytes;
        } else {
          skipped += 1;
        }
      } catch (err) {
        failed += 1;
        lastError = err instanceof Error ? err.message : 'Conversion failed';
      }

      setOptimizeProgress({
        current: i + 1,
        total: queue.length,
        converted,
        skipped,
        failed,
        savedBytes,
        currentTitle: slide.cardTitle || slide.title,
        lastError,
      });
    }

    setIsOptimizing(false);
    setOptimizeDone(true);
  };

  const totalRoundSlots = useMemo(
    () => filteredSlides.reduce((sum, s) => sum + clampRepeatCount(s.repeatCount), 0),
    [filteredSlides]
  );

  const featuredSlide = useMemo(() => {
    const found = filteredSlides.find((s) => s.id === selectedSlideId);
    return found || filteredSlides[0] || slides[0] || null;
  }, [filteredSlides, selectedSlideId, slides]);

  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [prevPreviewSlide, setPrevPreviewSlide] = useState<SlideItem | null>(null);
  const [previewDirection, setPreviewDirection] = useState<'next' | 'prev'>('next');
  const [isPreviewTransitioning, setIsPreviewTransitioning] = useState(false);
  const previewTransitionTimerRef = useRef<number | null>(null);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    try {
      const saved = window.localStorage.getItem('atelier_frame_album_view_mode_v2');
      return saved === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });

  const handleViewModeChange = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    try {
      window.localStorage.setItem('atelier_frame_album_view_mode_v2', mode);
    } catch {
      // Ignore storage errors
    }
  };

  // Edit Title, Repeat & NEW! Sticker Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingSlide, setEditingSlide] = useState<SlideItem | null>(null);
  const [editTitleInput, setEditTitleInput] = useState('');
  const [editRepeatInput, setEditRepeatInput] = useState<number>(1);
  const [editIsNewInput, setEditIsNewInput] = useState<boolean>(false);
  const [isSavingTitle, setIsSavingTitle] = useState(false);

  const openEditModal = (slide: SlideItem) => {
    setEditingSlide(slide);
    setEditTitleInput(slide.title);
    setEditRepeatInput(clampRepeatCount(slide.repeatCount));
    setEditIsNewInput(Boolean(slide.isNew));
    setIsEditModalOpen(true);
  };

  const handleConfirmEditTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlide) return;
    setIsSavingTitle(true);
    try {
      if (editTitleInput.trim() !== editingSlide.title) {
        await onUpdateSlideTitle(editingSlide.id, editTitleInput);
      }
      if (editRepeatInput !== clampRepeatCount(editingSlide.repeatCount)) {
        await onUpdateSlideRepeatCount(editingSlide.id, editRepeatInput);
      }
      if (editIsNewInput !== Boolean(editingSlide.isNew)) {
        await onUpdateSlideIsNew(editingSlide.id, editIsNewInput);
      }
      setIsEditModalOpen(false);
      setEditingSlide(null);
    } finally {
      setIsSavingTitle(false);
    }
  };

  // Add Photo Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadUrl, setUploadUrl] = useState('');
  const [uploadRepeatCount, setUploadRepeatCount] = useState<number>(1);
  const [uploadIsNew, setUploadIsNew] = useState<boolean>(true);
  const [stagedFiles, setStagedFiles] = useState<
    { name: string; file: File; previewUrl: string }[]
  >([]);
  const [uploadError, setUploadError] = useState('');
  const [isSavingSlides, setIsSavingSlides] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auth Modal State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);

  // SQL Copy State
  const [copiedSql, setCopiedSql] = useState(false);

  const previewIndex = useMemo(() => {
    const idx = filteredSlides.findIndex((s) => s.id === featuredSlide?.id);
    return idx >= 0 ? idx : 0;
  }, [filteredSlides, featuredSlide]);

  const revokeStagedPreviews = useCallback(
    (items: { previewUrl: string }[]) => {
      items.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
      });
    },
    []
  );

  useEffect(() => {
    return () => {
      revokeStagedPreviews(stagedFiles);
    };
  }, [stagedFiles, revokeStagedPreviews]);

  const previewDeckRef = useRef<number[]>([]);
  const previewDeckPosRef = useRef<number>(0);

  useEffect(() => {
    previewDeckRef.current = createShuffledDeck(filteredSlides.length, previewIndex);
    previewDeckPosRef.current = 0;
  }, [filteredSlides.length, settings.shuffleOrder]);

  const stepPreview = useCallback(
    (delta: number) => {
      if (filteredSlides.length <= 1 || !featuredSlide) return;

      let nextIdx: number;
      if (settings.shuffleOrder) {
        let deck = previewDeckRef.current;
        if (deck.length !== filteredSlides.length) {
          deck = createShuffledDeck(filteredSlides.length, previewIndex);
          previewDeckRef.current = deck;
          previewDeckPosRef.current = 0;
        }
        let nextPos = previewDeckPosRef.current + (delta >= 0 ? 1 : -1);
        if (nextPos >= deck.length) {
          const fresh = createShuffledDeck(filteredSlides.length);
          if (fresh.length > 1 && fresh[0] === previewIndex) {
            [fresh[0], fresh[1]] = [fresh[1], fresh[0]];
          }
          previewDeckRef.current = fresh;
          previewDeckPosRef.current = 0;
          nextIdx = fresh[0];
        } else {
          if (nextPos < 0) nextPos = deck.length - 1;
          previewDeckPosRef.current = nextPos;
          nextIdx = deck[nextPos];
        }
      } else {
        nextIdx = (previewIndex + delta + filteredSlides.length) % filteredSlides.length;
      }

      const nextSlide = filteredSlides[nextIdx];
      if (!nextSlide || nextSlide.id === featuredSlide.id) return;

      setPreviewDirection(delta >= 0 ? 'next' : 'prev');
      if (settings.transitionStyle !== 'Instant Cut') {
        setPrevPreviewSlide(featuredSlide);
        setIsPreviewTransitioning(true);
        if (previewTransitionTimerRef.current !== null) {
          window.clearTimeout(previewTransitionTimerRef.current);
        }
        previewTransitionTimerRef.current = window.setTimeout(() => {
          setIsPreviewTransitioning(false);
          setPrevPreviewSlide(null);
        }, settings.speedMs);
      } else {
        setIsPreviewTransitioning(false);
        setPrevPreviewSlide(null);
      }

      onSelectSlide(nextSlide.id);
    },
    [
      filteredSlides,
      previewIndex,
      featuredSlide,
      settings.shuffleOrder,
      settings.transitionStyle,
      settings.speedMs,
      onSelectSlide,
    ]
  );

  useEffect(() => {
    return () => {
      if (previewTransitionTimerRef.current !== null) {
        window.clearTimeout(previewTransitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isPreviewPlaying || isAddModalOpen || isAuthModalOpen || filteredSlides.length <= 1) {
      return;
    }
    const previewIntervalMs = Math.min(settings.intervalSeconds, 4) * 1000;
    const timer = window.setInterval(() => {
      stepPreview(1);
    }, previewIntervalMs);
    return () => window.clearInterval(timer);
  }, [
    isPreviewPlaying,
    isAddModalOpen,
    isAuthModalOpen,
    filteredSlides.length,
    settings.intervalSeconds,
    stepPreview,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAddModalOpen || isAuthModalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setIsAddModalOpen(false);
          setIsAuthModalOpen(false);
        }
        return;
      }
      if (filteredSlides.length === 0 || !featuredSlide) return;
      const currentIdx = Math.max(
        0,
        filteredSlides.findIndex((s) => s.id === featuredSlide.id)
      );

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (currentIdx + 1) % filteredSlides.length;
        onSelectSlide(filteredSlides[nextIdx].id);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (currentIdx - 1 + filteredSlides.length) % filteredSlides.length;
        onSelectSlide(filteredSlides[prevIdx].id);
      } else if (e.key === ' ') {
        if (document.activeElement === document.body) {
          e.preventDefault();
          setIsPreviewPlaying((prev) => !prev);
        }
      } else if (e.key === 'Enter' && document.activeElement === document.body) {
        e.preventDefault();
        onStartSlideshow(featuredSlide.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isAddModalOpen,
    isAuthModalOpen,
    filteredSlides,
    featuredSlide,
    onSelectSlide,
    onStartSlideshow,
  ]);

  const openAddModal = () => {
    setUploadTitle('');
    setUploadUrl('');
    setUploadRepeatCount(1);
    setUploadIsNew(true);
    setStagedFiles([]);
    setUploadError('');
    setIsAddModalOpen(true);
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError('');
    const mediaFiles = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );
    if (mediaFiles.length === 0) {
      setUploadError('Please choose a valid photo or video file (JPG, PNG, WebP, MP4, WebM, etc.).');
      return;
    }

    const oversized = mediaFiles.find((f) => f.size > 100 * 1024 * 1024);
    if (oversized) {
      setUploadError(`${oversized.name} exceeds the 100 MB limit.`);
      return;
    }

    const staged = mediaFiles.map((file) => ({
      name: file.name,
      file,
      previewUrl: URL.createObjectURL(file),
      isVideo: file.type.startsWith('video/'),
    }));
    setStagedFiles(staged);
    setUploadUrl('');
    if (staged.length === 1 && !uploadTitle.trim()) {
      setUploadTitle(formatFilenameToTitle(staged[0].name));
    }
  };

  const handleConfirmAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');
    setIsSavingSlides(true);
    try {
      if (stagedFiles.length > 0) {
        const inputs: Omit<CreateSupabaseSlideInput, 'ownerId'>[] = stagedFiles.map((item) => {
          const rawTitle =
            stagedFiles.length === 1 && uploadTitle.trim()
              ? uploadTitle.trim()
              : formatFilenameToTitle(item.name);
          return {
            file: item.file,
            title: rawTitle.slice(0, SLIDE_CONSTRAINTS.TITLE_MAX),
            location: 'Published Album',
            repeatCount: uploadRepeatCount,
            isNew: uploadIsNew,
          };
        });
        await onAddSlides(inputs);
        setIsAddModalOpen(false);
        return;
      }

      const trimmedUrl = uploadUrl.trim();
      if (!trimmedUrl) {
        setUploadError('Select a photo/video file or paste a media URL.');
        return;
      }
      if (!/^https?:\/\/.+/.test(trimmedUrl)) {
        setUploadError('Please enter a valid public https:// or http:// URL.');
        return;
      }

      const finalTitle = (uploadTitle.trim() || 'Custom Studio Frame').slice(
        0,
        SLIDE_CONSTRAINTS.TITLE_MAX
      );
      await onAddSlides([
        {
          url: trimmedUrl,
          title: finalTitle,
          location: 'Published Album',
          repeatCount: uploadRepeatCount,
          isNew: uploadIsNew,
        },
      ]);
      setIsAddModalOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setIsSavingSlides(false);
    }
  };

  const handleAuthFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAuthSubmitting(true);
    const ok = await onAuthSubmit(authEmail.trim(), authPassword, authMode);
    setIsAuthSubmitting(false);
    if (ok) {
      setIsAuthModalOpen(false);
      setAuthPassword('');
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Ignore clipboard error
    }
  };

  const previewFitClass = settings.fitPhoto ? 'object-contain' : 'object-cover';
  const previewProgressPercent =
    filteredSlides.length > 0 ? ((previewIndex + 1) / filteredSlides.length) * 100 : 100;
  const modalPreviewSrc = stagedFiles[0]?.previewUrl || uploadUrl.trim();

  return (
    <div className="min-h-screen w-full bg-dark-surface px-6 md:px-tv-safe py-gutter-xl flex flex-col justify-between gap-gutter-lg">
      {/* Top TV Header */}
      <header className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm shrink-0">
            <span
              className="material-symbols-outlined text-headline-lg text-dark-secondary"
              aria-hidden="true"
            >
              tv_displays
            </span>
            <h1 className="font-headline text-headline-md text-dark-on-surface whitespace-nowrap">
              500 Mart Slide
            </h1>
          </div>

          {/* Right Actions */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 md:gap-gutter-md">
            <span className="shrink-0 font-mono text-[10px] sm:text-mono-md text-dark-secondary px-2 py-1 sm:px-3 sm:py-1.5 rounded-full bg-dark-surface-container border border-dark-outline-variant tabular-nums whitespace-nowrap">
              16:9 · TV NATIVE
            </span>

            {authReady &&
              (user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  title={user.email || 'Signed in'}
                  className="shrink-0 inline-flex items-center gap-1 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-full bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant font-label text-xs sm:text-label-sm transition-colors duration-focus-snap hover:border-dark-primary cursor-pointer whitespace-nowrap"
                >
                  <span
                    className="material-symbols-outlined text-sm sm:text-title-md text-dark-tertiary"
                    aria-hidden="true"
                  >
                    verified_user
                  </span>
                  <span className="max-w-24 sm:max-w-36 truncate">{user.email || 'Account'}</span>
                  <span className="text-dark-on-surface-variant">· Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  className="shrink-0 inline-flex items-center gap-1 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-full bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant font-label text-xs sm:text-label-lg transition-colors duration-focus-snap hover:border-dark-primary cursor-pointer whitespace-nowrap"
                >
                  <span
                    className="material-symbols-outlined text-sm sm:text-title-md text-dark-secondary"
                    aria-hidden="true"
                  >
                    login
                  </span>
                  <span>Sign In</span>
                </button>
              ))}

            {optimizableSlides.length > 0 && (
              <button
                type="button"
                onClick={openOptimizeModal}
                className="shrink-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2.5 md:px-4 md:py-3 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-xs sm:text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:border-emerald-400 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap cursor-pointer"
                title="Convert old PNG/JPG photos to smaller WebP files"
              >
                <span
                  className="material-symbols-outlined text-sm sm:text-title-md text-emerald-400"
                  aria-hidden="true"
                >
                  compress
                </span>
                <span>WebP ({optimizableSlides.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2.5 md:px-5 md:py-3 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-xs sm:text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary hover:bg-dark-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-sm sm:text-title-md text-dark-secondary"
                aria-hidden="true"
              >
                tune
              </span>
              <span>Transition Settings</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2.5 md:px-5 md:py-3 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-xs sm:text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary hover:bg-dark-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-sm sm:text-title-md text-dark-secondary"
                aria-hidden="true"
              >
                video_library
              </span>
              <span>Add Photos & Videos</span>
            </button>
            <button
              type="button"
              onClick={() => onStartSlideshow()}
              className="shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 px-3 py-1.5 sm:px-5 sm:py-2.5 md:px-6 md:py-3 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-xs sm:text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary hover:text-dark-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm sm:text-title-md" aria-hidden="true">
                play_arrow
              </span>
              <span>Start Slideshow</span>
            </button>
          </div>
        </div>

        {(needsTableSetup || actionNotice || localUnsyncedCount > 0) && (
          <div className="flex flex-col gap-3 px-4 py-3 rounded-sm bg-dark-surface-container border border-dark-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-body text-body-md text-dark-on-surface-variant">
                {needsTableSetup
                  ? 'Supabase table "slides" needs setup SQL or permissions. Run the SQL in your Supabase SQL Editor, then click Check Again.'
                  : actionNotice ||
                    `${localUnsyncedCount} local photo${localUnsyncedCount === 1 ? '' : 's'} saved only on this device.`}
              </span>
              <div className="flex items-center gap-2">
                {needsTableSetup && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-sm hover:border-dark-primary transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        content_copy
                      </span>
                      <span>{copiedSql ? 'Copied SQL' : 'Copy Setup SQL'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onRetryCloudLoad}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Check Again</span>
                    </button>
                  </>
                )}
                {!needsTableSetup && localUnsyncedCount > 0 && (
                  <button
                    type="button"
                    disabled={isSyncingLocal}
                    onClick={onSyncLocalSlides}
                    className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      cloud_upload
                    </span>
                    <span>
                      {isSyncingLocal ? 'Publishing...' : 'Publish to Supabase'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Featured Lobby Showcase Banner with Live Slideshow Preview */}
      {featuredSlide && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center p-5 rounded-sm bg-dark-surface-container-low border border-dark-outline-variant">
          <div className="lg:col-span-4 aspect-video rounded-xs overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest relative group/preview">
            {/* Outgoing Preview Frame */}
            {isPreviewTransitioning && prevPreviewSlide && settings.transitionStyle === 'Slide Push' && (
              <div
                className="absolute inset-0 z-10 w-full h-full flex items-center justify-center pointer-events-none"
                style={{
                  animation: `${
                    previewDirection === 'next' ? 'slide-push-out-next' : 'slide-push-out-prev'
                  } ${settings.speedMs}ms ease-in-out forwards`,
                }}
              >
                <SlideImage
                  src={prevPreviewSlide.src}
                  mediaType={prevPreviewSlide.mediaType}
                  alt={prevPreviewSlide.title}
                  title={prevPreviewSlide.title}
                  location={prevPreviewSlide.location}
                  className={`w-full h-full ${previewFitClass}`}
                />
              </div>
            )}
            {isPreviewTransitioning && prevPreviewSlide && settings.transitionStyle !== 'Slide Push' && (
              <div
                className="absolute inset-0 z-10 w-full h-full flex items-center justify-center pointer-events-none opacity-100"
              >
                <SlideImage
                  src={prevPreviewSlide.src}
                  mediaType={prevPreviewSlide.mediaType}
                  alt={prevPreviewSlide.title}
                  title={prevPreviewSlide.title}
                  location={prevPreviewSlide.location}
                  className={`w-full h-full ${previewFitClass}`}
                />
              </div>
            )}

            {/* Active Preview Frame */}
            <div
              key={featuredSlide.id}
              className="absolute inset-0 z-20 w-full h-full flex items-center justify-center"
              style={{
                animation:
                  settings.transitionStyle === 'Slide Push' && isPreviewTransitioning
                    ? `${
                        previewDirection === 'next' ? 'slide-push-in-next' : 'slide-push-in-prev'
                      } ${settings.speedMs}ms ease-in-out forwards`
                    : (settings.transitionStyle === 'Crossfade' || settings.transitionStyle === 'Gentle Pan & Zoom') && isPreviewTransitioning
                    ? `slide-fade-in ${settings.speedMs}ms ease-in-out forwards`
                    : settings.transitionStyle === 'Gentle Pan & Zoom'
                    ? isPreviewPlaying
                      ? 'gentle-pan-zoom 4s ease-out forwards'
                      : 'none'
                    : undefined,
              }}
            >
              <SlideImage
                src={featuredSlide.src}
                mediaType={featuredSlide.mediaType}
                alt={featuredSlide.title}
                title={featuredSlide.title}
                location={featuredSlide.location}
                className={`w-full h-full ${previewFitClass}`}
              />
              {featuredSlide.isNew && (
                <div
                  className={`absolute right-2.5 z-30 pointer-events-none ${
                    settings.christmasFrameEnabled !== false ? 'bottom-16' : 'bottom-2.5'
                  }`}
                >
                  <NewSticker className="w-16 h-auto" animated={isPreviewPlaying} />
                </div>
              )}
            </div>

            {settings.christmasFrameEnabled !== false && (
              <ChristmasFrame animated={isPreviewPlaying} compact />
            )}

            {/* Live Preview Overlay Controls */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-30 p-2.5 flex items-center justify-between bg-gradient-to-b from-black/70 via-black/30 to-transparent">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-dark-surface-container/90 border border-dark-outline-variant font-mono text-label-sm text-dark-on-surface tabular-nums">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isPreviewPlaying ? 'bg-dark-tertiary' : 'bg-dark-secondary'
                  }`}
                  aria-hidden="true"
                />
                <span>{isPreviewPlaying ? 'PREVIEW' : 'PAUSED'}</span>
                <span className="text-dark-outline-variant" aria-hidden="true">
                  ·
                </span>
                <span className="text-dark-secondary">
                  {pad2(previewIndex + 1)} / {pad2(filteredSlides.length)}
                </span>
              </span>

              <div className="pointer-events-auto flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous preview slide"
                  onClick={() => stepPreview(-1)}
                  className="w-7 h-7 rounded-full bg-dark-surface-container/90 border border-dark-outline-variant text-dark-on-surface flex items-center justify-center hover:border-dark-primary transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chevron_left
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={isPreviewPlaying ? 'Pause slideshow preview' : 'Play slideshow preview'}
                  onClick={() => setIsPreviewPlaying((prev) => !prev)}
                  className="w-7 h-7 rounded-full bg-dark-primary-container text-dark-on-primary-container flex items-center justify-center hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {isPreviewPlaying ? 'pause' : 'play_arrow'}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Next preview slide"
                  onClick={() => stepPreview(1)}
                  className="w-7 h-7 rounded-full bg-dark-surface-container/90 border border-dark-outline-variant text-dark-on-surface flex items-center justify-center hover:border-dark-primary transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              </div>
            </div>

            {/* Preview Progress Bar */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-dark-surface-container-highest/50">
              <div
                className="h-full bg-dark-primary-container transition-all duration-osd-reveal"
                style={{ width: `${previewProgressPercent}%` }}
              />
            </div>
          </div>

          <div className="lg:col-span-8 flex flex-col md:flex-row md:items-center justify-between gap-gutter-xl lg:pl-gutter-md">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="font-mono text-mono-md text-dark-secondary uppercase tracking-wider">
                  Slideshow Preview
                </span>
                <span className="text-dark-outline-variant" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
                  {filteredSlides.length} {filteredSlides.length === 1 ? 'Slide' : 'Slides'}
                  {totalRoundSlots > filteredSlides.length ? ` (${totalRoundSlots} ដង/ជុំ)` : ''} ·{' '}
                  {settings.intervalSeconds}s {settings.transitionStyle}
                </span>
              </div>
              <h2 className="font-display text-headline-lg text-dark-on-surface text-balance">
                {featuredSlide.title}
              </h2>
              <p className="font-body text-body-lg text-dark-on-surface-variant text-pretty">
                {featuredSlide.collectionLabel} · {featuredSlide.location} — calibrated 16:9 playback
                ready for continuous lobby display.
              </p>

              {/* Per-slide Round Frequency Selector */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="font-khmer text-xs font-medium text-dark-on-surface-variant">
                  លោតក្នុង ១ ជុំ (Repeat):
                </span>
                {[1, 2, 3, 4, 5].map((count) => {
                  const active = clampRepeatCount(featuredSlide.repeatCount) === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSlideRepeatCount(featuredSlide.id, count)}
                      className={`px-2.5 py-1 rounded-full font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FEAE01] text-[#032A7A] font-bold border border-[#FEAE01]'
                          : 'bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-dark-primary'
                      }`}
                    >
                      {count}×
                    </button>
                  );
                })}
                {clampRepeatCount(featuredSlide.repeatCount) > 5 && (
                  <span className="px-2.5 py-1 rounded-full font-mono text-xs tabular-nums bg-[#FEAE01] text-[#032A7A] font-bold">
                    {clampRepeatCount(featuredSlide.repeatCount)}×
                  </span>
                )}
                <button
                  type="button"
                  aria-pressed={Boolean(featuredSlide.isNew)}
                  onClick={() => onUpdateSlideIsNew(featuredSlide.id, !featuredSlide.isNew)}
                  className={`ml-1 inline-flex items-center gap-1 px-3 py-1 rounded-full font-mono text-xs font-bold transition-colors cursor-pointer ${
                    featuredSlide.isNew
                      ? 'bg-[#DC1618] text-white border border-[#9B0000] shadow-sm'
                      : 'bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-[#EB1D1F] hover:text-[#FF5A56]'
                  }`}
                >
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">
                    new_releases
                  </span>
                  <span>{featuredSlide.isNew ? 'ថ្មី!! ON' : 'ថ្មី!! OFF'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col items-start md:items-end gap-gutter-sm shrink-0">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <button
                  type="button"
                  aria-pressed={settings.shuffleOrder}
                  onClick={() => onUpdateSettings({ shuffleOrder: !settings.shuffleOrder })}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-dark-surface-container-high text-dark-on-surface font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer ${
                    settings.shuffleOrder
                      ? 'border border-dark-secondary'
                      : 'border border-dark-outline-variant'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-title-md text-dark-secondary"
                    aria-hidden="true"
                  >
                    shuffle
                  </span>
                  <span>{settings.shuffleOrder ? 'Shuffle On' : 'Shuffle Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartSlideshow(featuredSlide.id)}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary hover:text-dark-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
                >
                  <span>Play From Selected</span>
                </button>
              </div>
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                {settings.shuffleOrder ? 'Shuffled order active' : 'Sequential order'} ·{' '}
                {settings.showPlaque
                  ? 'Title overlay enabled'
                  : 'Pure photo mode active'}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Slide Library: Switch between Image Grid and List View */}
      <section aria-label="16:9 slides" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs text-dark-on-surface-variant tabular-nums">
            {filteredSlides.length} {filteredSlides.length === 1 ? 'Item' : 'Items'}
          </span>
          <div
            role="group"
            aria-label="Slide view mode"
            className="inline-flex items-center p-0.5 rounded-full bg-dark-surface-container border border-dark-outline-variant"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'grid'}
              onClick={() => handleViewModeChange('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-xs transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'grid'
                  ? 'bg-dark-primary-container text-dark-on-primary-container font-medium'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                grid_view
              </span>
              <span>Images</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => handleViewModeChange('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-xs transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-dark-primary-container text-dark-on-primary-container font-medium'
                  : 'text-dark-on-surface-variant hover:text-dark-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-sm" aria-hidden="true">
                view_list
              </span>
              <span>List</span>
            </button>
          </div>
        </div>

        {filteredSlides.length === 0 ? (
          <div className="rounded-sm bg-dark-surface-container-low border border-dark-outline-variant p-10 flex flex-col items-center justify-center gap-gutter-md text-center">
            <span
              className="material-symbols-outlined text-headline-lg text-dark-secondary"
              aria-hidden="true"
            >
              photo_library
            </span>
            <div className="flex flex-col gap-1">
              <h3 className="font-headline text-headline-md text-dark-on-surface">
                No photos in album
              </h3>
              <p className="font-body text-body-md text-dark-on-surface-variant">
                Add new photos to start building your 16:9 slideshow loop.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                video_library
              </span>
              <span>Add Photos & Videos</span>
            </button>
          </div>
        ) : viewMode === 'list' ? (
          <div className="flex flex-col divide-y divide-dark-outline-variant rounded-sm bg-dark-surface-container border border-dark-outline-variant overflow-hidden">
            {filteredSlides.map((slide, index) => {
              const isFocused = slide.id === featuredSlide?.id;
              const repeatCount = clampRepeatCount(slide.repeatCount);
              const nextCycleRepeat = repeatCount >= 5 ? 1 : repeatCount + 1;
              const isVideo = isVideoSrc(slide.src, slide.mediaType);
              return (
                <div
                  key={slide.id}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2 transition-colors duration-focus-snap ease-focus-snap ${
                    isFocused
                      ? 'bg-dark-surface-container-high border-l-2 border-l-dark-primary'
                      : 'hover:bg-dark-surface-container-high/60'
                  }`}
                >
                  <button
                    type="button"
                    onFocus={() => onSelectSlide(slide.id)}
                    onClick={() => {
                      onSelectSlide(slide.id);
                      onStartSlideshow(slide.id);
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none"
                  >
                    <span className="w-6 shrink-0 font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                      {pad2(index + 1)}
                    </span>
                    <span
                      className={`w-7 h-7 rounded-sm shrink-0 flex items-center justify-center border ${
                        isVideo
                          ? 'bg-[#FEAE01]/15 border-[#FEAE01]/40 text-[#FEAE01]'
                          : 'bg-dark-surface-container-highest border-dark-outline-variant text-dark-secondary'
                      }`}
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined text-base">
                        {isVideo ? 'videocam' : 'image'}
                      </span>
                    </span>
                    <div className="flex flex-col min-w-0 flex-1">
                      <h3 className="font-title text-xs sm:text-sm font-medium text-dark-on-surface truncate">
                        {slide.cardTitle}
                      </h3>
                      <p className="font-body text-[11px] text-dark-on-surface-variant truncate">
                        {isVideo ? 'VIDEO' : 'IMAGE'} · {slide.cardLocation}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-pressed={Boolean(slide.isNew)}
                      aria-label={`${slide.isNew ? 'Remove' : 'Show'} ថ្មី!! sticker for ${slide.cardTitle}`}
                      title={slide.isNew ? 'Remove ថ្មី!! sticker' : 'Add ថ្មី!! sticker'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSlide(slide.id);
                        onUpdateSlideIsNew(slide.id, !slide.isNew);
                      }}
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-khmer text-[10px] font-bold border transition-colors cursor-pointer ${
                        slide.isNew
                          ? 'bg-[#DC1618] text-white border-[#9B0000] shadow-sm'
                          : 'bg-dark-surface-container-high text-dark-on-surface-variant border-dark-outline-variant hover:border-[#EB1D1F] hover:text-[#FF5A56]'
                      }`}
                    >
                      <span>ថ្មី!!</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Repeat ${repeatCount} times per round for ${slide.cardTitle}`}
                      title={`ចុចដើម្បីកំណត់ចំនួនដងលោតក្នុង ១ ជុំ (បច្ចុប្បន្ន ${repeatCount}×)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSlide(slide.id);
                        onUpdateSlideRepeatCount(slide.id, nextCycleRepeat);
                      }}
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-mono text-[11px] tabular-nums border transition-colors cursor-pointer ${
                        repeatCount > 1
                          ? 'bg-[#FEAE01] text-[#032A7A] border-[#032A7A]/30 font-bold'
                          : 'bg-dark-surface-container-high text-dark-on-surface-variant border-dark-outline-variant hover:border-[#FEAE01] hover:text-[#FEAE01]'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                        repeat
                      </span>
                      <span>{repeatCount}×</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Play ${slide.cardTitle}`}
                      onClick={() => {
                        onSelectSlide(slide.id);
                        onStartSlideshow(slide.id);
                      }}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-dark-surface-container-highest ${
                        isFocused ? 'text-dark-primary' : 'text-dark-secondary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-base" aria-hidden="true">
                        play_circle
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit title for ${slide.cardTitle}`}
                      title={`Edit title for ${slide.cardTitle}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(slide);
                      }}
                      className="w-7 h-7 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-primary hover:border-dark-primary flex items-center justify-center transition-colors duration-focus-snap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                    >
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        edit
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${slide.cardTitle}`}
                      title={`Delete ${slide.cardTitle}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveSlide(slide.id);
                      }}
                      className="w-7 h-7 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-error hover:border-dark-error flex items-center justify-center transition-colors duration-focus-snap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-error"
                    >
                      <span className="material-symbols-outlined text-sm" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 items-stretch">
            {filteredSlides.map((slide) => {
              const isFocused = slide.id === featuredSlide?.id;
              const repeatCount = clampRepeatCount(slide.repeatCount);
              const nextCycleRepeat = repeatCount >= 5 ? 1 : repeatCount + 1;
              return (
                <div
                  key={slide.id}
                  className={`group relative flex flex-col rounded-sm bg-dark-surface-container overflow-hidden transition-colors duration-focus-snap ease-focus-snap [content-visibility:auto] [contain-intrinsic-size:220px_175px] ${
                    isFocused
                      ? 'border-2 border-dark-primary'
                      : 'border border-dark-outline-variant hover:border-dark-primary'
                  }`}
                >
                  <div className="relative w-full">
                    <button
                      type="button"
                      onFocus={() => onSelectSlide(slide.id)}
                      onClick={() => {
                        onSelectSlide(slide.id);
                        onStartSlideshow(slide.id);
                      }}
                      aria-label={`Play ${slide.cardTitle}`}
                      className="text-left flex flex-col w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary cursor-pointer"
                    >
                      <div className="aspect-video w-full bg-dark-surface-container-high overflow-hidden relative">
                        <SlideImage
                          src={slide.src}
                          mediaType={slide.mediaType}
                          alt={slide.title}
                          title={slide.cardTitle}
                          location={slide.cardLocation}
                          thumbnailMode
                          className="w-full h-full object-contain"
                        />
                        {isVideoSrc(slide.src, slide.mediaType) && (
                          <span className="absolute top-1.5 left-1.5 z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-black/75 text-[#FEAE01] font-mono text-[10px] border border-[#FEAE01]/40">
                            <span className="material-symbols-outlined text-xs" aria-hidden="true">videocam</span>
                            <span>VIDEO</span>
                          </span>
                        )}
                        {slide.isNew && (
                          <div className="absolute bottom-1 right-1 z-10 pointer-events-none">
                            <NewSticker className="w-11 h-auto" animated={false} />
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                      <button
                        type="button"
                        aria-pressed={Boolean(slide.isNew)}
                        aria-label={`${slide.isNew ? 'Remove' : 'Show'} ថ្មី!! sticker for ${slide.cardTitle}`}
                        title={slide.isNew ? 'Remove ថ្មី!! sticker' : 'Add ថ្មី!! sticker'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectSlide(slide.id);
                          onUpdateSlideIsNew(slide.id, !slide.isNew);
                        }}
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-full font-khmer text-[10px] font-bold border transition-colors cursor-pointer ${
                          slide.isNew
                            ? 'bg-[#DC1618] text-white border-[#9B0000] shadow-sm'
                            : 'bg-black/65 text-white/80 border-white/20 hover:border-[#EB1D1F] hover:text-[#FF5A56]'
                        }`}
                      >
                        ថ្មី!!
                      </button>
                      <button
                        type="button"
                        aria-label={`Repeat ${repeatCount} times per round for ${slide.cardTitle}`}
                        title={`ចុចដើម្បីកំណត់ចំនួនដងលោតក្នុង ១ ជុំ (បច្ចុប្បន្ន ${repeatCount}×)`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectSlide(slide.id);
                          onUpdateSlideRepeatCount(slide.id, nextCycleRepeat);
                        }}
                        className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-mono text-[11px] tabular-nums border transition-colors cursor-pointer ${
                          repeatCount > 1
                            ? 'bg-[#FEAE01] text-[#032A7A] border-[#032A7A]/30 font-bold shadow-md'
                            : 'bg-black/65 text-white/85 border-white/20 hover:border-[#FEAE01] hover:text-[#FEAE01]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                          repeat
                        </span>
                        <span>{repeatCount}×</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-2.5 flex items-center justify-between gap-1.5 w-full">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSlide(slide.id);
                        onStartSlideshow(slide.id);
                      }}
                      className="flex flex-col gap-0.5 min-w-0 text-left flex-1 cursor-pointer focus-visible:outline-none"
                    >
                      <h3 className="font-title text-xs font-medium text-dark-on-surface truncate">
                        {slide.cardTitle}
                      </h3>
                      <p className="font-body text-[11px] text-dark-on-surface-variant truncate">
                        {slide.cardLocation}
                      </p>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Play ${slide.cardTitle}`}
                        onClick={() => {
                          onSelectSlide(slide.id);
                          onStartSlideshow(slide.id);
                        }}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-dark-surface-container-high ${
                          isFocused ? 'text-dark-primary' : 'text-dark-secondary'
                        }`}
                      >
                        <span className="material-symbols-outlined text-base" aria-hidden="true">
                          play_circle
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit title for ${slide.cardTitle}`}
                        title={`Edit title for ${slide.cardTitle}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(slide);
                        }}
                        className="w-7 h-7 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-primary hover:border-dark-primary flex items-center justify-center transition-colors duration-focus-snap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                      >
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">
                          edit
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${slide.cardTitle}`}
                        title={`Delete ${slide.cardTitle}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveSlide(slide.id);
                        }}
                        className="w-7 h-7 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-error hover:border-dark-error flex items-center justify-center transition-colors duration-focus-snap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-error"
                      >
                        <span className="material-symbols-outlined text-sm" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom TV Remote Status Bar */}
      <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-dark-outline-variant">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <span className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
            Showing {filteredSlides.length} of {slides.length} slides
          </span>
          <span className="text-dark-outline-variant" aria-hidden="true">
            ·
          </span>
          <span className="font-body text-body-md text-dark-on-surface-variant">
            Select any frame to launch full-screen 16:9 playback
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-md font-mono text-mono-md text-dark-on-surface-variant">
          <span>← → Navigate</span>
          <span className="text-dark-outline-variant" aria-hidden="true">
            ·
          </span>
          <span>Space Pause</span>
          <span className="text-dark-outline-variant" aria-hidden="true">
            ·
          </span>
          <span>H Pure Photo</span>
          <span className="text-dark-outline-variant" aria-hidden="true">
            ·
          </span>
          <span>@ponleupst</span>
          <span className="text-dark-outline-variant" aria-hidden="true">
            ·
          </span>
          <span>@eva-team</span>
        </div>
      </footer>

      {/* Add Photo Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-photo-title"
          onClick={() => setIsAddModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-sm bg-dark-surface-container border border-dark-outline-variant p-6 flex flex-col gap-gutter-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <h2 id="add-photo-title" className="font-headline text-headline-md text-dark-on-surface">
                  Add Photo to Album
                </h2>
                <p className="font-body text-body-md text-dark-on-surface-variant">
                  Uploads full-resolution 2–3 MB+ original photos to Supabase Storage for public viewing
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setIsAddModalOpen(false)}
                className="w-10 h-10 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface flex items-center justify-center hover:border-dark-primary transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleConfirmAdd} className="flex flex-col gap-gutter-md">
              {/* File Drop Zone / Picker */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  handleFilesSelected(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-sm border-2 border-dashed p-5 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer ${
                  isDraggingFile
                    ? 'border-dark-primary bg-dark-surface-container-high'
                    : 'border-dark-outline-variant bg-dark-surface-container-low hover:border-dark-primary'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />
                <span
                  className="material-symbols-outlined text-headline-lg text-dark-secondary"
                  aria-hidden="true"
                >
                  upload_file
                </span>
                {stagedFiles.length > 0 ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-dark-on-surface">
                      {stagedFiles.length === 1
                        ? `${stagedFiles[0].name} (${formatFileSizeMb(stagedFiles[0].file.size)})`
                        : `${stagedFiles.length} files selected`}
                    </span>
                    <span className="font-mono text-mono-md text-dark-tertiary">
                      Full original quality · Click to choose different files
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-dark-on-surface">
                      Click to choose photos or videos, or drag &amp; drop
                    </span>
                    <span className="font-body text-body-md text-dark-on-surface-variant">
                      Supports PNG, JPG, WebP, MP4, WebM up to 100 MB
                    </span>
                  </div>
                )}
              </div>

              {/* Preview Box if an image is staged or URL entered */}
              {modalPreviewSrc && (
                <div className="relative aspect-video w-full max-h-48 rounded-xs overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest flex items-center justify-center">
                  <SlideImage
                    src={modalPreviewSrc}
                    alt={uploadTitle || 'Selected media preview'}
                    className="w-full h-full object-contain"
                  />
                  {uploadIsNew && (
                    <div className="absolute bottom-2 right-2 z-10 pointer-events-none">
                      <NewSticker className="w-16 h-auto" animated={false} />
                    </div>
                  )}
                </div>
              )}

              {/* Or Media URL */}
              {stagedFiles.length === 0 && (
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    Or paste Photo / Video URL
                  </span>
                  <input
                    type="url"
                    maxLength={SLIDE_CONSTRAINTS.SRC_MAX}
                    value={uploadUrl}
                    onChange={(e) => setUploadUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-4 py-2.5 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus:border-dark-primary"
                  />
                </label>
              )}

              {/* Title */}
              <div className="flex flex-col">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    Title
                  </span>
                  <input
                    type="text"
                    maxLength={SLIDE_CONSTRAINTS.TITLE_MAX}
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder={
                      stagedFiles.length > 1
                        ? 'Auto-named from each file'
                        : 'e.g. Evening Gallery Study'
                    }
                    disabled={stagedFiles.length > 1}
                    className="w-full px-4 py-2.5 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus:border-dark-primary disabled:opacity-60"
                  />
                </label>
              </div>

              {/* Repeat Count Per Round */}
              <div className="flex flex-col gap-2">
                <span className="font-khmer text-xs text-dark-on-surface-variant">
                  ចំនួនដងលោតក្នុង ១ ជុំ (Repeat per Round)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 2, 3, 4, 5].map((count) => {
                    const active = uploadRepeatCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setUploadRepeatCount(count)}
                        className={`px-3 py-1.5 rounded-full font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FEAE01] text-[#032A7A] font-bold border border-[#FEAE01]'
                            : 'bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-dark-primary'
                        }`}
                      >
                        {count}×
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Show ថ្មី!! Sticker toggle (enabled by default for new products) */}
              <div className="flex items-center justify-between gap-3 p-3 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant">
                <div className="flex items-center gap-2.5 min-w-0">
                  <NewSticker className="w-10 h-auto shrink-0" animated={false} />
                  <span className="font-body text-sm text-dark-on-surface">
                    Show &ldquo;<span className="font-khmer font-semibold">ថ្មី!!</span>&rdquo; sticker on slideshow
                  </span>
                </div>
                <button
                  type="button"
                  aria-pressed={uploadIsNew}
                  onClick={() => setUploadIsNew((prev) => !prev)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full font-mono text-xs font-bold border transition-colors cursor-pointer ${
                    uploadIsNew
                      ? 'bg-[#DC1618] text-white border-[#9B0000]'
                      : 'bg-dark-surface-container text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary'
                  }`}
                >
                  {uploadIsNew ? 'ON' : 'OFF'}
                </button>
              </div>

              {uploadError && (
                <p className="font-body text-body-md text-dark-error" role="alert">
                  {uploadError}
                </p>
              )}

              <div className="flex items-center justify-end gap-gutter-md pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-5 py-2.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-lg hover:border-dark-primary transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSlides}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add_photo_alternate
                  </span>
                  <span>
                    {isSavingSlides
                      ? 'Uploading...'
                      : stagedFiles.length > 1
                      ? `Upload ${stagedFiles.length} Photos`
                      : 'Add to Album'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supabase Email Sign-In Modal */}
      {isAuthModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={() => setIsAuthModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm bg-dark-surface-container border border-dark-outline-variant p-6 flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id="auth-modal-title" className="font-headline text-headline-md text-dark-on-surface">
                {authMode === 'signin' ? 'Sign In to Supabase' : 'Create Account'}
              </h2>
              <button
                type="button"
                aria-label="Close sign in modal"
                onClick={() => setIsAuthModalOpen(false)}
                className="w-9 h-9 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface flex items-center justify-center hover:border-dark-primary transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleAuthFormSubmit} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Email
                </span>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-4 py-2.5 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus:border-dark-primary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Password
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus:border-dark-primary"
                />
              </label>

              {authError && (
                <p className="font-body text-body-md text-dark-error" role="alert">
                  {authError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setAuthMode((prev) => (prev === 'signin' ? 'signup' : 'signin'))
                  }
                  className="font-label text-label-sm text-dark-secondary hover:underline cursor-pointer"
                >
                  {authMode === 'signin'
                    ? 'Need an account? Sign Up'
                    : 'Already have an account? Sign In'}
                </button>
                <button
                  type="submit"
                  disabled={isAuthSubmitting}
                  className="px-5 py-2.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isAuthSubmitting
                    ? 'Please wait...'
                    : authMode === 'signin'
                    ? 'Sign In'
                    : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Title Modal */}
      {isEditModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-title-modal-title"
          onClick={() => setIsEditModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm bg-dark-surface-container border border-dark-outline-variant p-6 flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id="edit-title-modal-title" className="font-headline text-headline-md text-dark-on-surface">
                កែឈ្មោះរូបភាព (Edit Photo Title)
              </h2>
              <button
                type="button"
                aria-label="Close edit title modal"
                onClick={() => setIsEditModalOpen(false)}
                className="w-9 h-9 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface flex items-center justify-center hover:border-dark-primary transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleConfirmEditTitle} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  ចំណងជើងថ្មី (New Title)
                </span>
                <input
                  type="text"
                  required
                  maxLength={SLIDE_CONSTRAINTS.TITLE_MAX}
                  value={editTitleInput}
                  onChange={(e) => setEditTitleInput(e.target.value)}
                  placeholder="e.g. Gallery Study"
                  className="w-full px-4 py-2.5 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus:border-dark-primary"
                />
              </label>

              <div className="flex flex-col gap-2">
                <span className="font-khmer text-xs text-dark-on-surface-variant">
                  ចំនួនដងលោតក្នុង ១ ជុំ (Repeat per Round)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 2, 3, 4, 5].map((count) => {
                    const active = editRepeatInput === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setEditRepeatInput(count)}
                        className={`px-3 py-1.5 rounded-full font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FEAE01] text-[#032A7A] font-bold border border-[#FEAE01]'
                            : 'bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant hover:border-dark-primary'
                        }`}
                      >
                        {count}×
                      </button>
                    );
                  })}
                  <div className="ml-auto inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Decrease repeat count"
                      onClick={() => setEditRepeatInput((v) => Math.max(1, v - 1))}
                      className="w-8 h-8 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary flex items-center justify-center cursor-pointer"
                    >
                      -
                    </button>
                    <span className="w-8 text-center font-mono text-sm font-bold text-[#FEAE01] tabular-nums">
                      {editRepeatInput}×
                    </span>
                    <button
                      type="button"
                      aria-label="Increase repeat count"
                      onClick={() =>
                        setEditRepeatInput((v) => Math.min(MAX_REPEAT_PER_ROUND, v + 1))
                      }
                      className="w-8 h-8 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant">
                <div className="flex items-center gap-2.5 min-w-0">
                  <NewSticker className="w-10 h-auto shrink-0" animated={false} />
                  <span className="font-body text-sm text-dark-on-surface">
                    Show &ldquo;<span className="font-khmer font-semibold">ថ្មី!!</span>&rdquo; sticker on slideshow
                  </span>
                </div>
                <button
                  type="button"
                  aria-pressed={editIsNewInput}
                  onClick={() => setEditIsNewInput((prev) => !prev)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full font-mono text-xs font-bold border transition-colors cursor-pointer ${
                    editIsNewInput
                      ? 'bg-[#DC1618] text-white border-[#9B0000]'
                      : 'bg-dark-surface-container text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary'
                  }`}
                >
                  {editIsNewInput ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-5 py-2.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-lg hover:border-dark-primary transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingTitle}
                  className="px-6 py-2.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isSavingTitle ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch PNG/JPG -> WebP Optimizer Modal */}
      {isOptimizeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Optimize Photos to WebP"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => {
            if (!isOptimizing) setIsOptimizeModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-md bg-dark-surface-container border border-dark-outline-variant p-6 flex flex-col gap-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="font-display text-headline-sm text-dark-on-surface font-khmer">
                  បម្លែងរូបចាស់ៗទៅ WebP
                </h2>
                <p className="font-body text-sm text-dark-on-surface-variant font-khmer">
                  កាត់បន្ថយទំហំរូប PNG/JPG ចាស់ៗ ~85–90% ដើម្បីសន្សំ Cached Egress និងទំហំ Supabase។
                </p>
              </div>
              {!isOptimizing && (
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setIsOptimizeModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface flex items-center justify-center hover:border-dark-primary transition-colors cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>

            <div className="p-4 rounded-sm bg-dark-surface-container-high border border-dark-outline-variant flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-mono text-dark-on-surface-variant">
                <span>
                  {isOptimizing
                    ? `Converting ${optimizeProgress.current} / ${optimizeProgress.total}`
                    : optimizeDone
                    ? `Completed (${optimizeProgress.current} / ${optimizeProgress.total})`
                    : `${optimizableSlides.length} photos ready`}
                </span>
                <span className="text-emerald-400 font-bold">
                  Saved {formatFileSizeMb(optimizeProgress.savedBytes)}
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-dark-surface-container overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{
                    width: `${
                      optimizeProgress.total > 0
                        ? Math.round((optimizeProgress.current / optimizeProgress.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>

              {optimizeProgress.currentTitle && (isOptimizing || optimizeDone) && (
                <p className="font-body text-xs text-dark-on-surface-variant truncate">
                  {optimizeProgress.currentTitle}
                </p>
              )}

              {(isOptimizing || optimizeDone) && (
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                  <span className="text-emerald-400">OK: {optimizeProgress.converted}</span>
                  <span className="text-dark-on-surface-variant">
                    Skip: {optimizeProgress.skipped}
                  </span>
                  {optimizeProgress.failed > 0 && (
                    <span className="text-red-400">Err: {optimizeProgress.failed}</span>
                  )}
                </div>
              )}

              {optimizeProgress.lastError && (
                <p className="font-body text-xs text-red-400 break-words">
                  {optimizeProgress.lastError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3">
              {isOptimizing ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelOptimizeRef.current = true;
                  }}
                  className="px-5 py-2.5 rounded-full bg-red-600/20 text-red-300 border border-red-500/40 font-label text-label-lg hover:bg-red-600/30 transition-colors cursor-pointer"
                >
                  Stop
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setIsOptimizeModalOpen(false)}
                    className="px-5 py-2.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-lg hover:border-dark-primary transition-colors cursor-pointer"
                  >
                    {optimizeDone ? 'Done' : 'Cancel'}
                  </button>
                  {!optimizeDone && optimizableSlides.length > 0 && (
                    <button
                      type="button"
                      onClick={handleStartBatchOptimize}
                      className="px-6 py-2.5 rounded-full bg-emerald-500 text-slate-950 font-label font-semibold text-label-lg hover:bg-emerald-400 transition-colors cursor-pointer"
                    >
                      Start WebP ({optimizableSlides.length})
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
