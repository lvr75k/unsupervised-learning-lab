import type { Point, Scaler } from '../points';
import type { Frame } from './plot';

interface BaseField<P> {
  key: keyof P & string;
  label: string;
  /** One sentence: what this hyperparameter changes. */
  help: string;
}
export type Field<P> = BaseField<P> &
  (
    | { kind: 'range'; min: number; max: number; unit?: string }
    | { kind: 'select'; options: { value: string; label: string }[] }
    | { kind: 'seed' }
  );

/** Snapshot of the points used by a simulation. */
export interface RunData {
  points: Point[];
  /** The same points in the units the algorithm works in. */
  model: Point[];
  scaler: Scaler;
}

export interface ViewContext {
  frame: Frame;
  /** Width of each second chart when `count` of them are shown. */
  sideWidth(count: number): number;
  /** PCA only: angle of the line the user is trying, in radians. */
  tryAngle: number | null;
}

export interface PointStyle {
  color: string;
  shape: number;
  tip: string;
  ring?: boolean;
}

/** Where a view is drawn. */
export interface Stage {
  chart: Element;
  side: Element;
  heat: HTMLCanvasElement;
}

/** Places everything that moves: t goes from 0 (previous step) to 1 (this step). */
export type Draw = (t: number) => void;

export interface View {
  caption: string;
  key: { label: string; value: string };
  /** SVG drawn under and over the points of the main chart, one element per string. */
  below: string[];
  above: string[];
  /** The colored background canvas is used. */
  heat?: boolean;
  points: PointStyle[];
  legend: { color: string; shape: number; label: string }[];
  legendHtml?: string[];
  /** Second charts, one element per string in `parts`. */
  side: { title: string; parts: string[] }[];
  /** Columns after Point, x and y. */
  columns: string[];
  rows: string[][];
  /** Finds the moving elements once they are on the page. Without it, nothing moves. */
  mount?(stage: Stage): Draw;
  /** The movement goes on from step to step, without a rest in between. */
  continuous?: boolean;
}

export interface Model<P extends object, R> {
  id: string;
  title: string;
  intro: string;
  /** A short remark that stays visible under the player. */
  note?: string;
  defaults: P;
  fields: Field<P>[];
  sideTitle: string;
  /** Why the simulation cannot run, or null. */
  check(points: Point[], params: P): string | null;
  run(data: RunData, params: P): R;
  stepCount(result: R): number;
  /** Duration of one step at normal speed, in milliseconds. */
  stepMs(result: R): number;
  view(result: R, data: RunData, params: P, step: number, ctx: ViewContext): View;
  /** Does a small part of the work of later steps. Returns false when all is ready. */
  prepare?(result: R, data: RunData, frame: Frame): boolean;
  /** Key figure for the history. */
  summary(result: R, data: RunData, params: P): string;
}

// Each tab has its own parameter and result types; the page handles them all alike.
export type AnyModel = Model<any, any>;

export const NEUTRAL = 'var(--neutral)';
