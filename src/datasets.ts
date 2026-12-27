import type { Point } from './points';
import { createRng, gaussian, shuffle, type Rng } from './rng';

export interface Dataset {
  id: string;
  name: string;
  points: Point[];
  /** Group each point was generated from. The algorithms never see it. */
  truth: number[];
  axes?: [string, string];
}

type Tagged = Point & { group: number };
const round = (v: number, digits = 2) => Number(v.toFixed(digits));

function dataset(id: string, name: string, seed: number, make: (rng: Rng) => Tagged[], axes?: [string, string]): Dataset {
  const rng = createRng(seed);
  const tagged = shuffle(make(rng), rng);
  return { id, name, points: tagged.map(({ x, y }) => ({ x, y })), truth: tagged.map((t) => t.group), axes };
}

function blob(rng: Rng, n: number, cx: number, cy: number, sx: number, sy: number, group: number, digits = 2): Tagged[] {
  return Array.from({ length: n }, () => ({
    x: round(cx + sx * gaussian(rng), digits),
    y: round(cy + sy * gaussian(rng), digits),
    group,
  }));
}

function moons(rng: Rng): Tagged[] {
  const n = 40;
  return Array.from({ length: 2 * n }, (_, i) => {
    const group = i < n ? 0 : 1;
    const t = (Math.PI * (i % n)) / (n - 1);
    const x = group === 0 ? Math.cos(t) : 1 - Math.cos(t);
    const y = group === 0 ? Math.sin(t) : 0.5 - Math.sin(t);
    return {
      x: round(4 + 3 * (x + 0.04 * gaussian(rng))),
      y: round(3 + 3 * (y + 0.04 * gaussian(rng))),
      group,
    };
  });
}

function elongated(rng: Rng): Tagged[] {
  const angle = (32 * Math.PI) / 180;
  return Array.from({ length: 50 }, () => {
    const along = 2.4 * gaussian(rng);
    const across = 0.55 * gaussian(rng);
    return {
      x: round(6 + along * Math.cos(angle) - across * Math.sin(angle)),
      y: round(5 + along * Math.sin(angle) + across * Math.cos(angle)),
      group: 0,
    };
  });
}

function ageSalary(rng: Rng): Tagged[] {
  return Array.from({ length: 60 }, (_, i) => {
    const group = i % 2;
    return {
      x: Math.round((group ? 53 : 29) + 3.5 * gaussian(rng)),
      y: Math.round((32000 + 46000 * rng()) / 100) * 100,
      group,
    };
  });
}

export const DATASETS: Dataset[] = [
  dataset('blobs', 'Three round groups', 11, (rng) => [
    ...blob(rng, 20, 2.5, 3, 0.7, 0.7, 0),
    ...blob(rng, 20, 8, 3.5, 0.7, 0.7, 1),
    ...blob(rng, 20, 5, 7.5, 0.7, 0.7, 2),
  ]),
  dataset('moons', 'Two moons', 7, moons),
  dataset('elongated', 'Elongated cloud', 5, elongated),
  dataset('anomalies', 'One group with anomalies', 3, (rng) => [
    ...blob(rng, 45, 5, 5, 0.6, 0.6, 0),
    { x: 1.2, y: 8.4, group: 1 },
    { x: 9.1, y: 8.8, group: 1 },
    { x: 8.7, y: 1.3, group: 1 },
    { x: 1.6, y: 1.9, group: 1 },
    { x: 5.3, y: 9.6, group: 1 },
  ]),
  dataset('age-salary', 'Age and salary', 9, ageSalary, ['Age (years)', 'Salary (€)']),
  {
    id: 'quiz',
    name: 'Quiz (A to F)',
    points: [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 1, y: 3 },
      { x: 5, y: 4 },
      { x: 6, y: 5 },
      { x: 7, y: 6 },
    ],
    truth: [0, 0, 0, 1, 1, 1],
  },
];

export function getDataset(id: string): Dataset {
  const found = DATASETS.find((d) => d.id === id);
  if (!found) throw new Error(`Unknown dataset: ${id}`);
  return found;
}
