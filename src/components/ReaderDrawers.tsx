"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  GalleryVerticalEnd,
  Search,
  Sun,
  X,
} from "lucide-react";
import type { ComicChapter, ComicPage, ComicSeries } from "@/types/comic";
import type { ReaderPrefs, ReadingMode } from "@/lib/reading-storage";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";

interface ChapterDrawerProps {
  comic: ComicSeries;
  currentChapter: ComicChapter;
  prevChapter: ComicChapter | null;
  nextChapter: ComicChapter | null;
  readChapterIds: Set<string>;
  currentPage: number;
  totalPages: number;
  onClose: () => void;
}

export function ChapterDrawer({
  comic,
  currentChapter,
  prevChapter,
  nextChapter,
  readChapterIds,
  currentPage,
  totalPages,
  onClose,
}: ChapterDrawerProps) {
  const [query, setQuery] = useState("");
  const [descending, setDescending] = useState(false);
  const activeChapterRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      activeChapterRef.current?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const visibleChapters = useMemo(() => {
    const base = descending ? [...comic.chapters].reverse() : comic.chapters;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((ch) => ch.name.toLowerCase().includes(q));
  }, [comic.chapters, descending, query]);

  const currentIdx = comic.chapters.findIndex((c) => c.id === currentChapter.id);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Chọn tập truyện"
        className="flex max-h-[82dvh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#0d0f16]/95 backdrop-blur-2xl shadow-2xl safe-bottom overflow-hidden"
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 sm:px-5 py-3.5 sm:py-4">
          <div className="min-w-0">
            <p className="truncate text-xs text-zinc-400">{comic.title}</p>
            <h2 className="text-sm font-bold text-white">
              Chọn tập ({currentIdx >= 0 ? `${currentIdx + 1}/` : ""}
              {comic.chapters.length})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {comic.chapters.length > 1 && (
              <button
                type="button"
                onClick={() => setDescending((v) => !v)}
                className="flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                <span>{descending ? "Mới nhất" : "Từ đầu"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng danh sách tập"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {(prevChapter || nextChapter) && (
          <div className="grid grid-cols-2 gap-2 border-b border-zinc-800/60 bg-zinc-950/60 px-4 py-2.5">
            {prevChapter ? (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  prevChapter.id
                )}`}
                onClick={onClose}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:border-zinc-700"
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{prevChapter.name}</span>
              </Link>
            ) : (
              <span className="flex h-10 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-xs text-zinc-600">
                Đây là tập đầu
              </span>
            )}
            {nextChapter ? (
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  nextChapter.id
                )}`}
                onClick={onClose}
                className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <span className="truncate">{nextChapter.name}</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              <span className="flex h-10 items-center justify-center rounded-xl border border-zinc-900 bg-zinc-950 text-xs text-zinc-600">
                Tập mới nhất
              </span>
            )}
          </div>
        )}

        {comic.chapters.length > 6 && (
          <div className="border-b border-zinc-800/60 px-4 py-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm nhanh tập / chương..."
                className="h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/60">
          {visibleChapters.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              Không tìm thấy tập nào khớp &ldquo;{query}&rdquo;
            </div>
          ) : (
            visibleChapters.map((ch) => {
              const isCurrent = ch.id === currentChapter.id;
              const isRead = readChapterIds.has(ch.id);
              return (
                <Link
                  key={ch.id}
                  ref={isCurrent ? activeChapterRef : null}
                  href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                    ch.id
                  )}`}
                  onClick={onClose}
                  className={`flex min-h-[54px] items-center justify-between gap-3 px-5 py-3 transition ${
                    isCurrent
                      ? "bg-rose-600/18 text-rose-200"
                      : "hover:bg-white/5 active:bg-white/10"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p
                        className={`truncate text-sm ${
                          isCurrent
                            ? "font-bold text-rose-300"
                            : isRead
                              ? "font-medium text-zinc-400"
                              : "font-medium text-zinc-100"
                        }`}
                      >
                        {ch.name}
                      </p>
                      {isCurrent && (
                        <span className="shrink-0 rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                          Đang đọc
                        </span>
                      )}
                    </div>
                    {isCurrent && totalPages > 0 && (
                      <p className="mt-0.5 text-[11px] text-rose-300/75">
                        Trang {currentPage + 1} / {totalPages}
                      </p>
                    )}
                  </div>
                  {isRead && !isCurrent && (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-500/80"
                      aria-label="Đã đọc"
                    />
                  )}
                </Link>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface PageGridDrawerProps {
  pages: ComicPage[];
  currentPage: number;
  onSelectPage: (idx: number) => void;
  onClose: () => void;
}

export function PageGridDrawer({
  pages,
  currentPage,
  onSelectPage,
  onClose,
}: PageGridDrawerProps) {
  const activePageRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      activePageRef.current?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Chọn nhanh trang"
        className="flex max-h-[82dvh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#0d0f16]/95 backdrop-blur-2xl shadow-2xl safe-bottom overflow-hidden"
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 sm:px-5 py-3.5 sm:py-4">
          <h2 className="text-sm font-bold text-white">
            Chọn nhanh trang (<span className="font-mono tabular-nums">{currentPage + 1}/{pages.length}</span>)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lưới trang"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 overflow-y-auto p-4">
          {pages.map((page, idx) => {
            const active = idx === currentPage;
            return (
              <button
                key={page.id}
                ref={active ? activePageRef : null}
                type="button"
                onClick={() => {
                  onSelectPage(idx);
                  onClose();
                }}
                className={`group relative aspect-[3/4] overflow-hidden rounded-xl border kr-skeleton transition cursor-pointer active:scale-95 ${
                  active
                    ? "border-rose-500 ring-2 ring-rose-500/50"
                    : "border-white/10 hover:border-white/30"
                }`}
              >
                <img
                  src={withThumbWidth(page.url, 260)}
                  alt={`Trang ${idx + 1}`}
                  loading="lazy"
                  decoding="async"
                  fetchPriority="low"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleCdnImageError(e, page.url, 260)}
                  className="h-full w-full object-cover"
                />
                <span
                  className={`absolute bottom-1.5 right-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                    active
                      ? "bg-rose-600 text-white"
                      : "bg-black/75 text-zinc-200"
                  }`}
                >
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface SettingsSheetProps {
  prefs: ReaderPrefs;
  onChange: (next: ReaderPrefs) => void;
  onClose: () => void;
}

export function SettingsSheet({ prefs, onChange, onClose }: SettingsSheetProps) {
  const isPaged = prefs.readingMode !== "vertical";

  const modeOptions: Array<{
    value: ReadingMode;
    label: string;
    sub: string;
    icon: "vertical" | "ltr" | "rtl";
  }> = [
    {
      value: "vertical",
      label: "Lướt dọc",
      sub: "Cuộn liên tục",
      icon: "vertical",
    },
    {
      value: "paged-ltr",
      label: "Bấm (Trái → Phải)",
      sub: "Chạm phải để tiến",
      icon: "ltr",
    },
    {
      value: "paged-rtl",
      label: "Manga (Phải → Trái)",
      sub: "Chạm trái để tiến",
      icon: "rtl",
    },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Cài đặt đọc truyện"
        className="w-full max-w-xl max-h-[85dvh] overflow-y-auto safe-bottom rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-[#121217]/98 px-4 sm:px-5 pb-5 pt-3 sm:pt-5 shadow-2xl"
      >
        <div className="flex justify-center pb-2 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Cài đặt đọc truyện</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cài đặt"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Reading mode */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-400">Chế độ đọc</p>
            <div className="grid grid-cols-3 gap-2">
              {modeOptions.map((opt) => {
                const active = prefs.readingMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ ...prefs, readingMode: opt.value })}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-center transition cursor-pointer ${
                      active
                        ? "border-[#ff79c6] bg-[#ff79c6]/15 text-white"
                        : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    {opt.icon === "vertical" ? (
                      <GalleryVerticalEnd className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                    ) : opt.icon === "ltr" ? (
                      <BookOpen className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                    ) : (
                      <Columns2 className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                    )}
                    <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                    <span className="text-[10px] text-zinc-400">{opt.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode-specific layout options */}
          {isPaged ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-400">Vừa khung hình (Chế độ bấm)</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "screen", label: "Vừa màn hình (1 trang gọn)" },
                    { value: "width", label: "Vừa chiều ngang (ảnh dài)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ ...prefs, pageFit: opt.value })}
                    className={`h-11 rounded-xl px-2 text-xs font-semibold transition cursor-pointer ${
                      prefs.pageFit === opt.value
                        ? "bg-rose-600 text-white"
                        : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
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
                      onClick={() => onChange({ ...prefs, pageGap: opt.value })}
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
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: "full", label: "Tràn viền (100%)" },
                      { value: "padded", label: "Có lề nhẹ" },
                      { value: "compact", label: "Thu gọn (PC)" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChange({ ...prefs, widthMode: opt.value })}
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

              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">Tốc độ tự động cuộn</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: 1, label: "Chậm (1x)" },
                      { value: 2, label: "Vừa (2x)" },
                      { value: 3, label: "Nhanh (3x)" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChange({ ...prefs, autoScrollSpeed: opt.value })}
                      className={`h-10 rounded-xl text-xs font-semibold transition cursor-pointer ${
                        prefs.autoScrollSpeed === opt.value
                          ? "bg-rose-600 text-white"
                          : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Eye-comfort Night Brightness */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
              <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Độ sáng dịu mắt</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {([100, 85, 70, 55] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onChange({ ...prefs, brightness: lvl })}
                  className={`h-10 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    prefs.brightness === lvl
                      ? "bg-rose-600 text-white"
                      : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                  }`}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          </div>

          {/* Warm Amber Eye-Comfort Filter */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
              <Eye className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
              <span>Lọc ánh sáng xanh (Tông ấm ban đêm)</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: 0, label: "Tắt (Chuẩn)" },
                  { value: 15, label: "Ấm nhẹ (15%)" },
                  { value: 30, label: "Ấm sâu (30%)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChange({ ...prefs, warmTint: opt.value })}
                  className={`h-10 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    prefs.warmTint === opt.value
                      ? "bg-amber-600 text-white"
                      : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Reader Background Color (MimiHentai style) */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-400">Màu nền khi đọc</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: "black", label: "Đen thuần (#000)" },
                  { value: "zinc", label: "Zinc Tối" },
                  { value: "sepia", label: "Sepia dịu mắt" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChange({ ...prefs, readerBg: opt.value })}
                  className={`h-10 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    (prefs.readerBg ?? "black") === opt.value
                      ? "bg-[#ff79c6] text-zinc-950 font-bold"
                      : "border border-zinc-800 bg-zinc-900 text-zinc-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Floating Corner Page Badge Toggle */}
          <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-zinc-200">
                Hiện số trang ở góc khi ẩn thanh
              </p>
              <p className="text-[11px] text-zinc-500">
                Giúp theo dõi tiến độ mà không che nội dung
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.showPageBadge}
              onClick={() =>
                onChange({ ...prefs, showPageBadge: !prefs.showPageBadge })
              }
              className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
                prefs.showPageBadge ? "bg-[#ff79c6]" : "bg-zinc-700"
              }`}
            >
              <span
                className={`block h-5 w-5 translate-y-0.5 rounded-full bg-white transition ${
                  prefs.showPageBadge ? "translate-x-5.5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          {/* Desktop Keyboard Hints */}
          <p className="hidden sm:block text-[11px] text-zinc-500 leading-relaxed">
            Phím tắt: <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">←/→</kbd> chuyển trang •{" "}
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">C</kbd> chọn tập •{" "}
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">G</kbd> lưới trang •{" "}
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">M</kbd> lướt/bấm •{" "}
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">F</kbd> toàn màn hình
          </p>
        </div>
      </div>
    </div>
  );
}
