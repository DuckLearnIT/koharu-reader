import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { getDriveClient, isDriveConfigured } from "@/lib/drive";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  if (!isDriveConfigured()) {
    return new Response("Google Drive is not configured", { status: 404 });
  }

  const { fileId } = await context.params;
  if (!fileId || !/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return new Response("Invalid fileId", { status: 400 });
  }

  try {
    const drive = getDriveClient();
    const meta = await drive.files.get({
      fileId,
      fields: "mimeType, name, size",
      supportsAllDrives: true,
    });

    const mediaRes = await drive.files.get(
      { fileId, alt: "media", supportsAllDrives: true },
      { responseType: "stream" }
    );

    const nodeStream = mediaRes.data as unknown as Readable;
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    const headers = new Headers();
    headers.set("Content-Type", meta.data.mimeType || "image/webp");
    if (meta.data.size) {
      headers.set("Content-Length", String(meta.data.size));
    }
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("X-Content-Type-Options", "nosniff");

    return new Response(webStream, { status: 200, headers });
  } catch (err) {
    console.error("[drive-image-proxy]", err);
    return new Response("Failed to load image from Google Drive", { status: 502 });
  }
}
