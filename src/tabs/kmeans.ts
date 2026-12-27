import { runKMeans, type KMeansParams, type KMeansResult } from '../algos/kmeans';
import { pointName } from '../points';
import { NEUTRAL, type Model } from '../ui/model';
import { clusterColor, fmt, lineChart, mix, n1, percent, plural, tickLabel, ticks } from '../ui/plot';

/** Final inertias are often close to each other: keep enough digits to tell them apart. */
const precise = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 5 });

function histogram(inertias: number[], best: number, w: number): string {
  const min = Math.min(...inertias);
  const max = Math.max(...inertias);
  const same = max - min <= max * 1e-9;
  const bins = same ? 1 : 10;
  const size = same ? 0 : (max - min) / bins;
  const counts = new Array<number>(bins).fill(0);
  inertias.forEach((v) => counts[same ? 0 : Math.min(bins - 1, Math.floor((v - min) / size))]++);
  const h = 200;
  const left = 50;
  const right = w - 16;
  const top = 26;
  const bottom = h - 38;
  const highest = Math.max(...counts);
  const slot = (right - left) / bins;
  const barWidth = Math.min(48, slot - 2);
  const sy = (v: number) => bottom - (v / highest) * (bottom - top);
  const yt = ticks(0, highest, 4).filter(Number.isInteger);
  const bars = counts
    .map((count, i) => {
      if (!count) return '';
      const x = left + slot * (i + 0.5) - barWidth / 2;
      const y = sy(count);
      const r = Math.min(4, bottom - y);
      const range = same ? fmt(min) : `${fmt(min + i * size)} to ${fmt(min + (i + 1) * size)}`;
      return `<path d="M${n1(x)} ${bottom}V${n1(y + r)}q0 ${-r} ${r} ${-r}H${n1(x + barWidth - r)}q${r} 0 ${r} ${r}V${bottom}Z"
        style="fill:${i === 0 ? 'var(--e2)' : NEUTRAL}" data-tip="Inertia ${range}: ${plural(count, 'start')}"/>
        <text class="value" x="${n1(x + barWidth / 2)}" y="${n1(y - 5)}" text-anchor="middle">${count}</text>`;
    })
    .join('');
  const label = (x: number, v: number, anchor: string) =>
    `<text class="tick" x="${x}" y="${bottom + 15}" text-anchor="${anchor}">${precise.format(v)}</text>`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Final inertia of ${inertias.length} starts, best ${fmt(best)}">
    <path class="grid-major" d="${yt.map((v) => `M${left} ${n1(sy(v))}H${right}`).join('')}"/>${bars}
    <path class="axis" d="M${left} ${bottom}H${right}"/>
    ${yt.map((v) => `<text class="tick" x="${left - 6}" y="${n1(sy(v) + 4)}" text-anchor="end">${v}</text>`).join('')}
    ${same ? label((left + right) / 2, min, 'middle') : label(left, min, 'start') + label(right, max, 'end')}
    <text class="axis-title" x="${right}" y="${h - 6}" text-anchor="end">final inertia</text>
    <text class="axis-title" x="4" y="12">number of starts</text></svg>`;
}

export const kmeans: Model<KMeansParams, KMeansResult> = {
  id: 'kmeans',
  title: 'k-means',
  intro:
    'k-means splits the points into k clusters, each summed up by its centroid. It alternates two steps: assign every point to the nearest centroid, then move each centroid to the mean of its points. It stops when no point changes cluster.',
  defaults: { k: 3, init: 'random', starts: 1, seed: 1 },
  fields: [
    { key: 'k', label: 'Number of clusters (k)', kind: 'range', min: 1, max: 8, help: 'More clusters always allow a lower inertia, even when the extra groups mean nothing.' },
    {
      key: 'init', label: 'Initialization', kind: 'select',
      options: [
        { value: 'random', label: 'Random points' },
        { value: 'k-means++', label: 'k-means++' },
        { value: 'first-k', label: 'First k points' },
      ],
      help: 'Where the centroids start. k-means++ spreads them out; first k points is always the same start.',
    },
    { key: 'starts', label: 'Number of starts', kind: 'range', min: 1, max: 50, help: 'Runs k-means again from other centroids and keeps the lowest inertia.' },
    { key: 'seed', label: 'Seed', kind: 'seed', help: 'Fixes the random draws: same seed, same simulation.' },
  ],
  sideTitle: 'Inertia after each step',
  check: (points, { k }) =>
    points.length < k ? `k-means needs at least k points: add ${k - points.length} more, or lower k.` : null,
  run: (data, params) => runKMeans(data.model, params),
  stepCount: (r) => r.steps.length,
  stepMs: () => 1100,
  summary: (r) => `Inertia ${fmt(r.steps[r.steps.length - 1].inertia!)}`,

  view(result, data, params, step, { frame, sideWidth }) {
    const { steps, inertias, bestStart } = result;
    const s = steps[step];
    const last = step === steps.length - 1;
    const centroids = s.centroids.map((c) => frame.px(data.scaler.toOriginal(c)));
    const before = steps[Math.max(0, step - 1)].centroids.map((c) => frame.px(data.scaler.toOriginal(c)));
    const iteration = Math.ceil(step / 2);
    const inertia = s.inertia === null ? '–' : fmt(s.inertia);

    let caption: string;
    if (s.kind === 'init') {
      caption = `Start: ${plural(params.k, 'centroid')} placed on ${params.init === 'first-k' ? 'the first points' : 'points of the data'}. No point has a cluster yet.`;
    } else if (s.kind === 'assignment') {
      caption = `Assignment step ${iteration}: every point joins its nearest centroid. ${plural(s.moved, 'point')} ${step === 1 ? 'assigned' : 'changed cluster'}.`;
    } else if (s.kind === 'update') {
      caption = `Update step ${iteration}: each centroid moves to the mean of its points. Inertia goes from ${fmt(steps[step - 1].inertia!)} to ${inertia}.`;
    } else {
      const empty = s.centroids.filter((_, j) => !s.labels.includes(j)).length;
      caption = `Converged: no point changes cluster any more.${empty ? ` ${plural(empty, 'cluster')} ended up empty.` : ''}`;
    }
    if (params.starts > 1 && (last || step === 0)) {
      const reached = inertias.filter((v) => v <= inertias[bestStart] * (1 + 1e-9)).length;
      caption += last
        ? ` This is the best of ${params.starts} starts; ${percent(reached / params.starts)} of them reached this inertia.`
        : ` Showing start ${bestStart + 1}, the best of ${params.starts}.`;
    }

    const at = data.points.map(frame.px);
    const links = data.points
      .map((_, i) => {
        if (s.labels[i] < 0) return '';
        const a = at[i];
        const c = centroids[s.labels[i]];
        return `<line class="link" x1="${n1(a.x)}" y1="${n1(a.y)}" x2="${n1(c.x)}" y2="${n1(c.y)}" style="stroke:${clusterColor(s.labels[i])}"/>`;
      })
      .filter(Boolean);
    const crosses = centroids
      .map((c, j) => {
        const d = `M${n1(c.x - 8)} ${n1(c.y - 8)}l16 16m0 -16l-16 16`;
        return `<g class="centroid" data-tip="Centroid ${j + 1}">
          <path class="cross-halo" d="${d}"/><path class="cross" d="${d}" style="stroke:${clusterColor(j)}"/>
          <text class="tag" x="${n1(c.x + 9)}" y="${n1(c.y + 21)}">${j + 1}</text></g>`;
      });

    const inertiaSteps = steps.filter((t) => t.kind === 'assignment' || t.kind === 'update');
    const seen = inertiaSteps.slice(0, step);
    const side = [
      {
        title: 'Inertia after each step',
        parts: [lineChart(
          { w: sideWidth(last && params.starts > 1 ? 2 : 1), xMin: 1, xMax: Math.max(2, inertiaSteps.length), yMin: 0, yMax: (inertiaSteps[0]?.inertia || 1) * 1.08, integerX: true, xTitle: 'step (odd: assignment, even: update)', yTitle: 'inertia', label: 'Inertia after each step' },
          [{
            label: 'Inertia', color: 'var(--e2)', markers: true,
            points: seen.map((t, i) => ({
              x: i + 1, y: t.inertia!,
              value: inertiaSteps.length <= 8 ? tickLabel(t.inertia!, 2) : undefined,
              tip: `${t.kind === 'update' ? 'Update' : 'Assignment'} step ${Math.floor(i / 2) + 1}: inertia ${fmt(t.inertia!)}`,
            })),
          }],
        )],
      },
    ];
    if (last && params.starts > 1) {
      side.push({ title: `Final inertia of the ${params.starts} starts`, parts: [histogram(inertias, inertias[bestStart], sideWidth(2))] });
    }

    return {
      caption,
      key: { label: data.scaler.active ? 'Inertia (standardized units)' : 'Inertia', value: inertia },
      below: links,
      above: crosses,
      points: s.labels.map((l, i) => ({
        color: l < 0 ? NEUTRAL : clusterColor(l),
        shape: Math.max(0, l),
        tip: `${pointName(i)}: ${l < 0 ? 'no cluster yet' : `cluster ${l + 1}`}`,
      })),
      legend: s.centroids.map((_, j) => ({
        color: clusterColor(j), shape: j, label: `Cluster ${j + 1} (${s.labels.filter((l) => l === j).length})`,
      })),
      side,
      columns: ['Cluster', 'Squared distance to centroid'],
      rows: s.labels.map((l, i) => {
        if (l < 0) return ['–', '–'];
        const c = s.centroids[l];
        return [String(l + 1), fmt((data.model[i].x - c.x) ** 2 + (data.model[i].y - c.y) ** 2)];
      }),
      mount:
        s.kind !== 'assignment' && s.kind !== 'update'
          ? undefined
          : ({ chart }) => {
              const lines = [...chart.querySelectorAll('.link')];
              const marks = [...chart.querySelectorAll('.centroid')];
              const old = steps[step - 1].labels;
              // Points that change cluster draw their new link; moving centroids pull theirs along.
              const moving = lines.map((el, i) => ({ el, i })).filter(({ i }) => s.kind === 'update' || old[i] !== s.labels[i]);
              return (t) => {
                if (s.kind === 'update') {
                  marks.forEach((el, j) => el.setAttribute('transform', `translate(${mix(before[j].x - centroids[j].x, 0, t)} ${mix(before[j].y - centroids[j].y, 0, t)})`));
                }
                for (const { el, i } of moving) {
                  const from = s.kind === 'update' ? before[s.labels[i]] : at[i];
                  const to = centroids[s.labels[i]];
                  el.setAttribute('x2', n1(mix(from.x, to.x, t)));
                  el.setAttribute('y2', n1(mix(from.y, to.y, t)));
                }
              };
            },
    };
  },
};
