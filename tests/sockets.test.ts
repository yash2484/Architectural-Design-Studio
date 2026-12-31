import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import type { Answer, Brief } from "../packages/layout/brief.ts";
import { suggest } from "../packages/layout/index.ts";
import { foundIn, isLamp, itemsIn, openWishes, plugFor, suggestPlates, USUAL_MM, usesOf, WISHES, type Wish } from "../packages/layout/sockets.ts";
import { analyze, applyProposal, type Edit } from "../packages/plan/engine.ts";
import { furnitureBounds, furnitureKind } from "../packages/plan/furniture.ts";
import type { Plan, Plate } from "../packages/plan/model.ts";
import { plateFace, plateProblems, plateSpot, roomAt } from "../packages/plan/plates.ts";
import { startFrom } from "../studio/projects/starts.ts";

const ids = () => { let i = 0; return (kind: string) => `${kind}-new-${++i}`; };
const change = (plan: Plan, edits: readonly Edit[]) => edits.length ? applyProposal(plan, edits, plan.revision) : plan;
const wired = (plan: Plan, wishes: readonly Wish[] = WISHES) => change(plan, suggestPlates(plan, wishes, ids()));
const willow = wired(willowPlan), banyan = wired(banyanPlan);
const roomOf = (plan: Plan, plate: Plate) => roomAt(analyze(plan), plateSpot(plan, plate));
const switched = (plan: Plan) => new Set((plan.plates ?? []).flatMap(({ modules }) => modules.flatMap(({ runs = [] }) => runs)));

/** What has to be right in every home, whatever its rooms and furniture are. */
function sound(plan: Plan) {
  const view = analyze(plan), plates = plan.plates ?? [];
  assert.deepEqual(plateProblems(plan, view).map(problem => `${problem.kind} ${"item" in problem ? problem.item.kind : problem.plate.id}`), []);
  // No two plates in one place.
  const placed = plates.map(plate => ({ plate, spot: plateSpot(plan, plate), size: plateFace(plate) }));
  for (const a of placed) for (const b of placed) if (a !== b && a.spot.nx === b.spot.nx && a.spot.ny === b.spot.ny && Math.hypot(a.spot.x - b.spot.x, a.spot.y - b.spot.y) < (a.size.width + b.size.width) / 2) assert.ok(Math.abs(a.plate.height - b.plate.height) >= (a.size.height + b.size.height) / 2, `${a.plate.id} on ${b.plate.id}`);
  // Everything that hangs from a ceiling or on a wall has a switch, and whoever comes into a room finds one.
  const on = switched(plan);
  for (const item of plan.items) if (["ceiling-light", "pendant", "bar-pendants", "chandelier", "wall-light", "mirror-light", "ceiling-fan", "water-heater"].includes(furnitureKind(item) ?? "")) assert.ok(on.has(item.id), `no switch for ${item.id} ${item.kind}`);
  assert.ok(plates.every(({ suggested }) => suggested));
}

describe("the suggestion", () => {
  for (const [name, plan] of [["Willow", willow], ["Banyan", banyan]] as const) test(`leaves nothing to check in ${name}`, () => sound(plan));
  test("brings what was wished for and nothing else", () => {
    const count = (plan: Plan, kind: string) => plan.items.filter(item => item.kind === kind).length;
    assert.deepEqual(["air-conditioner", "ceiling-fan", "tv", "water-heater"].map(kind => count(willow, kind)), [3, 3, 1, 1]);
    assert.equal(wired(willowPlan, []).items, willowPlan.items);
    assert.deepEqual(["air-conditioner", "ceiling-fan", "tv", "water-heater"].map(kind => count(wired(willowPlan, ["bedroom-ac"]), kind)), [2, 0, 0, 0]);
    assert.ok(!wired(willowPlan, []).plates?.some(({ modules }) => modules.some(({ kind }) => kind === "network")));
    sound(wired(willowPlan, []));
  });
  test("hangs the TV opposite the sofa, and no cold air over a head", () => {
    const tv = willow.items.find(({ kind }) => kind === "tv") ?? assert.fail(), sofa = willow.items.find(({ kind }) => kind === "sofa") ?? assert.fail(), [x, y, w] = furnitureBounds(tv), [sx, sy, sw] = furnitureBounds(sofa);
    assert.ok(y < sy && Math.abs(x + w / 2 - sx - sw / 2) < 100);
    for (const plan of [willow, banyan]) for (const face of analyze(plan).faces) {
      const items = itemsIn(plan, face), bed = items.find(({ kind }) => kind === "bed"), cooler = items.find(({ kind }) => kind === "air-conditioner");
      if (!bed || !cooler) continue;
      const [bx, by, bw, bh] = furnitureBounds(bed), [ax, ay, aw, ah] = furnitureBounds(cooler);
      assert.ok(ax >= bx + bw || ax + aw <= bx || ay >= by + bh || ay + ah <= by, `above the bed of ${face.room?.name}`);
    }
  });
  test("puts the switches of a bathroom outside of it, with its water heater", () => {
    const heater = willow.items.find(({ kind }) => kind === "water-heater") ?? assert.fail(), board = willow.plates?.find(({ modules }) => modules.some(({ runs }) => runs?.includes(heater.id))) ?? assert.fail();
    assert.equal(roomOf(willow, board)?.room?.name, "Entry");
    const bath = willow.plates?.filter(plate => roomOf(willow, plate)?.room?.name === "Bath") ?? [];
    assert.ok(bath.length && !bath.some(({ modules }) => modules.some(({ kind }) => kind === "switch")));
  });
  test("has both sides of a bed with a lamp to switch from it", () => {
    const lamps = willow.items.filter(({ kind }) => kind === "nightstand"), on = switched(willow);
    assert.ok(lamps.length > 1 && lamps.every(({ id }) => on.has(id)));
    assert.ok((willow.plates?.filter(({ height }) => height === USUAL_MM.bedside).length ?? 0) >= 4);
  });
  test("is the same every time, and a second one replaces the first", () => {
    assert.deepEqual(suggestPlates(willowPlan, WISHES, ids()), suggestPlates(willowPlan, WISHES, ids()));
    let next = 0;
    const again = change(willow, suggestPlates(willow, WISHES, kind => `${kind}-again-${++next}`)), bare = ({ plates = [] }: Plan) => plates.map(({ id: _, ...plate }) => plate);
    assert.deepEqual(bare(again), bare(willow));
    assert.equal(again.items, willow.items);
  });
  test("keeps what somebody placed, and counts it", () => {
    const { suggested: _, ...own } = willow.plates?.find(({ modules }) => modules.some(({ kind }) => kind === "network") && modules.length === 2) ?? assert.fail();
    const mine = change(willowPlan, [{ type: "createPlate", plate: { ...own, id: "mine" } }]);
    assert.ok(!openWishes(mine, analyze(mine)).includes("wifi"));
    const after = wired(mine);
    assert.deepEqual(after.plates?.find(({ id }) => id === "mine"), { ...own, id: "mine" });
    assert.equal(after.plates?.filter(({ modules, height }) => height === USUAL_MM.wifi && modules.some(({ kind }) => kind === "network")).length, 1);
  });
});

test("only wishes that make sense are open", () => {
  const open = (plan: Plan) => openWishes(plan, analyze(plan));
  assert.deepEqual(open(willowPlan), WISHES);
  assert.deepEqual(open(willow), ["wifi"], "all others are there now");
  assert.deepEqual(open(startFrom("blank").plan), []);
});

test("a room is what its furniture says, or its name", () => {
  const uses = (plan: Plan) => Object.fromEntries(analyze(plan).faces.map(face => [face.room?.name, [...usesOf(plan, face)].sort()]));
  assert.deepEqual(uses(willowPlan), { "Bedroom 1": ["bedroom"], "Bedroom 2": ["bedroom"], Bath: ["bath"], Entry: ["hall"], Living: ["kitchen", "living"] });
  assert.deepEqual(uses({ ...willowPlan, items: [] }), { "Bedroom 1": ["bedroom"], "Bedroom 2": ["bedroom"], Bath: ["bath"], Entry: ["hall"], Living: ["living"] });
  assert.ok(foundIn(willowPlan).some(({ kind, count }) => kind === "fridge" && count === 1));
  assert.ok(willowPlan.items.some(isLamp));
});

test("homes of the layout search get sound suggestions", () => {
  const home = (width: number, depth: number, bedrooms: 2 | 3, kitchen: Brief["kitchen"], entry: Brief["entry"], more: Partial<Brief> = {}): Brief => ({ version: 1, width, depth, bedrooms, bathrooms: 1, kitchen, entry, ...more });
  let homes = 0;
  for (const brief of [home(10600, 8600, 2, "separate", "south"), home(8400, 7600, 2, "open", "west"), home(11400, 7250, 3, "open", "west", { neighbours: ["north", "east"] }), home(9950, 8550, 3, "separate", "south", { neighbours: ["north", "south"] })]) {
    const answer = suggest(brief) as Extract<Answer, { kind: "options" }>;
    for (const { plan } of answer.options.slice(0, 2)) { homes++; try { sound(wired(plan)); } catch (error) { throw new Error(`${brief.width} × ${brief.depth}, home ${homes}: ${error}`); } }
  }
  assert.ok(homes >= 6);
});

test("odd homes get what fits, or nothing", () => {
  const blank = startFrom("blank").plan;
  assert.deepEqual(suggestPlates(blank, WISHES, ids()), []);
  // Nothing but walls, rooms without names, and furniture without a kind.
  for (const plan of [{ ...willowPlan, items: [] }, { ...willowPlan, openings: [] }, { ...willowPlan, rooms: [] }, { ...willowPlan, walls: willowPlan.walls.slice(0, 1), openings: [], rooms: [] }, { ...banyanPlan, items: banyanPlan.items.map(({ id, footprint }) => ({ id, footprint })) }] as Plan[]) {
    const made = wired(plan);
    assert.deepEqual(plateProblems(made, analyze(made)).filter(({ kind }) => kind !== "unfed"), []);
  }
});

test("one machine gets a socket of its own", () => {
  const without = change(willow, (willow.plates ?? []).filter(plate => plate.modules.some(({ kind }) => kind === "power")).map(({ id }): Edit => ({ type: "deletePlate", id }))), problems = plateProblems(without, analyze(without));
  assert.deepEqual(problems.map(({ kind }) => kind), problems.map(() => "unfed"));
  assert.ok(problems.length >= 6);
  for (const problem of problems) {
    if (problem.kind !== "unfed") continue;
    const made = change(without, plugFor(without, problem.item, ids()));
    assert.equal(plateProblems(made, analyze(made)).length, problems.length - 1, problem.item.kind);
    assert.ok(!made.plates?.at(-1)?.suggested);
  }
});
