import { notFound } from "next/navigation";
import { getComicDetail } from "@/lib/drive";
import { ComicDetailClient } from "@/components/ComicDetailClient";

export const dynamic = "force-dynamic";

export default async function ComicDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const comicId = decodeURIComponent(id);
  const { comic } = await getComicDetail(comicId);

  if (!comic) {
    notFound();
  }

  return <ComicDetailClient comic={comic} />;
}
