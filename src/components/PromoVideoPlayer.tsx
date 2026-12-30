import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PROMO_VIDEO_FALLBACK_URL,
  DEFAULT_PROMO_VIDEO_URL,
} from '../data/slides';

interface PromoVideoPlayerProps {
  src: string;
  volume: number;
  onClose: () => void;
  onEnded?: () => void;
}

type PlaybackStatus = 'loading' | 'playing' | 'blocked' | 'error';

function buildCandidateUrls(primaryUrl: string): string[] {
  const list: string[] = [];
  const add = (url?: string) => {
    if (url && !list.includes(url)) {
      list.push(url);
    }
  };

  add(primaryUrl);

  if (primaryUrl === DEFAULT_PROMO_VIDEO_URL) {
    add(DEFAULT_PROMO_VIDEO_FALLBACK_URL);
  } else if (primaryUrl === DEFAULT_PROMO_VIDEO_FALLBACK_URL) {
    add(DEFAULT_PROMO_VIDEO_URL);
  }

  // Same-origin streaming proxy fallback for Smart TVs that reject cross-origin video TLS/CORS
  if (
    primaryUrl.startsWith('https://tzucpzuvqegwozfozsdw.supabase.co/') ||
    primaryUrl.startsWith('https://pub-c204c682f57040d0b52c9db77c369c2a.r2.dev/')
  ) {
    add(`/api/media/video?url=${encodeURIComponent(primaryUrl)}`);
  }

  return list;
}

export const PromoVideoPlayer: React.FC<PromoVideoPlayerProps> = ({
  src,
  volume,
  onClose,
  onEnded,
}) => {
  const candidates = useMemo(() => buildCandidateUrls(src), [src]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [status, setStatus] = useState<PlaybackStatus>('loading');
  const [isMuted, setIsMuted] = useState(false);
  const [errorDetail, setErrorDetail] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stallTimerRef = useRef<number | null>(null);

  const activeUrl = candidates[sourceIndex] || src;
  const clampedVol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));

  useEffect(() => {
    setSourceIndex(0);
    setStatus('loading');
    setIsMuted(false);
    setErrorDetail('');
  }, [src]);

  const tryNextSourceOrFail = useCallback(
    (reason: string) => {
      if (stallTimerRef.current !== null) {
        window.clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      if (sourceIndex + 1 < candidates.length) {
        setSourceIndex((idx) => idx + 1);
        setStatus('loading');
        setErrorDetail('');
      } else {
        setStatus('error');
        setErrorDetail(reason);
      }
    },
    [sourceIndex, candidates.length]
  );

  // Start playback ONCE per candidate URL without fighting muted autoplay fallback
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !activeUrl) return;

    let cancelled = false;
    setStatus('loading');
    videoEl.volume = clampedVol;
    videoEl.muted = clampedVol <= 0;
    setIsMuted(clampedVol <= 0);

    // If the TV browser fails silently and stays at readyState 0 for 9 seconds, switch to fallback source
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
    }
    stallTimerRef.current = window.setTimeout(() => {
      if (cancelled) return;
      const el = videoRef.current;
      if (el && el.readyState < 2 && el.currentTime === 0) {
        tryNextSourceOrFail('Timeout loading video');
      }
    }, 9000);

    const attemptPlay = () => {
      if (cancelled) return;
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (cancelled) return;
          // Smart TV / Chrome autoplay fallback: retry muted so frames always appear
          videoEl.muted = true;
          setIsMuted(true);
          const mutedPromise = videoEl.play();
          if (mutedPromise && typeof mutedPromise.catch === 'function') {
            mutedPromise.catch(() => {
              if (!cancelled) {
                setStatus('blocked');
              }
            });
          }
        });
      }
    };

    attemptPlay();

    return () => {
      cancelled = true;
      if (stallTimerRef.current !== null) {
        window.clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
    };
    // Intentionally run once per activeUrl so volume slider changes do not restart playback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl]);

  // Sync live volume changes without restarting video
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = clampedVol;
    }
  }, [clampedVol]);

  const handleUnmuteOrPlay = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const targetVol = clampedVol > 0 ? clampedVol : 1;
    videoEl.muted = false;
    videoEl.volume = targetVol;
    setIsMuted(false);
    const p = videoEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        videoEl.muted = true;
        setIsMuted(true);
        videoEl.play().catch(() => {
          setStatus('blocked');
        });
      });
    }
  }, [clampedVol]);

  // TV remote key handling while promo video is visible
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'MediaPlayPause') {
        const videoEl = videoRef.current;
        if (!videoEl) return;
        e.preventDefault();
        e.stopPropagation();
        if (videoEl.paused || videoEl.muted) {
          handleUnmuteOrPlay();
        } else {
          videoEl.pause();
          setStatus('blocked');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose, handleUnmuteOrPlay]);

  const handleRetry = () => {
    setSourceIndex(0);
    setStatus('loading');
    setErrorDetail('');
    if (videoRef.current) {
      videoRef.current.load();
      handleUnmuteOrPlay();
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Scheduled promotion video"
      className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-3 md:p-6"
    >
      {/* Top-Right Close Button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close promo video"
        className="fixed top-4 right-4 z-50 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-dark-surface-container text-white border border-[#FEAE01] font-khmer text-sm hover:bg-[#FEAE01] hover:text-black transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-base" aria-hidden="true">
          close
        </span>
        <span>បិទ</span>
      </button>

      {/*
        IMPORTANT FOR SMART TV BROWSERS (Samsung Tizen, LG webOS, Android TV WebView):
        Render <video> directly with explicit viewport dimensions, NO border-radius,
        NO overflow-hidden, NO aspect-ratio, NO backdrop-blur, NO opacity animation,
        and transparent background so hardware video planes never render as a solid black box.
      */}
      <video
        key={activeUrl}
        ref={videoRef}
        src={activeUrl}
        autoPlay
        playsInline
        controls
        preload="auto"
        onPlaying={() => {
          if (stallTimerRef.current !== null) {
            window.clearTimeout(stallTimerRef.current);
            stallTimerRef.current = null;
          }
          setStatus('playing');
          setErrorDetail('');
        }}
        onTimeUpdate={() => {
          if (status === 'loading') {
            setStatus('playing');
          }
        }}
        onEnded={() => {
          if (onEnded) {
            onEnded();
          } else {
            onClose();
          }
        }}
        onError={(e) => {
          const mediaErr = e.currentTarget.error;
          const code = mediaErr ? `Code ${mediaErr.code}` : 'Decode/Network error';
          tryNextSourceOrFail(code);
        }}
        className="block w-[92vw] h-[80vh] max-w-[1280px] max-h-[720px] object-contain bg-transparent border-2 border-[#FEAE01]"
      />

      {/* Loading Indicator */}
      {status === 'loading' && (
        <div className="mt-3 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-dark-surface-container border border-[#FEAE01]/70 text-white font-khmer text-sm">
          <span className="material-symbols-outlined text-base text-[#FEAE01] animate-spin" aria-hidden="true">
            progress_activity
          </span>
          <span>កំពុងផ្ទុកវីដេអូ...</span>
        </div>
      )}

      {/* Unmute Prompt when TV browser blocks unmuted autoplay */}
      {status === 'playing' && isMuted && (
        <button
          type="button"
          onClick={handleUnmuteOrPlay}
          className="mt-3 inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#FEAE01] text-black font-khmer font-semibold text-sm shadow-lg cursor-pointer"
        >
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            volume_up
          </span>
          <span>ចុច OK ឬចុចទីនេះដើម្បីបើកសម្លេង</span>
        </button>
      )}

      {/* Manual Play Button if TV blocks all autoplay */}
      {status === 'blocked' && (
        <button
          type="button"
          onClick={handleUnmuteOrPlay}
          className="mt-3 inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#FEAE01] text-black font-khmer font-bold text-base shadow-lg cursor-pointer"
        >
          <span className="material-symbols-outlined text-xl" aria-hidden="true">
            play_arrow
          </span>
          <span>ចុច OK ដើម្បីចាក់វីដេអូ</span>
        </button>
      )}

      {/* Readable Error State with Retry */}
      {status === 'error' && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 rounded-lg bg-dark-surface-container border border-dark-error text-white font-khmer text-sm">
          <span>មិនអាចចាក់វីដេអូបានទេ ({errorDetail || 'Network error'})</span>
          <button
            type="button"
            onClick={handleRetry}
            className="px-3.5 py-1 rounded-full bg-[#FEAE01] text-black font-semibold cursor-pointer"
          >
            សាកល្បងម្ដងទៀត
          </button>
        </div>
      )}
    </div>
  );
};
