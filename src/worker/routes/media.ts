import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { eq, sql } from 'drizzle-orm';
import { lineages } from '../db/schema';
import { getLineageAccess, requireLineageAdmin } from '../lib/access';
import { requireUser } from '../lib/auth';
import { mediaUploadLimiter } from '../lib/rateLimit';
import type { AppEnv } from '../types';

const media = new Hono<AppEnv>();

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

function decodeKey(rawKey: string): string {
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    throw new HTTPException(400, { message: 'Invalid media key' });
  }
  if (!key || key.startsWith('/') || key.includes('..') || key.includes('\\')) {
    throw new HTTPException(400, { message: 'Invalid media key' });
  }
  return key;
}

media.post('/', mediaUploadLimiter, async (c) => {
  const user = c.var.user;

  const form = await c.req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) {
    throw new HTTPException(400, { message: 'A file upload is required' });
  }
  if (file.size === 0) {
    throw new HTTPException(400, { message: 'Uploaded file is empty' });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new HTTPException(413, { message: 'Image must be 25MB or smaller' });
  }

  const extension = ALLOWED_TYPES[file.type];
  if (!extension) {
    throw new HTTPException(415, {
      message: 'Supported formats: JPEG, PNG, WebP, GIF, AVIF',
    });
  }

  const lineageIdValue = form.get('lineageId');
  const lineageId = typeof lineageIdValue === 'string' ? lineageIdValue : null;
  let lineageStorage: { storageUsedBytes: number; storageLimitBytes: number } | null = null;
  if (lineageId) {
    const access = await getLineageAccess(c.var.db, lineageId, user?.id ?? null);
    if (!access) {
      throw new HTTPException(404, { message: 'Lineage not found' });
    }
    if (access.lineage.visibility === 'private' && !access.role) {
      throw new HTTPException(403, { message: 'This lineage is private' });
    }
    const { storageUsedBytes, storageLimitBytes } = access.lineage;
    if (storageUsedBytes + file.size > storageLimitBytes) {
      throw new HTTPException(
        413,
        { message: 'Lineage storage quota exceeded. Upgrade to Pro for more space.' },
      );
    }
    lineageStorage = { storageUsedBytes, storageLimitBytes };
  }

  const scope = lineageId ? `lineages/${lineageId}` : user ? `users/${user.id}` : 'proposals';
  const key = `${scope}/${crypto.randomUUID()}.${extension}`;

  if (!c.env.MEDIA_BUCKET) {
    // Graceful fallback to data URI when R2 is not yet enabled on the CF dashboard
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const dataUrl = `data:${file.type};base64,${btoa(binary)}`;
    if (lineageId) {
      const updated = await c.var.db
        .update(lineages)
        .set({
          storageUsedBytes: sql`${lineages.storageUsedBytes} + ${file.size}`,
          updatedAt: new Date(),
        })
        .where(eq(lineages.id, lineageId))
        .returning({
          storageUsedBytes: lineages.storageUsedBytes,
          storageLimitBytes: lineages.storageLimitBytes,
        })
        .get();
      lineageStorage = updated
        ? { storageUsedBytes: updated.storageUsedBytes, storageLimitBytes: updated.storageLimitBytes }
        : lineageStorage;
    }
    return c.json(
      {
        key: dataUrl,
        url: dataUrl,
        contentType: file.type,
        size: file.size,
        storageUsedBytes: lineageStorage?.storageUsedBytes ?? null,
        storageLimitBytes: lineageStorage?.storageLimitBytes ?? null,
      },
      201,
    );
  }

  await c.env.MEDIA_BUCKET.put(key, await file.arrayBuffer(), {
    httpMetadata: {
      contentType: file.type,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: {
      uploadedBy: user?.id ?? 'anonymous',
      originalName: file.name.slice(0, 256),
    },
  });

  if (lineageId) {
    const updated = await c.var.db
      .update(lineages)
      .set({
        storageUsedBytes: sql`${lineages.storageUsedBytes} + ${file.size}`,
        updatedAt: new Date(),
      })
      .where(eq(lineages.id, lineageId))
      .returning({
        storageUsedBytes: lineages.storageUsedBytes,
        storageLimitBytes: lineages.storageLimitBytes,
      })
      .get();
    lineageStorage = updated
      ? { storageUsedBytes: updated.storageUsedBytes, storageLimitBytes: updated.storageLimitBytes }
      : lineageStorage;
  }

  return c.json(
    {
      key,
      url: `/api/media/${key}`,
      contentType: file.type,
      size: file.size,
      storageUsedBytes: lineageStorage?.storageUsedBytes ?? null,
      storageLimitBytes: lineageStorage?.storageLimitBytes ?? null,
    },
    201,
  );
});

media.get('/:key{.+}', async (c) => {
  if (!c.env.MEDIA_BUCKET) {
    throw new HTTPException(404, {
      message: 'Media storage is not active yet. Enable R2 in Cloudflare dashboard.',
    });
  }

  const key = decodeKey(c.req.param('key'));
  const object = await c.env.MEDIA_BUCKET.get(key);

  if (!object) {
    throw new HTTPException(404, { message: 'Media not found' });
  }

  const etag = object.httpEtag;
  if (c.req.header('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { etag } });
  }

  const headers = new Headers();
  headers.set('etag', etag);
  headers.set('content-type', object.httpMetadata?.contentType ?? 'application/octet-stream');
  headers.set(
    'cache-control',
    object.httpMetadata?.cacheControl ?? 'public, max-age=31536000, immutable',
  );
  headers.set('content-length', String(object.size));
  headers.set('x-content-type-options', 'nosniff');
  headers.set('cross-origin-resource-policy', 'cross-origin');
  headers.set('access-control-allow-origin', '*');

  if (c.req.method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return new Response(object.body, { headers });
});

export default media;
