const MAX_TARGET_BYTES = 860_000;
const MAX_WIDTH = 2560;
const MAX_HEIGHT = 1440;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function compressDataUrlIfNeeded(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }

  const img = await loadImageElement(dataUrl);
  const origW = img.naturalWidth || MAX_WIDTH;
  const origH = img.naturalHeight || MAX_HEIGHT;

  // Preserve original file pixel-for-pixel when already sized cleanly for TV & Firestore
  if (dataUrl.length <= MAX_TARGET_BYTES && origW <= MAX_WIDTH && origH <= MAX_HEIGHT) {
    return dataUrl;
  }

  const baseScale = Math.min(1, MAX_WIDTH / origW, MAX_HEIGHT / origH);
  const baseW = Math.max(1, Math.round(origW * baseScale));
  const baseH = Math.max(1, Math.round(origH * baseScale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return dataUrl;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Try crisp QHD -> Full HD -> HD tiers using high-quality WebP first, then JPEG fallback
  const dimensionTargets = [
    { w: baseW, h: baseH },
    ...(baseW > 1920 || baseH > 1080
      ? [
          {
            w: Math.round(origW * Math.min(1, 1920 / origW, 1080 / origH)),
            h: Math.round(origH * Math.min(1, 1920 / origW, 1080 / origH)),
          },
        ]
      : []),
    ...(baseW > 1600 || baseH > 900
      ? [
          {
            w: Math.round(origW * Math.min(1, 1600 / origW, 900 / origH)),
            h: Math.round(origH * Math.min(1, 1600 / origW, 900 / origH)),
          },
        ]
      : []),
    {
      w: Math.max(640, Math.round(baseW * 0.65)),
      h: Math.max(360, Math.round(baseH * 0.65)),
    },
  ];

  const encodings: { mime: string; qualities: number[] }[] = [
    { mime: 'image/webp', qualities: [0.94, 0.88, 0.82, 0.74] },
    { mime: 'image/jpeg', qualities: [0.92, 0.85, 0.78, 0.68] },
  ];

  for (const dims of dimensionTargets) {
    canvas.width = dims.w;
    canvas.height = dims.h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, dims.w, dims.h);
    ctx.drawImage(img, 0, 0, dims.w, dims.h);

    for (const enc of encodings) {
      for (const q of enc.qualities) {
        const encoded = canvas.toDataURL(enc.mime, q);
        if (encoded.startsWith(`data:${enc.mime}`) && encoded.length <= MAX_TARGET_BYTES) {
          return encoded;
        }
      }
    }
  }

  return canvas.toDataURL('image/jpeg', 0.6);
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  const raw = await readFileAsDataUrl(file);
  return compressDataUrlIfNeeded(raw);
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

/**
 * Compresses large uploaded images (especially heavy 2-3MB PNGs) into crisp WebP
 * (max 1920x1080) before uploading to Supabase Storage to drastically cut egress.
 */
export async function compressImageFileForUpload(file: File): Promise<File> {
  if (
    !file.type.startsWith('image/') ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml'
  ) {
    return file;
  }

  // Skip tiny already-optimized images under 180 KB
  if (file.size <= 180_000 && file.type === 'image/webp') {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const origW = img.naturalWidth || 1920;
    const origH = img.naturalHeight || 1080;

    const maxW = 1920;
    const maxH = 1080;
    const scale = Math.min(1, maxW / origW, maxH / origH);
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToBlob(canvas, 'image/webp', 0.82);
    let mime = 'image/webp';
    let ext = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
      mime = 'image/jpeg';
      ext = 'jpg';
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'slide';
    return new File([blob], `${baseName}.${ext}`, {
      type: mime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
