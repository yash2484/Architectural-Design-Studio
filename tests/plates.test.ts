import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyProposal, type Edit } from "../packages/plan/engine.ts";
import type { Item, Module, Plan, Plate } from "../packages/plan/model.ts";
import { clearSpot, crowdedBy, feeds, hasRoomFor, hiddenBy, MODULE_KINDS, plateFace, plateFits, plateNear, plateProblems, plateSpot, roomAt, slidePlate } from "../packages/plan/plates.ts";

/** Bedroom 1 of Willow runs from 0 to 3,800 mm across and from 0 to 3,400 mm down, with its door at 2,600 to 3,500 mm in the wall below. */
const board: Plate = { id: "board", host: "hall-top", side: "negative", offset: 0, height: 1200, modules: [{ kind: "switch", runs: ["item-45"] }, { kind: "fan" }, { kind: "socket" }] };
const change = (plan: Plan, ...edits: Edit[]) => applyProposal(plan, edits, plan.revision);
const put = (plan: Plan, plate: Plate, along: number) => slidePlate(plan, analyze(plan), plate, along) ?? assert.fail("no room on the wall");
const lamp = willowPlan.items.find(({ kind }) => kind === "ceiling-light") ?? assert.fail();
const lit: Plate = { ...board, modules: [{ kind: "switch", runs: [lamp.id] }, { kind: "fan" }, { kind: "socket" }] };
const placed = put(willowPlan, lit, 2300);
const plan = change(willowPlan, { type: "createPlate", plate: placed });
const only = (plan: Plan) => plan.plates?.[0] ?? assert.fail("no plate");
const spotOf = (plan: Plan) => { const { x, y } = plateSpot(plan, only(plan)); return [x, y]; };

describe("the face of a plate", () => {
  test("has every use once, in order and inside the frame", () => {
    for (const modules of [[{ kind: "switch" }], [{ kind: "switch" }, { kind: "fan" }, { kind: "socket" }, { kind: "usb" }], [{ kind: "tv" }, { kind: "network" }, { kind: "socket" }, { kind: "socket" }, { kind: "power" }]] as Module[][]) {
      const { width, height, cells } = plateFace({ modules });
      assert.deepEqual(cells.map(({ index }) => index), modules.map((_, i) => i));
      for (const { x, y, width: w, height: h } of cells) assert.ok(Math.abs(x) + w / 2 < width / 2 && Math.abs(y) + h / 2 < height / 2);
      for (const a of cells) for (const b of cells) assert.ok(a === b || Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2, "two uses in one place");
    }
  });
  test("takes sixteen places at most", () => {
    const modules: Module[] = Array.from({ length: 16 }, () => ({ kind: "switch" }));
    assert.equal(plateFace({ modules }).cells.length, 16);
    assert.ok(MODULE_KINDS.every(kind => !hasRoomFor({ modules }, kind)));
    assert.ok(hasRoomFor({ modules: modules.slice(1) }, "switch") && !hasRoomFor({ modules: modules.slice(1) }, "fan"));
  });
});

describe("the place of a plate", () => {
  test("is on the face of its wall and belongs to the room in front of it", () => {
    const view = analyze(plan), spot = plateSpot(plan, only(plan));
    assert.deepEqual([spot.x, spot.y, spot.nx, spot.ny], [2300, 3400, 0, -1]);
    assert.equal(roomAt(view, spot)?.room?.name, "Bedroom 1");
    assert.ok(plateFits(plan, view, only(plan)));
  });
  test("never overlaps a door, a window or another wall", () => {
    const view = analyze(willowPlan), half = plateFace(lit).width / 2;
    // Wherever the pointer goes, it stays on free wall. A socket below a window is fine, a switchboard in it is not.
    for (let along = -500; along <= 11500; along += 70) {
      const { x } = plateSpot(willowPlan, put(willowPlan, lit, along));
      for (const [from, to] of [[2600, 3500], [6600, 7500], [8400, 9300], [3800, 3900], [8000, 8100]] as const) assert.ok(x + half <= from || x - half >= to, `${along} gives ${x}`);
    }
    const north: Plate = { ...lit, host: "north", side: "positive" };
    assert.ok(Math.abs(plateSpot(willowPlan, put(willowPlan, north, 1700)).x - 1700) > 1000);
    assert.equal(plateSpot(willowPlan, put(willowPlan, { ...north, height: 300 }, 1700)).x, 1700);
    assert.equal(roomAt(view, plateSpot(willowPlan, put(willowPlan, north, 1700)))?.room?.name, "Bedroom 1");
  });
  test("is on no outside face, and near a point it is in the room of that point", () => {
    const view = analyze(willowPlan);
    assert.equal(slidePlate(willowPlan, view, { ...lit, host: "north", side: "negative" }, 2000), undefined);
    const near = plateNear(willowPlan, view, lit, { x: 3700, y: 2000 }) ?? assert.fail(), spot = plateSpot(willowPlan, near);
    assert.deepEqual([spot.x, spot.y], [3800, 2000]);
    assert.equal(roomAt(view, spot)?.room?.name, "Bedroom 1");
    const over = plateSpot(willowPlan, plateNear(willowPlan, view, lit, { x: 3990, y: 2000 }) ?? assert.fail());
    assert.equal(roomAt(view, over)?.room?.name, "Bedroom 2");
  });
});

describe("the plan", () => {
  test("refuses a plate that makes no sense and says which", () => {
    const wrong = (part: Partial<Record<keyof Plate, unknown>>, why: RegExp) => assert.throws(() => change(plan, { type: "updatePlate", plate: { ...placed, ...part } as Plate }), why);
    wrong({ host: "nowhere" }, /wall/);
    wrong({ side: "left" }, /side/);
    for (const offset of [-1, 1e6, 10.5, Number.NaN]) wrong({ offset }, /position/);
    for (const height of [-1, 2701, 0.5]) wrong({ height }, /height/);
    for (const modules of [[], [{ kind: "laser" }], [{ kind: "toString" }], [null], "switch", Array.from({ length: 17 }, () => ({ kind: "switch" }))]) wrong({ modules }, /modules/);
    for (const runs of [["nobody"], [], [lamp.id, lamp.id], lamp.id]) wrong({ modules: [{ kind: "switch", runs }] }, /switch/);
    wrong({ modules: [{ kind: "socket", runs: [lamp.id] }] }, /switch/);
    wrong({ suggested: false }, /mark/);
    assert.throws(() => change(plan, { type: "createPlate", plate: { ...placed, id: lamp.id } }), /ID/);
    assert.throws(() => change(plan, { type: "updatePlate", plate: { ...placed, id: "other" } }), /Missing plate/);
  });
  test("has no list any more without the last plate", () => {
    assert.ok(!("plates" in change(plan, { type: "deletePlate", id: placed.id })));
    assert.ok(!("plates" in change(willowPlan, { type: "deleteItem", id: lamp.id })));
  });
  test("keeps a plate where it is in the home when its wall grows, shrinks or moves", () => {
    // The hall wall ends at the east wall, and the partition starts at the north one.
    const socket = change(willowPlan, { type: "createPlate", plate: put(willowPlan, { ...lit, host: "partition", side: "positive", height: 300, modules: [{ kind: "socket" }] }, 2000) });
    for (const [home, id, delta, at] of [[plan, "east", 600, [2300, 3400]], [plan, "hall-top", -200, [2300, 3200]], [socket, "north", -40, [3900, 2000]], [socket, "north", 40, [3900, 2000]], [socket, "hall-top", -200, [3900, 2000]]] as const) {
      const moved = change(home, { type: "moveWall", id, delta });
      assert.deepEqual(spotOf(moved), at, `${id} by ${delta}`);
      assert.ok(plateFits(moved, analyze(moved), only(moved)));
    }
    assert.deepEqual(spotOf(change(plan, { type: "setThickness", id: "hall-top", thickness: 200 })), [2300, 3350], "it stays on the face of the wall");
  });
  test("takes the switches beside a door along with it, and leaves sockets alone", () => {
    const slid = (home: Plan, offset: number, width = 900) => spotOf(change(home, { type: "resizeOpening", id: "door-1", offset, width }))[0];
    assert.equal(slid(plan, 2500), 2100);
    assert.equal(slid(plan, 2800), 2400);
    assert.equal(slid(plan, 2700, 800), 2300, "the other side of the door has moved");
    const low = change(willowPlan, { type: "createPlate", plate: { ...placed, height: 300 } });
    assert.equal(slid(low, 2600), 2300);
    const after = put(willowPlan, { ...lit, side: "positive" }, 3700), hall = change(willowPlan, { type: "createPlate", plate: after }), at = spotOf(hall)[0] as number;
    assert.equal(slid(hall, 2600), at - 100);
    assert.equal(slid(hall, 2700, 800), at - 100);
  });
  test("lets a switch forget a deleted lamp, and takes a plate away with its wall", () => {
    const on = change(willowPlan, { type: "createPlate", plate: put(willowPlan, { ...lit, host: "partition", side: "positive" }, 2000) });
    // Two bedrooms cannot become one with both of their names.
    assert.ok(!("plates" in change(on, { type: "unassignRoom", id: on.rooms.find(({ name }) => name === "Bedroom 2")?.id ?? "" }, { type: "deleteWall", id: "partition" })));
    const dark = change(plan, { type: "deleteItem", id: lamp.id });
    assert.deepEqual(only(dark).modules[0], { kind: "switch" });
    assert.equal(only(change(plan, { type: "deleteItem", id: "item-9" })), only(plan), "another item changes nothing");
  });
});

describe("what needs a look", () => {
  const wardrobe = (x: number, y: number): Item => ({ id: "in-front", kind: "wardrobe", footprint: [x, y, 1200, 600], rotation: 180 });
  test("is a plate behind furniture, and not one beside it or above it", () => {
    const hidden = change(plan, { type: "createItem", item: wardrobe(1700, 2800) }), [problem] = plateProblems(hidden, analyze(hidden));
    assert.ok(problem?.kind === "hidden" && problem.item.id === "in-front");
    const beside = change(plan, { type: "createItem", item: wardrobe(900, 2800) });
    assert.equal(hiddenBy(beside, only(beside)), undefined);
    const above = change(hidden, { type: "updatePlate", plate: { ...placed, height: 2400 } });
    assert.equal(hiddenBy(above, only(above)), undefined);
  });
  test("has a clear place nearby, on the same wall if there is one", () => {
    const hidden = change(plan, { type: "createItem", item: wardrobe(1700, 2800) }), view = analyze(hidden), clear = clearSpot(hidden, view, only(hidden)) ?? assert.fail("no clear spot");
    assert.deepEqual([clear.host, clear.side, clear.height, clear.id], [placed.host, placed.side, placed.height, placed.id]);
    assert.equal(hiddenBy(hidden, clear), undefined);
    assert.ok(plateFits(hidden, view, clear));
    // Not on top of another plate that is there already.
    const both = change(hidden, { type: "createPlate", plate: { ...clear, id: "other" } }), next = clearSpot(both, analyze(both), only(both)) ?? assert.fail();
    assert.equal(crowdedBy(both, clear)?.id, "other");
    assert.equal(crowdedBy(both, next), undefined);
    // Along the whole wall there is a wardrobe, so it goes to another wall of the room.
    const full = change(plan, { type: "createItem", item: { ...wardrobe(0, 2800), footprint: [0, 2800, 3800, 600] } }), away = clearSpot(full, analyze(full), only(full)) ?? assert.fail();
    assert.notEqual(away.host, placed.host);
    assert.equal(roomAt(analyze(full), plateSpot(full, away))?.room?.name, "Bedroom 1");
  });
  test("is a plate where a door is now", () => {
    const low = change(willowPlan, { type: "createPlate", plate: { ...placed, height: 300 } }), moved = change(low, { type: "resizeOpening", id: "door-1", offset: 2100, width: 900 });
    assert.deepEqual(spotOf(moved), [2300, 3400]);
    assert.deepEqual(plateProblems(moved, analyze(moved))[0], { kind: "off", plate: only(moved) });
  });
  test("is a machine without a socket, once there is any plate", () => {
    assert.deepEqual(plateProblems(willowPlan, analyze(willowPlan)), []);
    const view = analyze(plan), unfed = plateProblems(plan, view).flatMap(problem => problem.kind === "unfed" ? [problem.item.kind] : []).sort();
    assert.deepEqual(unfed, ["fridge", "hob-counter", "washing-machine"]);
    const fridge = plan.items.find(({ kind }) => kind === "fridge") ?? assert.fail();
    const power: Plate = { id: "power", host: "west", side: "positive", offset: 0, height: 450, modules: [{ kind: "power" }] }, fed = change(plan, { type: "createPlate", plate: put(plan, power, 5050) });
    const plate = fed.plates?.[1] ?? assert.fail();
    assert.ok(feeds(fed, analyze(fed), plate, fridge));
    assert.equal(hiddenBy(fed, plate), undefined, "the plug of a fridge is behind it on purpose");
    assert.ok(!feeds(fed, analyze(fed), { ...plate, modules: [{ kind: "usb" }] }, fridge));
  });
});

test("a damaged list of plates is refused with words for people", () => {
  for (const plates of [{}, "none", 3, null, [null], ["plate"]]) assert.throws(() => analyze({ ...willowPlan, plates } as unknown as Plan), /^Error: Invalid list of switches and sockets$/);
});
