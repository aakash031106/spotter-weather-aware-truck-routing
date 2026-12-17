import { ShieldCheck, Info, Truck } from "lucide-react";

interface AppHeaderProps {
  apiHealthy: boolean | null;
  onOpenRulesModal: () => void;
}

export function AppHeader({ apiHealthy, onOpenRulesModal }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-spotter-800/60 bg-spotter-950 text-white shadow-sm">
      <div className="mx-auto flex max-w-[1480px] items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-spotter-700/80 ring-1 ring-white/15">
            <Truck className="h-5 w-5 text-cyan-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-white">
                Spotter AI
              </span>
              <span className="rounded bg-spotter-800 px-1.5 py-0.5 text-[11px] font-medium text-cyan-200 ring-1 ring-cyan-400/20">
                Weather-Aware Dispatch
              </span>
            </div>
            <p className="text-xs text-slate-300">
              ETA-synchronized corridor risk &amp; load-safety routing
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-200 sm:flex"
            title="Backend API status"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                apiHealthy === true
                  ? "bg-emerald-400"
                  : apiHealthy === false
                  ? "bg-red-400"
                  : "bg-slate-400"
              }`}
            />
            <span>
              {apiHealthy === true
                ? "API Online"
                : apiHealthy === false
                ? "API Offline"
                : "Checking API"}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenRulesModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
            <span>Risk &amp; Load Rules</span>
            <Info className="h-3 w-3 opacity-70" />
          </button>
        </div>
      </div>
    </header>
  );
}
