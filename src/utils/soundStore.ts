const DB_NAME = '500mart_custom_audio_v1';
const STORE_NAME = 'sounds';
const CUSTOM_SOUND_KEY = 'active_custom_sound';
const MAX_CUSTOM_SOUND_BYTES = 20 * 1024 * 1024; // 20 MB

export interface StoredCustomSound {
  name: string;
  type: string;
  blob: Blob;
  updatedAt: number;
}

function openSoundDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open audio store'));
  });
}

export function validateCustomSoundFile(file: File): string | null {
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|aac|flac|webm)$/i.test(file.name)) {
    return 'Please choose an audio file (MP3, WAV, M4A, OGG, AAC).';
  }
  if (file.size > MAX_CUSTOM_SOUND_BYTES) {
    return 'Audio file is too large. Maximum size is 20 MB.';
  }
  return null;
}

export async function saveCustomSoundFile(file: File): Promise<StoredCustomSound> {
  const db = await openSoundDb();
  const record: StoredCustomSound = {
    name: file.name,
    type: file.type || 'audio/mpeg',
    blob: file,
    updatedAt: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record, CUSTOM_SOUND_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio'));
  });
  db.close();
  return record;
}

export async function loadCustomSound(): Promise<StoredCustomSound | null> {
  try {
    const db = await openSoundDb();
    const record = await new Promise<StoredCustomSound | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CUSTOM_SOUND_KEY);
      req.onsuccess = () => resolve((req.result as StoredCustomSound | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read audio'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function clearCustomSound(): Promise<void> {
  try {
    const db = await openSoundDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(CUSTOM_SOUND_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear audio'));
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}
