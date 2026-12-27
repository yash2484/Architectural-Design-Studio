import assert from "node:assert/strict";
import { test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { around, piece, willowPlan } from "../fixtures/willow.ts";
import { doorGeometry } from "../packages/plan/door.ts";
import { analyze } from "../packages/plan/engine.ts";
import { furnitureBounds, furnitureHeights, liesFlat } from "../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Point } from "../packages/plan/model.ts";
import { BODY_MM, type Route, roomId, type Stand, walkable } from "../packages/plan/walk.ts";
import { wall } from "./grids.ts";

const HALF = BODY_MM.width / 2;
const prepare = (plan: Plan) => walkable(plan, analyze(plan));

/** Everything in the way of a body, collected here on its own and not as the code under test does it. */
function solidBoxes(plan: Plan): Box[] {
  const view = analyze(plan), boxes = [...view.solids.values()].flat();
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id) as Box, host = plan.walls.find(({ id }) => id === opening.host);
    if (opening.kind === "window") boxes.push(cut);
    if (opening.kind === "door") boxes.push(doorGeometry(opening, cut, host?.start.y === host?.end.y).leaf);
  }
  return [...boxes, ...plan.items.filter(item => !liesFlat(item) && furnitureHeights(item)[0] < BODY_MM.head).map(furnitureBounds)];
}
/** The box that a body at `p` reaches into, if any. */
const inside = (boxes: readonly Box[], { x, y }: Point) =>
  boxes.find(([left, top, w, h]) => x + HALF > left && x - HALF < left + w && y + HALF > top && y - HALF < top + h);
const assertFree = (boxes: readonly Box[], p: Point, about: string) => {
  const box = inside(boxes, p);
  assert.equal(box, undefined, `${about}: ${p.x}, ${p.y} is in ${box}`);
};
/** Checks a line every 20 mm. */
function assertClear(boxes: readonly Box[], path: readonly Point[], about: string) {
  path.forEach((to, i) => {
    const from = path[i - 1] ?? to, count = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 20);
    // Only what the whole piece comes close to can be in its way.
    const close = boxes.filter(([left, top, w, h]) => Math.max(from.x, to.x) + HALF > left && Math.min(from.x, to.x) - HALF < left + w && Math.max(from.y, to.y) + HALF > top && Math.min(from.y, to.y) - HALF < top + h);
    if (close.length) for (let k = 0; k <= count; k++) assertFree(close, { x: from.x + (to.x - from.x) * (count ? k / count : 0), y: from.y + (to.y - from.y) * (count ? k / count : 0) }, about);
  });
}
/** Where a route ends. */
const goal = (route: Route | undefined) => route?.path.at(-1) ?? assert.fail("no route");
const lengthOf = (path: readonly Point[]) => path.reduce((sum, p, i) => sum + Math.hypot(p.x - (path[i - 1] ?? p).x, p.y - (path[i - 1] ?? p).y), 0);
/** The same numbers on every run. */
function dice(seed: number) {
  let state = seed;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
}

const box = (id: string, x: number, y: number, w: number, h: number) =>
  [wall(`${id}-n`, x, y, x + w, y), wall(`${id}-e`, x + w, y, x + w, y + h), wall(`${id}-s`, x, y + h, x + w, y + h), wall(`${id}-w`, x, y, x, y + h)];
/** Two rooms of 4 by 4 m beside each other, with a wall at x = 4000 and whatever a test adds. */
function pair(openings: Opening[] = [], items: Omit<Item, "id">[] = []): Plan {
  return {
    revision: 0, level: { id: "ground", elevation: 0 }, walls: [...box("home", 0, 0, 8000, 4000), wall("middle", 4000, 0, 4000, 4000)], openings,
    rooms: [{ id: "left", name: "Left", anchor: { x: 2000, y: 2000 } }, { id: "right", name: "Right", anchor: { x: 6000, y: 2000 } }],
    items: items.map((item, i) => ({ ...item, id: `item-${i}` })), furnished: true,
  };
}
const between: Opening = { id: "between", host: "middle", kind: "passage", offset: 1500, width: 1000 };
const homes = { Willow: willowPlan, Banyan: banyanPlan };

test("walls, windows and furniture are in the way of a body, and what lies flat or hangs high is not", () => {
  const items = [piece("rug", [1000, 1000, 2000, 2000]), piece("coffee-table", [5500, 1500, 1000, 1000]), piece("wall-cabinet", [6000, 50, 800, 350])];
  const { free } = prepare(pair([{ id: "window", host: "home-s", kind: "window", offset: 1000, width: 2000 }], items));
  assert.ok(free({ x: 2000, y: 2000 }), "a rug");
  // The wall of 200 mm ends at x = 100.
  const face = 100;
  assert.ok(free({ x: face + HALF + 1, y: 2000 }));
  assert.ok(!free({ x: face + HALF - 1, y: 2000 }));
  assert.ok(!free({ x: 6500, y: 2000 }), "a table");
  assert.ok(!free({ x: 6500 + HALF - 1 , y: 2000 }));
  assert.ok(free({ x: 6500 + HALF + 1, y: 2000 }));
  assert.ok(!free({ x: 6400, y: 400 + HALF - 1 }), "a wall cabinet at 1.4 m");
  assert.ok(!free({ x: 2000, y: 4000 }), "a window");
});

test("the open leaf of a door is in the way and its opening is not", () => {
  const plan = pair([{ ...between, kind: "door", hinge: "min", swing: "positive" }]), view = analyze(plan), { free } = walkable(plan, view);
  const { leaf: [x, y, w, h] } = doorGeometry(plan.openings[0] as Opening, view.cuts.get("between") as Box, false);
  assert.ok(!free({ x: x + w / 2, y: y + h / 2 }));
  assert.ok(!free({ x: x + w / 2, y: y + h + HALF - 1 }));
  assert.ok(free({ x: x + w / 2, y: y + h + HALF + 1 }));
  assert.ok(free({ x: 4000, y: 2100 }));
});

test("a step stops at a wall however long it is, and slides along it", () => {
  const { step } = prepare(pair());
  const from = { x: 2000, y: 2000 }, far = step(from, { x: 50_000, y: 0 });
  assert.equal(far.y, 2000);
  assert.ok(far.x < 4000 - HALF && far.x > 4000 - HALF - 200, `${far.x}`);
  const slid = step(far, { x: 300, y: 400 });
  assert.equal(slid.x, far.x, "the wall takes the part that runs into it");
  assert.equal(slid.y, 2400, "the rest goes on");
  assert.deepEqual(step(from, { x: 0, y: 0 }), from);
  // Into a corner from any side.
  const corner = step(from, { x: 9000, y: 9000 });
  assert.deepEqual(step(corner, { x: 500, y: 500 }), corner);
  assert.deepEqual(step(corner, { x: -100, y: -100 }), { x: corner.x - 100, y: corner.y - 100 }, "and out again");
});

for (const [name, plan] of Object.entries(homes)) {
  const view = analyze(plan), boxes = solidBoxes(plan), floor = walkable(plan, view), rooms = view.faces.map(roomId);
  const crossing = ({ id, host }: Opening) => {
    const [x, y, w, h] = view.cuts.get(id) as Box, run = plan.walls.find(other => other.id === host), along = run?.start.y === run?.end.y;
    /** `at` runs from 0 to 1 between the jambs, and `off` is how far from the wall. */
    return (at: number, off: number, side: 1 | -1): Point => along
      ? { x: x + w * at, y: y + h / 2 + side * (h / 2 + off) } : { x: x + w / 2 + side * (w / 2 + off), y: y + h * at };
  };

  test(`every door and passage in ${name} lets a person through in both directions`, () => {
    for (const opening of plan.openings.filter(({ kind }) => kind !== "window")) {
      const at = crossing(opening), places = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);
      for (const side of [1, -1] as const) {
        const through = places.filter(place => {
          const from = at(place, HALF + 10, side), to = at(place, HALF + 10, -side as 1 | -1);
          if (!floor.free(from) || !floor.free(to)) return false;
          const end = floor.step(from, { x: to.x - from.x, y: to.y - from.y });
          return Math.hypot(end.x - to.x, end.y - to.y) < 1;
        });
        assert.ok(through.length, `${opening.id} from side ${side}`);
        const place = through[Math.floor(through.length / 2)] as number, from = at(place, HALF + 10, side), to = at(place, HALF + 10, -side as 1 | -1);
        const route = floor.route(from, to);
        assert.equal(route?.end, "there", opening.id);
        assert.ok(lengthOf(route?.path ?? []) < 1200, `${opening.id} takes the way through itself`);
        assertClear(boxes, route?.path ?? [], opening.id);
      }
    }
  });

  test(`no window or wall in ${name} lets a person through`, () => {
    let tried = 0;
    const cross = (box: Box, along: boolean, about: string) => {
      const [x, y, w, h] = box;
      for (const place of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const side of [1, -1]) {
        const reach = (along ? h : w) / 2 + HALF + 5, from = along ? { x: x + w * place, y: y + h / 2 + side * reach } : { x: x + w / 2 + side * reach, y: y + h * place };
        if (!floor.free(from)) continue;
        tried++;
        const end = floor.step(from, along ? { x: 0, y: -side * 5000 } : { x: -side * 5000, y: 0 });
        assert.ok(along ? (end.y - y - h / 2) * side > h / 2 : (end.x - x - w / 2) * side > w / 2, `${about} from side ${side}`);
      }
    };
    for (const { id, start, end } of plan.walls) for (const solid of view.solids.get(id) ?? []) cross(solid, start.y === end.y, id);
    for (const { id, host, kind } of plan.openings) if (kind === "window") cross(view.cuts.get(id) as Box, plan.walls.some(({ id, start, end }) => id === host && start.y === end.y), id);
    assert.ok(tried > 50, `${tried}`);
  });

  test(`random walks in ${name} never end inside something`, () => {
    const random = dice(7);
    for (const room of rooms) {
      let at = floor.spot(room)?.at as Point;
      assert.ok(at, room);
      for (let i = 0; i < 1000; i++) {
        // Mostly the steps of a frame, and now and then one far too long.
        const angle = random() * 2 * Math.PI, far = random() < 0.1 ? 4000 : 150 * random();
        at = floor.step(at, { x: Math.cos(angle) * far, y: Math.sin(angle) * far });
        assertFree(boxes, at, `step ${i} from ${room}`);
      }
    }
  });

  test(`routes in ${name} join all rooms, keep clear of everything and run smoothly`, () => {
    const spots = rooms.map(room => [room, floor.spot(room)?.at as Point] as const);
    // A view of a room often starts in a corner, which adds turns of its own. So the turns are judged between the most open places of the rooms.
    const room = (p: Point) => Math.min(...boxes.map(([x, y, w, h]) => Math.hypot(Math.max(x - p.x, 0, p.x - x - w), Math.max(y - p.y, 0, p.y - y - h))));
    const middles = rooms.map(id => {
      const { outline } = analyze(plan).faces.find(face => face.room?.id === id) ?? assert.fail(id), all: Point[] = [];
      for (let x = Math.min(...outline.map(p => p.x)); x < Math.max(...outline.map(p => p.x)); x += 100)
        for (let y = Math.min(...outline.map(p => p.y)); y < Math.max(...outline.map(p => p.y)); y += 100) if (floor.free({ x, y }) && floor.room({ x, y }) === id) all.push({ x, y });
      return [id, all.reduce((best, p) => room(p) > room(best) ? p : best)] as const;
    });
    for (const places of [spots, middles]) for (const [from, a] of places) for (const [to, b] of places) {
      if (from === to) continue;
      const route = floor.route(a, b), path = route?.path ?? [], about = `${from} to ${to}`;
      assert.equal(route?.end, "there", about);
      assert.deepEqual([path[0], path.at(-1)], [a, b], about);
      assertClear(boxes, path, about);
      // A walk along grid cells would keep turning by 45 or 90 degrees. This one hardly turns more than it has to.
      let turned = 0;
      for (let i = 2; i < path.length; i++) {
        const [p, q, r] = path.slice(i - 2, i + 1) as [Point, Point, Point];
        const turn = Math.atan2((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x), (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y));
        if (places === middles) assert.ok(Math.abs(turn) < Math.PI / 4, `${about} turns by ${Math.round(turn * 180 / Math.PI)} degrees at once`);
        turned += Math.abs(turn);
      }
      if (places === middles) assert.ok(turned < 3 * Math.PI, `${about} turns by ${turned} in all`);
    }
  });

  test(`a click anywhere in ${name} leads to a free place, and the answer says which`, () => {
    const random = dice(11), from = floor.spot(rooms[0] as string)?.at as Point, ends = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const to = { x: random() * 24_000 - 500, y: random() * 17_000 - 500 }, route = floor.route(from, to), last = goal(route);
      ends.add(route?.end ?? "");
      assertClear(boxes, route?.path ?? [], `to ${to.x}, ${to.y}`);
      if (route?.end === "there") assert.deepEqual(last, to);
      else assert.ok(!floor.free(to) || route?.end === "cut off" , `${to.x}, ${to.y}`);
    }
    assert.ok(ends.has("there") && ends.has("beside"));
  });
}

test("the nearest free place is the nearest one there is", () => {
  const floor = prepare(willowPlan), random = dice(3);
  for (let i = 0; i < 60; i++) {
    const p = { x: random() * 11_000, y: random() * 7_500 }, near = floor.near(p) as Point, gap = Math.hypot(near.x - p.x, near.y - p.y);
    assert.ok(floor.free(near));
    if (floor.free(p)) { assert.deepEqual(near, p); continue; }
    for (let turn = 0; turn < 360; turn += 3) for (let reach = 5; reach < gap - 1; reach += 5)
      assert.ok(!floor.free({ x: p.x + Math.cos(turn * Math.PI / 180) * reach, y: p.y + Math.sin(turn * Math.PI / 180) * reach }), `${p.x}, ${p.y}`);
  }
});

test("a click on something goes beside it in the same room, and a room without a way in is cut off", () => {
  const table = piece("coffee-table", [1500, 1500, 1000, 1000]), floor = prepare(pair([], [table])), from = { x: 700, y: 700 };
  const beside = floor.route(from, { x: 2400, y: 2000 });
  assert.equal(beside?.end, "beside");
  assert.ok(Math.abs(goal(beside).x - 2500 - HALF) < 1);
  const wallFoot = floor.route(from, { x: 3940, y: 2000 });
  assert.equal(wallFoot?.end, "beside");
  assert.ok(goal(wallFoot).x < 4000, "on this side of the wall");
  const away = floor.route(from, { x: 6000, y: 2000 });
  assert.equal(away?.end, "cut off");
  assert.ok(goal(away).x < 4000 && goal(away).x > 3500, "as near as one can get");
  assert.equal(prepare(pair([between], [table])).route(from, { x: 6000, y: 2000 })?.end, "there");
});

test("a room without a door and a crowded one still have a place to stand, and a full one says that it has none", () => {
  const tables = (gap: number) => [[4100, 100], [6000 + gap / 2, 100], [4100, 2000 + gap / 2], [6000 + gap / 2, 2000 + gap / 2]].map(([x = 0, y = 0]) => piece("bed", [x, y, 1900 - gap / 2, 1900 - gap / 2]));
  for (const [plan, stands] of [[pair(), true], [pair([between], tables(460)), true], [pair([between], tables(300)), false]] as const) {
    const floor = prepare(plan), spot = floor.spot("right");
    assert.equal(!!spot, stands);
    if (!spot) continue;
    assertFree(solidBoxes(plan), spot.at, "right");
    assert.equal(floor.room(spot.at), "right");
  }
  assert.equal(prepare(pair()).spot("nowhere"), undefined);
});

test("every room of both homes has a place to stand, from where the walk looks across the room", () => {
  for (const plan of Object.values(homes)) {
    const floor = prepare(plan);
    for (const { id } of plan.rooms) {
      const stand = floor.spot(id);
      assert.ok(stand, id);
      assert.equal(floor.room(stand.at), id);
      const { x, y } = { x: stand.towards.x - stand.at.x, y: stand.towards.y - stand.at.y };
      assert.ok(Math.hypot(x, y) > 100, id);
      // A step that way stays in the room, so it does not look out of a door.
      const on = floor.step(stand.at, { x: x * 0.3, y: y * 0.3 });
      assert.equal(floor.room(on), id);
    }
  }
});

test("the first view of a room shows what is in it and not a wall right in front", () => {
  for (const [name, plan] of Object.entries(homes)) {
    const floor = prepare(plan), view = analyze(plan), walls = [...view.solids.values()].flat();
    /** How far one sees from a stand before a wall. */
    const depth = ({ at, towards }: Stand) => {
      const length = Math.hypot(towards.x - at.x, towards.y - at.y), way = { x: (towards.x - at.x) / length, y: (towards.y - at.y) / length };
      for (let far = 0; far < 20000; far += 50) if (walls.some(([x, y, w, h]) => { const p = { x: at.x + way.x * far, y: at.y + way.y * far }; return p.x > x && p.x < x + w && p.y > y && p.y < y + h; })) return far;
      return 20000;
    };
    /** Furniture between one and nine metres away and within 35 degrees of where one looks. */
    const seen = ({ at, towards }: Stand, room: string) => plan.items.filter(item => {
      const [x, y, w, h] = furnitureBounds(item), p = { x: x + w / 2, y: y + h / 2 }, off = Math.hypot(p.x - at.x, p.y - at.y);
      const angle = Math.atan2(p.y - at.y, p.x - at.x) - Math.atan2(towards.y - at.y, towards.x - at.x);
      return !liesFlat(item) && floor.room(p) === room && off > 900 && off < 9000 && Math.cos(angle) > Math.cos(35 * Math.PI / 180);
    }).length;
    for (const { id } of plan.rooms) {
      const stand = floor.spot(id) ?? assert.fail(id);
      assert.ok(depth(stand) > 1000, `${name} ${id} sees ${depth(stand)} mm`);
      assert.ok(seen(stand, id) > 0, `${name} ${id} shows no furniture`);
      assert.ok((stand.height ?? 1600) < 1600 && (stand.height ?? 0) > 1000, `${name} ${id} looks at ${stand.height}`);
    }
    // A selected wall lies between rooms, so it does not decide where to start.
    for (const selected of ["", ...plan.walls.map(({ id }) => id)]) {
      const start = floor.start(selected) ?? assert.fail();
      assert.ok(depth(start) > 2000, `${name} starts ${depth(start)} mm from a wall`);
      assert.deepEqual(start, floor.start(""));
    }
  }
});

test("a walk starts in the selected room, beside the selected object, or else inside the front door", () => {
  for (const [plan, door, hall] of [[willowPlan, "entry", "hall"], [banyanPlan, "front-door", "foyer"]] as const) {
    const floor = prepare(plan), view = analyze(plan), cut = view.cuts.get(door) as Box, middle = { x: cut[0] + cut[2] / 2, y: cut[1] + cut[3] / 2 };
    for (const nothing of ["", "gone"]) {
      const { at, towards } = floor.start(nothing) ?? assert.fail();
      assert.equal(floor.room(at), hall);
      assert.ok(Math.hypot(at.x - middle.x, at.y - middle.y) < 1500, `${at.x}, ${at.y}`);
      assert.ok(Math.hypot(towards.x - middle.x, towards.y - middle.y) > Math.hypot(at.x - middle.x, at.y - middle.y), "it looks into the home");
    }
    for (const { id } of plan.rooms) assert.equal(floor.room((floor.start(id) ?? assert.fail()).at), id);
    for (const item of plan.items) {
      const start = floor.start(item.id) ?? assert.fail(), [x, y, w, h] = furnitureBounds(item);
      assert.equal(floor.room(start.at), floor.room({ x: x + w / 2, y: y + h / 2 }), item.id);
      assert.ok(Math.hypot(Math.max(x - start.at.x, 0, start.at.x - x - w), Math.max(y - start.at.y, 0, start.at.y - y - h)) < 1900, `${item.id} is close`);
      assert.ok(start.instead === undefined);
    }
    for (const { id } of [...plan.walls, ...plan.openings]) assert.ok(floor.room((floor.start(id) ?? assert.fail()).at), id);
  }
});

/** What is wrong with the place and the first look of a stand: it has to be in its room and look into it, with nothing right ahead, and more than half of the picture has to show the home and not something near. */
function fault(plan: Plan, floor: ReturnType<typeof prepare>, { at, towards }: Stand, id: string) {
  const angle = Math.atan2(towards.y - at.y, towards.x - at.x), room = floor.room(at), boxes = solidBoxes(plan);
  if (!room || (id && room !== id)) return "is somewhere else";
  /** How far it is in a direction to a wall, a door leaf or what stands there, or to the space beside it. */
  const free = (way: number, beside = 0) => Math.min(...boxes.map(([x, y, w, h]) => {
    let enter = 0, leave = Infinity;
    for (const [from, by, low, high] of [[at.x, Math.cos(way), x - beside, x + w + beside], [at.y, Math.sin(way), y - beside, y + h + beside]] as const) {
      const one = (low - from) / by, other = (high - from) / by;
      enter = Math.max(enter, Math.min(one, other));
      leave = Math.min(leave, Math.max(one, other));
    }
    return enter < leave ? enter : Infinity;
  }));
  // The middle does not look exactly along an axis, where a line could slip between two parts of a wall.
  const ahead = free(angle + 1e-5, 40), picture = Array.from({ length: 41 }, (_, i) => free(angle + (i / 40 - 0.5) * 1.24 + 1e-5));
  if (ahead < 1000) return `looks at something ${Math.round(ahead)} mm away`;
  if (floor.room({ x: at.x + Math.cos(angle) * 1000, y: at.y + Math.sin(angle) * 1000 }) !== room) return "looks out of the room";
  if (picture.filter(far => far < 600).length > 20) return "has something near in most of the picture";
  return picture.filter(far => far === Infinity).length > 20 ? "shows mostly what is outside" : "";
}

test("in a small home that someone draws, a walk and every room start inside and look into the room", () => {
  const bare = pair(), wrong: string[] = [];
  let homes = 0;
  const check = (walls: Plan["walls"], openings: readonly Opening[], about: string) => {
    const plan = { ...bare, walls, openings, rooms: [], items: [] }, floor = prepare(plan);
    homes++;
    for (const id of ["", ...analyze(plan).faces.map((_, i) => `face:${i}`)]) {
      const stand = (id ? floor.spot(id) : floor.start("")) ?? assert.fail(), found = fault(plan, floor, stand, id);
      if (found) wrong.push(`${id || "start"} ${found}: ${about}: ${stand.at.x}, ${stand.at.y} to ${stand.towards.x}, ${stand.towards.y}`);
    }
  };
  for (const w of [2000, 2500, 3000, 4500, 5000]) for (const h of [2000, 2500, 3000, 4500]) for (const side of ["north", "south", "west", "east"]) for (const split of [false, true]) {
    // A wall across the longer side makes two rooms of it, with a door between them.
    const across = w >= h, half = (across ? w : h) / 2, level = side === "north" || side === "south", run = level ? w : h;
    if (split && half < 1500) continue;
    const inner = across ? wall("inner", half, 0, half, h) : wall("inner", 0, half, w, half), between: Opening = { id: "between", kind: "door", host: "inner", offset: (across ? h : w) / 2 - 450, width: 900, swing: "negative", hinge: "min" };
    const walls = [wall("north", 0, 0, w, 0), wall("south", 0, h, w, h), wall("west", 0, 0, 0, h), wall("east", w, 0, w, h), ...split ? [inner] : []];
    // In the middle of the wall, or of its first half when the inner wall ends there.
    const centre = split && level === across ? run / 4 : run / 2, ways: Opening[] = [{ id: "way", kind: "passage", host: side, offset: centre - 450, width: 900 }];
    if (centre < 600) continue;
    for (const swing of ["negative", "positive"] as const) for (const hinge of ["min", "max"] as const) for (const offset of [centre - 450, centre]) if (offset + 900 < 2 * centre - 100) ways.push({ id: "way", kind: "door", host: side, offset, width: 900, swing, hinge });
    for (const way of ways) check(walls, [way, ...split ? [between] : []], `${w} x ${h}${split ? " in two" : ""}, ${way.kind} ${side} at ${way.offset} ${way.swing} ${way.hinge}`);
  }
  // A hall along one side with two rooms behind it, and a front door anywhere in it, also in a corner behind the open door of a room.
  for (const deep of [1100, 1200, 1400, 1800]) for (const front of [510, 1500, 3000, 4500, 5490]) for (const swing of ["negative", "positive"] as const) for (const hinge of ["min", "max"] as const) for (const turned of [false, true]) for (const mirrored of [false, true]) {
    const y = (value: number) => mirrored ? 4700 - value : value, turn = (id: string, x0: number, y0: number, x1: number, y1: number) => ({ ...turned ? wall(id, y0, x0, y1, x1) : wall(id, x0, y0, x1, y1), thickness: 100 });
    const walls = [turn("front", 0, y(0), 6000, y(0)), turn("back", 0, y(4700), 6000, y(4700)), turn("one", 0, 0, 0, 4700), turn("other", 6000, 0, 6000, 4700), turn("long", 0, y(deep), 6000, y(deep)), turn("short", 3000, Math.min(y(deep), y(4700)), 3000, Math.max(y(deep), y(4700)))];
    const door = (id: string, host: string, centre: number): Opening => ({ id, kind: "door", host, offset: centre - 450, width: 900, swing, hinge });
    check(walls, [door("way", "front", front), door("left", "long", 1500), door("right", "long", 4500)], `hall of ${deep}, front door at ${front}, ${swing} ${hinge}${turned ? ", turned" : ""}${mirrored ? ", mirrored" : ""}`);
  }
  // Three small rooms, where the open front door is the furthest thing to look at from one of them.
  for (const kind of ["door", "passage"] as const) {
    const walls = [wall("north", 0, 0, 3600, 0), wall("south", 0, 3000, 3600, 3000), wall("west", 0, 0, 0, 3000), wall("east", 3600, 0, 3600, 3000), wall("long", 1800, 0, 1800, 3000), wall("short", 1800, 1500, 3600, 1500)].map(each => ({ ...each, thickness: 100 }));
    const between = (id: string, offset: number): Opening => ({ id, kind: "door", host: "long", offset, width: 900 });
    check(walls, [{ id: "way", kind, host: "south", offset: 2640, width: 900 }, between("first", 300), between("second", 1800)], `three small rooms, ${kind}`);
  }
  assert.ok(homes > 700, `${homes}`);
  assert.deepEqual(wrong.slice(0, 6), [], `${wrong.length} faults in ${homes} homes`);
});

test("with a door or window selected a walk starts in a room that it belongs to, also next to where its wall ends", () => {
  const bare = pair(), wrong: string[] = [];
  // Two rooms side by side and a third one beyond the wall where the wall between them ends, once lying and once standing.
  for (const turned of [false, true]) for (const host of ["short", "north", "south", "west", "long"]) for (let offset = 150; offset < (host === "short" ? 1900 : 1450); offset += 100) for (const kind of ["door", "window", "passage"] as const) {
    const opening: Opening = { id: "way", kind, host, offset, width: 900, ...kind === "door" ? { swing: "negative", hinge: "min" } as const : {} };
    const turn = (id: string, x0: number, y0: number, x1: number, y1: number) => turned ? wall(id, y0, x0, y1, x1) : wall(id, x0, y0, x1, y1);
    const walls = [turn("north", 0, 0, 6000, 0), turn("south", 0, 5000, 6000, 5000), turn("west", 0, 0, 0, 5000), turn("east", 6000, 0, 6000, 5000), turn("long", 3000, 0, 3000, 5000), turn("short", 0, 2500, 3000, 2500)];
    const plan = { ...bare, walls, openings: [opening], rooms: [], items: [] }, floor = prepare(plan), cut = analyze(plan).cuts.get("way") as Box, middle = { x: cut[0] + cut[2] / 2, y: cut[1] + cut[3] / 2 };
    const level = (host === "short" || host === "north" || host === "south") !== turned, sides = [-1, 1].map(side => floor.room({ x: middle.x + (level ? 0 : side * 200), y: middle.y + (level ? side * 200 : 0) }));
    const { at } = floor.start("way") ?? assert.fail();
    if (!sides.includes(floor.room(at)) || !floor.room(at)) wrong.push(`${kind} in ${turned ? "turned " : ""}${host} at ${offset}: ${at.x}, ${at.y} is in ${floor.room(at)} and not in ${sides}`);
  }
  assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} starts in another room`);
});

test("without a way outside a walk starts in the largest room, and a selected room that is full gives way", () => {
  const plan = pair();
  const uneven = prepare({ ...plan, walls: [...plan.walls.slice(0, 4), wall("middle", 3000, 0, 3000, 4000)] });
  assert.equal(uneven.room(uneven.start("")?.at ?? assert.fail()), "right");
  const crowded = prepare(pair([], [piece("bed", [4100, 100, 3800, 3800])])), start = crowded.start("right");
  assert.equal(crowded.room(start?.at as Point), "left");
  assert.equal(start?.instead, true);
  assert.equal(prepare({ ...plan, walls: [], rooms: [] }).start(""), undefined, "nothing to walk in");
});

test("a place is a room, a doorway between two or outside", () => {
  const { room } = prepare(willowPlan);
  assert.equal(room({ x: 1500, y: 2820 }), "bedroom-1");
  assert.equal(room({ x: -100, y: 4000 }), undefined, "in the front door");
  assert.equal(room({ x: -1500, y: 4000 }), "");
  const plan = pair();
  assert.equal(prepare({ ...plan, rooms: [] }).room({ x: 2000, y: 2000 }), "face:0");
});

test("only the heights that furniture has anyway decide what is in the way", () => {
  // Lights above a head let people pass. A pendant hangs lower and expects a table below it.
  for (const kind of ["bed", "fridge", "wall-cabinet", "round-rug", "rug", "plant", "ceiling-light", "chandelier", "bar-pendants", "mirror-light", "pendant", "wall-light", "table-lamp"] as FurnitureKind[]) {
    const item = { ...piece(kind, around(2000, 2000, 600)), id: "one" }, { free } = prepare({ ...pair(), items: [item] });
    assert.equal(free({ x: 2000, y: 2000 }), liesFlat(item) || furnitureHeights(item)[0] >= BODY_MM.head, kind);
  }
});

test("someone set down on the plan stands right there, or at the nearest free place of the same room", () => {
  const table = piece("coffee-table", [1500, 1500, 1000, 1000]), floor = prepare(pair([between], [table]));
  assert.deepEqual(floor.drop({ x: 3000, y: 3000 }, 0)?.at, { x: 3000, y: 3000 }, "a free place");
  const beside = floor.drop({ x: 2400, y: 2000 }, 0)?.at ?? assert.fail();
  assert.ok(floor.free(beside) && Math.abs(beside.x - 2500 - HALF) < 1 && beside.y === 2000, `${beside.x}, ${beside.y}`);
  for (const [x, room] of [[3890, "left"], [4110, "right"]] as const) assert.equal(floor.room(floor.drop({ x, y: 500 }, 0)?.at ?? assert.fail()), room, "at the foot of a wall one stays on that side");
  assert.ok(floor.room(floor.drop({ x: 4000, y: 500 }, 0)?.at ?? assert.fail()), "on a wall inside the home");
  assert.ok(floor.room(floor.drop({ x: 20, y: 2000 }, 0)?.at ?? assert.fail()), "on an outside wall one stays inside");
  for (const p of [{ x: -200, y: 2000 }, { x: 9000, y: 2000 }, { x: 2000, y: -5000 }]) assert.equal(floor.drop(p, 0), undefined, "outside");
  assert.equal(prepare({ ...pair(), walls: [], rooms: [] }).drop({ x: 0, y: 0 }, 0), undefined, "no home");
});

test("someone set down keeps looking the same way where that is open, and into the room where it is not", () => {
  const floor = prepare(pair()), EAST = 0, WEST = Math.PI;
  assert.equal(floor.drop({ x: 1000, y: 2000 }, EAST)?.towards, undefined, "three metres to look");
  const { at, towards } = floor.drop({ x: 3500, y: 2000 }, EAST) ?? assert.fail();
  assert.ok(towards && towards.x < at.x, "a wall right ahead turns the view");
  assert.equal(floor.drop({ x: 3500, y: 2000 }, WEST)?.towards, undefined);
  // The front door of Willow is open, but what is behind it is not the home.
  const home = prepare(willowPlan), door = home.start("") ?? assert.fail(), out = home.drop(door.at, WEST) ?? assert.fail();
  assert.ok(out.towards && out.towards.x > out.at.x, "not out of the front door");
});

test("where furniture cuts a room in two, a walk stands in the part that leads on", () => {
  // Each of these moves closes off a part of a room, which is often its largest.
  for (const [id, dx, dy] of [["item-37", 250, -950], ["item-0", 500, 0], ["item-0", 900, 300], ["item-1", 900, 300], ["item-2", -250, 950], ["item-16", -500, 0], ["item-17", 0, 500], ["item-18", -250, 950], ["item-26", -900, -300]] as const) {
    const items = willowPlan.items.map(item => item.id === id ? { ...item, footprint: [item.footprint[0] + dx, item.footprint[1] + dy, item.footprint[2], item.footprint[3]] as const } : item);
    const floor = prepare({ ...willowPlan, items }), door = floor.start("")?.at ?? assert.fail(), leads = (from: Point) => floor.route(from, door)?.end === "there";
    let shut = 0;
    for (const { id: room } of willowPlan.rooms) {
      const places: Point[] = [];
      for (let x = 130; x < 11300; x += 600) for (let y = 130; y < 7700; y += 600) if (floor.room({ x, y }) === room && floor.free({ x, y })) places.push({ x, y });
      const closed = places.filter(p => !leads(p));
      // The bench in the hall can shut the whole bath in.
      if (closed.length === places.length) continue;
      shut += closed.length;
      assert.ok(leads(floor.spot(room)?.at ?? assert.fail()), `${id}: a walk from ${room}`);
      for (const p of closed) {
        const found = floor.drop(p, 0)?.at ?? assert.fail();
        assert.ok(leads(found) && floor.room(found) === room, `${id}: a click at ${p.x}, ${p.y} in ${room}`);
      }
    }
    assert.ok(shut, `${id} closes something off`);
  }
});

test("someone beside a window stands where they can walk on", () => {
  // A wide table closes off the strip in front of the window.
  const table = piece("dining-table", [100, 700, 3800, 800]), base = pair([between], [table]), window = { id: "view", host: "home-n", kind: "window", offset: 1500, width: 1000 } as const;
  const floor = prepare({ ...base, openings: [...base.openings, window] }), at = floor.start("view")?.at ?? assert.fail(), centre = floor.spot("right")?.at ?? assert.fail();
  assert.equal(floor.route(at, centre)?.end, "there");
});

test("in both homes everyone set down anywhere has room, stays in the room they chose and sees more than a wall", () => {
  for (const [name, plan] of Object.entries(homes)) {
    const floor = prepare(plan), boxes = solidBoxes(plan), random = dice(5), solid = [...analyze(plan).solids.values()].flat();
    const door = floor.start("")?.at ?? assert.fail(), across = Math.max(...solid.map(([x, , w]) => x + w)), down = Math.max(...solid.map(([, y, , h]) => y + h));
    let placed = 0;
    for (let i = 0; i < 1500; i++) {
      const p = { x: random() * (across + 1000) - 500, y: random() * (down + 1000) - 500 }, yaw = random() * 2 * Math.PI, room = floor.room(p), found = floor.drop(p, yaw);
      if (room) assert.ok(found, `${name} ${room}`);
      if (!found) continue;
      placed++;
      assertFree(boxes, found.at, name);
      assert.ok(floor.room(found.at), `${name} ${p.x}, ${p.y} leads outside`);
      if (room) assert.equal(floor.room(found.at), room);
      // Beside a bed there can be room for a person whom the bed and the open door shut in.
      const leads = (from: Point) => floor.route(from, door)?.end === "there";
      assert.ok(leads(found.at), `${name} ${p.x}, ${p.y} leads to a place without a way out`);
      if (floor.free(p) && room && leads(p)) assert.deepEqual(found.at, p);
      const way = found.towards ? Math.atan2(found.towards.y - found.at.y, found.towards.x - found.at.x) : yaw, walls = solid;
      for (let far = 0; far < 600; far += 50) {
        const q = { x: found.at.x + Math.cos(way) * far, y: found.at.y + Math.sin(way) * far };
        assert.ok(!walls.some(([x, y, w, h]) => q.x > x && q.x < x + w && q.y > y && q.y < y + h), `${name} ${p.x}, ${p.y} looks at a wall ${far} mm away`);
      }
    }
    assert.ok(placed > 800, `${placed}`);
  }
});

test("a walk that begins at a tall object stands where nothing taller than the eyes hides it", () => {
  // Banyan's tall cabinet stands beside the fridge, and the place on that side shows only the fridge.
  const floor = prepare(banyanPlan), box = (id: string) => furnitureBounds(banyanPlan.items.find(item => item.id === id) ?? assert.fail()), [x, , , ] = box("banyan-31"), fridge = box("banyan-30");
  const { at, towards } = floor.start("banyan-31") ?? assert.fail();
  assert.ok(at.x < x && at.y > fridge[1] + fridge[3], `${at.x}, ${at.y}`);
  assert.equal(towards.y, at.y, "straight at its doors");
});
