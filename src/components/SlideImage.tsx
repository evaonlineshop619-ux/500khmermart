import React, { useState, useEffect } from 'react';

interface SlideImageProps {
  src: string;
  alt: string;
  title?: string;
  location?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const SlideImage: React.FC<SlideImageProps> = ({
  src,
  alt,
  title,
  location,
  className = '',
  style,
}) => {
  const [activeSrc, setActiveSrc] = useState(src);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setActiveSrc(src);
    setHasError(false);
  }, [src]);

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
        className={`w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-dark-surface-container-high via-dark-surface-container to-dark-surface-container-lowest p-6 text-center ${className}`}
        style={style}
        role="img"
        aria-label={alt}
      >
        <span className="material-symbols-outlined text-headline-lg text-dark-secondary" aria-hidden="true">
          photo_library
        </span>
        <span className="font-title text-title-md text-dark-on-surface max-w-md text-balance">
          {title || alt}
        </span>
        {location && (
          <span className="font-mono text-mono-md text-dark-on-surface-variant">
            {location}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="eager"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={handleError}
      className={className}
      style={style}
    />
  );
};
