import {
  clampNonEmpty,
  clampRepeatCount,
  isVideoSrc,
  SlideItem,
  SLIDE_CONSTRAINTS,
} from './slides';
import { SUPABASE_BUCKET, supabase } from '../lib/supabase';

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
  };
}

export function getSlidesSignature(slides: SlideItem[]): string {
  return slides.map((s) => `${s.id}:${s.title}:${s.src}:${s.repeatCount ?? 1}`).join('|');
}

export async function fetchSupabasePublicSlides(): Promise<FetchSlidesResult> {
  if (!supabase) {
    return { slides: [], needsTableSetup: false, errorMessage: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase
    .from('slides')
    .select('*')
    .eq('visibility', 'public')
    .order('created_at', { ascending: false })
    .limit(100);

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

  const rows = (data || []) as SupabaseSlideRow[];
  return {
    slides: rows.map(rowToSlideItem),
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

export interface CreateSupabaseSlideInput {
  file?: File;
  url?: string;
  title: string;
  location?: string;
  ownerId?: string | null;
  repeatCount?: number;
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

    const ext = getSafeExtension(input.file);
    const folder = input.ownerId || 'public';
    storagePath = `${folder}/${id}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, input.file, {
        cacheControl: '3600',
        upsert: false,
        contentType: input.file.type,
      });

    if (uploadError) {
      throw new Error(`Storage upload failed: ${uploadError.message}`);
    }

    const { data: publicUrlData } = supabase.storage
      .from(SUPABASE_BUCKET)
      .getPublicUrl(storagePath);

    finalSrc = publicUrlData.publicUrl;
  } else {
    const trimmed = (input.url || '').trim();
    if (!trimmed || !/^https?:\/\/.+/.test(trimmed)) {
      throw new Error('Please enter a valid https:// or http:// image URL.');
    }
    finalSrc = trimmed;
  }

  const repeatCount = clampRepeatCount(input.repeatCount);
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
  const payloadWithRepeat: Omit<SupabaseSlideRow, 'created_at'> =
    repeatCount > 1 ? { ...baseRowPayload, repeat_count: repeatCount } : baseRowPayload;

  let insertResult = await supabase
    .from('slides')
    .insert(payloadWithRepeat)
    .select('*')
    .single();

  if (
    insertResult.error &&
    repeatCount > 1 &&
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

  const { data, error: insertError } = insertResult;

  if (insertError) {
    if (storagePath) {
      await supabase.storage.from(SUPABASE_BUCKET).remove([storagePath]).catch(() => {});
    }
    if (insertError.code === 'PGRST205') {
      throw new Error('The "slides" table does not exist in Supabase yet. Run the setup SQL first.');
    }
    throw new Error(insertError.message);
  }

  const created = rowToSlideItem(data as SupabaseSlideRow);
  return { ...created, repeatCount };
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
    if (
      error.code === '42703' ||
      error.code === 'PGRST204' ||
      error.message.includes('repeat_count')
    ) {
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
    await supabase.storage.from(SUPABASE_BUCKET).remove([slide.storagePath]).catch(() => {});
  }
}
