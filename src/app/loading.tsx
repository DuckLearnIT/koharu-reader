export default function LibraryLoading() {
  return (
    <div className="min-h-screen bg-[#07070b] text-zinc-100">
      <div className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0d14]/90 px-4 py-3 safe-top">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="h-9 w-40 rounded-xl bg-zinc-800/70 animate-pulse" />
          <div className="h-10 flex-1 max-w-md rounded-2xl bg-zinc-800/60 animate-pulse" />
          <div className="h-9 w-28 rounded-xl bg-zinc-800/70 animate-pulse" />
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/60"
            >
              <div className="aspect-[3/4] w-full bg-zinc-800/60 animate-pulse" />
              <div className="p-3 space-y-2">
                <div className="h-3.5 w-4/5 rounded bg-zinc-800/80 animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-zinc-800/60 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
