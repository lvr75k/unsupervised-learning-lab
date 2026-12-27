import type { Point } from '../points';
import { createRng, type Rng } from '../rng';

export type KMeansInit = 'random' | 'k-means++' | 'first-k';

export interface KMeansParams {
  k: number;
  init: KMeansInit;
  starts: number;
  seed: number;
}

export interface KMeansStep {
  /** "converged" is the last assignment step, the one that changes nothing. */
  kind: 'init' | 'assignment' | 'update' | 'converged';
  centroids: Point[];
  /** Cluster of each point, or -1 before the first assignment step. */
  labels: number[];
  inertia: number | null;
  /** Number of points that changed cluster during this step. */
  moved: number;
}

export interface KMeansResult {
  /** Every step of the best start. */
  steps: KMeansStep[];
  /** Final inertia of every start. */
  inertias: number[];
  bestStart: number;
}

const MAX_ITERATIONS = 300;

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

/** Assignment step: nearest centroid. On a tie, a point stays in its cluster. */
export function assign(points: Point[], centroids: Point[], previous: number[]): number[] {
  return points.map((p, i) => {
    let best = previous[i] >= 0 ? previous[i] : 0;
    let bestDistance = squaredDistance(p, centroids[best]);
    centroids.forEach((c, j) => {
      const d = squaredDistance(p, c);
      // The tolerance makes rounding noise count as a tie.
      if (d < bestDistance * (1 - 1e-12)) {
        best = j;
        bestDistance = d;
      }
    });
    return best;
  });
}

/** Update step: mean of each cluster. An empty cluster keeps its centroid. */
export function updateCentroids(points: Point[], labels: number[], centroids: Point[]): Point[] {
  return centroids.map((c, j) => {
    const members = points.filter((_, i) => labels[i] === j);
    if (members.length === 0) return c;
    return {
      x: members.reduce((s, p) => s + p.x, 0) / members.length,
      y: members.reduce((s, p) => s + p.y, 0) / members.length,
    };
  });
}

/** Sum of squared distances from each point to its centroid. */
export function inertia(points: Point[], labels: number[], centroids: Point[]): number {
  return points.reduce((s, p, i) => s + squaredDistance(p, centroids[labels[i]]), 0);
}

function initialCentroids(points: Point[], k: number, init: KMeansInit, rng: Rng): Point[] {
  if (init === 'first-k') return points.slice(0, k);
  const available = points.map((_, i) => i);
  const take = (position: number) => points[available.splice(position, 1)[0]];
  const chosen = [take(Math.floor(rng() * available.length))];
  while (chosen.length < k) {
    let position = Math.floor(rng() * available.length);
    if (init === 'k-means++') {
      // Far points are more likely: probability proportional to squared distance.
      const weights = available.map((i) => Math.min(...chosen.map((c) => squaredDistance(points[i], c))));
      const total = weights.reduce((s, w) => s + w, 0);
      if (total > 0) {
        let target = rng() * total;
        position = weights.findIndex((w) => (target -= w) < 0);
        if (position < 0) position = weights.length - 1;
      }
    }
    chosen.push(take(position));
  }
  return chosen;
}

function runOnce(points: Point[], start: Point[]): KMeansStep[] {
  let centroids = start;
  let labels: number[] = points.map(() => -1);
  const steps: KMeansStep[] = [{ kind: 'init', centroids, labels, inertia: null, moved: 0 }];
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const next = assign(points, centroids, labels);
    const moved = next.filter((l, i) => l !== labels[i]).length;
    labels = next;
    steps.push({
      kind: moved === 0 ? 'converged' : 'assignment',
      centroids,
      labels,
      inertia: inertia(points, labels, centroids),
      moved,
    });
    if (moved === 0) break;
    centroids = updateCentroids(points, labels, centroids);
    steps.push({ kind: 'update', centroids, labels, inertia: inertia(points, labels, centroids), moved: 0 });
  }
  return steps;
}

/** Runs k-means from several starts and keeps the lowest final inertia. Needs at least k points. */
export function runKMeans(points: Point[], { k, init, starts, seed }: KMeansParams): KMeansResult {
  const rng = createRng(seed);
  const runs = Array.from({ length: starts }, () => runOnce(points, initialCentroids(points, k, init, rng)));
  const inertias = runs.map((steps) => steps[steps.length - 1].inertia!);
  const bestStart = inertias.indexOf(Math.min(...inertias));
  return { steps: runs[bestStart], inertias, bestStart };
}
