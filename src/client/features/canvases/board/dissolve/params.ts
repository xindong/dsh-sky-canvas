/** Final dissolve / materialize parameters (same values as the Cindy plugin). */
export const DISSOLVE_PARAMS = {
  duration: 680,
  materializeDuration: 480,
  cellPx: 16,
  jitter: 1.0,
  span: 0.54,
  warp: 0.54,
  glowWidth: 0.05,
  glowIntensity: 1.4,
  shrink: 0.08,
} as const;

export const MAX_NODE_GHOSTS = 24;
export const MAX_EDGE_GHOSTS = 64;
export const MAX_MATERIALIZE_NODES = 24;
export const MAX_SNAPSHOT_EDGE = 1440;

/** Exact cubic-bezier easing (Newton iteration). */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const sampleX = (u: number) => ((3 * (x1 - x2) + 1) * u + (3 * x2 - 6 * x1)) * u * u + 3 * x1 * u;
  const sampleDX = (u: number) =>
    (3 * (3 * (x1 - x2) + 1) * u + 2 * (3 * x2 - 6 * x1)) * u + 3 * x1;
  const sampleY = (u: number) => ((3 * (y1 - y2) + 1) * u + (3 * y2 - 6 * y1)) * u * u + 3 * y1 * u;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 5; i++) {
      const dx = sampleDX(u);
      if (Math.abs(dx) < 1e-6) break;
      u = Math.min(1, Math.max(0, u - (sampleX(u) - t) / dx));
    }
    return sampleY(u);
  };
}

export const easeDissolve = cubicBezier(0.37, 0.0, 0.63, 1.0);
export const easeShrink = cubicBezier(0.32, 0.0, 0.58, 1.0);
export const easeMaterialize = cubicBezier(0.16, 0.72, 0.36, 1.0);
