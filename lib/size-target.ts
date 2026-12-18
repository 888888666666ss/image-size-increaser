type SizeMode = "exact" | "range" | "preset";
type TargetResolution = { bytes: number } | { error: "invalid" | "too-large" };

export function resolveFixedSizeTarget(mode: SizeMode, sourceBytes: number, lowerBytes: number, upperBytes: number): TargetResolution {
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 1 && n <= 50_000_000;
  if (!valid(lowerBytes) || (mode === "range" && (!valid(upperBytes) || upperBytes < lowerBytes))) return { error: "invalid" };
  if (sourceBytes > (mode === "range" ? upperBytes : lowerBytes)) return { error: "too-large" };
  return { bytes: mode === "range" ? Math.max(lowerBytes, sourceBytes) : lowerBytes };
}
