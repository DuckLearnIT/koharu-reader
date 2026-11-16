"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  CheckCheck,
  CheckCircle2,
  Circle,
  Heart,
  Play,
  Search,
} from "lucide-react";
import type { ComicSeries } from "@/types/comic";
import {
  DEFAULT_PREFS,
  EMPTY_FAVORITES,
  EMPTY_PROGRESS,
  EMPTY_READ_CHAPS,
  loadAllProgress,
  loadFavorites,
  loadReadChapters,
  loadReaderPrefs,
  markAllChaptersRead,
  saveReaderPrefs,
  setChapterReadState,
  subscribeStorage,
  toggleFavorite,
} from "@/lib/reading-storage";

interface ComicDetailClientProps {
  comic: ComicSeries;
}

export function ComicDetailClient({ comic }: ComicDetailClientProps) {
  const [descending, setDescending] = useState(false);
  const [chapterQuery, setChapterQuery] = useState("");

  const allProgress = useSyncExternalStore(
    subscribeStorage,
    loadAllProgress,
    () => EMPTY_PROGRESS
  );
  const allRead = useSyncExternalStore(
    subscribeStorage,
    loadReadChapters,
    () => EMPTY_READ_CHAPS
  );
  const favorites = useSyncExternalStore(
    subscribeStorage,
    loadFavorites,
    () => EMPTY_FAVORITES
  );
  const prefs = useSyncExternalStore(
    subscribeStorage,
    loadReaderPrefs,
    () => DEFAULT_PREFS
  );

  const progress = allProgress[comic.id] ?? null;
  const isFavorite = Boolean(favorites[comic.id]);
  const readIds = useMemo(
    () => new Set(allRead[comic.id] ?? []),
    [allRead, comic.id]
  );

  const orderedChapters = useMemo(() => {
    const base = descending ? [...comic.chapters].reverse() : comic.chapters;
    const q = chapterQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((ch) => ch.name.toLowerCase().includes(q));
  }, [chapterQuery, comic.chapters, descending]);

  const readCount = useMemo(
    () => comic.chapters.filter((ch) => readIds.has(ch.id)).length,
    [comic.chapters, readIds]
  );

  const primaryChapterId = progress?.chapterId ?? comic.chapters[0]?.id;
  const primaryLabel = progress
    ? `Đọc tiếp • ${progress.chapterName} (Trang ${progress.pageIndex + 1})`
    : comic.isOneshot
      ? "Đọc ngay"
      : "Đọc từ đầu";

  const isPaged = prefs.readingMode !== "vertical";

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 pb-12 safe-bottom">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 safe-top border-b border-zinc-800/80 bg-[#09090b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 pb-3 pt-1">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              aria-label="Quay lại thư viện"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <h1 className="truncate text-base font-bold text-white">{comic.title}</h1>
          </div>

          <button
            type="button"
            onClick={() => toggleFavorite(comic.id)}
            aria-label={isFavorite ? "Bỏ yêu thích" : "Thêm vào yêu thích"}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 cursor-pointer ${
              isFavorite
                ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                : "border-zinc-800 bg-zinc-900 text-zinc-300"
            }`}
          >
            <Heart
              className={`h-5 w-5 ${isFavorite ? "fill-current" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-5 space-y-6">
        {/* Hero Card */}
        <section className="flex gap-4">
          <div className="aspect-[3/4] w-28 sm:w-36 shrink-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-lg">
            {comic.coverUrl ? (
              <img
                src={comic.coverUrl}
                alt={comic.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-700">
                <BookOpen className="h-8 w-8" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="flex flex-1 flex-col justify-between py-0.5 min-w-0">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                  {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} Chương`}
                </span>
                {comic.chapters.length > 0 && (
                  <span className="text-xs text-zinc-400">
                    Đã đọc {readCount}/{comic.chapters.length}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-bold leading-snug text-white">
                {comic.title}
              </h2>
              <p className="text-xs text-zinc-400">
                Hỗ trợ lướt dọc &amp; bấm trang • Lưu tiến độ tự động
              </p>
            </div>

            {/* Preferred Reading Mode Quick Switch */}
            <div className="mt-3 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  saveReaderPrefs({ ...prefs, readingMode: "vertical" })
                }
                className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                  !isPaged
                    ? "bg-rose-600 text-white"
                    : "border border-zinc-800 bg-zinc-900 text-zinc-400"
                }`}
              >
                Lướt dọc
              </button>
              <button
                type="button"
                onClick={() =>
                  saveReaderPrefs({
                    ...prefs,
                    readingMode:
                      prefs.readingMode === "paged-rtl" ? "paged-rtl" : "paged-ltr",
                  })
                }
                className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                  isPaged
                    ? "bg-rose-600 text-white"
                    : "border border-zinc-800 bg-zinc-900 text-zinc-400"
                }`}
              >
                Bấm sang trang
              </button>
            </div>
          </div>
        </section>

        {/* Thumb-friendly Primary CTA */}
        {primaryChapterId && (
          <Link
            href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
              primaryChapterId
            )}`}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-sm font-bold text-white shadow-lg shadow-rose-950/50 active:scale-[0.98] transition"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span className="truncate">{primaryLabel}</span>
          </Link>
        )}

        {/* Chapter List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-200">
              Danh sách chương ({comic.chapters.length})
            </h3>
            <div className="flex items-center gap-2">
              {comic.chapters.length > 1 && readCount < comic.chapters.length && (
                <button
                  type="button"
                  onClick={() =>
                    markAllChaptersRead(
                      comic.id,
                      comic.chapters.map((c) => c.id)
                    )
                  }
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Đánh dấu đã đọc</span>
                </button>
              )}
              {comic.chapters.length > 1 && (
                <button
                  type="button"
                  onClick={() => setDescending((prev) => !prev)}
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 cursor-pointer"
                >
                  <ArrowUpDown className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                  <span>{descending ? "Mới nhất trước" : "Từ đầu"}</span>
                </button>
              )}
            </div>
          </div>

          {comic.chapters.length > 8 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={chapterQuery}
                onChange={(e) => setChapterQuery(e.target.value)}
                placeholder="Tìm nhanh tập / chương..."
                className="h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>
          )}

          <div className="divide-y divide-zinc-800/80 overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#121217]">
            {orderedChapters.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                Không có chương nào khớp từ khóa
              </div>
            ) : (
              orderedChapters.map((ch) => {
                const isRead = readIds.has(ch.id);
                const isCurrent = progress?.chapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className="flex min-h-[54px] items-center justify-between gap-2 pr-2"
                  >
                    <Link
                      href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                        ch.id
                      )}`}
                      className="flex min-w-0 flex-1 items-center py-3 pl-4 active:bg-zinc-800/60 transition"
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm ${
                            isCurrent
                              ? "text-rose-400 font-semibold"
                              : isRead
                                ? "text-zinc-400 font-medium"
                                : "text-zinc-100 font-medium"
                          }`}
                        >
                          {ch.name}
                        </p>
                        {isCurrent && progress && (
                          <p className="text-[11px] text-rose-400/80 mt-0.5">
                            Đang đọc trang {progress.pageIndex + 1}/{progress.totalPages}
                          </p>
                        )}
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => setChapterReadState(comic.id, ch.id, !isRead)}
                      aria-label={
                        isRead ? "Đánh dấu chưa đọc" : "Đánh dấu đã đọc"
                      }
                      title={isRead ? "Đã đọc (bấm để bỏ)" : "Đánh dấu đã đọc"}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 cursor-pointer"
                    >
                      {isRead ? (
                        <CheckCircle2
                          className="h-4.5 w-4.5 text-emerald-500/90"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="h-4 w-4 text-zinc-700"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
