export interface Point {
  x: number;
  y: number;
}

export const MAX_POINTS = 200;
const MAX_ABS = 1e9;

export interface ParseResult {
  points: Point[];
  /** Non-empty lines that are not exactly two numbers. */
  ignored: number;
  /** Valid lines dropped because of the 200 point limit. */
  overLimit: number;
}

const NUMBER = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)(e[+-]?\d+)?$/i;

function toNumber(token: string): number | null {
  if (!NUMBER.test(token)) return null;
  const value = Number(token.replace(',', '.'));
  return Number.isFinite(value) && Math.abs(value) <= MAX_ABS ? value : null;
}

/**
 * One point per line, two numbers separated by spaces, tabs or a semicolon.
 * Decimal commas are accepted, so "1,5" is the number 1.5. A comma also works
 * as separator where it cannot be a decimal comma: "1, 2" and "1.5,2.5".
 */
export function parsePoints(text: string, limit = MAX_POINTS): ParseResult {
  const result: ParseResult = { points: [], ignored: 0, overLimit: 0 };
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let tokens = line.split(/\s*;\s*|\s+/).filter(Boolean);
    if (tokens.length === 2) tokens[0] = tokens[0].replace(/,$/, '');
    if (tokens.length === 1 && line.includes('.')) tokens = line.split(',');
    const values = tokens.map(toNumber);
    const [x, y] = values;
    if (values.length !== 2 || x === null || y === null) result.ignored++;
    else if (result.points.length >= limit) result.overLimit++;
    else result.points.push({ x, y });
  }
  return result;
}

/** Spreadsheet-style names: A, B ... Z, AA, AB ... They never change as points are added. */
export function pointName(index: number): string {
  let name = '';
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26)) {
    name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  }
  return name;
}

export interface Scaler {
  active: boolean;
  /** Original units to the units the algorithm works in. */
  toModel(p: Point): Point;
  toOriginal(p: Point): Point;
}

const identity = (p: Point): Point => ({ x: p.x, y: p.y });
export const noScaling: Scaler = { active: false, toModel: identity, toOriginal: identity };

/** Standardization: mean 0 and standard deviation 1 on each axis. */
export function standardizer(points: Point[]): Scaler {
  const stats = (values: number[]) => {
    const mean = values.reduce((s, v) => s + v, 0) / (values.length || 1);
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (values.length || 1);
    return { mean, sd: Math.sqrt(variance) || 1 };
  };
  const x = stats(points.map((p) => p.x));
  const y = stats(points.map((p) => p.y));
  return {
    active: true,
    toModel: (p) => ({ x: (p.x - x.mean) / x.sd, y: (p.y - y.mean) / y.sd }),
    toOriginal: (p) => ({ x: p.x * x.sd + x.mean, y: p.y * y.sd + y.mean }),
  };
}

export function allIdentical(points: Point[]): boolean {
  return points.every((p) => p.x === points[0].x && p.y === points[0].y);
}
