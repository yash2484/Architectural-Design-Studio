import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { addRoom, RoomError } from "../packages/plan/add-room.ts";
import { analyze, applyEdit, applyProposal, type Edit } from "../packages/plan/engine.ts";
import { axis, bounds, contains } from "../packages/plan/geometry.ts";
import type { Item, Opening, Plan, Point, Wall } from "../packages/plan/model.ts";
import { explain } from "../studio/plan/messages.ts";

const empty: Plan = { revision: 0, level: { id: "ground", elevation: 0 }, walls: [], openings: [], rooms: [], items: [], furnished: true };
const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 200): Wall => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
const ids = () => { let n = 0; return () => `new-${++n}`; };
const room = { id: "fresh", name: "Fresh" };
const add = (plan: Plan, x: number, y: number, u: number, v: number) => addRoom(plan, { x, y }, { x: u, y: v }, { wall: ids(), room });
const face = (plan: Plan, id = "fresh") => analyze(plan).faces.find(one => one.room?.id === id) ?? assert.fail(`no floor for ${id}`);
const size = (outline: readonly Point[]) => { const { minX, minY, maxX, maxY } = bounds(outline); return { width: maxX - minX, depth: maxY - minY }; };
const code = (run: () => unknown) => { try { run(); } catch (e) { return e instanceof RoomError ? e.code : String(e); } return "works"; };
/** One room of 5 by 4 m between wall centres. */
const box = applyProposal(empty, [wall("n", 0, 0, 5000, 0), wall("e", 5000, 0, 5000, 4000), wall("s", 5000, 4000, 0, 4000), wall("w", 0, 4000, 0, 0)]
  .map((one): Edit => ({ type: "createWall", wall: one })).concat({ type: "assignRoom", room: { id: "old", name: "Old", anchor: { x: 2500, y: 2000 } } }), 0);
const made = (plan: Plan, before: Plan) => plan.walls.filter(({ id }) => !before.walls.some(old => old.id === id));

describe("drawing a room", () => {
  test("on empty ground it gets four outside walls and its name, in one step", () => {
    const { plan, inside } = add(empty, 0, 0, 4000, 3000);
    assert.equal(plan.revision, 1);
    assert.deepEqual([plan.walls.length, inside, size(face(plan).outline)], [4, { width: 3800, depth: 2800 }, { width: 3800, depth: 2800 }]);
    assert.deepEqual(add(empty, 4000, 3000, 0, 0).plan, plan, "from any corner");
  });

  test("beside a home it shares the whole wall between them", () => {
    const { plan } = add(box, 5000, 0, 8000, 4000);
    assert.deepEqual(made(plan, box).map(axis).map(({ horizontal, at, min, max }) => [horizontal, at, min, max]), [[true, 0, 5000, 8000], [false, 8000, 0, 4000], [true, 4000, 5000, 8000]]);
  });

  test("a side that lies on a wall in part gets only the rest, as thick as the outside wall it continues", () => {
    const thick = { ...box, walls: box.walls.map(one => ({ ...one, thickness: 300 })) }, { plan } = add(thick, 5000, 1000, 8000, 6000), fresh = made(plan, thick);
    assert.ok(fresh.some(one => { const r = axis(one); return !r.horizontal && r.at === 5000 && r.min === 4000 && r.max === 6000 && one.thickness === 300; }), JSON.stringify(fresh));
    assert.equal(fresh.length, 4);
  });

  test("a side can span several walls and the gap between them", () => {
    const pair = applyProposal(box, [wall("n2", 7000, 0, 9000, 0), wall("e2", 9000, 0, 9000, 4000), wall("s2", 9000, 4000, 7000, 4000), wall("w2", 7000, 4000, 7000, 0)].map((one): Edit => ({ type: "createWall", wall: one })), 1);
    const { plan } = add(pair, 0, 4000, 9000, 7000), top = made(plan, pair).map(axis).filter(({ horizontal, at }) => horizontal && at === 4000);
    assert.deepEqual(top.map(({ min, max }) => [min, max]), [[5000, 7000]]);
  });

  test("a line that almost lies on a wall lies on it, because two walls cannot stand in each other", () => {
    for (const off of [-150, -60, 40, 150]) assert.deepEqual(add(box, 5000 + off, 0, 8000, 4000).plan, add(box, 5000, 0, 8000, 4000).plan, `${off} mm off`);
  });

  test("inside a room it divides that room with thinner walls, and the rest keeps its name", () => {
    const { plan, inside } = add(box, 0, 0, 1500, 4000), [divider] = made(plan, box);
    assert.equal(made(plan, box).length, 1);
    assert.deepEqual([divider?.thickness, inside], [100, { width: 1350, depth: 3800 }]);
    assert.deepEqual(plan.rooms.map(({ id, name }) => [id, name]), [["old", "Old"], ["fresh", "Fresh"]]);
  });

  test("it can take the place where the name of the old room stood", () => {
    const { plan } = add(box, 0, 0, 3000, 4000), old = plan.rooms.find(({ id }) => id === "old") ?? assert.fail();
    assert.equal(old.name, "Old");
    assert.ok(contains(face(plan, "old").outline, old.anchor));
    assert.ok(old.anchor.x > 3000);
    // A corner of the room leaves an L, and its name still stands on its floor.
    const corner = add(box, 0, 0, 3000, 2500).plan;
    assert.equal(face(corner, "old").outline.length, 6);
  });

  test("a door of the divided room leads to whichever part it stands in", () => {
    const door: Opening = { id: "door", kind: "door", host: "w", offset: 500, width: 900 }, plan = applyEdit(box, { type: "createOpening", opening: door }, 1);
    assert.deepEqual(add(plan, 0, 0, 1500, 4000).plan.openings, [door]);
  });

  test("a space that is already enclosed only gets the name, and one with a name stays as it is", () => {
    const bare = applyEdit(box, { type: "unassignRoom", id: "old" }, 1), { plan } = add(bare, 0, 0, 5000, 4000);
    assert.equal(plan.walls, bare.walls);
    assert.equal(face(plan).room?.name, "Fresh");
    assert.equal(code(() => add(box, 0, 0, 5000, 4000)), "taken");
  });

  test("it says why there is no room for it", () => {
    assert.equal(code(() => add(empty, 0, 0, 400, 3000)), "small");
    assert.equal(code(() => add(box, 2000, 1000, 8000, 3000)), "crossed");
    const told = (plan: Plan, x: number, y: number, u: number, v: number) => { try { add(plan, x, y, u, v); } catch (e) { return explain(plan, e, "room"); } return assert.fail("it works"); };
    assert.match(told(empty, 0, 0, 400, 3000), /^The room is too small\. .*300 mm/);
    assert.match(told(willowPlan, 10000, 1000, 13000, 3000), /^East wall runs through it\. /);
    assert.match(told(box, 1500, 1500, 3000, 3000), /^A room cannot stand on its own inside another one\. /);
    assert.match(told(willowPlan, -100, -100, 3850, 3450), /^Bedroom 1 is there already\. /);
    assert.match(told(willowPlan, 500, 3450, 5000, 4650), /./);
    // Its wall would end in the front door.
    assert.match(told(willowPlan, -3000, 1000, -100, 3900), /^The front door is in the way\. Move the door first, or draw the room somewhere else\.$/);
  });

  test("a locked room is not divided", () => {
    const locked = applyEdit(box, { type: "lock", id: "old", locked: true }, 1);
    assert.throws(() => add(locked, 0, 0, 1500, 4000), /locked/);
  });
});

/** Homes on a grid of 4 by 4 cells, with walls in long runs, doors, windows, names and furniture. */
function homes(count: number, seed: number) {
  const random = () => { seed = seed * 48271 % 2147483647; return seed / 2147483647; };
  const pick = <T>(of: readonly T[]) => of[Math.floor(random() * of.length)] as T, found: Plan[] = [];
  while (found.length < count) {
    const xs = [0], ys = [0];
    for (let i = 0; i < 3; i++) { xs.push((xs.at(-1) ?? 0) + pick([1800, 2450, 3000, 4100])); ys.push((ys.at(-1) ?? 0) + pick([1800, 2350, 3200, 3950])); }
    const cells = xs.slice(1).map(() => ys.slice(1).map(() => random() < 0.65)), on = (i: number, j: number) => cells[i]?.[j] === true;
    const outer = pick([200, 240, 301]), inner = pick([100, 125]), walls: Wall[] = [];
    for (const across of [true, false]) for (let line = 0; line < 4; line++) for (let at = 0; at < 3; at++) {
      const [one, two] = across ? [on(at, line - 1), on(at, line)] : [on(line - 1, at), on(line, at)];
      if (!one && !two) continue;
      const thickness = one && two ? inner : outer, a = across ? xs : ys, b = across ? ys : xs, last = walls.at(-1), from = a[at] as number, to = a[at + 1] as number, still = b[line] as number;
      const p = across ? { x: from, y: still } : { x: still, y: from }, q = across ? { x: to, y: still } : { x: still, y: to };
      if (last && last.thickness === thickness && last.end.x === p.x && last.end.y === p.y && axis(last).horizontal === across) walls[walls.length - 1] = { ...last, end: q };
      else walls.push({ id: `wall-${walls.length}`, start: p, end: q, thickness });
    }
    let plan: Plan = { ...empty, walls };
    try { analyze(plan); } catch { continue; }
    if (!analyze(plan).faces.length) continue;
    for (const { outline } of analyze(plan).faces) {
      const { minX, minY, maxX, maxY } = bounds(outline), anchor = { x: Math.round((minX + maxX) / 2) + 210, y: Math.round((minY + maxY) / 2) - 130 };
      if (random() < 0.7 && contains(outline, anchor)) plan = { ...plan, rooms: [...plan.rooms, { id: `room-${plan.rooms.length}`, name: `Room ${plan.rooms.length}`, anchor, ...(random() < 0.5 ? { floor: "stone" as const } : {}) }] };
      if (random() < 0.6) plan = { ...plan, items: [...plan.items, { id: `item-${plan.items.length}`, kind: "plant", footprint: [Math.round(minX) + 300, Math.round(minY) + 300, 400, 400] } as Item] };
    }
    for (const one of walls) {
      if (random() < 0.5) continue;
      const next: Plan = { ...plan, openings: [...plan.openings, { id: `gap-${plan.openings.length}`, host: one.id, kind: pick(["door", "window", "passage"] as const), offset: pick([400, 700, 1000]), width: pick([800, 900]) }] };
      try { analyze(next); plan = next; } catch { /* It does not fit there. */ }
    }
    found.push(plan);
  }
  return { found, random, pick };
}

test("in any home a drawn room is as large inside as it was shown, shares the walls that are there and changes nothing else", () => {
  const { found, random, pick } = homes(150, 11), refused = new Map<string, number>();
  let drawn = 0, shared = 0, partly = 0, divided = 0;
  for (const plan of [...found, willowPlan, banyanPlan]) {
    const before = analyze(plan), all = plan.walls.map(axis);
    const xs = [...new Set(all.filter(r => !r.horizontal).map(r => r.at))], ys = [...new Set(all.filter(r => r.horizontal).map(r => r.at))];
    const near = (of: number[]) => { const at = pick(of), way = random(); return way < 0.6 ? at : way < 0.75 ? at + Math.round(random() * 300 - 150) : Math.round((at + random() * 6000 - 3000) / 50) * 50; };
    for (let i = 0; i < 40; i++) {
      const [x, y, u, v] = [near(xs), near(ys), near(xs), near(ys)], where = `${plan.walls.length} walls, ${x}, ${y} to ${u}, ${v}: ${JSON.stringify(plan.walls)}`;
      let result: ReturnType<typeof add>;
      try { result = add(plan, x, y, u, v); } catch (e) {
        const text = explain(plan, e, "room");
        assert.doesNotMatch(text, /does not work here|undefined|\b(junction|axis|anchor|remap|collinear|face|outline)\b/i, `${text} ${String(e)}`);
        refused.set(text.replace(/^.*? (is|runs|would)/, "… $1").slice(0, 40), (refused.get(text.replace(/^.*? (is|runs|would)/, "… $1").slice(0, 40)) ?? 0) + 1);
        continue;
      }
      drawn++;
      const next = result.plan, after = analyze(next), fresh = made(next, plan), floor = after.faces.find(one => one.room?.id === "fresh") ?? assert.fail(where);
      assert.deepEqual(size(floor.outline), result.inside, where);
      assert.deepEqual([next.walls.slice(0, plan.walls.length), next.openings, next.items], [plan.walls, plan.openings, plan.items], where);
      for (const one of fresh) for (const other of next.walls) {
        if (one === other) continue;
        const a = axis(one), b = axis(other);
        assert.ok(a.horizontal !== b.horizontal || a.at !== b.at || a.min >= b.max || a.max <= b.min, `doubled ${where}`);
        // Where the new wall goes on in line with an outside wall, there is no step.
        if (a.horizontal === b.horizontal && a.at === b.at && (a.min === b.max || a.max === b.min) && plan.walls.includes(other)) {
          // Every wall of these homes is an outside wall or an inside wall over its whole length. Where another wall meets it there is no floor either.
          const outside = [.23, .37, .61, .83].every(part => [1, -1].some(side => !before.faces.some(({ outline }) =>
            contains(outline, { [a.along]: b.min + (b.max - b.min) * part, [a.across]: a.at + side * (other.thickness / 2 + 1) } as unknown as Point))));
          if (outside) assert.equal(one.thickness, other.thickness, `a step ${where}`);
        }
      }
      // Every room is still there under its name, and only the one that was divided has another floor.
      for (const old of plan.rooms) {
        const now = next.rooms.find(({ id }) => id === old.id) ?? assert.fail(where);
        assert.deepEqual({ ...now, anchor: 0 }, { ...old, anchor: 0 });
        const was = before.faces.find(one => one.room?.id === old.id), is = after.faces.find(one => one.room?.id === old.id);
        if (was && contains(was.outline, { x: floor.outline.reduce((sum, p) => sum + p.x, 0) / floor.outline.length, y: floor.outline.reduce((sum, p) => sum + p.y, 0) / floor.outline.length })) divided++;
        else { assert.deepEqual(is?.outline, was?.outline, where); assert.deepEqual(now, old); }
      }
      if (fresh.length < 4) shared++;
      if (fresh.length > 0 && floor.outline.length && fresh.some(one => plan.walls.some(other => { const a = axis(one), b = axis(other); return a.horizontal === b.horizontal && a.at === b.at && (a.min === b.max || a.max === b.min); }))) partly++;
    }
  }
  assert.ok(drawn > 800 && shared > 400 && partly > 200 && divided > 60, JSON.stringify({ drawn, shared, partly, divided, refused: [...refused] }));
});
