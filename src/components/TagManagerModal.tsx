"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import type { ComicSeries, ComicTagMeta } from "@/types/comic";
import {
  type AiTagProvider,
  loadAiKey,
  loadAiModel,
  loadAiProvider,
  loadDeepSeekKey,
  resolveComicMeta,
  resolveComicTitle,
  saveAiKey,
  saveAiModel,
  saveAiProvider,
  saveBulkComicMeta,
  saveBulkDisplayTitles,
  saveComicMeta,
  saveDeepSeekKey,
} from "@/lib/reading-storage";

const DEFAULT_MODEL_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "", label: "Tự động theo hãng (gemini-2.5-flash / deepseek-chat)" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Vision 5 ảnh — Khuyên dùng)" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro (Vision 5 ảnh — Nhận diện sâu nhất)" },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (Vision 5 ảnh — Siêu nhanh)" },
  { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash (Vision 5 ảnh)" },
  { id: "deepseek-chat", label: "DeepSeek V3 Chat (Phân tích tên bộ & chương con)" },
  { id: "deepseek-reasoner", label: "DeepSeek R1 Reasoner (Suy luận sâu)" },
];

interface TagManagerModalProps {
  comics: ComicSeries[];
  metaMap: Record<string, ComicTagMeta>;
  initialComic?: ComicSeries | null;
  initialMode?: "tag" | "rename";
  onClose: () => void;
}

export function TagManagerModal({
  comics,
  metaMap,
  initialComic = null,
  initialMode = "tag",
  onClose,
}: TagManagerModalProps) {
  const [hasServerKey, setHasServerKey] = useState<boolean | null>(null);
  const [browserKey, setBrowserKey] = useState(() => loadAiKey());
  const [deepseekKey, setDeepseekKey] = useState(() => loadDeepSeekKey());
  const [provider, setProvider] = useState<AiTagProvider>(() => loadAiProvider());
  const [selectedModel, setSelectedModel] = useState(() => loadAiModel());
  const [modelOptions, setModelOptions] = useState(DEFAULT_MODEL_OPTIONS);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [showKeyInput, setShowKeyInput] = useState(false);

  // Batch scan / rename state
  const [isScanning, setIsScanning] = useState(false);
  const [busyMode, setBusyMode] = useState<"tag" | "rename">("tag");
  const [scanIndex, setScanIndex] = useState(0);
  const [scanTotal, setScanTotal] = useState(0);
  const [scanTitle, setScanTitle] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const stopRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Single comic edit state (can be opened directly or picked from list)
  const [activeComic, setActiveComic] = useState<ComicSeries | null>(initialComic);
  const activeMeta = activeComic
    ? resolveComicMeta(activeComic, metaMap)
    : null;
  const [editDisplayTitle, setEditDisplayTitle] = useState(
    activeMeta?.displayTitle ?? ""
  );
  const [editParody, setEditParody] = useState(activeMeta?.parody ?? "");
  const [editChars, setEditChars] = useState(
    activeMeta?.characters.join(", ") ?? ""
  );
  const [editTags, setEditTags] = useState(activeMeta?.tags.join(", ") ?? "");

  // Multi-comic selection state for batch AI scan / rename
  const [comicFilter, setComicFilter] = useState("");
  const [selectedComicIds, setSelectedComicIds] = useState<string[]>(() => {
    if (initialMode === "rename") {
      const unrenamed = comics
        .filter((c) => !resolveComicMeta(c, metaMap).displayTitle)
        .map((c) => c.id);
      return unrenamed.length > 0 ? unrenamed : comics.map((c) => c.id);
    }
    const untagged = comics
      .filter((c) => {
        const m = resolveComicMeta(c, metaMap);
        return !m.parody && m.characters.length === 0 && m.tags.length === 0;
      })
      .map((c) => c.id);
    return untagged.length > 0 ? untagged : comics.map((c) => c.id);
  });

  function selectActiveComic(comic: ComicSeries | null) {
    setActiveComic(comic);
    setErrorMsg(null);
    setStatusMsg(null);
    if (comic) {
      const m = resolveComicMeta(comic, metaMap);
      setEditDisplayTitle(m.displayTitle ?? "");
      setEditParody(m.parody ?? "");
      setEditChars(m.characters.join(", "));
      setEditTags(m.tags.join(", "));
    }
  }

  function toggleComicSelection(id: string) {
    setSelectedComicIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  useEffect(() => {
    fetch("/api/ai-tags")
      .then((r) => r.json())
      .then((d: { hasServerKey?: boolean }) => {
        const ok = Boolean(d?.hasServerKey);
        setHasServerKey(ok);
        if (!ok && !loadAiKey() && !loadDeepSeekKey()) {
          setShowKeyInput(true);
        }
      })
      .catch(() => setHasServerKey(false));

    return () => {
      stopRef.current = true;
    };
  }, []);

  const taggedCount = comics.filter((c) => {
    const m = resolveComicMeta(c, metaMap);
    return Boolean(m.parody || m.characters.length > 0 || m.tags.length > 0);
  }).length;
  const renamedCount = comics.filter((c) =>
    Boolean(resolveComicMeta(c, metaMap).displayTitle)
  ).length;
  const untaggedComics = comics.filter((c) => {
    const m = resolveComicMeta(c, metaMap);
    return !m.parody && m.characters.length === 0 && m.tags.length === 0;
  });
  const unrenamedComics = comics.filter(
    (c) => !resolveComicMeta(c, metaMap).displayTitle
  );

  async function handleRefreshModels() {
    if (isLoadingModels) return;
    setIsLoadingModels(true);
    try {
      const res = await fetch("/api/ai-tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "list-models",
          apiKey: browserKey.trim() || undefined,
          deepseekKey: deepseekKey.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        models?: Array<{ id: string; label: string }>;
      };
      if (data.ok && data.models && data.models.length > 0) {
        const seen = new Set<string>([""]);
        const merged: Array<{ id: string; label: string }> = [DEFAULT_MODEL_OPTIONS[0]];
        for (const m of [...data.models, ...DEFAULT_MODEL_OPTIONS.slice(1)]) {
          if (!seen.has(m.id)) {
            seen.add(m.id);
            merged.push({ id: m.id, label: m.label });
          }
        }
        setModelOptions(merged);
        setStatusMsg(`Đã đồng bộ ${data.models.length} model mới nhất từ API`);
      }
    } catch {
      // Keep default options
    } finally {
      setIsLoadingModels(false);
    }
  }

  async function scanOneComic(comic: ComicSeries): Promise<ComicTagMeta> {
    const keyToUse = browserKey.trim() || undefined;
    const dsKeyToUse = deepseekKey.trim() || undefined;
    const res = await fetch("/api/ai-tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        comicId: comic.id,
        title: comic.title,
        coverUrl: comic.coverUrl,
        sampleImageIds: comic.sampleImageIds,
        chapterIds: comic.chapters.map((ch) => ch.id),
        chapterNames: comic.chapters.map((ch) => ch.name),
        apiKey: keyToUse,
        deepseekKey: dsKeyToUse,
        provider,
        model: selectedModel.trim() || undefined,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      meta?: ComicTagMeta;
      error?: string;
      needsKey?: boolean;
    };
    if (!res.ok || !data.meta) {
      if (data.needsKey) setShowKeyInput(true);
      throw new Error(data.error || "Lỗi gọi AI API");
    }
    return data.meta;
  }

  async function renameBatchChunk(
    chunk: ComicSeries[]
  ): Promise<Record<string, string>> {
    const keyToUse = browserKey.trim() || undefined;
    const dsKeyToUse = deepseekKey.trim() || undefined;
    const payloadItems = chunk.map((c) => {
      const m = resolveComicMeta(c, metaMap);
      return {
        id: c.id,
        title: c.title,
        parody: m.parody,
        characters: m.characters,
        tags: m.tags,
        summary: m.summary,
        chapterNames: c.chapters.map((ch) => ch.name),
      };
    });
    const res = await fetch("/api/ai-tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "rename-batch",
        items: payloadItems,
        apiKey: keyToUse,
        deepseekKey: dsKeyToUse,
        provider,
        model: selectedModel.trim() || undefined,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      titles?: Record<string, string>;
      error?: string;
      needsKey?: boolean;
    };
    if (!res.ok || !data.titles) {
      if (data.needsKey) setShowKeyInput(true);
      throw new Error(data.error || "Lỗi gọi AI đổi tên");
    }
    return data.titles;
  }

  async function handleRenameSingle() {
    if (!activeComic || isScanning) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyMode("rename");
    setIsScanning(true);
    try {
      const titles = await renameBatchChunk([activeComic]);
      const newTitle = titles[activeComic.id];
      if (!newTitle) {
        throw new Error("AI chưa trả về tên mới cho bộ truyện này");
      }
      saveBulkDisplayTitles([activeComic], { [activeComic.id]: newTitle }, "ai");
      setEditDisplayTitle(newTitle);
      setStatusMsg(`Đã Việt hóa tên thành: "${newTitle}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsScanning(false);
    }
  }

  async function handleScanSingle() {
    if (!activeComic || isScanning) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyMode("tag");
    setIsScanning(true);
    try {
      const meta = await scanOneComic(activeComic);
      const mergedMeta: ComicTagMeta = {
        ...meta,
        displayTitle: meta.displayTitle || editDisplayTitle.trim() || activeMeta?.displayTitle,
      };
      saveComicMeta(activeComic.id, mergedMeta);
      if (mergedMeta.displayTitle) setEditDisplayTitle(mergedMeta.displayTitle);
      setEditParody(mergedMeta.parody ?? "");
      setEditChars(mergedMeta.characters.join(", "));
      setEditTags(mergedMeta.tags.join(", "));
      setStatusMsg(
        `Đã quét xong: ${mergedMeta.displayTitle || mergedMeta.parody || "OK"} · ${mergedMeta.characters.length} nhân vật`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsScanning(false);
    }
  }

  function handleSaveManual() {
    if (!activeComic) return;
    const parseList = (raw: string) =>
      Array.from(
        new Set(
          raw
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
    const meta: ComicTagMeta = {
      displayTitle: editDisplayTitle.trim(),
      parody: editParody.trim() || undefined,
      characters: parseList(editChars),
      tags: parseList(editTags).map((t) => t.toLowerCase()),
      summary: activeMeta?.summary,
      updatedAt: Date.now(),
      source: "manual",
    };
    saveComicMeta(activeComic.id, meta);
    setStatusMsg("Đã lưu tên hiển thị & tag cho truyện!");
  }

  const filteredComics = comics.filter((c) => {
    const q = comicFilter.trim().toLowerCase();
    if (!q) return true;
    const m = resolveComicMeta(c, metaMap);
    return (
      c.title.toLowerCase().includes(q) ||
      (m.displayTitle ?? "").toLowerCase().includes(q) ||
      (m.parody ?? "").toLowerCase().includes(q) ||
      m.characters.some((ch) => ch.toLowerCase().includes(q))
    );
  });

  async function handleBatchRename() {
    if (isScanning) return;
    const selectedSet = new Set(selectedComicIds);
    const targets = comics.filter((c) => selectedSet.has(c.id));
    if (targets.length === 0) {
      setErrorMsg("Hãy tích chọn ít nhất 1 bộ truyện để AI đổi tên.");
      return;
    }

    stopRef.current = false;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyMode("rename");
    setIsScanning(true);
    setScanTotal(targets.length);
    setScanIndex(0);

    const BATCH_SIZE = 10;
    let okCount = 0;
    for (let i = 0; i < targets.length; i += BATCH_SIZE) {
      if (stopRef.current) break;
      const chunk = targets.slice(i, i + BATCH_SIZE);
      setScanIndex(Math.min(targets.length, i + chunk.length));
      setScanTitle(
        chunk.length === 1
          ? chunk[0].title
          : `${chunk.length} bộ (${chunk[0].title.slice(0, 28)}...)`
      );
      try {
        const titles = await renameBatchChunk(chunk);
        saveBulkDisplayTitles(chunk, titles, "ai");
        okCount += Object.keys(titles).length;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(`Dừng ở nhóm ${Math.floor(i / BATCH_SIZE) + 1}: ${msg}`);
        break;
      }
    }

    setIsScanning(false);
    setScanTitle("");
    if (okCount > 0) {
      setStatusMsg(`AI đã Việt hóa tên thành công cho ${okCount}/${targets.length} truyện!`);
    }
  }

  async function handleBatchScan() {
    if (isScanning) return;
    const selectedSet = new Set(selectedComicIds);
    const targets = comics.filter((c) => selectedSet.has(c.id));
    if (targets.length === 0) {
      setErrorMsg("Hãy tích chọn ít nhất 1 bộ truyện để quét AI tag.");
      return;
    }

    stopRef.current = false;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyMode("tag");
    setIsScanning(true);
    setScanTotal(targets.length);
    setScanIndex(0);

    let okCount = 0;
    for (let i = 0; i < targets.length; i += 1) {
      if (stopRef.current) break;
      const comic = targets[i];
      setScanIndex(i + 1);
      setScanTitle(comic.title);
      try {
        const meta = await scanOneComic(comic);
        const cur = resolveComicMeta(comic, metaMap);
        saveComicMeta(comic.id, {
          ...meta,
          displayTitle: meta.displayTitle || cur.displayTitle,
        });
        okCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(`Dừng ở "${comic.title}": ${msg}`);
        break;
      }
    }

    setIsScanning(false);
    setScanTitle("");
    if (okCount > 0) {
      setStatusMsg(`AI đã gắn tag & Việt hóa tên cho ${okCount}/${targets.length} truyện!`);
    }
  }

  function handleExportJson() {
    const merged: Record<string, ComicTagMeta> = {};
    for (const c of comics) {
      const m = resolveComicMeta(c, metaMap);
      if (m.displayTitle || m.parody || m.characters.length > 0 || m.tags.length > 0) {
        merged[c.id] = m;
      }
    }
    const blob = new Blob([JSON.stringify(merged, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "koharu-tags.json";
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg("Đã tải xuống file backup koharu-tags.json");
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as Record<string, ComicTagMeta>;
      if (parsed && typeof parsed === "object") {
        saveBulkComicMeta(parsed);
        setStatusMsg(`Đã nạp tag cho ${Object.keys(parsed).length} truyện!`);
      }
    } catch {
      setErrorMsg("File JSON không hợp lệ.");
    } finally {
      e.target.value = "";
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
        aria-label="AI Gắn Tag Nhân vật và Parody"
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0c0e15]/95 backdrop-blur-2xl shadow-2xl safe-bottom"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/40 text-violet-300">
              <Wand2 className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-white">
                {activeComic
                  ? "Đổi Tên Việt Hóa & Tag Truyện"
                  : "AI Đổi Tên Việt Hóa & Auto-Tag"}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {activeComic
                  ? resolveComicTitle(activeComic, metaMap)
                  : `Đã đổi tên ${renamedCount}/${comics.length} · Đã tag ${taggedCount}/${comics.length} · Chọn ${selectedComicIds.length}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeComic && comics.length > 1 && (
              <button
                type="button"
                onClick={() => selectActiveComic(null)}
                className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-white/10 cursor-pointer"
              >
                Danh sách truyện
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng quản lý tag"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* API Key config row */}
          <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <KeyRound className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>
                  {hasServerKey
                    ? "Đã có AI API Key trên server (sẵn sàng quét AI)"
                    : browserKey || deepseekKey
                      ? `Đang lưu: ${browserKey ? "Gemini ✓" : ""}${browserKey && deepseekKey ? " · " : ""}${deepseekKey ? "DeepSeek ✓" : ""}`
                      : "Cần Gemini / DeepSeek API Key để quét AI tự động"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowKeyInput((v) => !v)}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                {showKeyInput ? "Ẩn" : "Đổi / Nhập key"}
              </button>
            </div>

            {showKeyInput && (
              <div className="space-y-2.5 pt-1">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400">
                    1. Gemini API Key (giữ nguyên key cũ, quét bìa Vision)
                  </label>
                  <input
                    type="password"
                    value={browserKey}
                    onChange={(e) => {
                      setBrowserKey(e.target.value);
                      saveAiKey(e.target.value);
                    }}
                    placeholder="Dán AIza... (Gemini)"
                    className="h-9 w-full rounded-xl border border-white/15 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400">
                    2. DeepSeek API Key (độc lập, không ghi đè Gemini)
                  </label>
                  <input
                    type="password"
                    value={deepseekKey}
                    onChange={(e) => {
                      setDeepseekKey(e.target.value);
                      saveDeepSeekKey(e.target.value);
                    }}
                    placeholder="Dán sk-... (DeepSeek)"
                    className="h-9 w-full rounded-xl border border-white/15 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-zinc-400 mr-1">Ưu tiên:</span>
                  {(
                    [
                      ["auto", "Tự động"],
                      ["gemini", "Gemini"],
                      ["deepseek", "DeepSeek"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setProvider(val);
                        saveAiProvider(val);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        provider === val
                          ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                          : "bg-white/5 text-zinc-400 border border-white/10 hover:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Model selector row (always accessible) */}
            <div className="pt-1 border-t border-white/10 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-zinc-300">
                  Model quét AI (lấy mẫu 5 ảnh ở giữa các phần / truyện con)
                </label>
                <button
                  type="button"
                  onClick={handleRefreshModels}
                  disabled={isLoadingModels}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isLoadingModels ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>Cập nhật model mới</span>
                </button>
              </div>
              <select
                value={selectedModel}
                onChange={(e) => {
                  setSelectedModel(e.target.value);
                  saveAiModel(e.target.value);
                }}
                aria-label="Chọn model AI quét tag"
                className="h-9 w-full rounded-xl border border-white/15 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-cyan-400 focus:outline-none"
              >
                {modelOptions.map((opt) => (
                  <option key={opt.id || "__auto__"} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeComic ? (
            /* Single comic AI rename + scan + manual quick edit */
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRenameSingle}
                  disabled={isScanning}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff79c6] px-4 text-xs font-black text-zinc-950 hover:bg-[#ff92d0] active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
                >
                  {isScanning && busyMode === "rename" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang Việt hóa tên...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>AI Dịch Tên Việt Hóa</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleScanSingle}
                  disabled={isScanning}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-xs font-bold text-white hover:bg-violet-500 active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
                >
                  {isScanning && busyMode === "tag" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang quét 5 ảnh...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" aria-hidden="true" />
                      <span>Quét AI Tag + Tên (5 ảnh)</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-2.5 pt-1">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[#ff79c6]">
                      Tên hiển thị (Việt hóa)
                    </label>
                    {editDisplayTitle.trim() && (
                      <button
                        type="button"
                        onClick={() => setEditDisplayTitle("")}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Dùng lại tên gốc</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={editDisplayTitle}
                    onChange={(e) => setEditDisplayTitle(e.target.value)}
                    placeholder="Bỏ trống để dùng tên thư mục gốc..."
                    className="h-10 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#ff79c6] focus:outline-none"
                  />
                  <p className="mt-1 truncate text-[11px] text-zinc-500">
                    Tên gốc: {activeComic.title}
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-violet-300">
                    Parody / Tác phẩm gốc
                  </label>
                  <input
                    type="text"
                    value={editParody}
                    onChange={(e) => setEditParody(e.target.value)}
                    placeholder="vd: Blue Archive, Genshin Impact, Original..."
                    className="h-10 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-cyan-300">
                    Nhân vật (phân tách bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={editChars}
                    onChange={(e) => setEditChars(e.target.value)}
                    placeholder="vd: Takanashi Hoshino, Sunaookami Shiroko"
                    className="h-10 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Tags thể loại (phân tách bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="vd: vanilla, romance, schoolgirl, full color"
                    className="h-10 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSaveManual}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 text-xs font-bold text-white hover:border-white/30 cursor-pointer"
                >
                  <Save className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Lưu Tên &amp; Tag Thủ Công</span>
                </button>
              </div>
            </div>
          ) : (
            /* Interactive Comic Selection + Batch Library Rename / Scan */
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    Chọn truyện ({selectedComicIds.length}/{comics.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedComicIds(unrenamedComics.map((c) => c.id))
                      }
                      className="rounded-lg border border-[#ff79c6]/30 bg-[#ff79c6]/10 px-2 py-1 text-[11px] font-medium text-[#ff79c6] hover:bg-[#ff79c6]/20 cursor-pointer"
                    >
                      Chưa đổi tên ({unrenamedComics.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedComicIds(untaggedComics.map((c) => c.id))
                      }
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-white/10 cursor-pointer"
                    >
                      Chưa tag ({untaggedComics.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedComicIds(filteredComics.map((c) => c.id))
                      }
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-cyan-300 hover:bg-white/10 cursor-pointer"
                    >
                      Tất cả ({filteredComics.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedComicIds([])}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-zinc-400 hover:bg-white/10 cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={comicFilter}
                  onChange={(e) => setComicFilter(e.target.value)}
                  placeholder="Tìm nhanh truyện để tích chọn, đổi tên hoặc sửa tag..."
                  className="h-9 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
                />

                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {filteredComics.map((comic) => {
                    const checked = selectedComicIds.includes(comic.id);
                    const meta = resolveComicMeta(comic, metaMap);
                    const shownTitle = meta.displayTitle || comic.title;
                    const hasTag = Boolean(
                      meta.parody || meta.characters.length > 0 || meta.tags.length > 0
                    );
                    return (
                      <div
                        key={comic.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition ${
                          checked
                            ? "border-violet-500/40 bg-violet-500/10"
                            : "border-white/5 bg-zinc-900/60 hover:border-white/15"
                        }`}
                      >
                        <label className="flex flex-1 items-center gap-2.5 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleComicSelection(comic.id)}
                            className="h-4 w-4 shrink-0 rounded accent-violet-500 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-zinc-100">
                              {shownTitle}
                            </p>
                            {meta.displayTitle && (
                              <p className="truncate text-[10px] text-zinc-500">
                                Gốc: {comic.title}
                              </p>
                            )}
                            <p className="truncate text-[11px] text-zinc-400">
                              {hasTag
                                ? `${meta.parody || "Đã tag"} · ${meta.characters.length} NV · ${meta.tags.length} tag`
                                : "Chưa có tag"}
                            </p>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() => selectActiveComic(comic)}
                          className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-violet-300 hover:bg-violet-500/20 cursor-pointer"
                        >
                          Sửa / Quét lẻ
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {isScanning ? (
                <div className="space-y-2.5 rounded-2xl border border-violet-500/35 bg-violet-950/20 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-violet-200 truncate pr-2">
                      {busyMode === "rename" ? "Đang Việt hóa tên: " : "Đang quét: "}
                      {scanTitle}
                    </span>
                    <span className="font-mono tabular-nums text-violet-300">
                      {scanIndex}/{scanTotal}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-200 ${
                        busyMode === "rename" ? "bg-[#ff79c6]" : "bg-violet-500"
                      }`}
                      style={{
                        width: `${Math.round(
                          (scanIndex / Math.max(1, scanTotal)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      stopRef.current = true;
                    }}
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-600/20 text-xs font-semibold text-rose-200 hover:bg-rose-600/30 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Dừng lại</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleBatchRename}
                    disabled={selectedComicIds.length === 0}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#ff79c6] px-4 text-xs sm:text-sm font-black text-zinc-950 shadow-lg hover:bg-[#ff92d0] active:scale-[0.99] transition cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedComicIds.length > 0
                        ? `AI Đổi Tên (${selectedComicIds.length} bộ)`
                        : "Chọn truyện để đổi tên"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchScan}
                    disabled={selectedComicIds.length === 0}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-violet-600 px-4 text-xs sm:text-sm font-bold text-white shadow-lg hover:bg-violet-500 active:scale-[0.99] transition cursor-pointer disabled:opacity-50"
                  >
                    <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {selectedComicIds.length > 0
                        ? `AI Tag + Tên (${selectedComicIds.length} bộ)`
                        : "Chọn truyện để quét"}
                    </span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 text-xs font-medium text-zinc-200 hover:border-white/25 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Xuất JSON Tag</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 text-xs font-medium text-zinc-200 hover:border-white/25 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Nạp JSON Tag</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
