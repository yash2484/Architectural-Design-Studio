// Runs after the parallel suite, in its own process, so other test files do not compete for the CPU.
import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan } from "../../fixtures/banyan.ts";
import { analyze, applyProposal } from "../../packages/plan/engine.ts";
import type { Plan, Point, Wall } from "../../packages/plan/model.ts";
import { topology } from "../../packages/plan/topology.ts";
import { roomId, walkable } from "../../packages/plan/walk.ts";
import { lattice, roomGrid, wall } from "../grids.ts";

/** Milliseconds at p50 and p95 over `runs` runs after warm-up. */
function timing(run: () => void, runs = 30, warmUp = 5): { p50: number; p95: number } {
  for (let i = 0; i < warmUp; i++) run();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    run();
    times.push(performance.now() - start);
  }
  times.sort((x, y) => x - y);
  const at = (q: number) => times[Math.ceil(q * runs) - 1] ?? Number.NaN;
  return { p50: at(0.5), p95: at(0.95) };
}

const cases: [name: string, limit: number, run: () => void, runs?: number, warmUp?: number][] = [];

const rooms = roomGrid();
cases.push(["200 walls of rooms", 50, () => topology(rooms)]);

const grid = lattice();
cases.push(["a 200-wall lattice of 9,801 rooms", 50, () => topology(grid)]);

// A free wall far away forces the general algorithm. This bound only catches regressions.
const general = [...grid, wall("outlier", 500_000, 500_000, 501_000, 500_000)];
cases.push(["the same lattice through the general path", 500, () => topology(general)]);

/** 100 named rooms with every wall replaced by one 100 mm further right. */
function shiftedRooms(): () => void {
  const n = 10;
  const size = n * 3000;
  const walls: Wall[] = [];
  const named: Plan["rooms"][number][] = [];
  for (let i = 0; i <= n; i++) {
    walls.push(wall(`h${i}`, 0, i * 3000, size, i * 3000, 100));
    walls.push(wall(`v${i}`, i * 3000, 0, i * 3000, size, 100));
    if (i < n)
      for (let j = 0; j < n; j++)
        named.push({ id: `r${i}-${j}`, name: "Room", anchor: { x: i * 3000 + 1500, y: j * 3000 + 1500 } });
  }
  const level = { id: "ground", elevation: 0 };
  const source: Plan = { revision: 0, level, walls, rooms: named, items: [], openings: [] };
  const edits = [
    ...walls.map((w) => ({ type: "deleteWall" as const, id: w.id })),
    ...walls.map((w) => ({
      type: "createWall" as const,
      wall: { ...w, start: { x: w.start.x + 100, y: w.start.y }, end: { x: w.end.x + 100, y: w.end.y } },
    })),
  ];
  return () => applyProposal(source, edits, 0);
}
cases.push(["identity checks for 100 shifted named rooms", 50, shiftedRooms(), 50, 10]);

// The apartment has 18 rooms and 103 items. Each route starts where the one before it ended.
const home = analyze(banyanPlan);
cases.push(["where one can walk in the apartment", 50, () => walkable(banyanPlan, home), 60, 10]);
const floor = walkable(banyanPlan, home), spots = home.faces.map((face, i) => floor.spot(roomId(face, i))?.at as Point);
let visit = 0;
cases.push(["a route through the apartment", 16, () => {
  visit++;
  floor.route(spots[(visit * 7) % spots.length] as Point, spots[(visit * 7 + 7) % spots.length] as Point);
}, 200, 20]);

for (const [name, limit, run, runs, warmUp] of cases)
  test(`${name} within ${limit} ms at p95`, (t) => {
    const ms = timing(run, runs, warmUp);
    t.diagnostic(`p50 ${ms.p50.toFixed(2)} ms, p95 ${ms.p95.toFixed(2)} ms`);
    assert.ok(ms.p95 < limit, `p95 ${ms.p95.toFixed(2)} ms`);
  });
