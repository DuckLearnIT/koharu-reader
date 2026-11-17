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

function resolveGeminiKeys(clientKey?: string): string[] {
  const raw = [
    clientKey || "",
    process.env.GEMINI_API_KEYS || "",
    process.env.GEMINI_API_KEY || "",
    process.env.GOOGLE_AI_API_KEY || "",
  ]
    .join(",")
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  return Array.from(new Set(raw));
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

async function callGeminiTagging(
  apiKey: string,
  model: string,
  title: string,
  images: Array<{ mimeType: string; base64: string }>
): Promise<ComicTagMeta> {
  const systemText =
    "Bạn là chuyên gia phân loại truyện tranh, doujinshi và fanart anime/game (kiểu thư viện Hitomi / Pixiv / Danbooru). " +
    "Từ tên thư mục và các trang ảnh mẫu đính kèm, hãy nhận diện chính xác:\n" +
    "1. `parody`: Tên tác phẩm/game/anime gốc theo chuẩn quốc tế (vd: 'Blue Archive', 'Genshin Impact', 'Honkai: Star Rail', 'Fate/Grand Order', 'Touhou Project', 'Original' nếu không phải parody).\n" +
    "2. `characters`: Mảng tên các nhân vật xuất hiện chính xác nhất (tên chuẩn tiếng Anh/Romaji phổ biến, vd: ['Takanashi Hoshino', 'Sunaookami Shiroko']). Nếu là nhân vật gốc hoàn toàn hoặc không rõ tên riêng, trả mảng rỗng [] hoặc ghi ngắn như ['Original Girl'].\n" +
    "3. `tags`: Mảng tối đa 6 tag thể loại/đặc trưng ngắn gọn bằng tiếng Anh chuẩn tag web truyện (vd: ['vanilla', 'romance', 'schoolgirl', 'swimsuit', 'full color', 'oneshot']).\n" +
    "4. `summary`: 1 câu tiếng Việt ngắn gọn mô tả bối cảnh/nội dung chính.\n" +
    "CHỈ trả về JSON hợp lệ đúng schema: {\"parody\": string, \"characters\": string[], \"tags\": string[], \"summary\": string}.";

  const userText = `Tên thư mục truyện: "${title}"\nSố ảnh mẫu đính kèm: ${images.length}`;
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
      system_instruction: { parts: [{ text: systemText }] },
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

  return {
    parody: String(parsed.parody ?? "").trim() || undefined,
    characters: normalizeTagArray(parsed.characters, 6),
    tags: normalizeTagArray(parsed.tags, 8).map((t) => t.toLowerCase()),
    summary: String(parsed.summary ?? "").trim() || undefined,
    updatedAt: Date.now(),
    source: "ai",
  };
}

export async function GET() {
  return NextResponse.json({
    hasServerKey: resolveGeminiKeys().length > 0,
    model: DEFAULT_TAG_MODEL,
  });
}

export async function POST(req: NextRequest) {
  let body: {
    comicId?: string;
    title?: string;
    coverUrl?: string;
    sampleImageIds?: string[];
    chapterIds?: string[];
    apiKey?: string;
    model?: string;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ" }, { status: 400 });
  }

  const keys = resolveGeminiKeys(body.apiKey);
  if (keys.length === 0) {
    return NextResponse.json(
      {
        error:
          "Chưa có GEMINI_API_KEY trên Vercel hoặc trình duyệt. Hãy nhập key Gemini của bạn để quét AI tag.",
        needsKey: true,
      },
      { status: 400 }
    );
  }

  const title = (body.title || "").trim() || "Unknown Comic";
  const model = (body.model || DEFAULT_TAG_MODEL).trim();

  // Collect up to 3 image IDs (from sampleImageIds -> coverUrl -> first chapter)
  const candidateIds: string[] = [];
  for (const id of body.sampleImageIds ?? []) {
    if (id && !candidateIds.includes(id)) candidateIds.push(id);
  }
  const coverFileId = extractFileIdFromProxyUrl(body.coverUrl);
  if (coverFileId && !candidateIds.includes(coverFileId)) {
    candidateIds.unshift(coverFileId);
  }

  if (candidateIds.length < 2 && isDriveConfigured() && body.chapterIds?.[0]) {
    try {
      const pages = await getChapterPages(body.chapterIds[0]);
      for (const p of pages.slice(0, 3)) {
        const pid = extractFileIdFromProxyUrl(p.url) || p.id;
        if (pid && !candidateIds.includes(pid)) {
          candidateIds.push(pid);
        }
      }
    } catch {
      // Proceed with whatever cover/title we have
    }
  }

  const images: Array<{ mimeType: string; base64: string }> = [];
  for (const fileId of candidateIds.slice(0, 3)) {
    const img = await fetchDriveImageBase64(fileId);
    if (img) images.push(img);
  }

  let lastErr: unknown = null;
  for (const key of keys) {
    try {
      const meta = await callGeminiTagging(key, model, title, images);
      return NextResponse.json({ ok: true, meta });
    } catch (err) {
      const typed = err as Error & { status?: number; blocked?: boolean };
      lastErr = typed;
      if (typed.blocked && images.length > 0) {
        // Fallback: retry with title-only (0 images) when Vision filter blocks spicy cover
        try {
          const metaText = await callGeminiTagging(key, model, title, []);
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
