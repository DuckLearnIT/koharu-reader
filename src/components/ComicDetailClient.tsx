"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  CheckCircle2,
  Play,
} from "lucide-react";
import type { ComicSeries } from "@/types/comic";
import {
  EMPTY_PROGRESS,
  EMPTY_READ_CHAPS,
  loadAllProgress,
  loadReadChapters,
  subscribeStorage,
} from "@/lib/reading-storage";

interface ComicDetailClientProps {
  comic: ComicSeries;
}

export function ComicDetailClient({ comic }: ComicDetailClientProps) {
  const [descending, setDescending] = useState(false);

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

  const progress = allProgress[comic.id] ?? null;
  const readIds = useMemo(
    () => new Set(allRead[comic.id] ?? []),
    [allRead, comic.id]
  );

  const orderedChapters = useMemo(() => {
    return descending ? [...comic.chapters].reverse() : comic.chapters;
  }, [comic.chapters, descending]);

  const primaryChapterId = progress?.chapterId ?? comic.chapters[0]?.id;
  const primaryLabel = progress
    ? `Đọc tiếp • ${progress.chapterName} (Trang ${progress.pageIndex + 1})`
    : comic.isOneshot
      ? "Đọc ngay"
      : "Đọc từ đầu";

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 pb-12 safe-bottom">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 safe-top border-b border-zinc-800/80 bg-[#09090b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pb-3 pt-1">
          <Link
            href="/"
            aria-label="Quay lại thư viện"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <h1 className="truncate text-base font-bold text-white">{comic.title}</h1>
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
              <span className="inline-flex items-center rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} Chương`}
              </span>
              <h2 className="text-lg font-bold leading-snug text-white">
                {comic.title}
              </h2>
              <p className="text-xs text-zinc-400">
                Chế độ đọc lướt dọc • Tối ưu cho màn hình iPhone
              </p>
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
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-200">
              Danh sách chương ({comic.chapters.length})
            </h3>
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

          <div className="divide-y divide-zinc-800/80 overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#121217]">
            {orderedChapters.map((ch) => {
              const isRead = readIds.has(ch.id);
              const isCurrent = progress?.chapterId === ch.id;
              return (
                <Link
                  key={ch.id}
                  href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                    ch.id
                  )}`}
                  className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 active:bg-zinc-800/60 transition"
                >
                  <div className="min-w-0">
                    <p
                      className={`truncate text-sm font-medium ${
                        isCurrent
                          ? "text-rose-400 font-semibold"
                          : isRead
                            ? "text-zinc-400"
                            : "text-zinc-100"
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

                  {isRead && (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-500/80"
                      aria-label="Đã đọc"
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
