import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Box3, Layers, Raycaster, Vector3 } from "three";
import { banyanPlan } from "../fixtures/banyan.ts";
import { willowPlan } from "../fixtures/willow.ts";
import { duplicateFurniture } from "../packages/plan/copy.ts";
import { analyze } from "../packages/plan/engine.ts";
import { blocksDoors, FURNITURE_KINDS, furnitureBounds, furnitureClashes, furnitureHeights, hangsFromCeiling, pendantsAlong, restingHeight } from "../packages/plan/furniture.ts";
import type { Box, FurnitureKind, Item, Plan } from "../packages/plan/model.ts";
import { BODY_MM, walkable } from "../packages/plan/walk.ts";
import { furnitureCatalog, furnitureSymbol } from "../studio/furnishings/catalog.ts";
import { bestMatch, searchFurniture } from "../studio/furnishings/search.ts";
import { leftBehind } from "../studio/plan/against.ts";
import { draw } from "../studio/plan/drawing.ts";
import { itemName } from "../studio/plan/names.ts";
import { BuildingModel, FULL } from "../studio/scene/building.ts";
import { bulbsIn } from "../studio/scene/lamps.ts";
import { shapeOf } from "../studio/scene/marks.ts";
import { furnitureModel } from "../studio/scene/models/index.ts";

type Turn = 0 | 90 | 180 | 270;
const TURNS: readonly Turn[] = [0, 90, 180, 270];
const NEW: readonly FurnitureKind[] = ["ceiling-light", "pendant", "bar-pendants", "chandelier", "wall-light", "mirror-light", "table-lamp"];
const CEILING: readonly FurnitureKind[] = ["ceiling-light", "pendant", "bar-pendants", "chandelier", "ceiling-fan"];
const item = (id: string, kind: FurnitureKind, footprint: Box, rotation: Turn = 0): Item => ({ id, kind, footprint, rotation });
const plan = (...items: Item[]): Plan => ({ revision: 0, level: { id: "level", elevation: 0 }, walls: [], openings: [], rooms: [], items, furnished: true });
const lamp = (x: number, y: number, id = "lamp", size = 260) => item(id, "table-lamp", [x - size / 2, y - size / 2, size, size]);
/** The IDs of the items that something is in the way of. */
const clashing = (each: Plan) => each.items.filter(one => furnitureClashes(each, one).length).map(({ id }) => id);
function show<Result>(each: Plan, look: (model: BuildingModel) => Result): Result {
  const model = new BuildingModel();
  model.update(each);
  try { return look(model); } finally { model.dispose(); }
}
const objectOf = (model: BuildingModel, id: string) => model.building?.group.children.find(child => child.userData.id === id) ?? assert.fail(id);
const drawn = (model: BuildingModel, id: string) => objectOf(model, id).children.every(child => child.layers.test(new Layers()));

describe("bulbs", () => {
  const SIZES: Partial<Record<FurnitureKind, readonly (readonly [number, number])[]>> = {
    "ceiling-light": [[400, 400], [200, 200], [900, 600]], pendant: [[500, 500], [250, 250], [1100, 700]], "bar-pendants": [[1400, 240], [700, 180], [3000, 300], [1000, 120]],
    chandelier: [[900, 800], [500, 500], [1800, 900]], "wall-light": [[160, 140], [100, 90], [400, 200]], "mirror-light": [[600, 90], [300, 60], [1600, 140]],
    "table-lamp": [[260, 260], [150, 150], [450, 300]], "floor-lamp": [[400, 400], [200, 200], [320, 600]], nightstand: [[450, 400], [420, 400], [700, 500]], "side-table": [[450, 450], [430, 430], [700, 600]],
  };
  test("lie inside a glowing part of their model, at several sizes", () => {
    for (const kind of FURNITURE_KINDS) {
      const sizes = SIZES[kind] ?? [[600, 600]];
      for (const [w, d] of sizes) {
        const shades = furnitureModel(kind, w, d).filter(part => part.finish === "shade").map(({ geometry }) => geometry.boundingBox as Box3), bulbs = bulbsIn(kind, w, d);
        assert.equal(bulbs.length > 0, shades.length > 0, `${kind}: what glows gives light, and nothing else does`);
        assert.ok(bulbs.length <= 4);
        for (const { x, y, z, radius, power } of bulbs) {
          assert.ok(shades.some(box => box.containsPoint(new Vector3(x / 1000, y / 1000, z / 1000))), `${kind} ${w}x${d}: ${x}, ${y}, ${z}`);
          assert.ok(radius > 0 && radius <= Math.max(w, d) / 2 && power > 0, `${kind} ${w}x${d}`);
        }
      }
    }
  });

  test("of bar pendants hang in their bells, each in its own", () => {
    for (const w of [700, 1400, 3000]) {
      const shade = furnitureModel("bar-pendants", w, 240).find(part => part.finish === "shade")?.geometry.getAttribute("position"), size = Math.min(240, w / pendantsAlong(w).length * 0.8);
      assert.ok(shade);
      const xs = Array.from({ length: shade.count }, (_, i) => shade.getX(i) * 1000), bulbs = bulbsIn("bar-pendants", w, 240);
      for (const { x } of bulbs) assert.ok(xs.filter(at => Math.abs(at - x) <= size / 2 + 2).length === xs.length / bulbs.length, `${w}: a bell around ${x}`);
    }
  });
});

test("a longer rail has more pendants, from two to four, in the plan and in 3D", () => {
  for (const [w, n] of [[300, 2], [900, 2], [1400, 3], [1900, 4], [5000, 4]] as const) {
    assert.equal(pendantsAlong(w).length, n, `${w}`);
    assert.equal(bulbsIn("bar-pendants", w, 240).length, n);
    assert.equal(furnitureSymbol("bar-pendants", w, 240).split("stroke-dasharray").length - 1, n, "one dashed ring for each");
    assert.ok(pendantsAlong(w).every(x => Math.abs(x) < w / 2) && Math.abs(pendantsAlong(w).reduce((sum, x) => sum + x, 0)) < 1e-6);
  }
});

describe("heights", () => {
  test("lights and fans at the ceiling hang over furniture and collide with each other", () => {
    for (const kind of CEILING) for (const other of FURNITURE_KINDS) {
      const clash = clashing(plan(item("light", kind, [0, 0, 900, 900]), item("other", other, [100, 100, 700, 700]))).length > 0;
      const [low] = furnitureHeights(item("", kind, [0, 0, 1, 1])), [, high] = furnitureHeights(item("", other, [0, 0, 1, 1]));
      assert.equal(clash, CEILING.includes(other) || high > low, `${kind} over ${other}`);
    }
    for (const other of ["bed", "dining-table", "sofa", "island", "wardrobe", "fridge", "tall-cabinet", "shower"] as const)
      for (const light of ["ceiling-light", "chandelier"] as const) assert.deepEqual(clashing(plan(item("a", light, [0, 0, 900, 900]), item("b", other, [0, 0, 900, 900]))), [], `${light} over ${other}`);
    assert.deepEqual(clashing(plan(item("a", "mirror-light", [0, 0, 600, 90]), item("b", "vanity", [0, 0, 550, 950]))), [], "above a washbasin");
  });

  test("ceiling lights, fans and chandeliers stop neither doors nor people, and only a pendant and a wall light are as low as a head", () => {
    for (const kind of ["ceiling-light", "ceiling-fan", "chandelier"] as const) assert.equal(blocksDoors(item("", kind, [0, 0, 1, 1])), false, kind);
    const low = NEW.filter(kind => kind !== "table-lamp" && furnitureHeights(item("", kind, [0, 0, 1, 1]))[0] < BODY_MM.head);
    assert.deepEqual(low, ["pendant", "wall-light"]);
  });

  test("a walk that starts at a light above a head looks up at it, and at nothing else", () => {
    const view = analyze(banyanPlan), walk = walkable(banyanPlan, view);
    for (const each of banyanPlan.items) {
      const [low, high] = furnitureHeights(each), { id } = each, [x, y, w, h] = furnitureBounds(each), stand = walk.start(id);
      assert.ok(stand, id);
      // In a small room there is only a place right under the light, where people look ahead.
      const under = Math.max(Math.abs(stand.at.x - x - w / 2), Math.abs(stand.at.y - y - h / 2)) < BODY_MM.width;
      if (low >= BODY_MM.head && !under) assert.equal(stand.height, (low + high) / 2, id);
      else assert.ok((stand.height ?? 0) <= BODY_MM.eye, id);
    }
  });

  test("a chandelier's copy goes to any side, and a wall light's copy stays on its wall", () => {
    const beside = (kind: FurnitureKind) => {
      const own = item("own", kind, [0, 0, 400, 400]), all = plan(own, ...[[400, 0], [-400, 0]].map(([x = 0, y = 0], i) => item(`${i}`, kind, [x, y, 400, 400])));
      return duplicateFurniture(all, own, "copy", analyze(all)).footprint;
    };
    assert.deepEqual(beside("chandelier"), [0, 400, 400, 400]);
    assert.equal(beside("wall-light")[1], 0);
  });
});

describe("a table lamp", () => {
  const CARRIERS = [["desk", 1400, 700], ["dining-table", 1340, 1800], ["coffee-table", 900, 900], ["console", 1100, 330], ["chest-of-drawers", 1000, 480], ["counter", 1200, 600], ["sink-counter", 2300, 600], ["hob-counter", 1600, 600], ["island", 1700, 750], ["tv-unit", 1800, 420]] as const;
  /** From the middle of its carrier, where nothing fixed is in the way. */
  const FREE: Partial<Record<FurnitureKind, number>> = { "tv-unit": -750, "sink-counter": 700, "hob-counter": 600 };

  test("stands on the real top of what is under it, at every turn, without a warning", () => {
    for (const [kind, w, h] of CARRIERS) for (const turn of TURNS) {
      const angle = turn * Math.PI / 180, off = FREE[kind] ?? 0, x = w / 2 + Math.round(Math.cos(angle)) * off, y = h / 2 + Math.round(Math.sin(angle)) * off;
      const all = plan(item("top", kind, [0, 0, w, h], turn), lamp(x, y)), label = `${kind} turned ${turn}`;
      assert.deepEqual(clashing(all), [], label);
      show(all, model => {
        const box = new Box3().setFromObject(objectOf(model, "lamp")), foot = box.min.y * 1000;
        const hits = new Raycaster(new Vector3(x / 1000, 3, y / 1000), new Vector3(0, -1, 0)).intersectObject(objectOf(model, "top"), true);
        const top = (hits[0]?.point.y ?? 0) * 1000;
        assert.ok(foot - top > 0 && foot - top < 3, `${label}: foot at ${foot}, top at ${top}`);
      });
    }
  });

  test("stands on the floor with nothing under it, and says so where only a part of its foot has room", () => {
    assert.equal(restingHeight(plan(), lamp(0, 0)), 0);
    const desk = item("desk", "desk", [0, 0, 1400, 700]), at = (x: number, y: number) => { const all = plan(desk, lamp(x, y)); return [restingHeight(all, all.items[1] as Item), clashing(all).length]; };
    assert.deepEqual(at(700, 70), [730, 0], "its shade may reach over the edge");
    assert.deepEqual(at(700, 40), [0, 2], "its foot may not");
    assert.deepEqual(at(700, -200), [0, 0], "beside the desk");
    // The corner of the box around a round table is not a part of the table.
    const round = plan(item("table", "coffee-table", [0, 0, 900, 900]), lamp(90, 90));
    assert.deepEqual([restingHeight(round, round.items[1] as Item), clashing(round).length], [0, 2]);
  });

  test("stands across the joint of two counters, also beside a sink", () => {
    for (const next of ["counter", "sink-counter"] as const) {
      const all = plan(item("a", "counter", [0, 0, 1000, 600]), item("b", next, [1000, 0, 2300, 600]), lamp(1000, 300));
      assert.equal(restingHeight(all, all.items[2] as Item), 895);
      assert.deepEqual(clashing(all), [], next);
    }
    const uneven = plan(item("a", "counter", [0, 0, 1000, 600]), item("b", "desk", [1000, 0, 1400, 600]), lamp(1000, 300));
    assert.equal(clashing(uneven).length, 3, "not across tops of two heights");
  });

  test("keeps clear of a television, a sink, a hob and the lamp that a nightstand has already", () => {
    for (const [kind, w, h] of [["tv-unit", 1800, 420], ["sink-counter", 1600, 600], ["hob-counter", 1600, 600], ["nightstand", 450, 400], ["side-table", 450, 450], ["vanity", 550, 950], ["bed", 1600, 2000]] as const)
      assert.deepEqual(clashing(plan(item("top", kind, [0, 0, w, h]), lamp(w / 2, h / 2))), ["top", "lamp"], kind);
  });

  test("overlaps another lamp in the same place, on a table and on the floor, but not one beside it", () => {
    const desk = item("desk", "desk", [0, 0, 1400, 700]);
    assert.deepEqual(clashing(plan(desk, lamp(500, 350, "a"), lamp(600, 350, "b"))), ["a", "b"]);
    assert.deepEqual(clashing(plan(lamp(0, 0, "a"), lamp(100, 0, "b"))), ["a", "b"]);
    assert.deepEqual(clashing(plan(desk, lamp(500, 350, "a"), lamp(800, 350, "b"))), []);
    // The chair goes under the desk, however near the lamp stands to the edge.
    assert.deepEqual(clashing(plan(desk, item("chair", "office-chair", [400, 500, 690, 660]), lamp(700, 600))), []);
    assert.deepEqual(clashing(plan(item("island", "island", [0, 0, 1700, 750]), item("over", "bar-pendants", [150, 255, 1400, 240]), lamp(850, 375))), [], "under pendants");
  });

  test("takes the place of what lies on a console or a chest of drawers, and gives it back", () => {
    for (const [kind, w, h, lying] of [["console", 1100, 330, ["clay", "sage", "leaf", "soil"]], ["chest-of-drawers", 1000, 480, ["clay", "sage"]]] as const) {
      const chest = item("top", kind, [0, 0, w, h]), model = new BuildingModel();
      const finishes = () => objectOf(model, "top").children.map(child => (child as unknown as { material: { name: string } }).material.name);
      model.update(plan(chest, lamp(3000, 0)));
      const before = finishes();
      assert.ok(lying.every(finish => before.includes(finish)), kind);
      model.update({ ...plan(chest, lamp(w / 2, h / 2)), revision: 1 });
      assert.deepEqual(finishes(), before.filter(finish => !(lying as readonly string[]).includes(finish)));
      model.update({ ...plan(chest, lamp(3000, 0)), revision: 2 });
      assert.deepEqual(finishes(), before);
      model.dispose();
    }
  });

  test("moves up and down with its table and is drawn above it", () => {
    const table = item("table", "coffee-table", [0, 0, 900, 900]), model = new BuildingModel();
    model.update(plan(lamp(450, 450), table));
    assert.equal(objectOf(model, "lamp").position.y, 0.4);
    model.update({ ...plan(lamp(450, 450), { ...table, footprint: [2000, 0, 900, 900] }), revision: 1 });
    assert.equal(objectOf(model, "lamp").position.y, 0, "the table went away");
    model.dispose();
    const all = plan(lamp(450, 450), table), view = analyze(all), lines = draw(all, view, view, "").lines.join("");
    assert.ok(lines.indexOf('data-id="table"') < lines.indexOf('data-id="lamp"'));
  });
});

describe("lights at the ceiling in 3D", () => {
  const table = item("table", "coffee-table", [1000, 1000, 900, 900]);
  const over = (kind: FurnitureKind) => plan(table, item("light", kind, [1000, 1050, 900, 800]));
  const down = () => new Raycaster(new Vector3(1.45, 5, 1.45), new Vector3(0, -1, 0));

  test("are hidden from above, for eyes and for rays, until they are chosen", () => {
    for (const kind of CEILING) show(over(kind), model => {
      const met = () => { const [hit] = down().intersectObject(model.root, true); return hit && model.pick(hit)?.id; };
      /** The triangles that `Furnishings` really draws. */
      const triangles = () => { const index = model.furnishings.meshes[0]?.geometry.getIndex()?.array ?? []; let sum = 0; for (let i = 0; i < index.length; i += 3) if (index[i] !== index[i + 1]) sum++; return sum; };
      const without = triangles();
      assert.deepEqual([drawn(model, "light"), met()], [false, "table"], kind);
      assert.equal(model.choose("table"), false, "choosing something else changes nothing");
      assert.equal(model.choose("light"), true);
      assert.deepEqual([drawn(model, "light"), met()], [true, "light"], kind);
      assert.ok(triangles() > without);
      model.lower([500, 500, 500, 500]);
      assert.ok(drawn(model, "light"), "also while walls are lowered");
      assert.equal(model.choose(""), true);
      assert.deepEqual([drawn(model, "light"), triangles()], [false, without]);
    });
  });

  test("show to someone inside, and go again with them", () => {
    for (const kind of CEILING) show(over(kind), model => {
      model.lower(FULL);
      assert.ok(!drawn(model, "light"), "high walls alone do not show them");
      model.enter(true);
      assert.ok(drawn(model, "light"));
      model.update({ ...over(kind), revision: 1, items: [table, item("light", kind, [1100, 1050, 900, 800])] });
      model.update({ ...over(kind), revision: 2, items: [table] });
      model.update({ ...over(kind), revision: 3 });
      assert.ok(drawn(model, "light"), "after changes too");
      model.enter(false);
      assert.ok(!drawn(model, "light"));
    });
  });

  test("show while they overlap, and stay chosen through a move", () => {
    show(plan(item("a", "pendant", [0, 0, 500, 500]), item("b", "ceiling-light", [200, 0, 400, 400])), model => {
      assert.ok(drawn(model, "a") && drawn(model, "b"));
      model.update({ ...plan(item("a", "pendant", [0, 0, 500, 500]), item("b", "ceiling-light", [900, 0, 400, 400])), revision: 1 });
      assert.ok(!drawn(model, "a") && !drawn(model, "b"));
      model.choose("b");
      model.update({ ...plan(item("a", "pendant", [0, 0, 500, 500]), item("b", "ceiling-light", [950, 0, 400, 400])), revision: 2 });
      assert.ok(!drawn(model, "a") && drawn(model, "b"));
    });
  });

  test("leave their outline on the floor while hidden, and get a box at the ceiling while chosen", () => {
    show(over("chandelier"), model => {
      const heights = () => { const lines = model.building && shapeOf(model.building, "light")?.lines; assert.ok(lines); return Math.max(...lines.filter((_, i) => i % 3 === 1)); };
      assert.equal(heights(), 0);
      model.choose("light");
      assert.ok(heights() > 2.6);
    });
  });

  test("wall and mirror lights come and go with their wall instead", () => {
    const home: Plan = { ...willowPlan, items: [item("wall", "wall-light", [2000, 7460, 160, 140], 180), item("mirror", "mirror-light", [3000, 7510, 600, 90], 180)] };
    show(home, model => {
      assert.ok(drawn(model, "wall") && drawn(model, "mirror"));
      model.lower([2700, 2700, 500, 2700]);
      assert.ok(!drawn(model, "wall") && !drawn(model, "mirror"));
      model.lower([500, 2700, 2700, 2700]);
      assert.ok(drawn(model, "wall") && drawn(model, "mirror"));
    });
  });
});

describe("lights in the plan", () => {
  test("a click beside the middle of a chandelier reaches the table under it", () => {
    const all = plan(item("light", "chandelier", [0, 50, 900, 800]), item("table", "coffee-table", [0, 0, 900, 900])), view = analyze(all), lines = draw(all, view, view, "").lines;
    const caught = (id: string) => { const [, x, y, w, h] = lines.find(line => line.includes(`data-id="${id}"`))?.match(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="transparent"/) ?? []; return [x, y, w, h].map(Number); };
    assert.deepEqual(caught("table"), [-450, -450, 900, 900]);
    const [x = 0, y = 0, w = 0, h = 0] = caught("light");
    assert.ok(Math.abs(x + w / 2) < 1e-6 && Math.abs(y + h / 2) < 1e-6, "its middle");
    assert.ok(w >= 500 && w <= 640 && h >= 500 && h <= 640, `${w} by ${h}`);
    assert.ok(lines.findIndex(line => line.includes('data-id="table"')) < lines.findIndex(line => line.includes('data-id="light"')));
  });

  test("everything that hangs is dashed and lets what stands below show", () => {
    for (const { kind, symbol } of furnitureCatalog().filter(({ group }) => group === "Lighting")) {
      const hangs = furnitureHeights(item("", kind, [0, 0, 1, 1]))[0] > 0;
      assert.equal(symbol.includes("stroke-dasharray") && symbol.includes("fill-opacity"), hangs, kind);
    }
  });

  test("wall and mirror lights and appliances are missed by a wall that moves away behind them", () => {
    const wall = (y: number) => ({ id: "w", start: { x: 0, y }, end: { x: 4000, y }, thickness: 100 });
    for (const kind of ["wall-light", "mirror-light", "air-conditioner", "tv", "water-heater"] as const) {
      const [before, after] = [0, -500].map(y => { const each = { ...plan(item("light", kind, [1000, 50, 400, 100])), walls: [wall(y)] }; return { plan: each, view: analyze(each) }; });
      assert.ok(before && after);
      assert.deepEqual(leftBehind(before, after).map(({ id }) => id), ["light"], kind);
    }
  });

  test("are found by the words people use", () => {
    const all = furnitureCatalog(), ids = (query: string) => searchFurniture(all, query).map(({ id }) => id), lights = all.filter(({ group }) => group === "Lighting").map(({ id }) => id);
    assert.equal(lights.length, 8);
    for (const query of ["light", "bulb", "lamp", "lighting"]) assert.ok(lights.every(id => ids(query).includes(id)), query);
    assert.deepEqual(ids("bathroom light").toSorted(), ["ceiling-light", "mirror-light"]);
    for (const [query, id] of [["sconce", "wall-light"], ["island light", "bar-pendants"], ["desk lamp", "table-lamp"], ["pendant", "pendant"], ["chandelier", "chandelier"], ["floor lamp", "floor-lamp"]] as const)
      assert.equal(bestMatch(searchFurniture(all, query), query)?.id, id, query);
    assert.equal(itemName(plan(item("a", "pendant", [0, 0, 1, 1])), item("a", "pendant", [0, 0, 1, 1])), "Pendant lamp", "the list and the messages use one name");
  });
});

test("the example homes have a light in every bathroom, over each island and dining table, and nothing in the way", () => {
  for (const home of [willowPlan, banyanPlan]) {
    const view = analyze(home);
    assert.deepEqual(draw(home, view, view, "").warnings, []);
    const inRoom = (each: Item) => { const [x, y, w, h] = furnitureBounds(each), cx = x + w / 2, cy = y + h / 2; return view.faces.find(({ outline }) => outline.reduce((inside, p, i) => { const q = outline[(i + 1) % outline.length] ?? p; return p.y > cy !== q.y > cy && cx < p.x + (q.x - p.x) * (cy - p.y) / (q.y - p.y) ? !inside : inside; }, false))?.room?.id; };
    const lit = new Set(home.items.filter(({ kind, footprint: [, , w, d] }) => bulbsIn(kind, w, d).length).map(inRoom));
    assert.deepEqual(home.rooms.filter(({ id }) => !lit.has(id)).map(({ name }) => name), [], "rooms without any light");
    const over = (kind: FurnitureKind, light: FurnitureKind) => home.items.filter(each => each.kind === kind).every(each => {
      const [x, y, w, h] = furnitureBounds(each);
      return home.items.some(other => { const [u, v, a, b] = furnitureBounds(other); return other.kind === light && u >= x && v >= y && u + a <= x + w && v + b <= y + h; });
    });
    assert.ok(over("island", "bar-pendants") && over("dining-table", "pendant"));
    assert.ok(home.items.some(hangsFromCeiling));
  }
  // What was there before the lights kept its ID.
  assert.equal(willowPlan.items.find(({ id }) => id === "item-44")?.kind, "plant");
  assert.ok(willowPlan.items.slice(0, 45).every(({ kind }) => !NEW.includes(kind as FurnitureKind)));
  assert.equal(banyanPlan.items.findIndex(({ kind }) => NEW.includes(kind as FurnitureKind)), banyanPlan.items.findLastIndex(({ kind }) => !NEW.includes(kind as FurnitureKind) && kind !== "mirror") + 1);
  for (const { items } of [willowPlan, banyanPlan]) assert.ok(items.findIndex(({ kind }) => kind === "mirror") > items.findLastIndex(({ kind }) => kind !== "mirror"));
});
