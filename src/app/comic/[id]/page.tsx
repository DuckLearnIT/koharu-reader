import { notFound } from "next/navigation";
import { DEMO_COMICS } from "@/lib/demo-data";
import { getComicDetail, getLibrary } from "@/lib/drive";
import { ComicDetailClient } from "@/components/ComicDetailClient";

export const dynamic = "force-dynamic";

export default async function ComicDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const comicId = decodeURIComponent(id);
  const { comic, isDemo } = await getComicDetail(comicId);

  if (!comic) {
    notFound();
  }

  const allComics = isDemo ? DEMO_COMICS : (await getLibrary()).comics;

  return <ComicDetailClient comic={comic} allComics={allComics} />;
}
