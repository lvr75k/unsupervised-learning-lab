import { describe, expect, it } from 'vitest';
import { assign, runKMeans, updateCentroids, type KMeansInit } from '../src/algos/kmeans';
import { getDataset } from '../src/datasets';
import { createRng } from '../src/rng';

const quiz = getDataset('quiz').points;
const quizRun = () => runKMeans(quiz, { k: 2, init: 'first-k', starts: 1, seed: 1 });

describe('k-means', () => {
  it('required 1: quiz centroids after one assignment step and one update step', () => {
    const { steps } = quizRun();
    expect(steps[0].centroids).toEqual([quiz[0], quiz[1]]);
    expect(steps.slice(0, 3).map((s) => s.kind)).toEqual(['init', 'assignment', 'update']);
    expect(steps[2].centroids).toEqual([{ x: 1, y: 2 }, { x: 5, y: 4 }]);
  });

  it('required 2: quiz inertias and final clusters', () => {
    const { steps } = quizRun();
    const inertias = steps.filter((s) => s.kind === 'assignment' || s.kind === 'update').map((s) => s.inertia!);
    expect(inertias).toHaveLength(4);
    [104, 30, 14, 7.33].forEach((v, i) => expect(inertias[i]).toBeCloseTo(v, 2));
    expect(steps.at(-1)!.labels).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it('required 3: inertia never increases, on 100 random datasets', () => {
    const inits: KMeansInit[] = ['random', 'k-means++', 'first-k'];
    for (let seed = 0; seed < 100; seed++) {
      const rng = createRng(seed);
      const n = 8 + Math.floor(rng() * 60);
      const points = Array.from({ length: n }, () => ({ x: rng() * 100, y: rng() * 10 }));
      const { steps } = runKMeans(points, { k: 1 + (seed % 8), init: inits[seed % 3], starts: 1, seed });
      expect(steps.at(-1)!.kind).toBe('converged');
      const inertias = steps.slice(1).map((s) => s.inertia!);
      for (let i = 1; i < inertias.length; i++) {
        expect(inertias[i]).toBeLessThanOrEqual(inertias[i - 1] * (1 + 1e-9));
      }
    }
  });

  it('keeps a point in its cluster on a tie', () => {
    const centroids = [{ x: 0, y: 0 }, { x: 2, y: 0 }];
    expect(assign([{ x: 1, y: 0 }], centroids, [1])).toEqual([1]);
    expect(assign([{ x: 1, y: 0 }], centroids, [0])).toEqual([0]);
  });

  it('keeps the centroid of an empty cluster', () => {
    const centroids = [{ x: 0, y: 0 }, { x: 9, y: 9 }];
    expect(updateCentroids([{ x: 1, y: 1 }], [0], centroids)).toEqual([{ x: 1, y: 1 }, { x: 9, y: 9 }]);
  });

  it('keeps the best of several starts and is reproducible', () => {
    const params = { k: 5, init: 'random' as const, starts: 20, seed: 4 };
    const points = getDataset('blobs').points;
    const a = runKMeans(points, params);
    expect(a.inertias).toHaveLength(20);
    expect(a.steps.at(-1)!.inertia).toBe(Math.min(...a.inertias));
    expect(runKMeans(points, params)).toEqual(a);
  });

  it('handles identical points and a single point', () => {
    const same = Array.from({ length: 4 }, () => ({ x: 2, y: 2 }));
    for (const init of ['random', 'k-means++', 'first-k'] as const) {
      expect(runKMeans(same, { k: 3, init, starts: 2, seed: 1 }).steps.at(-1)!.inertia).toBe(0);
    }
    expect(runKMeans([{ x: 1, y: 1 }], { k: 1, init: 'random', starts: 1, seed: 1 }).inertias).toEqual([0]);
  });
});
