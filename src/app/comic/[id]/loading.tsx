export default function ComicDetailLoading() {
  return (
    <div className="min-h-screen bg-[#07070b] text-zinc-100">
      <div className="border-b border-white/10 bg-[#0b0d14]/90 px-4 py-3 safe-top">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="h-9 w-28 rounded-xl bg-zinc-800/70 animate-pulse" />
          <div className="h-9 w-24 rounded-xl bg-zinc-800/70 animate-pulse" />
        </div>
      </div>

      <main className="mx-auto max-w-4xl px-4 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row gap-5 rounded-3xl border border-white/10 bg-zinc-900/60 p-5">
          <div className="mx-auto sm:mx-0 aspect-[3/4] w-44 shrink-0 rounded-2xl bg-zinc-800/70 animate-pulse" />
          <div className="flex-1 space-y-3 pt-1">
            <div className="h-6 w-3/4 rounded-lg bg-zinc-800/80 animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-zinc-800/60 animate-pulse" />
            <div className="h-11 w-44 rounded-2xl bg-rose-600/30 animate-pulse mt-4" />
          </div>
        </div>

        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-13 w-full rounded-2xl border border-white/5 bg-zinc-900/60 animate-pulse"
            />
          ))}
        </div>
      </main>
    </div>
  );
}
