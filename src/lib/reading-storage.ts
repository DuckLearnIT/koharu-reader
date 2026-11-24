import type { ComicSeries, ComicTagMeta, ReadingProgress } from "@/types/comic";

const PROGRESS_KEY = "koharu_reader_progress_v1";
const PREFS_KEY = "koharu_reader_prefs_v1";
const READ_CHAPS_KEY = "koharu_reader_read_chapters_v1";
const FAVORITES_KEY = "koharu_reader_favorites_v1";
const UI_THEME_KEY = "koharu_reader_ui_theme_v1";
const COMIC_META_KEY = "koharu_reader_meta_v1";
const AI_KEY_STORAGE = "koharu_reader_ai_key_v1";
const PAGE_BOOKMARKS_KEY = "koharu_reader_page_bookmarks_v1";
const STORAGE_EVENT = "koharu-reader-storage-change";

export type ReadingMode = "vertical" | "paged-ltr" | "paged-rtl";
export type PageFitMode = "screen" | "width";
export type UiTheme = "obsidian" | "lagoon-ascii" | "sakura-ascii";
export type ReaderBg = "black" | "zinc" | "sepia";

export interface ReaderPrefs {
  readingMode: ReadingMode;
  pageGap: 0 | 6 | 16;
  widthMode: "full" | "padded" | "compact";
  pageFit: PageFitMode;
  brightness: 100 | 85 | 70 | 55;
  warmTint: 0 | 15 | 30;
  readerBg?: ReaderBg;
  showPageBadge: boolean;
  autoScrollSpeed: 1 | 2 | 3;
  tapToScroll?: boolean;
  keepAwake?: boolean;
  contrast?: 100 | 110 | 120;
}

export interface UserAlbum {
  id: string;
  name: string;
  description: string;
  comicIds: string[];
  createdAt: number;
  updatedAt: number;
}

export const REACTION_EMOJIS = ["👍", "❤️", "🔥", "🥵", "💎"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const DEFAULT_PREFS: ReaderPrefs = {
  readingMode: "vertical",
  pageGap: 0,
  widthMode: "full",
  pageFit: "screen",
  brightness: 100,
  warmTint: 0,
  readerBg: "black",
  showPageBadge: true,
  autoScrollSpeed: 1,
  tapToScroll: false,
  keepAwake: true,
  contrast: 100,
};

export const EMPTY_PROGRESS: Record<string, ReadingProgress> = {};
export const EMPTY_READ_CHAPS: Record<string, string[]> = {};
export const EMPTY_FAVORITES: Record<string, boolean> = {};
export const EMPTY_COMIC_META: Record<string, ComicTagMeta> = {};
export const EMPTY_ALBUMS: UserAlbum[] = [];
export const EMPTY_REACTIONS: Record<string, Record<string, number>> = {};
export const EMPTY_MY_REACTIONS: Record<string, string[]> = {};
export const EMPTY_PAGE_BOOKMARKS: Record<string, number[]> = {};
export const DEFAULT_UI_THEME: UiTheme = "obsidian";

let cachedProgressRaw: string | null = null;
let cachedProgressVal: Record<string, ReadingProgress> = EMPTY_PROGRESS;

let cachedReadRaw: string | null = null;
let cachedReadVal: Record<string, string[]> = EMPTY_READ_CHAPS;

let cachedPrefsRaw: string | null = null;
let cachedPrefsVal: ReaderPrefs = DEFAULT_PREFS;

let cachedFavRaw: string | null = null;
let cachedFavVal: Record<string, boolean> = EMPTY_FAVORITES;

let cachedMetaRaw: string | null = null;
let cachedMetaVal: Record<string, ComicTagMeta> = EMPTY_COMIC_META;

let cachedPageBookmarksRaw: string | null = null;
let cachedPageBookmarksVal: Record<string, number[]> = EMPTY_PAGE_BOOKMARKS;

let cachedThemeVal: UiTheme = DEFAULT_UI_THEME;

export function loadUiTheme(): UiTheme {
  if (typeof window === "undefined") return DEFAULT_UI_THEME;
  try {
    const raw = localStorage.getItem(UI_THEME_KEY);
    if (raw === "obsidian" || raw === "lagoon-ascii" || raw === "sakura-ascii") {
      cachedThemeVal = raw;
    } else {
      cachedThemeVal = DEFAULT_UI_THEME;
    }
    return cachedThemeVal;
  } catch {
    return DEFAULT_UI_THEME;
  }
}

export function saveUiTheme(theme: UiTheme): void {
  if (typeof window === "undefined") return;
  try {
    cachedThemeVal = theme;
    localStorage.setItem(UI_THEME_KEY, theme);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function subscribeStorage(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(STORAGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(STORAGE_EVENT, handler);
  };
}

function notifyStorageChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(STORAGE_EVENT));
  }
}

export function loadAllProgress(): Record<string, ReadingProgress> {
  if (typeof window === "undefined") return EMPTY_PROGRESS;
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw === cachedProgressRaw) return cachedProgressVal;
    cachedProgressRaw = raw;
    cachedProgressVal = raw
      ? (JSON.parse(raw) as Record<string, ReadingProgress>)
      : EMPTY_PROGRESS;
    return cachedProgressVal;
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function loadReadChapters(): Record<string, string[]> {
  if (typeof window === "undefined") return EMPTY_READ_CHAPS;
  try {
    const raw = localStorage.getItem(READ_CHAPS_KEY);
    if (raw === cachedReadRaw) return cachedReadVal;
    cachedReadRaw = raw;
    cachedReadVal = raw
      ? (JSON.parse(raw) as Record<string, string[]>)
      : EMPTY_READ_CHAPS;
    return cachedReadVal;
  } catch {
    return EMPTY_READ_CHAPS;
  }
}

export function loadReaderPrefs(): ReaderPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw === cachedPrefsRaw) return cachedPrefsVal;
    cachedPrefsRaw = raw;
    cachedPrefsVal = raw
      ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<ReaderPrefs>) }
      : DEFAULT_PREFS;
    return cachedPrefsVal;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function loadFavorites(): Record<string, boolean> {
  if (typeof window === "undefined") return EMPTY_FAVORITES;
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (raw === cachedFavRaw) return cachedFavVal;
    cachedFavRaw = raw;
    cachedFavVal = raw
      ? (JSON.parse(raw) as Record<string, boolean>)
      : EMPTY_FAVORITES;
    return cachedFavVal;
  } catch {
    return EMPTY_FAVORITES;
  }
}

export function saveReadingProgress(progress: ReadingProgress): void {
  if (typeof window === "undefined") return;
  try {
    const all = { ...loadAllProgress(), [progress.comicId]: progress };
    const nextRaw = JSON.stringify(all);
    cachedProgressRaw = nextRaw;
    cachedProgressVal = all;
    localStorage.setItem(PROGRESS_KEY, nextRaw);

    const chaps = { ...loadReadChapters() };
    const existing = chaps[progress.comicId] ?? [];
    if (!existing.includes(progress.chapterId)) {
      chaps[progress.comicId] = [...existing, progress.chapterId];
      const nextReadRaw = JSON.stringify(chaps);
      cachedReadRaw = nextReadRaw;
      cachedReadVal = chaps;
      localStorage.setItem(READ_CHAPS_KEY, nextReadRaw);
    }
    notifyStorageChange();
  } catch {
    // Ignore quota errors in private mode
  }
}

export function removeReadingProgress(comicId: string): void {
  if (typeof window === "undefined") return;
  try {
    const all = { ...loadAllProgress() };
    if (!(comicId in all)) return;
    delete all[comicId];
    const nextRaw = JSON.stringify(all);
    cachedProgressRaw = nextRaw;
    cachedProgressVal = all;
    localStorage.setItem(PROGRESS_KEY, nextRaw);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function setChapterReadState(
  comicId: string,
  chapterId: string,
  isRead: boolean
): void {
  if (typeof window === "undefined") return;
  try {
    const chaps = { ...loadReadChapters() };
    const existing = chaps[comicId] ?? [];
    if (isRead) {
      if (existing.includes(chapterId)) return;
      chaps[comicId] = [...existing, chapterId];
    } else {
      if (!existing.includes(chapterId)) return;
      chaps[comicId] = existing.filter((id) => id !== chapterId);
    }
    const nextRaw = JSON.stringify(chaps);
    cachedReadRaw = nextRaw;
    cachedReadVal = chaps;
    localStorage.setItem(READ_CHAPS_KEY, nextRaw);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function markAllChaptersRead(comicId: string, chapterIds: string[]): void {
  if (typeof window === "undefined") return;
  try {
    const chaps = { ...loadReadChapters(), [comicId]: [...chapterIds] };
    const nextRaw = JSON.stringify(chaps);
    cachedReadRaw = nextRaw;
    cachedReadVal = chaps;
    localStorage.setItem(READ_CHAPS_KEY, nextRaw);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function toggleFavorite(comicId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const favs = { ...loadFavorites() };
    const next = !favs[comicId];
    if (next) {
      favs[comicId] = true;
    } else {
      delete favs[comicId];
    }
    const nextRaw = JSON.stringify(favs);
    cachedFavRaw = nextRaw;
    cachedFavVal = favs;
    localStorage.setItem(FAVORITES_KEY, nextRaw);
    notifyStorageChange();
    return next;
  } catch {
    return false;
  }
}

export function makeChapterKey(comicId: string, chapterId: string): string {
  return `${comicId}::${chapterId}`;
}

export function loadPageBookmarks(): Record<string, number[]> {
  if (typeof window === "undefined") return EMPTY_PAGE_BOOKMARKS;
  try {
    const raw = localStorage.getItem(PAGE_BOOKMARKS_KEY);
    if (raw === cachedPageBookmarksRaw) return cachedPageBookmarksVal;
    cachedPageBookmarksRaw = raw;
    cachedPageBookmarksVal = raw
      ? (JSON.parse(raw) as Record<string, number[]>)
      : EMPTY_PAGE_BOOKMARKS;
    return cachedPageBookmarksVal;
  } catch {
    return EMPTY_PAGE_BOOKMARKS;
  }
}

export function togglePageBookmark(
  comicId: string,
  chapterId: string,
  pageIndex: number
): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = makeChapterKey(comicId, chapterId);
    const all = { ...loadPageBookmarks() };
    const current = all[key] ?? [];
    const exists = current.includes(pageIndex);
    if (exists) {
      const filtered = current.filter((p) => p !== pageIndex);
      if (filtered.length > 0) {
        all[key] = filtered;
      } else {
        delete all[key];
      }
    } else {
      all[key] = [...current, pageIndex].sort((a, b) => a - b);
    }
    const nextRaw = JSON.stringify(all);
    cachedPageBookmarksRaw = nextRaw;
    cachedPageBookmarksVal = all;
    localStorage.setItem(PAGE_BOOKMARKS_KEY, nextRaw);
    notifyStorageChange();
    return !exists;
  } catch {
    return false;
  }
}

export function saveReaderPrefs(prefs: ReaderPrefs): void {
  if (typeof window === "undefined") return;
  try {
    const nextRaw = JSON.stringify(prefs);
    cachedPrefsRaw = nextRaw;
    cachedPrefsVal = prefs;
    localStorage.setItem(PREFS_KEY, nextRaw);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function loadAllComicMeta(): Record<string, ComicTagMeta> {
  if (typeof window === "undefined") return EMPTY_COMIC_META;
  try {
    const raw = localStorage.getItem(COMIC_META_KEY);
    if (raw === cachedMetaRaw) return cachedMetaVal;
    cachedMetaRaw = raw;
    cachedMetaVal = raw
      ? (JSON.parse(raw) as Record<string, ComicTagMeta>)
      : EMPTY_COMIC_META;
    return cachedMetaVal;
  } catch {
    return EMPTY_COMIC_META;
  }
}

export function saveComicMeta(comicId: string, meta: ComicTagMeta): void {
  if (typeof window === "undefined") return;
  try {
    const all = { ...loadAllComicMeta(), [comicId]: meta };
    const nextRaw = JSON.stringify(all);
    cachedMetaRaw = nextRaw;
    cachedMetaVal = all;
    localStorage.setItem(COMIC_META_KEY, nextRaw);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function saveBulkComicMeta(entries: Record<string, ComicTagMeta>): void {
  if (typeof window === "undefined") return;
  try {
    const all = { ...loadAllComicMeta(), ...entries };
    const nextRaw = JSON.stringify(all);
    cachedMetaRaw = nextRaw;
    cachedMetaVal = all;
    localStorage.setItem(COMIC_META_KEY, nextRaw);
    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}

export function splitParodies(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const parts = Array.isArray(raw) ? raw : String(raw).split(/[,;]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of parts) {
    const clean = String(item ?? "").trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function resolveComicMeta(
  comic: ComicSeries,
  localMap: Record<string, ComicTagMeta>
): ComicTagMeta {
  const local = localMap[comic.id];
  if (local) {
    return {
      displayTitle:
        local.displayTitle !== undefined
          ? local.displayTitle.trim() || undefined
          : comic.displayTitle?.trim() || undefined,
      parody: local.parody || comic.parody,
      characters:
        local.characters && local.characters.length > 0
          ? local.characters
          : comic.characters ?? [],
      tags:
        local.tags && local.tags.length > 0 ? local.tags : comic.tags ?? [],
      summary: local.summary || comic.summary,
      updatedAt: local.updatedAt,
      source: local.source ?? "ai",
    };
  }
  return {
    displayTitle: comic.displayTitle?.trim() || undefined,
    parody: comic.parody,
    characters: comic.characters ?? [],
    tags: comic.tags ?? [],
    summary: comic.summary,
    source:
      comic.displayTitle || comic.parody || comic.characters?.length
        ? "drive-meta"
        : undefined,
  };
}

export function resolveComicTitle(
  comic: Pick<ComicSeries, "id" | "title" | "displayTitle">,
  metaOrMap?: ComicTagMeta | Record<string, ComicTagMeta>
): string {
  if (!metaOrMap) {
    return comic.displayTitle?.trim() || comic.title;
  }
  const meta =
    "characters" in metaOrMap && Array.isArray(metaOrMap.characters)
      ? (metaOrMap as ComicTagMeta)
      : (metaOrMap as Record<string, ComicTagMeta>)[comic.id];
  return meta?.displayTitle?.trim() || comic.displayTitle?.trim() || comic.title;
}

export function saveBulkDisplayTitles(
  comics: ComicSeries[],
  titlesById: Record<string, string>,
  source: "ai" | "manual" = "ai"
): void {
  if (typeof window === "undefined") return;
  const existing = loadAllComicMeta();
  const byId = new Map(comics.map((c) => [c.id, c]));
  const updates: Record<string, ComicTagMeta> = {};
  const now = Date.now();
  for (const [comicId, rawTitle] of Object.entries(titlesById)) {
    const clean = rawTitle.trim();
    const comic = byId.get(comicId);
    const cur = comic ? resolveComicMeta(comic, existing) : existing[comicId];
    updates[comicId] = {
      parody: cur?.parody,
      characters: cur?.characters ?? [],
      tags: cur?.tags ?? [],
      summary: cur?.summary,
      displayTitle: clean,
      updatedAt: now,
      source,
    };
  }
  if (Object.keys(updates).length > 0) {
    saveBulkComicMeta(updates);
  }
}

export function loadAiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(AI_KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveAiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const clean = key.trim();
    if (clean) {
      localStorage.setItem(AI_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(AI_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

const DEEPSEEK_KEY_STORAGE = "koharu_reader_deepseek_key_v1";
const AI_PROVIDER_STORAGE = "koharu_reader_ai_provider_v1";

export type AiTagProvider = "auto" | "gemini" | "deepseek";

export function loadDeepSeekKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(DEEPSEEK_KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveDeepSeekKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const clean = key.trim();
    if (clean) {
      localStorage.setItem(DEEPSEEK_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(DEEPSEEK_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadAiProvider(): AiTagProvider {
  if (typeof window === "undefined") return "auto";
  try {
    const val = localStorage.getItem(AI_PROVIDER_STORAGE);
    if (val === "gemini" || val === "deepseek") return val;
    return "auto";
  } catch {
    return "auto";
  }
}

export function saveAiProvider(provider: AiTagProvider): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(AI_PROVIDER_STORAGE, provider);
  } catch {
    // Ignore storage errors
  }
}

const AI_MODEL_STORAGE = "koharu_reader_ai_model_v1";

export function loadAiModel(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(AI_MODEL_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveAiModel(model: string): void {
  if (typeof window === "undefined") return;
  try {
    const clean = model.trim();
    if (clean) {
      localStorage.setItem(AI_MODEL_STORAGE, clean);
    } else {
      localStorage.removeItem(AI_MODEL_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

const ALBUMS_KEY = "koharu_reader_albums_v1";
const REACTIONS_KEY = "koharu_reader_reactions_v1";
const MY_REACTIONS_KEY = "koharu_reader_my_reactions_v1";

let cachedAlbumsRaw: string | null = null;
let cachedAlbumsVal: UserAlbum[] = EMPTY_ALBUMS;

let cachedReactionsRaw: string | null = null;
let cachedReactionsVal: Record<string, Record<string, number>> = EMPTY_REACTIONS;

let cachedMyRxRaw: string | null = null;
let cachedMyRxVal: Record<string, string[]> = EMPTY_MY_REACTIONS;

export function loadAlbums(): UserAlbum[] {
  if (typeof window === "undefined") return EMPTY_ALBUMS;
  try {
    const raw = localStorage.getItem(ALBUMS_KEY);
    if (raw === cachedAlbumsRaw) return cachedAlbumsVal;
    cachedAlbumsRaw = raw;
    cachedAlbumsVal = raw ? (JSON.parse(raw) as UserAlbum[]) : EMPTY_ALBUMS;
    return cachedAlbumsVal;
  } catch {
    return EMPTY_ALBUMS;
  }
}

function writeAlbums(next: UserAlbum[]): void {
  const nextRaw = JSON.stringify(next);
  cachedAlbumsRaw = nextRaw;
  cachedAlbumsVal = next;
  localStorage.setItem(ALBUMS_KEY, nextRaw);
  notifyStorageChange();
}

export function createAlbum(
  name: string,
  description = "",
  initialComicId?: string
): UserAlbum {
  const now = Date.now();
  const album: UserAlbum = {
    id: `alb_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || "Album mới",
    description: description.trim(),
    comicIds: initialComicId ? [initialComicId] : [],
    createdAt: now,
    updatedAt: now,
  };
  if (typeof window !== "undefined") {
    try {
      writeAlbums([album, ...loadAlbums()]);
    } catch {
      // Ignore storage errors
    }
  }
  return album;
}

export function renameAlbum(albumId: string, name: string, description?: string): void {
  if (typeof window === "undefined") return;
  try {
    const next = loadAlbums().map((a) =>
      a.id === albumId
        ? {
            ...a,
            name: name.trim() || a.name,
            description: description !== undefined ? description.trim() : a.description,
            updatedAt: Date.now(),
          }
        : a
    );
    writeAlbums(next);
  } catch {
    // Ignore storage errors
  }
}

export function deleteAlbum(albumId: string): void {
  if (typeof window === "undefined") return;
  try {
    writeAlbums(loadAlbums().filter((a) => a.id !== albumId));
  } catch {
    // Ignore storage errors
  }
}

export function toggleComicInAlbum(albumId: string, comicId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    let added = false;
    const next = loadAlbums().map((a) => {
      if (a.id !== albumId) return a;
      const exists = a.comicIds.includes(comicId);
      added = !exists;
      return {
        ...a,
        comicIds: exists
          ? a.comicIds.filter((id) => id !== comicId)
          : [comicId, ...a.comicIds],
        updatedAt: Date.now(),
      };
    });
    writeAlbums(next);
    return added;
  } catch {
    return false;
  }
}

export function loadReactions(): Record<string, Record<string, number>> {
  if (typeof window === "undefined") return EMPTY_REACTIONS;
  try {
    const raw = localStorage.getItem(REACTIONS_KEY);
    if (raw === cachedReactionsRaw) return cachedReactionsVal;
    cachedReactionsRaw = raw;
    cachedReactionsVal = raw
      ? (JSON.parse(raw) as Record<string, Record<string, number>>)
      : EMPTY_REACTIONS;
    return cachedReactionsVal;
  } catch {
    return EMPTY_REACTIONS;
  }
}

export function loadMyReactions(): Record<string, string[]> {
  if (typeof window === "undefined") return EMPTY_MY_REACTIONS;
  try {
    const raw = localStorage.getItem(MY_REACTIONS_KEY);
    if (raw === cachedMyRxRaw) return cachedMyRxVal;
    cachedMyRxRaw = raw;
    cachedMyRxVal = raw
      ? (JSON.parse(raw) as Record<string, string[]>)
      : EMPTY_MY_REACTIONS;
    return cachedMyRxVal;
  } catch {
    return EMPTY_MY_REACTIONS;
  }
}

export function toggleReaction(targetId: string, emoji: string): void {
  if (typeof window === "undefined") return;
  try {
    const rx = { ...loadReactions() };
    const my = { ...loadMyReactions() };
    const mine = new Set(my[targetId] ?? []);
    const counts = { ...(rx[targetId] ?? {}) };
    if (mine.has(emoji)) {
      mine.delete(emoji);
      const nextCount = Math.max(0, (counts[emoji] ?? 1) - 1);
      if (nextCount > 0) {
        counts[emoji] = nextCount;
      } else {
        delete counts[emoji];
      }
    } else {
      mine.add(emoji);
      counts[emoji] = (counts[emoji] ?? 0) + 1;
    }
    rx[targetId] = counts;
    my[targetId] = Array.from(mine);

    const rxRaw = JSON.stringify(rx);
    cachedReactionsRaw = rxRaw;
    cachedReactionsVal = rx;
    localStorage.setItem(REACTIONS_KEY, rxRaw);

    const myRaw = JSON.stringify(my);
    cachedMyRxRaw = myRaw;
    cachedMyRxVal = my;
    localStorage.setItem(MY_REACTIONS_KEY, myRaw);

    notifyStorageChange();
  } catch {
    // Ignore storage errors
  }
}
