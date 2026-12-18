import React, { useState, useEffect, useRef } from 'react';
import { isVideoSrc } from '../data/slides';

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
  const [activeSrc, setActiveSrc] = useState(src);
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setActiveSrc(src);
    setHasError(false);
  }, [src]);

  const isVideo = isVideoSrc(activeSrc, mediaType);

  useEffect(() => {
    if (thumbnailMode || !videoRef.current || !isVideo) return;
    if (isPaused) {
      videoRef.current.pause();
    } else {
      videoRef.current.play().catch(() => {});
    }
  }, [isPaused, isVideo, thumbnailMode]);

  const handleError = () => {
    if (activeSrc.endsWith('=s0')) {
      setActiveSrc(activeSrc.slice(0, -3));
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

  return (
    <img
      src={activeSrc}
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
