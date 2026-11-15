import type { ReadingProgress } from "@/types/comic";

const PROGRESS_KEY = "koharu_reader_progress_v1";
const PREFS_KEY = "koharu_reader_prefs_v1";
const READ_CHAPS_KEY = "koharu_reader_read_chapters_v1";
const STORAGE_EVENT = "koharu-reader-storage-change";

export interface ReaderPrefs {
  pageGap: 0 | 6 | 16;
  widthMode: "full" | "padded";
}

export const DEFAULT_PREFS: ReaderPrefs = {
  pageGap: 0,
  widthMode: "full",
};

export const EMPTY_PROGRESS: Record<string, ReadingProgress> = {};
export const EMPTY_READ_CHAPS: Record<string, string[]> = {};

let cachedProgressRaw: string | null = null;
let cachedProgressVal: Record<string, ReadingProgress> = EMPTY_PROGRESS;

let cachedReadRaw: string | null = null;
let cachedReadVal: Record<string, string[]> = EMPTY_READ_CHAPS;

let cachedPrefsRaw: string | null = null;
let cachedPrefsVal: ReaderPrefs = DEFAULT_PREFS;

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
    cachedProgressVal = raw ? (JSON.parse(raw) as Record<string, ReadingProgress>) : EMPTY_PROGRESS;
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
    cachedReadVal = raw ? (JSON.parse(raw) as Record<string, string[]>) : EMPTY_READ_CHAPS;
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
