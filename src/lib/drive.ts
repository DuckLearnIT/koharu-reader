import { google, drive_v3 } from "googleapis";
import { unstable_cache } from "next/cache";
import type {
  ComicChapter,
  ComicPage,
  ComicSeries,
  ComicTagMeta,
  DriveDiagnostic,
} from "@/types/comic";
import { DEMO_COMICS, findDemoChapter, findDemoComic } from "@/lib/demo-data";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function normalizeFolderId(raw: string): string {
  const trimmed = raw.trim();
  // Accept full Google Drive folder URLs like https://drive.google.com/drive/u/0/folders/<ID>?usp=sharing
  const match = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (match?.[1]) return match[1];
  return trimmed.split(/[?#&]/)[0].trim();
}

export function isDriveConfigured(): boolean {
  const rawFolder = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID ?? "";
  const hasFolder = Boolean(normalizeFolderId(rawFolder));
  const hasServiceAccount = Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ||
      (process.env.GOOGLE_CLIENT_EMAIL?.trim() && process.env.GOOGLE_PRIVATE_KEY?.trim())
  );
  const hasOAuth = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_REFRESH_TOKEN?.trim()
  );
  return hasFolder && (hasServiceAccount || hasOAuth);
}

function getCredentialMeta(): {
  authMode: "oauth2" | "service-account";
  serviceAccountEmail?: string;
} {
  if (
    process.env.GOOGLE_CLIENT_ID?.trim() &&
    process.env.GOOGLE_CLIENT_SECRET?.trim() &&
    process.env.GOOGLE_REFRESH_TOKEN?.trim()
  ) {
    return { authMode: "oauth2" };
  }

  let email = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) {
    try {
      const parsed = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON.trim()) as {
        client_email?: string;
      };
      email = parsed.client_email;
    } catch {
      // Handled later when building client
    }
  }
  return { authMode: "service-account", serviceAccountEmail: email };
}

type DriveAuthClient =
  | InstanceType<typeof google.auth.OAuth2>
  | InstanceType<typeof google.auth.JWT>;

interface CachedThumbEntry {
  url: string;
  expiresAt: number;
}

interface DriveRuntimeCache {
  credKey: string;
  auth: DriveAuthClient | null;
  drive: drive_v3.Drive | null;
  accessToken: string | null;
  tokenExpiresAt: number;
  tokenPromise: Promise<string> | null;
  thumbLinks: Map<string, CachedThumbEntry>;
}

const globalForDrive = globalThis as typeof globalThis & {
  __koharuDriveCache?: DriveRuntimeCache;
};

function getRuntimeCache(): DriveRuntimeCache {
  if (!globalForDrive.__koharuDriveCache) {
    globalForDrive.__koharuDriveCache = {
      credKey: "",
      auth: null,
      drive: null,
      accessToken: null,
      tokenExpiresAt: 0,
      tokenPromise: null,
      thumbLinks: new Map(),
    };
  }
  return globalForDrive.__koharuDriveCache;
}

function computeCredKey(): string {
  return [
    process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
    process.env.GOOGLE_REFRESH_TOKEN?.trim().slice(-12) ?? "",
    process.env.GOOGLE_CLIENT_EMAIL?.trim() ?? "",
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim().length ?? 0,
  ].join("|");
}

function getCachedAuthClient(): DriveAuthClient {
  const store = getRuntimeCache();
  const key = computeCredKey();
  if (store.auth && store.credKey === key) {
    return store.auth;
  }

  let auth: DriveAuthClient;

  // 1. Prefer OAuth2 Refresh Token (no folder sharing required)
  if (
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REFRESH_TOKEN
  ) {
    const oauth2 = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID.trim(),
      process.env.GOOGLE_CLIENT_SECRET.trim()
    );
    oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN.trim() });
    auth = oauth2;
  } else {
    // 2. Service Account JSON or split email + private key
    let clientEmail = process.env.GOOGLE_CLIENT_EMAIL?.trim();
    let privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

    if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) {
      const parsed = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON.trim()) as {
        client_email?: string;
        private_key?: string;
      };
      clientEmail = parsed.client_email;
      privateKey = parsed.private_key?.replace(/\\n/g, "\n");
    }

    if (!clientEmail || !privateKey) {
      throw new Error("Google Drive credentials are not configured.");
    }

    auth = new google.auth.JWT({
      email: clientEmail,
      key: privateKey,
      scopes: ["https://www.googleapis.com/auth/drive.readonly"],
    });
  }

  store.credKey = key;
  store.auth = auth;
  store.drive = google.drive({ version: "v3", auth });
  store.accessToken = null;
  store.tokenExpiresAt = 0;
  store.tokenPromise = null;
  return auth;
}

export function getDriveClient(): drive_v3.Drive {
  getCachedAuthClient();
  const store = getRuntimeCache();
  if (!store.drive) {
    store.drive = google.drive({ version: "v3", auth: store.auth! });
  }
  return store.drive;
}

export async function getDriveAccessToken(forceRefresh = false): Promise<string> {
  const auth = getCachedAuthClient();
  const store = getRuntimeCache();
  const now = Date.now();
  if (!forceRefresh && store.accessToken && now < store.tokenExpiresAt - 120_000) {
    return store.accessToken;
  }
  if (!forceRefresh && store.tokenPromise) {
    return store.tokenPromise;
  }

  const refreshTask = (async () => {
    const res = await auth.getAccessToken();
    const token = typeof res === "string" ? res : res?.token;
    if (!token) {
      throw new Error("Failed to obtain Google Drive access token.");
    }
    const rawExp = auth.credentials?.expiry_date;
    store.accessToken = token;
    store.tokenExpiresAt =
      typeof rawExp === "number" && rawExp > Date.now()
        ? rawExp
        : Date.now() + 45 * 60_000;
    return token;
  })().finally(() => {
    store.tokenPromise = null;
  });

  store.tokenPromise = refreshTask;
  return refreshTask;
}

const THUMB_LINK_TTL_MS = 25 * 60_000;
const MAX_THUMB_LINK_ENTRIES = 4000;

export function rememberDriveThumbnail(fileId: string, thumbnailLink?: string | null): void {
  if (!fileId || !thumbnailLink) return;
  const store = getRuntimeCache();
  if (store.thumbLinks.size >= MAX_THUMB_LINK_ENTRIES) {
    const oldestKey = store.thumbLinks.keys().next().value;
    if (oldestKey) store.thumbLinks.delete(oldestKey);
  }
  store.thumbLinks.set(fileId, {
    url: thumbnailLink,
    expiresAt: Date.now() + THUMB_LINK_TTL_MS,
  });
}

export function getCachedDriveThumbnail(fileId: string): string | null {
  const store = getRuntimeCache();
  const entry = store.thumbLinks.get(fileId);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    store.thumbLinks.delete(fileId);
    return null;
  }
  return entry.url;
}

export async function fetchDriveThumbnailLink(fileId: string): Promise<string | null> {
  const cached = getCachedDriveThumbnail(fileId);
  if (cached) return cached;
  try {
    const token = await getDriveAccessToken();
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=thumbnailLink&supportsAllDrives=true`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { thumbnailLink?: string };
    if (data.thumbnailLink) {
      rememberDriveThumbnail(fileId, data.thumbnailLink);
      return data.thumbnailLink;
    }
    return null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = nextIdx;
        nextIdx += 1;
        if (idx >= items.length) break;
        results[idx] = await worker(items[idx], idx);
      }
    })
  );
  return results;
}

async function listFolderChildren(
  drive: drive_v3.Drive,
  folderId: string
): Promise<drive_v3.Schema$File[]> {
  const files: drive_v3.Schema$File[] = [];
  let pageToken: string | undefined;

  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields:
        "nextPageToken, files(id, name, mimeType, modifiedTime, thumbnailLink, imageMediaMetadata(width, height), shortcutDetails(targetId, targetMimeType))",
      pageSize: 1000,
      orderBy: "name",
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    if (res.data.files) {
      for (const f of res.data.files) {
        if (f.id && f.thumbnailLink) {
          rememberDriveThumbnail(f.id, f.thumbnailLink);
        }
        files.push(f);
      }
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return files;
}

function resolveFolderItem(file: drive_v3.Schema$File): {
  id: string;
  name: string;
  modifiedTime: string;
} | null {
  if (file.mimeType === FOLDER_MIME && file.id && file.name) {
    return { id: file.id, name: file.name, modifiedTime: file.modifiedTime ?? "" };
  }
  if (
    file.mimeType === SHORTCUT_MIME &&
    file.shortcutDetails?.targetMimeType === FOLDER_MIME &&
    file.shortcutDetails.targetId &&
    file.name
  ) {
    return {
      id: file.shortcutDetails.targetId,
      name: file.name,
      modifiedTime: file.modifiedTime ?? "",
    };
  }
  return null;
}

function isImageFile(file: drive_v3.Schema$File): boolean {
  if (file.mimeType && IMAGE_MIMES.has(file.mimeType.toLowerCase())) return true;
  const name = (file.name ?? "").toLowerCase();
  return /\.(webp|jpe?g|png|avif|gif)$/i.test(name);
}

function isCoverFile(file: drive_v3.Schema$File): boolean {
  const name = (file.name ?? "").toLowerCase();
  return /^(cover|poster|thumb|bia)\./i.test(name);
}

function pickDistributedMiddleItems<T>(items: T[], count = 5): T[] {
  if (items.length <= count) return items;
  const out: T[] = [];
  const used = new Set<number>();
  for (let i = 0; i < count; i++) {
    const ratio = (i + 0.5) / count;
    const idx = Math.min(items.length - 1, Math.max(0, Math.floor(items.length * ratio)));
    if (!used.has(idx)) {
      used.add(idx);
      out.push(items[idx]);
    }
  }
  return out;
}

function toImageProxyUrl(fileId: string, modifiedTime?: string | null): string {
  const v = modifiedTime ? encodeURIComponent(modifiedTime) : "1";
  return `/api/image/${encodeURIComponent(fileId)}?v=${v}`;
}

async function fetchDriveMetaSidecar(
  drive: drive_v3.Drive,
  children: drive_v3.Schema$File[]
): Promise<Partial<ComicTagMeta> | null> {
  const metaFile = children.find(
    (f) => f.name?.toLowerCase() === "koharu.meta.json" && f.id
  );
  if (!metaFile?.id) return null;
  try {
    const res = await drive.files.get(
      { fileId: metaFile.id, alt: "media", supportsAllDrives: true },
      { responseType: "text" }
    );
    const raw =
      typeof res.data === "string" ? res.data : JSON.stringify(res.data ?? {});
    const parsed = JSON.parse(raw) as {
      displayTitle?: unknown;
      title_vi?: unknown;
      parody?: unknown;
      source_game?: unknown;
      characters?: unknown;
      tags?: unknown;
      summary?: unknown;
    };
    const displayTitle = String(parsed.displayTitle ?? parsed.title_vi ?? "").trim();
    const parody = String(parsed.parody ?? parsed.source_game ?? "").trim();
    const characters = Array.isArray(parsed.characters)
      ? parsed.characters.map((c) => String(c).trim()).filter(Boolean)
      : [];
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const summary = String(parsed.summary ?? "").trim();
    return { displayTitle: displayTitle || undefined, parody, characters, tags, summary };
  } catch {
    return null;
  }
}

export async function fetchDriveImageBase64(
  fileId: string
): Promise<{ mimeType: string; base64: string } | null> {
  if (!isDriveConfigured() || !fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return null;
  }
  try {
    const drive = getDriveClient();
    const meta = await drive.files.get({
      fileId,
      fields: "mimeType, size",
      supportsAllDrives: true,
    });
    const mimeType = meta.data.mimeType || "image/webp";
    const mediaRes = await drive.files.get(
      { fileId, alt: "media", supportsAllDrives: true },
      { responseType: "arraybuffer" }
    );
    const buf = Buffer.from(mediaRes.data as ArrayBuffer);
    if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
      return null;
    }
    return { mimeType, base64: buf.toString("base64") };
  } catch {
    return null;
  }
}

export async function fetchLibraryFromDrive(): Promise<{
  comics: ComicSeries[];
  isDemo: boolean;
  diagnostic?: DriveDiagnostic;
}> {
  if (!isDriveConfigured()) {
    return { comics: DEMO_COMICS, isDemo: true };
  }

  const rootId = normalizeFolderId(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID!);
  const credMeta = getCredentialMeta();
  const baseDiag: DriveDiagnostic = {
    rootFolderId: rootId,
    authMode: credMeta.authMode,
    serviceAccountEmail: credMeta.serviceAccountEmail,
    totalItemsInRoot: 0,
    subFolderCount: 0,
    imageFileCount: 0,
    otherItemsSample: [],
  };

  try {
    const drive = getDriveClient();

    // Fetch root folder metadata and children in parallel
    const [rootMeta, rootChildren] = await Promise.all([
      drive.files.get({
        fileId: rootId,
        fields: "id, name, mimeType, modifiedTime",
        supportsAllDrives: true,
      }),
      listFolderChildren(drive, rootId),
    ]);
    baseDiag.rootFolderName = rootMeta.data.name ?? undefined;
    baseDiag.totalItemsInRoot = rootChildren.length;

    const seriesFolders = rootChildren
      .map(resolveFolderItem)
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => naturalCompare(a.name, b.name));

    const rootImages = rootChildren
      .filter((f) => isImageFile(f) && f.id && f.name)
      .sort((a, b) => naturalCompare(a.name!, b.name!));

    baseDiag.subFolderCount = seriesFolders.length;
    baseDiag.imageFileCount = rootImages.length;
    baseDiag.otherItemsSample = rootChildren
      .filter((f) => !resolveFolderItem(f) && !isImageFile(f))
      .slice(0, 6)
      .map((f) => ({ name: f.name ?? "(không tên)", mimeType: f.mimeType ?? "unknown" }));

    // Fallback: if user pointed Root Folder ID straight to a single comic folder containing images directly
    if (seriesFolders.length === 0 && rootImages.length > 0) {
      const explicitCover = rootImages.find((img) => isCoverFile(img));
      const contentImages = rootImages.filter((img) => !isCoverFile(img));
      const coverImg = explicitCover ?? contentImages[0] ?? rootImages[0];
      return {
        isDemo: false,
        diagnostic: baseDiag,
        comics: [
          {
            id: rootId,
            title: rootMeta.data.name || "Truyện của tôi",
            coverUrl: coverImg?.id
              ? toImageProxyUrl(coverImg.id, coverImg.modifiedTime)
              : "",
            chapterCount: 1,
            isOneshot: true,
            modifiedTime: rootMeta.data.modifiedTime ?? "",
            chapters: [
              {
                id: rootId,
                name: "Oneshot",
                order: 1,
                modifiedTime: rootMeta.data.modifiedTime ?? "",
                pageCount: contentImages.length || rootImages.length,
              },
            ],
          },
        ],
      };
    }

    const comics: ComicSeries[] = await mapWithConcurrency(
      seriesFolders,
      10,
      async (folder) => {
        const children = await listFolderChildren(drive, folder.id);
        const subFolders = children
          .map(resolveFolderItem)
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => naturalCompare(a.name, b.name));
        const directImages = children
          .filter((f) => isImageFile(f) && f.id && f.name)
          .sort((a, b) => naturalCompare(a.name!, b.name!));

        const explicitCover = directImages.find((img) => isCoverFile(img));
        const sidecarMeta = await fetchDriveMetaSidecar(drive, children);

        if (subFolders.length > 0) {
          const chapters: ComicChapter[] = subFolders.map((sub, idx) => ({
            id: sub.id,
            name: sub.name,
            order: idx + 1,
            modifiedTime: sub.modifiedTime || folder.modifiedTime,
          }));

          let coverUrl = explicitCover
            ? toImageProxyUrl(explicitCover.id!, explicitCover.modifiedTime)
            : "";
          const sampleIds: string[] = [];
          if (explicitCover?.id) sampleIds.push(explicitCover.id);

          if (chapters.length > 0) {
            const firstChFiles = await listFolderChildren(drive, chapters[0].id);
            const chImgs = firstChFiles
              .filter((f) => isImageFile(f) && f.id && f.name)
              .sort((a, b) => naturalCompare(a.name!, b.name!));
            if (!coverUrl && chImgs[0]?.id) {
              coverUrl = toImageProxyUrl(chImgs[0].id, chImgs[0].modifiedTime);
            }
            for (const im of pickDistributedMiddleItems(chImgs, 5)) {
              if (im.id && !sampleIds.includes(im.id)) {
                sampleIds.push(im.id);
              }
            }
          }

          const latestModified =
            chapters
              .map((c) => c.modifiedTime)
              .sort()
              .at(-1) ?? folder.modifiedTime;

          return {
            id: folder.id,
            title: folder.name,
            displayTitle: sidecarMeta?.displayTitle || undefined,
            coverUrl,
            chapterCount: chapters.length,
            isOneshot: false,
            modifiedTime: latestModified,
            chapters,
            parody: sidecarMeta?.parody || undefined,
            characters: sidecarMeta?.characters,
            tags: sidecarMeta?.tags,
            summary: sidecarMeta?.summary || undefined,
            sampleImageIds: sampleIds.slice(0, 5),
          };
        }

        // Oneshot mode: images live directly inside the series folder
        const contentImages = directImages.filter((img) => !isCoverFile(img));
        const coverImg = explicitCover ?? contentImages[0] ?? directImages[0];
        const coverUrl = coverImg?.id
          ? toImageProxyUrl(coverImg.id, coverImg.modifiedTime)
          : "";
        const sourcePool = contentImages.length > 0 ? contentImages : directImages;
        const sampleIds = pickDistributedMiddleItems(sourcePool, 5)
          .map((x) => x.id)
          .filter((id): id is string => Boolean(id));

        return {
          id: folder.id,
          title: folder.name,
          displayTitle: sidecarMeta?.displayTitle || undefined,
          coverUrl,
          chapterCount: 1,
          isOneshot: true,
          modifiedTime: folder.modifiedTime,
          parody: sidecarMeta?.parody || undefined,
          characters: sidecarMeta?.characters,
          tags: sidecarMeta?.tags,
          summary: sidecarMeta?.summary || undefined,
          sampleImageIds: Array.from(new Set(sampleIds)).slice(0, 5),
          chapters: [
            {
              id: folder.id,
              name: "Oneshot",
              order: 1,
              modifiedTime: folder.modifiedTime,
              pageCount: contentImages.length || directImages.length,
            },
          ],
        };
      }
    );

    comics.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    return { comics, isDemo: false, diagnostic: baseDiag };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[drive-library-error]", message);
    return {
      comics: [],
      isDemo: false,
      diagnostic: {
        ...baseDiag,
        error: message,
      },
    };
  }
}

const getCachedLibrary = unstable_cache(
  fetchLibraryFromDrive,
  ["koharu-drive-library"],
  {
    revalidate: 900,
    tags: ["drive-library"],
  }
);

export async function getLibrary(forceFresh = false): Promise<{
  comics: ComicSeries[];
  isDemo: boolean;
  diagnostic?: DriveDiagnostic;
}> {
  if (forceFresh) {
    return fetchLibraryFromDrive();
  }
  const cached = await getCachedLibrary();
  // Never stick on an empty/errored cached result
  if (!cached.isDemo && cached.comics.length === 0) {
    return fetchLibraryFromDrive();
  }
  return cached;
}

async function fetchChapterPagesFromDrive(chapterId: string): Promise<ComicPage[]> {
  const drive = getDriveClient();
  const children = await listFolderChildren(drive, chapterId);
  const images = children
    .filter((f) => isImageFile(f) && f.id && f.name)
    .sort((a, b) => naturalCompare(a.name!, b.name!));

  const nonCover = images.filter((img) => !isCoverFile(img));
  const finalImages = nonCover.length > 0 ? nonCover : images;

  return finalImages.map((img) => ({
    id: img.id!,
    name: img.name!,
    url: toImageProxyUrl(img.id!, img.modifiedTime),
    width: img.imageMediaMetadata?.width ?? undefined,
    height: img.imageMediaMetadata?.height ?? undefined,
    mimeType: img.mimeType ?? "image/webp",
  }));
}

export const getChapterPages = unstable_cache(
  fetchChapterPagesFromDrive,
  ["koharu-drive-chapter-pages"],
  {
    revalidate: 1800,
    tags: ["drive-library"],
  }
);

export async function getComicDetail(comicId: string): Promise<{
  comic: ComicSeries | null;
  isDemo: boolean;
}> {
  if (!isDriveConfigured()) {
    return { comic: findDemoComic(comicId) ?? null, isDemo: true };
  }
  const { comics } = await getLibrary();
  return { comic: comics.find((c) => c.id === comicId) ?? null, isDemo: false };
}

export async function getReaderData(
  comicId: string,
  chapterId: string
): Promise<{
  comic: ComicSeries | null;
  chapter: ComicChapter | null;
  pages: ComicPage[];
  prevChapter: ComicChapter | null;
  nextChapter: ComicChapter | null;
  isDemo: boolean;
}> {
  if (!isDriveConfigured()) {
    const demo = findDemoChapter(comicId, chapterId);
    if (!demo) {
      return {
        comic: null,
        chapter: null,
        pages: [],
        prevChapter: null,
        nextChapter: null,
        isDemo: true,
      };
    }
    const idx = demo.comic.chapters.findIndex((c) => c.id === chapterId);
    return {
      comic: demo.comic,
      chapter: demo.chapter,
      pages: demo.pages,
      prevChapter: idx > 0 ? demo.comic.chapters[idx - 1] : null,
      nextChapter:
        idx >= 0 && idx < demo.comic.chapters.length - 1
          ? demo.comic.chapters[idx + 1]
          : null,
      isDemo: true,
    };
  }

  // Start comic lookup and chapter pages fetch in parallel to halve cold reader TTFB
  const [{ comic }, pagesResult] = await Promise.all([
    getComicDetail(comicId),
    getChapterPages(chapterId).catch(() => [] as ComicPage[]),
  ]);
  if (!comic) {
    return {
      comic: null,
      chapter: null,
      pages: [],
      prevChapter: null,
      nextChapter: null,
      isDemo: false,
    };
  }

  const idx = comic.chapters.findIndex((c) => c.id === chapterId);
  const chapter = idx >= 0 ? comic.chapters[idx] : null;
  if (!chapter) {
    return {
      comic,
      chapter: null,
      pages: [],
      prevChapter: null,
      nextChapter: null,
      isDemo: false,
    };
  }

  const pages =
    chapter.id === chapterId ? pagesResult : await getChapterPages(chapter.id);
  return {
    comic,
    chapter,
    pages,
    prevChapter: idx > 0 ? comic.chapters[idx - 1] : null,
    nextChapter:
      idx >= 0 && idx < comic.chapters.length - 1
        ? comic.chapters[idx + 1]
        : null,
    isDemo: false,
  };
}
