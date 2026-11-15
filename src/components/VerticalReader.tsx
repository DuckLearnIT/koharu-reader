"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { ComicChapter, ComicPage, ComicSeries } from "@/types/comic";
import {
  DEFAULT_PREFS,
  loadAllProgress,
  loadReaderPrefs,
  saveReaderPrefs,
  saveReadingProgress,
  subscribeStorage,
  type ReaderPrefs,
} from "@/lib/reading-storage";

interface VerticalReaderProps {
  comic: ComicSeries;
  chapter: ComicChapter;
  pages: ComicPage[];
  prevChapter: ComicChapter | null;
  nextChapter: ComicChapter | null;
}

export function VerticalReader({
  comic,
  chapter,
  pages,
  prevChapter,
  nextChapter,
}: VerticalReaderProps) {
  const [showHud, setShowHud] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [loadedMap, setLoadedMap] = useState<Record<number, boolean>>({});

  const prefs = useSyncExternalStore(
    subscribeStorage,
    loadReaderPrefs,
    () => DEFAULT_PREFS
  );

  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const preloadedUrls = useRef<Set<string>>(new Set());
  const restoredScrollRef = useRef(false);
  const lastScrollYRef = useRef(0);

  // Restore scroll position when resuming the same chapter
  useEffect(() => {
    if (!restoredScrollRef.current && pages.length > 0) {
      restoredScrollRef.current = true;
      const saved = loadAllProgress()[comic.id];
      if (
        saved &&
        saved.chapterId === chapter.id &&
        saved.pageIndex > 0 &&
        saved.pageIndex < pages.length
      ) {
        const target = pageRefs.current[saved.pageIndex];
        if (target) {
          requestAnimationFrame(() => {
            target.scrollIntoView({ behavior: "auto", block: "start" });
          });
        }
      }
    }
  }, [chapter.id, comic.id, pages.length]);

  // Preload next 3 pages ahead of currentPage for lag-free iPhone Safari scrolling
  useEffect(() => {
    const end = Math.min(pages.length, currentPage + 4);
    for (let i = currentPage; i < end; i += 1) {
      const url = pages[i]?.url;
      if (url && !preloadedUrls.current.has(url)) {
        preloadedUrls.current.add(url);
        const img = new window.Image();
        img.src = url;
      }
    }
  }, [currentPage, pages]);

  // Track active page via IntersectionObserver
  useEffect(() => {
    if (pages.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const idx = Number(entry.target.getAttribute("data-page-idx"));
            if (!Number.isNaN(idx)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        }
        if (bestIdx >= 0) {
          setCurrentPage(bestIdx);
        }
      },
      {
        rootMargin: "-20% 0px -40% 0px",
        threshold: [0.05, 0.25, 0.5, 0.75],
      }
    );

    for (const el of pageRefs.current) {
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [pages]);

  // Persist reading progress whenever currentPage updates
  useEffect(() => {
    if (pages.length === 0) return;
    saveReadingProgress({
      comicId: comic.id,
      comicTitle: comic.title,
      coverUrl: comic.coverUrl,
      chapterId: chapter.id,
      chapterName: chapter.name,
      pageIndex: currentPage,
      totalPages: pages.length,
      scrollRatio: (currentPage + 1) / pages.length,
      updatedAt: Date.now(),
    });
  }, [chapter.id, chapter.name, comic.coverUrl, comic.id, comic.title, currentPage, pages.length]);

  // Auto-hide HUD while user scrolls down to read
  useEffect(() => {
    function onScroll() {
      const y = window.scrollY;
      if (y - lastScrollYRef.current > 40 && y > 120) {
        setShowHud(false);
        setShowSettings(false);
      }
      lastScrollYRef.current = y;
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const updatePrefs = useCallback((next: ReaderPrefs) => {
    saveReaderPrefs(next);
  }, []);

  function jumpToPage(idx: number) {
    const clamped = Math.max(0, Math.min(pages.length - 1, idx));
    setCurrentPage(clamped);
    pageRefs.current[clamped]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="min-h-screen bg-[#050507] text-zinc-100">
      {/* Top Floating HUD */}
      <header
        className={`fixed top-0 inset-x-0 z-30 safe-top border-b border-zinc-800/70 bg-[#09090b]/85 backdrop-blur-xl transition-all duration-200 ${
          showHud
            ? "translate-y-0 opacity-100"
            : "-translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <Link
            href={`/comic/${encodeURIComponent(comic.id)}`}
            aria-label="Quay lại chi tiết truyện"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-200 hover:bg-zinc-800/80 active:scale-95 transition"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>

          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-xs font-medium text-zinc-400">
              {comic.title}
            </p>
            <h1 className="truncate text-sm font-bold text-white">
              {chapter.name}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            aria-label="Cài đặt đọc truyện"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-200 hover:bg-zinc-800/80 active:scale-95 transition cursor-pointer"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Vertical Scroll Pages */}
      <main
        onClick={() => {
          if (showSettings) {
            setShowSettings(false);
          } else {
            setShowHud((s) => !s);
          }
        }}
        className={`mx-auto min-h-screen cursor-pointer select-none ${
          prefs.widthMode === "full" ? "max-w-3xl px-0" : "max-w-3xl px-3"
        }`}
      >
        {pages.length === 0 ? (
          <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
            <p className="text-base font-semibold text-zinc-200">
              Chương này chưa có trang ảnh nào
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Hãy tải ảnh (.webp, .jpg, .png) vào thư mục trên Google Drive.
            </p>
          </div>
        ) : (
          <div
            className="flex flex-col"
            style={{ gap: `${prefs.pageGap}px` }}
          >
            {pages.map((page, idx) => {
              const hasRatio = Boolean(page.width && page.height);
              const isLoaded = Boolean(loadedMap[idx]);
              return (
                <div
                  key={page.id}
                  ref={(el) => {
                    pageRefs.current[idx] = el;
                  }}
                  data-page-idx={idx}
                  className="relative w-full bg-zinc-950"
                  style={
                    hasRatio && !isLoaded
                      ? { aspectRatio: `${page.width} / ${page.height}` }
                      : undefined
                  }
                >
                  {!isLoaded && (
                    <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/60">
                      <span className="rounded-full bg-zinc-800/90 px-3 py-1 text-xs font-medium text-zinc-400">
                        Trang {idx + 1}
                      </span>
                    </div>
                  )}
                  <img
                    src={page.url}
                    alt={`${comic.title} - ${chapter.name} - Trang ${idx + 1}`}
                    loading={idx < 3 ? "eager" : "lazy"}
                    decoding="async"
                    onLoad={() =>
                      setLoadedMap((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
                    }
                    className="block w-full h-auto"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* End-of-Chapter Footer Navigation */}
        <section
          onClick={(e) => e.stopPropagation()}
          className="mx-auto max-w-md px-4 py-12 pb-28 space-y-3 text-center"
        >
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Hết {chapter.name}
          </p>

          {nextChapter ? (
            <Link
              href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                nextChapter.id
              )}`}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-sm font-bold text-white shadow-lg shadow-rose-950/50 active:scale-[0.98] transition"
            >
              <span className="truncate">Đọc tiếp: {nextChapter.name}</span>
              <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
            </Link>
          ) : (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-sm text-zinc-300">
              Bạn đã đọc đến chương mới nhất!
            </div>
          )}

          <div className="flex gap-3">
            {prevChapter && (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  prevChapter.id
                )}`}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 active:scale-95 transition"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Chương trước</span>
              </Link>
            )}
            <Link
              href={`/comic/${encodeURIComponent(comic.id)}`}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 active:scale-95 transition"
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span>Danh sách chương</span>
            </Link>
          </div>
        </section>
      </main>

      {/* Settings Bottom Sheet */}
      {showSettings && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-x-0 bottom-0 z-40 safe-bottom rounded-t-3xl border-t border-zinc-800 bg-[#121217]/95 p-5 backdrop-blur-2xl shadow-2xl"
        >
          <div className="mx-auto max-w-xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Cài đặt hiển thị</h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="Đóng cài đặt"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-400">
                Khoảng cách giữa các trang
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: 0, label: "Liền mạch (0px)" },
                    { value: 6, label: "Nhẹ (6px)" },
                    { value: 16, label: "Rộng (16px)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updatePrefs({ ...prefs, pageGap: opt.value })}
                    className={`h-11 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      prefs.pageGap === opt.value
                        ? "bg-rose-600 text-white"
                        : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-400">Chiều rộng trang</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "full", label: "Tràn viền iPhone (100%)" },
                    { value: "padded", label: "Có lề hai bên" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updatePrefs({ ...prefs, widthMode: opt.value })}
                    className={`h-11 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      prefs.widthMode === opt.value
                        ? "bg-rose-600 text-white"
                        : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Floating Thumb-Zone HUD */}
      <footer
        className={`fixed bottom-0 inset-x-0 z-30 safe-bottom border-t border-zinc-800/70 bg-[#09090b]/85 backdrop-blur-xl transition-all duration-200 ${
          showHud && !showSettings
            ? "translate-y-0 opacity-100"
            : "translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 pt-2.5 pb-1">
          {prevChapter ? (
            <Link
              href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                prevChapter.id
              )}`}
              aria-label="Chương trước"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-zinc-700">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </span>
          )}

          <div className="flex flex-1 items-center gap-3 px-2">
            <input
              type="range"
              min={0}
              max={Math.max(0, pages.length - 1)}
              value={currentPage}
              onChange={(e) => jumpToPage(Number(e.target.value))}
              aria-label="Thanh trượt chuyển trang"
              className="h-2 w-full accent-rose-500 cursor-pointer"
            />
            <span className="w-16 shrink-0 text-right text-xs font-semibold tabular-nums text-zinc-300">
              {pages.length > 0 ? `${currentPage + 1}/${pages.length}` : "0/0"}
            </span>
          </div>

          {nextChapter ? (
            <Link
              href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                nextChapter.id
              )}`}
              aria-label="Chương sau"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-zinc-700">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
