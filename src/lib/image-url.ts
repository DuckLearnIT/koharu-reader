const ALLOWED_THUMB_BUCKETS = [180, 260, 440, 640] as const;

export type ThumbBucket = (typeof ALLOWED_THUMB_BUCKETS)[number];

export function snapThumbBucket(rawWidth: number): ThumbBucket {
  for (const bucket of ALLOWED_THUMB_BUCKETS) {
    if (rawWidth <= bucket) return bucket;
  }
  return 640;
}

/**
 * Append a CDN-friendly thumbnail width bucket (`w=180|260|440|640`) to local
 * `/api/image/[fileId]` URLs while leaving demo or external URLs unchanged.
 */
export function withThumbWidth(
  url: string | undefined | null,
  width: ThumbBucket
): string {
  if (!url) return "";
  if (!url.startsWith("/api/image/")) return url;
  if (/[?&]w=\d+/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}w=${width}`;
}
