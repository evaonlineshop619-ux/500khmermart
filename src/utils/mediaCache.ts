const MEDIA_CACHE_NAME = '500mart-slides-media-v1';
const MAX_VIDEO_CACHE_BYTES = 25 * 1024 * 1024; // 25 MB cap for looping promo videos

const objectUrlMap = new Map<string, string>();
const inFlightMap = new Map<string, Promise<string>>();

export function isCacheableStorageUrl(src?: string): boolean {
  if (!src) return false;
  if (!src.startsWith('https://')) return false;
  return src.includes('/storage/v1/object/public/');
}

export function isCacheableStorageImage(src?: string): boolean {
  return isCacheableStorageUrl(src);
}

export function getSyncCachedMediaUrl(src: string): string | null {
  return objectUrlMap.get(src) || null;
}

export async function getCachedBlobIfPresent(src: string): Promise<Blob | null> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return null;
  }
  try {
    const cache = await window.caches.open(MEDIA_CACHE_NAME);
    const match = await cache.match(src);
    if (!match) return null;
    const blob = await match.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

export async function putBlobInMediaCache(src: string, blob: Blob): Promise<void> {
  if (!isCacheableStorageUrl(src) || typeof window === 'undefined' || !('caches' in window)) {
    return;
  }
  try {
    const cache = await window.caches.open(MEDIA_CACHE_NAME);
    await cache.put(
      src,
      new Response(blob, {
        status: 200,
        headers: { 'Content-Type': blob.type || 'application/octet-stream' },
      })
    );
    if (!objectUrlMap.has(src)) {
      objectUrlMap.set(src, URL.createObjectURL(blob));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function resolveCachedMediaUrl(
  src: string,
  options?: { isVideo?: boolean }
): Promise<string> {
  if (options?.isVideo || !isCacheableStorageUrl(src)) {
    return src;
  }

  const existing = objectUrlMap.get(src);
  if (existing) {
    return existing;
  }

  const inFlight = inFlightMap.get(src);
  if (inFlight) {
    return inFlight;
  }

  const isVideo = Boolean(options?.isVideo);

  const promise = (async (): Promise<string> => {
    try {
      if (typeof window === 'undefined' || !('caches' in window)) {
        return src;
      }

      const cache = await window.caches.open(MEDIA_CACHE_NAME);
      let response = await cache.match(src);

      if (!response) {
        const fetched = await fetch(src, {
          mode: 'cors',
          credentials: 'omit',
          cache: 'force-cache',
        });
        if (!fetched.ok) {
          return src;
        }

        if (isVideo) {
          const contentLenHeader = fetched.headers.get('content-length');
          const declaredBytes = contentLenHeader ? Number(contentLenHeader) : NaN;
          // Skip caching huge videos or unknown sizes so streaming starts immediately
          if (!Number.isFinite(declaredBytes) || declaredBytes <= 0 || declaredBytes > MAX_VIDEO_CACHE_BYTES) {
            return src;
          }
          await cache.put(src, fetched.clone()).catch(() => {});
          response = fetched;
        } else {
          // Clone before reading body so Cache Storage stores a pristine copy
          await cache.put(src, fetched.clone()).catch(() => {});
          response = fetched;
        }
      }

      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        return src;
      }

      const blobUrl = URL.createObjectURL(blob);
      objectUrlMap.set(src, blobUrl);
      return blobUrl;
    } catch {
      return src;
    } finally {
      inFlightMap.delete(src);
    }
  })();

  inFlightMap.set(src, promise);
  return promise;
}

export function preloadCachedMedia(src: string, isVideo = false): void {
  if (!isCacheableStorageUrl(src)) return;
  if (objectUrlMap.has(src) || inFlightMap.has(src)) return;
  void resolveCachedMediaUrl(src, { isVideo });
}

export async function pruneMediaCache(validSrcs: Set<string>): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(MEDIA_CACHE_NAME);
    const keys = await cache.keys();
    for (const req of keys) {
      if (!validSrcs.has(req.url)) {
        await cache.delete(req);
        const existingBlobUrl = objectUrlMap.get(req.url);
        if (existingBlobUrl) {
          URL.revokeObjectURL(existingBlobUrl);
          objectUrlMap.delete(req.url);
        }
      }
    }
  } catch {
    // Ignore Cache Storage errors in private/restricted browsers
  }
}
