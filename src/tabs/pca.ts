import { coordinate, project, runPca, varianceShare, type PcaResult } from '../algos/pca';
import { allIdentical, pointName, type Point } from '../points';
import { setAttr } from '../ui/dom';
import type { Model, RunData } from '../ui/model';
import { fmt, mix, n1, percent, tickLabel, ticks, type Frame } from '../ui/plot';

interface Params {
  components: number;
}

/** The rotation goes from the worst direction to PC1, 5 degrees at a time. */
const TURNS = 18;
const PROJECTION_STEP = TURNS + 1;
const PC1 = 'var(--e2)';
const PC2 = 'var(--col)';
const TRY = 'var(--e1)';
const degrees = (radians: number) => `${fmt((radians * 180) / Math.PI, 1)}°`;

/** A line through the mean, long enough to cross the whole chart, and the place of its name. */
function lineAt(pca: PcaResult, angle: number, data: RunData, frame: Frame): { d: string; tag: Point } {
  const corners = [
    { x: frame.x0, y: frame.y0 }, { x: frame.x0, y: frame.y1 },
    { x: frame.x1, y: frame.y0 }, { x: frame.x1, y: frame.y1 },
  ].map(data.scaler.toModel);
  const reach = Math.max(...corners.map((c) => Math.hypot(c.x - pca.mean.x, c.y - pca.mean.y)));
  const at = (t: number): Point =>
    frame.px(data.scaler.toOriginal({ x: pca.mean.x + t * Math.cos(angle), y: pca.mean.y + t * Math.sin(angle) }));
  const a = at(-reach);
  const b = at(reach);
  // Put the name on the last part of the line that is still inside the chart.
  let t = reach;
  let tag = b;
  const inside = (p: Point) => p.x < frame.right - 72 && p.x > frame.left + 10 && p.y > frame.top + 20 && p.y < frame.bottom - 12;
  while (t > 0 && !inside(tag)) tag = at((t -= reach / 60));
  return { d: `M${n1(a.x)} ${n1(a.y)}L${n1(b.x)} ${n1(b.y)}`, tag };
}

const line = (id: string, color: string, label: string, dashed = false): string =>
  `<g class="${id}"><path class="pc-line${dashed ? ' dashed' : ''}" style="stroke:${color}"/><text class="tag">${label}</text></g>`;

function placeLine(root: Element, id: string, at: { d: string; tag: Point }): void {
  root.querySelector(`.${id} path`)?.setAttribute('d', at.d);
  const tag = root.querySelector(`.${id} text`);
  tag?.setAttribute('x', n1(at.tag.x + 8));
  tag?.setAttribute('y', n1(at.tag.y - 6));
}

interface Strip {
  label: string;
  color: string;
  /** Coordinate of a point once the line has this angle. */
  value(i: number, angle: number): number;
}

const stripX = (w: number, reach: number) => (v: number) => w / 2 + (v / (reach || 1)) * ((w - 24) / 2 - 10);

/** The data reduced to one dimension, one strip per line. The dots are placed afterwards. */
function strips(list: Strip[], n: number, reach: number, w: number): string {
  const row = 58;
  const h = list.length * row + 22;
  const left = 12;
  const right = w - 12;
  const sx = stripX(w, reach);
  const xt = ticks(-reach, reach, 6);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Points reduced to one dimension">
    ${list
      .map((s, k) => {
        const y = k * row + 38;
        return `<text class="value" x="${left}" y="${y - 22}">${s.label}</text>
          <path class="axis" d="M${left} ${y}H${right}"/>
          <g>${Array.from({ length: n }, (_, i) => `<circle class="mark strip" cy="${y}" r="6" style="fill:${s.color}" data-i="${i}"/>`).join('')}</g>`;
      })
      .join('')}
    ${xt.map((v) => `<text class="tick" x="${n1(sx(v))}" y="${h - 6}" text-anchor="middle">${tickLabel(v)}</text>`).join('')}</svg>`;
}

const keptLost = (label: string, kept: number, total: number): string => `
  <div class="share">
    <div class="share-label"><strong>${label}</strong> keeps ${percent(kept)}, loses ${percent(1 - kept)}
      (reconstruction error ${fmt(Math.max(0, (1 - kept) * total))})</div>
    <div class="bar" role="img" aria-label="${percent(kept)} kept, ${percent(1 - kept)} lost">
      <span class="kept" style="width:${n1(kept * 100)}%"></span><span class="lost"></span></div>
  </div>`;

export const pca: Model<Params, PcaResult> = {
  id: 'pca',
  title: 'PCA',
  intro:
    'Principal component analysis (PCA) finds the direction along which the points vary the most: PC1. Projecting the points on that line reduces them from two dimensions to one while keeping as much variance as possible.',
  note: 'The rotation is only an illustration: PCA computes the PC1 direction directly, from the covariance matrix. With feature scaling or axes on different scales, right angles do not look like right angles on this chart.',
  defaults: { components: 1 },
  fields: [
    { key: 'components', label: 'Number of components', kind: 'range', min: 1, max: 2, help: 'How many principal components are kept. With 2 out of 2, nothing is lost, but nothing is reduced either.' },
  ],
  sideTitle: 'Data in one dimension',
  check(points) {
    if (points.length < 2) return `PCA needs at least 2 points: add ${2 - points.length} more.`;
    return allIdentical(points) ? 'All the points are in the same place, so there is no variance to analyse. Move or add a point.' : null;
  },
  run: (data) => runPca(data.model),
  stepCount: () => PROJECTION_STEP + 1,
  stepMs: () => 260,
  summary: (r, _data, { components }) => `${percent(components === 2 ? 1 : r.explained[0])} of variance kept`,

  view(r, data, { components }, step, { frame, sideWidth, tryAngle }) {
    const final = step === PROJECTION_STEP;
    const both = components === 2;
    const angleAt = (k: number) => (k >= TURNS ? r.angle : r.angle - ((TURNS - k) * 5 * Math.PI) / 180);
    const angle = angleAt(step);
    const share = step >= TURNS ? r.explained[0] : varianceShare(r, angle);
    const kept = final && both ? 1 : share;
    const reach = Math.max(...data.model.map((p) => Math.hypot(p.x - r.mean.x, p.y - r.mean.y)));

    let caption: string;
    if (step === 0) caption = `Start: the line goes through the mean of the points, in the direction of least variance. It keeps ${percent(share)} of the variance.`;
    else if (step < TURNS) caption = `The line turns towards the largest variance. At this angle it keeps ${percent(share)}.`;
    else if (!final) caption = `This is PC1, at ${degrees(r.angle)}: no other line keeps more variance.`;
    else if (both) caption = `PC2 is perpendicular to PC1 and holds the remaining ${percent(r.explained[1])}. With both components, every point is rebuilt exactly.`;
    else caption = `Every point is projected on PC1. One number per point keeps ${percent(share)} of the variance; the dotted lines show what is lost.`;

    const at = data.points.map(frame.px);
    const feet = data.model.map((p) => frame.px(data.scaler.toOriginal(project(p, r.mean, angle))));
    const showFeet = !both && final;
    const drops = showFeet
      ? data.points
          .map((_, i) => `<line class="drop" x1="${n1(at[i].x)}" y1="${n1(at[i].y)}" x2="${n1(feet[i].x)}" y2="${n1(feet[i].y)}"/>`)
      : [];
    const projected = showFeet
      ? feet
          .map((f) => `<circle class="mark foot" cx="${n1(f.x)}" cy="${n1(f.y)}" r="4.5" style="fill:${PC1}"/>`)
      : [];
    const width = sideWidth(1);
    const m = frame.px(data.scaler.toOriginal(r.mean));
    const center = `<path class="mean" d="M${n1(m.x - 7)} ${n1(m.y)}h14m-7 -7v14"/>`;
    const found = step >= TURNS;

    const shown: Strip[] = [
      { label: found ? 'PC1 coordinate' : 'Position along the line', color: PC1, value: (i, a) => coordinate(data.model[i], r.mean, a) },
    ];
    if (final && both) shown.push({ label: 'PC2 coordinate', color: PC2, value: (i) => r.scores[i][1] });
    if (tryAngle !== null) shown.push({ label: 'Position along your line', color: TRY, value: (i) => coordinate(data.model[i], r.mean, tryAngle) });

    return {
      caption,
      key: { label: 'Variance kept', value: percent(kept) },
      below: [
        ...drops,
        ...(final && both ? [line('pc2', PC2, 'PC2')] : []),
        ...(tryAngle !== null ? [line('try', TRY, 'your line', true)] : []),
        line('pc1', PC1, found ? 'PC1' : ''),
      ],
      above: [...projected, center],
      points: data.points.map((_, i) => ({ color: 'var(--neutral)', shape: 0, tip: `${pointName(i)}${found ? `: PC1 ${fmt(r.scores[i][0])}` : ''}` })),
      legend: [
        { color: 'var(--neutral)', shape: 0, label: 'Original points' },
        ...(showFeet ? [{ color: PC1, shape: 0, label: 'Projections on PC1' }] : []),
      ],
      side: [
        {
          title: 'Data in one dimension',
          parts: [
            strips(shown, data.points.length, reach, width),
            keptLost(final && both ? 'PC1 + PC2' : found ? 'PC1' : 'This line', kept, r.totalVariance),
            ...(tryAngle !== null ? [keptLost('Your line', varianceShare(r, tryAngle), r.totalVariance)] : []),
          ],
        },
      ],
      columns: both ? ['PC1 coordinate', 'PC2 coordinate'] : ['PC1 coordinate', 'Distance to PC1'],
      rows: r.scores.map(([a, b]) => (found ? [fmt(a), fmt(both ? b : Math.abs(b))] : ['–', '–'])),
      continuous: step <= TURNS,
      mount({ chart, side }) {
        const sx = stripX(width, reach);
        const rows = [...side.querySelectorAll('svg > g')].map((g) => [...g.children]);
        const dropLines = [...chart.querySelectorAll('.drop')];
        const footMarks = [...chart.querySelectorAll('.foot')];
        if (final && both) placeLine(chart, 'pc2', lineAt(r, r.angle + Math.PI / 2, data, frame));
        if (tryAngle !== null) placeLine(chart, 'try', lineAt(r, tryAngle, data, frame));
        const from = angleAt(Math.max(0, step - 1));
        let placed = NaN;
        return (t) => {
          const now = mix(from, angle, t);
          if (now !== placed) {
            placed = now;
            placeLine(chart, 'pc1', lineAt(r, now, data, frame));
            rows.forEach((dots, k) => dots.forEach((dot, i) => dot.setAttribute('cx', n1(sx(shown[k].value(i, now))))));
          }
          if (t === 1) rows.forEach((dots, k) => dots.forEach((dot, i) => setAttr(dot, 'data-tip', `${pointName(i)}: ${fmt(shown[k].value(i, angle))}`)));
          feet.forEach((f, i) => {
            if (!showFeet || !footMarks[i] || !dropLines[i]) return;
            const x = n1(mix(at[i].x, f.x, t));
            const y = n1(mix(at[i].y, f.y, t));
            footMarks[i].setAttribute('cx', x);
            footMarks[i].setAttribute('cy', y);
            dropLines[i].setAttribute('x2', x);
            dropLines[i].setAttribute('y2', y);
          });
        };
      },
    };
  },
};
