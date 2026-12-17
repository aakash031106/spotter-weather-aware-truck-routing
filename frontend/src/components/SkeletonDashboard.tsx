export function SkeletonDashboard() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading route analysis">
      <div className="h-24 rounded-xl border border-slate-200 bg-white p-5">
        <div className="h-4 w-48 rounded bg-slate-200" />
        <div className="mt-3 h-3 w-3/4 rounded bg-slate-100" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-48 rounded-xl border border-slate-200 bg-white p-5 space-y-3"
          >
            <div className="flex justify-between">
              <div className="h-5 w-32 rounded bg-slate-200" />
              <div className="h-5 w-16 rounded-full bg-slate-200" />
            </div>
            <div className="h-3 w-2/3 rounded bg-slate-100" />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="h-10 rounded bg-slate-100" />
              <div className="h-10 rounded bg-slate-100" />
            </div>
          </div>
        ))}
      </div>

      <div className="h-[460px] rounded-xl border border-slate-200 bg-white p-4">
        <div className="h-full w-full rounded-lg bg-slate-100" />
      </div>
    </div>
  );
}
