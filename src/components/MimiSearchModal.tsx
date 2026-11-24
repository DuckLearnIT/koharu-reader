"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, Flame, Search, SlidersHorizontal, Tag, Tv, User, X } from "lucide-react";
import type { ComicSeries, ComicTagMeta } from "@/types/comic";
import { resolveComicTitle, splitParodies } from "@/lib/reading-storage";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";

interface MimiSearchModalProps {
  comics: ComicSeries[];
  resolvedMetaById: Record<string, ComicTagMeta>;
  topTags: Array<{ label: string; count: number }>;
  topParodies: Array<{ label: string; count: number }>;
  onSelectFacet: (kind: "tag" | "parody" | "char", value: string) => void;
  onOpenAdvancedSearch: (initialQuery: string) => void;
  onClose: () => void;
}

export function MimiSearchModal({
  comics,
  resolvedMetaById,
  topTags,
  topParodies,
  onSelectFacet,
  onOpenAdvancedSearch,
  onClose,
}: MimiSearchModalProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return comics.slice(0, 8);
    return comics
      .filter((c) => {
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
      })
      .slice(0, 12);
  }, [comics, query, resolvedMetaById]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 backdrop-blur-sm p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-16"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Tìm kiếm truyện"
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d12] shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-3 sm:px-4 py-2.5 sm:py-3">
          <Search className="h-4.5 w-4.5 shrink-0 text-[#ff79c6]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên, parody, nhân vật, tag..."
            className="h-11 sm:h-9 min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Xóa từ khóa"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-white active:scale-95 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onOpenAdvancedSearch(query);
              onClose();
            }}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#ff79c6]/30 bg-[#ff79c6]/10 px-2.5 text-xs font-semibold text-[#ff79c6] hover:bg-[#ff79c6]/20 active:scale-95 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Tìm nâng cao</span>
            <span className="sm:hidden">Lọc</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-300 hover:text-white active:scale-95 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 custom-scrollbar">
          {!query && (topParodies.length > 0 || topTags.length > 0) && (
            <div className="space-y-2.5">
              {topParodies.length > 0 && (
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <Tv className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                    <span>Parody phổ biến</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {topParodies.slice(0, 8).map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          onSelectFacet("parody", p.label);
                          onClose();
                        }}
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:border-[#ff79c6]/50 hover:text-[#ff79c6] cursor-pointer"
                      >
                        <span>{p.label}</span>
                        <span className="font-mono text-[10px] text-zinc-500">{p.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {topTags.length > 0 && (
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <Flame className="h-3.5 w-3.5 text-[#ff79c6]" aria-hidden="true" />
                    <span>Thể loại nổi bật</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {topTags.slice(0, 12).map((t) => (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() => {
                          onSelectFacet("tag", t.label);
                          onClose();
                        }}
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:border-[#ff79c6]/50 hover:text-[#ff79c6] cursor-pointer"
                      >
                        <Tag className="h-3 w-3 opacity-60" aria-hidden="true" />
                        <span>{t.label}</span>
                        <span className="font-mono text-[10px] text-zinc-500">{t.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                {query ? `Kết quả (${matches.length})` : "Truyện mới cập nhật"}
              </p>
              <button
                type="button"
                onClick={() => {
                  onOpenAdvancedSearch(query);
                  onClose();
                }}
                className="text-xs font-semibold text-[#ff79c6] hover:underline cursor-pointer"
              >
                Lọc nâng cao (+/- tag) →
              </button>
            </div>

            {matches.length === 0 ? (
              <div className="rounded-xl border border-white/5 bg-zinc-900/40 py-8 text-center text-xs text-zinc-400">
                Không tìm thấy bộ truyện nào khớp &ldquo;{query}&rdquo;
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {matches.map((comic) => {
                  const m = resolvedMetaById[comic.id];
                  const parodies = splitParodies(m?.parody);
                  return (
                    <Link
                      key={comic.id}
                      href={`/comic/${encodeURIComponent(comic.id)}`}
                      onClick={onClose}
                      className="flex items-center gap-3 rounded-xl border border-white/5 bg-zinc-900/50 p-2 hover:border-[#ff79c6]/40 hover:bg-zinc-900 transition"
                    >
                      <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                        {comic.coverUrl ? (
                          <img
                            src={withThumbWidth(comic.coverUrl, 260)}
                            alt={comic.title}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={(e) => handleCdnImageError(e, comic.coverUrl, 260)}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-600">
                            <BookOpen className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="line-clamp-1 text-xs font-bold text-zinc-100">
                          {resolveComicTitle(comic, m)}
                        </p>
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
                            {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} chap`}
                          </span>
                          {parodies[0] && (
                            <span className="truncate text-[#ff79c6]">{parodies[0]}</span>
                          )}
                          {!parodies[0] && m?.characters[0] && (
                            <span className="flex items-center gap-0.5 truncate text-cyan-300">
                              <User className="h-2.5 w-2.5" aria-hidden="true" />
                              {m.characters[0]}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
