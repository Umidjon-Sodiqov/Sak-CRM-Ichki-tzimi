/**
 * Lightweight inline loading fallback rendered inside <Layout>'s main area
 * ONLY while a lazy page chunk is actively downloading.
 * Keeps Sidebar and Topbar immediately visible and responsive.
 */
export default function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="route-loading-fallback"
      className="space-y-4 animate-fade-in py-2"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-7 w-44 rounded-lg bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
        <div className="h-9 w-36 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-4 flex flex-col justify-between"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
            <div className="h-6 w-32 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
          </div>
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-white dark:bg-[#0D1527] border border-[#E7EAF3] dark:border-slate-800 p-5 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span className="w-4 h-4 border-2 border-[#635BFF] border-t-transparent rounded-full animate-spin" />
          <span>Bo&apos;lim yuklanmoqda...</span>
        </div>
      </div>
    </div>
  )
}
