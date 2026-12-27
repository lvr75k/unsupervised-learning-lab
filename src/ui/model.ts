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
  /** Width available for the second charts. */
  sideWidth: number;
  /** PCA only: angle of the line the user is trying, in radians. */
  tryAngle: number | null;
}

export interface PointStyle {
  color: string;
  shape: number;
  tip: string;
  ring?: boolean;
}

export interface View {
  caption: string;
  key: { label: string; value: string };
  /** SVG drawn under and over the points of the main chart. */
  below: string;
  above: string;
  points: PointStyle[];
  legend: { color: string; shape: number; label: string }[];
  legendHtml?: string;
  side: { title: string; html: string }[];
  /** Columns after Point, x and y. */
  columns: string[];
  rows: string[][];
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
  /** Key figure for the history. */
  summary(result: R, data: RunData, params: P): string;
}

// Each tab has its own parameter and result types; the page handles them all alike.
export type AnyModel = Model<any, any>;

export const NEUTRAL = 'var(--neutral)';
