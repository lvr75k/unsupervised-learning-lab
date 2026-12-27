import { cutHeight, labelsAt, leafOrder, nodeMembers, openNodes, runHierarchical, type Linkage, type Merge } from '../algos/hierarchical';
import { pointName, type Point } from '../points';
import { NEUTRAL, type Model, type RunData } from '../ui/model';
import { clusterColor, convexHull, fmt, n1, plural, tickLabel, ticks, type Frame } from '../ui/plot';

interface Params {
  clusters: number;
  linkage: Linkage;
}

interface Result {
  merges: Merge[];
  members: number[][];
  order: number[];
  labels: number[];
}

const LINKAGES: Record<Linkage, { label: string; meaning: string }> = {
  ward: { label: 'Ward', meaning: 'the pair whose merge raises inertia the least' },
  single: { label: 'Single', meaning: 'the pair with the smallest gap between two points' },
  complete: { label: 'Complete', meaning: 'the pair whose farthest points are the closest' },
  average: { label: 'Average', meaning: 'the pair with the smallest average distance' },
};

const mean = (list: Point[]): Point => ({
  x: list.reduce((s, p) => s + p.x, 0) / list.length,
  y: list.reduce((s, p) => s + p.y, 0) / list.length,
});

/** The two positions whose distance the linkage looks at. */
function linkEnds(a: number[], b: number[], data: RunData, linkage: Linkage): [Point, Point] {
  if (linkage === 'ward' || linkage === 'average') {
    return [mean(a.map((i) => data.points[i])), mean(b.map((i) => data.points[i]))];
  }
  const sign = linkage === 'single' ? 1 : -1;
  let best = Infinity;
  let ends: [number, number] = [a[0], b[0]];
  for (const i of a) {
    for (const j of b) {
      const d = sign * Math.hypot(data.model[i].x - data.model[j].x, data.model[i].y - data.model[j].y);
      if (d < best) {
        best = d;
        ends = [i, j];
      }
    }
  }
  return [data.points[ends[0]], data.points[ends[1]]];
}

function bubble(group: number[], data: RunData, frame: Frame, color: string, outline: boolean): string {
  const hull = convexHull(group.map((i) => frame.px(data.points[i])));
  const d = hull.map((p, i) => `${i ? 'L' : 'M'}${n1(p.x)} ${n1(p.y)}`).join('') + 'Z';
  return outline
    ? `<path class="hull-outline" d="${d}"/>`
    : `<path class="hull" d="${d}" style="fill:${color};stroke:${color}"/>`;
}

function dendrogram(r: Result, data: RunData, params: Params, done: number, final: boolean, w: number): string {
  const n = data.points.length;
  const h = 290;
  const left = 50;
  const right = w - 12;
  const top = 26;
  const bottom = h - 26;
  const highest = r.merges[r.merges.length - 1].height || 1;
  const yMax = highest * 1.12;
  const sy = (v: number) => bottom - (v / yMax) * (bottom - top);
  const slot = (right - left) / n;
  const x: number[] = [];
  const y: number[] = new Array<number>(n).fill(bottom);
  r.order.forEach((leaf, i) => (x[leaf] = left + slot * (i + 0.5)));
  const kept = n - params.clusters;
  const branches = r.merges
    .map((m, i) => {
      x[n + i] = (x[m.a] + x[m.b]) / 2;
      y[n + i] = sy(m.height);
      if (i >= done) return '';
      const color = i < kept ? clusterColor(r.labels[r.members[n + i][0]]) : NEUTRAL;
      const d = `M${n1(x[m.a])} ${n1(y[m.a])}V${n1(y[n + i])}H${n1(x[m.b])}V${n1(y[m.b])}`;
      return `<path class="branch${i === done - 1 && !final ? ' new' : ''}" d="${d}" style="stroke:${color}"/>
        <path class="branch-hit" d="${d}" data-tip="Merge ${i + 1}: height ${fmt(m.height)}, ${plural(m.size, 'point')}"/>`;
    })
    .join('');
  const cut = sy(cutHeight(r.merges, params.clusters));
  const yt = ticks(0, yMax, 5);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Dendrogram after ${done} of ${n - 1} merges">
    <path class="grid-major" d="${yt.map((v) => `M${left} ${n1(sy(v))}H${right}`).join('')}"/>
    ${yt.map((v) => `<text class="tick" x="${left - 6}" y="${n1(sy(v) + 4)}" text-anchor="end">${tickLabel(v)}</text>`).join('')}
    <text class="axis-title" x="4" y="12">merge height</text>
    ${branches}<path class="axis" d="M${left} ${bottom}H${right}"/>
    ${slot >= 13 ? r.order.map((leaf) => `<text class="tick" x="${n1(x[leaf])}" y="${bottom + 16}" text-anchor="middle">${pointName(leaf)}</text>`).join('') : `<text class="axis-title" x="${right}" y="${h - 8}" text-anchor="end">${n} points</text>`}
    <path class="cut" d="M${left} ${n1(cut)}H${right}"/>
    <text class="cut-label" x="${right}" y="${n1(cut - 5)}" text-anchor="end">cut: ${plural(params.clusters, 'cluster')}</text></svg>`;
}

export const hierarchical: Model<Params, Result> = {
  id: 'hierarchical',
  title: 'Hierarchical clustering',
  intro:
    'Agglomerative clustering starts with one cluster per point, then merges the two closest clusters again and again. The dendrogram records every merge at its distance. Cutting it at a given height gives the final clusters.',
  defaults: { clusters: 3, linkage: 'ward' },
  fields: [
    { key: 'clusters', label: 'Number of clusters', kind: 'range', min: 1, max: 8, help: 'Sets where the dendrogram is cut. The merges themselves stay the same.' },
    {
      key: 'linkage', label: 'Linkage', kind: 'select',
      options: (Object.keys(LINKAGES) as Linkage[]).map((value) => ({ value, label: LINKAGES[value].label })),
      help: 'How the distance between two clusters is measured. Single follows chains of points; complete and Ward prefer compact groups.',
    },
  ],
  sideTitle: 'Dendrogram',
  check(points, { clusters }) {
    const needed = Math.max(2, clusters);
    if (points.length >= needed) return null;
    return `Hierarchical clustering needs at least ${needed} points here: add ${needed - points.length} more${clusters > 2 ? ', or ask for fewer clusters' : ''}.`;
  },
  run(data, { clusters, linkage }) {
    const n = data.points.length;
    const merges = runHierarchical(data.model, linkage);
    return { merges, members: nodeMembers(n, merges), order: leafOrder(n, merges), labels: labelsAt(n, merges, clusters) };
  },
  // Start, one step per merge, then the cut.
  stepCount: (r) => r.merges.length + 2,
  stepMs: (r) => Math.max(70, Math.min(1000, 15000 / r.merges.length)),
  summary(r, data, { clusters }) {
    const next = r.merges[data.points.length - clusters];
    return next ? `Next merge height ${fmt(next.height)}` : `Last merge height ${fmt(r.merges[r.merges.length - 1].height)}`;
  },

  view(r, data, params, step, { frame, sideWidth }) {
    const n = data.points.length;
    const total = r.merges.length;
    const final = step === total + 1;
    const done = Math.min(step, total);
    const kept = n - params.clusters;
    const colored = r.merges.slice(0, Math.min(done, kept));
    const groups = openNodes(n, colored).map((node) => r.members[node]).filter((g) => g.length > 1);
    const inGroup = new Set(final ? r.labels.map((_, i) => i) : groups.flat());
    const units = data.scaler.active ? ' (standardized units)' : '';

    let below = groups.map((g) => bubble(g, data, frame, clusterColor(r.labels[g[0]]), false)).join('');
    let above = '';
    if (!final && done > 0) {
      const m = r.merges[done - 1];
      if (done > kept) below += bubble(r.members[n + done - 1], data, frame, NEUTRAL, true);
      const [a, b] = linkEnds(r.members[m.a], r.members[m.b], data, params.linkage).map((p) => frame.px(p));
      above = `<path class="merge-link" d="M${n1(a.x)} ${n1(a.y)}L${n1(b.x)} ${n1(b.y)}"/>`;
    }

    const next = r.merges[kept];
    let caption: string;
    let key: { label: string; value: string };
    if (final) {
      caption = next
        ? `The cut leaves ${plural(params.clusters, 'cluster')}. The next merge would join two of them at height ${fmt(next.height)}. The higher this is above the earlier merges, the better separated the clusters.`
        : 'With one cluster, every point is in the same group: the dendrogram is not cut.';
      key = next
        ? { label: `Next merge height${units}`, value: fmt(next.height) }
        : { label: `Last merge height${units}`, value: fmt(r.merges[total - 1].height) };
    } else if (done === 0) {
      caption = `Start: every point is its own cluster, so there are ${n} clusters.`;
      key = { label: `Merge height${units}`, value: '–' };
    } else {
      const m = r.merges[done - 1];
      const above = done > kept ? ' This merge is above the cut.' : '';
      caption = `Merge ${done} of ${total}: ${LINKAGES[params.linkage].meaning}. The new cluster has ${plural(m.size, 'point')}; ${plural(n - done, 'cluster')} left.${above}`;
      key = { label: `Merge height${units}`, value: fmt(m.height) };
    }

    return {
      caption, key, below, above,
      points: r.labels.map((l, i) => ({
        color: inGroup.has(i) ? clusterColor(l) : NEUTRAL,
        shape: inGroup.has(i) ? l : 0,
        tip: `${pointName(i)}: ${inGroup.has(i) ? `cluster ${l + 1}` : 'alone so far'}`,
      })),
      legend: Array.from({ length: params.clusters }, (_, j) => ({
        color: clusterColor(j), shape: j, label: `Cluster ${j + 1} (${r.labels.filter((l) => l === j).length})`,
      })),
      side: [{ title: 'Dendrogram', html: dendrogram(r, data, params, done, final, sideWidth) }],
      columns: ['Cluster'],
      rows: r.labels.map((l, i) => [inGroup.has(i) ? String(l + 1) : '–']),
    };
  },
};
