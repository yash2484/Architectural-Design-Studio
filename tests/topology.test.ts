import assert from "node:assert/strict";
import { test } from "node:test";
import type { Point, Wall } from "../packages/plan/model.ts";
import {
  type Topology,
  TopologyError,
  type TopologyErrorCode,
  topology,
} from "../packages/plan/topology.ts";

const wall = (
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

const pt = (x: number, y: number): Point => ({ x, y });

/** Centerline rectangle drawn clockwise on screen: top, right, bottom, left. */
const box = (p: string, x0: number, y0: number, x1: number, y1: number, t = 200): Wall[] => [
  wall(`${p}top`, x0, y0, x1, y0, t),
  wall(`${p}right`, x1, y0, x1, y1, t),
  wall(`${p}bottom`, x1, y1, x0, y1, t),
  wall(`${p}left`, x0, y1, x0, y0, t),
];

function rejects(walls: readonly Wall[], code: TopologyErrorCode, ids?: readonly string[]) {
  assert.throws(
    () => topology(walls),
    (error: unknown) => {
      assert.ok(error instanceof TopologyError, String(error));
      assert.ok(error instanceof RangeError);
      assert.equal(error.code, code, error.message);
      if (ids) assert.deepEqual(error.wallIds, ids);
      return true;
    },
  );
}

test("a rectangle reports its junctions, finished interior and outside area", () => {
  const walls = box("", 0, 0, 5000, 4000);
  const result = topology(walls);
  assert.deepEqual(result.junctions, [pt(0, 0), pt(5000, 0), pt(0, 4000), pt(5000, 4000)]);
  assert.deepEqual(
    result.segments,
    walls.map((w) => ({ host: w.id, start: w.start, end: w.end })),
  );
  assert.deepEqual(result.faces, [
    {
      outline: [pt(100, 100), pt(4900, 100), pt(4900, 3900), pt(100, 3900)],
      areaMm2: 4800 * 3800,
      perimeterMm: 2 * (4800 + 3800),
    },
  ]);
  assert.equal(result.grossAreaMm2, 5200 * 4200);
});

test("a T junction splits the host in its own direction and divides the room", () => {
  const result = topology([...box("", 0, 0, 5000, 4000), wall("p", 2000, 4000, 2000, 0, 100)]);
  assert.equal(result.junctions.length, 6);
  assert.deepEqual(result.segments, [
    { host: "top", start: pt(0, 0), end: pt(2000, 0) },
    { host: "top", start: pt(2000, 0), end: pt(5000, 0) },
    { host: "right", start: pt(5000, 0), end: pt(5000, 4000) },
    { host: "bottom", start: pt(5000, 4000), end: pt(2000, 4000) },
    { host: "bottom", start: pt(2000, 4000), end: pt(0, 4000) },
    { host: "left", start: pt(0, 4000), end: pt(0, 0) },
    { host: "p", start: pt(2000, 4000), end: pt(2000, 0) },
  ]);
  assert.deepEqual(result.faces, [
    {
      outline: [pt(100, 100), pt(1950, 100), pt(1950, 3900), pt(100, 3900)],
      areaMm2: 1850 * 3800,
      perimeterMm: 2 * (1850 + 3800),
    },
    {
      outline: [pt(2050, 100), pt(4900, 100), pt(4900, 3900), pt(2050, 3900)],
      areaMm2: 2850 * 3800,
      perimeterMm: 2 * (2850 + 3800),
    },
  ]);
  assert.equal(result.grossAreaMm2, 5200 * 4200);
});

const crossPlan = [
  ...box("", 0, 0, 5000, 4000),
  wall("v", 2000, 0, 2000, 4000, 100),
  wall("h", 0, 1500, 5000, 1500, 100),
];

test("an X crossing splits both runs and yields four rooms in reading order", () => {
  const result = topology(crossPlan);
  assert.ok(result.junctions.some((j) => j.x === 2000 && j.y === 1500));
  assert.equal(result.junctions.length, 9);
  assert.deepEqual(
    result.segments.filter((s) => s.host === "v" || s.host === "h"),
    [
      { host: "v", start: pt(2000, 0), end: pt(2000, 1500) },
      { host: "v", start: pt(2000, 1500), end: pt(2000, 4000) },
      { host: "h", start: pt(0, 1500), end: pt(2000, 1500) },
      { host: "h", start: pt(2000, 1500), end: pt(5000, 1500) },
    ],
  );
  assert.deepEqual(
    result.faces.map((f) => f.areaMm2),
    [1850 * 1350, 2850 * 1350, 1850 * 2350, 2850 * 2350],
  );
  assert.deepEqual(result.faces[0]?.outline, [
    pt(100, 100),
    pt(1950, 100),
    pt(1950, 1450),
    pt(100, 1450),
  ]);
  assert.deepEqual(result.faces[3]?.outline, [
    pt(2050, 1550),
    pt(4900, 1550),
    pt(4900, 3900),
    pt(2050, 3900),
  ]);
  const net = result.faces.reduce((sum, f) => sum + f.areaMm2, 0);
  assert.equal(net, 4800 * 3800 - 3800 * 100 - 4800 * 100 + 100 * 100);
  assert.equal(result.grossAreaMm2, 5200 * 4200);
});

test("free-standing crossing walls form a junction but no room", () => {
  const result = topology([wall("a", 0, 1000, 3000, 1000), wall("b", 1000, 0, 1000, 3000)]);
  assert.equal(result.junctions.length, 5);
  assert.equal(result.segments.length, 4);
  assert.deepEqual(result.faces, []);
  assert.equal(result.grossAreaMm2, 0);
});

test("an L-shaped room keeps the wall corner out of its reflex corner", () => {
  const result = topology([
    wall("a", 0, 0, 6000, 0),
    wall("b", 6000, 0, 6000, 3000),
    wall("c", 6000, 3000, 3000, 3000),
    wall("d", 3000, 3000, 3000, 5000),
    wall("e", 3000, 5000, 0, 5000),
    wall("f", 0, 5000, 0, 0),
  ]);
  assert.deepEqual(result.faces, [
    {
      outline: [
        pt(100, 100),
        pt(5900, 100),
        pt(5900, 2900),
        pt(2900, 2900),
        pt(2900, 4900),
        pt(100, 4900),
      ],
      areaMm2: 5800 * 2800 + 2800 * 2000,
      perimeterMm: 5800 + 2800 + 3000 + 2000 + 2800 + 4800,
    },
  ]);
  assert.equal(result.grossAreaMm2, 6200 * 3200 + 3200 * 2000);
});

test("mixed thicknesses offset each face by its own half thickness", () => {
  const result = topology([
    wall("top", 0, 0, 5000, 0, 300),
    wall("right", 5000, 0, 5000, 4000, 150),
    wall("bottom", 5000, 4000, 0, 4000, 200),
    wall("left", 0, 4000, 0, 0, 250),
  ]);
  assert.deepEqual(result.faces, [
    {
      outline: [pt(125, 150), pt(4925, 150), pt(4925, 3900), pt(125, 3900)],
      areaMm2: 4800 * 3750,
      perimeterMm: 2 * (4800 + 3750),
    },
  ]);
  assert.equal(result.grossAreaMm2, 5200 * 4250);
});

test("collinear runs of different thickness step both finished faces", () => {
  const result = topology([
    wall("top", 0, 0, 5000, 0),
    wall("right", 5000, 0, 5000, 4000),
    wall("thick", 5000, 4000, 2000, 4000, 300),
    wall("thin", 2000, 4000, 0, 4000),
    wall("left", 0, 4000, 0, 0),
  ]);
  assert.deepEqual(result.junctions[3], pt(2000, 4000));
  assert.deepEqual(result.faces, [
    {
      outline: [
        pt(100, 100),
        pt(4900, 100),
        pt(4900, 3850),
        pt(2000, 3850),
        pt(2000, 3900),
        pt(100, 3900),
      ],
      areaMm2: 4800 * 3800 - 2900 * 50,
      perimeterMm: 2 * (4800 + 3800),
    },
  ]);
  assert.equal(result.grossAreaMm2, 5200 * 4200 + 3100 * 50);
});

test("odd thicknesses keep exact half-millimetre faces and quarter-millimetre areas", () => {
  const result = topology([
    wall("top", 0, 0, 3000, 0, 115),
    wall("right", 3000, 0, 3000, 2000, 200),
    wall("bottom", 3000, 2000, 0, 2000, 200),
    wall("left", 0, 2000, 0, 0, 115),
  ]);
  assert.deepEqual(result.faces, [
    {
      outline: [pt(57.5, 57.5), pt(2900, 57.5), pt(2900, 1900), pt(57.5, 1900)],
      areaMm2: 5_237_306.25,
      perimeterMm: 9370,
    },
  ]);
  assert.equal(result.grossAreaMm2, 6_812_306.25);
});

test("unfinished walls stay in the graph without creating rooms", () => {
  const open = topology([
    wall("a", 0, 0, 4000, 0),
    wall("b", 4000, 0, 4000, 3000),
    wall("c", 0, 3000, 0, 0),
  ]);
  assert.equal(open.junctions.length, 4);
  assert.equal(open.segments.length, 3);
  assert.deepEqual(open.faces, []);
  assert.equal(open.grossAreaMm2, 0);

  const result = topology([
    ...box("", 0, 0, 5000, 4000),
    wall("inner", 2500, 0, 2500, 1000, 100),
    wall("outer", 5000, 2000, 6000, 2000, 100),
    wall("free", 8000, 0, 8000, 3000),
  ]);
  assert.equal(result.junctions.length, 10);
  assert.deepEqual(result.faces, [
    {
      outline: [
        pt(100, 100),
        pt(2450, 100),
        pt(2450, 1000),
        pt(2550, 1000),
        pt(2550, 100),
        pt(4900, 100),
        pt(4900, 3900),
        pt(100, 3900),
      ],
      areaMm2: 4800 * 3800 - 100 * 900,
      perimeterMm: 2 * (4800 + 3800) + 2 * 900,
    },
  ]);
  assert.equal(result.grossAreaMm2, 5200 * 4200);
});

test("an empty plan has no topology", () => {
  assert.deepEqual(topology([]), { junctions: [], segments: [], faces: [], grossAreaMm2: 0 });
});

test("accepts the coordinate and thickness bounds exactly", () => {
  const big = topology(box("", -1_000_000, -1_000_000, 1_000_000, 1_000_000));
  assert.equal(big.faces[0]?.areaMm2, 1_999_800 ** 2);
  assert.equal(big.grossAreaMm2, 2_000_200 ** 2);
  assert.equal(topology([wall("a", 0, 0, 10, 0, 1_000_000)]).segments.length, 1);
});

test("rejects malformed walls with the wall named", () => {
  const cases: [Wall, TopologyErrorCode][] = [
    [wall("a", 0.5, 0, 1000, 0), "coordinate"],
    [wall("a", 0, Number.NaN, 1000, 0), "coordinate"],
    [wall("a", 0, 0, Number.POSITIVE_INFINITY, 0), "coordinate"],
    [wall("a", 0, 0, 1_000_001, 0), "coordinate"],
    [wall("a", -1_000_001, 0, 0, 0), "coordinate"],
    [wall("a", 0, 0, 1000, 0, 0), "thickness"],
    [wall("a", 0, 0, 1000, 0, -100), "thickness"],
    [wall("a", 0, 0, 1000, 0, 12.5), "thickness"],
    [wall("a", 0, 0, 1000, 0, Number.NaN), "thickness"],
    [wall("a", 0, 0, 1000, 0, 1_000_001), "thickness"],
    [wall("a", 0, 0, 1000, 1000), "orthogonal"],
    [wall("a", 500, 500, 500, 500), "length"],
  ];
  for (const [bad, code] of cases) rejects([wall("ok", 0, 5000, 1000, 5000), bad], code, ["a"]);
  rejects([wall("a", 0, 0, 1000, 0), wall("a", 0, 3000, 1000, 3000)], "id", ["a"]);
  rejects([wall("", 0, 0, 1000, 0)], "id");
});

test("rejects overlapping centerlines and wall bodies that meet without a junction", () => {
  rejects([wall("a", 0, 0, 3000, 0), wall("b", 5000, 0, 2000, 0)], "overlap", ["a", "b"]);
  rejects([wall("a", 0, 0, 0, 5000), wall("b", 0, 1000, 0, 2000)], "overlap", ["a", "b"]);
  rejects([wall("a", 0, 0, 3000, 0), wall("b", 3000, 0, 0, 0)], "overlap", ["a", "b"]);
  rejects([wall("a", 0, 0, 3000, 0), wall("b", 0, 150, 3000, 150)], "overlap", ["a", "b"]);
  rejects([wall("a", 0, 0, 5000, 0), wall("b", 2500, 50, 2500, 1000, 100)], "overlap", ["a", "b"]);
  rejects([...box("", 0, 0, 5000, 4000), wall("x", 5050, 1000, 5050, 3000)], "overlap", [
    "right",
    "x",
  ]);

  const touching = topology([
    wall("a", 0, 0, 2000, 0),
    wall("b", 2000, 0, 5000, 0, 300),
    wall("c", 0, 250, 5000, 250),
  ]);
  assert.deepEqual(touching.junctions, [
    pt(0, 0),
    pt(2000, 0),
    pt(5000, 0),
    pt(0, 250),
    pt(5000, 250),
  ]);
});

test("rejects rooms whose finished interior collapses or splits", () => {
  rejects(box("", 0, 0, 200, 3000), "collapsed", ["top", "right", "bottom", "left"]);
  rejects(box("", 0, 0, 150, 3000), "collapsed", ["top", "right", "bottom", "left"]);
  rejects([...box("", 0, 0, 5000, 4000), wall("s", 2500, 0, 2500, 3900, 100)], "collapsed", [
    "top",
    "right",
    "bottom",
    "left",
    "s",
  ]);
});

test("rejects walls floating inside a room as unsupported holes", () => {
  rejects([...box("", 0, 0, 5000, 4000), wall("f", 1000, 1000, 3000, 1000, 100)], "hole", ["f"]);
  rejects([...box("", 0, 0, 5000, 4000), wall("f", 1000, 1000, 1000, 3000, 100)], "hole", ["f"]);
  rejects([...box("", 0, 0, 5000, 4000), ...box("i", 1000, 1000, 3000, 3000, 100)], "hole", [
    "itop",
    "iright",
    "ibottom",
    "ileft",
  ]);
  const beside = topology([...box("", 0, 0, 5000, 4000), ...box("i", 6000, 0, 8000, 2000)]);
  assert.equal(beside.faces.length, 2);
  assert.equal(beside.grossAreaMm2, 5200 * 4200 + 2200 * 2200);
});

test("results do not depend on wall order or drawing direction", () => {
  const plan = [...crossPlan, wall("stub", 4000, 4000, 4000, 3000, 115)];
  const flipped = plan.map((w) => ({ ...w, start: w.end, end: w.start })).reverse();
  const a = topology(plan);
  const b = topology(flipped);
  assert.deepEqual(b.junctions, a.junctions);
  assert.deepEqual(b.faces, a.faces);
  assert.equal(b.grossAreaMm2, a.grossAreaMm2);
  for (const w of plan) {
    const forward = a.segments.filter((s) => s.host === w.id);
    const backward = b.segments
      .filter((s) => s.host === w.id)
      .map((s) => ({ host: s.host, start: s.end, end: s.start }))
      .reverse();
    assert.deepEqual(backward, forward);
  }
});

/**
 * 9 x 10 rooms of 3 m drawn one room edge at a time (199 walls) plus a garden wall:
 * 300 mm exterior walls, 100 mm partitions, T junctions on the envelope, X inside.
 */
function roomGrid(): Wall[] {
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
function lattice(): Wall[] {
  const walls: Wall[] = [];
  for (let k = 0; k < 100; k++) walls.push(wall(`h${k}`, 0, k * 1000, 99_000, k * 1000, 100));
  for (let k = 0; k < 100; k++) walls.push(wall(`v${k}`, k * 1000, 0, k * 1000, 99_000, 100));
  return walls;
}

/** Milliseconds at p50 and p95 over 30 runs after 5 warm-up runs. */
function timing(run: () => void): { p50: number; p95: number } {
  for (let i = 0; i < 5; i++) run();
  const times: number[] = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    run();
    times.push(performance.now() - start);
  }
  times.sort((x, y) => x - y);
  return { p50: times[14] ?? Number.NaN, p95: times[28] ?? Number.NaN };
}

test("200 walls of rooms resolve exactly within 50 ms at p95", (t) => {
  const walls = roomGrid();
  assert.equal(walls.length, 200);
  const result = topology(walls);
  assert.equal(result.faces.length, 90);
  assert.equal(result.junctions.length, 112);
  assert.equal(result.faces[0]?.areaMm2, 2800 * 2800);
  assert.equal(result.faces[11]?.areaMm2, 2900 * 2900);
  const columns = 30_000 - 2 * 150 - 18 * 50;
  const rows = 27_000 - 2 * 150 - 16 * 50;
  assert.equal(
    result.faces.reduce((sum, f) => sum + f.areaMm2, 0),
    columns * rows,
  );
  assert.equal(result.grossAreaMm2, 30_300 * 27_300);
  const ms = timing(() => topology(walls));
  t.diagnostic(`room grid p50 ${ms.p50.toFixed(2)} ms, p95 ${ms.p95.toFixed(2)} ms`);
  assert.ok(ms.p95 < 50, `p95 ${ms.p95.toFixed(2)} ms`);
});

test("a 200-wall lattice of 9,801 rooms resolves exactly", (t) => {
  const walls = lattice();
  const result = topology(walls);
  assert.equal(result.faces.length, 99 * 99);
  assert.equal(result.segments.length, 2 * 100 * 99);
  assert.ok(result.faces.every((f) => f.areaMm2 === 900 * 900));
  assert.equal(result.grossAreaMm2, 99_100 * 99_100);
  const ms = timing(() => topology(walls));
  t.diagnostic(`lattice p50 ${ms.p50.toFixed(2)} ms, p95 ${ms.p95.toFixed(2)} ms`);
  assert.ok(ms.p95 < 50, `p95 ${ms.p95.toFixed(2)} ms`);
});

/** A free wall far from any plan here, so no whole-grid shortcut can apply. */
const outlier = wall("outlier", 500_000, 500_000, 501_000, 500_000);

/** Topology through the general path, with the outlier's own elements removed. */
function generalPath(walls: readonly Wall[]): Topology {
  const result = topology([...walls, outlier]);
  return {
    junctions: result.junctions.filter((j) => j.y !== 500_000),
    segments: result.segments.filter((s) => s.host !== "outlier"),
    faces: result.faces,
    grossAreaMm2: result.grossAreaMm2,
  };
}

test("full-span grids measure the same with an unrelated free wall present", (t) => {
  const mixed = [
    wall("r0", 4500, 0, 0, 0, 300),
    wall("r1", 0, 2000, 4500, 2000, 115),
    wall("r2", 4500, 5000, 0, 5000, 200),
    wall("c0", 0, 0, 0, 5000, 250),
    wall("c1", 3000, 5000, 3000, 0, 100),
    wall("c2", 4500, 0, 4500, 5000, 301),
  ];
  assert.equal(topology(mixed).grossAreaMm2, 4775.5 * 5250);
  for (const walls of [mixed, lattice()]) assert.deepEqual(generalPath(walls), topology(walls));
  // The general algorithm on 9,801 rooms; reported, with a bound against regressions only.
  const walls = [...lattice(), outlier];
  const ms = timing(() => topology(walls));
  t.diagnostic(`general-path lattice p50 ${ms.p50.toFixed(2)} ms, p95 ${ms.p95.toFixed(2)} ms`);
  assert.ok(ms.p95 < 500, `p95 ${ms.p95.toFixed(2)} ms`);
});

test("refuses a plan whose measuring raster would exceed the cell limit", () => {
  const walls = Array.from({ length: 1500 }, (_, k) =>
    wall(`w${k}`, k * 10, k * 10, k * 10 + 5, k * 10, 2),
  );
  rejects(walls, "limit");
});
