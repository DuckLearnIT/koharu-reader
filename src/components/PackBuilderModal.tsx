"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Eye,
  Layers,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { ComicChapter, ComicSeries, ComicTagMeta } from "@/types/comic";
import { resolveComicTitle } from "@/lib/reading-storage";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";
import {
  EMPTY_PACK,
  addToPack,
  clearPack,
  loadPack,
  movePackItem,
  removeFromPack,
  subscribePackQuota,
} from "@/lib/pack-and-quota";

interface PreviewPageItem {
  pageNumber: number;
  id: string;
  url: string;
  thumbUrl: string;
}

interface PackBuilderModalProps {
  comics: ComicSeries[];
  resolvedMetaById: Record<string, ComicTagMeta>;
  initialComic?: ComicSeries | null;
  onClose: () => void;
}

export function PackBuilderModal({
  comics,
  resolvedMetaById,
  initialComic = null,
  onClose,
}: PackBuilderModalProps) {
  const router = useRouter();
  const packItems = useSyncExternalStore(
    subscribePackQuota,
    loadPack,
    () => EMPTY_PACK
  );

  const [tab, setTab] = useState<"browse" | "queue">(
    initialComic ? "browse" : packItems.length > 0 ? "queue" : "browse"
  );
  const [query, setQuery] = useState("");
  const [selectedComic, setSelectedComic] = useState<ComicSeries | null>(
    initialComic ?? comics[0] ?? null
  );
  const [previewChapter, setPreviewChapter] = useState<ComicChapter | null>(
    initialComic?.chapters[0] ?? comics[0]?.chapters[0] ?? null
  );
  const [previewResult, setPreviewResult] = useState<{
    key: string;
    pages: PreviewPageItem[];
    total: number;
    error: string | null;
  }>({ key: "", pages: [], total: 0, error: null });
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  const previewKey =
    selectedComic && previewChapter
      ? `${selectedComic.id}::${previewChapter.id}`
      : "";
  const loadingPreview = Boolean(previewKey && previewResult.key !== previewKey);
  const previewPages =
    previewKey && previewResult.key === previewKey ? previewResult.pages : [];
  const previewTotal =
    previewKey && previewResult.key === previewKey ? previewResult.total : 0;
  const previewError =
    previewKey && previewResult.key === previewKey ? previewResult.error : null;

  const packKeySet = useMemo(
    () => new Set(packItems.map((it) => `${it.comicId}::${it.chapterId}`)),
    [packItems]
  );

  const filteredComics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return comics;
    return comics.filter((c) => {
      const m = resolvedMetaById[c.id];
      const hay = [
        resolveComicTitle(c, m),
        c.title,
        m?.parody ?? "",
        ...(m?.characters ?? []),
        ...(m?.tags ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [comics, query, resolvedMetaById]);

  // Fetch 6 preview pages whenever user picks a chapter to preview
  useEffect(() => {
    if (!selectedComic || !previewChapter || !previewKey) return;
    let cancelled = false;
    const keyForReq = previewKey;
    fetch(
      `/api/chapter-preview?comicId=${encodeURIComponent(
        selectedComic.id
      )}&chapterId=${encodeURIComponent(previewChapter.id)}`
    )
      .then((r) => r.json())
      .then(
        (data: {
          ok?: boolean;
          totalPages?: number;
          pages?: PreviewPageItem[];
          error?: string;
        }) => {
          if (cancelled) return;
          if (!data.ok || !Array.isArray(data.pages)) {
            setPreviewResult({
              key: keyForReq,
              pages: [],
              total: 0,
              error: data.error || "Không tải được trang xem trước",
            });
          } else {
            setPreviewResult({
              key: keyForReq,
              pages: data.pages,
              total: data.totalPages ?? data.pages.length,
              error: null,
            });
          }
        }
      )
      .catch(() => {
        if (!cancelled) {
          setPreviewResult({
            key: keyForReq,
            pages: [],
            total: 0,
            error: "Không kết nối được API xem trước",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedComic, previewChapter, previewKey]);

  function handleSelectComic(comic: ComicSeries) {
    setSelectedComic(comic);
    setPreviewChapter(comic.chapters[0] ?? null);
  }

  function handleAddChapter(comic: ComicSeries, ch: ComicChapter) {
    addToPack({
      comicId: comic.id,
      comicTitle: resolveComicTitle(comic, resolvedMetaById),
      coverUrl: comic.coverUrl,
      chapterId: ch.id,
      chapterName: ch.name,
    });
  }

  function handleStartPack() {
    if (packItems.length === 0) return;
    const first = packItems[0];
    onClose();
    router.push(
      `/read/${encodeURIComponent(first.comicId)}/${encodeURIComponent(
        first.chapterId
      )}?pack=1`
    );
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Đọc Pack — Chọn nhiều truyện đọc tuần tự"
        className="flex h-[92dvh] sm:h-[86dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0c0d13] shadow-2xl safe-bottom"
      >
        <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 sm:px-5 py-3 sm:py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ff79c6]/20 border border-[#ff79c6]/40 text-[#ff79c6]">
              <Layers className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-black text-white">
                Đọc Pack (Mở nhiều bộ · Đọc xong tự đóng)
              </h2>
              <p className="truncate text-[11px] text-zinc-400">
                Xem thử vài trang trước khi thêm vào Pack rồi đọc liền mạch
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng Pack"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-zinc-950/60 px-4 sm:px-5 py-2">
          <div className="flex flex-1 md:flex-none gap-1.5">
            <button
              type="button"
              onClick={() => setTab("browse")}
              className={`flex-1 md:flex-none rounded-full px-3.5 py-2 sm:py-1.5 text-xs font-bold active:scale-95 transition cursor-pointer ${
                tab === "browse"
                  ? "bg-[#ff79c6] text-zinc-950"
                  : "bg-zinc-900 text-zinc-300 hover:text-white"
              }`}
            >
              Chọn &amp; Xem thử
            </button>
            <button
              type="button"
              onClick={() => setTab("queue")}
              className={`flex flex-1 md:flex-none items-center justify-center gap-1.5 rounded-full px-3.5 py-2 sm:py-1.5 text-xs font-bold active:scale-95 transition cursor-pointer ${
                tab === "queue"
                  ? "bg-[#ff79c6] text-zinc-950"
                  : "bg-zinc-900 text-zinc-300 hover:text-white"
              }`}
            >
              <span>Pack</span>
              <span
                className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                  tab === "queue"
                    ? "bg-zinc-950/20 text-zinc-950"
                    : "bg-[#ff79c6]/20 text-[#ff79c6]"
                }`}
              >
                {packItems.length}
              </span>
            </button>
          </div>

          {packItems.length > 0 && (
            <button
              type="button"
              onClick={handleStartPack}
              className="hidden md:flex h-9 items-center gap-1.5 rounded-full bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 hover:bg-[#ff92d0] active:scale-95 transition cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Đọc Pack ({packItems.length})</span>
            </button>
          )}
        </div>

        {/* Body */}
        {tab === "browse" ? (
          <div className="flex flex-1 min-h-0 flex-col md:flex-row">
            {/* Left column: Comic Picker */}
            <div className="flex md:w-72 shrink-0 flex-col border-b md:border-b-0 md:border-r border-white/10 max-h-[36%] md:max-h-none">
              <div className="p-2.5 border-b border-white/5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm truyện, nhân vật, tag..."
                    className="h-10 sm:h-9 w-full rounded-xl border border-white/10 bg-zinc-900 pl-9 pr-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
                {filteredComics.map((comic) => {
                  const active = selectedComic?.id === comic.id;
                  const title = resolveComicTitle(comic, resolvedMetaById);
                  const queuedCount = comic.chapters.filter((ch) =>
                    packKeySet.has(`${comic.id}::${ch.id}`)
                  ).length;
                  return (
                    <button
                      key={comic.id}
                      type="button"
                      onClick={() => handleSelectComic(comic)}
                      className={`flex w-full items-center gap-2.5 rounded-xl border p-1.5 text-left transition cursor-pointer ${
                        active
                          ? "border-[#ff79c6]/60 bg-[#ff79c6]/12"
                          : "border-transparent bg-zinc-900/40 hover:bg-zinc-900"
                      }`}
                    >
                      <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                        {comic.coverUrl ? (
                          <img
                            src={withThumbWidth(comic.coverUrl, 180)}
                            alt={title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) =>
                              handleCdnImageError(e, comic.coverUrl, 180)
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
                        <p className="line-clamp-1 text-xs font-bold text-zinc-100">
                          {title}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} chap`}
                          {queuedCount > 0 ? ` · ✓ ${queuedCount} trong Pack` : ""}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right column: Chapters + Live Preview Strip */}
            <div className="flex flex-1 min-h-0 flex-col overflow-y-auto p-3.5 sm:p-4 space-y-4 custom-scrollbar">
              {selectedComic ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-white leading-snug">
                        {resolveComicTitle(selectedComic, resolvedMetaById)}
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Chọn chap để xem thử vài trang trước khi thêm vào Pack
                      </p>
                    </div>
                    {selectedComic.chapters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          for (const ch of selectedComic.chapters) {
                            handleAddChapter(selectedComic, ch);
                          }
                        }}
                        className="shrink-0 rounded-full border border-[#ff79c6]/40 bg-[#ff79c6]/10 px-3 py-1 text-[11px] font-bold text-[#ff79c6] hover:bg-[#ff79c6] hover:text-zinc-950 transition cursor-pointer"
                      >
                        + Thêm cả {selectedComic.chapters.length} chap
                      </button>
                    )}
                  </div>

                  {/* Chapter Selector Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedComic.chapters.map((ch) => {
                      const isPreviewing = previewChapter?.id === ch.id;
                      const inPack = packKeySet.has(`${selectedComic.id}::${ch.id}`);
                      return (
                        <div
                          key={ch.id}
                          className={`inline-flex items-center overflow-hidden rounded-xl border text-xs ${
                            isPreviewing
                              ? "border-[#ff79c6] bg-[#ff79c6]/15"
                              : "border-white/10 bg-zinc-900/80"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewChapter(ch)}
                            className="flex items-center gap-1 px-2.5 py-1.5 font-semibold text-zinc-100 hover:text-[#ff79c6] cursor-pointer"
                            title="Xem thử vài trang của chap này"
                          >
                            <Eye className="h-3 w-3 text-zinc-400" aria-hidden="true" />
                            <span className="max-w-[140px] truncate">{ch.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddChapter(selectedComic, ch)}
                            disabled={inPack}
                            className={`flex items-center gap-1 border-l border-white/10 px-2 py-1.5 font-bold transition cursor-pointer ${
                              inPack
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-[#ff79c6]/20 text-[#ff79c6] hover:bg-[#ff79c6] hover:text-zinc-950"
                            }`}
                          >
                            {inPack ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Preview Grid (6 sample pages) */}
                  {previewChapter && (
                    <div className="space-y-2.5 rounded-2xl border border-white/10 bg-zinc-950/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
                          <Eye className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
                          <span>
                            Xem trước: {previewChapter.name}
                            {previewTotal > 0 ? ` (${previewTotal} trang)` : ""}
                          </span>
                        </div>
                        {(() => {
                          const inPack = packKeySet.has(
                            `${selectedComic.id}::${previewChapter.id}`
                          );
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddChapter(selectedComic, previewChapter)
                              }
                              disabled={inPack}
                              className={`flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-black transition cursor-pointer ${
                                inPack
                                  ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                                  : "bg-[#ff79c6] text-zinc-950 hover:bg-[#ff92d0]"
                              }`}
                            >
                              {inPack ? (
                                <>
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Đã có trong Pack</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Thêm chap này vào Pack</span>
                                </>
                              )}
                            </button>
                          );
                        })()}
                      </div>

                      {loadingPreview ? (
                        <div className="flex h-40 items-center justify-center gap-2 text-xs text-zinc-400">
                          <Loader2
                            className="h-4 w-4 animate-spin text-[#ff79c6]"
                            aria-hidden="true"
                          />
                          <span>Đang tải ảnh xem trước...</span>
                        </div>
                      ) : previewError ? (
                        <p className="py-6 text-center text-xs text-rose-400">
                          {previewError}
                        </p>
                      ) : previewPages.length === 0 ? (
                        <p className="py-6 text-center text-xs text-zinc-500">
                          Chương này chưa có ảnh xem trước.
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                          {previewPages.map((pg) => (
                            <button
                              key={pg.id}
                              type="button"
                              onClick={() => setZoomUrl(pg.thumbUrl)}
                              className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-white/10 bg-zinc-900 cursor-zoom-in"
                            >
                              <img
                                src={pg.thumbUrl}
                                alt={`Trang ${pg.pageNumber}`}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) =>
                                  handleCdnImageError(e, pg.url, 440)
                                }
                                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                              />
                              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-200">
                                #{pg.pageNumber}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
                  Chọn một bộ truyện ở danh sách để xem thử và thêm vào Pack.
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Queue Tab: Active Open Tabs in Pack */
          <div className="flex flex-1 min-h-0 flex-col p-4 space-y-3 overflow-y-auto custom-scrollbar">
            {packItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
                <Layers className="h-10 w-10 text-zinc-700" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-zinc-200">
                    Pack đang trống
                  </p>
                  <p className="text-xs text-zinc-400">
                    Chuyển sang tab &ldquo;Chọn truyện &amp; Xem thử&rdquo; để gom các bộ muốn đọc vào đây.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("browse")}
                  className="rounded-full bg-[#ff79c6] px-4 py-2 text-xs font-black text-zinc-950 cursor-pointer"
                >
                  Chọn truyện ngay
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-zinc-400">
                    Thứ tự đọc tuần tự — đọc xong mỗi bộ bấm{" "}
                    <strong className="text-zinc-200">Đóng &amp; sang bộ tiếp</strong> như tắt tab.
                  </p>
                  <button
                    type="button"
                    onClick={clearPack}
                    className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Xóa cả Pack</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {packItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-900/70 p-2.5"
                    >
                      <span className="w-6 text-center font-mono text-xs font-black text-[#ff79c6]">
                        #{idx + 1}
                      </span>
                      <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                        {item.coverUrl ? (
                          <img
                            src={withThumbWidth(item.coverUrl, 180)}
                            alt={item.comicTitle}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) =>
                              handleCdnImageError(e, item.coverUrl, 180)
                            }
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs sm:text-sm font-bold text-white">
                          {item.comicTitle}
                        </p>
                        <p className="truncate text-[11px] text-[#ff79c6]">
                          {item.chapterName}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePackItem(item.id, -1)}
                          aria-label="Đẩy lên"
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === packItems.length - 1}
                          onClick={() => movePackItem(item.id, 1)}
                          aria-label="Đẩy xuống"
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromPack(item.id)}
                          aria-label="Đóng khỏi Pack"
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 active:scale-95 cursor-pointer"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Sticky Mobile Pack Start Footer */}
        {packItems.length > 0 && (
          <div className="md:hidden border-t border-white/10 bg-zinc-950/95 px-4 py-2.5">
            <button
              type="button"
              onClick={handleStartPack}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff79c6] text-xs font-black text-zinc-950 shadow-lg active:scale-[0.98] transition cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Bắt đầu đọc Pack ({packItems.length} tab)</span>
            </button>
          </div>
        )}
      </div>

      {/* Lightbox Zoom for Preview Page */}
      {zoomUrl && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setZoomUrl(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 cursor-zoom-out"
        >
          <img
            src={zoomUrl}
            alt="Xem phóng to"
            referrerPolicy="no-referrer"
            className="max-h-[90dvh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
