import {
  BackgroundSoundId,
  clampNonEmpty,
  clampRepeatCount,
  isVideoSrc,
  SlideItem,
  SLIDE_CONSTRAINTS,
  SoundIntervalMinutes,
} from './slides';
import { SUPABASE_BUCKET, supabase } from '../lib/supabase';
import { compressImageFileForUpload } from '../utils/imageCompress';
import { getCachedBlobIfPresent, putBlobInMediaCache } from '../utils/mediaCache';
import {
  deleteFileFromR2,
  isR2Configured,
  isR2StoragePath,
  uploadFileToR2,
} from '../utils/r2Storage';

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB image & video support

export interface SupabaseSlideRow {
  id: string;
  title: string;
  card_title: string;
  location: string;
  card_location: string;
  category: 'campaigns' | 'architecture' | 'botanical';
  collection_label: string;
  src: string;
  storage_path?: string | null;
  visibility: 'public' | 'private';
  owner_id?: string | null;
  repeat_count?: number | null;
  is_new?: boolean | null;
  created_at?: string;
}

export interface FetchSlidesResult {
  slides: SlideItem[];
  needsTableSetup: boolean;
  errorMessage?: string;
}

export function rowToSlideItem(row: SupabaseSlideRow): SlideItem {
  return {
    id: row.id,
    category: row.category || 'campaigns',
    collectionLabel: row.collection_label || 'Studio Campaigns',
    cardTitle: row.card_title || row.title || 'Untitled Frame',
    title: row.title || row.card_title || 'Untitled Frame',
    cardLocation: row.card_location || row.location || 'Supabase Cloud',
    location: row.location || row.card_location || 'Supabase Cloud',
    src: row.src,
    storagePath: row.storage_path || undefined,
    isCustom: true,
    ownerId: row.owner_id || undefined,
    visibility: row.visibility,
    createdAtMs: row.created_at ? Date.parse(row.created_at) || 0 : 0,
    source: 'cloud',
    mediaType: isVideoSrc(row.src) ? 'video' : 'image',
    repeatCount:
      row.repeat_count !== undefined && row.repeat_count !== null
        ? clampRepeatCount(row.repeat_count)
        : undefined,
    isNew:
      row.is_new !== undefined && row.is_new !== null
        ? Boolean(row.is_new)
        : undefined,
  };
}

export function getSlidesSignature(slides: SlideItem[]): string {
  return slides
    .map((s) => `${s.id}:${s.title}:${s.src}:${s.repeatCount ?? 1}:${s.isNew ? 1 : 0}`)
    .join('|');
}

export async function fetchSupabasePublicSlides(): Promise<FetchSlidesResult> {
  if (!supabase) {
    return { slides: [], needsTableSetup: false, errorMessage: 'Supabase is not configured.' };
  }

  const pageSize = 500;
  const maxPages = 20; // safety guard up to 10,000 slides
  const allRows: SupabaseSlideRow[] = [];
  const seenIds = new Set<string>();

  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;

    const { data, error } = await supabase
      .from('slides')
      .select('*')
      .eq('visibility', 'public')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);

    if (error) {
      if (
        error.code === 'PGRST205' ||
        error.code === '42501' ||
        error.code === '42703' ||
        error.message.includes('Could not find the table') ||
        error.message.includes('permission denied')
      ) {
        return { slides: [], needsTableSetup: true, errorMessage: error.message };
      }
      return { slides: [], needsTableSetup: false, errorMessage: error.message };
    }

    const batch = (data || []) as SupabaseSlideRow[];
    for (const row of batch) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        allRows.push(row);
      }
    }

    if (batch.length < pageSize) {
      break;
    }
  }

  return {
    slides: allRows.map(rowToSlideItem),
    needsTableSetup: false,
  };
}

function getSafeExtension(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (
    fromName &&
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(fromName)
  ) {
    return fromName;
  }
  const fromMime = file.type.split('/').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  return fromMime || (file.type.startsWith('video/') ? 'mp4' : 'jpg');
}

async function uploadMediaAuto(
  file: File,
  id: string,
  ownerId?: string | null
): Promise<{ url: string; storagePath: string }> {
  if (await isR2Configured()) {
    return uploadFileToR2(file);
  }

  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const ext = getSafeExtension(file);
  const folder = ownerId || 'public';
  const storagePath = `${folder}/${id}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '31536000',
      upsert: false,
      contentType: file.type,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  const { data: publicUrlData } = supabase.storage
    .from(SUPABASE_BUCKET)
    .getPublicUrl(storagePath);

  return {
    url: publicUrlData.publicUrl,
    storagePath,
  };
}

async function removeMediaByPath(storagePath?: string | null): Promise<void> {
  if (!storagePath) return;
  if (isR2StoragePath(storagePath)) {
    await deleteFileFromR2(storagePath).catch(() => {});
    return;
  }
  if (!supabase) return;
  await supabase.storage.from(SUPABASE_BUCKET).remove([storagePath]).catch(() => {});
}

export async function uploadSharedAudioFile(
  file: File
): Promise<{ url: string; storagePath: string }> {
  const id = `audio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  if (await isR2Configured()) {
    return uploadFileToR2(file);
  }
  if (!supabase) {
    throw new Error('Cloud storage is not configured.');
  }
  const rawExt = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  const ext =
    rawExt && ['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac', 'webm'].includes(rawExt)
      ? rawExt
      : 'mp3';
  const storagePath = `public/_audio/${id}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .upload(storagePath, file, {
      cacheControl: '31536000',
      upsert: false,
      contentType: file.type || 'audio/mpeg',
    });
  if (uploadError) {
    throw new Error(`Audio upload failed: ${uploadError.message}`);
  }
  const { data: publicUrlData } = supabase.storage
    .from(SUPABASE_BUCKET)
    .getPublicUrl(storagePath);
  return {
    url: publicUrlData.publicUrl,
    storagePath,
  };
}

export async function deleteSharedAudioFile(storagePath?: string | null): Promise<void> {
  await removeMediaByPath(storagePath);
}

export async function uploadSharedSoundImage(
  file: File
): Promise<{ url: string; storagePath: string }> {
  const isImage = file.type.startsWith('image/');
  const isVideo =
    file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
  if (!isImage && !isVideo) {
    throw new Error('Please choose a valid video (MP4, WebM, MOV) or image file.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 100 MB upload limit.');
  }
  const fileToUpload = isImage ? await compressImageFileForUpload(file) : file;
  const id = `promo-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return uploadMediaAuto(fileToUpload, id, 'public');
}

export interface CreateSupabaseSlideInput {
  file?: File;
  url?: string;
  title: string;
  location?: string;
  ownerId?: string | null;
  repeatCount?: number;
  isNew?: boolean;
}

export async function createSupabaseSlide(input: CreateSupabaseSlideInput): Promise<SlideItem> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const id = `slide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const title = clampNonEmpty(input.title, 'Custom Studio Frame', SLIDE_CONSTRAINTS.TITLE_MAX);
  const location = clampNonEmpty(
    input.location || 'Published Album',
    'Published Album',
    SLIDE_CONSTRAINTS.LOCATION_MAX
  );

  let finalSrc = '';
  let storagePath: string | null = null;

  if (input.file) {
    const isImage = input.file.type.startsWith('image/');
    const isVideo = input.file.type.startsWith('video/');
    if (!isImage && !isVideo) {
      throw new Error('Please select a valid image or video file.');
    }
    if (input.file.size > MAX_UPLOAD_BYTES) {
      throw new Error('File exceeds the 100 MB upload limit.');
    }

    const fileToUpload = isImage ? await compressImageFileForUpload(input.file) : input.file;
    const uploaded = await uploadMediaAuto(fileToUpload, id, input.ownerId);
    storagePath = uploaded.storagePath;
    finalSrc = uploaded.url;
  } else {
    const trimmed = (input.url || '').trim();
    if (!trimmed || !/^https?:\/\/.+/.test(trimmed)) {
      throw new Error('Please enter a valid https:// or http:// image URL.');
    }
    finalSrc = trimmed;
  }

  const repeatCount = clampRepeatCount(input.repeatCount);
  const isNew = Boolean(input.isNew);
  const baseRowPayload: Omit<SupabaseSlideRow, 'created_at'> = {
    id,
    title,
    card_title: title,
    location,
    card_location: location,
    category: 'campaigns',
    collection_label: 'Studio Campaigns',
    src: finalSrc,
    storage_path: storagePath,
    visibility: 'public',
    owner_id: input.ownerId || null,
  };
  const payloadWithExtras: Omit<SupabaseSlideRow, 'created_at'> = {
    ...baseRowPayload,
    ...(repeatCount > 1 ? { repeat_count: repeatCount } : {}),
    ...(isNew ? { is_new: true } : {}),
  };

  let insertResult = await supabase
    .from('slides')
    .insert(payloadWithExtras)
    .select('*')
    .single();

  if (
    insertResult.error &&
    (repeatCount > 1 || isNew) &&
    (insertResult.error.code === '42703' ||
      insertResult.error.code === 'PGRST204' ||
      insertResult.error.message.includes('repeat_count') ||
      insertResult.error.message.includes('is_new'))
  ) {
    // Fallback if only one optional column exists or neither exists
    const retryWithRepeatOnly: Omit<SupabaseSlideRow, 'created_at'> =
      repeatCount > 1 && !insertResult.error.message.includes('repeat_count')
        ? { ...baseRowPayload, repeat_count: repeatCount }
        : baseRowPayload;
    insertResult = await supabase
      .from('slides')
      .insert(retryWithRepeatOnly)
      .select('*')
      .single();

    if (
      insertResult.error &&
      retryWithRepeatOnly !== baseRowPayload &&
      (insertResult.error.code === '42703' ||
        insertResult.error.code === 'PGRST204' ||
        insertResult.error.message.includes('repeat_count'))
    ) {
      insertResult = await supabase
        .from('slides')
        .insert(baseRowPayload)
        .select('*')
        .single();
    }
  }

  const { data, error: insertError } = insertResult;

  if (insertError) {
    if (storagePath) {
      await removeMediaByPath(storagePath);
    }
    if (insertError.code === 'PGRST205') {
      throw new Error('The "slides" table does not exist in Supabase yet. Run the setup SQL first.');
    }
    throw new Error(insertError.message);
  }

  const created = rowToSlideItem(data as SupabaseSlideRow);
  return { ...created, repeatCount, isNew };
}

export async function updateSupabaseSlideTitle(slideId: string, newTitle: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const title = clampNonEmpty(newTitle, 'Custom Studio Frame', SLIDE_CONSTRAINTS.TITLE_MAX);
  const { error } = await supabase
    .from('slides')
    .update({ title, card_title: title })
    .eq('id', slideId);

  if (error) {
    throw new Error(error.message);
  }
}

export interface SharedBackgroundSoundMeta {
  soundId: BackgroundSoundId;
  url?: string;
  storagePath?: string;
  name?: string;
  volume?: number;
  intervalMinutes?: SoundIntervalMinutes;
  popupImageUrl?: string;
  popupImageStoragePath?: string;
  popupImageName?: string;
  updatedAt: number;
}

export interface SharedSlideMeta {
  newBadges: Record<string, boolean>;
  repeats: Record<string, number>;
  backgroundSound?: SharedBackgroundSoundMeta;
  updatedAt: number;
}

const META_FOLDER = 'public/_meta';
const META_FILE_PATTERN = /^state-(\d+)-([a-z0-9]+)\.json$/i;
let metaWriteQueue: Promise<unknown> = Promise.resolve();

function isOptionalColumnOrPermissionError(error: { code?: string; message?: string }): boolean {
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    code === '42501' ||
    msg.includes('repeat_count') ||
    msg.includes('is_new') ||
    msg.includes('permission denied')
  );
}

export async function fetchSharedSlideMeta(): Promise<{
  meta: SharedSlideMeta;
  found: boolean;
  fileNames: string[];
}> {
  const empty: SharedSlideMeta = { newBadges: {}, repeats: {}, updatedAt: 0 };
  if (!supabase) {
    return { meta: empty, found: false, fileNames: [] };
  }

  try {
    const { data: files, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .list(META_FOLDER, {
        limit: 25,
        sortBy: { column: 'name', order: 'desc' },
      });

    if (error || !files || files.length === 0) {
      return { meta: empty, found: false, fileNames: [] };
    }

    const stateFiles = files
      .map((f) => f.name)
      .filter((name) => META_FILE_PATTERN.test(name))
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

    if (stateFiles.length === 0) {
      return { meta: empty, found: false, fileNames: [] };
    }

    const latestName = stateFiles[0];
    const { data: urlData } = supabase.storage
      .from(SUPABASE_BUCKET)
      .getPublicUrl(`${META_FOLDER}/${latestName}`);

    const res = await fetch(`${urlData.publicUrl}?t=${Date.now()}`, {
      cache: 'no-store',
    });

    if (!res.ok) {
      return { meta: empty, found: false, fileNames: stateFiles };
    }

    const parsed = (await res.json()) as Partial<SharedSlideMeta>;
    const newBadges: Record<string, boolean> = {};
    if (parsed.newBadges && typeof parsed.newBadges === 'object') {
      for (const [id, val] of Object.entries(parsed.newBadges)) {
        if (val === true) newBadges[id] = true;
      }
    }

    const repeats: Record<string, number> = {};
    if (parsed.repeats && typeof parsed.repeats === 'object') {
      for (const [id, val] of Object.entries(parsed.repeats)) {
        const clamped = clampRepeatCount(val);
        if (clamped > 1) repeats[id] = clamped;
      }
    }

    let backgroundSound: SharedBackgroundSoundMeta | undefined;
    if (parsed.backgroundSound && typeof parsed.backgroundSound === 'object') {
      const bs = parsed.backgroundSound as Partial<SharedBackgroundSoundMeta>;
      const validIds: BackgroundSoundId[] = [
        'store_voice',
        'soft_chime',
        'crystal_ding',
        'golden_arpeggio',
        'custom',
      ];
      if (bs.soundId && validIds.includes(bs.soundId)) {
        const validIntervals: SoundIntervalMinutes[] = [5, 10, 15, 20, 30];
        backgroundSound = {
          soundId: bs.soundId,
          url: typeof bs.url === 'string' ? bs.url : undefined,
          storagePath: typeof bs.storagePath === 'string' ? bs.storagePath : undefined,
          name: typeof bs.name === 'string' ? bs.name : undefined,
          volume:
            typeof bs.volume === 'number' && Number.isFinite(bs.volume)
              ? Math.max(0, Math.min(1, bs.volume))
              : undefined,
          intervalMinutes:
            bs.intervalMinutes && validIntervals.includes(bs.intervalMinutes)
              ? bs.intervalMinutes
              : undefined,
          popupImageUrl: typeof bs.popupImageUrl === 'string' ? bs.popupImageUrl : undefined,
          popupImageStoragePath:
            typeof bs.popupImageStoragePath === 'string'
              ? bs.popupImageStoragePath
              : undefined,
          popupImageName: typeof bs.popupImageName === 'string' ? bs.popupImageName : undefined,
          updatedAt: typeof bs.updatedAt === 'number' ? bs.updatedAt : 0,
        };
      }
    }

    return {
      meta: {
        newBadges,
        repeats,
        backgroundSound,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      },
      found: true,
      fileNames: stateFiles,
    };
  } catch {
    return { meta: empty, found: false, fileNames: [] };
  }
}

export function saveSharedSlideMetaEntries(
  entries: Array<{ slideId: string; isNew?: boolean; repeatCount?: number }>
): Promise<SharedSlideMeta | null> {
  if (!supabase || entries.length === 0) {
    return Promise.resolve(null);
  }

  const run = async (): Promise<SharedSlideMeta | null> => {
    if (!supabase) return null;
    const latest = await fetchSharedSlideMeta();
    const nextNewBadges: Record<string, boolean> = { ...latest.meta.newBadges };
    const nextRepeats: Record<string, number> = { ...latest.meta.repeats };

    for (const entry of entries) {
      if (!entry.slideId) continue;
      if (entry.isNew !== undefined) {
        if (entry.isNew) {
          nextNewBadges[entry.slideId] = true;
        } else {
          delete nextNewBadges[entry.slideId];
        }
      }
      if (entry.repeatCount !== undefined) {
        const clamped = clampRepeatCount(entry.repeatCount);
        if (clamped > 1) {
          nextRepeats[entry.slideId] = clamped;
        } else {
          delete nextRepeats[entry.slideId];
        }
      }
    }

    const nextMeta: SharedSlideMeta = {
      newBadges: nextNewBadges,
      repeats: nextRepeats,
      ...(latest.meta.backgroundSound ? { backgroundSound: latest.meta.backgroundSound } : {}),
      updatedAt: Date.now(),
    };

    const fileName = `state-${nextMeta.updatedAt}-${Math.random().toString(36).slice(2, 8)}.json`;
    const filePath = `${META_FOLDER}/${fileName}`;
    const blob = new Blob([JSON.stringify(nextMeta)], { type: 'application/json' });

    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(filePath, blob, {
        cacheControl: '0',
        upsert: false,
        contentType: 'application/json',
      });

    if (uploadError) {
      throw new Error(`Failed to sync sticker state: ${uploadError.message}`);
    }

    if (latest.fileNames.length > 0) {
      const oldPaths = latest.fileNames.map((name) => `${META_FOLDER}/${name}`);
      await supabase.storage.from(SUPABASE_BUCKET).remove(oldPaths).catch(() => {});
    }

    return nextMeta;
  };

  const result = metaWriteQueue.then(run, run);
  metaWriteQueue = result.catch(() => null);
  return result;
}

export function saveSharedBackgroundSound(
  sound: SharedBackgroundSoundMeta
): Promise<SharedSlideMeta | null> {
  if (!supabase) {
    return Promise.resolve(null);
  }

  const run = async (): Promise<SharedSlideMeta | null> => {
    if (!supabase) return null;
    const latest = await fetchSharedSlideMeta();
    const now = Date.now();
    const nextMeta: SharedSlideMeta = {
      newBadges: { ...latest.meta.newBadges },
      repeats: { ...latest.meta.repeats },
      backgroundSound: {
        ...sound,
        updatedAt: now,
      },
      updatedAt: now,
    };

    const fileName = `state-${nextMeta.updatedAt}-${Math.random().toString(36).slice(2, 8)}.json`;
    const filePath = `${META_FOLDER}/${fileName}`;
    const blob = new Blob([JSON.stringify(nextMeta)], { type: 'application/json' });

    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(filePath, blob, {
        cacheControl: '0',
        upsert: false,
        contentType: 'application/json',
      });

    if (uploadError) {
      throw new Error(`Failed to sync background sound: ${uploadError.message}`);
    }

    if (latest.fileNames.length > 0) {
      const oldPaths = latest.fileNames.map((name) => `${META_FOLDER}/${name}`);
      await supabase.storage.from(SUPABASE_BUCKET).remove(oldPaths).catch(() => {});
    }

    return nextMeta;
  };

  const result = metaWriteQueue.then(run, run);
  metaWriteQueue = result.catch(() => null);
  return result;
}

export async function updateSupabaseSlideRepeatCount(
  slideId: string,
  repeatCount: number
): Promise<{ persistedToDb: boolean }> {
  if (!supabase) {
    return { persistedToDb: false };
  }
  const clamped = clampRepeatCount(repeatCount);
  const { error } = await supabase
    .from('slides')
    .update({ repeat_count: clamped })
    .eq('id', slideId);

  if (error) {
    if (isOptionalColumnOrPermissionError(error)) {
      return { persistedToDb: false };
    }
    throw new Error(error.message);
  }
  return { persistedToDb: true };
}

export async function updateSupabaseSlideIsNew(
  slideId: string,
  isNew: boolean
): Promise<{ persistedToDb: boolean }> {
  if (!supabase) {
    return { persistedToDb: false };
  }
  const { error } = await supabase
    .from('slides')
    .update({ is_new: Boolean(isNew) })
    .eq('id', slideId);

  if (error) {
    if (isOptionalColumnOrPermissionError(error)) {
      return { persistedToDb: false };
    }
    throw new Error(error.message);
  }
  return { persistedToDb: true };
}

export async function deleteSupabaseSlide(slide: SlideItem): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { error } = await supabase.from('slides').delete().eq('id', slide.id);
  if (error) {
    throw new Error(error.message);
  }

  if (slide.storagePath) {
    await removeMediaByPath(slide.storagePath);
  }
}

export function isOptimizableCloudImage(slide: SlideItem): boolean {
  if (slide.source !== 'cloud') return false;
  if (isVideoSrc(slide.src, slide.mediaType)) return false;
  if (!slide.src.includes('/storage/v1/object/public/')) return false;
  const cleanUrl = slide.src.split('?')[0].split('#')[0].toLowerCase();
  if (cleanUrl.endsWith('.webp') || cleanUrl.endsWith('.gif') || cleanUrl.endsWith('.svg')) {
    return false;
  }
  return (
    cleanUrl.endsWith('.png') ||
    cleanUrl.endsWith('.jpg') ||
    cleanUrl.endsWith('.jpeg') ||
    cleanUrl.endsWith('.bmp')
  );
}

export interface OptimizeSlideResult {
  replaced: boolean;
  newSlide?: SlideItem;
  oldBytes: number;
  newBytes: number;
  savedBytes: number;
  reason?: string;
}

export async function optimizeSupabaseSlideToWebp(
  slide: SlideItem,
  ownerId?: string | null
): Promise<OptimizeSlideResult> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  if (!isOptimizableCloudImage(slide)) {
    return { replaced: false, oldBytes: 0, newBytes: 0, savedBytes: 0, reason: 'already_optimized' };
  }

  // Reuse cached local blob when available so conversion does not trigger extra egress
  let sourceBlob = await getCachedBlobIfPresent(slide.src);
  if (!sourceBlob) {
    const res = await fetch(slide.src, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) {
      throw new Error(`Unable to download "${slide.title}"`);
    }
    sourceBlob = await res.blob();
  }

  const oldBytes = sourceBlob.size;
  const guessedMime = sourceBlob.type && sourceBlob.type.startsWith('image/')
    ? sourceBlob.type
    : slide.src.toLowerCase().includes('.png')
    ? 'image/png'
    : 'image/jpeg';
  const extFromMime = guessedMime.split('/')[1] || 'png';
  const originalFile = new File([sourceBlob], `${slide.id}.${extFromMime}`, { type: guessedMime });

  const compressedFile = await compressImageFileForUpload(originalFile);
  const newBytes = compressedFile.size;

  // Only replace if the compressed image saves meaningful space (>20% or >50KB)
  const savedBytes = Math.max(0, oldBytes - newBytes);
  if (savedBytes < 50_000 && newBytes >= oldBytes * 0.8) {
    return { replaced: false, oldBytes, newBytes, savedBytes: 0, reason: 'no_meaningful_saving' };
  }

  const newId = `slide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const uploaded = await uploadMediaAuto(compressedFile, newId, slide.ownerId || ownerId);
  const newStoragePath = uploaded.storagePath;
  const newSrc = uploaded.url;

  const repeatCount = clampRepeatCount(slide.repeatCount);
  const isNew = Boolean(slide.isNew);
  const createdAtIso =
    slide.createdAtMs && slide.createdAtMs > 0
      ? new Date(slide.createdAtMs).toISOString()
      : undefined;

  const baseRowPayload: Omit<SupabaseSlideRow, 'created_at'> & { created_at?: string } = {
    id: newId,
    title: slide.title,
    card_title: slide.cardTitle || slide.title,
    location: slide.location,
    card_location: slide.cardLocation || slide.location,
    category: slide.category || 'campaigns',
    collection_label: slide.collectionLabel || 'Studio Campaigns',
    src: newSrc,
    storage_path: newStoragePath,
    visibility: slide.visibility || 'public',
    owner_id: slide.ownerId || ownerId || null,
    ...(createdAtIso ? { created_at: createdAtIso } : {}),
  };

  let insertResult = await supabase
    .from('slides')
    .insert({
      ...baseRowPayload,
      ...(repeatCount > 1 ? { repeat_count: repeatCount } : {}),
      ...(isNew ? { is_new: true } : {}),
    })
    .select('*')
    .single();

  if (
    insertResult.error &&
    isOptionalColumnOrPermissionError(insertResult.error)
  ) {
    insertResult = await supabase
      .from('slides')
      .insert(baseRowPayload)
      .select('*')
      .single();
  }

  if (insertResult.error || !insertResult.data) {
    await removeMediaByPath(newStoragePath);
    throw new Error(insertResult.error?.message || 'Failed to insert optimized slide');
  }

  // Delete old database row only AFTER the new optimized row exists safely
  const { error: deleteOldError } = await supabase
    .from('slides')
    .delete()
    .eq('id', slide.id);

  if (deleteOldError) {
    // Roll back the new row/file so no duplicates remain
    await supabase.from('slides').delete().eq('id', newId);
    await removeMediaByPath(newStoragePath);
    throw new Error(`Failed to replace old slide: ${deleteOldError.message}`);
  }

  // Remove old heavy PNG/JPG from storage and cache the new WebP locally
  if (slide.storagePath) {
    await removeMediaByPath(slide.storagePath);
  }
  await putBlobInMediaCache(newSrc, compressedFile);

  const created = rowToSlideItem(insertResult.data as SupabaseSlideRow);
  return {
    replaced: true,
    newSlide: { ...created, repeatCount, isNew },
    oldBytes,
    newBytes,
    savedBytes,
  };
}
