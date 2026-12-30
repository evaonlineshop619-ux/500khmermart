import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB limit

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
};

const SAFE_DELETE_KEY_PATTERN = /^public\/slide-[a-zA-Z0-9_-]{4,80}\.(jpg|jpeg|png|webp|gif|avif|mp4|webm|mov|ogv|mp3|wav|m4a|ogg|aac|flac)$/;

function cleanEnvValue(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getR2Config() {
  let accountId = cleanEnvValue(process.env.R2_ACCOUNT_ID);
  if (accountId.includes('r2.cloudflarestorage.com')) {
    const match =
      accountId.match(/https?:\/\/([a-zA-Z0-9-]+)\.r2\.cloudflarestorage\.com/i) ||
      accountId.match(/^([a-zA-Z0-9-]+)\.r2\.cloudflarestorage\.com/i);
    if (match?.[1]) {
      accountId = match[1];
    }
  }
  const accessKeyId = cleanEnvValue(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = cleanEnvValue(process.env.R2_SECRET_ACCESS_KEY);
  const bucketName = cleanEnvValue(process.env.R2_BUCKET_NAME);
  let publicUrl = cleanEnvValue(process.env.R2_PUBLIC_URL).replace(/\/+$/, '');
  if (publicUrl && !/^https?:\/\//i.test(publicUrl)) {
    publicUrl = `https://${publicUrl}`;
  }

  let validPublicUrl = false;
  if (publicUrl) {
    try {
      const parsed = new URL(publicUrl);
      validPublicUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      validPublicUrl = false;
    }
  }

  const validAccountId = /^[a-zA-Z0-9_-]{12,64}$/.test(accountId);
  const configured = Boolean(
    validAccountId && accessKeyId && secretAccessKey && bucketName && validPublicUrl
  );

  return {
    configured,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl,
  };
}

let cachedClient: { key: string; client: S3Client } | null = null;

function getR2Client() {
  const cfg = getR2Config();
  if (!cfg.configured) return null;

  const cacheKey = `${cfg.accountId}:${cfg.accessKeyId}:${cfg.bucketName}`;
  if (cachedClient && cachedClient.key === cacheKey) {
    return { client: cachedClient.client, cfg };
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  cachedClient = { key: cacheKey, client };
  return { client, cfg };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_MIME_TO_EXT[mime]) {
      cb(new Error('Unsupported file type. Only images and standard videos are allowed.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Public status check — never exposes secrets, account IDs, or credentials
  app.get('/api/r2/status', (_req, res) => {
    const { configured } = getR2Config();
    res.json({ configured });
  });

  // Upload image or video file directly to Cloudflare R2
  app.post('/api/r2/upload', (req, res) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const message =
          uploadErr instanceof Error ? uploadErr.message : 'Invalid upload request.';
        res.status(400).json({ error: message });
        return;
      }

      const r2 = getR2Client();
      if (!r2) {
        res.status(503).json({
          error: 'Cloudflare R2 is not configured yet. Add R2_* secrets in AI Studio Settings.',
        });
        return;
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'No file provided.' });
        return;
      }

      const mime = (file.mimetype || '').toLowerCase();
      const ext = ALLOWED_MIME_TO_EXT[mime];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported file type.' });
        return;
      }

      const rawId = crypto.randomBytes(6).toString('hex');
      const objectKey = `public/slide-${Date.now()}-${rawId}.${ext}`;

      try {
        await r2.client.send(
          new PutObjectCommand({
            Bucket: r2.cfg.bucketName,
            Key: objectKey,
            Body: file.buffer,
            ContentType: mime,
            CacheControl: 'public, max-age=31536000, immutable',
          })
        );

        res.json({
          url: `${r2.cfg.publicUrl}/${objectKey}`,
          storagePath: `r2:${objectKey}`,
          objectKey,
        });
      } catch (err) {
        console.error('R2 upload error:', err instanceof Error ? err.message : err);
        res.status(502).json({ error: 'Failed to upload file to Cloudflare R2.' });
      }
    });
  });

  // Delete an existing slide file from Cloudflare R2
  app.post('/api/r2/delete', async (req, res) => {
    const r2 = getR2Client();
    if (!r2) {
      res.status(503).json({
        error: 'Cloudflare R2 is not configured yet.',
      });
      return;
    }

    const rawPath = typeof req.body?.storagePath === 'string' ? req.body.storagePath.trim() : '';
    const objectKey = rawPath.startsWith('r2:') ? rawPath.slice(3) : rawPath;

    if (!SAFE_DELETE_KEY_PATTERN.test(objectKey)) {
      res.status(400).json({ error: 'Invalid object path.' });
      return;
    }

    try {
      await r2.client.send(
        new DeleteObjectCommand({
          Bucket: r2.cfg.bucketName,
          Key: objectKey,
        })
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('R2 delete error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Failed to delete file from Cloudflare R2.' });
    }
  });

  // Allowlisted same-origin byte-range media proxy fallback for Smart TVs with strict TLS/CORS video players
  app.get('/api/media/video', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid media URL.' });
      return;
    }

    const r2PublicHost = (() => {
      try {
        const cfg = getR2Config();
        return cfg.publicUrl ? new URL(cfg.publicUrl).hostname : '';
      } catch {
        return '';
      }
    })();

    const allowedHosts = new Set(
      [
        'tzucpzuvqegwozfozsdw.supabase.co',
        'pub-c204c682f57040d0b52c9db77c369c2a.r2.dev',
        r2PublicHost,
      ].filter(Boolean)
    );

    if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname)) {
      res.status(403).json({ error: 'Media host not allowed.' });
      return;
    }

    try {
      const upstreamHeaders: Record<string, string> = {};
      if (typeof req.headers.range === 'string' && req.headers.range) {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(parsed.toString(), {
        headers: upstreamHeaders,
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).end();
        return;
      }

      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type') || 'video/mp4';
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstream.body) {
        res.end();
        return;
      }

      const { Readable } = await import('stream');
      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      console.error('Media proxy error:', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to stream media.' });
      }
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
