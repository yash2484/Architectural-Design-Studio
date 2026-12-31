import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { willowPlan } from "../fixtures/willow.ts";
import { suggestPlates, WISHES } from "../packages/layout/sockets.ts";
import { analyze, applyProposal, type Edit } from "../packages/plan/engine.ts";
import type { Plan, Plate } from "../packages/plan/model.ts";
import { plateProblems, plateSpot } from "../packages/plan/plates.ts";
import { caption } from "../studio/plan/inspector.ts";
import { roomNames } from "../studio/plan/names.ts";
import { changeBetween, removed, summary } from "../studio/plan/messages.ts";
import { marks } from "../studio/sockets/marks.ts";
import { boardFor, byRoom, details, foundText, overview, problemText } from "../studio/sockets/panel.ts";
import { drawWall, elevation, layWall } from "../studio/sockets/wall.ts";
import { about, roomSwitches, switchText } from "../studio/sockets/words.ts";

const ids = () => { let i = 0; return (kind: string) => `${kind}-new-${++i}`; };
const change = (plan: Plan, ...edits: readonly Edit[]) => applyProposal(plan, edits, plan.revision);
const state = (plan: Plan) => ({ plan, view: analyze(plan) });
const wired = state(change(willowPlan, ...suggestPlates(willowPlan, WISHES, ids())));
const put = (plate: Partial<Plate>, plan: Plan = willowPlan) => state(change(plan, { type: "createPlate", plate: { id: "p", host: "north", side: "positive", offset: 3000, height: 300, modules: [{ kind: "socket" }], ...plate } }));
const nothing = { wishes: new Set(WISHES), missed: [], open: new Set<string>() };

describe("the wall seen straight on", () => {
  test("whoever stands before a wall has its right end at the right, on all four sides of a room", () => {
    const seen = new Set<string>();
    for (const plate of wired.plan.plates ?? []) {
      const { x, y, nx, ny } = plateSpot(wired.plan, plate), wall = elevation(wired.plan, wired.view, plate);
      assert.ok(wall, plate.id);
      const here = wall.at({ x, y }), step = 100;
      // Turned towards the wall, the right hand points a quarter turn clockwise from the view, with y pointing down.
      assert.equal(wall.at({ x: x + ny * step, y: y - nx * step }) - here, step, plate.id);
      assert.equal(Math.round(wall.along(here)), nx ? y : x, `${plate.id} comes back to where it is`);
      assert.ok(here >= 0 && here <= wall.length);
      assert.deepEqual(wall.plates.find(one => one.plate === plate)?.at, here);
      seen.add(`${nx} ${ny}`);
    }
    assert.equal(seen.size, 4);
  });

  test("a wall shows its own openings and what stands at it, and nothing of the room behind", () => {
    const tv = wired.plan.plates?.find(plate => about(wired.plan, wired.view, plate).title === "TV") as Plate, wall = elevation(wired.plan, wired.view, tv);
    assert.ok(wall);
    assert.equal(wall.room.room?.name, "Living");
    assert.deepEqual(wall.openings.map(({ kind }) => kind), ["passage"]);
    assert.deepEqual(wall.items.map(({ item }) => item.kind).sort(), ["fridge", "tv"]);
    assert.ok(wall.items.find(({ item }) => item.kind === "tv")?.front, "the TV has its back to this wall");
    assert.ok(!wall.items.find(({ item }) => item.kind === "fridge")?.front, "the fridge is seen from its side");
  });

  test("the picture holds the whole wall at every size, and names the height and the nearest corner or door", () => {
    const { plan, view } = put({ height: 1200 }), wall = elevation(plan, view, plan.plates?.[0] as Plate);
    assert.ok(wall);
    for (const [w, h] of [[918, 290], [390, 240], [500, 160]] as const) {
      const { viewBox, pixel } = layWall(wall, w, h), [x = 0, y = 0, wide = 0, high = 0] = viewBox.split(" ").map(Number);
      assert.ok(x < 0 && x + wide > wall.length && y < -2700 && y + high > 0, `${w} × ${h}`);
      assert.match(drawWall(plan, view, wall, "p", [], pixel), />1200 mm<.*mm from the corner</s);
    }
  });

  test("a plate that is on no wall of a room has no picture", () => {
    const { plan, view } = put({ side: "negative" });
    assert.equal(elevation(plan, view, plan.plates?.[0] as Plate), undefined);
  });
});

describe("marks and the panel", () => {
  test("each plate has one mark, the selected one comes last with a line to each of its lamps, and a covered one is marked", () => {
    const board = wired.plan.plates?.find(({ modules }) => modules.filter(({ runs }) => runs).length > 1) as Plate, runs = new Set(board.modules.flatMap(({ runs = [] }) => runs));
    const all = marks(wired.plan, wired.view, board.id, []), wires = all.filter(part => part.includes('class="wire"'));
    assert.equal(wires.length, runs.size);
    assert.equal(all.length - wires.length, wired.plan.plates?.length);
    assert.match(all.at(-1) ?? "", new RegExp(`class="mark board here" data-id="${board.id}"`));
    const hidden = put({ host: "bath-wall", side: "negative", offset: 1500 });
    assert.deepEqual(plateProblems(hidden.plan, hidden.view).filter(({ kind }) => kind === "hidden").map(problem => problemText(hidden.plan, hidden.view, problem)), ["Wardrobe hides a socket in Bedroom 2"]);
    assert.match(marks(hidden.plan, hidden.view, "", plateProblems(hidden.plan, hidden.view))[0] ?? "", /class="mark other wrong"/);
  });

  test("names cannot bring markup into the plan or the panel", () => {
    const evil = '<img src=x onerror="1">', plan = { ...wired.plan, rooms: wired.plan.rooms.map(room => ({ ...room, name: `${evil}${room.id}` })) }, view = analyze(plan);
    const text = [...marks(plan, view, "", []), ...overview(plan, view, plateProblems(plan, view), nothing).map(({ html }) => html), ...(plan.plates ?? []).flatMap(plate => details(plan, view, plate, "open").map(({ html }) => html))].join("");
    assert.doesNotMatch(text, /<img/);
  });

  test("an empty home asks for a room first, a new one offers a suggestion, and one with plates lists them all by room", () => {
    const empty = state({ ...willowPlan, walls: [], openings: [], rooms: [], items: [] });
    assert.deepEqual(overview(empty.plan, empty.view, [], nothing).map(({ part }) => part), ["empty"]);
    const fresh = state(willowPlan);
    assert.deepEqual(overview(fresh.plan, fresh.view, [], nothing).map(({ part }) => part), ["suggest", "place"]);
    assert.equal(foundText(willowPlan), "Hob and oven, washing machine, fridge, 2 beds, sofa and 12 lamps");
    assert.deepEqual(overview(wired.plan, wired.view, [], nothing).map(({ part }) => part), ["rooms", "place", "again"]);
    const { rooms, lost } = byRoom(wired.plan, wired.view);
    assert.equal(rooms.flatMap(({ plates }) => plates).length + lost.length, wired.plan.plates?.length);
    assert.match(overview(wired.plan, wired.view, [], { ...nothing, missed: ["tv", "wifi"] })[0]?.html ?? "", /for this: TV opposite the sofa, Wi-Fi router\./);
  });

  test("rooms without a name are counted on their own, as in the list of areas and on paper", () => {
    const some = { ...wired.plan, rooms: wired.plan.rooms.filter(({ name }) => name !== "Bath" && name !== "Living") }, view = analyze(some);
    assert.deepEqual(roomNames(view.faces).filter(name => name.startsWith("Space")), ["Space 1", "Space 2"]);
    assert.deepEqual(byRoom(some, view).rooms.map(({ name }) => name).filter(name => name.startsWith("Space")), ["Space 1", "Space 2"]);
  });

  test("a switchboard that someone places switches the lamps of its own room", () => {
    const { plan, view } = put({ host: "hall-bottom", offset: 5000, side: "positive", height: 1200, modules: [{ kind: "switch" }] }, wired.plan), plate = plan.plates?.find(({ id }) => id === "p") as Plate;
    const modules = boardFor(plan, view, plate), room = view.faces.find(({ room }) => room?.name === "Living");
    assert.ok(room && modules.length > 2);
    assert.equal(modules.at(-1)?.kind, "socket");
    for (const id of modules.flatMap(({ runs = [] }) => runs)) assert.ok(plan.items.some(item => item.id === id));
  });
});

describe("what is told about a change", () => {
  const before = put({}), plate = before.plan.plates?.[0] as Plate, after = (next: Partial<Plate>) => state(change(before.plan, { type: "updatePlate", plate: { ...plate, ...next } }));
  test("one step says what it did, forwards and backwards", () => {
    const from = state(willowPlan);
    assert.equal(changeBetween(from, before), "New socket");
    assert.equal(changeBetween(before, from), "Socket deleted");
    assert.equal(summary(before, after({ height: 450 }), "p"), "Socket, now 450 mm high");
    assert.equal(summary(before, after({ offset: 3100 }), "p"), "Socket, moved");
    assert.equal(changeBetween(before, after({ modules: [{ kind: "socket" }, { kind: "usb" }] })), "Socket, now with socket, USB charger");
    assert.equal(changeBetween(from, wired), "28 switches and sockets placed");
    assert.equal(changeBetween(wired, from), `${(wired.plan.plates?.length ?? 0) + wired.plan.items.length - willowPlan.items.length} things deleted`);
    assert.equal(removed(before.plan, "p"), "Socket deleted · Undo brings it back");
    assert.equal(caption(before.plan, "p"), "Socket · 300 mm high");
  });
});

describe("switches in a walk", () => {
  test("a press is told with what it did", () => {
    const [bath, all] = [["F"], ["J", "K", "L"]].map((_, i) => wired.plan.plates?.flatMap(({ modules }) => modules).filter(({ kind, runs = [] }) => kind === "switch" && (i ? runs.length > 1 : runs.length === 1))[0]?.runs ?? []);
    assert.match(switchText(wired.plan, bath, false), /^[A-Z].* is off$/);
    assert.match(switchText(wired.plan, all, true), /^3 ceiling lights are on$/);
    assert.match(switchText(wired.plan, undefined, true), /turns nothing on yet/);
  });

  test("one key turns all lamps of a room off and then on, and presses only one of two switches for the same lamps", () => {
    const { plan, view } = wired, off = new Set<string>(), runs = (plate: string, module: number) => plan.plates?.find(({ id }) => id === plate)?.modules[module]?.runs ?? [];
    const on = (plate: string, module: number) => runs(plate, module).some(id => !off.has(id));
    const press = (room: string) => {
      const all = roomSwitches(plan, view, room, on);
      for (const { plate, module } of all?.press ?? []) { const was = on(plate, module); for (const id of runs(plate, module)) if (was) off.add(id); else off.delete(id); }
      return all;
    };
    for (const { room } of view.faces) {
      assert.ok(room);
      const first = press(room.id);
      assert.ok(first && !first.on && first.press.length, room.name);
      assert.equal(first.some, ["Living", "Bedroom 2"].includes(room.name), `${room.name}: whether a lamp there has no switch`);
      const lamps = first.press.flatMap(({ plate, module }) => runs(plate, module));
      assert.equal(new Set(lamps).size, lamps.length, `${room.name}: each lamp is switched once`);
      assert.ok(lamps.every(id => off.has(id)));
      const second = press(room.id);
      assert.ok(second?.on);
      assert.equal(off.size, 0, `${room.name} is as it was`);
    }
    // With one lamp off already, the rest goes off too.
    const living = view.faces.find(({ room }) => room?.name === "Living")?.room?.id ?? "", one = roomSwitches(plan, view, living, on)?.press[0];
    assert.ok(one);
    for (const id of runs(one.plate, one.module)) off.add(id);
    assert.equal(press(living)?.on, false);
    assert.equal(roomSwitches(willowPlan, analyze(willowPlan), living, on), undefined);
  });
});
