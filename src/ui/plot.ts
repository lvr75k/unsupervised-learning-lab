import type { Point } from '../points';

/** Short number for display. */
export function fmt(value: number, digits = 3): string {
  const abs = Math.abs(value);
  if (abs < 1e-9) return '0';
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (abs < 0.01) return String(Number(value.toPrecision(2)));
  return String(Number(value.toFixed(digits)));
}

/** Never shows a rounded 100% or 0% when it is not exact. */
export function percent(share: number): string {
  if (share > 0.9995 && share < 1 - 1e-9) return '>99.9%';
  if (share < 0.0005 && share > 1e-9) return '<0.1%';
  return `${fmt(share * 100, 1)}%`;
}
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

/** Number short enough for a chart: 40K, 2.42B. */
export function tickLabel(value: number, digits = 3): string {
  return Math.abs(value) >= 10000 ? compact.format(value) : fmt(value, digits);
}

export function ticks(min: number, max: number, target: number): number[] {
  const raw = (max - min) / Math.max(1, target);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = power * ([1, 2, 5].find((m) => m * power >= raw) ?? 10);
  const out: number[] = [];
  for (let i = Math.ceil(min / step - 1e-9); i * step <= max + step * 1e-9; i++) out.push(i * step);
  return out;
}

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Frame extends Box {
  w: number;
  h: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Both axes use the same scale. */
  equal: boolean;
  px(p: Point): Point;
  data(px: number, py: number): Point;
}

export function boxOf(points: Point[]): Box {
  if (points.length === 0) return { x0: 0, x1: 10, y0: 0, y1: 10 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/** Same scale on both axes, unless one range is so much larger that the plot would be flat. */
export function makeFrame(box: Box, w: number, h: number): Frame {
  const left = 0;
  const right = w;
  const top = 0;
  const bottom = h;
  let rx = box.x1 - box.x0;
  let ry = box.y1 - box.y0;
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const equal = !(rx > 0 && ry > 0 && Math.max(rx / ry, ry / rx) > 8);
  if (rx === 0 && ry === 0) rx = ry = Math.max(4, Math.abs(cx) * 0.2, Math.abs(cy) * 0.2);
  rx *= 1.24;
  ry *= 1.28;
  if (equal) {
    const unit = Math.max(rx / (right - left), ry / (bottom - top));
    rx = unit * (right - left);
    ry = unit * (bottom - top);
  }
  const x0 = cx - rx / 2;
  const y0 = cy - ry / 2;
  return {
    w, h, left, right, top, bottom, equal,
    x0, x1: x0 + rx, y0, y1: y0 + ry,
    px: (p) => ({
      x: left + ((p.x - x0) / rx) * (right - left),
      y: bottom - ((p.y - y0) / ry) * (bottom - top),
    }),
    data: (px, py) => ({
      x: x0 + ((px - left) / (right - left)) * rx,
      y: y0 + ((bottom - py) / (bottom - top)) * ry,
    }),
  };
}

export const mix = (from: number, to: number, t: number): number => from + (to - from) * t;

export const n1 = (v: number): string => v.toFixed(1);

/** Full-bleed grid, with the axes where they cross the visible area. */
export function plane(f: Frame, axes: [string, string]): { grid: string; labels: string } {
  const target = Math.max(5, f.w / 80);
  const xt = ticks(f.x0, f.x1, target);
  // Same tick step on both axes when the scale is shared, so the squares are square.
  const yt = ticks(f.y0, f.y1, f.equal ? ((f.y1 - f.y0) / (f.x1 - f.x0)) * target : f.h / 80);
  const sx = (v: number) => f.px({ x: v, y: 0 }).x;
  const sy = (v: number) => f.px({ x: 0, y: v }).y;
  const zero = { x: sx(0), y: sy(0) };
  const line = (d: string, isAxis: boolean) => `<path class="${isAxis ? 'axis' : 'grid-major'}" d="${d}"/>`;
  // Labels follow the axes, but never leave the chart.
  const labelY = Math.max(16, Math.min(f.h - 22, zero.y + 15));
  const labelX = Math.max(34, Math.min(f.w - 6, zero.x - 6));
  return {
    grid: [...xt.map((v) => [`M${n1(sx(v))} 0V${f.h}`, v === 0] as const), ...yt.map((v) => [`M0 ${n1(sy(v))}H${f.w}`, v === 0] as const)]
      .sort((a, b) => Number(a[1]) - Number(b[1]))
      .map(([d, isAxis]) => line(d, isAxis))
      .join(''),
    labels: `<g class="ticks">
      ${xt.filter((v) => (v !== 0 || zero.y > f.h) && sx(v) > labelX + 12 - (labelX > 34 ? f.w : 0) && sx(v) < f.w - 14).map((v) => `<text x="${n1(sx(v))}" y="${n1(labelY)}" text-anchor="middle">${tickLabel(v)}</text>`).join('')}
      ${yt.filter((v) => (v !== 0 || zero.x < 0) && sy(v) > 26 && sy(v) < f.h - 34).map((v) => `<text x="${n1(labelX)}" y="${n1(sy(v) + 4)}" text-anchor="end">${tickLabel(v)}</text>`).join('')}
      <text class="axis-name" x="${f.w - 8}" y="${f.h - 6}" text-anchor="end">${axes[0]}</text>
      <text class="axis-name" x="8" y="18">${axes[1]}</text></g>`,
  };
}

const polygon = (x: number, y: number, r: number, corners: number, turn: number, inner = 1): string => {
  const count = inner === 1 ? corners : corners * 2;
  return (
    Array.from({ length: count }, (_, i) => {
      const a = turn + (2 * Math.PI * i) / count;
      const radius = i % 2 && inner !== 1 ? r * inner : r;
      return `${i ? 'L' : 'M'}${n1(x + radius * Math.cos(a))} ${n1(y + radius * Math.sin(a))}`;
    }).join('') + 'Z'
  );
};

/** Eight marker shapes, so clusters never rely on colour alone. */
export function shapePath(shape: number, x: number, y: number, r = 5.5): string {
  const up = -Math.PI / 2;
  switch (shape % 8) {
    case 0: return `M${n1(x - r)} ${n1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    case 1: return polygon(x, y, r * 1.3, 4, Math.PI / 4);
    case 2: return polygon(x, y, r * 1.35, 3, up);
    case 3: return polygon(x, y, r * 1.3, 4, 0);
    case 4: return polygon(x, y, r * 1.35, 3, -up);
    case 5: return polygon(x, y, r * 1.5, 5, up, 0.45);
    case 6: return polygon(x, y, r * 1.2, 6, 0);
    default: return polygon(x, y, r * 1.5, 4, up, 0.45);
  }
}

export const clusterColor = (i: number): string => `var(--c${(i % 8) + 1})`;

export function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export interface Series {
  label: string;
  color: string;
  points: { x: number; y: number; tip?: string; value?: string }[];
  markers?: boolean;
}

export interface ChartOptions {
  w: number;
  h?: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  xTitle: string;
  yTitle: string;
  integerX?: boolean;
  label: string;
}

/** Small line chart on one y axis. Series are named at the end of their line. */
export function lineChart(o: ChartOptions, series: Series[]): string {
  const h = o.h ?? 220;
  const left = 50;
  const right = o.w - (series.length > 1 ? 78 : 16);
  const top = 26;
  const bottom = h - 38;
  const sx = (v: number) => left + ((v - o.xMin) / (o.xMax - o.xMin || 1)) * (right - left);
  const sy = (v: number) => bottom - ((v - o.yMin) / (o.yMax - o.yMin || 1)) * (bottom - top);
  const xt = ticks(o.xMin, Math.max(o.xMax, o.xMin + 1), Math.min(8, (right - left) / 50)).filter(
    (v) => v <= o.xMax && (!o.integerX || Number.isInteger(v)),
  );
  const yt = ticks(o.yMin, o.yMax, 4);
  // Keep the end labels from overlapping.
  const labelY = series.map((s) => (s.points.length ? sy(s.points[s.points.length - 1].y) + 4 : 0));
  [...labelY.keys()].sort((a, b) => labelY[a] - labelY[b]).forEach((i, k, order) => {
    if (k > 0) labelY[i] = Math.max(labelY[i], labelY[order[k - 1]] + 14);
  });
  return `<svg width="${o.w}" height="${h}" viewBox="0 0 ${o.w} ${h}" role="img" aria-label="${o.label}">
    <path class="grid-major" d="${yt.map((v) => `M${left} ${n1(sy(v))}H${right}`).join('')}"/>
    <path class="axis" d="M${left} ${bottom}H${right}"/>
    ${yt.map((v) => `<text class="tick" x="${left - 6}" y="${n1(sy(v) + 4)}" text-anchor="end">${tickLabel(v)}</text>`).join('')}
    ${xt.map((v) => `<text class="tick" x="${n1(sx(v))}" y="${bottom + 15}" text-anchor="middle">${tickLabel(v)}</text>`).join('')}
    <text class="axis-title" x="${right}" y="${h - 6}" text-anchor="end">${o.xTitle}</text>
    <text class="axis-title" x="4" y="12">${o.yTitle}</text>
    ${series
      .map((s, i) => {
        if (s.points.length === 0) return '';
        const path = s.points.map((p, j) => `${j ? 'L' : 'M'}${n1(sx(p.x))} ${n1(sy(p.y))}`).join('');
        const marks = s.points
          .map((p, j) => {
            const at = `cx="${n1(sx(p.x))}" cy="${n1(sy(p.y))}"`;
            return `${s.markers ? `<circle class="mark" ${at} r="4.5" style="fill:${s.color}"/>` : ''}
              ${p.tip ? `<circle class="hit" ${at} r="${s.markers ? 13 : 7}" data-tip="${p.tip}"/>` : ''}
              ${p.value ? `<text class="value" x="${n1(sx(p.x) + (j ? 0 : 9))}" y="${n1(sy(p.y) - (j ? 9 : 5))}" text-anchor="${j ? 'middle' : 'start'}">${p.value}</text>` : ''}`;
          })
          .join('');
        const last = s.points[s.points.length - 1];
        const name = series.length > 1 ? `<text class="value" x="${n1(sx(last.x) + 8)}" y="${n1(labelY[i])}">${s.label}</text>` : '';
        return `<path class="line" d="${path}" style="stroke:${s.color}"/>${marks}${name}`;
      })
      .join('')}
  </svg>`;
}
