export function getKataGoCandidates(analysis) {
  const candidates = analysis?.candidates ?? analysis?.["候选着法"];
  return Array.isArray(candidates) ? candidates.slice(0, 5) : [];
}

export function formatKataGoWinrate(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

export function formatKataGoScoreLead(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(2)} 目`;
}
