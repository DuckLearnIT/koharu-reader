import { notFound } from "next/navigation";
import { getReaderData } from "@/lib/drive";
import { VerticalReader } from "@/components/VerticalReader";

export const dynamic = "force-dynamic";

export default async function ReaderPage({
  params,
}: {
  params: Promise<{ comicId: string; chapterId: string }>;
}) {
  const { comicId: rawComicId, chapterId: rawChapterId } = await params;
  const comicId = decodeURIComponent(rawComicId);
  const chapterId = decodeURIComponent(rawChapterId);

  const { comic, chapter, pages, prevChapter, nextChapter } =
    await getReaderData(comicId, chapterId);

  if (!comic || !chapter) {
    notFound();
  }

  return (
    <VerticalReader
      comic={comic}
      chapter={chapter}
      pages={pages}
      prevChapter={prevChapter}
      nextChapter={nextChapter}
    />
  );
}
