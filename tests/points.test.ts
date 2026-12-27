import { describe, expect, it } from 'vitest';
import { parsePoints, pointName, standardizer } from '../src/points';
import { DATASETS } from '../src/datasets';

describe('text input', () => {
  it('accepts spaces, tabs, semicolons and decimal commas', () => {
    const text = '1 2\n1,5\t2,5\n3;4\n1,5 ; -2,5\n1.5,2.5\n7, 8\r\n';
    expect(parsePoints(text)).toEqual({
      points: [[1, 2], [1.5, 2.5], [3, 4], [1.5, -2.5], [1.5, 2.5], [7, 8]].map(([x, y]) => ({ x, y })),
      ignored: 0,
      overLimit: 0,
    });
  });

  it('counts ignored lines, but not blank ones', () => {
    const r = parsePoints('x y\n1 2\n\n   \n3\n1 2 3\n1 abc\nInfinity 2');
    expect(r.points).toEqual([{ x: 1, y: 2 }]);
    expect(r.ignored).toBe(5);
  });

  it('stops at 200 points', () => {
    const r = parsePoints(Array.from({ length: 210 }, (_, i) => `${i} 1`).join('\n'));
    expect([r.points.length, r.overLimit, r.ignored]).toEqual([200, 10, 0]);
  });
});

it('names points A to Z, then AA', () => {
  expect([0, 25, 26, 27, 199].map(pointName)).toEqual(['A', 'Z', 'AA', 'AB', 'GR']);
});

it('standardizes and converts back, even with a constant axis', () => {
  const points = [{ x: 1, y: 5 }, { x: 3, y: 5 }];
  const s = standardizer(points);
  expect(points.map(s.toModel)).toEqual([{ x: -1, y: 0 }, { x: 1, y: 0 }]);
  expect(points.map(s.toModel).map(s.toOriginal)).toEqual(points);
});

it('has six datasets within the limit', () => {
  expect(DATASETS).toHaveLength(6);
  DATASETS.forEach((d) => expect(d.points.length).toBeLessThanOrEqual(200));
});
