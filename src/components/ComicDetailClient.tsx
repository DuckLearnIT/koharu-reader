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
  LayoutGrid,
  List,
  Play,
  Search,
  Tag,
  Tv,
  User,
  Wand2,
} from "lucide-react";
import type { ComicSeries } from "@/types/comic";
import {
  DEFAULT_PREFS,
  DEFAULT_UI_THEME,
  EMPTY_COMIC_META,
  EMPTY_FAVORITES,
  EMPTY_PROGRESS,
  EMPTY_READ_CHAPS,
  loadAllComicMeta,
  loadAllProgress,
  loadFavorites,
  loadReadChapters,
  loadReaderPrefs,
  loadUiTheme,
  splitParodies,
  markAllChaptersRead,
  resolveComicMeta,
  saveReaderPrefs,
  setChapterReadState,
  subscribeStorage,
  toggleFavorite,
} from "@/lib/reading-storage";
import { AsciiThemeBackdrop } from "@/components/AsciiThemeBackdrop";
import { TagManagerModal } from "@/components/TagManagerModal";

interface ComicDetailClientProps {
  comic: ComicSeries;
}

export function ComicDetailClient({ comic }: ComicDetailClientProps) {
  const [descending, setDescending] = useState(false);
  const [chapterQuery, setChapterQuery] = useState("");
  const [gridView, setGridView] = useState(comic.chapters.length > 16);
  const [showTagModal, setShowTagModal] = useState(false);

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
  const metaMap = useSyncExternalStore(
    subscribeStorage,
    loadAllComicMeta,
    () => EMPTY_COMIC_META
  );
  const prefs = useSyncExternalStore(
    subscribeStorage,
    loadReaderPrefs,
    () => DEFAULT_PREFS
  );
  const uiTheme = useSyncExternalStore(
    subscribeStorage,
    loadUiTheme,
    () => DEFAULT_UI_THEME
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
  const totalPct =
    comic.chapters.length > 0
      ? Math.round((readCount / comic.chapters.length) * 100)
      : 0;

  const primaryChapterId = progress?.chapterId ?? comic.chapters[0]?.id;
  const primaryLabel = progress
    ? `Đọc tiếp • ${progress.chapterName} (Trang ${progress.pageIndex + 1})`
    : comic.isOneshot
      ? "Đọc ngay"
      : "Đọc từ đầu";

  const isPaged = prefs.readingMode !== "vertical";
  const accentBtn =
    uiTheme === "lagoon-ascii"
      ? "bg-cyan-500 text-slate-950 shadow-cyan-950/60 hover:bg-cyan-400"
      : "bg-rose-600 text-white shadow-rose-950/60 hover:bg-rose-500";
  const accentText =
    uiTheme === "lagoon-ascii" ? "text-cyan-400" : "text-rose-400";
  const accentBar =
    uiTheme === "lagoon-ascii" ? "bg-cyan-400" : "bg-rose-500";
  const glassCard =
    uiTheme === "obsidian"
      ? "bg-[#111118]/85 border-white/10"
      : "bg-[#0a1118]/78 border-white/15 backdrop-blur-xl";

  return (
    <div className="relative min-h-dvh text-zinc-100 pb-12 safe-bottom">
      <AsciiThemeBackdrop theme={uiTheme} />

      {/* Top Glass Header */}
      <header className="sticky top-0 z-30 safe-top border-b border-white/10 bg-[#090b10]/78 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 pb-3 pt-1">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              aria-label="Quay lại thư viện"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/80 text-zinc-200 hover:border-white/25 active:scale-95 transition"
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
                ? "border-rose-500/45 bg-rose-500/20 text-rose-400"
                : "border-white/10 bg-zinc-900/80 text-zinc-300 hover:border-white/25"
            }`}
          >
            <Heart
              className={`h-5 w-5 ${isFavorite ? "fill-current" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-4 pt-5 space-y-6">
        {/* Blurred Backdrop Hero Panel */}
        <section
          className={`relative overflow-hidden rounded-3xl border p-4 sm:p-5 shadow-2xl ${glassCard}`}
        >
          {comic.coverUrl && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <img
                src={comic.coverUrl}
                alt=""
                decoding="async"
                className="h-full w-full scale-110 object-cover opacity-20"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#090b10]/75 via-[#090b10]/88 to-[#090b10]/96" />
            </div>
          )}

          <div className="relative flex gap-4">
            <div className="aspect-[3/4] w-28 sm:w-36 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 shadow-xl">
              {comic.coverUrl ? (
                <img
                  src={comic.coverUrl}
                  alt={comic.title}
                  decoding="async"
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
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      uiTheme === "lagoon-ascii"
                        ? "border-cyan-400/35 bg-cyan-500/15 text-cyan-200"
                        : "border-rose-500/35 bg-rose-500/15 text-rose-200"
                    }`}
                  >
                    {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} Chương`}
                  </span>
                  {comic.chapters.length > 0 && (
                    <span className="text-xs font-mono tabular-nums text-zinc-300">
                      Đã đọc {readCount}/{comic.chapters.length} ({totalPct}%)
                    </span>
                  )}
                </div>

                <h2 className="text-lg sm:text-xl font-bold leading-snug text-white">
                  {comic.title}
                </h2>

                {comic.chapters.length > 1 && (
                  <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full rounded-full ${accentBar}`}
                      style={{ width: `${totalPct}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Preferred Reading Mode Quick Switch + AI Tag */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    saveReaderPrefs({ ...prefs, readingMode: "vertical" })
                  }
                  className={`h-9 rounded-xl px-3 text-xs font-semibold transition cursor-pointer ${
                    !isPaged
                      ? accentBtn
                      : "border border-white/10 bg-black/35 text-zinc-300 hover:border-white/25"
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
                  className={`h-9 rounded-xl px-3 text-xs font-semibold transition cursor-pointer ${
                    isPaged
                      ? accentBtn
                      : "border border-white/10 bg-black/35 text-zinc-300 hover:border-white/25"
                  }`}
                >
                  Bấm sang trang
                </button>
                <button
                  type="button"
                  onClick={() => setShowTagModal(true)}
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3 text-xs font-semibold text-violet-200 hover:border-violet-400 cursor-pointer"
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Tag</span>
                </button>
              </div>
            </div>
          </div>

          {/* Doujinshi-style Parody / Character / Tags rows */}
          {(() => {
            const cMeta = resolveComicMeta(comic, metaMap);
            const hasAny = Boolean(
              cMeta.parody ||
                cMeta.characters.length > 0 ||
                cMeta.tags.length > 0 ||
                cMeta.summary
            );
            if (!hasAny) return null;
            return (
              <div className="relative mt-4 space-y-2 border-t border-white/10 pt-3.5 text-xs">
                {cMeta.summary && (
                  <p className="text-zinc-300 leading-relaxed">{cMeta.summary}</p>
                )}
                {splitParodies(cMeta.parody).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 mr-1">
                      <Tv className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                      Parody:
                    </span>
                    {splitParodies(cMeta.parody).map((pName) => (
                      <Link
                        key={pName}
                        href={`/?tag=${encodeURIComponent(`parody:${pName}`)}`}
                        className="rounded-lg border border-violet-500/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200 hover:border-violet-400 transition"
                      >
                        {pName}
                      </Link>
                    ))}
                  </div>
                )}
                {cMeta.characters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 mr-1">
                      <User className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                      Nhân vật:
                    </span>
                    {cMeta.characters.map((chName) => (
                      <Link
                        key={chName}
                        href={`/?tag=${encodeURIComponent(`char:${chName}`)}`}
                        className="rounded-lg border border-cyan-500/35 bg-cyan-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200 hover:border-cyan-400 transition"
                      >
                        {chName}
                      </Link>
                    ))}
                  </div>
                )}
                {cMeta.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 mr-1">
                      <Tag className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                      Tags:
                    </span>
                    {cMeta.tags.map((t) => (
                      <Link
                        key={t}
                        href={`/?tag=${encodeURIComponent(`tag:${t}`)}`}
                        className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-zinc-300 hover:border-white/25 transition"
                      >
                        {t}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {primaryChapterId && (
            <div className="relative mt-4">
              <Link
                href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                  primaryChapterId
                )}`}
                className={`flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold shadow-xl active:scale-[0.98] transition ${accentBtn}`}
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span className="truncate">{primaryLabel}</span>
              </Link>
            </div>
          )}
        </section>

        {/* Chapter List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-200">
              Danh sách chương ({comic.chapters.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {comic.chapters.length > 1 && readCount < comic.chapters.length && (
                <button
                  type="button"
                  onClick={() =>
                    markAllChaptersRead(
                      comic.id,
                      comic.chapters.map((c) => c.id)
                    )
                  }
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/80 px-3 text-xs font-medium text-zinc-200 hover:border-white/20 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Đánh dấu đã đọc</span>
                </button>
              )}
              {comic.chapters.length > 3 && (
                <button
                  type="button"
                  onClick={() => setGridView((v) => !v)}
                  aria-label={gridView ? "Chuyển sang danh sách" : "Chuyển sang ô lưới"}
                  title={gridView ? "Xem dạng danh sách" : "Xem dạng lưới gọn"}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/80 text-zinc-200 hover:border-white/20 cursor-pointer"
                >
                  {gridView ? (
                    <List className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
                  ) : (
                    <LayoutGrid className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
                  )}
                </button>
              )}
              {comic.chapters.length > 1 && (
                <button
                  type="button"
                  onClick={() => setDescending((prev) => !prev)}
                  className="flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/80 px-3 text-xs font-medium text-zinc-200 hover:border-white/20 cursor-pointer"
                >
                  <ArrowUpDown className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
                  <span>{descending ? "Mới nhất trước" : "Từ đầu"}</span>
                </button>
              )}
            </div>
          </div>

          {comic.chapters.length > 8 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={chapterQuery}
                onChange={(e) => setChapterQuery(e.target.value)}
                placeholder="Tìm nhanh tập / chương..."
                aria-label="Tìm nhanh tập hoặc chương"
                className="h-11 w-full rounded-xl border border-white/10 bg-zinc-900/80 pl-10 pr-3 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none backdrop-blur-md"
              />
            </div>
          )}

          {orderedChapters.length === 0 ? (
            <div className={`rounded-2xl border py-8 text-center text-xs text-zinc-400 ${glassCard}`}>
              Không có chương nào khớp từ khóa
            </div>
          ) : gridView ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {orderedChapters.map((ch) => {
                const isRead = readIds.has(ch.id);
                const isCurrent = progress?.chapterId === ch.id;
                return (
                  <Link
                    key={ch.id}
                    href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                      ch.id
                    )}`}
                    className={`flex min-h-[48px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-95 ${
                      isCurrent
                        ? "border-rose-500/60 bg-rose-600/20 text-white"
                        : isRead
                          ? "border-white/5 bg-zinc-900/50 text-zinc-400"
                          : `border-white/10 bg-zinc-900/80 text-zinc-100 hover:border-white/25`
                    }`}
                  >
                    <span className="truncate">{ch.name}</span>
                    {isRead && (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-emerald-500/90"
                        aria-hidden="true"
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className={`divide-y divide-white/10 overflow-hidden rounded-2xl border backdrop-blur-xl ${glassCard}`}>
              {orderedChapters.map((ch) => {
                const isRead = readIds.has(ch.id);
                const isCurrent = progress?.chapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`flex min-h-[54px] items-center justify-between gap-2 pr-2 ${
                      isCurrent ? "bg-rose-500/10" : ""
                    }`}
                  >
                    <Link
                      href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                        ch.id
                      )}`}
                      className="flex min-w-0 flex-1 items-center py-3 pl-4 active:bg-white/5 transition"
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm ${
                            isCurrent
                              ? `${accentText} font-semibold`
                              : isRead
                                ? "text-zinc-400 font-medium"
                                : "text-zinc-100 font-medium"
                          }`}
                        >
                          {ch.name}
                        </p>
                        {isCurrent && progress && (
                          <p className="text-[11px] font-mono tabular-nums text-zinc-300 mt-0.5">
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
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-white/10 cursor-pointer"
                    >
                      {isRead ? (
                        <CheckCircle2
                          className="h-4.5 w-4.5 text-emerald-500/90"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="h-4 w-4 text-zinc-600"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {showTagModal && (
        <TagManagerModal
          comics={[comic]}
          metaMap={metaMap}
          initialComic={comic}
          onClose={() => setShowTagModal(false)}
        />
      )}
    </div>
  );
}
