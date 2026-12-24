let cachedStatus: { configured: boolean; checkedAt: number } | null = null;
const STATUS_TTL_MS = 60_000;

export async function isR2Configured(): Promise<boolean> {
  if (cachedStatus && Date.now() - cachedStatus.checkedAt < STATUS_TTL_MS) {
    return cachedStatus.configured;
  }

  try {
    const res = await fetch('/api/r2/status', { cache: 'no-store' });
    if (!res.ok) {
      cachedStatus = { configured: false, checkedAt: Date.now() };
      return false;
    }
    const data = (await res.json()) as { configured?: boolean };
    const configured = Boolean(data.configured);
    cachedStatus = { configured, checkedAt: Date.now() };
    return configured;
  } catch {
    cachedStatus = { configured: false, checkedAt: Date.now() };
    return false;
  }
}

export async function uploadFileToR2(file: File): Promise<{
  url: string;
  storagePath: string;
}> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch('/api/r2/upload', {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to upload file to Cloudflare R2.');
  }

  const data = (await res.json()) as { url?: string; storagePath?: string };
  if (!data.url || !data.storagePath) {
    throw new Error('Invalid response from Cloudflare R2 upload endpoint.');
  }

  return {
    url: data.url,
    storagePath: data.storagePath,
  };
}

export async function deleteFileFromR2(storagePath: string): Promise<void> {
  const res = await fetch('/api/r2/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storagePath }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete file from Cloudflare R2.');
  }
}

export function isR2StoragePath(storagePath?: string | null): boolean {
  return Boolean(storagePath && storagePath.startsWith('r2:'));
}
