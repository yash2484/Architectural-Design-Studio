import { type Heights, SIDES } from "./solids.ts";

/** A side comes down once the viewer is clearly on it and goes up again only when clearly past it, so it never flickers. */
const LOWER_AT = 0.24, RAISE_AT = 0.1;
const DURATION_MS = 220;

/** How high the outside walls on each side are drawn, so the ones between the viewer and the rooms are out of the way. */
export class Cutaway {
  readonly #full: number;
  readonly #low: number;
  readonly #heights: [number, number, number, number];
  readonly #down = [false, false, false, false];
  #last = 0;
  /** Whether a wall is still on its way. */
  moving = false;

  constructor(fullMm: number, lowMm: number) {
    this.#full = fullMm;
    this.#low = lowMm;
    this.#heights = [fullMm, fullMm, fullMm, fullMm];
  }

  get heights(): Heights { return [...this.#heights]; }

  /** `towards` points from the rooms to the viewer and has length 1. Returns whether any height changed. */
  look(towards: { readonly x: number; readonly z: number }, now: number, instant = false): boolean {
    // The first step after a pause counts as one frame.
    const step = instant ? Infinity : (this.#full - this.#low) * Math.min(20, now - this.#last) / DURATION_MS;
    let changed = false;
    this.#last = now;
    this.moving = false;
    for (const { side, x, z } of SIDES) {
      this.#down[side] = towards.x * x + towards.z * z > (this.#down[side] ? RAISE_AT : LOWER_AT);
      const goal = this.#down[side] ? this.#low : this.#full, height = this.#heights[side];
      if (height === goal) continue;
      const next = goal > height ? Math.min(goal, height + step) : Math.max(goal, height - step);
      this.#heights[side] = next;
      changed ||= next !== height;
      this.moving ||= next !== goal;
    }
    return changed;
  }
}
