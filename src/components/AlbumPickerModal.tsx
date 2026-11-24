"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, FolderHeart, Plus, X } from "lucide-react";
import type { ComicSeries } from "@/types/comic";
import {
  EMPTY_ALBUMS,
  createAlbum,
  loadAlbums,
  subscribeStorage,
  toggleComicInAlbum,
} from "@/lib/reading-storage";

interface AlbumPickerModalProps {
  comic: ComicSeries;
  onClose: () => void;
}

export function AlbumPickerModal({ comic, onClose }: AlbumPickerModalProps) {
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const albums = useSyncExternalStore(subscribeStorage, loadAlbums, () => EMPTY_ALBUMS);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    createAlbum(newName, newDesc, comic.id);
    setNewName("");
    setNewDesc("");
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Thêm vào Album"
        className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-white/10 bg-[#111116] shadow-2xl safe-bottom"
      >
        <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>
        <div className="flex items-center justify-between border-b border-white/10 px-4 sm:px-5 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <FolderHeart className="h-4 w-4 text-[#ff79c6]" aria-hidden="true" />
              <span>Thêm vào Album</span>
            </h2>
            <p className="mt-0.5 truncate text-xs text-zinc-400">{comic.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-zinc-300 hover:text-white active:scale-95 transition cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-4 custom-scrollbar">
          {albums.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-400">
              Bạn chưa có Album nào. Tạo Album đầu tiên bên dưới nhé!
            </p>
          ) : (
            albums.map((alb) => {
              const inside = alb.comicIds.includes(comic.id);
              return (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => toggleComicInAlbum(alb.id, comic.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                    inside
                      ? "border-[#ff79c6]/50 bg-[#ff79c6]/12 text-white"
                      : "border-white/10 bg-zinc-900/70 text-zinc-200 hover:border-white/25"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{alb.name}</p>
                    <p className="text-[11px] text-zinc-400">
                      {alb.comicIds.length} truyện
                      {alb.description ? ` · ${alb.description}` : ""}
                    </p>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                      inside
                        ? "border-[#ff79c6] bg-[#ff79c6] text-zinc-950"
                        : "border-zinc-600 text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                  </span>
                </button>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="space-y-2 border-t border-white/10 bg-zinc-950/70 p-4"
        >
          <p className="text-xs font-semibold text-zinc-300">Tạo Album mới &amp; thêm ngay</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Tên album (vd: Art siêu đẹp, Best Waifu)..."
              className="h-10 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="flex h-10 shrink-0 items-center gap-1 rounded-xl bg-[#ff79c6] px-3.5 text-xs font-bold text-zinc-950 transition hover:bg-[#ff92d0] disabled:opacity-45 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tạo</span>
            </button>
          </div>
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Mô tả ngắn (tuỳ chọn)..."
            className="h-9 w-full rounded-xl border border-white/10 bg-zinc-900/70 px-3 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
          />
        </form>
      </div>
    </div>
  );
}
