"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  Circle,
  FolderPlus,
  Layers,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Settings,
  Sparkles,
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
  EMPTY_MY_REACTIONS,
  EMPTY_PROGRESS,
  EMPTY_REACTIONS,
  EMPTY_READ_CHAPS,
  REACTION_EMOJIS,
  loadAllComicMeta,
  loadAllProgress,
  loadFavorites,
  loadMyReactions,
  loadReactions,
  loadReadChapters,
  loadReaderPrefs,
  loadUiTheme,
  markAllChaptersRead,
  resolveComicMeta,
  resolveComicTitle,
  saveReaderPrefs,
  setChapterReadState,
  splitParodies,
  subscribeStorage,
  toggleFavorite,
  toggleReaction,
} from "@/lib/reading-storage";
import { AsciiThemeBackdrop } from "@/components/AsciiThemeBackdrop";
import { MimiComicCard } from "@/components/MimiComicCard";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";
import {
  EMPTY_PACK,
  addToPack,
  loadPack,
  subscribePackQuota,
} from "@/lib/pack-and-quota";

const AlbumPickerModal = dynamic(
  () => import("@/components/AlbumPickerModal").then((m) => m.AlbumPickerModal),
  { ssr: false }
);
const PackBuilderModal = dynamic(
  () => import("@/components/PackBuilderModal").then((m) => m.PackBuilderModal),
  { ssr: false }
);
const SettingsSheet = dynamic(
  () => import("@/components/ReaderDrawers").then((m) => m.SettingsSheet),
  { ssr: false }
);
const TagManagerModal = dynamic(
  () => import("@/components/TagManagerModal").then((m) => m.TagManagerModal),
  { ssr: false }
);

interface ComicDetailClientProps {
  comic: ComicSeries;
  allComics?: ComicSeries[];
}

export function ComicDetailClient({ comic, allComics = [] }: ComicDetailClientProps) {
  const [descending, setDescending] = useState(false);
  const [chapterQuery, setChapterQuery] = useState("");
  const [gridView, setGridView] = useState(comic.chapters.length > 12);
  const [showTagModal, setShowTagModal] = useState(false);
  const [showAlbumModal, setShowAlbumModal] = useState(false);
  const [showPackModal, setShowPackModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAllTags, setShowAllTags] = useState(false);

  const packItems = useSyncExternalStore(
    subscribePackQuota,
    loadPack,
    () => EMPTY_PACK
  );
  const packChapterKeys = useMemo(
    () => new Set(packItems.map((p) => `${p.comicId}::${p.chapterId}`)),
    [packItems]
  );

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
  const reactionsMap = useSyncExternalStore(
    subscribeStorage,
    loadReactions,
    () => EMPTY_REACTIONS
  );
  const myReactionsMap = useSyncExternalStore(
    subscribeStorage,
    loadMyReactions,
    () => EMPTY_MY_REACTIONS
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

  const cMeta = useMemo(() => resolveComicMeta(comic, metaMap), [comic, metaMap]);
  const displayTitle = resolveComicTitle(comic, cMeta);
  const isRenamed = Boolean(cMeta.displayTitle && cMeta.displayTitle !== comic.title);
  const parodies = useMemo(() => splitParodies(cMeta.parody), [cMeta.parody]);

  // Compute tag/parody/character counts across the library for MimiHentai-style "(N)" badges
  const facetCounts = useMemo(() => {
    const tagCounts: Record<string, number> = {};
    const parodyCounts: Record<string, number> = {};
    const charCounts: Record<string, number> = {};
    for (const c of allComics) {
      const m = resolveComicMeta(c, metaMap);
      for (const p of splitParodies(m.parody)) {
        const k = p.toLowerCase();
        parodyCounts[k] = (parodyCounts[k] ?? 0) + 1;
      }
      for (const ch of m.characters) {
        const k = ch.toLowerCase();
        charCounts[k] = (charCounts[k] ?? 0) + 1;
      }
      for (const t of m.tags) {
        const k = t.toLowerCase();
        tagCounts[k] = (tagCounts[k] ?? 0) + 1;
      }
    }
    return { tagCounts, parodyCounts, charCounts };
  }, [allComics, metaMap]);

  // Related comics ("Có thể bạn cũng thích") matching parody, characters, or tags
  const relatedComics = useMemo(() => {
    if (allComics.length <= 1) return [];
    const myParodies = new Set(parodies.map((p) => p.toLowerCase()));
    const myChars = new Set(cMeta.characters.map((ch) => ch.toLowerCase()));
    const myTags = new Set(cMeta.tags.map((t) => t.toLowerCase()));
    return allComics
      .filter((c) => c.id !== comic.id)
      .map((c) => {
        const m = resolveComicMeta(c, metaMap);
        let score = 0;
        for (const p of splitParodies(m.parody)) {
          if (myParodies.has(p.toLowerCase())) score += 5;
        }
        for (const ch of m.characters) {
          if (myChars.has(ch.toLowerCase())) score += 4;
        }
        for (const t of m.tags) {
          if (myTags.has(t.toLowerCase())) score += 2;
        }
        return { comic: c, m, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [allComics, cMeta.characters, cMeta.tags, comic.id, metaMap, parodies]);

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
    ? `Đọc tiếp · ${progress.chapterName} (Trang ${progress.pageIndex + 1})`
    : comic.isOneshot
      ? "Bắt đầu đọc"
      : "Đọc từ đầu";

  const isPaged = prefs.readingMode !== "vertical";

  return (
    <div className="relative min-h-dvh bg-[#09090b] text-zinc-100 pb-12 safe-bottom">
      <AsciiThemeBackdrop theme={uiTheme} />

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 safe-top border-b border-white/5 bg-[#09090b]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link
              href="/"
              aria-label="Quay lại thư viện"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-zinc-200 hover:border-[#ff79c6]/50 hover:text-[#ff79c6] active:scale-95 transition"
            >
              <ArrowLeft className="h-4.5 w-4.5" aria-hidden="true" />
            </Link>
            <h1 className="truncate text-sm sm:text-base font-bold text-white">
              {displayTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              aria-label="Cài đặt đọc truyện"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-zinc-300 hover:border-[#ff79c6]/50 hover:text-[#ff79c6] active:scale-95 cursor-pointer"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => toggleFavorite(comic.id)}
              aria-label={isFavorite ? "Bỏ lưu truyện" : "Lưu truyện"}
              className={`flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold active:scale-95 transition cursor-pointer ${
                isFavorite
                  ? "border-[#ff79c6] bg-[#ff79c6]/20 text-[#ff79c6]"
                  : "border-white/10 bg-zinc-900 text-zinc-200 hover:border-white/25"
              }`}
            >
              <Bookmark
                className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${isFavorite ? "fill-current" : ""}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{isFavorite ? "Đã lưu" : "Lưu truyện"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-4 pt-5 space-y-6">
        {/* MimiHentai Detail Hero Card */}
        <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/60 p-4 sm:p-6 shadow-2xl">
          {comic.coverUrl && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <img
                src={withThumbWidth(comic.coverUrl, 180)}
                alt=""
                decoding="async"
                fetchPriority="low"
                referrerPolicy="no-referrer"
                onError={(e) => handleCdnImageError(e, comic.coverUrl, 180)}
                className="h-full w-full scale-110 object-cover opacity-20 blur-sm"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#09090b]/75 via-[#09090b]/88 to-[#09090b]/96" />
            </div>
          )}

          <div className="relative space-y-4 sm:space-y-0 sm:grid sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-x-6 sm:gap-y-4">
            <div className="flex flex-row items-start gap-3.5 sm:contents">
              <div className="aspect-[3/4] w-28 sm:w-48 sm:row-span-2 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-zinc-900 shadow-2xl">
                {comic.coverUrl ? (
                  <img
                    src={withThumbWidth(comic.coverUrl, 640)}
                    alt={displayTitle}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleCdnImageError(e, comic.coverUrl, 640)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-700">
                    <BookOpen className="h-10 w-10" aria-hidden="true" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2 sm:col-start-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#ff79c6]/20 border border-[#ff79c6]/40 px-2.5 py-0.5 text-[11px] sm:text-xs font-bold text-[#ff79c6]">
                    {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} Chương`}
                  </span>
                  {comic.chapters.length > 0 && (
                    <span className="text-[11px] sm:text-xs font-mono text-zinc-300">
                      Đã đọc {readCount}/{comic.chapters.length} ({totalPct}%)
                    </span>
                  )}
                </div>

                <h2 className="text-lg sm:text-2xl font-black leading-snug text-white">
                  {displayTitle}
                </h2>

                {isRenamed && (
                  <p className="text-[11px] font-mono text-zinc-400 break-words line-clamp-2">
                    Tên gốc: {comic.title}
                  </p>
                )}

                {comic.chapters.length > 0 && totalPct > 0 && (
                  <div className="h-1 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#ff79c6]"
                      style={{ width: `${totalPct}%` }}
                    />
                  </div>
                )}

                {cMeta.summary && (
                  <p className="hidden sm:block text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {cMeta.summary}
                  </p>
                )}
              </div>
            </div>

            <div className="min-w-0 space-y-3.5 sm:col-start-2">
              {cMeta.summary && (
                <p className="sm:hidden text-xs text-zinc-300 leading-relaxed line-clamp-3">
                  {cMeta.summary}
                </p>
              )}

              {/* Parody / Characters / Collapsible Tags */}
              {(parodies.length > 0 || cMeta.characters.length > 0 || cMeta.tags.length > 0) && (
                <div className="space-y-2 text-xs">
                  {parodies.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 mr-1">
                        <Tv className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                        Parody:
                      </span>
                      {parodies.map((pName) => {
                        const cnt = facetCounts.parodyCounts[pName.toLowerCase()];
                        return (
                          <Link
                            key={pName}
                            href={`/?tag=${encodeURIComponent(`parody:${pName}`)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#ff79c6]/35 bg-[#ff79c6]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#ff79c6] hover:bg-[#ff79c6]/25 transition"
                          >
                            <span>{pName}</span>
                            {cnt ? <span className="font-mono text-[10px] opacity-75">{cnt}</span> : null}
                          </Link>
                        );
                      })}
                    </div>
                  )}

                  {cMeta.characters.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 mr-1">
                        <User className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                        Nhân vật:
                      </span>
                      {cMeta.characters.map((chName) => {
                        const cnt = facetCounts.charCounts[chName.toLowerCase()];
                        return (
                          <Link
                            key={chName}
                            href={`/?tag=${encodeURIComponent(`char:${chName}`)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200 hover:border-cyan-400 transition"
                          >
                            <span>{chName}</span>
                            {cnt ? <span className="font-mono text-[10px] opacity-75">{cnt}</span> : null}
                          </Link>
                        );
                      })}
                    </div>
                  )}

                  {cMeta.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 mr-1">
                        <Tag className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                        Thể loại:
                      </span>
                      {(showAllTags ? cMeta.tags : cMeta.tags.slice(0, 8)).map((t) => {
                        const cnt = facetCounts.tagCounts[t.toLowerCase()];
                        return (
                          <Link
                            key={t}
                            href={`/?tag=${encodeURIComponent(`tag:${t}`)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:border-[#ff79c6]/50 hover:text-[#ff79c6] transition"
                          >
                            <span>{t}</span>
                            {cnt ? (
                              <span className="font-mono text-[10px] text-zinc-400">{cnt}</span>
                            ) : null}
                          </Link>
                        );
                      })}
                      {cMeta.tags.length > 8 && (
                        <button
                          type="button"
                          onClick={() => setShowAllTags((v) => !v)}
                          className="inline-flex items-center rounded-lg border border-white/10 bg-zinc-900 px-2 py-0.5 text-[11px] font-bold text-[#ff79c6] hover:border-[#ff79c6]/40 cursor-pointer"
                        >
                          {showAllTags ? "Thu gọn" : `+${cMeta.tags.length - 8} tag`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons Row (Bắt đầu đọc + Lưu + Album + Chế độ đọc + AI Tag) */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                  {primaryChapterId && (
                    <Link
                      href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                        primaryChapterId
                      )}`}
                      className="flex h-12 sm:h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#ff79c6] px-6 text-sm font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/20 hover:bg-[#ff92d0] active:scale-[0.98] transition"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span>{primaryLabel}</span>
                    </Link>
                  )}

                  <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPackModal(true)}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-[#ff79c6]/40 bg-[#ff79c6]/15 px-2.5 sm:px-4 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6]/25 active:scale-95 transition cursor-pointer"
                    >
                      <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Pack{packItems.length > 0 ? ` (${packItems.length})` : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAlbumModal(true)}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/90 px-2.5 sm:px-4 text-xs font-bold text-white hover:border-[#ff79c6]/50 active:scale-95 transition cursor-pointer"
                    >
                      <FolderPlus className="h-4 w-4 shrink-0 text-[#ff79c6]" aria-hidden="true" />
                      <span className="truncate">Album</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowTagModal(true)}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/90 px-2.5 sm:px-4 text-xs font-bold text-zinc-200 hover:border-[#ff79c6]/50 active:scale-95 transition cursor-pointer"
                    >
                      <Wand2 className="h-4 w-4 shrink-0 text-[#ff79c6]" aria-hidden="true" />
                      <span className="truncate">AI Tag</span>
                    </button>
                  </div>
                </div>

                {/* Reading mode toggle & Mimi Reaction Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => saveReaderPrefs({ ...prefs, readingMode: "vertical" })}
                      className={`h-9 rounded-full px-3.5 text-xs font-semibold active:scale-95 transition cursor-pointer ${
                        !isPaged
                          ? "bg-[#ff79c6]/20 border border-[#ff79c6]/50 text-[#ff79c6]"
                          : "border border-white/10 bg-zinc-900/80 text-zinc-300"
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
                      className={`h-9 rounded-full px-3.5 text-xs font-semibold active:scale-95 transition cursor-pointer ${
                        isPaged
                          ? "bg-[#ff79c6]/20 border border-[#ff79c6]/50 text-[#ff79c6]"
                          : "border border-white/10 bg-zinc-900/80 text-zinc-300"
                      }`}
                    >
                      Bấm sang trang
                    </button>
                  </div>

                  {/* Emoji Reactions like MimiHentai */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REACTION_EMOJIS.map((emoji) => {
                      const cnt = reactionsMap[comic.id]?.[emoji] ?? 0;
                      const active = (myReactionsMap[comic.id] ?? []).includes(emoji);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => toggleReaction(comic.id, emoji)}
                          className={`flex h-9 items-center gap-1 rounded-full border px-3 text-xs font-bold active:scale-95 transition cursor-pointer ${
                            active
                              ? "border-[#ff79c6] bg-[#ff79c6]/20 text-white"
                              : "border-white/10 bg-zinc-900/70 text-zinc-300 hover:border-white/25"
                          }`}
                        >
                          <span className="rx-emoji">{emoji}</span>
                          {cnt > 0 && <span className="font-mono text-[11px]">{cnt}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Chapter List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black uppercase tracking-tight text-white">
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
                  className="flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:border-white/20 active:scale-95 cursor-pointer"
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
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-zinc-200 hover:border-[#ff79c6]/40 active:scale-95 cursor-pointer"
                >
                  {gridView ? (
                    <List className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                  ) : (
                    <LayoutGrid className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                  )}
                </button>
              )}
              {comic.chapters.length > 1 && (
                <button
                  type="button"
                  onClick={() => setDescending((prev) => !prev)}
                  className="flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:border-[#ff79c6]/40 active:scale-95 cursor-pointer"
                >
                  <ArrowUpDown className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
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
                className="h-11 w-full rounded-xl border border-white/10 bg-zinc-900 pl-10 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
              />
            </div>
          )}

          {orderedChapters.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-zinc-900/50 py-8 text-center text-xs text-zinc-400">
              Không có chương nào khớp từ khóa
            </div>
          ) : gridView ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {orderedChapters.map((ch) => {
                const isRead = readIds.has(ch.id);
                const isCurrent = progress?.chapterId === ch.id;
                return (
                  <Link
                    key={ch.id}
                    href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                      ch.id
                    )}`}
                    className={`flex min-h-[46px] items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-95 ${
                      isCurrent
                        ? "border-[#ff79c6] bg-[#ff79c6]/20 text-white"
                        : isRead
                          ? "border-white/5 bg-zinc-900/40 text-zinc-400"
                          : "border-white/10 bg-zinc-900/80 text-zinc-100 hover:border-[#ff79c6]/40"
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
            <div className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/60">
              {orderedChapters.map((ch) => {
                const isRead = readIds.has(ch.id);
                const isCurrent = progress?.chapterId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`relative flex min-h-[52px] items-center justify-between gap-2 pr-2 ${
                      isCurrent ? "bg-[#ff79c6]/10" : ""
                    }`}
                  >
                    <Link
                      href={`/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                        ch.id
                      )}`}
                      className="flex min-w-0 flex-1 items-center py-3 pl-4 hover:bg-white/5 transition"
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm ${
                            isCurrent
                              ? "text-[#ff79c6] font-bold"
                              : isRead
                                ? "text-zinc-400 font-medium"
                                : "text-zinc-100 font-medium"
                          }`}
                        >
                          {ch.name}
                        </p>
                        {isCurrent && progress && (
                          <p className="text-[11px] font-mono text-zinc-300 mt-0.5">
                            Đang đọc trang {progress.pageIndex + 1}/{progress.totalPages}
                          </p>
                        )}
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() =>
                        addToPack({
                          comicId: comic.id,
                          comicTitle: displayTitle,
                          coverUrl: comic.coverUrl,
                          chapterId: ch.id,
                          chapterName: ch.name,
                        })
                      }
                      disabled={packChapterKeys.has(`${comic.id}::${ch.id}`)}
                      title={
                        packChapterKeys.has(`${comic.id}::${ch.id}`)
                          ? "Đã có trong Pack"
                          : "Thêm chương này vào Pack đọc"
                      }
                      className={`flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${
                        packChapterKeys.has(`${comic.id}::${ch.id}`)
                          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300 cursor-default"
                          : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-[#ff79c6]/50 hover:text-[#ff79c6] cursor-pointer"
                      }`}
                    >
                      {packChapterKeys.has(`${comic.id}::${ch.id}`) ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Đã thêm</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>Pack</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setChapterReadState(comic.id, ch.id, !isRead)}
                      aria-label={isRead ? "Đánh dấu chưa đọc" : "Đánh dấu đã đọc"}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-white/10 cursor-pointer"
                    >
                      {isRead ? (
                        <CheckCircle2
                          className="h-4.5 w-4.5 text-emerald-500/90"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle className="h-4 w-4 text-zinc-600" aria-hidden="true" />
                      )}
                    </button>
                    {isCurrent && progress && progress.totalPages > 0 && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
                        <div
                          className="h-full bg-[#ff79c6]"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(((progress.pageIndex + 1) / progress.totalPages) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Related Recommendations ("Có thể bạn cũng thích") */}
        {relatedComics.length > 0 && (
          <section className="space-y-3 pt-2">
            <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-tight text-white">
              <Sparkles className="h-4.5 w-4.5 text-[#ff79c6]" aria-hidden="true" />
              <span>Có thể bạn cũng thích</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 sm:gap-3.5">
              {relatedComics.map(({ comic: rc, m }) => (
                <MimiComicCard
                  key={rc.id}
                  comic={rc}
                  meta={m}
                  progress={allProgress[rc.id]}
                  isFavorite={Boolean(favorites[rc.id])}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      {showTagModal && (
        <TagManagerModal
          comics={[comic]}
          metaMap={metaMap}
          initialComic={comic}
          onClose={() => setShowTagModal(false)}
        />
      )}

      {showAlbumModal && (
        <AlbumPickerModal comic={comic} onClose={() => setShowAlbumModal(false)} />
      )}

      {showPackModal && (
        <PackBuilderModal
          comics={allComics.length > 0 ? allComics : [comic]}
          resolvedMetaById={Object.fromEntries(
            (allComics.length > 0 ? allComics : [comic]).map((c) => [
              c.id,
              resolveComicMeta(c, metaMap),
            ])
          )}
          initialComic={comic}
          onClose={() => setShowPackModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsSheet
          prefs={prefs}
          onChange={(next) => saveReaderPrefs(next)}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </div>
  );
}
