"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Calendar, Clock, Lock, ShieldCheck } from "lucide-react";
import {
  EMPTY_NUT_LOG,
  computeQuotaSnapshot,
  formatCountdown,
  loadNutLog,
  subscribePackQuota,
} from "@/lib/pack-and-quota";

function formatDateTimeVi(ts: number): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

export function WeeklyLockGate({ children }: { children: React.ReactNode }) {
  const nutLog = useSyncExternalStore(
    subscribePackQuota,
    loadNutLog,
    () => EMPTY_NUT_LOG
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setMounted(true);
      setNowMs(Date.now());
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const snap = mounted
    ? computeQuotaSnapshot(nutLog, new Date(nowMs))
    : null;

  const isLocked = Boolean(snap?.isLocked);

  useEffect(() => {
    if (!isLocked) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isLocked]);

  if (!mounted || !snap || !snap.isLocked) {
    return <>{children}</>;
  }

  const remainingMs = Math.max(0, snap.nextResetMs - nowMs);
  const resetLabel = formatDateTimeVi(snap.nextResetMs);

  return (
    <div className="fixed inset-0 z-[100] flex min-h-dvh flex-col items-center justify-center bg-[#07070a] px-5 py-8 text-zinc-100 safe-top safe-bottom">
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-rose-500/30 bg-zinc-950/95 p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-400">
          <Lock className="h-8 w-8" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Đã đạt giới hạn tuần (3/3)</span>
          </span>
          <h1 className="text-xl font-black text-white">
            Tạm khóa truy cập đến Thứ Hai
          </h1>
          <p className="text-xs leading-relaxed text-zinc-400">
            Bạn đã dùng hết <strong className="text-zinc-200">3/3 lượt</strong> trong tuần này.
            Hệ thống sẽ tự động mở khóa và reset về{" "}
            <strong className="text-zinc-200">3 lượt mới</strong> (không cộng dồn) vào{" "}
            <strong className="text-[#ff79c6]">09:00 sáng Thứ Hai</strong>.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4 space-y-1.5">
          <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
            <span>Tự mở khóa sau</span>
          </p>
          <p className="font-mono text-2xl font-black tabular-nums text-[#ff79c6]">
            {formatCountdown(remainingMs)}
          </p>
          <p className="text-[11px] text-zinc-500">
            Mốc reset: {resetLabel}
          </p>
        </div>

        <div className="rounded-2xl border border-white/5 bg-zinc-900/50 p-3.5 text-left space-y-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            <Calendar className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            <span>3 lượt đã dùng tuần này</span>
          </p>
          <div className="space-y-1.5">
            {snap.thisWeekRecords.slice(0, 3).map((rec, i) => (
              <div
                key={rec.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/40 px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate text-zinc-300">
                  #{i + 1} · {rec.comicTitle}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                  {formatDateTimeVi(rec.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
