"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Flame,
  ShieldAlert,
} from "lucide-react";
import type { ComicSeries, ComicTagMeta } from "@/types/comic";
import { resolveComicTitle } from "@/lib/reading-storage";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";
import {
  EMPTY_NUT_LOG,
  NNN_MONTH_INDEX,
  WEEKLY_NUT_LIMIT,
  computeQuotaSnapshot,
  formatCountdown,
  formatLocalDateKey,
  loadNutLog,
  recordNutSession,
  subscribePackQuota,
  type NutRecord,
} from "@/lib/pack-and-quota";

interface QuotaCalendarSectionProps {
  comics: ComicSeries[];
  resolvedMetaById: Record<string, ComicTagMeta>;
}

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function formatTimeHm(ts: number): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export function QuotaCalendarSection({
  comics,
  resolvedMetaById,
}: QuotaCalendarSectionProps) {
  const nutLog = useSyncExternalStore(
    subscribePackQuota,
    loadNutLog,
    () => EMPTY_NUT_LOG
  );

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() =>
    formatLocalDateKey(new Date())
  );
  const [showLogModal, setShowLogModal] = useState(false);
  const [pickComicId, setPickComicId] = useState<string>(comics[0]?.id ?? "");

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const snap = useMemo(
    () => computeQuotaSnapshot(nutLog, new Date(nowMs)),
    [nutLog, nowMs]
  );

  // Group records by local YYYY-MM-DD
  const recordsByDate = useMemo(() => {
    const map: Record<string, NutRecord[]> = {};
    for (const r of nutLog) {
      const k = formatLocalDateKey(new Date(r.timestamp));
      if (!map[k]) map[k] = [];
      map[k].push(r);
    }
    return map;
  }, [nutLog]);

  // Hall of Fame: comics recorded as Nut sorted by count & recency
  const nutComicsSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        comicId: string;
        comicTitle: string;
        coverUrl: string;
        count: number;
        lastAt: number;
      }
    >();
    const byId = new Map(comics.map((c) => [c.id, c]));
    for (const r of nutLog) {
      const liveComic = byId.get(r.comicId);
      const title = liveComic
        ? resolveComicTitle(liveComic, resolvedMetaById)
        : r.comicTitle;
      const cur = map.get(r.comicId);
      if (cur) {
        cur.count += 1;
        cur.lastAt = Math.max(cur.lastAt, r.timestamp);
      } else {
        map.set(r.comicId, {
          comicId: r.comicId,
          comicTitle: title,
          coverUrl: liveComic?.coverUrl || r.coverUrl,
          count: 1,
          lastAt: r.timestamp,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || b.lastAt - a.lastAt
    );
  }, [comics, nutLog, resolvedMetaById]);

  // Build Monday-first calendar cells for viewYear/viewMonth
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6
    const cells: Array<{ dateKey: string; day: number } | null> = [];
    for (let i = 0; i < startOffset; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dt = new Date(viewYear, viewMonth, d);
      cells.push({ dateKey: formatLocalDateKey(dt), day: d });
    }
    return cells;
  }, [viewMonth, viewYear]);

  const todayKey = formatLocalDateKey(new Date(nowMs));
  const selectedDayRecords = recordsByDate[selectedDayKey] ?? [];
  const countdownText = formatCountdown(Math.max(0, snap.nextResetMs - nowMs));

  function shiftMonth(delta: -1 | 1) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  function handleConfirmManualNut() {
    const picked = comics.find((c) => c.id === pickComicId);
    recordNutSession({
      comicId: picked?.id || "__manual__",
      comicTitle: picked
        ? resolveComicTitle(picked, resolvedMetaById)
        : "Ghi nhận thủ công",
      coverUrl: picked?.coverUrl || "",
      chapterId: picked?.chapters[0]?.id,
      chapterName: picked?.chapters[0]?.name,
    });
    setShowLogModal(false);
  }

  return (
    <section className="space-y-6">
      {/* Top Quota Summary Card */}
      <div
        className={`rounded-2xl border p-4 sm:p-6 space-y-4 ${
          snap.isNNN
            ? "border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-zinc-900/75 to-zinc-900/60"
            : "border-white/10 bg-zinc-900/60"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex flex-wrap items-center gap-2 text-xl sm:text-2xl font-black uppercase tracking-tight text-white">
              <Calendar className="h-5 w-5 text-[#ff79c6]" aria-hidden="true" />
              <span>Lịch &amp; Hạn Mức Tuần</span>
              {snap.isNNN && (
                <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-black tracking-wider text-amber-300">
                  NO NUT NOVEMBER
                </span>
              )}
            </h1>
            {snap.isNNN ? (
              <p className="mt-0.5 text-xs text-amber-200/90">
                Tháng 11 là <strong className="text-amber-300">NNN</strong>: 0 lượt nut trong cả
                tháng, nhưng <strong className="text-white">vẫn được đọc truyện tự do</strong>!
              </p>
            ) : (
              <p className="text-xs text-zinc-400">
                Tối đa {WEEKLY_NUT_LIMIT} lượt/tuần · Tự động reset về 3 lượt (không cộng dồn) vào{" "}
                <strong className="text-zinc-200">09:00 sáng Thứ Hai</strong> · Riêng Tháng 11 (NNN)
                = 0 lượt nhưng vẫn đọc được.
              </p>
            )}
          </div>

          {snap.isNNN ? (
            <div className="flex h-10 items-center gap-2 rounded-full border border-amber-500/45 bg-amber-500/15 px-4 text-xs font-black text-amber-300">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>NNN · 0 lượt (Chỉ đọc)</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!pickComicId && comics[0]) setPickComicId(comics[0].id);
                setShowLogModal(true);
              }}
              disabled={snap.remaining <= 0}
              className="flex h-11 sm:h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#ff79c6] px-5 text-xs font-black text-zinc-950 shadow-lg hover:bg-[#ff92d0] active:scale-95 transition cursor-pointer disabled:opacity-45"
            >
              <Droplets className="h-4 w-4" aria-hidden="true" />
              <span>Đã xuất (−1 lượt)</span>
            </button>
          )}
        </div>

        {/* 3-Slot Visual Meter + Countdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-300">
                {snap.isNNN ? "Chế độ Tháng 11 (NNN)" : "Lượt còn lại tuần này"}
              </span>
              <span
                className={`font-mono text-sm font-black ${
                  snap.isNNN ? "text-amber-300" : "text-[#ff79c6]"
                }`}
              >
                {snap.remaining} / {snap.maxPerWeek}
              </span>
            </div>
            {snap.isNNN ? (
              <div className="flex h-9 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 text-xs font-bold text-amber-200">
                Không có lượt nut trong tháng 11 · Web vẫn mở để đọc
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {Array.from({ length: snap.maxPerWeek }).map((_, i) => {
                  const used = i < snap.usedThisWeek;
                  return (
                    <div
                      key={i}
                      className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold ${
                        used
                          ? "border-rose-500/40 bg-rose-500/15 text-rose-300 line-through"
                          : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {used ? `Đã dùng #${i + 1}` : `Còn lượt #${i + 1}`}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3.5 flex flex-col justify-between gap-1.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
              <Clock
                className={`h-3.5 w-3.5 ${snap.isNNN ? "text-amber-400" : "text-[#ff79c6]"}`}
                aria-hidden="true"
              />
              <span>{snap.isNNN ? "Kết thúc NNN (mở lại lượt) sau" : "Reset 3 lượt mới sau"}</span>
            </p>
            <p
              className={`font-mono text-xl sm:text-2xl font-black tabular-nums ${
                snap.isNNN ? "text-amber-300" : "text-white"
              }`}
            >
              {countdownText}
            </p>
            <p className="text-[11px] text-zinc-500">
              {snap.isNNN
                ? "Mở lại hạn mức 3 lượt/tuần vào 00:00 ngày 01/12"
                : "Mốc reset cố định: 09:00 sáng Thứ Hai hàng tuần (không cộng dồn)"}
            </p>
          </div>
        </div>
      </div>

      {/* Calendar + Selected Day Log */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-zinc-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Tháng trước"
              className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-white">
              <span>
                Tháng {viewMonth + 1} / {viewYear}
              </span>
              {viewMonth === NNN_MONTH_INDEX && (
                <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                  NNN
                </span>
              )}
            </h2>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Tháng sau"
              className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] font-bold text-zinc-500">
            {WEEKDAY_HEADERS.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-11 sm:h-12 rounded-xl" />;
              }
              const recs = recordsByDate[cell.dateKey] ?? [];
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === selectedDayKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDayKey(cell.dateKey)}
                  className={`flex h-11 sm:h-12 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs active:scale-95 transition cursor-pointer ${
                    isSelected
                      ? "border-[#ff79c6] bg-[#ff79c6]/20 text-white font-black"
                      : recs.length > 0
                        ? "border-rose-500/35 bg-rose-500/12 text-rose-200 font-bold hover:border-rose-400"
                        : isToday
                          ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-200 font-bold"
                          : "border-white/5 bg-zinc-950/60 text-zinc-300 hover:border-white/20"
                  }`}
                >
                  <span>{cell.day}</span>
                  {recs.length > 0 && (
                    <span className="flex items-center gap-0.5 text-[10px] font-mono text-[#ff79c6]">
                      💧{recs.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4 space-y-3">
          <h3 className="text-sm font-black text-white">
            Nhật ký ngày {selectedDayKey}
          </h3>
          {selectedDayRecords.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              Không có lượt nào được ghi nhận trong ngày này.
            </p>
          ) : (
            <div className="space-y-2">
              {selectedDayRecords.map((rec) => (
                <Link
                  key={rec.id}
                  href={
                    rec.comicId !== "__manual__"
                      ? `/comic/${encodeURIComponent(rec.comicId)}`
                      : "#"
                  }
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-950/70 p-2 hover:border-[#ff79c6]/40 transition"
                >
                  <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                    {rec.coverUrl ? (
                      <img
                        src={withThumbWidth(rec.coverUrl, 180)}
                        alt={rec.comicTitle}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) =>
                          handleCdnImageError(e, rec.coverUrl, 180)
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-600">
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">
                      {rec.comicTitle}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {formatTimeHm(rec.timestamp)}
                      {rec.chapterName ? ` · ${rec.chapterName}` : ""}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nut Hall of Fame (All Recorded Comics) */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-black uppercase tracking-tight text-white">
          <Flame className="h-5 w-5 text-[#ff79c6]" aria-hidden="true" />
          <span>Truyện Đã Dùng Để Xuất ({nutComicsSummary.length})</span>
        </h2>

        {nutComicsSummary.length === 0 ? (
          <div className="rounded-2xl border border-white/5 bg-zinc-900/40 p-8 text-center text-xs text-zinc-400">
            Chưa có bộ nào được ghi nhận. Khi đọc xong, bấm nút{" "}
            <strong className="text-[#ff79c6]">💧 Đã xuất (−1)</strong> trong trình đọc để tự động lưu bộ truyện đó vào đây!
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {nutComicsSummary.map((item) => (
              <Link
                key={item.comicId}
                href={
                  item.comicId !== "__manual__"
                    ? `/comic/${encodeURIComponent(item.comicId)}`
                    : "#"
                }
                className="group overflow-hidden rounded-xl border border-white/10 bg-zinc-900/60 hover:border-[#ff79c6]/50 transition"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
                  {item.coverUrl ? (
                    <img
                      src={withThumbWidth(item.coverUrl, 440)}
                      alt={item.comicTitle}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={(e) =>
                        handleCdnImageError(e, item.coverUrl, 440)
                      }
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-zinc-600">
                      <BookOpen className="h-8 w-8" aria-hidden="true" />
                    </div>
                  )}
                  <span className="absolute right-2 top-2 rounded-full bg-[#ff79c6] px-2 py-0.5 font-mono text-[11px] font-black text-zinc-950 shadow">
                    💧 ×{item.count}
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="line-clamp-2 text-xs font-bold text-white group-hover:text-[#ff79c6]">
                    {item.comicTitle}
                  </p>
                  <p className="text-[10px] font-mono text-zinc-400">
                    Gần nhất: {formatLocalDateKey(new Date(item.lastAt))}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Confirm Manual Nut Modal */}
      {showLogModal && (
        <div
          onClick={() => setShowLogModal(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-white/15 bg-[#111218] p-5 safe-bottom space-y-4 shadow-2xl"
          >
            <div className="flex justify-center sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff79c6]/20 text-[#ff79c6]">
                <Droplets className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white">
                  Ghi nhận đã xuất (−1 lượt tuần này)
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Sau khi xác nhận sẽ còn{" "}
                  <strong className="text-[#ff79c6]">
                    {Math.max(0, snap.remaining - 1)}/{snap.maxPerWeek} lượt
                  </strong>
                  .
                  {snap.remaining === 1 && (
                    <span className="mt-1 flex items-center gap-1 text-rose-400 font-semibold">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Đây là lượt cuối — web sẽ tự khóa đến 09:00 Thứ Hai!
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                Chọn truyện đã dùng (để lưu vào bộ sưu tập Nut)
              </label>
              <select
                value={pickComicId}
                onChange={(e) => setPickComicId(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/15 bg-zinc-900 px-3 text-xs text-white focus:border-[#ff79c6] focus:outline-none"
              >
                {comics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {resolveComicTitle(c, resolvedMetaById)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="flex h-11 flex-1 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-xs font-bold text-zinc-300 active:scale-95 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmManualNut}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ff79c6] text-xs font-black text-zinc-950 hover:bg-[#ff92d0] active:scale-95 cursor-pointer"
              >
                <Droplets className="h-4 w-4" aria-hidden="true" />
                <span>Xác nhận (−1)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
