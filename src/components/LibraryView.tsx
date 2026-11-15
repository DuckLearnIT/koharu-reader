"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Clock,
  FolderSync,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { ComicSeries, DriveDiagnostic } from "@/types/comic";
import {
  EMPTY_PROGRESS,
  loadAllProgress,
  subscribeStorage,
} from "@/lib/reading-storage";

interface LibraryViewProps {
  comics: ComicSeries[];
  isDemo: boolean;
  diagnostic?: DriveDiagnostic;
}

type FilterMode = "all" | "oneshot" | "series";

export function LibraryView({ comics, isDemo, diagnostic }: LibraryViewProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [liveDiagnostic, setLiveDiagnostic] = useState<DriveDiagnostic | undefined>(diagnostic);
  const [showGuide, setShowGuide] = useState(isDemo);

  const activeDiag = liveDiagnostic ?? diagnostic;

  const progressMap = useSyncExternalStore(
    subscribeStorage,
    loadAllProgress,
    () => EMPTY_PROGRESS
  );

  const continueList = useMemo(() => {
    return Object.values(progressMap)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 6);
  }, [progressMap]);

  const filteredComics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return comics.filter((c) => {
      if (filter === "oneshot" && !c.isOneshot) return false;
      if (filter === "series" && c.isOneshot) return false;
      if (q && !c.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [comics, filter, query]);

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

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 pb-10">
      {/* Sticky iOS-friendly glass header */}
      <header className="sticky top-0 z-30 safe-top border-b border-zinc-800/80 bg-[#09090b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 pb-3 pt-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-400">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white leading-tight">
                Koharu Reader
              </h1>
              <p className="text-xs text-zinc-400">
                {comics.length} tác phẩm {isDemo ? "• Chế độ Demo" : "• Google Drive"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing}
            aria-label="Đồng bộ thư mục Google Drive"
            className="flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm font-medium text-zinc-200 active:scale-95 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 text-rose-400 ${isSyncing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Đồng bộ</span>
          </button>
        </div>

        {/* Search & quick filter */}
        <div className="mx-auto max-w-5xl px-4 pb-3 space-y-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên truyện..."
              aria-label="Tìm tên truyện"
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 pl-10 pr-10 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {(
              [
                { id: "all", label: "Tất cả" },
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
                  className={`h-9 shrink-0 rounded-full px-4 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-rose-600 text-white shadow-sm shadow-rose-950/60"
                      : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            {syncMessage && (
              <span className="ml-auto shrink-0 text-xs font-medium text-emerald-400">
                {syncMessage}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-4 space-y-6">
        {/* Demo Drive Setup Callout */}
        {showGuide && (
          <section className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <FolderSync className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-rose-200">
                    Đang chạy dữ liệu Demo (chưa gắn Google Drive)
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-300">
                    Để tự động đọc truyện từ Google Drive cá nhân, hãy thêm{" "}
                    <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-rose-300">
                      GOOGLE_DRIVE_ROOT_FOLDER_ID
                    </code>{" "}
                    và Service Account / OAuth2 vào Vercel Environment Variables (chi tiết trong{" "}
                    <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-zinc-200">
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
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}

        {/* Continue Reading horizontal strip */}
        {continueList.length > 0 && !query && (
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Clock className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <h2>Đọc tiếp</h2>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
              {continueList.map((item) => (
                <Link
                  key={item.comicId}
                  href={`/read/${encodeURIComponent(item.comicId)}/${encodeURIComponent(
                    item.chapterId
                  )}`}
                  className="flex w-64 shrink-0 items-center gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/75 p-2.5 active:scale-[0.98] transition"
                >
                  <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                    {item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.comicTitle}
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
                    <p className="truncate text-sm font-semibold text-zinc-100">
                      {item.comicTitle}
                    </p>
                    <p className="truncate text-xs text-rose-400 mt-0.5">
                      {item.chapterName}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Trang {item.pageIndex + 1} / {item.totalPages}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Comics Grid (2 columns on iPhone 11) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Sparkles className="h-4 w-4 text-rose-400" aria-hidden="true" />
              <h2>Thư viện của bạn</h2>
            </div>
            <span className="text-xs text-zinc-500">{filteredComics.length} bộ</span>
          </div>

          {filteredComics.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 sm:p-8 space-y-4">
              <div className="text-center space-y-1">
                <p className="text-sm font-semibold text-zinc-200">
                  {comics.length === 0 && !isDemo
                    ? "Chưa đọc được truyện nào từ Google Drive"
                    : "Không tìm thấy truyện phù hợp"}
                </p>
                <p className="text-xs text-zinc-400">
                  {comics.length === 0 && !isDemo
                    ? "Kiểm tra thông tin chẩn đoán kết nối Drive bên dưới rồi bấm Đồng bộ lại."
                    : "Thử đổi từ khóa hoặc bộ lọc."}
                </p>
              </div>

              {!isDemo && comics.length === 0 && activeDiag && (
                <div className="mx-auto max-w-xl rounded-xl border border-zinc-800 bg-zinc-950/90 p-4 text-xs space-y-2 text-zinc-300">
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
                  <p className="text-[11px] text-zinc-400 pt-1 leading-relaxed">
                    Mẹo: Hãy chắc chắn bạn đã <strong>Share</strong> thư mục gốc (quyền{" "}
                    <strong>Viewer</strong>) cho email Service Account ở trên, và bên trong thư mục
                    gốc có ít nhất 1 thư mục truyện hoặc ảnh (<code>.webp/.jpg/.png</code>).
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredComics.map((comic) => {
                const progress = progressMap[comic.id];
                return (
                  <Link
                    key={comic.id}
                    href={`/comic/${encodeURIComponent(comic.id)}`}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#121217] active:scale-[0.98] transition"
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
                      {comic.coverUrl ? (
                        <img
                          src={comic.coverUrl}
                          alt={comic.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-700">
                          <BookOpen className="h-8 w-8" aria-hidden="true" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent" />
                      <span className="absolute right-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-zinc-100 backdrop-blur-sm">
                        {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} chap`}
                      </span>
                      {progress && (
                        <span className="absolute left-2 bottom-2 rounded-md bg-rose-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Đang đọc
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <h3 className="line-clamp-2 text-[13px] font-semibold leading-snug text-zinc-100">
                        {comic.title}
                      </h3>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
