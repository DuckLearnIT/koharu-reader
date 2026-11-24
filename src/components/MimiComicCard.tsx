"use client";

import { memo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FolderPlus, Heart, Layers, Play } from "lucide-react";
import type { ComicSeries, ComicTagMeta, ReadingProgress } from "@/types/comic";
import { resolveComicTitle, splitParodies, toggleFavorite } from "@/lib/reading-storage";
import { handleCdnImageError, withThumbWidth } from "@/lib/image-url";

interface MimiComicCardProps {
  comic: ComicSeries;
  meta?: ComicTagMeta;
  progress?: ReadingProgress;
  isFavorite: boolean;
  priority?: boolean;
  onSelectFacet?: (kind: "parody" | "char" | "tag", value: string) => void;
  onOpenAlbumPicker?: (comic: ComicSeries) => void;
  onOpenPackPicker?: (comic: ComicSeries) => void;
}

export const MimiComicCard = memo(function MimiComicCard({
  comic,
  meta,
  progress,
  isFavorite,
  priority = false,
  onSelectFacet,
  onOpenAlbumPicker,
  onOpenPackPicker,
}: MimiComicCardProps) {
  const router = useRouter();
  const pct = progress
    ? Math.min(
        100,
        Math.max(
          5,
          Math.round(((progress.pageIndex + 1) / Math.max(1, progress.totalPages)) * 100)
        )
      )
    : 0;

  const displayTitle = resolveComicTitle(comic, meta);
  const parodies = splitParodies(meta?.parody);
  const chars = meta?.characters ?? [];
  const tags = meta?.tags ?? [];
  const maxTags = parodies.length > 0 ? 1 : 2;
  const visibleTags = tags.slice(0, maxTags);
  const extraCount = Math.max(0, tags.length - maxTags + Math.max(0, chars.length - 1));

  return (
    <Link
      href={`/comic/${encodeURIComponent(comic.id)}`}
      prefetch={false}
      className="kr-card-vis group flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-zinc-900/45 transition-[transform,border-color,background-color] duration-150 hover:-translate-y-0.5 hover:border-[#ff79c6]/45 hover:bg-zinc-900/85 active:scale-[0.98]"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
        {comic.coverUrl ? (
          <img
            src={withThumbWidth(comic.coverUrl, 440)}
            alt={displayTitle}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "low"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => handleCdnImageError(e, comic.coverUrl, 440)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-zinc-700">
            <BookOpen className="h-8 w-8" aria-hidden="true" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />

        {/* Bookmark + Desktop Hover Album/Pack controls */}
        <div className="absolute left-1.5 top-1.5 sm:left-2 sm:top-2 flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleFavorite(comic.id);
            }}
            aria-label={isFavorite ? `Bỏ lưu ${comic.title}` : `Lưu ${comic.title}`}
            className={`flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full backdrop-blur-md transition active:scale-90 cursor-pointer ${
              isFavorite
                ? "bg-[#ff79c6] text-zinc-950 shadow-md"
                : "bg-black/65 text-zinc-200 hover:bg-black/85 hover:text-[#ff79c6]"
            }`}
          >
            <Heart className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${isFavorite ? "fill-current" : ""}`} aria-hidden="true" />
          </button>
          {onOpenAlbumPicker && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenAlbumPicker(comic);
              }}
              aria-label={`Thêm ${comic.title} vào Album`}
              title="Thêm vào Album"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-zinc-200 backdrop-blur-md opacity-0 group-hover:opacity-100 hover:bg-black/90 hover:text-[#ff79c6] transition cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {onOpenPackPicker && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenPackPicker(comic);
              }}
              aria-label={`Xem thử & thêm ${comic.title} vào Pack`}
              title="Xem thử & thêm vào Pack đọc"
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-zinc-200 backdrop-blur-md opacity-0 group-hover:opacity-100 hover:bg-black/90 hover:text-[#ff79c6] transition cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Mobile bottom-left unified Album / Pack pill */}
        {(onOpenAlbumPicker || onOpenPackPicker) && (
          <div className="sm:hidden absolute left-1.5 bottom-2 flex items-center gap-0.5 rounded-full bg-black/75 border border-white/10 p-0.5 backdrop-blur-md">
            {onOpenPackPicker && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenPackPicker(comic);
                }}
                aria-label={`Xem thử & thêm ${comic.title} vào Pack`}
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-100 active:scale-90 active:bg-white/15 transition cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {onOpenAlbumPicker && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOpenAlbumPicker(comic);
                }}
                aria-label={`Thêm ${comic.title} vào Album`}
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-100 active:scale-90 active:bg-white/15 transition cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Oneshot / Chapter count badge */}
        <span className="absolute right-1.5 top-1.5 sm:right-2 sm:top-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-bold tracking-wide text-zinc-100 border border-white/10 backdrop-blur-sm">
          {comic.isOneshot ? "Oneshot" : `${comic.chapterCount} chap`}
        </span>

        {/* Resume floating play button */}
        {progress && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              router.push(
                `/read/${encodeURIComponent(comic.id)}/${encodeURIComponent(progress.chapterId)}`
              );
            }}
            aria-label={`Đọc tiếp ${comic.title}`}
            title={`Đọc tiếp ${progress.chapterName} (${pct}%)`}
            className="absolute right-1.5 bottom-2 sm:right-2 sm:bottom-2.5 flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[#ff79c6] text-zinc-950 shadow-lg transition hover:scale-110 active:scale-90 cursor-pointer"
          >
            <Play className="h-4 w-4 sm:h-3.5 sm:w-3.5 fill-current translate-x-0.5" aria-hidden="true" />
          </button>
        )}

        {progress && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/70">
            <div className="h-full bg-[#ff79c6]" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-2 sm:p-2.5 space-y-1.5 sm:space-y-2">
        <div className="space-y-1.5">
          {/* Genre/Tag pills row like MimiHentai */}
          {(parodies.length > 0 || visibleTags.length > 0 || chars.length > 0) && (
            <div className="flex flex-wrap items-center gap-1">
              {parodies[0] && (
                <button
                  type="button"
                  onClick={(e) => {
                    if (!onSelectFacet) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectFacet("parody", parodies[0]);
                  }}
                  className="max-w-full truncate rounded bg-[#ff79c6]/15 border border-[#ff79c6]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#ff79c6] hover:bg-[#ff79c6]/25 cursor-pointer"
                >
                  {parodies[0]}
                </button>
              )}
              {visibleTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={(e) => {
                    if (!onSelectFacet) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectFacet("tag", t);
                  }}
                  className="max-w-full truncate rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 hover:bg-[#ff79c6]/20 hover:text-[#ff79c6] cursor-pointer"
                >
                  {t}
                </button>
              ))}
              {visibleTags.length === 0 && chars[0] && (
                <button
                  type="button"
                  onClick={(e) => {
                    if (!onSelectFacet) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectFacet("char", chars[0]);
                  }}
                  className="max-w-full truncate rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
                >
                  {chars[0]}
                </button>
              )}
              {extraCount > 0 && (
                <span className="rounded bg-zinc-800/70 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                  +{extraCount}
                </span>
              )}
            </div>
          )}

          <h3 className="line-clamp-2 text-[13px] font-bold leading-snug text-zinc-100 group-hover:text-[#ff79c6] transition-colors">
            {displayTitle}
          </h3>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span className="truncate">
            {chars.length > 0
              ? chars.slice(0, 2).join(", ")
              : parodies.length > 1
                ? parodies.slice(1).join(", ")
                : comic.isOneshot
                  ? "Oneshot"
                  : `${comic.chapterCount} chương`}
          </span>
          {progress && (
            <span className="shrink-0 font-mono text-[10px] text-[#ff79c6]">
              {pct}%
            </span>
          )}
        </div>
      </div>
    </Link>
  );
});
