import { describe, expect, it } from 'vitest';
import { averagePathLength, flagAnomalies, listCuts, pathLength, runIsolationForest, scoresAfter } from '../src/algos/isolationForest';
import { getDataset } from '../src/datasets';
import { createRng, gaussian } from '../src/rng';

describe('isolation forest', () => {
  it('required 7: three isolated points have the three highest scores', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const rng = createRng(seed);
      const group = Array.from({ length: 40 }, () => ({ x: 5 + 0.3 * gaussian(rng), y: 5 + 0.3 * gaussian(rng) }));
      const points = [{ x: 0, y: 10 }, ...group, { x: 11, y: 9 }, { x: 6, y: -3 }];
      const forest = runIsolationForest(points, { trees: 100, seed });
      const scores = scoresAfter(forest, 100);
      const top = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((e) => e[1]);
      expect(top.sort((a, b) => a - b)).toEqual([0, 41, 42]);
    }
  });

  it('computes c(n)', () => {
    expect(averagePathLength(1)).toBe(0);
    expect(averagePathLength(2)).toBe(1);
    expect(averagePathLength(3)).toBeCloseTo(5 / 3);
  });

  it('isolates every distinct point, with n - 1 cuts per tree', () => {
    const { points } = getDataset('quiz');
    const forest = runIsolationForest(points, { trees: 5, seed: 2 });
    for (const tree of forest.trees) {
      expect(listCuts(tree)).toHaveLength(points.length - 1);
      points.forEach((p) => expect(pathLength(tree, p)).toBeGreaterThanOrEqual(1));
    }
  });

  it('is reproducible, and adding trees keeps the first ones', () => {
    const { points } = getDataset('anomalies');
    const small = runIsolationForest(points, { trees: 10, seed: 3 });
    const large = runIsolationForest(points, { trees: 50, seed: 3 });
    expect(scoresAfter(large, 10)).toEqual(scoresAfter(small, 10));
    scoresAfter(large, 50).forEach((s) => expect(s > 0 && s < 1).toBe(true));
  });

  it('flags the share of points set by contamination', () => {
    const scores = [0.4, 0.9, 0.5, 0.8];
    expect(flagAnomalies(scores, 0)).toEqual([false, false, false, false]);
    expect(flagAnomalies(scores, 0.25)).toEqual([false, true, false, false]);
    expect(flagAnomalies(scores, 0.5)).toEqual([false, true, false, true]);
  });

  it('handles identical points', () => {
    const forest = runIsolationForest([{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }], { trees: 3, seed: 1 });
    scoresAfter(forest, 3).forEach((s) => expect(s).toBeCloseTo(0.5));
  });
});
