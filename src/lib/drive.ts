import { google, drive_v3 } from "googleapis";
import { unstable_cache } from "next/cache";
import type { ComicChapter, ComicPage, ComicSeries } from "@/types/comic";
import { DEMO_COMICS, findDemoChapter, findDemoComic } from "@/lib/demo-data";

const FOLDER_MIME = "application/vnd.google-apps.folder";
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

export function isDriveConfigured(): boolean {
  const hasFolder = Boolean(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim());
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

export function getDriveClient(): drive_v3.Drive {
  // 1. Prefer OAuth2 Refresh Token (easiest for personal Google Drive without sharing folders)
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
    return google.drive({ version: "v3", auth: oauth2 });
  }

  // 2. Service Account JSON or split email + private key
  let clientEmail = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  let privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) {
    const parsed = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON.trim()) as {
      client_email?: string;
      private_key?: string;
    };
    clientEmail = parsed.client_email;
    privateKey = parsed.private_key;
  }

  if (!clientEmail || !privateKey) {
    throw new Error("Google Drive credentials are not configured.");
  }

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });

  return google.drive({ version: "v3", auth });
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
        "nextPageToken, files(id, name, mimeType, modifiedTime, imageMediaMetadata(width, height))",
      pageSize: 1000,
      orderBy: "name",
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    if (res.data.files) {
      files.push(...res.data.files);
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return files;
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

function toImageProxyUrl(fileId: string, modifiedTime?: string | null): string {
  const v = modifiedTime ? encodeURIComponent(modifiedTime) : "1";
  return `/api/image/${encodeURIComponent(fileId)}?v=${v}`;
}

async function fetchLibraryFromDrive(): Promise<{ comics: ComicSeries[]; isDemo: boolean }> {
  if (!isDriveConfigured()) {
    return { comics: DEMO_COMICS, isDemo: true };
  }

  const rootId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID!.trim();
  const drive = getDriveClient();
  const rootChildren = await listFolderChildren(drive, rootId);
  const seriesFolders = rootChildren
    .filter((f) => f.mimeType === FOLDER_MIME && f.id && f.name)
    .sort((a, b) => naturalCompare(a.name!, b.name!));

  const comics: ComicSeries[] = await Promise.all(
    seriesFolders.map(async (folder) => {
      const children = await listFolderChildren(drive, folder.id!);
      const subFolders = children
        .filter((f) => f.mimeType === FOLDER_MIME && f.id && f.name)
        .sort((a, b) => naturalCompare(a.name!, b.name!));
      const directImages = children
        .filter((f) => isImageFile(f) && f.id && f.name)
        .sort((a, b) => naturalCompare(a.name!, b.name!));

      const explicitCover = directImages.find((img) => isCoverFile(img));

      if (subFolders.length > 0) {
        const chapters: ComicChapter[] = subFolders.map((sub, idx) => ({
          id: sub.id!,
          name: sub.name!,
          order: idx + 1,
          modifiedTime: sub.modifiedTime ?? folder.modifiedTime ?? "",
        }));

        // Pick cover: explicit cover.* -> first image in first chapter
        let coverUrl = explicitCover
          ? toImageProxyUrl(explicitCover.id!, explicitCover.modifiedTime)
          : "";

        if (!coverUrl && chapters.length > 0) {
          const firstChFiles = await listFolderChildren(drive, chapters[0].id);
          const firstImg = firstChFiles
            .filter((f) => isImageFile(f) && f.id && f.name)
            .sort((a, b) => naturalCompare(a.name!, b.name!))[0];
          if (firstImg?.id) {
            coverUrl = toImageProxyUrl(firstImg.id, firstImg.modifiedTime);
          }
        }

        const latestModified =
          chapters
            .map((c) => c.modifiedTime)
            .sort()
            .at(-1) ??
          folder.modifiedTime ??
          "";

        return {
          id: folder.id!,
          title: folder.name!,
          coverUrl,
          chapterCount: chapters.length,
          isOneshot: false,
          modifiedTime: latestModified,
          chapters,
        };
      }

      // Oneshot mode: images live directly inside the series folder
      const contentImages = directImages.filter((img) => !isCoverFile(img));
      const coverImg = explicitCover ?? contentImages[0] ?? directImages[0];
      const coverUrl = coverImg?.id
        ? toImageProxyUrl(coverImg.id, coverImg.modifiedTime)
        : "";

      return {
        id: folder.id!,
        title: folder.name!,
        coverUrl,
        chapterCount: 1,
        isOneshot: true,
        modifiedTime: folder.modifiedTime ?? "",
        chapters: [
          {
            id: folder.id!,
            name: "Oneshot",
            order: 1,
            modifiedTime: folder.modifiedTime ?? "",
            pageCount: contentImages.length || directImages.length,
          },
        ],
      };
    })
  );

  // Newest updated first so newly uploaded folders appear at the top
  comics.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
  return { comics, isDemo: false };
}

export const getLibrary = unstable_cache(
  fetchLibraryFromDrive,
  ["koharu-drive-library"],
  {
    revalidate: 60,
    tags: ["drive-library"],
  }
);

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
    revalidate: 60,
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

  const { comic } = await getComicDetail(comicId);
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

  const pages = await getChapterPages(chapter.id);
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
