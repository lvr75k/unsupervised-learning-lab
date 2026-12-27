import { describe, expect, it } from 'vitest';
import { runPca, varianceShare } from '../src/algos/pca';
import { getDataset } from '../src/datasets';

describe('PCA', () => {
  it('required 6: aligned points keep 100% of the variance on PC1', () => {
    for (const [a, b] of [[1, 2], [1, 0], [0, 1], [3, -1]]) {
      const points = Array.from({ length: 9 }, (_, i) => ({ x: 1 + a * i, y: 4 + b * i }));
      const pca = runPca(points);
      expect(pca.explained[0]).toBeCloseTo(1, 10);
      expect(pca.reconstructionError).toBeCloseTo(0, 10);
    }
  });

  it('finds the direction with the largest variance', () => {
    const pca = runPca(getDataset('elongated').points);
    for (let deg = 0; deg < 180; deg++) {
      expect(varianceShare(pca, (deg * Math.PI) / 180)).toBeLessThanOrEqual(pca.explained[0] + 1e-12);
    }
    expect(varianceShare(pca, pca.angle)).toBeCloseTo(pca.explained[0], 12);
    expect(pca.explained[0] + pca.explained[1]).toBeCloseTo(1, 12);
  });

  it('reconstruction error is the variance lost', () => {
    const { points } = getDataset('elongated');
    const pca = runPca(points);
    const error = points.reduce((s, p, i) => s + (p.x - pca.projected[i].x) ** 2 + (p.y - pca.projected[i].y) ** 2, 0);
    expect(pca.reconstructionError).toBeCloseTo(error / points.length, 10);
    expect(pca.reconstructionError / pca.totalVariance).toBeCloseTo(pca.explained[1], 10);
  });

  it('stays finite on identical points', () => {
    const pca = runPca([{ x: 2, y: 2 }, { x: 2, y: 2 }]);
    expect(pca.explained).toEqual([0, 0]);
    expect(pca.scores[0]).toEqual([0, 0]);
  });
});
