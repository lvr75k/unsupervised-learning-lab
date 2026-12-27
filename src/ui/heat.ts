import { anomalyScore, pathLength, type Forest } from '../algos/isolationForest';
import type { Point } from '../points';
import type { Frame } from './plot';

export const HEAT_LOW = 0.35;
export const HEAT_HIGH = 0.8;
const CELL = 11;

/** Score of every cell of the background, computed tree by tree and kept for each stage. */
export interface HeatMap {
  key: string;
  cols: number;
  rows: number;
  positions: Point[];
  /** Sum of the path lengths over the first `trees` trees. */
  sums: Float64Array;
  trees: number;
  /** Opacity of every cell (0 to 255), by number of trees. */
  stages: Map<number, Uint8ClampedArray>;
}

export function heatMap(frame: Frame, toModel: (p: Point) => Point): HeatMap {
  const cols = Math.ceil(frame.w / CELL);
  const rows = Math.ceil(frame.h / CELL);
  const positions = Array.from({ length: cols * rows }, (_, i) =>
    toModel(frame.data(((i % cols) + 0.5) * CELL, (Math.floor(i / cols) + 0.5) * CELL)),
  );
  return { key: heatKey(frame), cols, rows, positions, sums: new Float64Array(cols * rows), trees: 0, stages: new Map() };
}

export const heatKey = (f: Frame): string => [f.w, f.h, f.x0, f.x1, f.y0, f.y1].join();

/** Adds one tree. `wanted` lists the numbers of trees that will be shown. */
export function addTree(map: HeatMap, forest: Forest, wanted: number[]): void {
  const tree = forest.trees[map.trees++];
  const { sums, positions, trees } = map;
  for (let i = 0; i < sums.length; i++) sums[i] += pathLength(tree, positions[i]);
  if (!wanted.includes(trees)) return;
  const alpha = new Uint8ClampedArray(sums.length);
  for (let i = 0; i < sums.length; i++) {
    const level = Math.max(0, Math.min(1, (anomalyScore(sums[i] / trees, forest.n) - HEAT_LOW) / (HEAT_HIGH - HEAT_LOW)));
    alpha[i] = level > 0.02 ? level * 0.8 * 255 : 0;
  }
  map.stages.set(trees, alpha);
}

/** Returns a function that paints the background between two stages. One pixel per cell, enlarged by CSS. */
export function heatPainter(canvas: HTMLCanvasElement, map: HeatMap, from: number, to: number): (t: number) => void {
  if (canvas.width !== map.cols || canvas.height !== map.rows) {
    canvas.width = map.cols;
    canvas.height = map.rows;
    canvas.style.width = `${map.cols * CELL}px`;
    canvas.style.height = `${map.rows * CELL}px`;
  }
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(map.cols, map.rows);
  const color = parseInt(getComputedStyle(canvas).getPropertyValue('--square').trim().slice(1), 16);
  const end = map.stages.get(to)!;
  const start = map.stages.get(from);
  for (let i = 0; i < end.length; i++) {
    image.data[4 * i] = color >> 16;
    image.data[4 * i + 1] = (color >> 8) & 255;
    image.data[4 * i + 2] = color & 255;
  }
  return (t) => {
    for (let i = 0; i < end.length; i++) {
      const a = start ? start[i] : 0;
      image.data[4 * i + 3] = a + (end[i] - a) * t;
    }
    context.putImageData(image, 0, 0);
  };
}
