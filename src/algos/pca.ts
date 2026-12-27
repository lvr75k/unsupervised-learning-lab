import type { Point } from '../points';

export interface PcaResult {
  mean: Point;
  /** Direction of PC1 in radians, between -90° and 90°. PC2 is 90° further. */
  angle: number;
  /** Share of the variance on PC1 and PC2. Both 0 if the points are identical. */
  explained: [number, number];
  totalVariance: number;
  covariance: { xx: number; xy: number; yy: number };
  /** Coordinates of each point on PC1 and PC2. */
  scores: [number, number][];
  /** Each point rebuilt from its PC1 coordinate alone. */
  projected: Point[];
  /** Mean squared distance between the points and their projections. */
  reconstructionError: number;
}

/** PCA in 2D: the principal directions of the covariance matrix, in closed form. */
export function runPca(points: Point[]): PcaResult {
  const n = points.length;
  const mean = {
    x: points.reduce((s, p) => s + p.x, 0) / n,
    y: points.reduce((s, p) => s + p.y, 0) / n,
  };
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const p of points) {
    xx += (p.x - mean.x) ** 2 / n;
    xy += ((p.x - mean.x) * (p.y - mean.y)) / n;
    yy += (p.y - mean.y) ** 2 / n;
  }
  const totalVariance = xx + yy;
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const spread = Math.hypot(xx - yy, 2 * xy);
  const second = Math.max(0, (totalVariance - spread) / 2);
  const explained: [number, number] =
    totalVariance > 0 ? [1 - second / totalVariance, second / totalVariance] : [0, 0];
  return {
    mean,
    angle,
    explained,
    totalVariance,
    covariance: { xx, xy, yy },
    scores: points.map((p) => [coordinate(p, mean, angle), coordinate(p, mean, angle + Math.PI / 2)]),
    projected: points.map((p) => project(p, mean, angle)),
    reconstructionError: second,
  };
}

/** Signed position of a point along the line through `mean` with this angle. */
export function coordinate(p: Point, mean: Point, angle: number): number {
  return (p.x - mean.x) * Math.cos(angle) + (p.y - mean.y) * Math.sin(angle);
}

/** Orthogonal projection on that line. */
export function project(p: Point, mean: Point, angle: number): Point {
  const t = coordinate(p, mean, angle);
  return { x: mean.x + t * Math.cos(angle), y: mean.y + t * Math.sin(angle) };
}

/** Share of the variance kept by a line with this angle. */
export function varianceShare(pca: PcaResult, angle: number): number {
  if (pca.totalVariance === 0) return 0;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const { xx, xy, yy } = pca.covariance;
  return (c * c * xx + 2 * c * s * xy + s * s * yy) / pca.totalVariance;
}
