import {
  anomalyScore, flagAnomalies, listCuts, meanPathLengths, runIsolationForest, scoresAfter,
  type Forest, type TreeNode,
} from '../algos/isolationForest';
import { allIdentical, pointName, type Point } from '../points';
import { addTree, HEAT_HIGH, HEAT_LOW, heatKey, heatMap, heatPainter, type HeatMap } from '../ui/heat';
import { NEUTRAL, type Model, type RunData } from '../ui/model';
import { fmt, lineChart, n1, percent, plural, type Frame } from '../ui/plot';

interface Params {
  trees: number;
  contamination: number;
  seed: number;
}

interface Result {
  forest: Forest;
  cuts: TreeNode[];
  /** Steps of the first part: how many cuts of tree 1 are drawn. */
  cutStages: number[];
  /** Steps of the second part: how many trees are averaged. */
  treeStages: number[];
  /** Average cuts and score of every point at each of these steps. */
  averages: { means: number[]; scores: number[] }[];
  heat: HeatMap | null;
}

/** The first cuts one at a time, then larger batches, so big trees stay watchable. */
function cutStages(total: number): number[] {
  const single = Math.min(10, total);
  const stages = Array.from({ length: single + 1 }, (_, i) => i);
  const rest = total - single;
  const batches = Math.min(8, rest);
  for (let i = 1; i <= batches; i++) stages.push(single + Math.round((rest * i) / batches));
  return stages;
}

function treeStages(trees: number): number[] {
  return [...[1, 2, 3, 5, 8, 12, 20, 30, 45, 70, 100, 150].filter((t) => t < trees), trees];
}

/** Leaf that contains the point once only the `shown` cuts exist, or null if it is not isolated yet. */
function isolatedDepth(tree: TreeNode, p: Point, shown: Set<TreeNode>): number | null {
  let node = tree;
  while (node.cut) {
    if (!shown.has(node)) return null;
    node = p[node.cut.axis] < node.cut.value ? node.cut.left : node.cut.right;
  }
  return node.depth;
}

function cutLine(node: TreeNode, data: RunData, frame: Frame, fresh: boolean): string {
  const { axis, value } = node.cut!;
  const lo = data.scaler.toModel({ x: frame.x0, y: frame.y0 });
  const hi = data.scaler.toModel({ x: frame.x1, y: frame.y1 });
  const { x0, x1, y0, y1 } = node.cell;
  const [a, b] =
    axis === 'x'
      ? [{ x: value, y: Math.max(y0, lo.y) }, { x: value, y: Math.min(y1, hi.y) }]
      : [{ x: Math.max(x0, lo.x), y: value }, { x: Math.min(x1, hi.x), y: value }];
  const p = frame.px(data.scaler.toOriginal(a));
  const q = frame.px(data.scaler.toOriginal(b));
  return `<path class="split${fresh ? ' new' : ''}" pathLength="1" d="M${n1(p.x)} ${n1(p.y)}L${n1(q.x)} ${n1(q.y)}"/>`;
}

/** The background for this chart size, started again when the size changes. */
function heatOf(r: Result, data: RunData, frame: Frame): HeatMap {
  if (r.heat?.key !== heatKey(frame)) r.heat = heatMap(frame, data.scaler.toModel);
  return r.heat!;
}

/** Mean number of cuts for the easiest and the hardest points to isolate. */
function cutsChart(means: number[], flagged: boolean[], w: number): string {
  const ranked = means.map((_, i) => i).sort((a, b) => means[a] - means[b]);
  const each = Math.min(5, Math.floor(ranked.length / 2));
  const groups = [
    { title: 'Easiest to isolate', list: ranked.slice(0, each) },
    { title: 'Hardest to isolate', list: ranked.slice(-each) },
  ];
  const left = 44;
  const right = w - 50;
  const max = Math.max(...means);
  const row = 24;
  const block = each * row + 32;
  const h = 2 * block;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average number of cuts for the easiest and hardest points">
    ${groups
      .map((g, k) => {
        const y0 = k * block;
        return `<text class="value" x="0" y="${y0 + 16}">${g.title}</text>${g.list
          .map((i, j) => {
            const y = y0 + 28 + j * row;
            const x = left + (means[i] / max) * (right - left);
            return `<text class="tick" x="${left - 8}" y="${y + 12}" text-anchor="end">${pointName(i)}</text>
              <path d="M${left} ${y}H${n1(x - 4)}q4 0 4 4v8q0 4 -4 4H${left}Z" style="fill:${flagged[i] ? 'var(--error)' : NEUTRAL}" data-i="${i}" data-tip="${pointName(i)}: ${fmt(means[i], 2)} cuts on average${flagged[i] ? ', flagged as anomaly' : ''}"/>
              <text class="value" x="${n1(x + 6)}" y="${y + 12}">${means[i].toFixed(1)}</text>`;
          })
          .join('')}`;
      })
      .join('')}
    <path class="axis" d="M${left} 24V${each * row + 26}M${left} ${block + 24}V${block + each * row + 26}"/></svg>`;
}

export const forest: Model<Params, Result> = {
  id: 'forest',
  title: 'Isolation forest',
  intro:
    'Isolation forest looks for anomalies by cutting the plane at random until every point is alone. Isolated points need few cuts, points inside a group need many. The average over many random trees gives each point a score: the closer to 1, the more suspicious.',
  note: 'Score = 2^(−E[h(x)] / c(n)), where h(x) is the number of cuts that isolate x and c(n) its average for n points. Feature scaling barely matters here, because each cut looks at one axis at a time.',
  defaults: { trees: 100, contamination: 10, seed: 1 },
  fields: [
    { key: 'trees', label: 'Number of trees', kind: 'range', min: 1, max: 200, help: 'More trees give more stable scores.' },
    { key: 'contamination', label: 'Contamination', kind: 'range', min: 0, max: 30, unit: '%', help: 'Share of points flagged as anomalies. It does not change the scores.' },
    { key: 'seed', label: 'Seed', kind: 'seed', help: 'Fixes the random cuts. A new seed grows new trees.' },
  ],
  sideTitle: 'Average number of cuts to isolate a point',
  check(points) {
    if (points.length < 3) return `Isolation forest needs at least 3 points: add ${3 - points.length} more.`;
    return allIdentical(points) ? 'All the points are in the same place, so no cut can separate them. Move or add a point.' : null;
  },
  run(data, { trees, seed }) {
    const result = runIsolationForest(data.model, { trees, seed });
    const cuts = listCuts(result.trees[0]);
    const stages = treeStages(trees);
    const averages = stages.map((t) => {
      const means = meanPathLengths(result, t);
      return { means, scores: means.map((m) => anomalyScore(m, result.n)) };
    });
    return { forest: result, cuts, cutStages: cutStages(cuts.length), treeStages: stages, averages, heat: null };
  },
  prepare(r, data, frame) {
    const heat = heatOf(r, data, frame);
    if (heat.trees < r.forest.trees.length) addTree(heat, r.forest, r.treeStages);
    return heat.trees < r.forest.trees.length;
  },
  stepCount: (r) => r.cutStages.length + r.treeStages.length,
  stepMs: () => 750,
  summary: (r, data, { trees, contamination }) =>
    `Highest score ${fmt(Math.max(...scoresAfter(r.forest, trees)))}, ${Math.round((contamination / 100) * data.points.length)} flagged`,

  view(r, data, params, step, { frame, sideWidth }) {
    const n = data.points.length;
    const columns = ['Average cuts', 'Anomaly score', 'Anomaly'];

    if (step < r.cutStages.length) {
      const count = r.cutStages[step];
      const previous = step ? r.cutStages[step - 1] : 0;
      const shown = new Set(r.cuts.slice(0, count));
      const depths = data.model.map((p) => isolatedDepth(r.forest.trees[0], p, shown));
      const alone = depths.filter((d) => d !== null).length;
      const which = count - previous > 1 ? `cuts ${previous + 1} to ${count}` : `cut ${count}`;
      return {
        caption:
          count === 0
            ? 'Start of the first tree: no cut yet, all the points are together.'
            : `Tree 1, ${which} of ${r.cuts.length}: each cut takes a random axis and a random position inside one region. ${alone} of ${plural(n, 'point')} isolated so far.`,
        key: { label: 'Points isolated in tree 1', value: `${alone} / ${n}` },
        below: r.cuts.slice(0, count).map((c, i) => cutLine(c, data, frame, i >= previous)),
        above: [],
        points: depths.map((d, i) => ({
          color: d === null ? NEUTRAL : 'var(--c1)',
          shape: d === null ? 0 : 3,
          tip: `${pointName(i)}: ${d === null ? 'not isolated yet' : `isolated after ${plural(d, 'cut')}`}`,
        })),
        legend: [
          { color: NEUTRAL, shape: 0, label: 'Not isolated yet' },
          { color: 'var(--c1)', shape: 3, label: 'Isolated' },
        ],
        side: [{ title: 'Average number of cuts to isolate a point', parts: ['<p class="placeholder">Drawn once the first tree is complete.</p>'] }],
        columns,
        rows: depths.map((d) => [d === null ? '–' : String(d), '–', '–']),
        mount({ chart }) {
          const fresh = [...chart.querySelectorAll('.split.new')];
          return (t) => fresh.forEach((el) => (t < 1 ? el.setAttribute('stroke-dasharray', `${t.toFixed(3)} 2`) : el.removeAttribute('stroke-dasharray')));
        },
      };
    }

    const stage = step - r.cutStages.length;
    const trees = r.treeStages[stage];
    const { scores, means } = r.averages[stage];
    const flagged = flagAnomalies(scores, params.contamination / 100);
    const flaggedCount = flagged.filter(Boolean).length;
    const final = stage === r.treeStages.length - 1;
    const highest = Math.max(...scores);

    let caption = `${plural(trees, 'tree')} averaged.`;
    if (stage > 0) {
      const before = r.averages[stage - 1].scores;
      const change = Math.max(...scores.map((s, i) => Math.abs(s - before[i])));
      caption += ` No score moved by more than ${fmt(change)} since ${plural(r.treeStages[stage - 1], 'tree')}.`;
    } else caption += ' With a single tree, the scores depend a lot on luck.';
    if (final) {
      const limit = Math.min(...scores.filter((_, i) => flagged[i]));
      caption += flaggedCount
        ? ` Contamination ${params.contamination}% flags the ${flaggedCount === 1 ? 'highest score' : `${flaggedCount} highest scores`} (${fmt(limit)} or more).`
        : ` Contamination ${params.contamination}% flags no point.`;
    }

    // Follow the most suspicious, the median and the most ordinary point over the trees.
    const ranked = r.averages[r.averages.length - 1].scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s).map((e) => e.i);
    const followed = [
      { i: ranked[0], color: 'var(--error)', name: 'highest' },
      { i: ranked[Math.floor(n / 2)], color: 'var(--e2)', name: 'median' },
      { i: ranked[n - 1], color: NEUTRAL, name: 'lowest' },
    ];
    const series = followed.map(({ i, color, name }) => {
      let sum = 0;
      return {
        label: `${pointName(i)}, ${name}`,
        color,
        points: Array.from({ length: trees }, (_, t) => {
          sum += r.forest.pathLengths[t][i];
          return { x: t + 1, y: anomalyScore(sum / (t + 1), n) };
        }).map((p) => ({ ...p, tip: `Point ${pointName(i)}, ${plural(p.x, 'tree')}: score ${fmt(p.y)}` })),
      };
    });

    return {
      caption,
      key: { label: 'Highest anomaly score', value: fmt(highest) },
      below: [],
      above: [],
      heat: true,
      mount({ heat }) {
        const map = heatOf(r, data, frame);
        while (map.trees < trees) addTree(map, r.forest, r.treeStages);
        return heatPainter(heat, map, stage > 0 ? r.treeStages[stage - 1] : 0, trees);
      },
      points: scores.map((s, i) => ({
        color: 'var(--ink)', shape: 0, ring: flagged[i],
        tip: `${pointName(i)}: score ${fmt(s)}${flagged[i] ? ', anomaly' : ''}`,
      })),
      legend: [{ color: 'var(--ink)', shape: 0, label: 'Point' }],
      legendHtml: [
        `<span><svg width="20" height="20" aria-hidden="true"><circle class="ring" cx="10" cy="10" r="8"/></svg>Anomaly (${flaggedCount}, ${percent(flaggedCount / n)})</span>`,
        `<span>score ${HEAT_LOW} <i class="ramp"></i> ${HEAT_HIGH}</span>`,
      ],
      side: [
        { title: 'Average number of cuts to isolate a point', parts: [cutsChart(means, flagged, sideWidth(2))] },
        {
          title: 'Scores settle as trees are added',
          parts: [lineChart(
            { w: sideWidth(2), xMin: 1, xMax: Math.max(2, params.trees), yMin: 0, yMax: 1, xTitle: 'number of trees', yTitle: 'score', integerX: true, label: 'Scores by number of trees' },
            series,
          )],
        },
      ],
      columns,
      rows: scores.map((s, i) => [fmt(means[i], 2), fmt(s), flagged[i] ? 'Yes' : 'No']),
    };
  },
};
