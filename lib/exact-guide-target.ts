/** Only explicitly authored exact target pages render prefilled tools. */
const guideTargets: Readonly<Record<string, number>> = {
  "/increase-image-size-to-50-kb": 50,
  "/increase-image-size-to-100-kb": 100,
  "/increase-image-size-to-200-kb": 200,
};
export function exactGuideTargetKB(path: string): number | undefined {
  return guideTargets[path.replace(/\/+$/, "")];
}
/** Exact guide targets must not silently change when the source is too large. */
export function checkExactGuideTarget(sourceBytes: number, targetBytes: number): boolean {
  return Number.isSafeInteger(targetBytes) && targetBytes > 0 && targetBytes >= sourceBytes;
}
