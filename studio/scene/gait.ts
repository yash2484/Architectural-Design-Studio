import type { Point } from "../../packages/plan/model.ts";

/** An unhurried walk, in millimetres per second. */
export const PACE = 1400;
/** How long it takes to get most of the way to a new speed, in seconds. */
const EASE_S = 0.12;
/** How fast a route speeds up and slows down, in millimetres per second squared. */
const PUSH = 2800;
/** Slower than this is standing still. */
const STILL = 6;
/** Longer times are taken in parts of this length, so a slow machine walks the same way as a fast one. */
const PART_S = 1 / 120;

const length = ({ x, y }: Point) => Math.hypot(x, y), apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Runs `step` for a time in short parts. It ends early when `step` returns false. */
export function inParts(seconds: number, step: (seconds: number) => boolean) {
  for (let left = seconds; left > 1e-9; left -= PART_S) if (!step(Math.min(left, PART_S))) return;
}

/** Walking by keys: it starts and stops gently, and stops at once against something. */
export class Gait {
  velocity: Point = { x: 0, y: 0 };

  get moving() { return length(this.velocity) > 0; }

  /** One short part of a walk. `wish` is the way to go, at most 1 long. Returns the new place. */
  advance(seconds: number, from: Point, wish: Point, step: (from: Point, move: Point) => Point): Point {
    const fade = Math.exp(-seconds / EASE_S), goal = { x: wish.x * PACE, y: wish.y * PACE }, { x, y } = this.velocity;
    const over = (now: number, then: number) => then * seconds + (now - then) * EASE_S * (1 - fade), move = { x: over(x, goal.x), y: over(y, goal.y) };
    const at = step(from, move), stopped = (k: "x" | "y") => Math.abs(at[k] - from[k] - move[k]) > 0.01;
    const next = { x: stopped("x") ? 0 : goal.x + (x - goal.x) * fade, y: stopped("y") ? 0 : goal.y + (y - goal.y) * fade };
    this.velocity = !length(wish) && length(next) < STILL ? { x: 0, y: 0 } : next;
    return at;
  }
}

/** How far to the side someone steps on their own to get past a corner, and how much way they want to see behind it, in millimetres. */
const ASIDE = [60, 120, 180, 240, 300], PAST = 350;

/** The way to go for someone who wants to go `wish`. Straight at the end of a table it leads around it, if a small step to the side is enough. */
export function detour(from: Point, wish: Point, step: (from: Point, move: Point) => Point): Point {
  const size = length(wish), way = { x: wish.x / size, y: wish.y / size }, ahead = (at: Point, by: number) => apart(step(at, { x: way.x * by, y: way.y * by }), at);
  // Whoever still gets on, or slides along something, needs no help.
  if (!size || ahead(from, 20) > 2) return wish;
  for (const off of ASIDE) for (const side of [1, -1]) {
    const across = { x: -way.y * side, y: way.x * side }, beside = step(from, { x: across.x * off, y: across.y * off });
    if (apart(beside, from) > off - 1 && ahead(beside, PAST) > PAST - 1) return { x: across.x * size, y: across.y * size };
  }
  return wish;
}

/** Walking along a route. */
export class Stroll {
  readonly #path: readonly Point[];
  /** How far along the route each of its points lies. */
  readonly #marks: readonly number[];
  readonly length: number;
  #at = 0;
  #speed: number;

  constructor(path: readonly Point[], speed = 0) {
    let sum = 0;
    this.#path = path;
    this.#marks = path.map((p, i) => { const last = path[i - 1]; sum += last ? Math.hypot(p.x - last.x, p.y - last.y) : 0; return sum; });
    this.length = sum;
    this.#speed = speed;
  }

  get left() { return this.length - this.#at; }
  get done() { return this.left <= 0; }

  /** The place some way ahead, or here. */
  ahead(by = 0): Point {
    const far = Math.min(this.length, this.#at + by), i = Math.max(1, this.#marks.findIndex(mark => mark >= far)), from = this.#path[i - 1] as Point, to = this.#path[i] ?? from;
    const start = this.#marks[i - 1] as number, span = (this.#marks[i] ?? start) - start, part = span ? (far - start) / span : 0;
    return part === 1 ? to : { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
  }

  /** One short part of the walk, at most at this share of the usual pace. */
  advance(seconds: number, share = 1) {
    const goal = Math.min(PACE * share, Math.sqrt(2 * PUSH * this.left));
    this.#speed = goal > this.#speed ? Math.min(goal, this.#speed + PUSH * seconds) : Math.max(goal, this.#speed - 2 * PUSH * seconds);
    // The last bit would otherwise take forever.
    this.#at = Math.min(this.length, this.#at + Math.max(this.#speed, 20) * seconds);
  }

  get velocity(): Point {
    const here = this.ahead(), next = this.ahead(50), far = Math.hypot(next.x - here.x, next.y - here.y);
    return far ? { x: (next.x - here.x) / far * this.#speed, y: (next.y - here.y) / far * this.#speed } : { x: 0, y: 0 };
  }
}

/** The angle from `a` to `b` the short way round. */
export const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * The upright angle of view in degrees for a picture this much wider than high. A room should fill about 80 degrees from side
 * to side. A tall phone or a wide screen gets as near to that as looks natural.
 */
export const fieldOfView = (aspect: number) => Math.min(76, Math.max(50, 2 * Math.atan(Math.tan(40 * Math.PI / 180) / aspect) * 180 / Math.PI));
