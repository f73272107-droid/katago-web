export async function requestKataGoMove(match, { signal } = {}) {
  const history = (match.gtpHistory ?? []).map((move) => ({
    color: move.color === 1 ? "B" : "W",
    pass: move.pass === true,
    ...(move.pass ? {} : { x: move.point % 19, y: Math.floor(move.point / 19) }),
  }));
  const response = await fetch("/api/katago/genmove", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ history, color: match.toPlay === 1 ? "B" : "W", komi: match.komi }),
    signal,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? `KataGo request failed (${response.status}).`);
  return payload.move;
}
