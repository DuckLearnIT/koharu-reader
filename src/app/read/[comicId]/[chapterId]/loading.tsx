export default function ReaderLoading() {
  return (
    <div className="min-h-screen bg-[#07070b] text-zinc-100 flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-xl aspect-[3/4] rounded-2xl border border-white/10 bg-zinc-900/70 flex flex-col items-center justify-center gap-3">
        <div className="h-8 w-8 rounded-full border-2 border-rose-500 border-t-transparent animate-spin" />
        <p className="text-xs font-medium text-zinc-400">Đang tải trang truyện...</p>
      </div>
    </div>
  );
}
