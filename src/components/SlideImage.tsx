import React, { useState, useEffect, useRef } from 'react';
import { isVideoSrc } from '../data/slides';
import {
  getSyncCachedMediaUrl,
  isCacheableStorageImage,
  resolveCachedMediaUrl,
} from '../utils/mediaCache';

interface SlideImageProps {
  src: string;
  alt: string;
  mediaType?: 'image' | 'video';
  title?: string;
  location?: string;
  className?: string;
  style?: React.CSSProperties;
  isPaused?: boolean;
  onEnded?: () => void;
  thumbnailMode?: boolean;
}

export const SlideImage: React.FC<SlideImageProps> = ({
  src,
  alt,
  mediaType,
  title,
  location,
  className = '',
  style,
  isPaused = false,
  onEnded,
  thumbnailMode = false,
}) => {
  const isVideo = isVideoSrc(src, mediaType);
  const canCache = isCacheableStorageImage(src) && !(isVideo && thumbnailMode);

  const [inView, setInView] = useState(!thumbnailMode);
  const [activeSrc, setActiveSrc] = useState<string>(() => {
    if (canCache) {
      const cached = getSyncCachedMediaUrl(src);
      if (cached) return cached;
      return isVideo ? src : '';
    }
    return src;
  });
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const placeholderRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHasError(false);
    if (!canCache) {
      setActiveSrc(src);
      return;
    }
    const syncCached = getSyncCachedMediaUrl(src);
    if (syncCached) {
      setActiveSrc(syncCached);
    } else if (isVideo) {
      setActiveSrc(src);
    } else if (!thumbnailMode) {
      setActiveSrc('');
    }
  }, [src, canCache, thumbnailMode, isVideo]);

  // Lazy-observe thumbnail images so off-screen rows/cards do not trigger Supabase egress
  useEffect(() => {
    if (!thumbnailMode || inView || !canCache) return;
    const target = placeholderRef.current || imgRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [thumbnailMode, inView, canCache]);

  // Resolve and persist Supabase Storage media in Cache Storage so repeat loops use 0 egress
  useEffect(() => {
    if (!canCache || !inView) return;
    const syncCached = getSyncCachedMediaUrl(src);
    if (syncCached) {
      setActiveSrc(syncCached);
      return;
    }

    let cancelled = false;
    resolveCachedMediaUrl(src, { isVideo }).then((resolved) => {
      if (!cancelled) {
        setActiveSrc(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [src, canCache, inView, isVideo]);

  useEffect(() => {
    if (thumbnailMode || !videoRef.current || !isVideo) return;
    const videoEl = videoRef.current;
    if (isPaused) {
      videoEl.pause();
    } else {
      const p = videoEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          videoEl.muted = true;
          videoEl.play().catch(() => {});
        });
      }
    }
  }, [isPaused, isVideo, thumbnailMode, activeSrc]);

  const handleError = () => {
    if (activeSrc.endsWith('=s0')) {
      setActiveSrc(activeSrc.slice(0, -3));
      return;
    }
    if (activeSrc.startsWith('blob:') && src && activeSrc !== src) {
      setActiveSrc(src);
      return;
    }
    setHasError(true);
  };

  if (hasError) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-dark-surface-container-high via-dark-surface-container to-dark-surface-container-lowest p-4 text-center ${className}`}
        style={style}
        role="img"
        aria-label={alt}
      >
        <span className="material-symbols-outlined text-headline-md text-dark-secondary" aria-hidden="true">
          {isVideo ? 'videocam_off' : 'photo_library'}
        </span>
        <span className="font-title text-xs text-dark-on-surface max-w-md text-balance line-clamp-2">
          {title || alt}
        </span>
        {!thumbnailMode && location && (
          <span className="font-mono text-mono-md text-dark-on-surface-variant">
            {location}
          </span>
        )}
      </div>
    );
  }

  if (isVideo) {
    if (thumbnailMode) {
      const thumbVideoSrc =
        !activeSrc.includes('#') && !activeSrc.startsWith('data:') && !activeSrc.startsWith('blob:')
          ? `${activeSrc}#t=0.1`
          : activeSrc;

      return (
        <video
          src={thumbVideoSrc}
          muted
          playsInline
          preload="metadata"
          onError={handleError}
          className={className}
          style={style}
        />
      );
    }

    return (
      <video
        ref={videoRef}
        src={activeSrc}
        autoPlay
        playsInline
        preload="auto"
        onEnded={onEnded}
        onError={handleError}
        className={className}
        style={style}
      />
    );
  }

  if (canCache && !activeSrc) {
    return (
      <div
        ref={placeholderRef}
        className={`w-full h-full bg-dark-surface-container-high animate-pulse ${className}`}
        style={style}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      ref={imgRef}
      src={activeSrc || src}
      alt={alt}
      loading={thumbnailMode ? 'lazy' : 'eager'}
      decoding="async"
      fetchPriority={thumbnailMode ? 'low' : 'auto'}
      referrerPolicy="no-referrer"
      onError={handleError}
      className={className}
      style={style}
    />
  );
};
