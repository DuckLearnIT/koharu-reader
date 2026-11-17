import { getLibrary } from "@/lib/drive";
import { LibraryView } from "@/components/LibraryView";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ fresh?: string; tag?: string }>;
}) {
  const sp = await searchParams;
  const forceFresh = Boolean(sp?.fresh);
  const { comics, isDemo, diagnostic } = await getLibrary(forceFresh);
  return (
    <LibraryView
      comics={comics}
      isDemo={isDemo}
      diagnostic={diagnostic}
      initialTag={sp?.tag}
    />
  );
}
