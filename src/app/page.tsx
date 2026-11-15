import { getLibrary } from "@/lib/drive";
import { LibraryView } from "@/components/LibraryView";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { comics, isDemo } = await getLibrary();
  return <LibraryView comics={comics} isDemo={isDemo} />;
}
