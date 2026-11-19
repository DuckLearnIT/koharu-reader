import { notFound } from "next/navigation";
import { DEMO_COMICS } from "@/lib/demo-data";
import { getLibrary } from "@/lib/drive";
import { ComicDetailClient } from "@/components/ComicDetailClient";

export const dynamic = "force-dynamic";

export default async function ComicDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const comicId = decodeURIComponent(id);
  const { comics, isDemo } = await getLibrary();
  const allComics = isDemo ? DEMO_COMICS : comics;
  const comic = allComics.find((c) => c.id === comicId) ?? null;

  if (!comic) {
    notFound();
  }

  return <ComicDetailClient comic={comic} allComics={allComics} />;
}
