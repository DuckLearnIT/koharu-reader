import type { ComicChapter, ComicPage, ComicSeries } from "@/types/comic";

export const DEMO_COMICS: ComicSeries[] = [
  {
    id: "demo-ayaka-night",
    title: "[Demo] Đêm Mưa Ở Đền Thần (Oneshot)",
    coverUrl: "/api/demo-page?comic=1&page=1",
    chapterCount: 1,
    isOneshot: true,
    modifiedTime: "2026-11-15T12:00:00Z",
    chapters: [
      {
        id: "demo-ayaka-oneshot",
        name: "Oneshot",
        order: 1,
        modifiedTime: "2026-11-15T12:00:00Z",
        pageCount: 5,
      },
    ],
  },
  {
    id: "demo-midnight-train",
    title: "[Demo] Chuyến Tàu Cuối Ngày",
    coverUrl: "/api/demo-page?comic=2&page=1",
    chapterCount: 2,
    isOneshot: false,
    modifiedTime: "2026-11-14T20:00:00Z",
    chapters: [
      {
        id: "demo-train-ch1",
        name: "Chap 01 - Gặp Lại",
        order: 1,
        modifiedTime: "2026-11-13T18:00:00Z",
        pageCount: 4,
      },
      {
        id: "demo-train-ch2",
        name: "Chap 02 - Lời Hứa",
        order: 2,
        modifiedTime: "2026-11-14T20:00:00Z",
        pageCount: 4,
      },
    ],
  },
];

export function getDemoPages(chapterId: string): ComicPage[] {
  const isCh2 = chapterId.includes("ch2");
  const comicNum = chapterId.includes("train") ? 2 : 1;
  const count = comicNum === 1 ? 5 : 4;
  return Array.from({ length: count }, (_, idx) => ({
    id: `${chapterId}-p${idx + 1}`,
    name: `${String(idx + 1).padStart(3, "0")}.svg`,
    url: `/api/demo-page?comic=${comicNum}&ch=${isCh2 ? 2 : 1}&page=${idx + 1}`,
    width: 828,
    height: 1200,
    mimeType: "image/svg+xml",
  }));
}

export function findDemoComic(comicId: string): ComicSeries | undefined {
  return DEMO_COMICS.find((c) => c.id === comicId);
}

export function findDemoChapter(
  comicId: string,
  chapterId: string
): { comic: ComicSeries; chapter: ComicChapter; pages: ComicPage[] } | undefined {
  const comic = findDemoComic(comicId);
  if (!comic) return undefined;
  const chapter = comic.chapters.find((ch) => ch.id === chapterId);
  if (!chapter) return undefined;
  return { comic, chapter, pages: getDemoPages(chapter.id) };
}
