"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpToLine,
  BookOpen,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  GalleryVerticalEnd,
  Grid2x2,
  Heart,
  Layers,
  List,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ComicChapter, ComicPage, ComicSeries } from "@/types/comic";
import {
  DEFAULT_PREFS,
  EMPTY_COMIC_META,
  EMPTY_FAVORITES,
  EMPTY_PAGE_BOOKMARKS,
  EMPTY_READ_CHAPS,
  loadAllComicMeta,
  loadAllProgress,
  loadFavorites,
  loadPageBookmarks,
  loadReadChapters,
  loadReaderPrefs,
  makeChapterKey,
  resolveComicTitle,
  saveReaderPrefs,
  saveReadingProgress,
  subscribeStorage,
  toggleFavorite,
  togglePageBookmark,
  type ReaderPrefs,
} from "@/lib/reading-storage";
import {
  DIRECT_GOOGLE_CDN_ENABLED,
  handleCdnImageError,
  toReaderImageUrl,
  withThumbWidth,
} from "@/lib/image-url";
import {
  EMPTY_NUT_LOG,
  EMPTY_PACK,
  WEEKLY_NUT_LIMIT,
  computeQuotaSnapshot,
  loadNutLog,
  loadPack,
  recordNutSession,
  removeFromPack,
  removePackByChapter,
  subscribePackQuota,
} from "@/lib/pack-and-quota";
const ChapterDrawer = dynamic(
  () => import("@/components/ReaderDrawers").then((m) => m.ChapterDrawer),
  { ssr: false }
);
const PageGridDrawer = dynamic(
  () => import("@/components/ReaderDrawers").then((m) => m.PageGridDrawer),
  { ssr: false }
);
const SettingsSheet = dynamic(
  () => import("@/components/ReaderDrawers").then((m) => m.SettingsSheet),
  { ssr: false }
);

const MAX_DECODED_CACHE = 16;
const MAX_PRELOAD_CONCURRENCY = 3;
const MAX_AUTO_RETRIES = 2;
const EMPTY_NUM_ARR: number[] = [];

interface ReaderPageItemProps {
  page: ComicPage;
  idx: number;
  comicTitle: string;
  chapterName: string;
  isLoaded: boolean;
  retryCount: number;
  useProxy: boolean;
  hasFailed: boolean;
  contrast?: number;
  setPageRef: (idx: number, el: HTMLDivElement | null) => void;
  onMarkLoaded: (idx: number) => void;
  onImageError: (idx: number) => void;
  onManualRetry: (idx: number) => void;
}

const ReaderPageItem = memo(function ReaderPageItem({
  page,
  idx,
  comicTitle,
  chapterName,
  isLoaded,
  retryCount,
  useProxy,
  hasFailed,
  contrast = 100,
  setPageRef,
  onMarkLoaded,
  onImageError,
  onManualRetry,
}: ReaderPageItemProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const hasRatio = Boolean(page.width && page.height);
  const baseSrc = toReaderImageUrl(page.url, useProxy);
  const src =
    retryCount > 0
      ? `${baseSrc}${baseSrc.includes("?") ? "&" : "?"}r=${retryCount}`
      : baseSrc;

  useEffect(() => {
    const el = imgRef.current;
    if (!isLoaded && el && el.complete && el.naturalWidth > 0) {
      onMarkLoaded(idx);
    }
  }, [idx, isLoaded, onMarkLoaded, src]);

  return (
    <div
      ref={(el) => setPageRef(idx, el)}
      data-page-idx={idx}
      className="kr-page-vis relative w-full bg-zinc-950"
      style={
        hasRatio && !isLoaded
          ? { aspectRatio: `${page.width} / ${page.height}` }
          : undefined
      }
    >
      {!isLoaded && (
        <div className="absolute inset-0 flex min-h-[200px] items-center justify-center kr-skeleton">
          {hasFailed ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onManualRetry(idx);
              }}
              className="z-10 flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900/95 px-3.5 py-2 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              <span>Thử lại trang {idx + 1}</span>
            </button>
          ) : (
            <span className="rounded-full bg-black/80 border border-white/10 px-3.5 py-1 text-xs font-mono font-medium text-zinc-300">
              Trang {idx + 1}
            </span>
          )}
        </div>
      )}
      {!hasFailed && (
        <img
          ref={imgRef}
          src={src}
          alt={`${comicTitle} - ${chapterName} - Trang ${idx + 1}`}
          width={page.width}
          height={page.height}
          loading={idx < 3 ? "eager" : "lazy"}
          fetchPriority={idx < 2 ? "high" : idx < 5 ? "auto" : "low"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => onMarkLoaded(idx)}
          onError={() => onImageError(idx)}
          style={contrast !== 100 ? { filter: `contrast(${contrast}%)` } : undefined}
          className="block w-full h-auto"
        />
      )}
    </div>
  );
});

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
  const router = useRouter();
  const [showHud, setShowHud] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [showPageGrid, setShowPageGrid] = useState(false);
  const [showEndOverlay, setShowEndOverlay] = useState(false);
  const [showPackDrawer, setShowPackDrawer] = useState(false);
  const [showNutConfirm, setShowNutConfirm] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [loadedMap, setLoadedMap] = useState<Record<number, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<number, number>>({});
  const [proxyFallbackMap, setProxyFallbackMap] = useState<Record<number, boolean>>({});
  const [failedMap, setFailedMap] = useState<Record<number, boolean>>({});
  const [autoScrolling, setAutoScrolling] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const prefs = useSyncExternalStore(
    subscribeStorage,
    loadReaderPrefs,
    () => DEFAULT_PREFS
  );
  const favorites = useSyncExternalStore(
    subscribeStorage,
    loadFavorites,
    () => EMPTY_FAVORITES
  );
  const readChaptersMap = useSyncExternalStore(
    subscribeStorage,
    loadReadChapters,
    () => EMPTY_READ_CHAPS
  );
  const metaMap = useSyncExternalStore(
    subscribeStorage,
    loadAllComicMeta,
    () => EMPTY_COMIC_META
  );
  const pageBookmarksMap = useSyncExternalStore(
    subscribeStorage,
    loadPageBookmarks,
    () => EMPTY_PAGE_BOOKMARKS
  );
  const packItems = useSyncExternalStore(
    subscribePackQuota,
    loadPack,
    () => EMPTY_PACK
  );
  const nutLog = useSyncExternalStore(
    subscribePackQuota,
    loadNutLog,
    () => EMPTY_NUT_LOG
  );
  const quotaSnap = useMemo(() => computeQuotaSnapshot(nutLog), [nutLog]);

  const packQueryActive = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return new URLSearchParams(window.location.search).get("pack") === "1";
      } catch {
        return false;
      }
    },
    () => false
  );

  const displayTitle = resolveComicTitle(comic, metaMap);

  const currentPackIndex = useMemo(
    () => packItems.findIndex((p) => p.comicId === comic.id && p.chapterId === chapter.id),
    [packItems, comic.id, chapter.id]
  );
  const isPackMode = currentPackIndex >= 0 || (packQueryActive && packItems.length > 0);
  const nextPackItem = useMemo(() => {
    if (packItems.length === 0) return null;
    if (currentPackIndex >= 0) {
      if (currentPackIndex + 1 < packItems.length) {
        return packItems[currentPackIndex + 1];
      }
      return packItems.length > 1 ? packItems[0] : null;
    }
    return packItems[0];
  }, [packItems, currentPackIndex]);

  const handleFinishPackTab = useCallback(() => {
    const next = nextPackItem;
    removePackByChapter(comic.id, chapter.id);
    setShowEndOverlay(false);
    setShowPackDrawer(false);
    if (next && !(next.comicId === comic.id && next.chapterId === chapter.id)) {
      router.push(
        `/read/${encodeURIComponent(next.comicId)}/${encodeURIComponent(next.chapterId)}?pack=1`
      );
    } else {
      router.push("/");
    }
  }, [chapter.id, comic.id, nextPackItem, router]);

  const isFavorite = Boolean(favorites[comic.id]);
  const chapterKey = makeChapterKey(comic.id, chapter.id);
  const bookmarkedPages = pageBookmarksMap[chapterKey] ?? EMPTY_NUM_ARR;
  const isCurrentPageBookmarked = bookmarkedPages.includes(currentPage);
  const readChapterIds = useMemo(
    () => new Set(readChaptersMap[comic.id] ?? []),
    [readChaptersMap, comic.id]
  );

  const isPaged = prefs.readingMode !== "vertical";
  const isRtl = prefs.readingMode === "paged-rtl";
  const anyModalOpen =
    showSettings ||
    showChapters ||
    showPageGrid ||
    showEndOverlay ||
    showPackDrawer ||
    showNutConfirm;

  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pagedImgRef = useRef<HTMLImageElement | null>(null);
  const preloadedCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const inFlightPreloadsRef = useRef<Set<string>>(new Set());
  const retryCountsRef = useRef<Record<number, number>>({});
  const proxyFallbackRef = useRef<Record<number, boolean>>({});
  const retryTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const prefetchedNextRef = useRef<string | null>(null);
  const restoredScrollRef = useRef(false);
  const lastScrollYRef = useRef(0);
  const showHudRef = useRef(showHud);
  const latestPageRef = useRef(currentPage);
  const lastPagedModeRef = useRef<"paged-ltr" | "paged-rtl">("paged-ltr");
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const vTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickAfterScrollRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    showHudRef.current = showHud;
  }, [showHud]);

  useEffect(() => {
    latestPageRef.current = currentPage;
  }, [currentPage]);

  const showToast = useCallback((msg: string, ms = 2400) => {
    setToastText(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastText(null);
    }, ms);
  }, []);

  useEffect(() => {
    const timers = retryTimersRef.current;
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  // Track fullscreen changes safely
  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Restore saved page when resuming the same chapter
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
        const targetIdx = saved.pageIndex;
        requestAnimationFrame(() => {
          setCurrentPage(targetIdx);
          if (prefs.readingMode === "vertical") {
            pageRefs.current[targetIdx]?.scrollIntoView({
              behavior: "auto",
              block: "start",
            });
          }
        });
      }
    }
  }, [chapter.id, comic.id, pages.length, prefs.readingMode]);

  const markPageLoaded = useCallback((idx: number) => {
    setLoadedMap((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
    setFailedMap((prev) => (prev[idx] ? { ...prev, [idx]: false } : prev));
  }, []);

  const setPageRef = useCallback((idx: number, el: HTMLDivElement | null) => {
    pageRefs.current[idx] = el;
  }, []);

  // Smart concurrency-controlled ahead-of-scroll preloader (-1 .. +6) with decode() & bounded LRU retention
  useEffect(() => {
    if (pages.length === 0) return;

    const order: number[] = [];
    for (let offset = 0; offset <= 6; offset += 1) {
      const idx = currentPage + offset;
      if (idx >= 0 && idx < pages.length) order.push(idx);
    }
    if (currentPage - 1 >= 0) order.push(currentPage - 1);

    let cancelled = false;
    const queue = order.filter((idx) => {
      const rawUrl = pages[idx]?.url;
      if (!rawUrl) return false;
      const targetUrl = toReaderImageUrl(rawUrl, Boolean(proxyFallbackRef.current[idx]));
      return (
        Boolean(targetUrl) &&
        !preloadedCacheRef.current.has(targetUrl) &&
        !inFlightPreloadsRef.current.has(targetUrl)
      );
    });

    function pump() {
      if (cancelled) return;
      while (
        inFlightPreloadsRef.current.size < MAX_PRELOAD_CONCURRENCY &&
        queue.length > 0
      ) {
        const idx = queue.shift()!;
        const rawUrl = pages[idx]?.url;
        if (!rawUrl) continue;
        const useProxy = Boolean(proxyFallbackRef.current[idx]);
        const url = toReaderImageUrl(rawUrl, useProxy);
        if (
          !url ||
          preloadedCacheRef.current.has(url) ||
          inFlightPreloadsRef.current.has(url)
        ) {
          continue;
        }
        inFlightPreloadsRef.current.add(url);
        const img = new window.Image();
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        const finalize = (ok: boolean) => {
          inFlightPreloadsRef.current.delete(url);
          if (ok) {
            const cache = preloadedCacheRef.current;
            if (cache.size >= MAX_DECODED_CACHE) {
              const oldest = cache.keys().next().value;
              if (oldest) cache.delete(oldest);
            }
            cache.set(url, img);
            if (!cancelled) {
              markPageLoaded(idx);
            }
          } else if (!useProxy && DIRECT_GOOGLE_CDN_ENABLED && rawUrl.startsWith("/api/image/")) {
            // File may be private on Drive — remember proxy fallback for this page
            proxyFallbackRef.current[idx] = true;
            if (!cancelled) {
              setProxyFallbackMap((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
            }
          }
          pump();
        };
        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().then(
              () => finalize(true),
              () => finalize(true)
            );
          } else {
            finalize(true);
          }
        };
        img.onerror = () => finalize(false);
        img.src = url;
      }
    }

    pump();

    if (
      nextChapter &&
      pages.length > 0 &&
      currentPage >= Math.max(0, pages.length - 3) &&
      prefetchedNextRef.current !== nextChapter.id
    ) {
      prefetchedNextRef.current = nextChapter.id;
      router.prefetch(
        `/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(nextChapter.id)}`
      );
    }

    return () => {
      cancelled = true;
    };
  }, [comic.id, currentPage, markPageLoaded, nextChapter, pages, router]);

  // Track active page via IntersectionObserver in Vertical mode
  useEffect(() => {
    if (isPaged || pages.length === 0) return;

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
  }, [isPaged, pages]);

  // Persist reading progress with 350ms debounce + flush on unmount to avoid main-thread scroll hitches
  useEffect(() => {
    if (pages.length === 0) return;
    const payload = {
      comicId: comic.id,
      comicTitle: comic.title,
      coverUrl: comic.coverUrl,
      chapterId: chapter.id,
      chapterName: chapter.name,
      pageIndex: currentPage,
      totalPages: pages.length,
      scrollRatio: (currentPage + 1) / pages.length,
    };
    const timer = setTimeout(() => {
      saveReadingProgress({ ...payload, updatedAt: Date.now() });
    }, 350);
    return () => {
      clearTimeout(timer);
    };
  }, [
    chapter.id,
    chapter.name,
    comic.coverUrl,
    comic.id,
    comic.title,
    currentPage,
    pages.length,
  ]);

  useEffect(() => {
    return () => {
      if (pages.length === 0) return;
      saveReadingProgress({
        comicId: comic.id,
        comicTitle: comic.title,
        coverUrl: comic.coverUrl,
        chapterId: chapter.id,
        chapterName: chapter.name,
        pageIndex: latestPageRef.current,
        totalPages: pages.length,
        scrollRatio: (latestPageRef.current + 1) / pages.length,
        updatedAt: Date.now(),
      });
    };
  }, [chapter.id, chapter.name, comic.coverUrl, comic.id, comic.title, pages.length]);

  // Smart rAF-throttled auto-hide HUD on scroll down & reveal on deliberate scroll-up or near chapter end
  useEffect(() => {
    if (isPaged) return;
    let rafPending = 0;
    function processScroll() {
      rafPending = 0;
      const y = window.scrollY;
      const delta = y - lastScrollYRef.current;
      lastScrollYRef.current = y;
      if (delta > 40 && y > 120) {
        if (showHudRef.current) {
          setShowHud(false);
          setShowSettings(false);
        }
      } else if (delta < -50) {
        if (!showHudRef.current) {
          setShowHud(true);
        }
      } else {
        const docHeight = document.documentElement.scrollHeight;
        if (y + window.innerHeight >= docHeight - 140 && !showHudRef.current) {
          setShowHud(true);
        }
      }
    }
    function onScroll() {
      if (!rafPending) {
        rafPending = window.requestAnimationFrame(processScroll);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafPending) window.cancelAnimationFrame(rafPending);
      window.removeEventListener("scroll", onScroll);
    };
  }, [isPaged]);

  // Smooth Auto-Scroll loop in Vertical mode
  useEffect(() => {
    if (!autoScrolling || isPaged || anyModalOpen) return;
    let rafId = 0;
    let lastTime = performance.now();
    const pxPerSec =
      prefs.autoScrollSpeed === 1 ? 75 : prefs.autoScrollSpeed === 2 ? 145 : 240;

    function tick(now: number) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;
      if (window.scrollY >= maxScroll - 2) {
        setAutoScrolling(false);
        setShowHud(true);
        return;
      }
      window.scrollBy({ top: pxPerSec * dt, behavior: "auto" });
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [autoScrolling, isPaged, anyModalOpen, prefs.autoScrollSpeed]);

  // Keep Screen Awake via Wake Lock API while reading or auto-scrolling
  useEffect(() => {
    const keepAwake = (prefs.keepAwake ?? true) || autoScrolling;
    if (!keepAwake || typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      return;
    }
    type WakeLockSentinelLike = { release: () => Promise<void> };
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    async function acquire() {
      try {
        const s = await nav.wakeLock?.request("screen");
        if (cancelled) {
          await s?.release();
        } else if (s) {
          sentinel = s;
        }
      } catch {
        // Ignore on unsupported iOS states / Low Power Mode
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        void acquire();
      }
    }

    void acquire();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (sentinel) {
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [autoScrolling, prefs.keepAwake]);

  const updatePrefs = useCallback(
    (next: ReaderPrefs) => {
      if (next.readingMode !== "vertical") {
        lastPagedModeRef.current = next.readingMode;
      }
      const modeChanged = next.readingMode !== prefs.readingMode;
      saveReaderPrefs(next);

      if (modeChanged) {
        setZoomed(false);
        setAutoScrolling(false);
        setShowEndOverlay(false);
        if (next.readingMode === "vertical") {
          showToast("Đã chuyển sang Lướt dọc");
          requestAnimationFrame(() => {
            pageRefs.current[currentPage]?.scrollIntoView({
              behavior: "auto",
              block: "start",
            });
          });
        } else {
          showToast(
            next.readingMode === "paged-rtl"
              ? "Bấm trang (Manga Phải → Trái): chạm Trái để tiến"
              : "Bấm trang (Trái → Phải): chạm Phải hoặc vuốt để tiến"
          );
          window.scrollTo({ top: 0, behavior: "auto" });
        }
      }
    },
    [currentPage, prefs.readingMode, showToast]
  );

  const quickToggleMode = useCallback(() => {
    const nextMode = isPaged ? "vertical" : lastPagedModeRef.current;
    updatePrefs({ ...prefs, readingMode: nextMode });
  }, [isPaged, prefs, updatePrefs]);

  const handleToggleCurrentPageBookmark = useCallback(() => {
    if (pages.length === 0) return;
    const saved = togglePageBookmark(comic.id, chapter.id, currentPage);
    showToast(
      saved
        ? `Đã đánh dấu trang ${currentPage + 1}`
        : `Đã bỏ đánh dấu trang ${currentPage + 1}`,
      1600
    );
  }, [chapter.id, comic.id, currentPage, pages.length, showToast]);

  const jumpToPage = useCallback(
    (idx: number) => {
      if (pages.length === 0) return;
      const clamped = Math.max(0, Math.min(pages.length - 1, idx));
      setCurrentPage(clamped);
      setZoomed(false);
      setShowEndOverlay(false);
      if (isPaged) {
        window.scrollTo({ top: 0, behavior: "auto" });
      } else {
        pageRefs.current[clamped]?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }
    },
    [isPaged, pages.length]
  );

  const stepPaged = useCallback(
    (delta: -1 | 1) => {
      if (pages.length === 0) return;
      const next = currentPage + delta;
      if (next < 0) {
        setShowHud(true);
        showToast(
          prevChapter
            ? `Đang ở trang đầu — bấm "Chương trước" ở góc dưới`
            : "Đang ở trang đầu tiên"
        );
        return;
      }
      if (next >= pages.length) {
        setShowEndOverlay(true);
        setShowHud(true);
        return;
      }
      jumpToPage(next);
    },
    [currentPage, jumpToPage, pages.length, prevChapter, showToast]
  );

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore on browsers without fullscreen support (e.g. iOS Safari)
    }
  }, []);

  // Keyboard shortcuts for desktop reading
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Escape") {
        setShowSettings(false);
        setShowChapters(false);
        setShowPageGrid(false);
        setShowEndOverlay(false);
        setShowPackDrawer(false);
        setShowNutConfirm(false);
        return;
      }
      if (anyModalOpen) return;

      const lower = e.key.toLowerCase();
      if (lower === "c") {
        e.preventDefault();
        setShowChapters(true);
      } else if (lower === "g") {
        e.preventDefault();
        setShowPageGrid(true);
      } else if (lower === "b") {
        e.preventDefault();
        handleToggleCurrentPageBookmark();
      } else if (lower === "m") {
        e.preventDefault();
        quickToggleMode();
      } else if (lower === "f") {
        e.preventDefault();
        void toggleFullscreen();
      } else if (lower === "h") {
        e.preventDefault();
        setShowHud((v) => !v);
      } else if (isPaged) {
        if (e.key === "ArrowRight" || lower === "d") {
          e.preventDefault();
          stepPaged(isRtl ? -1 : 1);
        } else if (e.key === "ArrowLeft" || lower === "a") {
          e.preventDefault();
          stepPaged(isRtl ? 1 : -1);
        } else if (e.key === " ") {
          e.preventDefault();
          stepPaged(e.shiftKey ? -1 : 1);
        }
      } else {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          jumpToPage(currentPage + 1);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          jumpToPage(currentPage - 1);
        } else if (lower === "a") {
          e.preventDefault();
          setAutoScrolling((v) => !v);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    anyModalOpen,
    currentPage,
    handleToggleCurrentPageBookmark,
    isPaged,
    isRtl,
    jumpToPage,
    quickToggleMode,
    stepPaged,
    toggleFullscreen,
  ]);

  const handleImageError = useCallback(
    (idx: number) => {
      const pageUrl = pages[idx]?.url;
      // First failure on direct Google CDN -> fall back immediately (0ms) to authenticated Drive proxy
      if (
        DIRECT_GOOGLE_CDN_ENABLED &&
        pageUrl?.startsWith("/api/image/") &&
        !proxyFallbackRef.current[idx]
      ) {
        proxyFallbackRef.current[idx] = true;
        setProxyFallbackMap((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
        return;
      }

      const cur = retryCountsRef.current[idx] ?? 0;
      if (cur >= MAX_AUTO_RETRIES) {
        setFailedMap((f) => (f[idx] ? f : { ...f, [idx]: true }));
        return;
      }
      const next = cur + 1;
      retryCountsRef.current[idx] = next;
      const existingTimer = retryTimersRef.current.get(idx);
      if (existingTimer) clearTimeout(existingTimer);
      const delayMs = next === 1 ? 600 : 1500;
      const timer = setTimeout(() => {
        retryTimersRef.current.delete(idx);
        setErrorMap((p) => ({ ...p, [idx]: next }));
      }, delayMs);
      retryTimersRef.current.set(idx, timer);
    },
    [pages]
  );

  const retryPageImage = useCallback((idx: number) => {
    const existingTimer = retryTimersRef.current.get(idx);
    if (existingTimer) {
      clearTimeout(existingTimer);
      retryTimersRef.current.delete(idx);
    }
    const next = (retryCountsRef.current[idx] ?? 0) + 1;
    retryCountsRef.current[idx] = next;
    setFailedMap((prev) => ({ ...prev, [idx]: false }));
    setErrorMap((prev) => ({ ...prev, [idx]: next }));
  }, []);

  function handlePagedClick(e: React.MouseEvent<HTMLElement>) {
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    if (zoomed) {
      setZoomed(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (ratio < 0.28) {
      stepPaged(isRtl ? 1 : -1);
    } else if (ratio > 0.72) {
      stepPaged(isRtl ? -1 : 1);
    } else {
      setShowHud((s) => !s);
    }
  }

  function handlePagedTouchStart(e: React.TouchEvent<HTMLElement>) {
    if (zoomed || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }

  function handlePagedTouchEnd(e: React.TouchEvent<HTMLElement>) {
    if (!touchStartRef.current || zoomed || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      // Swipe left (dx < 0) moves rightwards naturally: +1 in LTR, -1 in RTL
      if (dx < 0) {
        stepPaged(isRtl ? -1 : 1);
      } else {
        stepPaged(isRtl ? 1 : -1);
      }
    }
  }

  const widthClass =
    prefs.widthMode === "compact"
      ? "max-w-xl px-3"
      : prefs.widthMode === "padded"
        ? "max-w-3xl px-3"
        : "max-w-3xl px-0";

  const activePage = pages[currentPage];
  const activeErrRetry = errorMap[currentPage] ?? 0;
  const activeUseProxy = Boolean(proxyFallbackMap[currentPage]);
  const activeFailed = Boolean(failedMap[currentPage]);
  const activeBaseSrc = activePage
    ? toReaderImageUrl(activePage.url, activeUseProxy)
    : undefined;
  const activeSrc =
    activeBaseSrc && activeErrRetry > 0
      ? `${activeBaseSrc}${activeBaseSrc.includes("?") ? "&" : "?"}r=${activeErrRetry}`
      : activeBaseSrc;

  useEffect(() => {
    if (!isPaged || !activeSrc || loadedMap[currentPage]) return;
    const el = pagedImgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      markPageLoaded(currentPage);
    }
  }, [activeSrc, currentPage, isPaged, loadedMap, markPageLoaded]);

  const progressPct =
    pages.length > 0 ? Math.round(((currentPage + 1) / pages.length) * 100) : 0;

  const readerBgCls =
    prefs.readerBg === "zinc"
      ? "bg-[#09090b]"
      : prefs.readerBg === "sepia"
        ? "bg-[#14100c]"
        : "bg-[#000000]";

  return (
    <div className={`min-h-screen ${readerBgCls} text-zinc-100 transition-colors duration-200`}>
      {/* Hairline Reading Progress Strip */}
      {pages.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] bg-white/5"
        >
          <div
            className="h-full bg-[#ff79c6] transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Night Dimmer Overlay */}
      {prefs.brightness < 100 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 bg-black transition-opacity duration-200"
          style={{ opacity: (100 - prefs.brightness) / 100 }}
        />
      )}

      {/* Warm Amber Eye-Comfort Overlay */}
      {(prefs.warmTint ?? 0) > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-200 mix-blend-multiply"
          style={{
            backgroundColor: `rgba(255, 178, 86, ${(prefs.warmTint ?? 0) / 100})`,
          }}
        />
      )}

      {/* Top Floating HUD */}
      <header
        className={`fixed top-0 inset-x-0 z-30 safe-top border-b border-white/10 bg-[#080a0f]/82 backdrop-blur-2xl transition-all duration-200 ${
          showHud
            ? "translate-y-0 opacity-100"
            : "-translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-1 sm:gap-1.5 px-2 sm:px-4 pb-2 pt-1">
          <Link
            href={`/comic/${encodeURIComponent(comic.id)}`}
            aria-label="Quay lại chi tiết truyện"
            className="flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl text-zinc-200 hover:bg-zinc-800/80 active:scale-95 transition"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>

          {/* Interactive Chapter Selector */}
          <button
            type="button"
            onClick={() => setShowChapters(true)}
            aria-label="Chọn tập hoặc chương khác"
            className="group flex min-w-0 flex-1 flex-col items-center justify-center rounded-xl px-1.5 sm:px-2 py-1 hover:bg-zinc-800/60 active:scale-[0.99] transition cursor-pointer"
          >
            <span className="max-w-full truncate text-[11px] font-medium text-zinc-400">
              {displayTitle}
            </span>
            <span className="flex max-w-full items-center gap-1 text-sm font-bold text-white">
              <span className="truncate">{chapter.name}</span>
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 text-rose-400 transition group-hover:translate-y-0.5"
                aria-hidden="true"
              />
            </span>
          </button>

          {/* Right Quick Actions */}
          <div className="flex shrink-0 items-center gap-1">
            {packItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPackDrawer(true)}
                title="Mở danh sách Tab trong Pack"
                className="flex h-9 sm:h-10 items-center gap-1 rounded-xl border border-[#ff79c6]/45 bg-[#ff79c6]/15 px-2 sm:px-2.5 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6]/25 active:scale-95 transition cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="font-mono text-[11px] sm:text-xs">
                  {currentPackIndex >= 0 ? `${currentPackIndex + 1}/` : ""}
                  {packItems.length}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNutConfirm(true)}
              title={
                quotaSnap.isNNN
                  ? "No Nut November (Tháng 11) — 0 lượt nut, vẫn được đọc"
                  : "Ghi nhận đã xuất (-1 lượt Nut tuần này)"
              }
              className={`flex h-9 sm:h-10 items-center gap-1 rounded-xl border px-2 sm:px-2.5 text-xs font-bold active:scale-95 transition cursor-pointer ${
                quotaSnap.isNNN
                  ? "border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                  : quotaSnap.remaining <= 1
                    ? "border-rose-500/50 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                    : "border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
              }`}
            >
              <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono text-[11px] sm:text-xs">
                {quotaSnap.isNNN
                  ? "NNN"
                  : `${quotaSnap.remaining}/${WEEKLY_NUT_LIMIT}`}
              </span>
            </button>

            <button
              type="button"
              onClick={quickToggleMode}
              title={isPaged ? "Đổi sang Lướt dọc" : "Đổi sang Bấm từng trang"}
              className="hidden sm:flex h-10 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-700 active:scale-95 transition cursor-pointer"
            >
              {isPaged ? (
                <>
                  <BookOpen className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                  <span>Bấm</span>
                </>
              ) : (
                <>
                  <GalleryVerticalEnd
                    className="h-3.5 w-3.5 text-rose-400"
                    aria-hidden="true"
                  />
                  <span>Lướt</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleCurrentPageBookmark}
              aria-label={isCurrentPageBookmarked ? "Bỏ đánh dấu trang" : "Đánh dấu trang này"}
              title={isCurrentPageBookmarked ? "Bỏ đánh dấu trang (B)" : "Đánh dấu trang này (B)"}
              className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 cursor-pointer ${
                isCurrentPageBookmarked
                  ? "bg-[#ff79c6]/20 text-[#ff79c6]"
                  : "text-zinc-300 hover:bg-zinc-800/80"
              }`}
            >
              <Bookmark
                className={`h-4.5 w-4.5 ${isCurrentPageBookmarked ? "fill-current" : ""}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                const nowFav = toggleFavorite(comic.id);
                showToast(nowFav ? "Đã thêm vào Yêu thích" : "Đã bỏ Yêu thích", 1600);
              }}
              aria-label={isFavorite ? "Bỏ yêu thích" : "Thêm vào yêu thích"}
              className={`hidden sm:flex h-10 w-10 items-center justify-center rounded-xl transition active:scale-95 cursor-pointer ${
                isFavorite
                  ? "bg-rose-500/15 text-rose-400"
                  : "text-zinc-300 hover:bg-zinc-800/80"
              }`}
            >
              <Heart
                className={`h-4.5 w-4.5 ${isFavorite ? "fill-current" : ""}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800/80 active:scale-95 transition cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              aria-label="Cài đặt đọc truyện"
              className="flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl text-zinc-200 hover:bg-zinc-800/80 active:scale-95 transition cursor-pointer"
            >
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Reader Viewport */}
      {isPaged ? (
        <main
          onClick={handlePagedClick}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          onTouchStart={handlePagedTouchStart}
          onTouchEnd={handlePagedTouchEnd}
          style={{ paddingTop: "max(16px, env(safe-area-inset-top, 16px))" }}
          className="relative mx-auto flex min-h-[100dvh] w-full max-w-5xl items-center justify-center select-none cursor-pointer overflow-auto"
        >
          {pages.length === 0 || !activePage ? (
            <div className="flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
              <p className="text-base font-semibold text-zinc-200">
                Chương này chưa có trang ảnh nào
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Hãy tải ảnh (.webp, .jpg, .png) vào thư mục trên Google Drive.
              </p>
            </div>
          ) : (
            <div
              className={`relative flex w-full items-center justify-center ${
                prefs.pageFit === "screen" && !zoomed
                  ? "h-[calc(100dvh-max(24px,env(safe-area-inset-top,20px)))] px-0 sm:px-3"
                  : "min-h-[100dvh] py-4"
              }`}
            >
              {!loadedMap[currentPage] && (
                <div className="pointer-events-none absolute inset-4 sm:inset-10 flex items-center justify-center rounded-2xl kr-skeleton border border-white/5">
                  <span className="rounded-full bg-black/75 border border-white/10 px-4 py-1.5 text-xs font-mono font-medium text-zinc-300 backdrop-blur-md">
                    Đang tải trang {currentPage + 1}/{pages.length}...
                  </span>
                </div>
              )}

              {activeFailed && !loadedMap[currentPage] ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    retryPageImage(currentPage);
                  }}
                  className="z-10 flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-200 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4 text-rose-400" aria-hidden="true" />
                  <span>Tải lại trang {currentPage + 1}</span>
                </button>
              ) : (
                <img
                  ref={pagedImgRef}
                  key={`${activePage.id}-${activeUseProxy ? "p" : "c"}-${activeErrRetry}`}
                  src={activeSrc}
                  alt={`${comic.title} - ${chapter.name} - Trang ${currentPage + 1}`}
                  width={activePage.width}
                  height={activePage.height}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={() => markPageLoaded(currentPage)}
                  onError={() => handleImageError(currentPage)}
                  style={
                    (prefs.contrast ?? 100) !== 100
                      ? { filter: `contrast(${prefs.contrast ?? 100}%)` }
                      : undefined
                  }
                  className={`transition-transform duration-200 ${
                    zoomed
                      ? "w-[175%] max-w-none cursor-zoom-out"
                      : prefs.pageFit === "screen"
                        ? "max-h-[calc(100dvh-max(28px,env(safe-area-inset-top,20px)))] max-w-full w-auto h-auto object-contain"
                        : "w-full max-w-3xl h-auto"
                  }`}
                />
              )}

              {/* Zoom active exit cue pill */}
              {zoomed && (
                <div
                  style={{ top: "max(4.5rem, calc(env(safe-area-inset-top) + 3.25rem))" }}
                  className="pointer-events-none fixed left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-semibold text-zinc-200 backdrop-blur-md"
                >
                  1.75× · Chạm để thu nhỏ
                </div>
              )}

              {/* Subtle desktop/HUD edge navigation cues */}
              {showHud && !zoomed && (
                <>
                  <div className="pointer-events-none hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/45 border border-white/10 text-white/70">
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="pointer-events-none hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 h-11 w-11 items-center justify-center rounded-full bg-black/45 border border-white/10 text-white/70">
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </div>
                </>
              )}

              {/* Quick Floating Next Chapter CTA on last page */}
              {currentPage === pages.length - 1 && nextChapter && !showEndOverlay && (
                <Link
                  href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                    nextChapter.id
                  )}`}
                  onClick={(e) => e.stopPropagation()}
                  className={`fixed z-20 flex items-center gap-2 rounded-full bg-[#ff79c6] px-4 py-2.5 text-xs font-black text-zinc-950 shadow-xl shadow-[#ff79c6]/25 backdrop-blur-md active:scale-95 transition ${
                    showHud
                      ? "bottom-32 sm:bottom-22"
                      : "bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))]"
                  }`}
                >
                  <span className="truncate max-w-[210px]">
                    Đọc tiếp: {nextChapter.name}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </main>
      ) : (
        <main
          onTouchStart={(e) => {
            suppressClickAfterScrollRef.current = false;
            if (e.touches.length === 1) {
              vTouchStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            } else {
              vTouchStartRef.current = null;
            }
          }}
          onTouchMove={(e) => {
            const start = vTouchStartRef.current;
            if (!start || e.touches.length !== 1) return;
            const dx = e.touches[0].clientX - start.x;
            const dy = e.touches[0].clientY - start.y;
            if (Math.hypot(dx, dy) > 10) {
              suppressClickAfterScrollRef.current = true;
            }
          }}
          onClick={(e) => {
            if (suppressClickAfterScrollRef.current) {
              suppressClickAfterScrollRef.current = false;
              return;
            }
            if (showSettings) {
              setShowSettings(false);
              return;
            }
            if (prefs.tapToScroll) {
              const yRatio = e.clientY / Math.max(1, window.innerHeight);
              if (yRatio > 0.7) {
                window.scrollBy({
                  top: Math.round(window.innerHeight * 0.78),
                  behavior: "smooth",
                });
                return;
              }
              if (yRatio < 0.22) {
                window.scrollBy({
                  top: -Math.round(window.innerHeight * 0.78),
                  behavior: "smooth",
                });
                return;
              }
            }
            setShowHud((s) => !s);
          }}
          className={`mx-auto min-h-screen cursor-pointer select-none ${widthClass}`}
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
            <>
              {/* Safe top blank spacer before Page 1 so iPhone notch / top HUD never clips page 1 center */}
              <div
                aria-hidden="true"
                className="w-full shrink-0"
                style={{ height: "max(64px, calc(env(safe-area-inset-top, 24px) + 44px))" }}
              />
              <div className="flex flex-col" style={{ gap: `${prefs.pageGap}px` }}>
                {pages.map((page, idx) => (
                  <ReaderPageItem
                    key={page.id}
                    page={page}
                    idx={idx}
                    comicTitle={comic.title}
                    chapterName={chapter.name}
                    isLoaded={Boolean(loadedMap[idx])}
                    retryCount={errorMap[idx] ?? 0}
                    useProxy={Boolean(proxyFallbackMap[idx])}
                    hasFailed={Boolean(failedMap[idx])}
                    contrast={prefs.contrast ?? 100}
                    setPageRef={setPageRef}
                    onMarkLoaded={markPageLoaded}
                    onImageError={handleImageError}
                    onManualRetry={retryPageImage}
                  />
                ))}
              </div>
            </>
          )}

          {/* End-of-Chapter Footer Navigation */}
          <section
            onClick={(e) => e.stopPropagation()}
            className="mx-auto max-w-md px-4 py-12 pb-28 space-y-3 text-center"
          >
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Hết {chapter.name}
            </p>

            {isPackMode && (
              <button
                type="button"
                onClick={handleFinishPackTab}
                className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#ff79c6] px-5 py-3 text-sm font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/25 hover:bg-[#ff92d0] active:scale-[0.98] transition cursor-pointer"
              >
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {nextPackItem
                    ? `Xong & Đóng tab → ${nextPackItem.comicTitle} (${nextPackItem.chapterName})`
                    : "Hoàn thành Pack (Đóng tab cuối)"}
                </span>
              </button>
            )}

            {nextChapter ? (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  nextChapter.id
                )}`}
                className={`flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm active:scale-[0.98] transition ${
                  isPackMode
                    ? "border border-white/15 bg-zinc-900 font-bold text-zinc-100 hover:border-[#ff79c6]/40"
                    : "bg-[#ff79c6] font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/25 hover:bg-[#ff92d0]"
                }`}
              >
                <span className="truncate">Đọc tiếp: {nextChapter.name}</span>
                <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
              </Link>
            ) : !isPackMode ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-sm text-zinc-300">
                Bạn đã đọc đến chương mới nhất!
              </div>
            ) : null}

            {quotaSnap.isNNN ? (
              <div className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 text-xs font-bold text-amber-200">
                <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>Tháng 11 (NNN) · 0 lượt nut — Vẫn đọc tự do</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowNutConfirm(true)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20 active:scale-[0.98] transition cursor-pointer"
              >
                <Droplets className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                <span>
                  Đã xuất với bộ này (−1 lượt · Còn {quotaSnap.remaining}/{WEEKLY_NUT_LIMIT})
                </span>
              </button>
            )}

            <div className="flex gap-2.5">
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
              <button
                type="button"
                onClick={() => setShowChapters(true)}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 active:scale-95 transition cursor-pointer"
              >
                <List className="h-4 w-4" aria-hidden="true" />
                <span>Chọn tập ({comic.chapters.length})</span>
              </button>
            </div>
          </section>
        </main>
      )}

      {/* Corner Floating Page Badge when HUD is hidden */}
      {!showHud && !anyModalOpen && prefs.showPageBadge && pages.length > 0 && (
        <button
          type="button"
          onClick={() => setShowPageGrid(true)}
          aria-label="Mở lưới chọn nhanh trang"
          style={{ bottom: "max(1rem, calc(env(safe-area-inset-bottom) + 0.5rem))" }}
          className="fixed right-4 z-20 rounded-full border border-white/10 bg-black/75 px-3 py-1.5 text-[11px] font-bold tabular-nums text-zinc-200 backdrop-blur-md transition hover:bg-black/90 active:scale-95 cursor-pointer"
        >
          {currentPage + 1}/{pages.length}
        </button>
      )}

      {/* Floating Interactive Auto-Scroll Controller when HUD hidden */}
      {autoScrolling && !showHud && !isPaged && (
        <div
          style={{ bottom: "max(1rem, calc(env(safe-area-inset-bottom) + 0.5rem))" }}
          className="fixed left-4 z-20 flex items-center gap-1 rounded-full border border-[#ff79c6]/40 bg-[#0d0f16]/90 p-1 shadow-xl backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setAutoScrolling(false)}
            className="flex h-8 items-center gap-1.5 rounded-full bg-[#ff79c6] px-3 text-xs font-black text-zinc-950 active:scale-95 transition cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dừng</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const nextSpeed: 1 | 2 | 3 =
                prefs.autoScrollSpeed === 1 ? 2 : prefs.autoScrollSpeed === 2 ? 3 : 1;
              updatePrefs({ ...prefs, autoScrollSpeed: nextSpeed });
            }}
            aria-label="Đổi tốc độ tự cuộn"
            className="flex h-8 items-center rounded-full px-2.5 text-xs font-mono font-bold text-[#ff79c6] hover:bg-white/10 active:scale-95 transition cursor-pointer"
          >
            {prefs.autoScrollSpeed}x
          </button>
        </div>
      )}

      {/* Transient Toast Pill */}
      {toastText && (
        <div
          style={{ top: "max(4.75rem, calc(env(safe-area-inset-top) + 3.5rem))" }}
          className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4"
        >
          <div className="rounded-full border border-zinc-700/80 bg-zinc-900/95 px-4 py-1.5 text-xs font-medium text-zinc-100 shadow-xl backdrop-blur-md">
            {toastText}
          </div>
        </div>
      )}

      {/* End-of-Chapter Modal in Paged Mode */}
      {showEndOverlay && (
        <div
          onClick={() => setShowEndOverlay(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-[#121217] p-5 safe-bottom text-center space-y-4 shadow-2xl"
          >
            <div className="flex justify-center sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Hoàn thành {chapter.name}
              </p>
              <h2 className="mt-1 text-base font-bold text-white">{displayTitle}</h2>
            </div>

            {isPackMode && (
              <button
                type="button"
                onClick={handleFinishPackTab}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#ff79c6] px-4 py-2.5 text-sm font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/25 active:scale-95 transition cursor-pointer"
              >
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {nextPackItem
                    ? `Xong & Đóng tab → ${nextPackItem.comicTitle}`
                    : "Hoàn thành Pack (Đóng tab cuối)"}
                </span>
              </button>
            )}

            {nextChapter ? (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  nextChapter.id
                )}`}
                className={`flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm active:scale-95 transition ${
                  isPackMode
                    ? "border border-zinc-700 bg-zinc-900 font-bold text-zinc-100"
                    : "bg-[#ff79c6] font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/25 hover:bg-[#ff92d0]"
                }`}
              >
                <span className="truncate">Đọc tiếp: {nextChapter.name}</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : !isPackMode ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-300">
                Bạn đã đọc đến chương mới nhất!
              </div>
            ) : null}

            {quotaSnap.isNNN ? (
              <div className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs font-bold text-amber-200">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>Tháng 11 (NNN) · 0 lượt nut</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowEndOverlay(false);
                  setShowNutConfirm(true);
                }}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
              >
                <Droplets className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                <span>
                  Đã xuất (−1 · Còn {quotaSnap.remaining}/{WEEKLY_NUT_LIMIT})
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowEndOverlay(false);
                  setShowChapters(true);
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 cursor-pointer"
              >
                <List className="h-4 w-4" aria-hidden="true" />
                <span>Chọn tập</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToPage(0)}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Đọc lại đầu tập</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawers & Settings Sheet */}
      {showChapters && (
        <ChapterDrawer
          comic={comic}
          currentChapter={chapter}
          prevChapter={prevChapter}
          nextChapter={nextChapter}
          readChapterIds={readChapterIds}
          currentPage={currentPage}
          totalPages={pages.length}
          onClose={() => setShowChapters(false)}
        />
      )}

      {showPageGrid && (
        <PageGridDrawer
          pages={pages}
          currentPage={currentPage}
          bookmarkedPages={bookmarkedPages}
          onToggleBookmark={(idx) => {
            const saved = togglePageBookmark(comic.id, chapter.id, idx);
            showToast(
              saved ? `Đã đánh dấu trang ${idx + 1}` : `Đã bỏ đánh dấu trang ${idx + 1}`,
              1400
            );
          }}
          onSelectPage={jumpToPage}
          onClose={() => setShowPageGrid(false)}
        />
      )}

      {showSettings && (
        <SettingsSheet
          prefs={prefs}
          onChange={updatePrefs}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Pack Tabs Drawer (Switch / Close Tabs) */}
      {showPackDrawer && (
        <div
          onClick={() => setShowPackDrawer(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#121217] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                <h2 className="text-sm font-black text-white">
                  Tab trong Pack ({packItems.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPackDrawer(false)}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {packItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-zinc-500">
                  Pack hiện đang trống.
                </p>
              ) : (
                packItems.map((item, idx) => {
                  const isCurrent =
                    item.comicId === comic.id && item.chapterId === chapter.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center gap-2.5 rounded-xl border p-2 transition ${
                        isCurrent
                          ? "border-[#ff79c6] bg-[#ff79c6]/12"
                          : "border-white/10 bg-zinc-900/70"
                      }`}
                    >
                      <span className="w-5 text-center font-mono text-[11px] font-bold text-[#ff79c6]">
                        {idx + 1}
                      </span>
                      <Link
                        href={`/read/${encodeURIComponent(item.comicId)}/${encodeURIComponent(
                          item.chapterId
                        )}?pack=1`}
                        onClick={() => setShowPackDrawer(false)}
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                      >
                        <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-zinc-800">
                          {item.coverUrl && (
                            <img
                              src={withThumbWidth(item.coverUrl, 180)}
                              alt={item.comicTitle}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => handleCdnImageError(e, item.coverUrl, 180)}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-xs font-bold ${
                              isCurrent ? "text-[#ff79c6]" : "text-zinc-100"
                            }`}
                          >
                            {item.comicTitle}
                          </p>
                          <p className="truncate text-[11px] text-zinc-400">
                            {item.chapterName}
                            {isCurrent ? " · Đang đọc" : ""}
                          </p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          if (isCurrent) {
                            handleFinishPackTab();
                          } else {
                            removeFromPack(item.id);
                          }
                        }}
                        title={isCurrent ? "Đóng tab đang đọc & sang tab kế" : "Đóng tab này"}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {isPackMode && (
              <div className="border-t border-white/10 p-3">
                <button
                  type="button"
                  onClick={handleFinishPackTab}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 hover:bg-[#ff92d0] cursor-pointer"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {nextPackItem
                      ? `Đóng tab này & sang: ${nextPackItem.comicTitle}`
                      : "Đóng tab cuối & về Thư viện"}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirm -1 Nut Modal (or No Nut November notice) */}
      {showNutConfirm && (
        <div
          onClick={() => setShowNutConfirm(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#121217] p-5 safe-bottom space-y-4 shadow-2xl"
          >
            <div className="flex justify-center sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>
            {quotaSnap.isNNN ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-black text-amber-300">
                        No Nut November (Tháng 11)
                      </h2>
                      <p className="text-[11px] text-zinc-400">
                        Hạn mức tháng 11: <strong className="text-white">0 / 0 lượt</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNutConfirm(false)}
                    aria-label="Đóng"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-100">
                  Riêng <strong>Tháng 11 hàng năm (NNN)</strong> sẽ không có lượt nut nào cả,
                  nhưng web <strong>không bị khóa</strong> — bạn vẫn được đọc truyện bình thường!
                  Hạn mức 3 lượt/tuần sẽ tự mở lại từ <strong>00:00 ngày 01/12</strong>.
                </div>

                <button
                  type="button"
                  onClick={() => setShowNutConfirm(false)}
                  className="h-11 w-full rounded-xl bg-amber-400 text-xs font-black text-zinc-950 hover:bg-amber-300 cursor-pointer"
                >
                  Giữ vững kỷ luật · Tiếp tục đọc
                </button>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
                      <Droplets className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-black text-white">Xác nhận đã xuất (−1)</h2>
                      <p className="text-[11px] text-zinc-400">
                        Còn lại tuần này:{" "}
                        <strong className="text-white">
                          {quotaSnap.remaining} → {Math.max(0, quotaSnap.remaining - 1)}/
                          {WEEKLY_NUT_LIMIT}
                        </strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNutConfirm(false)}
                    aria-label="Đóng"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-900/80 p-2.5">
                  <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                    {comic.coverUrl && (
                      <img
                        src={withThumbWidth(comic.coverUrl, 180)}
                        alt={displayTitle}
                        referrerPolicy="no-referrer"
                        onError={(e) => handleCdnImageError(e, comic.coverUrl, 180)}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-bold text-white">{displayTitle}</p>
                    <p className="truncate text-[11px] text-[#ff79c6]">{chapter.name}</p>
                  </div>
                </div>

                {quotaSnap.remaining <= 1 && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                    <ShieldAlert
                      className="h-4 w-4 shrink-0 text-rose-400 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      Đây là <strong>lượt cuối cùng</strong> trong tuần! Ngay sau khi xác nhận,
                      toàn bộ web sẽ tự động khóa cho đến <strong>09:00 sáng Thứ Hai</strong>.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNutConfirm(false)}
                    className="h-11 rounded-xl border border-white/10 bg-zinc-900 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextRem = Math.max(0, quotaSnap.remaining - 1);
                      recordNutSession({
                        comicId: comic.id,
                        comicTitle: displayTitle,
                        coverUrl: comic.coverUrl,
                        chapterId: chapter.id,
                        chapterName: chapter.name,
                      });
                      setShowNutConfirm(false);
                      showToast(
                        `Đã ghi nhận! Còn ${nextRem}/${WEEKLY_NUT_LIMIT} lượt tuần này`,
                        2800
                      );
                    }}
                    className="h-11 rounded-xl bg-[#ff79c6] text-xs font-black text-zinc-950 hover:bg-[#ff92d0] cursor-pointer"
                  >
                    Xác nhận −1 Nut
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Live Scrubber Thumbnail Preview Bubble */}
      {isScrubbing && showHud && !anyModalOpen && activePage && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 bottom-[calc(7.5rem+env(safe-area-inset-bottom))] sm:bottom-20 z-40 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#0d0f16]/95 p-2 pr-3.5 shadow-2xl backdrop-blur-xl"
        >
          <div className="aspect-[3/4] w-12 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
            <img
              src={withThumbWidth(activePage.url, 260)}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => handleCdnImageError(e, activePage.url, 260)}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="space-y-0.5 text-left">
            <p className="flex items-center gap-1 text-xs font-black tabular-nums text-white">
              <span>
                Trang {currentPage + 1}/{pages.length}
              </span>
              {isCurrentPageBookmarked && (
                <Bookmark className="h-3 w-3 fill-current text-[#ff79c6]" aria-hidden="true" />
              )}
            </p>
            <p className="text-[11px] font-mono text-[#ff79c6]">{progressPct}%</p>
          </div>
        </div>
      )}

      {/* Bottom Floating Thumb-Zone HUD */}
      <footer
        className={`fixed bottom-0 inset-x-0 z-30 safe-bottom border-t border-white/10 bg-[#080a0f]/88 backdrop-blur-2xl transition-all duration-200 ${
          showHud && !anyModalOpen
            ? "translate-y-0 opacity-100"
            : "translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        {/* Mobile 2-Tier Thumb-Zone HUD (< sm) */}
        <div className="flex flex-col sm:hidden px-3 pt-2.5 pb-1 gap-2">
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={Math.max(0, pages.length - 1)}
              value={currentPage}
              onPointerDown={() => setIsScrubbing(true)}
              onPointerUp={() => setIsScrubbing(false)}
              onPointerCancel={() => setIsScrubbing(false)}
              onBlur={() => setIsScrubbing(false)}
              onChange={(e) => jumpToPage(Number(e.target.value))}
              aria-label="Thanh trượt chuyển trang"
              className="kr-scrubber flex-1"
            />
            <button
              type="button"
              onClick={handleToggleCurrentPageBookmark}
              aria-label={isCurrentPageBookmarked ? "Bỏ đánh dấu trang" : "Đánh dấu trang này"}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border active:scale-95 transition cursor-pointer ${
                isCurrentPageBookmarked
                  ? "border-[#ff79c6]/60 bg-[#ff79c6]/20 text-[#ff79c6]"
                  : "border-white/10 bg-zinc-900 text-zinc-300"
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${isCurrentPageBookmarked ? "fill-current" : ""}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setShowPageGrid(true)}
              aria-label="Mở lưới chọn nhanh trang"
              className="relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 text-xs font-bold tabular-nums text-zinc-100 active:scale-95 cursor-pointer"
            >
              <Grid2x2 className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
              <span>
                {pages.length > 0 ? `${currentPage + 1}/${pages.length}` : "0/0"}
              </span>
              {bookmarkedPages.length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#ff79c6]" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-6 gap-1.5">
            {prevChapter ? (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  prevChapter.id
                )}`}
                aria-label="Chương trước"
                className="flex h-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </Link>
            ) : (
              <span className="flex h-11 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-zinc-700">
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </span>
            )}

            {isPaged ? (
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? "Thu nhỏ trang" : "Phóng to trang"}
                className={`flex h-11 items-center justify-center rounded-xl border active:scale-95 transition cursor-pointer ${
                  zoomed
                    ? "border-rose-500 bg-rose-600/20 text-rose-300"
                    : "border-zinc-800 bg-zinc-900 text-zinc-200"
                }`}
              >
                {zoomed ? (
                  <ZoomOut className="h-4.5 w-4.5" aria-hidden="true" />
                ) : (
                  <ZoomIn className="h-4.5 w-4.5" aria-hidden="true" />
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAutoScrolling((v) => !v)}
                aria-label={autoScrolling ? "Dừng tự cuộn" : "Tự động cuộn"}
                className={`flex h-11 items-center justify-center rounded-xl border active:scale-95 transition cursor-pointer ${
                  autoScrolling
                    ? "border-rose-500 bg-rose-600 text-white"
                    : "border-zinc-800 bg-zinc-900 text-zinc-200"
                }`}
              >
                {autoScrolling ? (
                  <Pause className="h-4.5 w-4.5" aria-hidden="true" />
                ) : (
                  <Play className="h-4.5 w-4.5" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={quickToggleMode}
              aria-label={isPaged ? "Đổi sang Lướt dọc" : "Đổi sang Bấm từng trang"}
              className="flex h-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition cursor-pointer"
            >
              {isPaged ? (
                <BookOpen className="h-4.5 w-4.5 text-[#ff79c6]" aria-hidden="true" />
              ) : (
                <GalleryVerticalEnd className="h-4.5 w-4.5 text-[#ff79c6]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowChapters(true)}
              aria-label="Mở danh sách tập"
              className="flex h-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition cursor-pointer"
            >
              <List className="h-4.5 w-4.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                const nowFav = toggleFavorite(comic.id);
                showToast(nowFav ? "Đã thêm vào Yêu thích" : "Đã bỏ Yêu thích", 1600);
              }}
              aria-label={isFavorite ? "Bỏ yêu thích" : "Thêm vào yêu thích"}
              className={`flex h-11 items-center justify-center rounded-xl border active:scale-95 transition cursor-pointer ${
                isFavorite
                  ? "border-[#ff79c6]/50 bg-[#ff79c6]/15 text-[#ff79c6]"
                  : "border-zinc-800 bg-zinc-900 text-zinc-200"
              }`}
            >
              <Heart
                className={`h-4.5 w-4.5 ${isFavorite ? "fill-current" : ""}`}
                aria-hidden="true"
              />
            </button>

            {nextChapter ? (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  nextChapter.id
                )}`}
                aria-label="Chương sau"
                className="flex h-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            ) : (
              <span className="flex h-11 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-zinc-700">
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </span>
            )}
          </div>
        </div>

        {/* Desktop Single-Row HUD (>= sm) */}
        <div className="hidden sm:flex mx-auto max-w-4xl items-center gap-2 px-4 pt-2.5 pb-1">
          {prevChapter ? (
            <Link
              href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                prevChapter.id
              )}`}
              aria-label="Chương trước"
              title={`Tập trước: ${prevChapter.name}`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-zinc-700">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </span>
          )}

          {/* Mode-specific left quick button (Prev Page or Auto-Scroll) */}
          {isPaged ? (
            <button
              type="button"
              onClick={() => stepPaged(-1)}
              aria-label="Trang trước"
              className="flex h-10 px-2.5 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 active:scale-95 transition cursor-pointer"
            >
              Trước
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAutoScrolling((v) => !v)}
              aria-label={autoScrolling ? "Dừng tự cuộn" : "Tự động cuộn"}
              title={autoScrolling ? "Dừng tự cuộn" : "Tự động cuộn"}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border active:scale-95 transition cursor-pointer ${
                autoScrolling
                  ? "border-rose-500 bg-rose-600 text-white"
                  : "border-zinc-800 bg-zinc-900 text-zinc-200"
              }`}
            >
              {autoScrolling ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          {/* Scrubber + Page Grid Trigger */}
          <div className="flex flex-1 items-center gap-2 px-1">
            <input
              type="range"
              min={0}
              max={Math.max(0, pages.length - 1)}
              value={currentPage}
              onPointerDown={() => setIsScrubbing(true)}
              onPointerUp={() => setIsScrubbing(false)}
              onPointerCancel={() => setIsScrubbing(false)}
              onBlur={() => setIsScrubbing(false)}
              onChange={(e) => jumpToPage(Number(e.target.value))}
              aria-label="Thanh trượt chuyển trang"
              className="kr-scrubber w-full"
            />
            <button
              type="button"
              onClick={() => setShowPageGrid(true)}
              title="Mở lưới chọn nhanh trang"
              className="relative flex h-8 shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-semibold tabular-nums text-zinc-200 hover:border-zinc-700 cursor-pointer"
            >
              <Grid2x2 className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
              <span>
                {pages.length > 0 ? `${currentPage + 1}/${pages.length}` : "0/0"}
              </span>
              {bookmarkedPages.length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#ff79c6]" />
              )}
            </button>
          </div>

          {/* Mode-specific right quick button (Next Page + Zoom, or Top + Chapters) */}
          {isPaged ? (
            <>
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? "Thu nhỏ trang" : "Phóng to trang"}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border active:scale-95 transition cursor-pointer ${
                  zoomed
                    ? "border-[#ff79c6] bg-[#ff79c6]/20 text-[#ff79c6]"
                    : "border-zinc-800 bg-zinc-900 text-zinc-200"
                }`}
              >
                {zoomed ? (
                  <ZoomOut className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ZoomIn className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => stepPaged(1)}
                aria-label="Trang sau"
                className="flex h-10 px-3 shrink-0 items-center justify-center rounded-xl bg-[#ff79c6] text-xs font-black text-zinc-950 hover:bg-[#ff92d0] active:scale-95 transition cursor-pointer"
              >
                Sau
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => jumpToPage(0)}
              aria-label="Về đầu tập"
              title="Về đầu tập"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition cursor-pointer"
            >
              <ArrowUpToLine className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowChapters(true)}
            aria-label="Mở danh sách tập"
            title="Chọn tập"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition cursor-pointer"
          >
            <List className="h-4.5 w-4.5" aria-hidden="true" />
          </button>

          {nextChapter ? (
            <Link
              href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                nextChapter.id
              )}`}
              aria-label="Chương sau"
              title={`Tập sau: ${nextChapter.name}`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 active:scale-95 transition"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-zinc-700">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
