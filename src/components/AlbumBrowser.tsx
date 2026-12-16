import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CollectionCategory,
  SlideItem,
  SlideshowSettings,
} from '../data/slides';
import { SlideImage } from './SlideImage';

interface AlbumBrowserProps {
  slides: SlideItem[];
  activeFilter: CollectionCategory;
  selectedSlideId: string;
  settings: SlideshowSettings;
  onFilterChange: (filter: CollectionCategory) => void;
  onSelectSlide: (slideId: string) => void;
  onStartSlideshow: (startSlideId?: string) => void;
  onAddSlides: (newSlides: SlideItem[]) => void | Promise<void>;
  onRemoveSlide: (slideId: string) => void | Promise<void>;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatFilenameToTitle(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'Uploaded Frame';
  return base.replace(/\b\w/g, (char) => char.toUpperCase());
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export const AlbumBrowser: React.FC<AlbumBrowserProps> = ({
  slides,
  activeFilter,
  selectedSlideId,
  settings,
  onFilterChange,
  onSelectSlide,
  onStartSlideshow,
  onAddSlides,
  onRemoveSlide,
}) => {
  const filteredSlides = useMemo(() => {
    if (activeFilter === 'all') return slides;
    return slides.filter((s) => s.category === activeFilter);
  }, [slides, activeFilter]);

  const featuredSlide = useMemo(() => {
    const found = filteredSlides.find((s) => s.id === selectedSlideId);
    return found || filteredSlides[0] || slides[0];
  }, [filteredSlides, selectedSlideId, slides]);

  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [prevPreviewSlide, setPrevPreviewSlide] = useState<SlideItem | null>(null);
  const [previewDirection, setPreviewDirection] = useState<'next' | 'prev'>('next');
  const [isPreviewTransitioning, setIsPreviewTransitioning] = useState(false);
  const previewTransitionTimerRef = useRef<number | null>(null);

  // Add Photo Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadUrl, setUploadUrl] = useState('');
  const [stagedFiles, setStagedFiles] = useState<{ name: string; dataUrl: string }[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewIndex = useMemo(() => {
    const idx = filteredSlides.findIndex((s) => s.id === featuredSlide?.id);
    return idx >= 0 ? idx : 0;
  }, [filteredSlides, featuredSlide]);

  const stepPreview = useCallback(
    (delta: number) => {
      if (filteredSlides.length <= 1 || !featuredSlide) return;
      const nextIdx = (previewIndex + delta + filteredSlides.length) % filteredSlides.length;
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
    [filteredSlides, previewIndex, featuredSlide, settings.transitionStyle, settings.speedMs, onSelectSlide]
  );

  useEffect(() => {
    return () => {
      if (previewTransitionTimerRef.current !== null) {
        window.clearTimeout(previewTransitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isPreviewPlaying || isAddModalOpen || filteredSlides.length <= 1) return;
    const previewIntervalMs = Math.min(settings.intervalSeconds, 4) * 1000;
    const timer = window.setInterval(() => {
      stepPreview(1);
    }, previewIntervalMs);
    return () => window.clearInterval(timer);
  }, [isPreviewPlaying, isAddModalOpen, filteredSlides.length, settings.intervalSeconds, stepPreview]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAddModalOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setIsAddModalOpen(false);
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
  }, [isAddModalOpen, filteredSlides, featuredSlide, onSelectSlide, onStartSlideshow]);

  const openAddModal = () => {
    setUploadTitle('');
    setUploadUrl('');
    setStagedFiles([]);
    setUploadError('');
    setIsAddModalOpen(true);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError('');
    const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setUploadError('Please choose a valid image file (PNG, JPG, WebP, etc.).');
      return;
    }

    try {
      const results = await Promise.all(
        imageFiles.map(async (file) => ({
          name: file.name,
          dataUrl: await readFileAsDataUrl(file),
        }))
      );
      setStagedFiles(results);
      setUploadUrl('');
      if (results.length === 1 && !uploadTitle.trim()) {
        setUploadTitle(formatFilenameToTitle(results[0].name));
      }
    } catch {
      setUploadError('Unable to read the selected image file.');
    }
  };

  const handleConfirmAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');

    const locationText = 'Custom Upload';

    if (stagedFiles.length > 0) {
      const created: SlideItem[] = stagedFiles.map((file, idx) => {
        const title =
          stagedFiles.length === 1 && uploadTitle.trim()
            ? uploadTitle.trim()
            : formatFilenameToTitle(file.name);
        return {
          id: `custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          category: 'campaigns',
          collectionLabel: 'Studio Campaigns',
          cardTitle: title,
          title,
          cardLocation: locationText,
          location: locationText,
          src: file.dataUrl,
          isCustom: true,
        };
      });
      await onAddSlides(created);
      setIsAddModalOpen(false);
      return;
    }

    const trimmedUrl = uploadUrl.trim();
    if (!trimmedUrl) {
      setUploadError('Select an image file or paste an image URL.');
      return;
    }

    const finalTitle = uploadTitle.trim() || 'Custom Studio Frame';
    const singleSlide: SlideItem = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: 'campaigns',
      collectionLabel: 'Studio Campaigns',
      cardTitle: finalTitle,
      title: finalTitle,
      cardLocation: locationText,
      location: locationText,
      src: trimmedUrl,
      isCustom: true,
    };
    await onAddSlides([singleSlide]);
    setIsAddModalOpen(false);
  };

  const previewFitClass = settings.fitPhoto ? 'object-contain' : 'object-cover';
  const previewProgressPercent =
    filteredSlides.length > 0 ? ((previewIndex + 1) / filteredSlides.length) * 100 : 100;
  const modalPreviewSrc = stagedFiles[0]?.dataUrl || uploadUrl.trim();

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
              Atelier Frame
            </h1>
          </div>

          {/* Right Actions */}
          <div className="flex flex-wrap items-center gap-gutter-md shrink-0">
            <span className="shrink-0 font-mono text-mono-md text-dark-secondary px-3 py-1.5 rounded-full bg-dark-surface-container border border-dark-outline-variant tabular-nums whitespace-nowrap">
              16:9 · TV NATIVE
            </span>
            <button
              type="button"
              onClick={openAddModal}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:border-dark-primary hover:bg-dark-surface-container-highest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-title-md text-dark-secondary"
                aria-hidden="true"
              >
                add_photo_alternate
              </span>
              <span>Add Photo</span>
            </button>
            <button
              type="button"
              onClick={() => onStartSlideshow(filteredSlides[0]?.id)}
              className="shrink-0 inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary hover:text-dark-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                play_arrow
              </span>
              <span>Start Slideshow</span>
            </button>
          </div>
        </div>
      </header>

      {/* Featured Lobby Showcase Banner with Live Slideshow Preview */}
      {featuredSlide && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center p-5 rounded-sm bg-dark-surface-container-low border border-dark-outline-variant">
          <div className="lg:col-span-4 aspect-video rounded-xs overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest relative group/preview">
            {/* Outgoing Preview Frame */}
            {isPreviewTransitioning && prevPreviewSlide && (
              <div
                className="absolute inset-0 w-full h-full flex items-center justify-center"
                style={{
                  animation:
                    settings.transitionStyle === 'Slide Push'
                      ? `${
                          previewDirection === 'next' ? 'slide-push-out-next' : 'slide-push-out-prev'
                        } ${settings.speedMs}ms ease-in-out forwards`
                      : `slide-fade-out ${settings.speedMs}ms ease-in-out forwards`,
                }}
              >
                <SlideImage
                  src={prevPreviewSlide.src}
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
              className="w-full h-full flex items-center justify-center"
              style={{
                animation:
                  settings.transitionStyle === 'Slide Push' && isPreviewTransitioning
                    ? `${
                        previewDirection === 'next' ? 'slide-push-in-next' : 'slide-push-in-prev'
                      } ${settings.speedMs}ms ease-in-out forwards`
                    : settings.transitionStyle === 'Crossfade' && isPreviewTransitioning
                    ? `slide-fade-in ${settings.speedMs}ms ease-in-out forwards`
                    : settings.transitionStyle === 'Gentle Pan & Zoom'
                    ? isPreviewTransitioning
                      ? `slide-fade-in ${settings.speedMs}ms ease-in-out, gentle-pan-zoom 4s ease-out forwards`
                      : isPreviewPlaying
                      ? 'gentle-pan-zoom 4s ease-out forwards'
                      : 'none'
                    : undefined,
              }}
            >
              <SlideImage
                src={featuredSlide.src}
                alt={featuredSlide.title}
                title={featuredSlide.title}
                location={featuredSlide.location}
                className={`w-full h-full ${previewFitClass}`}
              />
            </div>

            {/* Live Preview Overlay Controls */}
            <div className="pointer-events-none absolute inset-x-0 top-0 p-2.5 flex items-center justify-between bg-gradient-to-b from-black/70 via-black/30 to-transparent">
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
                  {filteredSlides.length} {filteredSlides.length === 1 ? 'Slide' : 'Slides'} ·{' '}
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
            </div>

            <div className="flex flex-col items-start md:items-end gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() => onStartSlideshow(featuredSlide.id)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg transition-colors duration-focus-snap ease-focus-snap hover:bg-dark-primary hover:text-dark-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary whitespace-nowrap cursor-pointer"
              >
                <span>Play From Selected</span>
              </button>
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                {settings.showPlaque
                  ? 'Title & location overlay enabled'
                  : 'Pure photo mode active'}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* 3-Column 16:9 Slide Grid */}
      <section
        aria-label="16:9 slides"
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch"
      >
        {filteredSlides.length === 0 ? (
          <div className="col-span-full rounded-sm bg-dark-surface-container-low border border-dark-outline-variant p-10 flex flex-col items-center justify-center gap-gutter-md text-center">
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
                add_photo_alternate
              </span>
              <span>Add Photo</span>
            </button>
          </div>
        ) : (
          filteredSlides.map((slide) => {
            const isFocused = slide.id === featuredSlide?.id;
            return (
              <div
                key={slide.id}
                onMouseEnter={() => onSelectSlide(slide.id)}
                className={`group relative flex flex-col rounded-sm bg-dark-surface-container overflow-hidden transition-colors duration-focus-snap ease-focus-snap ${
                  isFocused
                    ? 'border-2 border-dark-primary'
                    : 'border border-dark-outline-variant hover:border-dark-primary'
                }`}
              >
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
                  <div className="aspect-video w-full bg-dark-surface-container-high overflow-hidden">
                    <SlideImage
                      src={slide.src}
                      alt={slide.title}
                      title={slide.cardTitle}
                      location={slide.cardLocation}
                      className="w-full h-full object-contain transition-transform duration-osd-reveal group-hover:scale-[1.02]"
                    />
                  </div>
                </button>

                <div className="p-4 flex items-center justify-between gap-2 w-full">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSlide(slide.id);
                      onStartSlideshow(slide.id);
                    }}
                    className="flex flex-col gap-0.5 min-w-0 text-left flex-1 cursor-pointer focus-visible:outline-none"
                  >
                    <h3 className="font-title text-title-md text-dark-on-surface truncate">
                      {slide.cardTitle}
                    </h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant truncate">
                      {slide.cardLocation} · 16:9
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Play ${slide.cardTitle}`}
                      onClick={() => {
                        onSelectSlide(slide.id);
                        onStartSlideshow(slide.id);
                      }}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-dark-surface-container-high ${
                        isFocused ? 'text-dark-primary' : 'text-dark-secondary'
                      }`}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        play_circle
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
                      className="w-9 h-9 rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-error hover:border-dark-error flex items-center justify-center transition-colors duration-focus-snap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-error"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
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
                  Upload high-resolution photos from your device or paste an image link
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
                  accept="image/*"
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
                        ? stagedFiles[0].name
                        : `${stagedFiles.length} images selected`}
                    </span>
                    <span className="font-mono text-mono-md text-dark-tertiary">
                      Ready to add · Click to choose different files
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-dark-on-surface">
                      Click to choose image files or drag &amp; drop
                    </span>
                    <span className="font-body text-body-md text-dark-on-surface-variant">
                      Supports PNG, JPG, WebP at full resolution
                    </span>
                  </div>
                )}
              </div>

              {/* Preview Box if an image is staged or URL entered */}
              {modalPreviewSrc && (
                <div className="aspect-video w-full max-h-48 rounded-xs overflow-hidden border border-dark-outline-variant bg-dark-surface-container-lowest flex items-center justify-center">
                  <SlideImage
                    src={modalPreviewSrc}
                    alt={uploadTitle || 'Selected photo preview'}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              {/* Or Image URL */}
              {stagedFiles.length === 0 && (
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    Or paste Image URL
                  </span>
                  <input
                    type="url"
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
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:bg-dark-primary hover:text-dark-on-primary transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add_photo_alternate
                  </span>
                  <span>
                    {stagedFiles.length > 1
                      ? `Add ${stagedFiles.length} Photos`
                      : 'Add to Album'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
