"use client";

import {
  useCallback,
  useDeferredValue,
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
  AlertTriangle,
  Bookmark,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Dices,
  Flame,
  FolderHeart,
  FolderSync,
  Heart,
  History,
  Home,
  Layers,
  LayoutGrid,
  MoreHorizontal,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Tv,
  User,
  Wand2,
  X,
} from "lucide-react";
import type { ComicSeries, DriveDiagnostic } from "@/types/comic";
import {
  DEFAULT_PREFS,
  DEFAULT_UI_THEME,
  EMPTY_ALBUMS,
  EMPTY_COMIC_META,
  EMPTY_FAVORITES,
  EMPTY_MY_REACTIONS,
  EMPTY_PROGRESS,
  EMPTY_REACTIONS,
  EMPTY_READ_CHAPS,
  REACTION_EMOJIS,
  createAlbum,
  deleteAlbum,
  loadAlbums,
  loadAllComicMeta,
  loadAllProgress,
  loadFavorites,
  loadMyReactions,
  loadReactions,
  loadReadChapters,
  loadReaderPrefs,
  loadUiTheme,
  removeReadingProgress,
  resolveComicMeta,
  resolveComicTitle,
  saveReaderPrefs,
  saveUiTheme,
  splitParodies,
  subscribeStorage,
  toggleComicInAlbum,
  toggleFavorite,
  toggleReaction,
  type UiTheme,
} from "@/lib/reading-storage";
import { AsciiThemeBackdrop } from "@/components/AsciiThemeBackdrop";
import { MimiComicCard } from "@/components/MimiComicCard";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";
import {
  EMPTY_NUT_LOG,
  EMPTY_PACK,
  WEEKLY_NUT_LIMIT,
  computeQuotaSnapshot,
  loadNutLog,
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
const QuotaCalendarSection = dynamic(
  () => import("@/components/QuotaCalendarSection").then((m) => m.QuotaCalendarSection),
  { ssr: false }
);
const CharacterWheelModal = dynamic(
  () => import("@/components/CharacterWheelModal").then((m) => m.CharacterWheelModal),
  { ssr: false }
);
const MimiSearchModal = dynamic(
  () => import("@/components/MimiSearchModal").then((m) => m.MimiSearchModal),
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

interface LibraryViewProps {
  comics: ComicSeries[];
  isDemo: boolean;
  diagnostic?: DriveDiagnostic;
  initialTag?: string;
}

type NavSection =
  | "home"
  | "lib"
  | "genres"
  | "saved"
  | "albums"
  | "history"
  | "calendar";
type FilterMode = "all" | "oneshot" | "series" | "unread" | "reading" | "favorites";
type SortMode = "updated" | "name" | "chapters" | "lastRead" | "random";
type GenreTab = "tag" | "parody" | "char";
type FacetKey = `tag:${string}` | `parody:${string}` | `char:${string}`;

function parseInitialTag(raw?: string): {
  include: FacetKey[];
  tab: NavSection;
} {
  if (!raw) return { include: [], tab: "home" };
  const idx = raw.indexOf(":");
  if (idx <= 0) return { include: [], tab: "home" };
  const k = raw.slice(0, idx);
  const v = raw.slice(idx + 1).trim();
  if (!v) return { include: [], tab: "home" };
  if (k === "char" || k === "parody" || k === "tag") {
    return { include: [`${k}:${v}` as FacetKey], tab: "lib" };
  }
  return { include: [], tab: "home" };
}

const THEME_ORDER: UiTheme[] = ["obsidian", "lagoon-ascii", "sakura-ascii"];
const THEME_LABELS: Record<UiTheme, string> = {
  obsidian: "Mimi Pink",
  "lagoon-ascii": "Lagoon ASCII",
  "sakura-ascii": "Sakura ASCII",
};

const ALPHABET = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];

function comicMatchesFacet(
  c: ComicSeries,
  facet: FacetKey,
  resolvedMetaById: Record<string, ReturnType<typeof resolveComicMeta>>
): boolean {
  const m = resolvedMetaById[c.id];
  const idx = facet.indexOf(":");
  const kind = facet.slice(0, idx);
  const val = facet.slice(idx + 1).toLowerCase();
  if (kind === "parody") {
    return splitParodies(m?.parody).some((p) => p.toLowerCase() === val);
  }
  if (kind === "char") {
    return Boolean(m?.characters.some((ch) => ch.toLowerCase() === val));
  }
  return Boolean(m?.tags.some((t) => t.toLowerCase() === val));
}

export function LibraryView({
  comics,
  isDemo,
  diagnostic,
  initialTag,
}: LibraryViewProps) {
  const router = useRouter();
  const initParsed = useMemo(() => parseInitialTag(initialTag), [initialTag]);

  const [section, setSection] = useState<NavSection>(initParsed.tab);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sortMode, setSortMode] = useState<SortMode>("updated");
  const [includeFacets, setIncludeFacets] = useState<FacetKey[]>(initParsed.include);
  const [excludeFacets, setExcludeFacets] = useState<FacetKey[]>([]);
  const [showAdvFilter, setShowAdvFilter] = useState(initParsed.include.length > 0);
  const [genreTab, setGenreTab] = useState<GenreTab>("tag");
  const [heroIdx, setHeroIdx] = useState(0);
  const [randomSeed, setRandomSeed] = useState(0);
  const [todayOffset, setTodayOffset] = useState(0);
  const [libLimit, setLibLimit] = useState(40);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [newAlbumTitle, setNewAlbumTitle] = useState("");
  const [newAlbumDesc, setNewAlbumDesc] = useState("");

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [liveDiagnostic, setLiveDiagnostic] = useState<DriveDiagnostic | undefined>(diagnostic);
  const [showGuide, setShowGuide] = useState(isDemo);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showWheel, setShowWheel] = useState(false);
  const [showTagManager, setShowTagManager] = useState(false);
  const [tagManagerMode, setTagManagerMode] = useState<"tag" | "rename">("tag");
  const [albumPickerComic, setAlbumPickerComic] = useState<ComicSeries | null>(null);
  const [showPackModal, setShowPackModal] = useState(false);
  const [packInitialComic, setPackInitialComic] = useState<ComicSeries | null>(null);
  const [showMobileTools, setShowMobileTools] = useState(false);
  const heroTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const openPackForComic = useCallback((comic: ComicSeries) => {
    setPackInitialComic(comic);
    setShowPackModal(true);
  }, []);

  const activeDiag = liveDiagnostic ?? diagnostic;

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
  const albums = useSyncExternalStore(subscribeStorage, loadAlbums, () => EMPTY_ALBUMS);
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

  // Ctrl+K / Cmd+K quick search shortcut like MimiHentai
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSearchModal((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
      return (
        !m?.parody &&
        (!m?.characters || m.characters.length === 0) &&
        (!m?.tags || m.tags.length === 0)
      );
    }).length;
  }, [comics, resolvedMetaById]);

  const unrenamedCount = useMemo(() => {
    return comics.filter((c) => !resolvedMetaById[c.id]?.displayTitle).length;
  }, [comics, resolvedMetaById]);

  const facetCatalog = useMemo(() => {
    const tags = new Map<string, { label: string; count: number }>();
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
      for (const t of m.tags) {
        const key = t.toLowerCase();
        const cur = tags.get(key) ?? { label: t, count: 0 };
        cur.count += 1;
        tags.set(key, cur);
      }
    }
    return {
      tags: Array.from(tags.values()).sort((a, b) => b.count - a.count),
      parodies: Array.from(parodies.values()).sort((a, b) => b.count - a.count),
      characters: Array.from(chars.values()).sort((a, b) => b.count - a.count),
    };
  }, [comics, resolvedMetaById]);

  const continueList = useMemo(() => {
    return Object.values(progressMap).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [progressMap]);

  const savedComics = useMemo(
    () => comics.filter((c) => Boolean(favoritesMap[c.id])),
    [comics, favoritesMap]
  );

  const recentUpdated = useMemo(() => {
    return [...comics].sort((a, b) =>
      (b.modifiedTime || "").localeCompare(a.modifiedTime || "")
    );
  }, [comics]);

  // Hero slides: prioritize comics with cover + tags/metadata, max 5
  const heroSlides = useMemo(() => {
    if (comics.length === 0) return [];
    const pool = recentUpdated.filter((c) => c.coverUrl);
    return (pool.length > 0 ? pool : comics).slice(0, 5);
  }, [comics, recentUpdated]);

  const activeHero = heroSlides.length > 0 ? heroSlides[heroIdx % heroSlides.length] : null;

  // "Hôm Nay Đọc Gì?" single spotlight comic
  const todayPick = useMemo(() => {
    if (comics.length === 0) return null;
    const idx = Math.abs(todayOffset) % comics.length;
    return comics[idx];
  }, [comics, todayOffset]);

  // Top Leaderboard: combine favorites + reactions + chapter count + progress recency
  const topRanked = useMemo(() => {
    return [...comics]
      .map((c) => {
        const rx = reactionsMap[c.id] ?? {};
        const rxSum = Object.values(rx).reduce((acc, n) => acc + n, 0);
        const favScore = favoritesMap[c.id] ? 10 : 0;
        const readScore = (readChaptersMap[c.id]?.length ?? 0) * 2;
        return {
          comic: c,
          score: favScore + rxSum * 3 + readScore + Math.min(c.chapterCount, 10),
          rxSum,
        };
      })
      .sort((a, b) => b.score - a.score || b.comic.modifiedTime.localeCompare(a.comic.modifiedTime))
      .slice(0, 8);
  }, [comics, favoritesMap, reactionsMap, readChaptersMap]);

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

      for (const inc of includeFacets) {
        if (!comicMatchesFacet(c, inc, resolvedMetaById)) return false;
      }
      for (const exc of excludeFacets) {
        if (comicMatchesFacet(c, exc, resolvedMetaById)) return false;
      }

      if (q) {
        const hay = [
          resolveComicTitle(c, m),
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
    if (sortMode === "chapters") {
      return [...list].sort((a, b) => b.chapterCount - a.chapterCount);
    }
    if (sortMode === "lastRead") {
      return [...list].sort(
        (a, b) => (progressMap[b.id]?.updatedAt ?? 0) - (progressMap[a.id]?.updatedAt ?? 0)
      );
    }
    if (sortMode === "random") {
      return [...list].sort((a, b) => {
        const ha = ((a.id.charCodeAt(0) + randomSeed * 31) * 2654435761) % 997;
        const hb = ((b.id.charCodeAt(0) + randomSeed * 31) * 2654435761) % 997;
        return ha - hb;
      });
    }
    return [...list].sort((a, b) =>
      resolveComicTitle(a, resolvedMetaById).localeCompare(
        resolveComicTitle(b, resolvedMetaById),
        "vi"
      )
    );
  }, [
    comics,
    deferredQuery,
    excludeFacets,
    favoritesMap,
    filter,
    includeFacets,
    progressMap,
    randomSeed,
    readChaptersMap,
    resolvedMetaById,
    sortMode,
  ]);

  function cycleFacetFilter(kind: "tag" | "parody" | "char", value: string) {
    const key = `${kind}:${value}` as FacetKey;
    const lower = key.toLowerCase();
    const isInc = includeFacets.some((f) => f.toLowerCase() === lower);
    const isExc = excludeFacets.some((f) => f.toLowerCase() === lower);
    if (!isInc && !isExc) {
      setIncludeFacets((prev) => [...prev, key]);
    } else if (isInc) {
      setIncludeFacets((prev) => prev.filter((f) => f.toLowerCase() !== lower));
      setExcludeFacets((prev) => [...prev, key]);
    } else {
      setExcludeFacets((prev) => prev.filter((f) => f.toLowerCase() !== lower));
    }
  }

  const jumpToFacet = useCallback((kind: "tag" | "parody" | "char", value: string) => {
    const key = `${kind}:${value}` as FacetKey;
    setIncludeFacets([key]);
    setExcludeFacets([]);
    setFilter("all");
    setLibLimit(40);
    setSection("lib");
  }, []);

  function cycleTheme() {
    const idx = THEME_ORDER.indexOf(uiTheme);
    saveUiTheme(THEME_ORDER[(idx + 1) % THEME_ORDER.length]);
  }

  function handleRandomRead() {
    const pool = filteredComics.length > 0 ? filteredComics : comics;
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    router.push(`/comic/${encodeURIComponent(picked.id)}`);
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
      if (data.diagnostic) setLiveDiagnostic(data.diagnostic);
      router.replace(`/?fresh=${Date.now()}`);
      router.refresh();
      setSyncMessage(
        data.diagnostic?.error
          ? "Lỗi kết nối Drive"
          : `Đã đồng bộ (${data.count ?? comics.length} truyện)`
      );
    } catch {
      setSyncMessage("Không thể đồng bộ lúc này");
    } finally {
      setIsSyncing(false);
      setTimeout(() => setSyncMessage(null), 3500);
    }
  }

  // Group genre/parody/character catalog by first letter (# A-Z)
  const groupedGenres = useMemo(() => {
    const source =
      genreTab === "tag"
        ? facetCatalog.tags
        : genreTab === "parody"
          ? facetCatalog.parodies
          : facetCatalog.characters;
    const sorted = [...source].sort((a, b) => a.label.localeCompare(b.label, "en"));
    const groups = new Map<string, Array<{ label: string; count: number }>>();
    for (const item of sorted) {
      const first = item.label.trim().charAt(0).toUpperCase();
      const bucket = /[A-Z]/.test(first) ? first : "#";
      const arr = groups.get(bucket) ?? [];
      arr.push(item);
      groups.set(bucket, arr);
    }
    return ALPHABET.filter((ch) => groups.has(ch)).map((ch) => ({
      letter: ch,
      items: groups.get(ch)!,
    }));
  }, [facetCatalog, genreTab]);

  const comicById = useMemo(() => {
    const map: Record<string, ComicSeries> = {};
    for (const c of comics) map[c.id] = c;
    return map;
  }, [comics]);

  const selectedAlbum = albums.find((a) => a.id === activeAlbumId) ?? null;

  return (
    <div className="relative min-h-dvh bg-[#09090b] text-zinc-100 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8">
      <AsciiThemeBackdrop theme={uiTheme} />

      <div className="relative z-10 flex min-h-dvh">
        {/* Desktop Left Sidebar (MimiHentai layout) */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#09090b]/95 sticky top-0 h-dvh">
          <div className="flex items-center gap-3 px-5 py-4 border-b border-white/[0.06]">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ff79c6] text-zinc-950 font-black shadow-lg shadow-[#ff79c6]/20">
              K
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-black tracking-tight text-white">
                Koharu<span className="text-[#ff79c6]">Reader</span>
              </p>
              <p className="text-[11px] font-mono text-zinc-400">
                {comics.length} bộ · {isDemo ? "Demo" : "Google Drive"}
              </p>
            </div>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4 custom-scrollbar">
            <div className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Khám phá
              </p>
              {(
                [
                  { id: "home", label: "Trang chủ", icon: Home },
                  { id: "lib", label: "Danh sách truyện", icon: Compass },
                  { id: "genres", label: "Thể loại A–Z", icon: Tag },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition cursor-pointer ${
                      active
                        ? "bg-[#ff79c6]/15 text-[#ff79c6]"
                        : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setShowSearchModal(true)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Tìm kiếm nâng cao</span>
                </span>
                <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                  ⌘K
                </kbd>
              </button>
            </div>

            <div className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Thư viện của bạn
              </p>
              <button
                type="button"
                onClick={() => {
                  setPackInitialComic(null);
                  setShowPackModal(true);
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Layers className="h-4 w-4 shrink-0 text-[#ff79c6]" aria-hidden="true" />
                  <span>Đọc Pack (Tab)</span>
                </span>
                {packItems.length > 0 && (
                  <span className="rounded-full bg-[#ff79c6] px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                    {packItems.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSection("calendar")}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition cursor-pointer ${
                  section === "calendar"
                    ? "bg-[#ff79c6]/15 text-[#ff79c6]"
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Calendar className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                  <span>Lịch &amp; Hạn mức</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                    quotaSnap.isNNN
                      ? "bg-amber-500/20 text-amber-300"
                      : quotaSnap.remaining <= 1
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {quotaSnap.isNNN ? "NNN" : `${quotaSnap.remaining}/${WEEKLY_NUT_LIMIT}`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSection("saved")}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition cursor-pointer ${
                  section === "saved"
                    ? "bg-[#ff79c6]/15 text-[#ff79c6]"
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Bookmark className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Truyện đã lưu</span>
                </span>
                {savedComics.length > 0 && (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-mono text-zinc-300">
                    {savedComics.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveAlbumId(null);
                  setSection("albums");
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition cursor-pointer ${
                  section === "albums"
                    ? "bg-[#ff79c6]/15 text-[#ff79c6]"
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <FolderHeart className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Album cá nhân</span>
                </span>
                {albums.length > 0 && (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-mono text-zinc-300">
                    {albums.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSection("history")}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition cursor-pointer ${
                  section === "history"
                    ? "bg-[#ff79c6]/15 text-[#ff79c6]"
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3">
                  <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Lịch sử đọc</span>
                </span>
                {continueList.length > 0 && (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-mono text-zinc-300">
                    {continueList.length}
                  </span>
                )}
              </button>
            </div>

            <div className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Công cụ &amp; Cài đặt
              </p>
              <button
                type="button"
                onClick={() => {
                  setTagManagerMode("rename");
                  setShowTagManager(true);
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Sparkles className="h-4 w-4 shrink-0 text-[#ff79c6]" aria-hidden="true" />
                  <span>AI Đổi Tên Truyện</span>
                </span>
                {unrenamedCount > 0 && (
                  <span className="rounded-full bg-[#ff79c6] px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                    {unrenamedCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTagManagerMode("tag");
                  setShowTagManager(true);
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Wand2 className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
                  <span>AI Quét Tag</span>
                </span>
                {untaggedCount > 0 && (
                  <span className="rounded-full bg-violet-500/85 px-2 py-0.5 text-[10px] font-bold text-white">
                    {untaggedCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowWheel(true)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <Dices className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <span>Vòng quay Gacha</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <Settings className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                <span>Cài đặt đọc truyện</span>
              </button>
              <button
                type="button"
                onClick={cycleTheme}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Palette className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                  <span>{THEME_LABELS[uiTheme]}</span>
                </span>
              </button>
            </div>
          </nav>
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky MimiHentai Top Header */}
          <header className="sticky top-0 z-30 safe-top border-b border-white/[0.06] bg-[#09090b]/82 backdrop-blur-xl">
            <div className="mx-auto flex max-w-7xl items-center gap-2 sm:gap-2.5 px-3 sm:px-4 py-2 sm:py-2.5">
              {/* Mobile Logo */}
              <button
                type="button"
                onClick={() => {
                  setSection("home");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="flex lg:hidden items-center gap-2 shrink-0 cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ff79c6] text-xs font-black text-zinc-950">
                  K
                </span>
                <span className="text-sm font-black tracking-tight text-white">
                  Koharu<span className="text-[#ff79c6]">.</span>
                </span>
              </button>

              {/* Desktop Quick Search Input */}
              <div className="relative hidden sm:block flex-1 max-w-xl">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value.trim() && section === "home") {
                      setSection("lib");
                    }
                  }}
                  placeholder="Tìm kiếm truyện, parody, nhân vật, thể loại..."
                  className="h-9 w-full rounded-full border border-white/10 bg-zinc-900/90 pl-9 pr-14 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Xóa tìm kiếm"
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSearchModal(true)}
                    className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-mono text-zinc-400 hover:text-[#ff79c6] cursor-pointer"
                  >
                    Ctrl+K
                  </button>
                )}
              </div>

              {/* Right Quick Actions */}
              <div className="ml-auto flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSearchModal(true)}
                  aria-label="Tìm kiếm nhanh"
                  title="Tìm kiếm"
                  className="flex sm:hidden h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-zinc-200 active:scale-95 transition cursor-pointer"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPackInitialComic(null);
                    setShowPackModal(true);
                  }}
                  title="Đọc Pack — Chọn truyện + chap & xem thử"
                  className="relative flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-[#ff79c6]/35 bg-[#ff79c6]/10 px-3 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6]/20 active:scale-95 transition cursor-pointer"
                >
                  <Layers className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">Pack</span>
                  {packItems.length > 0 && (
                    <span className="rounded-full bg-[#ff79c6] px-1.5 py-0.2 text-[10px] font-black text-zinc-950">
                      {packItems.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSection("calendar")}
                  title={
                    quotaSnap.isNNN
                      ? "No Nut November (Tháng 11) — 0 lượt nut, vẫn được đọc"
                      : "Lịch & Hạn mức tuần (T2 09:00 reset)"
                  }
                  className={`flex h-10 sm:h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold active:scale-95 transition cursor-pointer ${
                    section === "calendar"
                      ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                      : quotaSnap.isNNN
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:border-amber-400/70"
                        : "border-white/10 bg-zinc-900 text-zinc-200 hover:border-cyan-400/40 hover:text-cyan-300"
                  }`}
                >
                  <Calendar
                    className={`h-3.5 w-3.5 ${
                      quotaSnap.isNNN ? "text-amber-400" : "text-cyan-400"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px]">
                    {quotaSnap.isNNN ? "NNN" : `${quotaSnap.remaining}/${WEEKLY_NUT_LIMIT}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleRandomRead}
                  title="Đọc ngẫu nhiên"
                  className="hidden sm:flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:border-[#ff79c6]/40 hover:text-[#ff79c6] transition cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                  <span className="hidden md:inline">Ngẫu nhiên</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  aria-label="Cài đặt đọc truyện"
                  title="Cài đặt đọc truyện"
                  className="hidden lg:flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-zinc-200 hover:border-[#ff79c6]/40 hover:text-[#ff79c6] transition cursor-pointer"
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={handleSync}
                  disabled={isSyncing}
                  aria-label="Đồng bộ Google Drive"
                  title="Đồng bộ Google Drive"
                  className="flex h-10 w-10 sm:w-auto sm:h-9 items-center justify-center gap-1.5 rounded-full bg-[#ff79c6]/15 border border-[#ff79c6]/30 sm:px-3 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6] hover:text-zinc-950 active:scale-95 transition cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${isSyncing ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Đồng bộ</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMobileTools(true)}
                  aria-label="Công cụ & cài đặt khác"
                  title="Công cụ & cài đặt"
                  className="relative flex lg:hidden h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-zinc-900 text-zinc-200 active:scale-95 transition cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  {(unrenamedCount > 0 || untaggedCount > 0) && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ff79c6]" />
                  )}
                </button>
              </div>
            </div>

            {syncMessage && (
              <div className="border-t border-white/5 bg-zinc-900/80 px-4 py-1 text-center text-xs font-medium text-emerald-400">
                {syncMessage}
              </div>
            )}
          </header>

          {/* Main Content Container */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-3 sm:px-4 py-4 sm:py-5 space-y-6 sm:space-y-7">
            {/* Demo notice if not connected to Drive */}
            {showGuide && (
              <section className="rounded-xl border border-[#ff79c6]/25 bg-zinc-900/60 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-zinc-300">
                    <FolderSync className="mt-0.5 h-4 w-4 shrink-0 text-[#ff79c6]" aria-hidden="true" />
                    <p>
                      <strong className="text-white">Đang chạy chế độ Demo.</strong> Thêm{" "}
                      <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[#ff79c6]">
                        GOOGLE_DRIVE_ROOT_FOLDER_ID
                      </code>{" "}
                      vào môi trường để đồng bộ kho truyện từ Google Drive.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGuide(false)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
            )}

            {/* SECTION: HOME (MimiHentai.moe Discovery Layout) */}
            {section === "home" && (
              <>
                {/* 1. Đang đọc dở (Continue Strip prioritized for instant 1-tap resume) */}
                {continueList.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="flex items-center gap-2 text-lg sm:text-xl font-black uppercase tracking-tight text-white">
                        <Clock className="h-5 w-5 text-[#ff79c6]" aria-hidden="true" />
                        <span>Đang đọc tiếp</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setSection("history")}
                        className="text-xs font-semibold text-zinc-400 hover:text-[#ff79c6] cursor-pointer"
                      >
                        Xem lịch sử →
                      </button>
                    </div>
                    <div className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-1 no-scrollbar snap-x snap-mandatory">
                      {continueList.slice(0, 6).map((item) => {
                        const pct = Math.min(
                          100,
                          Math.max(
                            4,
                            Math.round(
                              ((item.pageIndex + 1) / Math.max(1, item.totalPages)) * 100
                            )
                          )
                        );
                        return (
                          <div
                            key={item.comicId}
                            className="relative flex w-64 sm:w-72 shrink-0 snap-start items-center overflow-hidden rounded-xl border border-white/[0.06] bg-zinc-900/65"
                          >
                            <Link
                              href={`/read/${encodeURIComponent(item.comicId)}/${encodeURIComponent(
                                item.chapterId
                              )}`}
                              className="flex min-w-0 flex-1 items-center gap-3 p-2.5 pr-9 hover:bg-zinc-900 transition"
                            >
                              <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                                {item.coverUrl ? (
                                  <img
                                    src={withThumbWidth(item.coverUrl, 260)}
                                    alt={item.comicTitle}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onError={(e) => handleCdnImageError(e, item.coverUrl, 260)}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-white">
                                  {comicById[item.comicId]
                                    ? resolveComicTitle(comicById[item.comicId], resolvedMetaById)
                                    : item.comicTitle}
                                </p>
                                <p className="truncate text-[11px] font-medium text-[#ff79c6]">
                                  {item.chapterName}
                                </p>
                                <p className="mt-0.5 text-[10px] font-mono text-zinc-400">
                                  Trang {item.pageIndex + 1}/{item.totalPages} · {pct}%
                                </p>
                              </div>
                            </Link>
                            <button
                              type="button"
                              onClick={() => removeReadingProgress(item.comicId)}
                              aria-label="Xóa tiến độ"
                              className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-white/10 hover:text-white active:scale-90 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/10">
                              <div className="h-full bg-[#ff79c6]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 2. Hero Featured Carousel ("Dành cho bạn") */}
                {activeHero && (() => {
                  const heroMeta = resolvedMetaById[activeHero.id];
                  const heroParodies = splitParodies(heroMeta?.parody);
                  const isHeroFav = Boolean(favoritesMap[activeHero.id]);
                  const firstChapId =
                    progressMap[activeHero.id]?.chapterId ?? activeHero.chapters[0]?.id;
                  return (
                    <section
                      className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70 shadow-2xl touch-pan-y"
                      onTouchStart={(e) => {
                        if (e.touches.length !== 1 || heroSlides.length <= 1) return;
                        heroTouchStartRef.current = {
                          x: e.touches[0].clientX,
                          y: e.touches[0].clientY,
                        };
                      }}
                      onTouchEnd={(e) => {
                        const start = heroTouchStartRef.current;
                        heroTouchStartRef.current = null;
                        if (!start || heroSlides.length <= 1) return;
                        const t = e.changedTouches[0];
                        if (!t) return;
                        const dx = t.clientX - start.x;
                        const dy = t.clientY - start.y;
                        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                          if (dx < 0) {
                            setHeroIdx((i) => (i + 1) % heroSlides.length);
                          } else {
                            setHeroIdx((i) => (i - 1 + heroSlides.length) % heroSlides.length);
                          }
                        }
                      }}
                    >
                      {activeHero.coverUrl && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 overflow-hidden"
                        >
                          <img
                            src={withThumbWidth(activeHero.coverUrl, 180)}
                            alt=""
                            decoding="async"
                            fetchPriority="low"
                            referrerPolicy="no-referrer"
                            onError={(e) => handleCdnImageError(e, activeHero.coverUrl, 180)}
                            className="h-full w-full scale-110 object-cover opacity-25 blur-sm"
                          />
                          <div className="absolute inset-0 bg-gradient-to-r from-[#09090b]/95 via-[#09090b]/80 to-[#09090b]/60" />
                        </div>
                      )}

                      <div className="relative p-3.5 sm:p-6 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-5">
                        <div className="flex flex-row items-start sm:items-center gap-3.5 sm:gap-5 flex-1 min-w-0">
                          <Link
                            href={`/comic/${encodeURIComponent(activeHero.id)}`}
                            className="aspect-[3/4] w-24 sm:w-40 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-zinc-900 shadow-2xl"
                          >
                            {activeHero.coverUrl ? (
                              <img
                                src={withThumbWidth(activeHero.coverUrl, 640)}
                                alt={activeHero.title}
                                loading="eager"
                                fetchPriority="high"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => handleCdnImageError(e, activeHero.coverUrl, 640)}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                <BookOpen className="h-8 w-8" aria-hidden="true" />
                              </div>
                            )}
                          </Link>

                          <div className="min-w-0 flex-1 space-y-2 sm:space-y-3 text-left">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                              <span className="rounded-full bg-[#ff79c6]/20 border border-[#ff79c6]/40 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-[#ff79c6]">
                                Dành cho bạn
                              </span>
                              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-zinc-200">
                                {activeHero.isOneshot
                                  ? "Oneshot"
                                  : `${activeHero.chapterCount} Chương`}
                              </span>
                              {heroParodies[0] && (
                                <span className="hidden sm:inline-flex rounded-full bg-violet-500/20 border border-violet-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                                  {heroParodies[0]}
                                </span>
                              )}
                            </div>

                            <h1 className="line-clamp-2 text-base sm:text-2xl font-black tracking-tight text-white">
                              {resolveComicTitle(activeHero, heroMeta)}
                            </h1>

                            {heroMeta?.summary && (
                              <p className="line-clamp-2 text-xs sm:text-sm text-zinc-300">
                                {heroMeta.summary}
                              </p>
                            )}

                            {(heroMeta?.tags?.length ?? 0) > 0 && (
                              <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                                {heroMeta.tags.slice(0, 4).map((t) => (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => jumpToFacet("tag", t)}
                                    className="rounded bg-zinc-800/90 px-2 py-0.5 text-[10px] sm:text-[11px] text-zinc-300 hover:bg-[#ff79c6]/20 hover:text-[#ff79c6] cursor-pointer"
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="hidden sm:flex flex-wrap items-center gap-2.5 pt-1">
                              {firstChapId && (
                                <Link
                                  href={`/read/${encodeURIComponent(activeHero.id)}/${encodeURIComponent(
                                    firstChapId
                                  )}`}
                                  className="flex h-10 items-center gap-2 rounded-full bg-[#ff79c6] px-5 text-xs sm:text-sm font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/20 hover:bg-[#ff92d0] transition"
                                >
                                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                                  <span>
                                    {progressMap[activeHero.id] ? "Đọc tiếp" : "Đọc ngay"}
                                  </span>
                                </Link>
                              )}
                              <Link
                                href={`/comic/${encodeURIComponent(activeHero.id)}`}
                                className="flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/80 px-4 text-xs font-bold text-white hover:border-[#ff79c6]/50 transition"
                              >
                                Chi tiết
                              </Link>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(activeHero.id)}
                                className={`flex h-10 items-center gap-1.5 rounded-full border px-4 text-xs font-bold transition cursor-pointer ${
                                  isHeroFav
                                    ? "border-[#ff79c6] bg-[#ff79c6]/20 text-[#ff79c6]"
                                    : "border-white/15 bg-zinc-900/80 text-zinc-200 hover:border-white/30"
                                }`}
                              >
                                <Heart
                                  className={`h-3.5 w-3.5 ${isHeroFav ? "fill-current" : ""}`}
                                  aria-hidden="true"
                                />
                                <span>{isHeroFav ? "Đã lưu" : "Lưu truyện"}</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Mobile Action Row */}
                        <div className="flex sm:hidden items-center gap-2">
                          {firstChapId && (
                            <Link
                              href={`/read/${encodeURIComponent(activeHero.id)}/${encodeURIComponent(
                                firstChapId
                              )}`}
                              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 shadow-lg shadow-[#ff79c6]/20 active:scale-95 transition"
                            >
                              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                              <span>
                                {progressMap[activeHero.id] ? "Đọc tiếp" : "Đọc ngay"}
                              </span>
                            </Link>
                          )}
                          <Link
                            href={`/comic/${encodeURIComponent(activeHero.id)}`}
                            className="flex h-11 items-center justify-center rounded-xl border border-white/15 bg-zinc-900/80 px-4 text-xs font-bold text-white active:scale-95 transition"
                          >
                            Chi tiết
                          </Link>
                          <button
                            type="button"
                            onClick={() => toggleFavorite(activeHero.id)}
                            aria-label={isHeroFav ? "Bỏ lưu" : "Lưu truyện"}
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 cursor-pointer ${
                              isHeroFav
                                ? "border-[#ff79c6] bg-[#ff79c6]/20 text-[#ff79c6]"
                                : "border-white/15 bg-zinc-900/80 text-zinc-200"
                            }`}
                          >
                            <Heart
                              className={`h-4 w-4 ${isHeroFav ? "fill-current" : ""}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        {heroSlides.length > 1 && (
                          <div className="flex sm:flex-col items-center justify-between sm:justify-center gap-2 shrink-0 pt-0.5 sm:pt-0">
                            <div className="flex sm:hidden items-center gap-1.5">
                              {heroSlides.map((s, idx) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  aria-label={`Slide ${idx + 1}`}
                                  onClick={() => setHeroIdx(idx)}
                                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                    idx === heroIdx % heroSlides.length
                                      ? "w-5 bg-[#ff79c6]"
                                      : "w-1.5 bg-zinc-700"
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex sm:flex-col items-center gap-1.5 sm:gap-2">
                              <button
                                type="button"
                                aria-label="Slide trước"
                                onClick={() =>
                                  setHeroIdx(
                                    (i) => (i - 1 + heroSlides.length) % heroSlides.length
                                  )
                                }
                                className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-zinc-900/80 border border-white/10 text-zinc-300 hover:text-[#ff79c6] active:scale-90 cursor-pointer"
                              >
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <span className="text-[11px] font-mono text-zinc-400">
                                {(heroIdx % heroSlides.length) + 1}/{heroSlides.length}
                              </span>
                              <button
                                type="button"
                                aria-label="Slide tiếp theo"
                                onClick={() => setHeroIdx((i) => (i + 1) % heroSlides.length)}
                                className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-zinc-900/80 border border-white/10 text-zinc-300 hover:text-[#ff79c6] active:scale-90 cursor-pointer"
                              >
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })()}

                {/* 3. Two-Column MimiHentai Body (Latest Grid + Right Ranking/Albums Sidebar) */}
                <div className="flex flex-col xl:flex-row gap-6">
                  {/* Left Main Grid */}
                  <div className="min-w-0 flex-1 space-y-8">
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-lg sm:text-2xl font-black uppercase tracking-tight text-white">
                          Truyện Mới Cập Nhật
                        </h2>
                        <button
                          type="button"
                          onClick={() => {
                            setSortMode("updated");
                            setFilter("all");
                            setSection("lib");
                          }}
                          className="text-xs sm:text-sm font-semibold text-zinc-400 hover:text-[#ff79c6] transition cursor-pointer"
                        >
                          Xem tất cả →
                        </button>
                      </div>

                      {recentUpdated.length === 0 ? (
                        <DriveEmptyOrDiagnostic
                          comicsCount={comics.length}
                          isDemo={isDemo}
                          diag={activeDiag}
                        />
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3.5">
                          {recentUpdated.slice(0, 12).map((comic, idx) => (
                            <MimiComicCard
                              key={comic.id}
                              comic={comic}
                              meta={resolvedMetaById[comic.id]}
                              progress={progressMap[comic.id]}
                              isFavorite={Boolean(favoritesMap[comic.id])}
                              priority={idx < 4}
                              onSelectFacet={jumpToFacet}
                              onOpenAlbumPicker={setAlbumPickerComic}
                              onOpenPackPicker={openPackForComic}
                            />
                          ))}
                        </div>
                      )}
                    </section>

                    {/* "Hôm Nay Đọc Gì?" Mimi Widget */}
                    {todayPick && (() => {
                      const tm = resolvedMetaById[todayPick.id];
                      const firstChap =
                        progressMap[todayPick.id]?.chapterId ?? todayPick.chapters[0]?.id;
                      return (
                        <section className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4 sm:p-5 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h2 className="flex items-center gap-2 text-lg sm:text-xl font-black uppercase tracking-tight text-white">
                              <Sparkles className="h-5 w-5 text-[#ff79c6]" aria-hidden="true" />
                              <span>Hôm Nay Đọc Gì?</span>
                            </h2>
                            <button
                              type="button"
                              onClick={() => setTodayOffset((n) => n + 1)}
                              className="flex h-8 items-center gap-1.5 rounded-full border border-[#ff79c6]/30 bg-[#ff79c6]/10 px-3 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6] hover:text-zinc-950 transition cursor-pointer"
                            >
                              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Đổi truyện</span>
                            </button>
                          </div>

                          <div className="flex flex-row gap-3 sm:gap-4 items-start">
                            <Link
                              href={`/comic/${encodeURIComponent(todayPick.id)}`}
                              className="aspect-[3/4] w-24 sm:w-28 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900"
                            >
                              {todayPick.coverUrl && (
                                <img
                                  src={withThumbWidth(todayPick.coverUrl, 440)}
                                  alt={todayPick.title}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => handleCdnImageError(e, todayPick.coverUrl, 440)}
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </Link>
                            <div className="min-w-0 flex-1 space-y-2 text-left">
                              <Link
                                href={`/comic/${encodeURIComponent(todayPick.id)}`}
                                className="line-clamp-2 text-sm sm:text-base font-bold text-white hover:text-[#ff79c6] transition"
                              >
                                {resolveComicTitle(todayPick, tm)}
                              </Link>
                              <p className="line-clamp-2 text-xs text-zinc-400">
                                {tm?.summary ||
                                  (todayPick.isOneshot
                                    ? "Truyện ngắn Oneshot đọc nhanh."
                                    : `${todayPick.chapterCount} chương đã sẵn sàng.`)}
                              </p>
                              <div className="flex flex-wrap justify-start gap-1.5">
                                {splitParodies(tm?.parody).map((p) => (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => jumpToFacet("parody", p)}
                                    className="rounded bg-[#ff79c6]/15 px-2 py-0.5 text-[11px] font-semibold text-[#ff79c6] cursor-pointer"
                                  >
                                    {p}
                                  </button>
                                ))}
                                {tm?.tags?.slice(0, 4).map((t) => (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => jumpToFacet("tag", t)}
                                    className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 cursor-pointer"
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                              <div className="pt-1 flex justify-start gap-2">
                                {firstChap && (
                                  <Link
                                    href={`/read/${encodeURIComponent(
                                      todayPick.id
                                    )}/${encodeURIComponent(firstChap)}`}
                                    className="flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 hover:bg-[#ff92d0] active:scale-95 transition"
                                  >
                                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                                    <span>Đọc ngay</span>
                                  </Link>
                                )}
                                <Link
                                  href={`/comic/${encodeURIComponent(todayPick.id)}`}
                                  className="flex h-10 sm:h-9 items-center rounded-full border border-white/10 bg-zinc-800/80 px-4 text-xs font-semibold text-zinc-200 hover:border-white/25 active:scale-95"
                                >
                                  Chi tiết
                                </Link>
                              </div>
                            </div>
                          </div>
                        </section>
                      );
                    })()}
                  </div>

                  {/* Right Sidebar Column: TOP Ranking + Featured Albums */}
                  <aside className="w-full xl:w-80 shrink-0 space-y-6">
                    {/* Truyện Hot / Bảng Xếp Hạng */}
                    <section className="rounded-2xl border border-white/5 bg-zinc-900/40 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-tight text-white">
                          <Flame className="h-4.5 w-4.5 text-[#ff79c6]" aria-hidden="true" />
                          <span>Truyện Nổi Bật</span>
                        </h3>
                        <span className="text-[11px] font-mono text-zinc-400">TOP</span>
                      </div>
                      <div className="space-y-1.5">
                        {topRanked.map(({ comic, rxSum }, idx) => {
                          const cm = resolvedMetaById[comic.id];
                          const rankCls =
                            idx === 0
                              ? "text-[#ff79c6]"
                              : idx === 1
                                ? "text-amber-400"
                                : idx === 2
                                  ? "text-cyan-400"
                                  : "text-zinc-500";
                          return (
                            <Link
                              key={comic.id}
                              href={`/comic/${encodeURIComponent(comic.id)}`}
                              className="flex items-center gap-3 rounded-xl border border-transparent p-2 hover:border-white/5 hover:bg-zinc-800/50 transition group"
                            >
                              <span
                                className={`w-5 text-center font-mono text-sm font-black ${rankCls}`}
                              >
                                {idx + 1}
                              </span>
                              <div className="h-14 w-10.5 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                                {comic.coverUrl && (
                                  <img
                                    src={withThumbWidth(comic.coverUrl, 260)}
                                    alt={comic.title}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onError={(e) => handleCdnImageError(e, comic.coverUrl, 260)}
                                    className="h-full w-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="line-clamp-1 text-xs font-bold text-zinc-100 group-hover:text-[#ff79c6]">
                                  {resolveComicTitle(comic, cm)}
                                </p>
                                <p className="truncate text-[11px] text-zinc-400">
                                  {cm?.parody || (comic.isOneshot ? "Oneshot" : `${comic.chapterCount} chap`)}
                                </p>
                                {rxSum > 0 && (
                                  <p className="text-[10px] font-mono text-[#ff79c6]">
                                    ❤️ {rxSum} tương tác
                                  </p>
                                )}
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </section>

                    {/* Album nổi bật */}
                    <section className="rounded-2xl border border-white/5 bg-zinc-900/40 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-tight text-white">
                          <FolderHeart className="h-4.5 w-4.5 text-[#ff79c6]" aria-hidden="true" />
                          <span>Album của bạn</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveAlbumId(null);
                            setSection("albums");
                          }}
                          className="text-xs font-semibold text-zinc-400 hover:text-[#ff79c6] cursor-pointer"
                        >
                          Quản lý →
                        </button>
                      </div>

                      {albums.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-white/10 p-4 text-center space-y-2">
                          <p className="text-xs text-zinc-400">
                            Gom các bộ cùng gu hoặc art đẹp vào Album riêng!
                          </p>
                          <button
                            type="button"
                            onClick={() => setSection("albums")}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-[#ff79c6]/15 border border-[#ff79c6]/30 px-3 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6] hover:text-zinc-950 transition cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tạo Album</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {albums.slice(0, 4).map((alb) => (
                            <button
                              key={alb.id}
                              type="button"
                              onClick={() => {
                                setActiveAlbumId(alb.id);
                                setSection("albums");
                              }}
                              className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-zinc-900/70 p-2.5 text-left hover:border-[#ff79c6]/40 transition cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-white">
                                  {alb.name}
                                </p>
                                <p className="text-[11px] text-zinc-400">
                                  {alb.comicIds.length} tác phẩm
                                </p>
                              </div>
                              <ChevronRight className="h-4 w-4 text-zinc-500" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  </aside>
                </div>
              </>
            )}

            {/* SECTION: LIBRARY & ADVANCED FILTER (/lib MimiHentai style) */}
            {section === "lib" && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                      Danh Sách Truyện
                    </h1>
                    <p className="text-xs text-zinc-400">
                      Hiển thị <span className="font-mono text-[#ff79c6]">{filteredComics.length}</span> / {comics.length} tác phẩm
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAdvFilter((v) => !v)}
                      className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition cursor-pointer ${
                        showAdvFilter || includeFacets.length > 0 || excludeFacets.length > 0
                          ? "border-[#ff79c6] bg-[#ff79c6]/15 text-[#ff79c6]"
                          : "border-white/10 bg-zinc-900 text-zinc-200 hover:border-white/25"
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Lọc Tag (+/-)</span>
                      {includeFacets.length + excludeFacets.length > 0 && (
                        <span className="rounded-full bg-[#ff79c6] px-1.5 text-[10px] font-black text-zinc-950">
                          {includeFacets.length + excludeFacets.length}
                        </span>
                      )}
                    </button>

                    <select
                      aria-label="Sắp xếp"
                      value={sortMode}
                      onChange={(e) => {
                        const v = e.target.value as SortMode;
                        setSortMode(v);
                        if (v === "random") setRandomSeed((s) => s + 1);
                      }}
                      className="h-9 rounded-full border border-white/10 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 focus:border-[#ff79c6] focus:outline-none cursor-pointer"
                    >
                      <option value="updated">Mới cập nhật</option>
                      <option value="name">Tên A–Z</option>
                      <option value="chapters">Nhiều chương</option>
                      <option value="lastRead">Vừa đọc gần đây</option>
                      <option value="random">Xáo trộn ngẫu nhiên</option>
                    </select>
                  </div>
                </div>

                {/* Mobile Inline Filter Input for Library */}
                <div className="relative sm:hidden">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Lọc tên, parody, nhân vật, tag..."
                    className="h-11 w-full rounded-xl border border-white/10 bg-zinc-900 pl-10 pr-10 text-zinc-100 placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Xóa tìm kiếm"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* MimiHentai Tab Strip */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {(
                    [
                      { id: "all", label: "Tất cả" },
                      { id: "oneshot", label: "Oneshot" },
                      { id: "series", label: "Dài tập" },
                      { id: "unread", label: "Chưa đọc" },
                      { id: "reading", label: "Đang đọc" },
                      { id: "favorites", label: "Đã lưu" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-bold active:scale-95 transition cursor-pointer ${
                        filter === tab.id
                          ? "bg-[#ff79c6] text-zinc-950"
                          : "border border-white/10 bg-zinc-900 text-zinc-300 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Active Include/Exclude chips */}
                {(includeFacets.length > 0 || excludeFacets.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/60 p-2.5">
                    <span className="text-[11px] font-semibold text-zinc-400 mr-1">
                      Đang lọc:
                    </span>
                    {includeFacets.map((f) => (
                      <button
                        key={`inc-${f}`}
                        type="button"
                        onClick={() =>
                          setIncludeFacets((prev) => prev.filter((x) => x !== f))
                        }
                        className="flex items-center gap-1 rounded-full bg-[#ff79c6]/20 border border-[#ff79c6]/50 px-2.5 py-0.5 text-[11px] font-bold text-[#ff79c6] cursor-pointer"
                      >
                        <span>+ {f.split(":").slice(1).join(":")}</span>
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                    {excludeFacets.map((f) => (
                      <button
                        key={`exc-${f}`}
                        type="button"
                        onClick={() =>
                          setExcludeFacets((prev) => prev.filter((x) => x !== f))
                        }
                        className="flex items-center gap-1 rounded-full bg-red-500/20 border border-red-500/50 px-2.5 py-0.5 text-[11px] font-bold text-red-300 cursor-pointer"
                      >
                        <span>− {f.split(":").slice(1).join(":")}</span>
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setIncludeFacets([]);
                        setExcludeFacets([]);
                      }}
                      className="ml-auto text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Xóa hết
                    </button>
                  </div>
                )}

                {/* Expandable MimiHentai Multi-Facet Include/Exclude Panel */}
                {showAdvFilter && (
                  <div className="space-y-3 rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
                    <p className="text-xs text-zinc-400">
                      Bấm 1 lần = <span className="text-[#ff79c6] font-bold">Bao gồm (+)</span> · Bấm lần 2 ={" "}
                      <span className="text-red-400 font-bold">Loại trừ (−)</span> · Bấm lần 3 = Bỏ chọn
                    </p>

                    {facetCatalog.parodies.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          <Tv className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                          <span>Parody</span>
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {facetCatalog.parodies.slice(0, 16).map((p) => (
                            <FacetToggleChip
                              key={`p-${p.label}`}
                              kind="parody"
                              label={p.label}
                              count={p.count}
                              includeFacets={includeFacets}
                              excludeFacets={excludeFacets}
                              onToggle={() => cycleFacetFilter("parody", p.label)}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {facetCatalog.characters.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          <User className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                          <span>Nhân vật</span>
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {facetCatalog.characters.slice(0, 20).map((ch) => (
                            <FacetToggleChip
                              key={`c-${ch.label}`}
                              kind="char"
                              label={ch.label}
                              count={ch.count}
                              includeFacets={includeFacets}
                              excludeFacets={excludeFacets}
                              onToggle={() => cycleFacetFilter("char", ch.label)}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {facetCatalog.tags.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          <Tag className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                          <span>Thể loại</span>
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {facetCatalog.tags.slice(0, 30).map((t) => (
                            <FacetToggleChip
                              key={`t-${t.label}`}
                              kind="tag"
                              label={t.label}
                              count={t.count}
                              includeFacets={includeFacets}
                              excludeFacets={excludeFacets}
                              onToggle={() => cycleFacetFilter("tag", t.label)}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {filteredComics.length === 0 ? (
                  <DriveEmptyOrDiagnostic
                    comicsCount={comics.length}
                    isDemo={isDemo}
                    diag={activeDiag}
                  />
                ) : (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
                      {filteredComics.slice(0, libLimit).map((comic, idx) => (
                        <MimiComicCard
                          key={comic.id}
                          comic={comic}
                          meta={resolvedMetaById[comic.id]}
                          progress={progressMap[comic.id]}
                          isFavorite={Boolean(favoritesMap[comic.id])}
                          priority={idx < 5}
                          onSelectFacet={jumpToFacet}
                          onOpenAlbumPicker={setAlbumPickerComic}
                              onOpenPackPicker={openPackForComic}
                        />
                      ))}
                    </div>
                    {filteredComics.length > libLimit && (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          onClick={() => setLibLimit((n) => n + 40)}
                          className="flex h-10 items-center gap-2 rounded-full border border-[#ff79c6]/40 bg-[#ff79c6]/10 px-6 text-xs font-bold text-[#ff79c6] hover:bg-[#ff79c6] hover:text-zinc-950 transition cursor-pointer"
                        >
                          <span>
                            Hiển thị thêm ({Math.min(40, filteredComics.length - libLimit)} / còn{" "}
                            {filteredComics.length - libLimit} truyện)
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* SECTION: GENRES A–Z (/genres MimiHentai style) */}
            {section === "genres" && (
              <section className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                      Thể Loại &amp; Parody A–Z
                    </h1>
                    <p className="text-xs text-zinc-400">
                      Bấm vào bất kỳ mục nào để lọc toàn bộ truyện tương ứng
                    </p>
                  </div>
                  <div className="flex rounded-full border border-white/10 bg-zinc-900 p-1">
                    {(
                      [
                        { id: "tag", label: `Thể loại (${facetCatalog.tags.length})` },
                        { id: "parody", label: `Parody (${facetCatalog.parodies.length})` },
                        { id: "char", label: `Nhân vật (${facetCatalog.characters.length})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setGenreTab(t.id)}
                        className={`rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                          genreTab === t.id
                            ? "bg-[#ff79c6] text-zinc-950"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* A–Z Anchor Strip */}
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/5 bg-zinc-900/50 p-2.5">
                  {groupedGenres.map((g) => (
                    <a
                      key={g.letter}
                      href={`#genre-${g.letter}`}
                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800/80 text-xs font-bold text-zinc-200 hover:bg-[#ff79c6] hover:text-zinc-950 transition"
                    >
                      {g.letter}
                    </a>
                  ))}
                </div>

                {groupedGenres.length === 0 ? (
                  <div className="rounded-2xl border border-white/5 bg-zinc-900/40 p-10 text-center space-y-3">
                    <p className="text-sm text-zinc-300">
                      Chưa có dữ liệu Tag/Parody/Nhân vật cho mục này.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowTagManager(true)}
                      className="inline-flex h-9 items-center gap-2 rounded-full bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 cursor-pointer"
                    >
                      <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Quét AI Tag ngay</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {groupedGenres.map((grp) => (
                      <div key={grp.letter} id={`genre-${grp.letter}`} className="space-y-2.5">
                        <h2 className="flex items-center gap-2 text-base font-black text-[#ff79c6]">
                          <span># {grp.letter}</span>
                          <span className="h-px flex-1 bg-white/5" />
                        </h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                          {grp.items.map((item, idx) => (
                            <button
                              key={item.label}
                              type="button"
                              onClick={() => jumpToFacet(genreTab, item.label)}
                              className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-zinc-900/50 px-3 py-2.5 text-left hover:border-[#ff79c6]/40 hover:bg-zinc-900 transition cursor-pointer group"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="font-mono text-[11px] text-zinc-500">
                                  {String(idx + 1).padStart(2, "0")}
                                </span>
                                <span className="truncate text-xs font-semibold text-zinc-100 group-hover:text-[#ff79c6]">
                                  {item.label}
                                </span>
                              </div>
                              <span className="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                                {item.count} truyện
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECTION: SAVED COMICS */}
            {section === "saved" && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                    Truyện Đã Lưu ({savedComics.length})
                  </h1>
                </div>
                {savedComics.length === 0 ? (
                  <div className="rounded-2xl border border-white/5 bg-zinc-900/40 p-10 text-center space-y-2">
                    <p className="text-sm font-semibold text-zinc-200">
                      Bạn chưa lưu bộ truyện nào
                    </p>
                    <p className="text-xs text-zinc-400">
                      Bấm biểu tượng trái tim trên bìa truyện để lưu lại đây.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
                    {savedComics.map((comic) => (
                      <MimiComicCard
                        key={comic.id}
                        comic={comic}
                        meta={resolvedMetaById[comic.id]}
                        progress={progressMap[comic.id]}
                        isFavorite={true}
                        onSelectFacet={jumpToFacet}
                        onOpenAlbumPicker={setAlbumPickerComic}
                              onOpenPackPicker={openPackForComic}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* SECTION: ALBUMS (/albums MimiHentai style with Reactions) */}
            {section === "albums" && (
              <section className="space-y-5">
                {selectedAlbum ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveAlbumId(null)}
                          className="flex h-9 items-center gap-1 rounded-full border border-white/10 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:border-white/25 cursor-pointer"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          <span>Tất cả Album</span>
                        </button>
                        <div>
                          <h1 className="text-xl font-black text-white">{selectedAlbum.name}</h1>
                          {selectedAlbum.description && (
                            <p className="text-xs text-zinc-400">{selectedAlbum.description}</p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          deleteAlbum(selectedAlbum.id);
                          setActiveAlbumId(null);
                        }}
                        className="flex h-9 items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Xóa Album</span>
                      </button>
                    </div>

                    {/* Reaction Bar on Album */}
                    <div className="flex flex-wrap items-center gap-2">
                      {REACTION_EMOJIS.map((emoji) => {
                        const cnt = reactionsMap[selectedAlbum.id]?.[emoji] ?? 0;
                        const active = (myReactionsMap[selectedAlbum.id] ?? []).includes(emoji);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => toggleReaction(selectedAlbum.id, emoji)}
                            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                              active
                                ? "border-[#ff79c6] bg-[#ff79c6]/20 text-white"
                                : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-white/25"
                            }`}
                          >
                            <span className="rx-emoji">{emoji}</span>
                            {cnt > 0 && <span className="font-mono">{cnt}</span>}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
                      {selectedAlbum.comicIds
                        .map((cid) => comicById[cid])
                        .filter((c): c is ComicSeries => Boolean(c))
                        .map((comic) => (
                          <div key={comic.id} className="relative">
                            <MimiComicCard
                              comic={comic}
                              meta={resolvedMetaById[comic.id]}
                              progress={progressMap[comic.id]}
                              isFavorite={Boolean(favoritesMap[comic.id])}
                              onSelectFacet={jumpToFacet}
                            />
                            <button
                              type="button"
                              onClick={() => toggleComicInAlbum(selectedAlbum.id, comic.id)}
                              title="Gỡ khỏi album"
                              className="absolute right-2 top-9 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/80 text-zinc-300 hover:text-red-400 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                          Album Cá Nhân ({albums.length})
                        </h1>
                        <p className="text-xs text-zinc-400">
                          Sắp xếp truyện theo gu riêng như bộ sưu tập MimiHentai
                        </p>
                      </div>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newAlbumTitle.trim()) return;
                        createAlbum(newAlbumTitle, newAlbumDesc);
                        setNewAlbumTitle("");
                        setNewAlbumDesc("");
                      }}
                      className="flex flex-col sm:flex-row gap-2 rounded-2xl border border-white/10 bg-zinc-900/50 p-3.5"
                    >
                      <input
                        type="text"
                        value={newAlbumTitle}
                        onChange={(e) => setNewAlbumTitle(e.target.value)}
                        placeholder="Tên Album mới (vd: Art Siêu Đẹp, Vanilla Ngọt Ngào)..."
                        className="h-10 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newAlbumDesc}
                        onChange={(e) => setNewAlbumDesc(e.target.value)}
                        placeholder="Mô tả ngắn (tùy chọn)..."
                        className="h-10 sm:w-56 rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newAlbumTitle.trim()}
                        className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 hover:bg-[#ff92d0] disabled:opacity-45 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Tạo Album</span>
                      </button>
                    </form>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {albums.map((alb) => {
                        const thumbs = alb.comicIds
                          .map((cid) => comicById[cid]?.coverUrl)
                          .filter(Boolean)
                          .slice(0, 3);
                        return (
                          <button
                            key={alb.id}
                            type="button"
                            onClick={() => setActiveAlbumId(alb.id)}
                            className="flex flex-col justify-between gap-3 rounded-2xl border border-white/5 bg-zinc-900/50 p-4 text-left hover:border-[#ff79c6]/40 transition cursor-pointer group"
                          >
                            <div className="flex gap-2">
                              <div className="flex -space-x-4">
                                {thumbs.length > 0 ? (
                                  thumbs.map((src, i) => (
                                    <img
                                      key={i}
                                      src={withThumbWidth(src, 260)}
                                      alt=""
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      onError={(e) => handleCdnImageError(e, src, 260)}
                                      className="h-16 w-12 rounded-lg border border-zinc-950 object-cover shadow"
                                    />
                                  ))
                                ) : (
                                  <div className="flex h-16 w-12 items-center justify-center rounded-lg bg-zinc-800 text-zinc-500">
                                    <FolderHeart className="h-5 w-5" aria-hidden="true" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1 pl-2">
                                <p className="truncate text-sm font-black text-white group-hover:text-[#ff79c6]">
                                  {alb.name}
                                </p>
                                <p className="text-xs text-zinc-400">
                                  {alb.comicIds.length} truyện
                                </p>
                                {alb.description && (
                                  <p className="mt-1 line-clamp-2 text-[11px] text-zinc-400">
                                    {alb.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* SECTION: WEEKLY QUOTA CALENDAR & NUT TRACKER */}
            {section === "calendar" && (
              <QuotaCalendarSection
                comics={comics}
                resolvedMetaById={resolvedMetaById}
              />
            )}

            {/* SECTION: READING HISTORY */}
            {section === "history" && (
              <section className="space-y-4">
                <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
                  Lịch Sử Đọc ({continueList.length})
                </h1>
                {continueList.length === 0 ? (
                  <div className="rounded-2xl border border-white/5 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
                    Bạn chưa đọc bộ nào gần đây.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {continueList.map((item) => {
                      const pct = Math.min(
                        100,
                        Math.max(
                          4,
                          Math.round(
                            ((item.pageIndex + 1) / Math.max(1, item.totalPages)) * 100
                          )
                        )
                      );
                      return (
                        <div
                          key={item.comicId}
                          className="flex items-center gap-3 rounded-xl border border-white/5 bg-zinc-900/60 p-3"
                        >
                          <Link
                            href={`/read/${encodeURIComponent(item.comicId)}/${encodeURIComponent(
                              item.chapterId
                            )}`}
                            className="flex min-w-0 flex-1 items-center gap-3"
                          >
                            <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                              {item.coverUrl && (
                                <img
                                  src={withThumbWidth(item.coverUrl, 260)}
                                  alt={item.comicTitle}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => handleCdnImageError(e, item.coverUrl, 260)}
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="truncate text-sm font-bold text-white">
                                {comicById[item.comicId]
                                  ? resolveComicTitle(comicById[item.comicId], resolvedMetaById)
                                  : item.comicTitle}
                              </p>
                              <p className="truncate text-xs text-[#ff79c6]">
                                {item.chapterName}
                              </p>
                              <p className="text-[11px] font-mono text-zinc-400">
                                Trang {item.pageIndex + 1}/{item.totalPages} ({pct}%)
                              </p>
                            </div>
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeReadingProgress(item.comicId)}
                            aria-label="Xóa khỏi lịch sử"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      </div>

      {/* Mobile MimiHentai Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#09090b]/95 backdrop-blur-lg app-bottom-bar"
      >
        <div className="grid grid-cols-5">
          {(
            [
              { id: "home", label: "Trang chủ", icon: Home },
              { id: "lib", label: "Thư viện", icon: LayoutGrid },
              { id: "genres", label: "Thể loại", icon: Tag },
              { id: "saved", label: "Đã lưu", icon: Bookmark },
              { id: "albums", label: "Album", icon: FolderHeart },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const savedCount = item.id === "saved" ? Object.keys(favoritesMap).length : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (section === item.id) {
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  } else {
                    setSection(item.id);
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }
                }}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold active:scale-95 transition cursor-pointer ${
                  active ? "text-[#ff79c6]" : "text-zinc-400"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-[#ff79c6]"
                  />
                )}
                <div className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {savedCount > 0 && (
                    <span className="absolute -right-2 -top-1 rounded-full bg-[#ff79c6] px-1 text-[9px] font-black leading-tight text-zinc-950">
                      {savedCount > 99 ? "99+" : savedCount}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Tools & Settings Bottom Sheet */}
      {showMobileTools && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Công cụ & cài đặt"
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/75 backdrop-blur-sm"
          onClick={() => setShowMobileTools(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl border-t border-white/10 bg-zinc-950 p-4 safe-bottom space-y-4 shadow-2xl"
          >
            <div className="flex justify-center pb-1" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-black uppercase tracking-wide text-white">
                Công cụ & Tiện ích
              </h2>
              <button
                type="button"
                onClick={() => setShowMobileTools(false)}
                aria-label="Đóng"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {continueList[0] && (
              <Link
                href={`/read/${encodeURIComponent(continueList[0].comicId)}/${encodeURIComponent(
                  continueList[0].chapterId
                )}`}
                onClick={() => setShowMobileTools(false)}
                className="flex items-center gap-3 rounded-xl border border-[#ff79c6]/35 bg-[#ff79c6]/10 p-2.5 active:scale-98 transition"
              >
                <Play className="h-4 w-4 shrink-0 fill-current text-[#ff79c6]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">
                    Đọc tiếp:{" "}
                    {comicById[continueList[0].comicId]
                      ? resolveComicTitle(comicById[continueList[0].comicId], resolvedMetaById)
                      : continueList[0].comicTitle}
                  </p>
                  <p className="truncate text-[11px] text-[#ff79c6]">
                    {continueList[0].chapterName} · Trang {continueList[0].pageIndex + 1}/
                    {continueList[0].totalPages}
                  </p>
                </div>
              </Link>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowMobileTools(false);
                  handleRandomRead();
                }}
                className="flex h-12 items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-100 active:scale-95 transition cursor-pointer"
              >
                <Shuffle className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                <span>Đọc ngẫu nhiên</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileTools(false);
                  setSection("history");
                }}
                className="flex h-12 items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-100 active:scale-95 transition cursor-pointer"
              >
                <History className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Lịch sử đọc</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileTools(false);
                  setShowWheel(true);
                }}
                className="flex h-12 items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-100 active:scale-95 transition cursor-pointer"
              >
                <Dices className="h-4 w-4 text-violet-400" aria-hidden="true" />
                <span>Vòng quay Gacha</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileTools(false);
                  setSection("calendar");
                }}
                className="flex h-12 items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-100 active:scale-95 transition cursor-pointer"
              >
                <Calendar className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                <span>Lịch &amp; Hạn mức</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileTools(false);
                  setTagManagerMode("rename");
                  setShowTagManager(true);
                }}
                className="relative flex h-12 items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-100 active:scale-95 transition cursor-pointer"
              >
                <Wand2 className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                <span>AI Đổi tên</span>
                {unrenamedCount > 0 && (
                  <span className="ml-auto rounded-full bg-[#ff79c6] px-1.5 text-[10px] font-black text-zinc-950">
                    {unrenamedCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileTools(false);
                  setTagManagerMode("tag");
                  setShowTagManager(true);
                }}
                className="relative flex h-12 items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-900 px-3.5 text-xs font-bold text-zinc-100 active:scale-95 transition cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <span>AI Quét Tag</span>
                {untaggedCount > 0 && (
                  <span className="ml-auto rounded-full bg-emerald-400 px-1.5 text-[10px] font-black text-zinc-950">
                    {untaggedCount}
                  </span>
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowMobileTools(false);
                setShowSettingsModal(true);
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff79c6] text-xs font-black text-zinc-950 active:scale-98 transition cursor-pointer"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Cài đặt đọc truyện &amp; giao diện</span>
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {showSearchModal && (
        <MimiSearchModal
          comics={comics}
          resolvedMetaById={resolvedMetaById}
          topTags={facetCatalog.tags}
          topParodies={facetCatalog.parodies}
          onSelectFacet={jumpToFacet}
          onOpenAdvancedSearch={(q) => {
            if (q) setQuery(q);
            setShowAdvFilter(true);
            setSection("lib");
          }}
          onClose={() => setShowSearchModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsSheet
          prefs={prefs}
          onChange={(next) => saveReaderPrefs(next)}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {albumPickerComic && (
        <AlbumPickerModal
          comic={albumPickerComic}
          onClose={() => setAlbumPickerComic(null)}
        />
      )}

      {showWheel && (
        <CharacterWheelModal
          comics={comics}
          metaMap={metaMap}
          progressMap={progressMap}
          readChaptersMap={readChaptersMap}
          onSelectFilter={(kind, val) => jumpToFacet(kind, val)}
          onOpenTagManager={() => setShowTagManager(true)}
          onClose={() => setShowWheel(false)}
        />
      )}

      {showTagManager && (
        <TagManagerModal
          comics={comics}
          metaMap={metaMap}
          initialMode={tagManagerMode}
          onClose={() => setShowTagManager(false)}
        />
      )}

      {showPackModal && (
        <PackBuilderModal
          comics={comics}
          resolvedMetaById={resolvedMetaById}
          initialComic={packInitialComic}
          onClose={() => {
            setShowPackModal(false);
            setPackInitialComic(null);
          }}
        />
      )}
    </div>
  );
}

function FacetToggleChip({
  kind,
  label,
  count,
  includeFacets,
  excludeFacets,
  onToggle,
}: {
  kind: "tag" | "parody" | "char";
  label: string;
  count: number;
  includeFacets: FacetKey[];
  excludeFacets: FacetKey[];
  onToggle: () => void;
}) {
  const key = `${kind}:${label}`.toLowerCase();
  const isInc = includeFacets.some((f) => f.toLowerCase() === key);
  const isExc = excludeFacets.some((f) => f.toLowerCase() === key);
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
        isInc
          ? "border-[#ff79c6] bg-[#ff79c6]/20 text-[#ff79c6]"
          : isExc
            ? "border-red-500/60 bg-red-500/15 text-red-300 line-through"
            : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-white/25"
      }`}
    >
      <span>{isInc ? "+ " : isExc ? "− " : ""}{label}</span>
      <span className="font-mono text-[10px] opacity-65">{count}</span>
    </button>
  );
}

function DriveEmptyOrDiagnostic({
  comicsCount,
  isDemo,
  diag,
}: {
  comicsCount: number;
  isDemo: boolean;
  diag?: DriveDiagnostic;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-6 sm:p-8 space-y-4">
      <div className="text-center space-y-1">
        <p className="text-sm font-semibold text-zinc-100">
          {comicsCount === 0 && !isDemo
            ? "Chưa đọc được truyện nào từ Google Drive"
            : "Không tìm thấy truyện phù hợp"}
        </p>
        <p className="text-xs text-zinc-400">
          {comicsCount === 0 && !isDemo
            ? "Kiểm tra thông tin chẩn đoán kết nối Drive bên dưới rồi bấm Đồng bộ lại."
            : "Thử đổi từ khóa hoặc bộ lọc khác."}
        </p>
      </div>

      {!isDemo && comicsCount === 0 && diag && (
        <div className="mx-auto max-w-xl rounded-xl border border-white/10 bg-black/50 p-4 text-xs space-y-2 text-zinc-300">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Chẩn đoán Google Drive</span>
          </div>
          <div className="space-y-1 font-mono text-[11px] leading-relaxed">
            <p>
              • Folder ID: <span className="text-zinc-100">{diag.rootFolderId}</span>
              {diag.rootFolderName && (
                <span className="text-emerald-400"> ({diag.rootFolderName})</span>
              )}
            </p>
            <p>
              • Xác thực: <span className="text-zinc-100">{diag.authMode}</span>
              {diag.serviceAccountEmail && (
                <span className="text-sky-300"> — {diag.serviceAccountEmail}</span>
              )}
            </p>
            {diag.error ? (
              <p className="text-rose-400 pt-1">• Lỗi API: {diag.error}</p>
            ) : (
              <p>
                • Trong thư mục gốc thấy:{" "}
                <span className="text-zinc-100">
                  {diag.subFolderCount} thư mục con, {diag.imageFileCount} ảnh trực tiếp
                </span>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
