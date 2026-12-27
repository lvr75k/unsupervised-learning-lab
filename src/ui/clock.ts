/**
 * Time of a simulation, in milliseconds at normal speed. It only depends on the
 * elapsed time, never on the number of frames the screen shows.
 */
export interface Tick {
  /** Whole steps to move forward. More than one when frames are slower than steps. */
  steps: number;
  /** Time spent in the current step. */
  time: number;
}

export function advance(time: number, elapsed: number, speed: number, stepMs: number, playing: boolean): Tick {
  const total = time + Math.max(0, elapsed) * speed;
  if (!playing) return { steps: 0, time: total };
  const steps = Math.floor(total / stepMs);
  return { steps, time: total - steps * stepMs };
}

/** Share of the movement done: 0 at the previous step, 1 at the current one. */
export function movement(time: number, stepMs: number, speed: number, continuous: boolean): number {
  if (continuous) return Math.min(1, time / stepMs);
  // Move, then hold still long enough to read. Never more than 0.6 s of real time.
  const t = Math.min(1, time / Math.min(stepMs * 0.7, 600 * speed));
  return t * t * (3 - 2 * t);
}
