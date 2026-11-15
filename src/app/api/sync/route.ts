import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  revalidateTag("drive-library", "max");
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, syncedAt: new Date().toISOString() });
}
