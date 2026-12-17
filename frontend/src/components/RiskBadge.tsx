import type { RiskLevel } from "../types/routing";
import { RISK_CONFIG } from "../utils/formatters";

interface RiskBadgeProps {
  level: RiskLevel;
  size?: "sm" | "md";
}

export function RiskBadge({ level, size = "sm" }: RiskBadgeProps) {
  const cfg = RISK_CONFIG[level] ?? RISK_CONFIG.UNKNOWN;
  const pad = size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-tight ${pad} ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} />
      {cfg.label}
    </span>
  );
}
