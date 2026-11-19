"use client";

export interface PackItem {
  id: string;
  comicId: string;
  comicTitle: string;
  coverUrl: string;
  chapterId: string;
  chapterName: string;
  addedAt: number;
}

export interface NutRecord {
  id: string;
  timestamp: number;
  weekKey: string;
  comicId: string;
  comicTitle: string;
  coverUrl: string;
  chapterId?: string;
  chapterName?: string;
}

export interface QuotaSnapshot {
  weekKey: string;
  weekStartMs: number;
  nextResetMs: number;
  maxPerWeek: number;
  usedThisWeek: number;
  remaining: number;
  isLocked: boolean;
  isNNN: boolean;
  thisWeekRecords: NutRecord[];
  allRecords: NutRecord[];
}

export const WEEKLY_NUT_LIMIT = 3;
export const RESET_HOUR_LOCAL = 9; // 09:00 AM Monday local time
export const NNN_MONTH_INDEX = 10; // November (0-indexed)

export function isNoNutNovember(now: Date = new Date()): boolean {
  return now.getMonth() === NNN_MONTH_INDEX;
}

export function getNnnEndMs(now: Date = new Date()): number {
  return new Date(now.getFullYear(), NNN_MONTH_INDEX + 1, 1, 0, 0, 0, 0).getTime();
}

const PACK_STORAGE_KEY = "koharu_reader_pack_v1";
const NUT_LOG_STORAGE_KEY = "koharu_reader_nut_log_v1";
const PACK_QUOTA_EVENT = "koharu-reader-pack-quota-change";

export const EMPTY_PACK: PackItem[] = [];
export const EMPTY_NUT_LOG: NutRecord[] = [];

let cachedPackRaw: string | null = null;
let cachedPackVal: PackItem[] = EMPTY_PACK;

let cachedNutRaw: string | null = null;
let cachedNutVal: NutRecord[] = EMPTY_NUT_LOG;

function notifyPackQuotaChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PACK_QUOTA_EVENT));
  }
}

export function subscribePackQuota(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(PACK_QUOTA_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(PACK_QUOTA_EVENT, handler);
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Compute the current weekly quota window starting every Monday at 09:00 local time.
 * Example: Monday 08:59 belongs to the PREVIOUS week; Monday 09:00 starts a fresh week
 * with 3 slots (never rolling over unused slots from prior weeks).
 */
export function getWeekWindow(now: Date = new Date()): {
  weekKey: string;
  weekStart: Date;
  nextReset: Date;
} {
  const day = now.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const daysSinceMonday = (day + 6) % 7;
  const weekStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysSinceMonday,
    RESET_HOUR_LOCAL,
    0,
    0,
    0
  );
  if (now.getTime() < weekStart.getTime()) {
    weekStart.setDate(weekStart.getDate() - 7);
  }
  const nextReset = new Date(weekStart.getTime());
  nextReset.setDate(nextReset.getDate() + 7);
  return {
    weekKey: formatLocalDateKey(weekStart),
    weekStart,
    nextReset,
  };
}

export function computeQuotaSnapshot(
  allRecords: NutRecord[],
  now: Date = new Date()
): QuotaSnapshot {
  const { weekKey, weekStart, nextReset } = getWeekWindow(now);
  const weekStartMs = weekStart.getTime();
  const isNNN = isNoNutNovember(now);
  const nextResetMs = isNNN ? getNnnEndMs(now) : nextReset.getTime();
  const thisWeekRecords = allRecords.filter(
    (r) => r.timestamp >= weekStartMs && r.timestamp < nextReset.getTime()
  );
  const usedThisWeek = thisWeekRecords.length;
  const maxPerWeek = isNNN ? 0 : WEEKLY_NUT_LIMIT;
  const remaining = isNNN ? 0 : Math.max(0, WEEKLY_NUT_LIMIT - usedThisWeek);
  return {
    weekKey,
    weekStartMs,
    nextResetMs,
    maxPerWeek,
    usedThisWeek,
    remaining,
    // During No Nut November (month 11), there are 0 nut slots,
    // but reading remains completely unlocked!
    isLocked: isNNN ? false : remaining <= 0,
    isNNN,
    thisWeekRecords,
    allRecords,
  };
}

export function loadPack(): PackItem[] {
  if (typeof window === "undefined") return EMPTY_PACK;
  try {
    const raw = localStorage.getItem(PACK_STORAGE_KEY);
    if (raw === cachedPackRaw) return cachedPackVal;
    cachedPackRaw = raw;
    cachedPackVal = raw ? (JSON.parse(raw) as PackItem[]) : EMPTY_PACK;
    return cachedPackVal;
  } catch {
    return EMPTY_PACK;
  }
}

function writePack(next: PackItem[]): void {
  const nextRaw = JSON.stringify(next);
  cachedPackRaw = nextRaw;
  cachedPackVal = next;
  localStorage.setItem(PACK_STORAGE_KEY, nextRaw);
  notifyPackQuotaChange();
}

export function addToPack(
  entry: Omit<PackItem, "id" | "addedAt">
): { added: boolean; items: PackItem[] } {
  if (typeof window === "undefined") return { added: false, items: EMPTY_PACK };
  try {
    const current = loadPack();
    const exists = current.some(
      (it) => it.comicId === entry.comicId && it.chapterId === entry.chapterId
    );
    if (exists) {
      return { added: false, items: current };
    }
    const item: PackItem = {
      ...entry,
      id: `pk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      addedAt: Date.now(),
    };
    const next = [...current, item];
    writePack(next);
    return { added: true, items: next };
  } catch {
    return { added: false, items: EMPTY_PACK };
  }
}

export function removeFromPack(itemId: string): PackItem[] {
  if (typeof window === "undefined") return EMPTY_PACK;
  try {
    const next = loadPack().filter((it) => it.id !== itemId);
    writePack(next);
    return next;
  } catch {
    return EMPTY_PACK;
  }
}

export function removePackByChapter(comicId: string, chapterId: string): PackItem[] {
  if (typeof window === "undefined") return EMPTY_PACK;
  try {
    const next = loadPack().filter(
      (it) => !(it.comicId === comicId && it.chapterId === chapterId)
    );
    writePack(next);
    return next;
  } catch {
    return EMPTY_PACK;
  }
}

export function movePackItem(itemId: string, direction: -1 | 1): void {
  if (typeof window === "undefined") return;
  try {
    const list = [...loadPack()];
    const idx = list.findIndex((it) => it.id === itemId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(target, 0, moved);
    writePack(list);
  } catch {
    // Ignore storage errors
  }
}

export function clearPack(): void {
  if (typeof window === "undefined") return;
  try {
    writePack([]);
  } catch {
    // Ignore storage errors
  }
}

export function loadNutLog(): NutRecord[] {
  if (typeof window === "undefined") return EMPTY_NUT_LOG;
  try {
    const raw = localStorage.getItem(NUT_LOG_STORAGE_KEY);
    if (raw === cachedNutRaw) return cachedNutVal;
    cachedNutRaw = raw;
    cachedNutVal = raw ? (JSON.parse(raw) as NutRecord[]) : EMPTY_NUT_LOG;
    return cachedNutVal;
  } catch {
    return EMPTY_NUT_LOG;
  }
}

function writeNutLog(next: NutRecord[]): void {
  const nextRaw = JSON.stringify(next);
  cachedNutRaw = nextRaw;
  cachedNutVal = next;
  localStorage.setItem(NUT_LOG_STORAGE_KEY, nextRaw);
  notifyPackQuotaChange();
}

export function recordNutSession(entry: {
  comicId: string;
  comicTitle: string;
  coverUrl: string;
  chapterId?: string;
  chapterName?: string;
}): QuotaSnapshot {
  const now = new Date();
  const current = loadNutLog();
  const snap = computeQuotaSnapshot(current, now);
  if (snap.isNNN || snap.remaining <= 0) {
    return snap;
  }
  const rec: NutRecord = {
    id: `nut_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.getTime(),
    weekKey: snap.weekKey,
    comicId: entry.comicId,
    comicTitle: entry.comicTitle,
    coverUrl: entry.coverUrl,
    chapterId: entry.chapterId,
    chapterName: entry.chapterName,
  };
  const next = [rec, ...current];
  if (typeof window !== "undefined") {
    try {
      writeNutLog(next);
    } catch {
      // Ignore storage errors
    }
  }
  return computeQuotaSnapshot(next, now);
}

export function formatCountdown(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor((clamped % 86400) / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (days > 0) {
    return `${days} ngày ${pad2(hours)}:${pad2(mins)}:${pad2(secs)}`;
  }
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}`;
}
