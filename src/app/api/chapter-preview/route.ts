import { NextRequest, NextResponse } from "next/server";
import { findDemoChapter } from "@/lib/demo-data";
import { getChapterPages, isDriveConfigured } from "@/lib/drive";
import { withThumbWidth } from "@/lib/image-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function pickPreviewIndices(total: number, maxCount = 6): number[] {
  if (total <= 0) return [];
  if (total <= maxCount) {
    return Array.from({ length: total }, (_, i) => i);
  }
  // Always include page 1 + evenly sampled pages across the chapter
  const out = new Set<number>([0]);
  for (let i = 1; i < maxCount; i += 1) {
    const idx = Math.min(total - 1, Math.round((i / (maxCount - 1)) * (total - 1)));
    out.add(idx);
  }
  return Array.from(out).sort((a, b) => a - b);
}

export async function GET(req: NextRequest) {
  const comicId = req.nextUrl.searchParams.get("comicId")?.trim() || "";
  const chapterId = req.nextUrl.searchParams.get("chapterId")?.trim() || "";

  if (!chapterId) {
    return NextResponse.json({ error: "Thiếu chapterId" }, { status: 400 });
  }

  try {
    if (!isDriveConfigured()) {
      const demo = findDemoChapter(comicId, chapterId);
      const pages = demo?.pages ?? [];
      const picks = pickPreviewIndices(pages.length, 6).map((idx) => ({
        pageNumber: idx + 1,
        id: pages[idx].id,
        url: pages[idx].url,
        thumbUrl: withThumbWidth(pages[idx].url, 440),
      }));
      return NextResponse.json({
        ok: true,
        totalPages: pages.length,
        pages: picks,
      });
    }

    const pages = await getChapterPages(chapterId);
    const picks = pickPreviewIndices(pages.length, 6).map((idx) => ({
      pageNumber: idx + 1,
      id: pages[idx].id,
      url: pages[idx].url,
      thumbUrl: withThumbWidth(pages[idx].url, 440),
    }));

    return NextResponse.json(
      {
        ok: true,
        totalPages: pages.length,
        pages: picks,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=600",
        },
      }
    );
  } catch (err) {
    console.error("[chapter-preview]", err);
    return NextResponse.json(
      { error: "Không tải được ảnh xem trước của chương này" },
      { status: 502 }
    );
  }
}
