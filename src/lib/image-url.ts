import type { SyntheticEvent } from "react";

const ALLOWED_THUMB_BUCKETS = [180, 260, 440, 640] as const;

export type ThumbBucket = (typeof ALLOWED_THUMB_BUCKETS)[number];

/**
 * Direct Google CDN (`lh3.googleusercontent.com/d/{fileId}`) is enabled by default
 * so images load in 1 single hop directly from Google's edge CDN (bypassing Vercel proxy).
 * Any private/unshared file automatically falls back to `/api/image/{fileId}` on error.
 */
export const DIRECT_GOOGLE_CDN_ENABLED =
  process.env.NEXT_PUBLIC_DIRECT_GOOGLE_CDN !== "false";

export function snapThumbBucket(rawWidth: number): ThumbBucket {
  for (const bucket of ALLOWED_THUMB_BUCKETS) {
    if (rawWidth <= bucket) return bucket;
  }
  return 640;
}

export function extractDriveFileId(url: string | undefined | null): string | null {
  if (!url || !url.startsWith("/api/image/")) return null;
  const match = url.match(/^\/api\/image\/([a-zA-Z0-9_-]+)/);
  return match?.[1] ?? null;
}

/**
 * Build the authenticated `/api/image/[fileId]` proxy URL (used as fallback when a file is private).
 */
export function withProxyThumbWidth(
  url: string | undefined | null,
  width?: ThumbBucket
): string {
  if (!url) return "";
  if (!url.startsWith("/api/image/")) return url;
  if (!width) return url;
  if (/[?&]w=\d+/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}w=${width}`;
}

/**
 * Return direct Google CDN URL (`lh3.googleusercontent.com/d/{id}=w{bucket}`) for thumbnails,
 * or proxy URL when direct CDN is disabled or URL is not a Drive proxy URL.
 */
export function withThumbWidth(
  url: string | undefined | null,
  width: ThumbBucket
): string {
  if (!url) return "";
  if (DIRECT_GOOGLE_CDN_ENABLED) {
    const fileId = extractDriveFileId(url);
    if (fileId) {
      return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w${width}`;
    }
  }
  return withProxyThumbWidth(url, width);
}

/**
 * Return direct Google CDN full-resolution URL (`=s0` = 100% original quality) for reader pages,
 * or proxy URL when direct CDN is disabled or URL is not a Drive proxy URL.
 */
export function toReaderImageUrl(
  url: string | undefined | null,
  preferProxy = false
): string {
  if (!url) return "";
  if (!preferProxy && DIRECT_GOOGLE_CDN_ENABLED) {
    const fileId = extractDriveFileId(url);
    if (fileId) {
      return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=s0`;
    }
  }
  return url;
}

/**
 * Seamless zero-state fallback handler: if a direct Google CDN thumbnail fails (e.g. file is private),
 * immediately switch the `<img>` to the authenticated `/api/image/[fileId]` proxy URL.
 */
export function handleCdnImageError(
  e: SyntheticEvent<HTMLImageElement>,
  originalProxyUrl: string | undefined | null,
  width?: ThumbBucket
): void {
  const img = e.currentTarget;
  if (img.dataset.cdnFallback === "1") return;
  const fallback = withProxyThumbWidth(originalProxyUrl, width);
  if (!fallback || img.src.includes(fallback)) return;
  img.dataset.cdnFallback = "1";
  img.src = fallback;
}
