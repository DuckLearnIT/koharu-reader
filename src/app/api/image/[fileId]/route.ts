import { NextRequest } from "next/server";
import {
  fetchDriveThumbnailLink,
  getDriveAccessToken,
  isDriveConfigured,
} from "@/lib/drive";
import { snapThumbBucket, type ThumbBucket } from "@/lib/image-url";

export const runtime = "nodejs";

interface CachedThumbBytes {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
}

interface ThumbLruState {
  map: Map<string, CachedThumbBytes>;
  totalBytes: number;
}

const MAX_THUMB_CACHE_BYTES = 24 * 1024 * 1024; // 24 MB bounded LRU cache for fast cover/grid thumbnails
const THUMB_CACHE_TTL_MS = 60 * 60_000;

const globalForThumb = globalThis as typeof globalThis & {
  __koharuThumbLru?: ThumbLruState;
};

function getThumbLru(): ThumbLruState {
  if (!globalForThumb.__koharuThumbLru) {
    globalForThumb.__koharuThumbLru = { map: new Map(), totalBytes: 0 };
  }
  return globalForThumb.__koharuThumbLru;
}

function getCachedThumb(key: string): CachedThumbBytes | null {
  const lru = getThumbLru();
  const hit = lru.map.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    lru.map.delete(key);
    lru.totalBytes = Math.max(0, lru.totalBytes - hit.bytes.byteLength);
    return null;
  }
  // Refresh recency
  lru.map.delete(key);
  lru.map.set(key, hit);
  return hit;
}

function setCachedThumb(key: string, bytes: Uint8Array, contentType: string): void {
  if (bytes.byteLength === 0 || bytes.byteLength > 1_500_000) return;
  const lru = getThumbLru();
  const prev = lru.map.get(key);
  if (prev) {
    lru.map.delete(key);
    lru.totalBytes = Math.max(0, lru.totalBytes - prev.bytes.byteLength);
  }
  while (lru.totalBytes + bytes.byteLength > MAX_THUMB_CACHE_BYTES && lru.map.size > 0) {
    const oldestKey = lru.map.keys().next().value;
    if (!oldestKey) break;
    const oldVal = lru.map.get(oldestKey);
    lru.map.delete(oldestKey);
    if (oldVal) {
      lru.totalBytes = Math.max(0, lru.totalBytes - oldVal.bytes.byteLength);
    }
  }
  lru.map.set(key, {
    bytes,
    contentType,
    expiresAt: Date.now() + THUMB_CACHE_TTL_MS,
  });
  lru.totalBytes += bytes.byteLength;
}

function buildImageHeaders(
  contentType: string,
  etag: string,
  contentLength?: string | number | null
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  if (contentLength !== undefined && contentLength !== null) {
    headers.set("Content-Length", String(contentLength));
  }
  headers.set("ETag", etag);
  headers.set(
    "Cache-Control",
    "public, max-age=31536000, s-maxage=31536000, immutable"
  );
  headers.set("CDN-Cache-Control", "public, s-maxage=31536000, immutable");
  headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  return headers;
}

function rewriteDriveThumbUrl(rawUrl: string, width: ThumbBucket): string {
  // Google Drive thumbnailLink ends with `=s220` (or `=w...`/`=h...`).
  // Replace with `=w{width}` so Google's image CDN serves a tiny crisp resized thumbnail.
  if (/=[swh]\d+[^&?]*$/i.test(rawUrl)) {
    return rawUrl.replace(/=[swh]\d+[^&?]*$/i, `=w${width}`);
  }
  return rawUrl;
}

async function tryFetchThumbnail(
  fileId: string,
  width: ThumbBucket,
  token: string
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const rawThumb = await fetchDriveThumbnailLink(fileId);
  if (!rawThumb) return null;
  const sizedUrl = rewriteDriveThumbUrl(rawThumb, width);

  // Try signed lh3 URL first (fastest), then with Bearer header if needed
  const attempts: Array<HeadersInit | undefined> = [
    undefined,
    { Authorization: `Bearer ${token}` },
  ];
  for (const hdrs of attempts) {
    try {
      const res = await fetch(sizedUrl, {
        headers: hdrs,
        cache: "no-store",
      });
      if (!res.ok) continue;
      const ctype = res.headers.get("content-type") || "";
      if (!ctype.toLowerCase().startsWith("image/")) continue;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength > 0) {
        return { bytes: buf, contentType: ctype };
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function fetchFullMedia(fileId: string, forceRefresh = false): Promise<Response> {
  const token = await getDriveAccessToken(forceRefresh);
  const mediaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileId
  )}?alt=media&supportsAllDrives=true`;
  return fetch(mediaUrl, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  if (!isDriveConfigured()) {
    return new Response("Google Drive is not configured", { status: 404 });
  }

  const { fileId } = await context.params;
  if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return new Response("Invalid fileId", { status: 400 });
  }

  const v = req.nextUrl.searchParams.get("v") || "1";
  const rawW = req.nextUrl.searchParams.get("w");
  const parsedW = rawW ? Number(rawW) : 0;
  const thumbWidth: ThumbBucket | null =
    Number.isFinite(parsedW) && parsedW > 0 ? snapThumbBucket(parsedW) : null;

  const etag = `W/"${fileId}-${v}-${thumbWidth ?? "full"}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
        "CDN-Cache-Control": "public, s-maxage=31536000, immutable",
        "Vercel-CDN-Cache-Control": "public, s-maxage=31536000, immutable",
      },
    });
  }

  try {
    // 1. Ultra-fast thumbnail path for library covers, ranking strips & page-jump grid
    if (thumbWidth !== null) {
      const cacheKey = `${fileId}:${v}:${thumbWidth}`;
      const cached = getCachedThumb(cacheKey);
      if (cached) {
        const body = new Uint8Array(cached.bytes);
        return new Response(body, {
          status: 200,
          headers: buildImageHeaders(cached.contentType, etag, body.byteLength),
        });
      }

      const token = await getDriveAccessToken();
      const thumb = await tryFetchThumbnail(fileId, thumbWidth, token);
      if (thumb) {
        setCachedThumb(cacheKey, thumb.bytes, thumb.contentType);
        const body = new Uint8Array(thumb.bytes);
        return new Response(body, {
          status: 200,
          headers: buildImageHeaders(thumb.contentType, etag, body.byteLength),
        });
      }
      // If Drive has not generated a thumbnail yet, seamlessly fall back to full media stream
    }

    // 2. Full-resolution streaming path for crisp manga reading (reuses cached OAuth token)
    let upstream = await fetchFullMedia(fileId, false);
    if (upstream.status === 401) {
      upstream = await fetchFullMedia(fileId, true);
    }
    if (!upstream.ok || !upstream.body) {
      return new Response("Failed to load image from Google Drive", {
        status: upstream.status >= 400 ? upstream.status : 502,
      });
    }

    const contentType = upstream.headers.get("content-type") || "image/webp";
    const contentLength = upstream.headers.get("content-length");
    return new Response(upstream.body, {
      status: 200,
      headers: buildImageHeaders(contentType, etag, contentLength),
    });
  } catch (err) {
    console.error("[drive-image-proxy]", err);
    return new Response("Failed to load image from Google Drive", { status: 502 });
  }
}
