import type { Point } from '../points';
import { createRng, type Rng } from '../rng';

export interface Cell {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface TreeNode {
  /** Region of the plane this node covers. Outer sides are infinite. */
  cell: Cell;
  depth: number;
  size: number;
  cut?: { axis: 'x' | 'y'; value: number; left: TreeNode; right: TreeNode };
}

export interface Forest {
  trees: TreeNode[];
  /** pathLengths[tree][point] */
  pathLengths: number[][];
  n: number;
}

/** c(n): average path length for n points, 2 H(n-1) - 2 (n-1) / n. */
export function averagePathLength(n: number): number {
  if (n <= 1) return 0;
  let harmonic = 0;
  for (let i = 1; i < n; i++) harmonic += 1 / i;
  return 2 * harmonic - (2 * (n - 1)) / n;
}

function grow(points: Point[], cell: Cell, depth: number, rng: Rng): TreeNode {
  const node: TreeNode = { cell, depth, size: points.length };
  const ranges = (['x', 'y'] as const)
    .map((axis) => {
      const values = points.map((p) => p[axis]);
      return { axis, min: Math.min(...values), max: Math.max(...values) };
    })
    .filter((r) => r.max > r.min);
  if (points.length <= 1 || ranges.length === 0) return node;

  const { axis, min, max } = ranges[Math.floor(rng() * ranges.length)];
  let value = min + rng() * (max - min);
  if (value <= min) value = max; // both sides always get at least one point
  const [leftCell, rightCell] =
    axis === 'x'
      ? [{ ...cell, x1: value }, { ...cell, x0: value }]
      : [{ ...cell, y1: value }, { ...cell, y0: value }];
  node.cut = {
    axis,
    value,
    left: grow(points.filter((p) => p[axis] < value), leftCell, depth + 1, rng),
    right: grow(points.filter((p) => p[axis] >= value), rightCell, depth + 1, rng),
  };
  return node;
}

/** Number of cuts before the point is alone, plus c(size) if duplicates share its leaf. */
export function pathLength(tree: TreeNode, p: Point): number {
  let node = tree;
  while (node.cut) node = p[node.cut.axis] < node.cut.value ? node.cut.left : node.cut.right;
  return node.depth + averagePathLength(node.size);
}

/**
 * Each tree uses all the points (at most 200, below the usual sample size of
 * 256) and grows until every point is isolated, so that a path length really is
 * a number of cuts.
 */
export function runIsolationForest(points: Point[], { trees, seed }: { trees: number; seed: number }): Forest {
  const rng = createRng(seed);
  const plane: Cell = { x0: -Infinity, x1: Infinity, y0: -Infinity, y1: Infinity };
  const forest = Array.from({ length: trees }, () => grow(points, plane, 0, rng));
  return {
    trees: forest,
    pathLengths: forest.map((tree) => points.map((p) => pathLength(tree, p))),
    n: points.length,
  };
}

/** 2^(-E[h(x)] / c(n)) */
export function anomalyScore(meanPathLength: number, n: number): number {
  return 2 ** (-meanPathLength / averagePathLength(n));
}

/** Mean path length of each point over the first `trees` trees. */
export function meanPathLengths(forest: Forest, trees: number): number[] {
  return Array.from(
    { length: forest.n },
    (_, i) => forest.pathLengths.slice(0, trees).reduce((s, lengths) => s + lengths[i], 0) / trees,
  );
}

export function scoresAfter(forest: Forest, trees: number): number[] {
  return meanPathLengths(forest, trees).map((m) => anomalyScore(m, forest.n));
}

/** Score of any position in the plane, for the coloured background. */
export function scoreAt(forest: Forest, trees: number, p: Point): number {
  let sum = 0;
  for (let t = 0; t < trees; t++) sum += pathLength(forest.trees[t], p);
  return anomalyScore(sum / trees, forest.n);
}

/** Flags the highest scores: contamination is the share of points to flag. */
export function flagAnomalies(scores: number[], contamination: number): boolean[] {
  const count = Math.round(contamination * scores.length);
  const ranked = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const flagged = new Set(ranked.slice(0, count));
  return scores.map((_, i) => flagged.has(i));
}

/** All the cuts of a tree, from the first one down, level by level. */
export function listCuts(tree: TreeNode): TreeNode[] {
  const cuts: TreeNode[] = [];
  const queue = [tree];
  for (let i = 0; i < queue.length; i++) {
    const { cut } = queue[i];
    if (!cut) continue;
    cuts.push(queue[i]);
    queue.push(cut.left, cut.right);
  }
  return cuts;
}
