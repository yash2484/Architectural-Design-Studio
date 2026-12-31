import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { banyanPlan } from "../fixtures/banyan.ts";
import { earlierWillow, willowPlan } from "../fixtures/willow.ts";
import { suggestPlates, WISHES } from "../packages/layout/sockets.ts";
import { planDxf } from "../packages/plan/cad.ts";
import { doorGeometry } from "../packages/plan/door.ts";
import { analyze, applyProposal } from "../packages/plan/engine.ts";
import type { Box, Item, Opening, Plan, Plate, Wall } from "../packages/plan/model.ts";
import { numberedPlates } from "../packages/plan/plate-order.ts";

// A small reader of its own, so that the writer is not checked with its own helpers.
interface Entity { readonly type: string; readonly layer: string; readonly dashed: boolean; readonly codes: ReadonlyMap<number, string>; readonly points: (readonly [number, number])[] }
function read(text: string) {
  assert.match(text, /^[\x20-\x7e\r\n]*$/, "plain ASCII");
  assert.doesNotMatch(text, /[^\r]\n|\r[^\n]/, "every line ends in CRLF");
  const lines = text.split("\r\n");
  assert.equal(lines.pop(), "");
  assert.equal(lines.length % 2, 0, "codes and values come in pairs");
  const pairs = lines.flatMap((code, i) => {
    if (i % 2) return [];
    assert.match(code, /^\d+$/);
    return [[Number(code), lines[i + 1] as string] as const];
  });
  assert.deepEqual(pairs.at(-1), [0, "EOF"]);
  const header = (name: string) => {
    const at = pairs.findIndex(([code, value]) => code === 9 && value === name);
    assert.ok(at >= 0, name);
    const end = pairs.findIndex(([code], i) => i > at && (code === 9 || code === 0));
    return pairs.slice(at + 1, end).map(([, value]) => value);
  };
  const layers = pairs.flatMap(([code, value], i) => code === 0 && value === "LAYER" ? [[pairs[i + 1]?.[1], pairs[i + 3]?.[1]] as const] : []);
  const entities: Entity[] = [];
  for (let i = pairs.findIndex(([code, value]) => code === 2 && value === "ENTITIES") + 1; pairs[i]?.[1] !== "ENDSEC";) {
    const type = pairs[i]?.[1] as string, codes = new Map<number, string>();
    for (i++; pairs[i]?.[0] !== 0; i++) codes.set(...(pairs[i] as readonly [number, string]));
    for (const [code, value] of codes) if (code >= 10 && code < 60) assert.ok(Number.isFinite(Number(value)) && !value.includes("e"), `${type} ${code} ${value}`);
    const n = (code: number) => Number(codes.get(code));
    if (type === "VERTEX") entities.at(-1)?.points.push([n(10), n(20)]);
    else if (type !== "SEQEND") {
      const points: Entity["points"] = type === "LINE" ? [[n(10), n(20)], [n(11), n(21)]] : [];
      entities.push({ type, layer: codes.get(8) as string, dashed: codes.get(6) === "DASHED", codes, points });
    }
  }
  const on = (layer: string, type?: string) => entities.filter(one => one.layer === layer && (!type || one.type === type));
  const texts = (layer: string) => on(layer, "TEXT").map(({ codes }) => codes.get(1) as string);
  return { header, layers, entities, on, texts };
}

const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 200): Wall => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
const plan = (walls: Wall[], openings: Opening[] = [], more: Partial<Plan> = {}): Plan =>
  ({ revision: 0, level: { id: "l", elevation: 0 }, walls, openings, rooms: [], items: [], ...more });
const box = [wall("n", 0, 0, 8000, 0), wall("e", 8000, 0, 8000, 5000), wall("s", 8000, 5000, 0, 5000), wall("w", 0, 5000, 0, 0)];
const of = (home: Plan, unit: "mm" | "in" = "mm", name?: (item: Item) => string) => read(planDxf(home, analyze(home), { unit, ...(name && { name }) }));
const num = ({ codes }: Entity, code: number) => Number(codes.get(code));
const near = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${message ?? ""} ${a} is not ${b}`);
const extent = (points: Entity["points"]) => {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
};
const signedArea = (points: Entity["points"]) => points.reduce((sum, [x, y], i) => { const [u, v] = points.at(i - 1) as readonly [number, number]; return sum + (u * y - x * v) / 2; }, 0);

describe("the file", () => {
  test("is an R12 drawing with its unit and a layer with its own colour for each part", () => {
    for (const [unit, code] of [["mm", "4"], ["in", "1"]] as const) {
      const { header, layers } = of(plan(box), unit);
      assert.deepEqual(header("$ACADVER"), ["AC1009"]);
      assert.deepEqual(header("$INSUNITS"), [code]);
      const own = layers.filter(([name]) => name !== "0");
      assert.deepEqual(own.map(([name]) => name), ["WALLS", "DOORS", "WINDOWS", "FURNITURE", "ROOMS", "DIMENSIONS", "NOTES"]);
      assert.equal(new Set(own.map(([, colour]) => colour)).size, own.length);
    }
  });
  test("of an empty plan is still valid and holds the notes only", () => {
    const { entities, texts, header } = of(plan([]));
    assert.ok(entities.every(({ layer }) => layer === "NOTES"));
    assert.ok(texts("NOTES").includes("Concept only - verify dimensions and consult a qualified professional"));
    for (const value of [...header("$EXTMIN"), ...header("$EXTMAX")]) assert.ok(Number.isFinite(Number(value)));
  });
  test("names its unit and scale", () => {
    assert.match(of(plan(box)).texts("NOTES").join("\n"), /millimetres.*1:1/);
    assert.match(of(plan(box), "in").texts("NOTES").join("\n"), /inches.*1:1/);
  });
  test("has everything inside its extents", () => {
    for (const home of [willowPlan, banyanPlan]) {
      const { header, entities } = of(home), [x = 0, y = 0] = header("$EXTMIN").map(Number), [u = 0, v = 0] = header("$EXTMAX").map(Number);
      for (const { points, type, codes } of entities) for (const [a, b] of type === "TEXT" ? [[Number(codes.get(11) ?? codes.get(10)), Number(codes.get(21) ?? codes.get(20))] as const] : points)
        assert.ok(a >= x && a <= u && b >= y && b <= v, `${type} ${a} ${b}`);
    }
  });
});

describe("walls", () => {
  test("a room is one outer and one inner outline, with its lower left corner at 0,0", () => {
    const shapes = of(plan(box)).on("WALLS");
    assert.deepEqual(shapes.map(({ type, codes }) => [type, codes.get(70)]), [["POLYLINE", "1"], ["POLYLINE", "1"]]);
    assert.deepEqual(shapes.map(({ points }) => [extent(points), points.length]), [[[0, 0, 8200, 5200], 4], [[200, 200, 8000, 5000], 4]]);
  });
  test("in inches the same corners are divided by 25.4", () => {
    const [outer] = of(plan(box), "in").on("WALLS");
    extent(outer?.points ?? []).forEach((value, i) => { near(value, [0, 0, 8200, 5200][i] as number / 25.4); });
  });
  test("an L shape and a T junction have no lines inside, and a thick wall of two halves is one", () => {
    const l = [wall("a", 0, 0, 8000, 0), wall("b", 8000, 0, 8000, 3000), wall("c", 8000, 3000, 4000, 3000), wall("d", 4000, 3000, 4000, 6000), wall("e", 4000, 6000, 0, 6000), wall("f", 0, 6000, 0, 0)];
    assert.deepEqual(of(plan(l)).on("WALLS").map(({ points }) => points.length), [6, 6]);
    // Up is up: the notch is at the lower right, so nothing of the home is there.
    const [outer] = of(plan(l)).on("WALLS");
    assert.ok(outer?.points.some(([x, y]) => x === 4200 && y === 0) && !outer.points.some(([x, y]) => x === 8200 && y === 0));
    assert.deepEqual(of(plan([...box, wall("m", 3000, 0, 3000, 5000, 100)])).on("WALLS").map(({ points }) => points.length), [4, 4, 4]);
    // Walls of different thickness meet at the crossing wall, which the engine makes of two halves.
    const stepped = plan([...box, wall("across", 0, 2500, 8000, 2500, 300), wall("up", 3000, 0, 3000, 2500, 100), wall("down", 3000, 2500, 3000, 5000, 200)]);
    assert.equal(of(stepped).on("WALLS").length, 5);
  });
  test("the drawn area is exactly the area of the walls in both example homes", () => {
    for (const home of [willowPlan, banyanPlan, earlierWillow]) {
      // Holes run the other way round, so that they count as negative. The boxes themselves never overlap.
      const drawn = of(home).on("WALLS").reduce((sum, { points }) => sum + signedArea(points), 0);
      const solid = [...analyze(home).solids.values()].flat().reduce((sum, [, , w, h]) => sum + w * h, 0);
      near(Math.abs(drawn), solid);
    }
  });
  test("a door, a window and a passage leave a gap of their width", () => {
    for (const kind of ["door", "window", "passage"] as const) for (const unit of ["mm", "in"] as const) {
      const { on } = of(plan(box, [{ id: "o", host: "n", kind, offset: 2000, width: 900 }]), unit), scale = unit === "in" ? 25.4 : 1;
      // Now the walls are one shape that is open at the gap.
      const [shape, ...rest] = on("WALLS");
      assert.equal(rest.length, 0);
      const jambs = [...new Set(shape?.points.map(([x]) => x))].sort((a, b) => a - b);
      assert.equal(jambs.length, 6);
      near(((jambs[3] as number) - (jambs[2] as number)) * scale, 900);
      near(jambs[2] as number * scale, 2100);
    }
  });
});

describe("doors and windows", () => {
  test("every hinge and swing opens to the side where the plan shows it", () => {
    for (const horizontal of [true, false]) for (const hinge of ["min", "max"] as const) for (const swing of ["negative", "positive"] as const) for (const unit of ["mm", "in"] as const) {
      const label = `${horizontal ? "horizontal" : "vertical"} ${hinge} ${swing} ${unit}`, scale = unit === "in" ? 25.4 : 1;
      const door: Opening = { id: "d", host: horizontal ? "n" : "e", kind: "door", offset: 2000, width: 900, hinge, swing };
      const home = plan(box, [door]), view = analyze(home), cut = view.cuts.get("d") as Box;
      const { on } = of(home, unit), [arc] = on("DOORS", "ARC"), [leaf] = on("DOORS", "LINE");
      assert.ok(arc && leaf, label);
      // The outer corners of the home are at -100, -100 and 8100, 5100.
      const back = (x: number, y: number) => [x * scale - 100, 5100 - y * scale] as const;
      const turned = (degrees: number) => back(num(arc, 10) + num(arc, 40) * Math.cos(degrees * Math.PI / 180), num(arc, 20) + num(arc, 40) * Math.sin(degrees * Math.PI / 180));
      near(num(arc, 40) * scale, 900, label);
      near((num(arc, 51) - num(arc, 50) + 360) % 360, 90, label);
      const [x, y, w, h] = cut, [px, py] = back(num(arc, 10), num(arc, 20));
      // Worked out from the words of the model: min is left or top, positive swings down or right.
      const jamb = hinge === "min" ? 0 : 900, side = swing === "positive" ? 1 : -1;
      const pivot = horizontal ? [x + jamb, side > 0 ? y + h : y] : [side > 0 ? x + w : x, y + jamb];
      near(px, pivot[0] as number, label); near(py, pivot[1] as number, label);
      const [mx, my] = turned(num(arc, 50) + 45), inward = hinge === "min" ? 1 : -1;
      assert.deepEqual([Math.sign(mx - px), Math.sign(my - py)], horizontal ? [inward, side] : [side, inward], label);
      // The arc ends at the open leaf.
      const { tip } = doorGeometry(door, cut, horizontal), end = back(...(leaf.points[1] as readonly [number, number]));
      near(end[0], tip.x, label); near(end[1], tip.y, label);
      assert.ok([num(arc, 50), num(arc, 51)].some(angle => Math.hypot(turned(angle)[0] - tip.x, turned(angle)[1] - tip.y) < 1e-6), label);
    }
  });
  test("a window has a frame and glass in its wall, and a passage only dashed lines", () => {
    const { on } = of(plan(box, [{ id: "a", host: "n", kind: "window", offset: 1000, width: 1200 }, { id: "b", host: "w", kind: "passage", offset: 1000, width: 1000 }]));
    const [frame] = on("WINDOWS", "POLYLINE");
    assert.deepEqual(extent(frame?.points ?? []), [1100, 5000, 2300, 5200]);
    const glass = on("WINDOWS", "LINE");
    assert.equal(glass.length, 2);
    for (const { points } of glass) { const [x, y, u, v] = extent(points); assert.ok(x === 1100 && u === 2300 && y === v && y > 5000 && y < 5200); }
    assert.ok(on("DOORS").length && on("DOORS").every(({ type, dashed }) => type === "LINE" && dashed));
  });
});

describe("furniture", () => {
  const sofa = (rotation: 0 | 90 | 180 | 270): Item => ({ id: "sofa-1", kind: "sofa", footprint: [3000, 2000, 2000, 900], rotation });
  test("is turned with its back to the right side", () => {
    // At 0 the back is at the top of the plan. Each turn is clockwise. The middle is at 4000, 2450 in the plan.
    for (const [rotation, dx, dy] of [[0, 0, 1], [90, 1, 0], [180, 0, -1], [270, -1, 0]] as const) {
      const { on } = of(plan(box, [], { items: [sofa(rotation)] })), [outline] = on("FURNITURE", "POLYLINE"), [back, ...more] = on("FURNITURE", "LINE");
      const [w, h] = rotation % 180 ? [900, 2000] : [2000, 900], x = 4100, y = 2650;
      assert.deepEqual(extent(outline?.points ?? []), [x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
      assert.equal(more.length, 0);
      const [a, b, c, d] = extent(back?.points ?? []);
      assert.deepEqual([Math.sign(Math.round((a + c) / 2 - x)), Math.sign(Math.round((b + d) / 2 - y))], [dx, dy], `${rotation}`);
      assert.ok(Math.abs((a + c) / 2 - x) + Math.abs((b + d) / 2 - y) > 350);
    }
  });
  test("round kinds are circles, and what hangs is dashed", () => {
    const { on } = of(plan(box, [], { items: [{ id: "table-1", kind: "side-table", footprint: [1000, 1000, 500, 500] }, { id: "cabinet-1", kind: "wall-cabinet", footprint: [3000, 100, 800, 350] }] }));
    const [circle] = on("FURNITURE", "CIRCLE");
    assert.ok(circle && num(circle, 40) === 250 && num(circle, 10) === 1350 && num(circle, 20) === 3850 && !circle.dashed);
    assert.ok(on("FURNITURE", "POLYLINE").every(({ dashed }) => dashed));
  });
  test("a fan is a dashed circle, and what hangs on a wall is a dashed box with its back at the wall", () => {
    const fan = of(plan(box, [], { items: [{ id: "fan", kind: "ceiling-fan", footprint: [1000, 1000, 1200, 1200] }] })).on("FURNITURE", "CIRCLE");
    assert.ok(fan.length === 1 && fan[0]?.dashed && num(fan[0], 40) === 600);
    for (const [kind, w, h] of [["air-conditioner", 900, 220], ["tv", 1230, 60], ["water-heater", 400, 400]] as const) {
      const { on } = of(plan(box, [], { items: [{ id: "a", kind, footprint: [1000, 100, w, h] }] }));
      assert.equal(on("FURNITURE", "CIRCLE").length, 0, kind);
      assert.ok(on("FURNITURE", "POLYLINE").length === 1 && on("FURNITURE", "POLYLINE")[0]?.dashed, kind);
    }
  });
  test("carries the name it is given, else its kind, and an item without a kind does not stop the export", () => {
    const items: Item[] = [sofa(0), { id: "unknown", footprint: [500, 500, 600, 600] }];
    assert.deepEqual(of(plan(box, [], { items })).texts("FURNITURE"), ["sofa"]);
    assert.deepEqual(of(plan(box, [], { items }), "mm", ({ id }) => `my ${id}`).texts("FURNITURE").sort(), ["my sofa-1", "my unknown"]);
    const kindless = { ...earlierWillow, items: earlierWillow.items.map(({ id, footprint }) => ({ id, footprint })) };
    assert.equal(of(kindless).texts("FURNITURE").length, 10);
    // An earlier counter was stored without a turn: its sink side always faced right, so its back is on the left.
    const { on } = of(kindless), lines = on("FURNITURE", "LINE").map(({ points }) => extent(points));
    assert.ok(lines.some(([x, , u]) => x === u && x > 200 && x < 300), JSON.stringify(lines));
  });
});

test("rooms have their name and area at the anchor", () => {
  const rooms = [{ id: "r", name: "Living", anchor: { x: 4000, y: 2500 } }];
  for (const [unit, area] of [["mm", "37.44 m\\U+00B2"], ["in", "403.0 sq ft"]] as const) {
    const { on, texts } = of(plan(box, [], { rooms }), unit), scale = unit === "in" ? 25.4 : 1;
    assert.deepEqual(texts("ROOMS"), ["Living", area]);
    for (const text of on("ROOMS")) { near(num(text, 11) * scale, 4100); assert.ok(Math.abs(num(text, 21) * scale - 2600) < 200); assert.equal(num(text, 50), 0); }
  }
});

test("any name stays one line of plain text", () => {
  // The last one is a letter that was cut in half.
  const names: [string, string][] = [["Küche", "K\\U+00FCche"], ["居間", "\\U+5C45\\U+9593"], ["a\r\n0\r\nEOF", "a 0 EOF"], ["a\u2028b\u0000\tc", "a b c"], ["😀", "\\U+D83D\\U+DE00"],
    ["50%%c", "50%%%%%%c"], ["5%", "5%"], ["a^Jb", "a^ Jb"], ["C:\\U+0041", "C:\\U+005CU+0041"], ["x\ud800", "x\\U+FFFD"]];
  for (const [name, written] of names) {
    const { texts } = of(plan(box, [], { rooms: [{ id: "r", name, anchor: { x: 4000, y: 2500 } }], items: [{ id: "i", kind: "bed", footprint: [500, 500, 1600, 2000] }] }), "mm", () => name);
    assert.equal(texts("ROOMS")[0], written);
    assert.deepEqual(texts("FURNITURE"), [written]);
  }
  // R12 allows 255 characters, and an escape is never cut in two.
  const [long = ""] = of(plan(box, [], { rooms: [{ id: "r", name: "é".repeat(400), anchor: { x: 4000, y: 2500 } }] })).texts("ROOMS");
  assert.ok(long.length <= 255);
  assert.match(long, /^(\\U\+00E9)+\.\.\.$/);
  // Nothing is left of this one.
  assert.equal(of(plan(box, [], { rooms: [{ id: "r", name: "\u0001", anchor: { x: 4000, y: 2500 } }] })).texts("ROOMS").length, 1);
});

/** The box a text takes up, a little less than what common fonts need, as x, y, right and top. */
function textBox(one: Entity) {
  const letters = (one.codes.get(1) as string).replace(/\\U\+[0-9A-F]{4}/g, "x").length, h = num(one, 40), w = letters * h * 0.7;
  const [x, y] = one.codes.has(11) ? [num(one, 11), num(one, 21)] : [num(one, 10) + w / 2, num(one, 20) + h / 2], [a, b] = num(one, 50) === 90 ? [h, w] : [w, h];
  return [x - a / 2, y - b / 2, x + a / 2, y + b / 2] as const;
}
function overlaps(entities: readonly Entity[]) {
  const all = entities.filter(({ type }) => type === "TEXT").map(one => ({ name: one.codes.get(1), at: textBox(one) }));
  return all.flatMap((a, i) => all.slice(i + 1).filter(b => a.at[0] < b.at[2] && b.at[0] < a.at[2] && a.at[1] < b.at[3] && b.at[1] < a.at[3]).map(b => `${a.name} / ${b.name}`));
}

describe("dimensions", () => {
  test("stand outside the home as plain millimetres or feet and inches", () => {
    const home = plan(box, [{ id: "a", host: "n", kind: "window", offset: 1000, width: 1200 }]);
    assert.deepEqual(of(home).texts("DIMENSIONS").sort(), ["1100", "1200", "5900", "200", "200", "7800", "200", "200", "4800", "5200", "8200"].sort());
    assert.ok(of(home, "in").texts("DIMENSIONS").includes(`26' 10 13/16"`));
    for (const one of of(home).on("DIMENSIONS", "TEXT")) { const [x, y, u, v] = textBox(one); assert.ok(u < 0 || x > 8200 || v < 0 || y > 5200); }
  });
  test("run from the openings through the rooms to the whole, from the inside out", () => {
    const { on } = of(plan(box, [{ id: "a", host: "n", kind: "window", offset: 1000, width: 1200 }]));
    const at = (text: string) => Math.max(...on("DIMENSIONS", "TEXT").filter(one => one.codes.get(1) === text).map(one => num(one, 21)));
    assert.ok(at("1200") < at("7800") && at("7800") < at("8200"));
  });
  test("no text covers another in the example homes or beside many narrow walls", () => {
    const narrow = plan([...box, ...[1000, 1250, 1500, 1750, 2000].map((x, i) => wall(`p${i}`, x, 0, x, 5000, 100))]);
    for (const home of [willowPlan, banyanPlan, earlierWillow, narrow]) for (const unit of ["mm", "in"] as const) assert.deepEqual(overlaps(of(home, unit).entities), []);
  });
  test("keep clear of a door that opens to the outside", () => {
    const { on } = of(plan(box, [{ id: "d", host: "n", kind: "door", offset: 2000, width: 900, swing: "negative" }]));
    const top = 5200 + 900;
    for (const { points, codes, type } of on("DIMENSIONS")) if (type === "TEXT" && Number(codes.get(21)) > 5200) assert.ok(Number(codes.get(21)) > top, codes.get(1)); else if (points.length && points.every(([, y]) => y > 5200)) assert.ok(points.every(([, y]) => y >= top));
  });
});

describe("switches and sockets", () => {
  const socket: Plate = { id: "a", host: "n", side: "positive", offset: 2000, height: 300, modules: [{ kind: "socket" }] };
  const board: Plate = { id: "b", host: "e", side: "negative", offset: 1500, height: 1200, modules: [{ kind: "switch" }, { kind: "socket" }] };
  test("have a layer of their own, which a drawing without them lacks", () => {
    const names = (home: Plan) => of(home).layers.map(([name]) => name);
    assert.deepEqual(names(plan(box, [], { plates: [socket] })).filter(name => !names(plan(box)).includes(name)), ["ELECTRICAL"]);
    const { layers, texts } = of(plan(box, [], { plates: [socket] }));
    assert.equal(new Set(layers.filter(([name]) => name !== "0").map(([, colour]) => colour)).size, layers.length - 1);
    assert.match(texts("NOTES").join("\n"), /An electrician decides wires, loads and safety/);
    assert.doesNotMatch(of(plan(box)).texts("NOTES").join("\n"), /electrician/);
  });
  test("stand on their wall and point into the room, half a circle for sockets and a circle for switches", () => {
    for (const unit of ["mm", "in"] as const) {
      const { on, texts } = of(plan(box, [], { plates: [socket, board] }), unit), scale = unit === "in" ? 25.4 : 1;
      const arcs = on("ELECTRICAL", "ARC"), circles = on("ELECTRICAL", "CIRCLE");
      assert.deepEqual([arcs.length, circles.length], [2, 1]);
      // The lower left outer corner of the home is 0,0. The face of the upper wall is at 5000 and that of the right one at 8000.
      for (const arc of arcs) { near(num(arc, 10) * scale, 2100); near(num(arc, 20) * scale, 5000); assert.ok([num(arc, 50), num(arc, 51)].every(angle => [180, 270, 0].includes(angle))); }
      const [circle] = circles;
      assert.ok(circle);
      near((num(circle, 10) + num(circle, 40)) * scale, 8000); near(num(circle, 20) * scale, 5100 - 1500);
      assert.deepEqual(texts("ELECTRICAL"), unit === "mm" ? ["1", "300", "2", "1200"] : ["1", `11 13/16"`, "2", `3' 11 1/4"`]);
      for (const text of on("ELECTRICAL", "TEXT")) { const [x, y, u, v] = textBox(text); assert.ok(x * scale > 200 && u * scale < 8000 && y * scale > 200 && v * scale < 5000, `${text.codes.get(1)} is in the room`); }
    }
  });
  test("of whole homes are all there once, inside the extents and with no text on another", () => {
    for (const home of [willowPlan, banyanPlan]) for (const unit of ["mm", "in"] as const) {
      let i = 0;
      const wired = applyProposal(home, suggestPlates(home, WISHES, kind => `${kind}-new-${++i}`), home.revision), { entities, on, texts, header } = of(wired, unit);
      assert.deepEqual(texts("ELECTRICAL").filter((_, at) => at % 2 === 0), numberedPlates(wired, analyze(wired)).map(({ number }) => String(number)));
      assert.deepEqual(overlaps(entities), []);
      const [x = 0, y = 0] = header("$EXTMIN").map(Number), [u = 0, v = 0] = header("$EXTMAX").map(Number);
      for (const text of on("ELECTRICAL", "TEXT")) { const [a, b, c, d] = textBox(text); assert.ok(a >= x && b >= y && c <= u && d <= v); }
    }
  });
});
