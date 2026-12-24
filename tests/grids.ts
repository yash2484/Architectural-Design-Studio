import type { Wall } from "../packages/plan/model.ts";

export const wall = (
  id: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness = 200,
): Wall => ({
  id,
  start: { x: x0, y: y0 },
  end: { x: x1, y: y1 },
  thickness,
});

/**
 * 9 x 10 rooms of 3 m drawn one room edge at a time (199 walls) plus a garden wall:
 * 300 mm exterior walls, 100 mm partitions, T junctions on the envelope, X inside.
 */
export function roomGrid(): Wall[] {
  const walls: Wall[] = [];
  for (let r = 0; r <= 9; r++) {
    const t = r === 0 || r === 9 ? 300 : 100;
    for (let c = 0; c < 10; c++)
      walls.push(wall(`h${r}.${c}`, c * 3000, r * 3000, c * 3000 + 3000, r * 3000, t));
  }
  for (let c = 0; c <= 10; c++) {
    const t = c === 0 || c === 10 ? 300 : 100;
    for (let r = 0; r < 9; r++)
      walls.push(wall(`v${c}.${r}`, c * 3000, r * 3000, c * 3000, r * 3000 + 3000, t));
  }
  walls.push(wall("garden", 0, 30_000, 30_000, 30_000));
  return walls;
}

/** 100 full-length horizontal runs crossing 100 vertical runs: 9,801 rooms. */
export function lattice(): Wall[] {
  const walls: Wall[] = [];
  for (let k = 0; k < 100; k++) walls.push(wall(`h${k}`, 0, k * 1000, 99_000, k * 1000, 100));
  for (let k = 0; k < 100; k++) walls.push(wall(`v${k}`, k * 1000, 0, k * 1000, 99_000, 100));
  return walls;
}
