import { describe, expect, it } from 'vitest';
import { cutHeight, labelsAt, leafOrder, runHierarchical, type Linkage } from '../src/algos/hierarchical';
import { getDataset } from '../src/datasets';

const heights = (id: string, linkage: Linkage) => runHierarchical(getDataset(id).points, linkage).map((m) => m.height);

describe('hierarchical clustering', () => {
  it('required 4: single linkage merge heights on quiz', () => {
    const h = heights('quiz', 'single');
    expect(h).toHaveLength(5);
    [1, 1.414, 1.414, 2, 4.123].forEach((v, i) => expect(h[i]).toBeCloseTo(v, 3));
  });

  it('required 5: single linkage finds the two moons', () => {
    const { points, truth } = getDataset('moons');
    const labels = labelsAt(points.length, runHierarchical(points, 'single'), 2);
    const same = labels.every((l, i) => l === labels[truth.indexOf(truth[i])]);
    expect(same).toBe(true);
    expect(new Set(labels).size).toBe(2);
  });

  it('gives known heights for complete, average and Ward', () => {
    const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 4, y: 0 }];
    const last = (l: Linkage) => runHierarchical(points, l)[1].height;
    expect(last('complete')).toBeCloseTo(4);
    expect(last('average')).toBeCloseTo(3.5);
    // Inertia goes from 0.5 to 26/3: sqrt(2 * increase), as in SciPy.
    expect(last('ward')).toBeCloseTo(Math.sqrt(2 * (26 / 3 - 0.5)));
  });

  it('never merges below an earlier height, for every linkage', () => {
    for (const linkage of ['single', 'complete', 'average', 'ward'] as const) {
      const h = heights('blobs', linkage);
      h.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(h[i] - 1e-9));
    }
  });

  it('returns the requested number of clusters, a full leaf order and a matching cut', () => {
    const { points } = getDataset('blobs');
    const merges = runHierarchical(points, 'ward');
    for (let c = 1; c <= 8; c++) {
      expect(new Set(labelsAt(points.length, merges, c)).size).toBe(c);
      expect(merges.filter((m) => m.height > cutHeight(merges, c))).toHaveLength(c - 1);
    }
    expect([...leafOrder(points.length, merges)].sort((a, b) => a - b)).toEqual(points.map((_, i) => i));
  });

  it('handles one point and identical points', () => {
    expect(runHierarchical([{ x: 1, y: 1 }], 'ward')).toEqual([]);
    expect(labelsAt(1, [], 1)).toEqual([0]);
    const same = [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }];
    expect(runHierarchical(same, 'average').map((m) => m.height)).toEqual([0, 0]);
  });
});
