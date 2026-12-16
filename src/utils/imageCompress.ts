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
