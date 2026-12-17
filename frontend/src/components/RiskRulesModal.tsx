import { X } from "lucide-react";

interface RiskRulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RiskRulesModal({ open, onClose }: RiskRulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <h2 id="rules-modal-title" className="text-sm font-bold text-slate-900">
            Spotter AI Weather &amp; Load Risk Specification
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            aria-label="Close specification modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] overflow-y-auto p-5 space-y-5 text-xs text-slate-700">
          <div>
            <h3 className="mb-2 font-semibold text-slate-900">Weather Classification Thresholds</h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Condition</th>
                    <th className="px-3 py-2">Low</th>
                    <th className="px-3 py-2">Moderate</th>
                    <th className="px-3 py-2">High</th>
                    <th className="px-3 py-2">Severe</th>
                    <th className="px-3 py-2">No Travel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-3 py-2 font-semibold">Wind (mph)</td>
                    <td className="px-3 py-2">&lt; 25</td>
                    <td className="px-3 py-2">25 to &lt; 35</td>
                    <td className="px-3 py-2">35 to &lt; 45</td>
                    <td className="px-3 py-2">45 to &lt; 55</td>
                    <td className="px-3 py-2 font-semibold text-purple-800">&ge; 55</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold">Rain (in/hr)</td>
                    <td className="px-3 py-2">&lt; 0.10</td>
                    <td className="px-3 py-2">0.10 to &lt; 0.25</td>
                    <td className="px-3 py-2">0.25 to &lt; 0.50</td>
                    <td className="px-3 py-2">0.50 – 1.00</td>
                    <td className="px-3 py-2 font-semibold text-purple-800">&gt; 1.00</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold">Snow (in/hr)</td>
                    <td className="px-3 py-2">&lt; 0.5</td>
                    <td className="px-3 py-2">0.5 to &lt; 1.0</td>
                    <td className="px-3 py-2">1.0 to &lt; 2.0</td>
                    <td className="px-3 py-2">2.0 – 3.0</td>
                    <td className="px-3 py-2 font-semibold text-purple-800">&gt; 3.0</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <h3 className="mb-1.5 font-semibold text-slate-900">Truck Load Overrides</h3>
              <ul className="list-disc pl-4 space-y-1">
                <li>&ge; 55 mph wind &rarr; <strong>NO TRAVEL</strong> for all loads</li>
                <li>45 to &lt; 55 mph + &gt; 30,000 lb &rarr; <strong>NO TRAVEL</strong></li>
                <li>35 to &lt; 45 mph + &gt; 40,000 lb &rarr; <strong>SEVERE</strong></li>
              </ul>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <h3 className="mb-1.5 font-semibold text-slate-900">Recommendation Priority</h3>
              <ol className="list-decimal pl-4 space-y-1">
                <li>Fewest <strong>SEVERE</strong> miles (NO TRAVEL never safe)</li>
                <li>Fewest <strong>HIGH</strong> miles</li>
                <li>Lowest average risk score (1.0 – 5.0)</li>
                <li>Shortest travel duration</li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
