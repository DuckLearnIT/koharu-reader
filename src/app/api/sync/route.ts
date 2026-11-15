import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getLibrary } from "@/lib/drive";

export const dynamic = "force-dynamic";

export async function POST() {
  revalidateTag("drive-library", "max");
  revalidatePath("/", "layout");
  const { comics, isDemo, diagnostic } = await getLibrary(true);
  return NextResponse.json({
    ok: !diagnostic?.error,
    count: comics.length,
    isDemo,
    diagnostic,
    syncedAt: new Date().toISOString(),
  });
}
