import { NextRequest, NextResponse } from "next/server";
import {
  fetchDriveImageBase64,
  getChapterPages,
  isDriveConfigured,
} from "@/lib/drive";
import type { ComicTagMeta } from "@/types/comic";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_TAG_MODEL =
  process.env.GEMINI_TAG_MODEL?.trim() || "gemini-2.5-flash";
const DEFAULT_DEEPSEEK_TAG_MODEL =
  process.env.DEEPSEEK_TAG_MODEL?.trim() || "deepseek-chat";

function splitKeys(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((k) => k.trim())
        .filter(Boolean)
    )
  );
}

function resolveGeminiKeys(clientKey?: string): string[] {
  const clientGemini = clientKey && !clientKey.trim().startsWith("sk-") ? clientKey : "";
  return splitKeys(
    [
      clientGemini,
      process.env.GEMINI_API_KEYS || "",
      process.env.GEMINI_API_KEY || "",
      process.env.GOOGLE_AI_API_KEY || "",
    ].join(",")
  );
}

function resolveDeepSeekKeys(clientKey?: string): string[] {
  const clientDeepSeek = clientKey && clientKey.trim().startsWith("sk-") ? clientKey : "";
  return splitKeys(
    [
      clientDeepSeek,
      process.env.DEEPSEEK_API_KEYS || "",
      process.env.DEEPSEEK_API_KEY || "",
    ].join(",")
  );
}

function extractFileIdFromProxyUrl(url?: string): string | null {
  if (!url) return null;
  const m = url.match(/\/api\/image\/([a-zA-Z0-9_-]+)/);
  return m?.[1] ?? null;
}

function normalizeTagArray(raw: unknown, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? "").trim();
    const key = clean.toLowerCase();
    if (clean && clean.length <= 42 && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
      if (out.length >= maxLen) break;
    }
  }
  return out;
}

function pickDistributedMiddle<T>(items: T[], count = 5): T[] {
  if (items.length <= count) return items;
  const out: T[] = [];
  const used = new Set<number>();
  for (let i = 0; i < count; i++) {
    const ratio = (i + 0.5) / count;
    const idx = Math.min(items.length - 1, Math.max(0, Math.floor(items.length * ratio)));
    if (!used.has(idx)) {
      used.add(idx);
      out.push(items[idx]);
    }
  }
  return out;
}

const TAG_SYSTEM_PROMPT =
  "Bạn là chuyên gia phân loại truyện tranh, doujinshi, tuyển tập (anthology) và fanart anime/game (kiểu thư viện Hitomi / Pixiv / Danbooru). " +
  "LƯU Ý QUAN TRỌNG: Một bộ truyện có thể chứa NHIỀU TRUYỆN CON / CHƯƠNG NHỎ với các nhân vật và thể loại khác nhau. " +
  "Bạn được cung cấp tên thư mục, danh sách tên các chương/truyện con (nếu có) và tới 5 bức ảnh lấy mẫu ở giữa các phần của bộ truyện. " +
  "Hãy quét KỸ TẤT CẢ 5 bức ảnh mẫu và tên chương để tổng hợp ĐẦY ĐỦ:\n" +
  "1. `parody`: Tên tác phẩm/game/anime gốc theo chuẩn quốc tế (vd: 'Blue Archive', 'Genshin Impact', 'Honkai: Star Rail', 'Fate/Grand Order', 'Touhou Project', 'Original' nếu không phải parody).\n" +
  "2. `characters`: Mảng TẤT CẢ nhân vật xuất hiện ở bất kỳ bức ảnh/truyện con nào (tối đa 10 nhân vật, tên chuẩn tiếng Anh/Romaji phổ biến, vd: ['Takanashi Hoshino', 'Sunaookami Shiroko', 'Sorasaki Hina']). Nếu là nhân vật gốc hoàn toàn, trả mảng rỗng [] hoặc ['Original Girl'].\n" +
  "3. `tags`: Mảng tối đa 10 tag thể loại/đặc trưng bao quát các truyện con trong bộ bằng tiếng Anh chuẩn tag web truyện (vd: ['anthology', 'vanilla', 'romance', 'schoolgirl', 'swimsuit', 'tsundere', 'full color', 'oneshot']).\n" +
  "4. `summary`: 1 câu tiếng Việt ngắn gọn mô tả bối cảnh/nội dung chính (hoặc các tuyến truyện con).\n" +
  "CHỈ trả về JSON hợp lệ đúng schema: {\"parody\": string, \"characters\": string[], \"tags\": string[], \"summary\": string}.";

function parseTagMetaJson(text: string): ComicTagMeta {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const parsed = JSON.parse(cleaned) as {
    parody?: unknown;
    characters?: unknown;
    tags?: unknown;
    summary?: unknown;
  };

  const parodies = Array.isArray(parsed.parody)
    ? normalizeTagArray(parsed.parody, 5)
    : normalizeTagArray(String(parsed.parody ?? "").split(/[,;]+/), 5);

  return {
    parody: parodies.join(", ") || undefined,
    characters: normalizeTagArray(parsed.characters, 10),
    tags: normalizeTagArray(parsed.tags, 10).map((t) => t.toLowerCase()),
    summary: String(parsed.summary ?? "").trim() || undefined,
    updatedAt: Date.now(),
    source: "ai",
  };
}

function buildContextPrompt(title: string, chapterNames: string[], imageCount: number): string {
  const cleanCh = chapterNames
    .map((c) => c.trim())
    .filter((c) => c && c.toLowerCase() !== "oneshot");
  const chLine =
    cleanCh.length > 0
      ? `\nDanh sách chương / truyện con (${cleanCh.length}): ${cleanCh.slice(0, 20).join(" | ")}`
      : "";
  return `Tên bộ truyện: "${title}"${chLine}\nSố ảnh lấy mẫu ở giữa các phần đính kèm: ${imageCount}`;
}

async function callDeepSeekTagging(
  apiKey: string,
  model: string,
  title: string,
  chapterNames: string[]
): Promise<ComicTagMeta> {
  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      ...(model.toLowerCase() === "deepseek-reasoner" ? {} : { temperature: 0.2 }),
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: TAG_SYSTEM_PROMPT },
        {
          role: "user",
          content: `${buildContextPrompt(title, chapterNames, 0)}\nHãy trả về JSON phân loại parody, characters, tags, summary.`,
        },
      ],
    }),
  });

  const data = (await res.json()) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };

  if (!res.ok) {
    const err = new Error(data?.error?.message || `DeepSeek HTTP ${res.status}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  const text = data?.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) {
    throw new Error("DeepSeek trả về nội dung rỗng");
  }
  return parseTagMetaJson(text);
}

async function callGeminiTagging(
  apiKey: string,
  model: string,
  title: string,
  chapterNames: string[],
  images: Array<{ mimeType: string; base64: string }>
): Promise<ComicTagMeta> {
  const userText = buildContextPrompt(title, chapterNames, images.length);
  const parts: Array<Record<string, unknown>> = [{ text: userText }];
  for (const img of images) {
    parts.push({
      inline_data: {
        mime_type: img.mimeType,
        data: img.base64,
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: TAG_SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts }],
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  const data = (await res.json()) as {
    error?: { code?: number; message?: string };
    promptFeedback?: { blockReason?: string };
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  if (!res.ok) {
    const errMsg = data?.error?.message || `Gemini HTTP ${res.status}`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  const blockReason = data?.promptFeedback?.blockReason;
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  if (blockReason || !text.trim()) {
    const err = new Error(
      blockReason ? `BLOCKED:${blockReason}` : "EMPTY_RESPONSE"
    ) as Error & { blocked?: boolean };
    err.blocked = true;
    throw err;
  }

  return parseTagMetaJson(text);
}

export async function GET() {
  const hasGemini = resolveGeminiKeys().length > 0;
  const hasDeepSeek = resolveDeepSeekKeys().length > 0;
  return NextResponse.json({
    hasServerKey: hasGemini || hasDeepSeek,
    model: hasGemini ? DEFAULT_TAG_MODEL : hasDeepSeek ? DEFAULT_DEEPSEEK_TAG_MODEL : DEFAULT_TAG_MODEL,
  });
}

export interface AiModelOption {
  id: string;
  label: string;
  provider: "gemini" | "deepseek";
}

async function fetchLiveModels(
  geminiKey?: string,
  deepSeekKey?: string
): Promise<AiModelOption[]> {
  const out: AiModelOption[] = [];
  const seen = new Set<string>();

  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(
          geminiKey
        )}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          models?: Array<{
            name?: string;
            displayName?: string;
            supportedGenerationMethods?: string[];
          }>;
        };
        const excluded = ["embedding", "aqa", "-tts", "imagen", "veo", "-live", "robotics"];
        for (const m of data.models ?? []) {
          if (!m.supportedGenerationMethods?.includes("generateContent")) continue;
          const id = (m.name || "").replace(/^models\//, "").trim();
          const low = id.toLowerCase();
          if (!id || !low.includes("gemini") || excluded.some((x) => low.includes(x))) continue;
          if (!seen.has(id)) {
            seen.add(id);
            out.push({
              id,
              label: `${m.displayName || id} (Gemini Vision)`,
              provider: "gemini",
            });
          }
        }
      }
    } catch {
      // Ignore live fetch error
    }
  }

  if (deepSeekKey) {
    try {
      const res = await fetch("https://api.deepseek.com/v1/models", {
        headers: { Authorization: `Bearer ${deepSeekKey}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { data?: Array<{ id?: string }> };
        for (const m of data.data ?? []) {
          const id = (m.id || "").trim();
          if (id && !seen.has(id)) {
            seen.add(id);
            out.push({
              id,
              label: `${id} (DeepSeek)`,
              provider: "deepseek",
            });
          }
        }
      }
    } catch {
      // Ignore live fetch error
    }
  }

  return out;
}

export async function POST(req: NextRequest) {
  let body: {
    action?: "tag" | "list-models";
    comicId?: string;
    title?: string;
    coverUrl?: string;
    sampleImageIds?: string[];
    chapterIds?: string[];
    chapterNames?: string[];
    apiKey?: string;
    deepseekKey?: string;
    provider?: "auto" | "gemini" | "deepseek";
    model?: string;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ" }, { status: 400 });
  }

  const geminiKeys = resolveGeminiKeys(body.apiKey);
  const deepSeekKeys = resolveDeepSeekKeys(body.deepseekKey || body.apiKey);

  if (body.action === "list-models") {
    const models = await fetchLiveModels(geminiKeys[0], deepSeekKeys[0]);
    return NextResponse.json({ ok: true, models });
  }

  const requestedModel = (body.model || "").trim();
  const providerPref = body.provider || "auto";
  const clientTypedDeepSeek = Boolean(body.apiKey?.trim().startsWith("sk-") && !body.deepseekKey);
  const useDeepSeek =
    requestedModel.toLowerCase().startsWith("deepseek-")
      ? true
      : requestedModel.toLowerCase().startsWith("gemini-")
        ? false
        : providerPref === "deepseek"
          ? true
          : providerPref === "gemini"
            ? false
            : clientTypedDeepSeek || (geminiKeys.length === 0 && deepSeekKeys.length > 0);

  const keys = useDeepSeek ? deepSeekKeys : geminiKeys;
  if (keys.length === 0) {
    return NextResponse.json(
      {
        error:
          "Chưa có GEMINI_API_KEY hoặc DEEPSEEK_API_KEY phù hợp với model đã chọn. Hãy nhập key để quét AI tag.",
        needsKey: true,
      },
      { status: 400 }
    );
  }

  const title = (body.title || "").trim() || "Unknown Comic";
  const chapterNames = Array.isArray(body.chapterNames) ? body.chapterNames : [];
  const model = useDeepSeek
    ? requestedModel.toLowerCase().startsWith("deepseek-")
      ? requestedModel
      : DEFAULT_DEEPSEEK_TAG_MODEL
    : requestedModel && !requestedModel.toLowerCase().startsWith("deepseek-")
      ? requestedModel
      : DEFAULT_TAG_MODEL;

  if (useDeepSeek) {
    let lastErr: unknown = null;
    for (const key of keys) {
      try {
        const meta = await callDeepSeekTagging(key, model, title, chapterNames);
        return NextResponse.json({ ok: true, meta, textOnly: true });
      } catch (err) {
        const typed = err as Error & { status?: number };
        lastErr = typed;
        if (typed.status === 429 || typed.status === 402 || typed.status === 403 || typed.status === 401) {
          continue;
        }
        break;
      }
    }
    const message = lastErr instanceof Error ? lastErr.message : String(lastErr);
    return NextResponse.json({ error: message || "Không thể tạo tag AI từ DeepSeek" }, { status: 502 });
  }

  // Collect 5 representative middle images across chapters / sub-stories
  const candidateIds: string[] = [];
  const chapterIds = Array.isArray(body.chapterIds) ? body.chapterIds.filter(Boolean) : [];

  if (isDriveConfigured() && chapterIds.length > 1) {
    // Multi-chapter / multi-story series: pick up to 5 distributed chapters and sample the middle page of each
    const sampledChapters = pickDistributedMiddle(chapterIds, 5);
    const chapterPagesList = await Promise.all(
      sampledChapters.map((chId) => getChapterPages(chId).catch(() => []))
    );
    for (const pages of chapterPagesList) {
      if (pages.length === 0) continue;
      const midPage = pages[Math.floor(pages.length * 0.5)] ?? pages[0];
      const pid = extractFileIdFromProxyUrl(midPage.url) || midPage.id;
      if (pid && !candidateIds.includes(pid)) {
        candidateIds.push(pid);
      }
    }
    // If still fewer than 5 images, fill with 25% / 75% pages from those chapters
    if (candidateIds.length < 5) {
      for (const pages of chapterPagesList) {
        for (const p of pickDistributedMiddle(pages, 3)) {
          const pid = extractFileIdFromProxyUrl(p.url) || p.id;
          if (pid && !candidateIds.includes(pid)) {
            candidateIds.push(pid);
            if (candidateIds.length >= 5) break;
          }
        }
        if (candidateIds.length >= 5) break;
      }
    }
  } else if (isDriveConfigured() && chapterIds.length === 1) {
    // Single folder / anthology oneshot: pick 5 evenly distributed middle pages (10%, 30%, 50%, 70%, 90%)
    try {
      const pages = await getChapterPages(chapterIds[0]);
      for (const p of pickDistributedMiddle(pages, 5)) {
        const pid = extractFileIdFromProxyUrl(p.url) || p.id;
        if (pid && !candidateIds.includes(pid)) {
          candidateIds.push(pid);
        }
      }
    } catch {
      // Fallback to sampleImageIds below
    }
  }

  for (const id of body.sampleImageIds ?? []) {
    if (id && !candidateIds.includes(id) && candidateIds.length < 5) {
      candidateIds.push(id);
    }
  }
  const coverFileId = extractFileIdFromProxyUrl(body.coverUrl);
  if (coverFileId && !candidateIds.includes(coverFileId) && candidateIds.length < 5) {
    candidateIds.push(coverFileId);
  }

  const fetchedImages = await Promise.all(
    candidateIds.slice(0, 5).map((fileId) => fetchDriveImageBase64(fileId))
  );
  const images = fetchedImages.filter(
    (img): img is { mimeType: string; base64: string } => Boolean(img)
  );

  let lastErr: unknown = null;
  for (const key of keys) {
    try {
      const meta = await callGeminiTagging(key, model, title, chapterNames, images);
      return NextResponse.json({ ok: true, meta, sampledCount: images.length });
    } catch (err) {
      const typed = err as Error & { status?: number; blocked?: boolean };
      lastErr = typed;
      if (typed.blocked && images.length > 0) {
        // Fallback 1: if 1 of the 5 middle images triggered safety, try first+middle 2 images before dropping to 0 images
        if (images.length > 2) {
          try {
            const metaPartial = await callGeminiTagging(key, model, title, chapterNames, [
              images[0],
              images[Math.floor(images.length / 2)],
            ]);
            return NextResponse.json({ ok: true, meta: metaPartial, sampledCount: 2 });
          } catch {
            // Continue to title+chapterNames fallback
          }
        }
        try {
          const metaText = await callGeminiTagging(key, model, title, chapterNames, []);
          return NextResponse.json({ ok: true, meta: metaText, fallbackTitleOnly: true });
        } catch (innerErr) {
          lastErr = innerErr;
        }
      }
      if (typed.status === 429 || typed.status === 403 || typed.status === 401) {
        continue; // rotate to next key
      }
      break;
    }
  }

  const message = lastErr instanceof Error ? lastErr.message : String(lastErr);
  return NextResponse.json({ error: message || "Không thể tạo tag AI lúc này" }, { status: 502 });
}
