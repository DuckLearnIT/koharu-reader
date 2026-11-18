"use client";

import { useDeferredValue, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  Clock,
  Dices,
  FolderSync,
  Heart,
  Palette,
  Play,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
  Tv,
  User,
  Wand2,
  X,
} from "lucide-react";
import type { ComicSeries, DriveDiagnostic } from "@/types/comic";
import {
  DEFAULT_UI_THEME,
  EMPTY_COMIC_META,
  EMPTY_FAVORITES,
  EMPTY_PROGRESS,
  EMPTY_READ_CHAPS,
  loadAllComicMeta,
  loadAllProgress,
  loadFavorites,
  loadReadChapters,
  splitParodies,
  loadUiTheme,
  removeReadingProgress,
  resolveComicMeta,
  saveUiTheme,
  subscribeStorage,
  toggleFavorite,
  type UiTheme,
} from "@/lib/reading-storage";
import { AsciiThemeBackdrop } from "@/components/AsciiThemeBackdrop";
import { CharacterWheelModal } from "@/components/CharacterWheelModal";
import { TagManagerModal } from "@/components/TagManagerModal";

interface LibraryViewProps {
  comics: ComicSeries[];
  isDemo: boolean;
  diagnostic?: DriveDiagnostic;
  initialTag?: string;
}

type FilterMode = "all" | "unread" | "favorites" | "reading" | "oneshot" | "series";
type SortMode = "name" | "updated" | "lastRead";
interface ActiveTagFilter {
  kind: "char" | "parody" | "tag";
  value: string;
}

function parseInitialTag(raw?: string): ActiveTagFilter | null {
  if (!raw) return null;
  const idx = raw.indexOf(":");
  if (idx <= 0) return null;
  const k = raw.slice(0, idx);
  const v = raw.slice(idx + 1).trim();
  if (!v) return null;
  if (k === "char" || k === "parody" || k === "tag") {
    return { kind: k, value: v };
  }
  return null;
}

const THEME_ORDER: UiTheme[] = ["obsidian", "lagoon-ascii", "sakura-ascii"];
const THEME_LABELS: Record<UiTheme, string> = {
  obsidian: "Obsidian",
  "lagoon-ascii": "Lagoon ASCII",
  "sakura-ascii": "Sakura ASCII",
};

export function LibraryView({
  comics,
  isDemo,
  diagnostic,
  initialTag,
}: LibraryViewProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [tagFilter, setTagFilter] = useState<ActiveTagFilter | null>(() =>
    parseInitialTag(initialTag)
  );
  const [sortMode, setSortMode] = useState<SortMode>("name");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [liveDiagnostic, setLiveDiagnostic] = useState<DriveDiagnostic | undefined>(diagnostic);
  const [showGuide, setShowGuide] = useState(isDemo);
  const [showWheel, setShowWheel] = useState(false);
  const [showTagManager, setShowTagManager] = useState(false);

  const activeDiag = liveDiagnostic ?? diagnostic;

  const progressMap = useSyncExternalStore(
    subscribeStorage,
    loadAllProgress,
    () => EMPTY_PROGRESS
  );
  const readChaptersMap = useSyncExternalStore(
    subscribeStorage,
    loadReadChapters,
    () => EMPTY_READ_CHAPS
  );
  const favoritesMap = useSyncExternalStore(
    subscribeStorage,
    loadFavorites,
    () => EMPTY_FAVORITES
  );
  const metaMap = useSyncExternalStore(
    subscribeStorage,
    loadAllComicMeta,
    () => EMPTY_COMIC_META
  );
  const uiTheme = useSyncExternalStore(
    subscribeStorage,
    loadUiTheme,
    () => DEFAULT_UI_THEME
  );

  const continueList = useMemo(() => {
    return Object.values(progressMap)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8);
  }, [progressMap]);

  const resolvedMetaById = useMemo(() => {
    const out: Record<string, ReturnType<typeof resolveComicMeta>> = {};
    for (const c of comics) {
      out[c.id] = resolveComicMeta(c, metaMap);
    }
    return out;
  }, [comics, metaMap]);

  const untaggedCount = useMemo(() => {
    return comics.filter((c) => {
      const m = resolvedMetaById[c.id];
      return !m?.parody && (!m?.characters || m.characters.length === 0) && (!m?.tags || m.tags.length === 0);
    }).length;
  }, [comics, resolvedMetaById]);

  const topFacets = useMemo(() => {
    const parodies = new Map<string, { label: string; count: number }>();
    const chars = new Map<string, { label: string; count: number }>();
    for (const c of comics) {
      const m = resolvedMetaById[c.id];
      if (!m) continue;
      for (const p of splitParodies(m.parody)) {
        const key = p.toLowerCase();
        const cur = parodies.get(key) ?? { label: p, count: 0 };
        cur.count += 1;
        parodies.set(key, cur);
      }
      for (const ch of m.characters) {
        const key = ch.toLowerCase();
        const cur = chars.get(key) ?? { label: ch, count: 0 };
        cur.count += 1;
        chars.set(key, cur);
      }
    }
    return {
      parodies: Array.from(parodies.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      characters: Array.from(chars.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 12),
    };
  }, [comics, resolvedMetaById]);

  const filteredComics = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const list = comics.filter((c) => {
      const m = resolvedMetaById[c.id];
      const readSetLen = readChaptersMap[c.id]?.length ?? 0;
      const isStarted = Boolean(progressMap[c.id]) || readSetLen > 0;
      if (filter === "unread" && isStarted) return false;
      if (filter === "favorites" && !favoritesMap[c.id]) return false;
      if (filter === "reading" && !progressMap[c.id]) return false;
      if (filter === "oneshot" && !c.isOneshot) return false;
      if (filter === "series" && c.isOneshot) return false;

      if (tagFilter) {
        const target = tagFilter.value.toLowerCase();
        if (tagFilter.kind === "parody") {
          if (!splitParodies(m?.parody).some((p) => p.toLowerCase() === target)) return false;
        } else if (tagFilter.kind === "char") {
          if (!m?.characters.some((ch) => ch.toLowerCase() === target)) return false;
        } else if (tagFilter.kind === "tag") {
          if (!m?.tags.some((t) => t.toLowerCase() === target)) return false;
        }
      }

      if (q) {
        const hay = [
          c.title,
          m?.parody ?? "",
          ...(m?.characters ?? []),
          ...(m?.tags ?? []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sortMode === "updated") {
      return [...list].sort((a, b) =>
        (b.modifiedTime || "").localeCompare(a.modifiedTime || "")
      );
    }
    if (sortMode === "lastRead") {
      return [...list].sort((a, b) => {
        const ta = progressMap[a.id]?.updatedAt ?? 0;
        const tb = progressMap[b.id]?.updatedAt ?? 0;
        return tb - ta;
      });
    }
    return list;
  }, [
    comics,
    deferredQuery,
    favoritesMap,
    filter,
    progressMap,
    readChaptersMap,
    resolvedMetaById,
    sortMode,
    tagFilter,
  ]);

  function cycleTheme() {
    const idx = THEME_ORDER.indexOf(uiTheme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    saveUiTheme(next);
  }

  function handleRandomPick() {
    const pool = filteredComics.length > 0 ? filteredComics : comics;
    if (pool.length === 0) return;
    const unreadPool = pool.filter(
      (c) => !progressMap[c.id] && (readChaptersMap[c.id]?.length ?? 0) === 0
    );
    const candidates = unreadPool.length > 0 ? unreadPool : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    const saved = progressMap[picked.id];
    const targetChapId = saved?.chapterId ?? picked.chapters[0]?.id;
    if (targetChapId) {
      router.push(
        `/read/${encodeURIComponent(picked.id)}/${encodeURIComponent(targetChapId)}`
      );
    } else {
      router.push(`/comic/${encodeURIComponent(picked.id)}`);
    }
  }

  async function handleSync() {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        count?: number;
        diagnostic?: DriveDiagnostic;
      };
      if (data.diagnostic) {
        setLiveDiagnostic(data.diagnostic);
      }
      router.replace(`/?fresh=${Date.now()}`);
      router.refresh();
      if (data.diagnostic?.error) {
        setSyncMessage("Lỗi kết nối Drive");
      } else {
        setSyncMessage(`Đã đồng bộ (${data.count ?? comics.length} truyện)`);
      }
    } catch {
      setSyncMessage("Không thể đồng bộ lúc này");
    } finally {
      setIsSyncing(false);
      setTimeout(() => setSyncMessage(null), 3500);
    }
  }

  const featured = continueList[0] ?? null;
  const secondaryRecent = continueList.slice(1);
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

      {/* Sticky frosted glass header */}
      <header className="sticky top-0 z-30 safe-top border-b border-white/10 bg-[#090b10]/78 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 pb-3 pt-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                uiTheme === "lagoon-ascii"
                  ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-300"
                  : "bg-rose-600/20 border-rose-500/40 text-rose-400"
              }`}
            >
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-white leading-tight">
                Koharu Reader
              </h1>
              <p className="text-xs text-zinc-400 font-mono">
                {comics.length} bộ • {isDemo ? "Demo" : "Google Drive"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowWheel(true)}
              aria-label="Mở vòng quay chọn nhân vật đọc hôm nay"
              title="Vòng quay Gacha · Hôm nay đọc ai?"
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/12 px-2.5 sm:px-3 text-xs font-semibold text-amber-200 hover:border-amber-400/50 active:scale-95 transition cursor-pointer"
            >
              <Dices className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span className="hidden md:inline">Vòng quay</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTagManager(true)}
              aria-label="Quản lý và quét AI tag nhân vật, parody"
              title="AI Tự Gắn Tag Nhân Vật & Parody"
              className="relative flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/80 px-2.5 sm:px-3 text-xs font-medium text-zinc-200 hover:border-white/25 active:scale-95 transition cursor-pointer"
            >
              <Wand2 className="h-4 w-4 text-violet-400" aria-hidden="true" />
              <span className="hidden md:inline">AI Tag</span>
              {untaggedCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-violet-600 px-1 text-[10px] font-bold text-white">
                  {untaggedCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Đổi giao diện (hiện tại: ${THEME_LABELS[uiTheme]})`}
              title={`Theme: ${THEME_LABELS[uiTheme]} (bấm để đổi)`}
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/80 px-2.5 sm:px-3 text-xs font-medium text-zinc-200 hover:border-white/20 active:scale-95 transition cursor-pointer"
            >
              <Palette className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
              <span className="hidden sm:inline">{THEME_LABELS[uiTheme]}</span>
            </button>

            <button
              type="button"
              onClick={handleSync}
              disabled={isSyncing}
              aria-label="Đồng bộ thư mục Google Drive"
              className="flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-zinc-900/80 px-2.5 sm:px-3 text-xs font-medium text-zinc-200 hover:border-white/20 active:scale-95 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${accentText} ${isSyncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Đồng bộ</span>
            </button>
          </div>
        </div>

        {/* Search & filter pills */}
        <div className="mx-auto max-w-5xl px-4 pb-3 space-y-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên truyện, nhân vật, parody hoặc tag..."
              aria-label="Tìm tên truyện, nhân vật, parody hoặc tag"
              className="h-11 w-full rounded-xl border border-white/10 bg-zinc-900/75 pl-10 pr-11 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none backdrop-blur-md"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "unread", label: "Chưa đọc" },
                { id: "reading", label: "Đang đọc" },
                { id: "favorites", label: "Yêu thích" },
                { id: "oneshot", label: "Oneshot" },
                { id: "series", label: "Nhiều chap" },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? `${accentBtn} shadow-sm`
                      : "bg-zinc-900/80 text-zinc-300 border border-white/10 hover:text-white hover:border-white/20"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() =>
                setSortMode((prev) =>
                  prev === "name"
                    ? "updated"
                    : prev === "updated"
                      ? "lastRead"
                      : "name"
                )
              }
              title="Đổi thứ tự sắp xếp"
              className="ml-auto flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900/80 px-3 text-xs font-medium text-zinc-200 hover:border-white/20 cursor-pointer"
            >
              <ArrowUpDown className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
              <span>
                {sortMode === "name"
                  ? "Tên A-Z"
                  : sortMode === "updated"
                    ? "Mới nhất"
                    : "Vừa đọc"}
              </span>
            </button>
            {syncMessage && (
              <span className="shrink-0 text-xs font-medium text-emerald-400">
                {syncMessage}
              </span>
            )}
          </div>

          {/* Doujinshi-style quick Parody & Character filter strip */}
          {(tagFilter || topFacets.parodies.length > 0 || topFacets.characters.length > 0) && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              {tagFilter && (
                <button
                  type="button"
                  onClick={() => setTagFilter(null)}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  <span>
                    {tagFilter.kind === "parody"
                      ? `Parody: ${tagFilter.value}`
                      : tagFilter.kind === "char"
                        ? `NV: ${tagFilter.value}`
                        : `#${tagFilter.value}`}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}

              {topFacets.parodies.map((p) => {
                const active =
                  tagFilter?.kind === "parody" &&
                  tagFilter.value.toLowerCase() === p.label.toLowerCase();
                return (
                  <button
                    key={`p-${p.label}`}
                    type="button"
                    onClick={() =>
                      setTagFilter(active ? null : { kind: "parody", value: p.label })
                    }
                    className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? "border-violet-400 bg-violet-600/35 text-white"
                        : "border-violet-500/30 bg-violet-500/12 text-violet-200 hover:border-violet-400/60"
                    }`}
                  >
                    <Tv className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{p.label}</span>
                    <span className="text-[10px] opacity-70 font-mono">{p.count}</span>
                  </button>
                );
              })}

              {topFacets.characters.map((ch) => {
                const active =
                  tagFilter?.kind === "char" &&
                  tagFilter.value.toLowerCase() === ch.label.toLowerCase();
                return (
                  <button
                    key={`c-${ch.label}`}
                    type="button"
                    onClick={() =>
                      setTagFilter(active ? null : { kind: "char", value: ch.label })
                    }
                    className={`flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? "border-cyan-400 bg-cyan-500/35 text-white"
                        : "border-cyan-500/30 bg-cyan-500/10 text-cyan-200 hover:border-cyan-400/60"
                    }`}
                  >
                    <User className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{ch.label}</span>
                    <span className="text-[10px] opacity-70 font-mono">{ch.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-4 pt-5 space-y-6">
        {/* Demo Drive Setup Callout */}
        {showGuide && (
          <section className={`rounded-2xl border p-4 backdrop-blur-xl ${glassCard}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <FolderSync className={`mt-0.5 h-5 w-5 shrink-0 ${accentText}`} aria-hidden="true" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-white">
                    Đang chạy dữ liệu Demo (chưa gắn Google Drive)
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-300">
                    Để tự động đọc truyện từ Google Drive cá nhân, hãy thêm{" "}
                    <code className="rounded bg-black/40 px-1.5 py-0.5 text-rose-300 font-mono">
                      GOOGLE_DRIVE_ROOT_FOLDER_ID
                    </code>{" "}
                    vào Vercel Environment Variables (xem{" "}
                    <code className="rounded bg-black/40 px-1.5 py-0.5 text-zinc-200 font-mono">
                      README.md
                    </code>
                    ).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Ẩn thông báo hướng dẫn"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {/* Featured Continue Reading Spotlight Hero */}
        {featured && !query && (
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Clock className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
              <h2>Đang đọc gần nhất</h2>
            </div>

            {(() => {
              const pct = Math.min(
                100,
                Math.max(
                  4,
                  Math.round(
                    ((featured.pageIndex + 1) / Math.max(1, featured.totalPages)) * 100
                  )
                )
              );
              return (
                <div
                  className={`relative overflow-hidden rounded-3xl border shadow-2xl ${glassCard}`}
                >
                  {/* Subtle ambient cover tint without expensive blur-2xl */}
                  {featured.coverUrl && (
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                      <img
                        src={featured.coverUrl}
                        alt=""
                        decoding="async"
                        className="h-full w-full scale-110 object-cover opacity-20"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#090b10]/95 via-[#090b10]/85 to-[#090b10]/65" />
                    </div>
                  )}

                  <div className="relative flex flex-col sm:flex-row sm:items-center gap-4 p-4 sm:p-5">
                    <Link
                      href={`/read/${encodeURIComponent(featured.comicId)}/${encodeURIComponent(
                        featured.chapterId
                      )}`}
                      className="flex min-w-0 flex-1 items-center gap-4 group"
                    >
                      <div className="aspect-[3/4] w-20 sm:w-24 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 shadow-lg">
                        {featured.coverUrl ? (
                          <img
                            src={featured.coverUrl}
                            alt={featured.comicTitle}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-600">
                            <BookOpen className="h-6 w-6" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            uiTheme === "lagoon-ascii"
                              ? "border-cyan-400/35 bg-cyan-500/15 text-cyan-200"
                              : "border-rose-500/35 bg-rose-500/15 text-rose-200"
                          }`}
                        >
                          Tiếp tục • {pct}%
                        </span>
                        <h3 className="truncate text-base sm:text-lg font-bold text-white">
                          {featured.comicTitle}
                        </h3>
                        <p className="truncate text-xs text-zinc-300">
                          {featured.chapterName} •{" "}
                          <span className="font-mono tabular-nums text-zinc-200">
                            Trang {featured.pageIndex + 1}/{featured.totalPages}
                          </span>
                        </p>
                        <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/15">
                          <div
                            className={`h-full rounded-full ${accentBar}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </Link>

                    <div className="flex items-center gap-2 sm:shrink-0">
                      <Link
                        href={`/read/${encodeURIComponent(featured.comicId)}/${encodeURIComponent(
                          featured.chapterId
                        )}`}
                        className={`flex h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold shadow-lg active:scale-95 transition ${accentBtn}`}
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                        <span>Đọc tiếp</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeReadingProgress(featured.comicId)}
                        aria-label={`Xóa ${featured.comicTitle} khỏi Đọc tiếp`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-black/35 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {secondaryRecent.length > 0 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {secondaryRecent.map((item) => {
                  const pct = Math.min(
                    100,
                    Math.max(
                      4,
                      Math.round(((item.pageIndex + 1) / Math.max(1, item.totalPages)) * 100)
                    )
                  );
                  return (
                    <div
                      key={item.comicId}
                      className={`relative flex w-64 shrink-0 items-center rounded-2xl border overflow-hidden ${glassCard}`}
                    >
                      <Link
                        href={`/read/${encodeURIComponent(item.comicId)}/${encodeURIComponent(
                          item.chapterId
                        )}`}
                        prefetch={false}
                        className="flex min-w-0 flex-1 items-center gap-3 p-2.5 pr-9 active:scale-[0.98] transition-transform"
                      >
                        <div className="h-14 w-10.5 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                          {item.coverUrl ? (
                            <img
                              src={item.coverUrl}
                              alt={item.comicTitle}
                              decoding="async"
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-600">
                              <BookOpen className="h-4 w-4" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-zinc-100">
                            {item.comicTitle}
                          </p>
                          <p className={`truncate text-[11px] mt-0.5 ${accentText}`}>
                            {item.chapterName}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                            {item.pageIndex + 1}/{item.totalPages} ({pct}%)
                          </p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeReadingProgress(item.comicId)}
                        aria-label={`Xóa ${item.comicTitle} khỏi Đọc tiếp`}
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-white/10 hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
                        <div className={`h-full ${accentBar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Comics Grid */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Sparkles className={`h-4 w-4 ${accentText}`} aria-hidden="true" />
              <h2>Thư viện của bạn</h2>
            </div>
            <div className="flex items-center gap-2.5">
              {comics.length > 1 && (
                <button
                  type="button"
                  onClick={handleRandomPick}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900/75 px-2.5 text-xs font-medium text-zinc-200 hover:border-white/25 cursor-pointer"
                >
                  <Shuffle className={`h-3.5 w-3.5 ${accentText}`} aria-hidden="true" />
                  <span>Ngẫu nhiên</span>
                </button>
              )}
              <span className="text-xs font-mono text-zinc-400">{filteredComics.length} bộ</span>
            </div>
          </div>

          {filteredComics.length === 0 ? (
            <div className={`rounded-2xl border p-6 sm:p-8 space-y-4 backdrop-blur-xl ${glassCard}`}>
              <div className="text-center space-y-1">
                <p className="text-sm font-semibold text-zinc-100">
                  {comics.length === 0 && !isDemo
                    ? "Chưa đọc được truyện nào từ Google Drive"
                    : "Không tìm thấy truyện phù hợp"}
                </p>
                <p className="text-xs text-zinc-400">
                  {comics.length === 0 && !isDemo
                    ? "Kiểm tra thông tin chẩn đoán kết nối Drive bên dưới rồi bấm Đồng bộ lại."
                    : "Thử đổi từ khóa hoặc bộ lọc khác."}
                </p>
              </div>

              {!isDemo && comics.length === 0 && activeDiag && (
                <div className="mx-auto max-w-xl rounded-xl border border-white/10 bg-black/50 p-4 text-xs space-y-2 text-zinc-300">
                  <div className="flex items-center gap-2 font-semibold text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Chẩn đoán Google Drive</span>
                  </div>
                  <div className="space-y-1 font-mono text-[11px] leading-relaxed">
                    <p>
                      • Folder ID:{" "}
                      <span className="text-zinc-100">{activeDiag.rootFolderId}</span>
                      {activeDiag.rootFolderName && (
                        <span className="text-emerald-400">
                          {" "}
                          ({activeDiag.rootFolderName})
                        </span>
                      )}
                    </p>
                    <p>
                      • Xác thực:{" "}
                      <span className="text-zinc-100">{activeDiag.authMode}</span>
                      {activeDiag.serviceAccountEmail && (
                        <span className="text-sky-300">
                          {" "}
                          — {activeDiag.serviceAccountEmail}
                        </span>
                      )}
                    </p>
                    {activeDiag.error ? (
                      <p className="text-rose-400 pt-1">
                        • Lỗi API: {activeDiag.error}
                      </p>
                    ) : (
                      <>
                        <p>
                          • Trong thư mục gốc thấy:{" "}
                          <span className="text-zinc-100">
                            {activeDiag.subFolderCount} thư mục con,{" "}
                            {activeDiag.imageFileCount} ảnh trực tiếp
                          </span>{" "}
                          (tổng {activeDiag.totalItemsInRoot} mục)
                        </p>
                        {activeDiag.otherItemsSample.length > 0 && (
                          <p className="text-amber-300/90">
                            • File khác:{" "}
                            {activeDiag.otherItemsSample
                              .map((it) => `${it.name} (${it.mimeType})`)
                              .join(", ")}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredComics.map((comic) => {
                const progress = progressMap[comic.id];
                const isFav = Boolean(favoritesMap[comic.id]);
                const pct = progress
                  ? Math.min(
                      100,
                      Math.max(
                        5,
                        Math.round(
                          ((progress.pageIndex + 1) / Math.max(1, progress.totalPages)) *
                            100
                        )
                      )
                    )
                  : 0;
                return (
                  <Link
                    key={comic.id}
                    href={`/comic/${encodeURIComponent(comic.id)}`}
                    prefetch={false}
                    className={`kr-card-vis group flex flex-col overflow-hidden rounded-2xl border transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-white/25 active:scale-[0.98] ${glassCard}`}
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
                      {comic.coverUrl ? (
                        <img
                          src={comic.coverUrl}
                          alt={comic.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-700">
                          <BookOpen className="h-8 w-8" aria-hidden="true" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          toggleFavorite(comic.id);
                        }}
                        aria-label={
                          isFav ? `Bỏ yêu thích ${comic.title}` : `Yêu thích ${comic.title}`
                        }
                        className={`absolute left-2 top-2 flex h-9 w-9 items-center justify-center rounded-full transition-colors cursor-pointer ${
                          isFav
                            ? "bg-rose-600 text-white shadow-md"
                            : "bg-black/70 text-zinc-200 hover:bg-black/90"
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 ${isFav ? "fill-current" : ""}`}
                          aria-hidden="true"
                        />
                      </button>

                      <span className="absolute right-2 top-2 rounded-lg bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-zinc-100 border border-white/10">
                        {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} chap`}
                      </span>

                      {/* Direct Quick Resume button so user skips detail hop */}
                      {progress && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            router.push(
                              `/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(
                                progress.chapterId
                              )}`
                            );
                          }}
                          aria-label={`Đọc tiếp ngay ${comic.title}`}
                          title={`Đọc tiếp ${progress.chapterName}`}
                          className={`absolute right-2 bottom-2.5 flex h-9 w-9 items-center justify-center rounded-full shadow-lg transition hover:scale-105 active:scale-95 cursor-pointer ${accentBtn}`}
                        >
                          <Play className="h-4 w-4 fill-current translate-x-0.5" aria-hidden="true" />
                        </button>
                      )}

                      {progress && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/60">
                          <div
                            className={`h-full ${accentBar}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-3 space-y-2">
                      <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-100 group-hover:text-white">
                        {comic.title}
                      </h3>

                      {(() => {
                        const cMeta = resolvedMetaById[comic.id];
                        const chars = cMeta?.characters ?? [];
                        const hasMeta = Boolean(cMeta?.parody || chars.length > 0);
                        if (!hasMeta && !progress) return null;
                        return (
                          <div className="space-y-1.5">
                            {hasMeta && (
                              <div className="flex flex-wrap items-center gap-1">
                                {splitParodies(cMeta?.parody)
                                  .slice(0, 2)
                                  .map((pName) => (
                                    <button
                                      key={pName}
                                      type="button"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setTagFilter({ kind: "parody", value: pName });
                                      }}
                                      className="max-w-full truncate rounded-md border border-violet-500/35 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-200 hover:border-violet-400 cursor-pointer"
                                    >
                                      {pName}
                                    </button>
                                  ))}
                                {chars.slice(0, 2).map((chName) => (
                                  <button
                                    key={chName}
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setTagFilter({ kind: "char", value: chName });
                                    }}
                                    className="max-w-full truncate rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200 hover:border-cyan-400 cursor-pointer"
                                  >
                                    {chName}
                                  </button>
                                ))}
                                {chars.length > 2 && (
                                  <span className="text-[10px] font-mono text-zinc-400">
                                    +{chars.length - 2}
                                  </span>
                                )}
                              </div>
                            )}
                            {progress && (
                              <p className="truncate text-[11px] font-mono tabular-nums text-zinc-400">
                                {progress.chapterName} • {pct}%
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {showWheel && (
        <CharacterWheelModal
          comics={comics}
          metaMap={metaMap}
          progressMap={progressMap}
          readChaptersMap={readChaptersMap}
          onSelectFilter={(kind, val) => setTagFilter({ kind, value: val })}
          onOpenTagManager={() => setShowTagManager(true)}
          onClose={() => setShowWheel(false)}
        />
      )}

      {showTagManager && (
        <TagManagerModal
          comics={comics}
          metaMap={metaMap}
          onClose={() => setShowTagManager(false)}
        />
      )}
    </div>
  );
}
