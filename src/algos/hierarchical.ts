import type { Point } from '../points';

export type Linkage = 'single' | 'complete' | 'average' | 'ward';

/** Points are nodes 0 to n - 1; merge number i creates node n + i. */
export interface Merge {
  a: number;
  b: number;
  height: number;
  size: number;
}

/**
 * Agglomerative clustering: start with one cluster per point, then merge the
 * two closest clusters until one is left. Distances are updated with the
 * Lance-Williams formulas. Ward heights follow the SciPy convention:
 * sqrt(2 * increase of inertia).
 */
export function runHierarchical(points: Point[], linkage: Linkage): Merge[] {
  const n = points.length;
  const ward = linkage === 'ward';
  // Ward's formula works on squared distances.
  const d = points.map((p) =>
    points.map((q) => {
      const squared = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      return ward ? squared : Math.sqrt(squared);
    }),
  );
  const active = points.map((_, i) => ({ slot: i, node: i, size: 1 }));
  const merges: Merge[] = [];

  while (active.length > 1) {
    let best = Infinity;
    let ai = 0;
    let bi = 1;
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const distance = d[active[i].slot][active[j].slot];
        if (distance < best) {
          best = distance;
          ai = i;
          bi = j;
        }
      }
    }
    const a = active[ai];
    const b = active[bi];
    for (const c of active) {
      if (c === a || c === b) continue;
      const da = d[a.slot][c.slot];
      const db = d[b.slot][c.slot];
      let merged: number;
      if (linkage === 'single') merged = Math.min(da, db);
      else if (linkage === 'complete') merged = Math.max(da, db);
      else if (linkage === 'average') merged = (a.size * da + b.size * db) / (a.size + b.size);
      else merged = ((a.size + c.size) * da + (b.size + c.size) * db - c.size * best) / (a.size + b.size + c.size);
      d[a.slot][c.slot] = d[c.slot][a.slot] = merged;
    }
    const size = a.size + b.size;
    merges.push({ a: a.node, b: b.node, height: ward ? Math.sqrt(best) : best, size });
    active[ai] = { slot: a.slot, node: n + merges.length - 1, size };
    active.splice(bi, 1);
  }
  return merges;
}

/** Points contained in every node, after the given merges. */
export function nodeMembers(n: number, merges: Merge[]): number[][] {
  const members: number[][] = Array.from({ length: n }, (_, i) => [i]);
  for (const m of merges) members.push([...members[m.a], ...members[m.b]]);
  return members;
}

/** Nodes that are still separate clusters after the given merges. */
export function openNodes(n: number, merges: Merge[]): number[] {
  const used = new Set(merges.flatMap((m) => [m.a, m.b]));
  return Array.from({ length: n + merges.length }, (_, i) => i).filter((i) => !used.has(i));
}

/** Cluster of each point when `clusters` clusters are left, numbered by first point. */
export function labelsAt(n: number, merges: Merge[], clusters: number): number[] {
  const kept = merges.slice(0, Math.max(0, n - clusters));
  const members = nodeMembers(n, kept);
  const labels = new Array<number>(n).fill(0);
  openNodes(n, kept)
    .map((node) => members[node])
    .sort((a, b) => Math.min(...a) - Math.min(...b))
    .forEach((group, label) => group.forEach((i) => (labels[i] = label)));
  return labels;
}

/** Height of the line that cuts the dendrogram into `clusters` clusters. */
export function cutHeight(merges: Merge[], clusters: number): number {
  const top = merges.length ? merges[merges.length - 1].height : 0;
  const above = merges[merges.length - clusters + 1];
  const below = merges[merges.length - clusters];
  return ((below?.height ?? 0) + (above?.height ?? top * 1.1)) / 2;
}

/** Left-to-right order of the points, so that dendrogram branches never cross. */
export function leafOrder(n: number, merges: Merge[]): number[] {
  if (merges.length === 0) return Array.from({ length: n }, (_, i) => i);
  return nodeMembers(n, merges)[n + merges.length - 1];
}
