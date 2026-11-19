"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Dices,
  Filter,
  Play,
  RefreshCw,
  Sparkles,
  Tv,
  User,
  Wand2,
  X,
} from "lucide-react";
import type { ComicSeries, ComicTagMeta, ReadingProgress } from "@/types/comic";
import { resolveComicMeta, resolveComicTitle, splitParodies } from "@/lib/reading-storage";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";

interface WheelPoolItem {
  label: string;
  comics: ComicSeries[];
  unreadCount: number;
}

interface CharacterWheelModalProps {
  comics: ComicSeries[];
  metaMap: Record<string, ComicTagMeta>;
  progressMap: Record<string, ReadingProgress>;
  readChaptersMap: Record<string, string[]>;
  onSelectFilter: (kind: "char" | "parody", value: string) => void;
  onOpenTagManager: () => void;
  onClose: () => void;
}

const SLICE_COLORS = [
  "#e11d48",
  "#0891b2",
  "#7c3aed",
  "#d97706",
  "#059669",
  "#db2777",
  "#2563eb",
  "#ea580c",
  "#0d9488",
  "#9333ea",
  "#ca8a04",
  "#4f46e5",
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return [
    "M",
    cx,
    cy,
    "L",
    start.x,
    start.y,
    "A",
    r,
    r,
    0,
    largeArc,
    0,
    end.x,
    end.y,
    "Z",
  ].join(" ");
}

function truncateLabel(txt: string, max: number): string {
  return txt.length <= max ? txt : `${txt.slice(0, max - 1)}…`;
}

export function CharacterWheelModal({
  comics,
  metaMap,
  progressMap,
  readChaptersMap,
  onSelectFilter,
  onOpenTagManager,
  onClose,
}: CharacterWheelModalProps) {
  const router = useRouter();
  const [wheelMode, setWheelMode] = useState<"char" | "parody">("char");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [seedTick, setSeedTick] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [winner, setWinner] = useState<WheelPoolItem | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const fullPool = useMemo(() => {
    const grouped = new Map<string, { label: string; comics: ComicSeries[]; unreadCount: number }>();

    for (const comic of comics) {
      const resolved = resolveComicMeta(comic, metaMap);
      const isStarted =
        Boolean(progressMap[comic.id]) ||
        (readChaptersMap[comic.id]?.length ?? 0) > 0;

      const rawKeys =
        wheelMode === "char"
          ? resolved.characters
          : splitParodies(resolved.parody);

      for (const raw of rawKeys) {
        const clean = raw.trim();
        if (!clean) continue;
        const norm = clean.toLowerCase();
        if (norm === "unknown" || norm === "n/a") continue;
        const entry = grouped.get(norm) ?? {
          label: clean,
          comics: [],
          unreadCount: 0,
        };
        if (!entry.comics.some((c) => c.id === comic.id)) {
          entry.comics.push(comic);
          if (!isStarted) entry.unreadCount += 1;
        }
        grouped.set(norm, entry);
      }
    }

    let items = Array.from(grouped.values());
    if (unreadOnly) {
      items = items.filter((item) => item.unreadCount > 0);
    }
    return items.sort((a, b) => b.comics.length - a.comics.length);
  }, [comics, metaMap, progressMap, readChaptersMap, unreadOnly, wheelMode]);

  const wheelSlices = useMemo(() => {
    if (fullPool.length <= 12) return fullPool;
    // Rotate slice window deterministically by seedTick + mix variety
    const offset = (seedTick * 5) % fullPool.length;
    const rotated = [...fullPool.slice(offset), ...fullPool.slice(0, offset)];
    return rotated.slice(0, 12);
  }, [fullPool, seedTick]);

  function handleSpin() {
    if (isSpinning || wheelSlices.length === 0) return;

    const winIdx = Math.floor(Math.random() * wheelSlices.length);
    const chosen = wheelSlices[winIdx];
    const n = wheelSlices.length;
    const sliceDeg = 360 / n;
    const jitter = n > 1 ? (Math.random() - 0.5) * sliceDeg * 0.45 : 0;
    const centerOffset = winIdx * sliceDeg + sliceDeg / 2 + jitter;
    const targetMod = ((360 - (centerOffset % 360)) + 360) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const delta = ((targetMod - currentMod + 360) % 360) + 360 * 5;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const spinDuration = reducedMotion ? 120 : 3200;

    setIsSpinning(true);
    setWinner(null);
    setRotation((prev) => prev + delta);

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setIsSpinning(false);
      setWinner(chosen);
    }, spinDuration);
  }

  function handleReadWinner() {
    if (!winner || winner.comics.length === 0) return;
    const unreadMatches = winner.comics.filter(
      (c) =>
        !progressMap[c.id] && (readChaptersMap[c.id]?.length ?? 0) === 0
    );
    const candidates = unreadMatches.length > 0 ? unreadMatches : winner.comics;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const saved = progressMap[pick.id];
    const chapId = saved?.chapterId ?? pick.chapters[0]?.id;
    onClose();
    if (chapId) {
      router.push(
        `/read/${encodeURIComponent(pick.id)}/${encodeURIComponent(chapId)}`
      );
    } else {
      router.push(`/comic/${encodeURIComponent(pick.id)}`);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Vòng quay chọn nhân vật đọc hôm nay"
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0c0e15]/95 backdrop-blur-2xl shadow-2xl safe-bottom"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300">
              <Dices className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-white">
                Vòng quay Gacha · Hôm nay đọc ai?
              </h2>
              <p className="text-[11px] text-zinc-400">
                Tùy chọn giải trí mỗi khi phân vân ({fullPool.length}{" "}
                {wheelMode === "char" ? "nhân vật" : "parody"})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng vòng quay"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/35 p-1">
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => {
                  setWheelMode("char");
                  setWinner(null);
                }}
                className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                  wheelMode === "char"
                    ? "bg-cyan-500 text-slate-950"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nhân vật</span>
              </button>
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => {
                  setWheelMode("parody");
                  setWinner(null);
                }}
                className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                  wheelMode === "parody"
                    ? "bg-violet-500 text-white"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Parody</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => {
                  setUnreadOnly((v) => !v);
                  setWinner(null);
                }}
                className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
                  unreadOnly
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-zinc-900/80 text-zinc-300"
                }`}
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chưa đọc</span>
              </button>

              {fullPool.length > 12 && (
                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => {
                    setSeedTick((s) => s + 1);
                    setWinner(null);
                  }}
                  title="Đổi nhóm nhân vật khác trên vòng quay"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/80 text-zinc-200 hover:border-white/25 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {wheelSlices.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-zinc-100">
                Chưa có tag {wheelMode === "char" ? "nhân vật" : "parody"} nào
                {unreadOnly ? " (chưa đọc)" : ""}
              </p>
              <p className="text-xs text-zinc-400">
                Hãy bấm để AI tự động quét bìa & tên truyện gắn tag Nhân vật + Parody, hoặc tắt bộ lọc &ldquo;Chưa đọc&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTagManager();
                }}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                <span>AI Gắn Tag Thư Viện Ngay</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center space-y-5">
              {/* Wheel Container */}
              <div className="relative flex items-center justify-center">
                {/* Top Pointer Needle */}
                <div
                  aria-hidden="true"
                  className="absolute -top-2.5 z-20 h-0 w-0 border-x-[10px] border-t-[18px] border-x-transparent border-t-amber-400 drop-shadow-[0_2px_6px_rgba(251,191,36,0.7)]"
                />

                <div className="relative h-68 w-68 sm:h-76 sm:w-76 rounded-full p-1.5 bg-gradient-to-br from-white/20 via-white/5 to-white/15 shadow-[0_0_40px_rgba(225,29,72,0.2)]">
                  <svg
                    viewBox="0 0 300 300"
                    className="h-full w-full rounded-full"
                    style={{
                      transform: `rotate(${rotation}deg)`,
                      transition: isSpinning
                        ? "transform 3.2s cubic-bezier(0.12, 0.86, 0.2, 1)"
                        : "none",
                    }}
                  >
                    {wheelSlices.length === 1 ? (
                      <>
                        <circle cx="150" cy="150" r="148" fill={SLICE_COLORS[0]} />
                        <text
                          x="150"
                          y="95"
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize="13"
                          fontWeight="700"
                        >
                          {truncateLabel(wheelSlices[0].label, 18)}
                        </text>
                      </>
                    ) : (
                      wheelSlices.map((slice, idx) => {
                        const n = wheelSlices.length;
                        const deg = 360 / n;
                        const start = idx * deg;
                        const end = start + deg;
                        const mid = start + deg / 2;
                        const color = SLICE_COLORS[idx % SLICE_COLORS.length];
                        const maxChars = n <= 6 ? 15 : n <= 10 ? 12 : 10;
                        return (
                          <g key={`${slice.label}-${idx}`}>
                            <path
                              d={describeSlice(150, 150, 148, start, end)}
                              fill={color}
                              stroke="#090b10"
                              strokeWidth="2"
                            />
                            <text
                              x="150"
                              y="150"
                              fill="#ffffff"
                              fontSize={n <= 8 ? "11.5" : "10"}
                              fontWeight="700"
                              textAnchor="end"
                              dominantBaseline="central"
                              transform={`rotate(${mid - 90} 150 150) translate(136 0)`}
                              style={{ textShadow: "0 1px 2px rgba(0,0,0,0.65)" }}
                            >
                              {truncateLabel(slice.label, maxChars)}
                            </text>
                          </g>
                        );
                      })
                    )}
                  </svg>

                  {/* Center Hub Spin Button */}
                  <button
                    type="button"
                    onClick={handleSpin}
                    disabled={isSpinning}
                    className="absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-white/80 bg-[#0d0f17] text-xs font-extrabold tracking-wide text-white shadow-xl hover:scale-105 active:scale-95 transition cursor-pointer disabled:opacity-75"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>{isSpinning ? "..." : "QUAY"}</span>
                  </button>
                </div>
              </div>

              {/* Winner Card */}
              {winner && (
                <div className="w-full rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/12 via-zinc-900/90 to-rose-500/12 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        Hôm nay đọc {wheelMode === "char" ? "nhân vật" : "parody"}:
                      </p>
                      <h3 className="text-lg font-bold text-white">{winner.label}</h3>
                    </div>
                    <span className="rounded-full bg-black/40 border border-white/10 px-2.5 py-1 text-xs font-mono text-zinc-200">
                      {winner.comics.length} bộ
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleReadWinner}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-500 active:scale-95 transition cursor-pointer"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span>Đọc ngay 1 bộ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFilter(wheelMode, winner.label);
                        onClose();
                      }}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 text-xs font-semibold text-zinc-100 hover:border-white/30 active:scale-95 transition cursor-pointer"
                    >
                      <BookOpen className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                      <span>Lọc thư viện ({winner.comics.length})</span>
                    </button>
                  </div>

                  <div className="max-h-36 space-y-1.5 overflow-y-auto pt-1">
                    {winner.comics.slice(0, 6).map((c) => {
                      const chapId =
                        progressMap[c.id]?.chapterId ?? c.chapters[0]?.id;
                      const href = chapId
                        ? `/read/${encodeURIComponent(c.id)}/${encodeURIComponent(chapId)}`
                        : `/comic/${encodeURIComponent(c.id)}`;
                      return (
                        <Link
                          key={c.id}
                          href={href}
                          onClick={onClose}
                          className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-black/35 p-2 hover:border-white/25 transition"
                        >
                          <div className="h-10 w-8 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                            {c.coverUrl ? (
                              <img
                                src={withThumbWidth(c.coverUrl, 180)}
                                alt={c.title}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => handleCdnImageError(e, c.coverUrl, 180)}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                          <span className="truncate text-xs font-medium text-zinc-100">
                            {resolveComicTitle(c, metaMap)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
