import { describe, expect, it } from 'vitest';
import { advance, movement } from '../src/ui/clock';
import { sortRows } from '../src/ui/table';

/** Plays for `duration` ms on a screen with this frame rate and returns the step reached. */
function play(fps: number, duration: number, speed: number, stepMs: number): number {
  let step = 0;
  let time = 0;
  for (let i = 0; i < Math.round((duration * fps) / 1000); i++) {
    const tick = advance(time, 1000 / fps, speed, stepMs, true);
    step += tick.steps;
    time = tick.time;
  }
  return step;
}

describe('simulation clock', () => {
  it('reaches the same step whatever the frame rate', () => {
    // 5 s with steps of 70 ms: 71.4 steps.
    for (const fps of [10, 30, 60, 120, 144]) expect(play(fps, 5000, 1, 70)).toBe(71);
  });
  it('goes twice as far at double speed', () => {
    expect(play(60, 5050, 2, 100)).toBe(101);
  });
  it('does not change step while paused', () => {
    expect(advance(500, 5000, 1, 100, false).steps).toBe(0);
  });
  it('moves from 0 to 1, then rests', () => {
    expect(movement(0, 1100, 1, false)).toBe(0);
    expect(movement(600, 1100, 1, false)).toBe(1);
    expect(movement(130, 260, 1, true)).toBe(0.5);
  });
});

describe('table sorting', () => {
  const rows = [['A', '10', '–'], ['B', '9', '0.5'], ['C', '1,200', '0.2']];
  it('sorts numbers by value, not as text', () => {
    expect(sortRows(rows, 1, false)).toEqual([1, 0, 2]);
    expect(sortRows(rows, 1, true)).toEqual([2, 0, 1]);
  });
  it('keeps empty cells at the end in both directions', () => {
    expect(sortRows(rows, 2, false)).toEqual([2, 1, 0]);
    expect(sortRows(rows, 2, true)).toEqual([1, 2, 0]);
  });
  it('sorts words and keeps the order of the points for ties', () => {
    const flags = [['A', 'No'], ['B', 'Yes'], ['C', 'No']];
    expect(sortRows(flags, 1, true)).toEqual([1, 0, 2]);
  });
});
