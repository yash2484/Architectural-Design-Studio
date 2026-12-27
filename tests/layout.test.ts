import assert from "node:assert/strict";
import test from "node:test";
import type { Answer, Brief, Option, RoomKey } from "../packages/layout/brief.ts";
import { check, suggest } from "../packages/layout/index.ts";
import { analyze } from "../packages/plan/engine.ts";
import { contains } from "../packages/plan/geometry.ts";
import type { Item, Plan, Point } from "../packages/plan/model.ts";
import { draw } from "../studio/plan/drawing.ts";

const home = (width: number, depth: number, bedrooms: 2 | 3, kitchen: Brief["kitchen"], entry: Brief["entry"], more: Partial<Brief> = {}): Brief => ({ version: 1, width, depth, bedrooms, bathrooms: 1, kitchen, entry, ...more });
const optionsOf = (brief: Brief): readonly Option[] => {
  const answer = suggest(brief);
  assert.equal(answer.kind, "options", JSON.stringify(answer).slice(0, 300));
  return (answer as Extract<Answer, { kind: "options" }>).options;
};
const BASE = home(10600, 8600, 2, "separate", "south");
const [basic] = optionsOf(BASE) as [Option];

test("a request outside the supported ones lists every problem by its field", () => {
  const fields = (request: unknown) => {
    const answer = suggest(request);
    assert.equal(answer.kind, "unsupported", JSON.stringify(request));
    return (answer as Extract<Answer, { kind: "unsupported" }>).problems.map(({ field, message }) => { assert.match(message, /^[A-Z].*\.$/); return field; });
  };
  for (const nothing of [null, undefined, 7, "home", [], {}]) for (const field of ["version", "width", "depth", "bedrooms", "bathrooms", "kitchen", "entry"]) assert.ok(fields(nothing).includes(field));
  assert.deepEqual(fields({ ...BASE, version: 2, width: 3999, depth: 30001, bedrooms: 4, bathrooms: 2, kitchen: "none", entry: "up", garden: true }).sort(),
    ["bathrooms", "bedrooms", "depth", "entry", "garden", "kitchen", "version", "width"]);
  for (const [field, wrong] of [
    ["width", { width: 9000.5 }], ["width", { width: "9000" }], ["width", { width: Number.NaN }],
    ["neighbours", { neighbours: "north" }], ["neighbours", { neighbours: ["up"] }], ["neighbours", { neighbours: ["north", "east", "south", "west"] }], ["neighbours", { neighbours: null }],
    ["outlook", { outlook: "sea" }], ["outlook", { neighbours: ["east"], outlook: "east" }],
    ["areas", { areas: [] }], ["areas", { areas: { garage: { min: 1 } } }], ["areas", { areas: { hall: { want: 5e6 } } }], ["areas", { areas: { "bedroom-3": { min: 11e6 } } }],
    ["areas", { areas: { living: 30e6 } }], ["areas", { areas: { living: { min: "30" } } }], ["areas", { areas: { living: { least: 30e6 } } }], ["areas", { areas: { living: { min: 30e6, want: 25e6 } } }],
    ["areas", { areas: { living: { min: -1 } } }], ["areas", { kitchen: "open", areas: { kitchen: { want: 9e6 } } }],
    ["near", { near: {} }], ["near", { near: [{ rooms: ["bath", "bath"], how: "wall" }] }], ["near", { near: [{ rooms: ["bath"], how: "wall" }] }], ["near", { near: [{ rooms: ["bath", "living"], how: "smell" }] }],
    ["near", { near: [{ rooms: ["bath", "bedroom-3"], how: "wall" }] }], ["near", { kitchen: "open", near: [{ rooms: ["kitchen", "living"], how: "door" }] }],
  ] as const) assert.deepEqual([...new Set(fields({ ...BASE, ...wrong }))], [field], JSON.stringify(wrong));
});

test("impossible states the numbers that prove it", () => {
  const because = (brief: Brief) => { const answer = suggest(brief); return answer.kind === "impossible" ? answer.because : answer.kind; };
  // 28 + 4.5 + 3 × 10 = 62.5 m² of rooms, and 6.6 × 6.6 m = 43.56 m² of floor.
  const floor = because(home(7000, 7000, 3, "open", "north"));
  for (const part of ["62.5 m²", "43.6 m²", "18.9 m²", "6,600 mm × 6,600 mm"]) assert.ok(floor.includes(part), floor);
  // 52.5 m² of rooms and 4.75 × 11.05 m = 52.49 m² of floor.
  assert.match(because(home(5150, 11450, 2, "separate", "north")), /That is less than 0\.1 m² too little\.$/);
  // 52.5 m² of rooms fit into 7.25 × 7.25 m = 52.56 m² only without any wall between them.
  assert.match(because(home(7650, 7650, 2, "separate", "north")), /52\.5 m².*walls between them/);
  // Four rooms with 1,200 + 200 mm for a window, three walls of 100 mm and a front door of 900 mm take 6,800 mm.
  assert.match(because(home(5900, 20000, 3, "open", "north", { neighbours: ["east", "south", "west"] })), /6,800 mm.*5,500 mm/);
  // The main bedroom is never smaller than another one, so 20 m² for bedroom 2 are 40 m² for both: 28 + 4.5 + 40 = 72.5.
  assert.match(because(home(8800, 8800, 2, "open", "north", { areas: { "bedroom-2": { min: 20e6 } } })), /72\.5 m²/);
  // Too little for the search is no proof.
  assert.notEqual(suggest(home(8000, 8000, 2, "separate", "north")).kind, "impossible");
});

const SPREAD: readonly Brief[] = [
  BASE, home(8000, 8800, 2, "separate", "north", { neighbours: ["east"] }), home(8400, 7600, 2, "open", "west"), home(7700, 9800, 2, "open", "east", { neighbours: ["south", "north"] }),
  home(10550, 9550, 2, "separate", "west", { neighbours: ["north", "east", "south"] }), home(14000, 8000, 2, "open", "north", { neighbours: ["east", "west", "north"] }),
  home(11400, 7250, 3, "open", "west", { neighbours: ["north", "east"] }), home(9950, 8550, 3, "separate", "south", { neighbours: ["north", "south"] }),
  home(12600, 9400, 3, "open", "west", { neighbours: ["west", "south", "east"] }), home(12003, 9007, 3, "separate", "south"), home(19000, 17000, 3, "separate", "east"),
  home(9450, 13500, 3, "open", "north", { areas: { "bedroom-1": { min: 14e6 }, living: { min: 34e6 } } }),
];

test("every option of very different homes keeps every rule and has nothing the studio would warn about", () => {
  for (const brief of SPREAD) for (const { plan, areas, family, tradeoffs } of optionsOf(brief)) {
    const name = `${brief.width} × ${brief.depth}, ${family}`, view = analyze(plan);
    assert.deepEqual(check(brief, plan), [], name);
    assert.deepEqual(draw(plan, view, view, "").warnings, [], name);
    assert.deepEqual(new Map(Object.entries(areas)), new Map(view.faces.map(face => [face.room?.id as string, face.areaMm2])), name);
    for (const [room, { min = 0 }] of Object.entries(brief.areas ?? {})) assert.ok((areas[room as RoomKey] ?? 0) >= min, name);
    assert.equal(plan.revision, 0);
    assert.ok(tradeoffs.length >= 2 && tradeoffs.every(text => /^[A-Z].*\.$/.test(text) && !/NaN|Infinity|undefined/.test(text)), tradeoffs.join(" "));
    // Nobody can put a window into a wall that belongs to someone else.
    assert.ok(!plan.openings.some(({ kind, host }) => kind === "window" && brief.neighbours?.includes(host as "north")), name);
    assert.equal(plan.openings.find(({ id }) => id === "front-door")?.host, brief.entry);
  }
});

test("options are ideas of their own, and none is a mirror image of another", () => {
  /** Which rooms a door or passage joins. Bedrooms 2 and 3 are the same here. */
  const ways = ({ plan }: Option) => {
    const view = analyze(plan), at = (p: Point) => view.faces.find(({ outline }) => contains(outline, p))?.room?.id.replace("bedroom-3", "bedroom-2");
    return plan.openings.flatMap(({ id, kind, host }) => {
      const cut = view.cuts.get(id), wall = plan.walls.find(each => each.id === host);
      if (kind === "window" || id === "front-door" || !cut || !wall) return [];
      const [x, y, w, h] = cut, across = wall.start.y === wall.end.y;
      return [[-60, 60].map(by => at({ x: x + w / 2 + (across ? 0 : by), y: y + h / 2 + (across ? by : 0) })).sort().join("–")];
    }).sort().join();
  };
  /** How far the room that moves most is from its place in the most similar mirror image, as a part of the home. */
  const shift = (a: Option, b: Option, { width, depth }: Brief) => Math.min(...[false, true].flatMap(across => [false, true].map(down =>
    Math.max(...a.plan.rooms.map(({ id, anchor }) => { const other = b.plan.rooms.find(room => room.id === id)?.anchor; return other ? Math.hypot((anchor.x - (across ? width - other.x : other.x)) / width, (anchor.y - (down ? depth - other.y : other.y)) / depth) : 1; })))));
  for (const brief of [BASE, home(11000, 8000, 2, "open", "south"), SPREAD[9] as Brief, SPREAD[3] as Brief]) {
    const options = optionsOf(brief);
    assert.ok(options.length > 1);
    const names = options.map(({ family }) => family);
    assert.equal(new Set(names).size, names.length, names.join());
    assert.ok(names.every(name => name.length <= 45 && /^[a-z]/.test(name)), names.join());
    assert.match(ways(options[0] as Option), /bath–(hall|living)/);
    options.forEach((one, i) => { for (const two of options.slice(i + 1)) assert.ok(ways(one) !== ways(two) || shift(one, two, brief) > 0.2, `${one.family} and ${two.family}`); });
  }
});

test("the same request and seed give the same answer, and the budget counts arrangements", () => {
  assert.deepEqual(suggest({ ...BASE }, { seed: 4 }), suggest(JSON.parse(JSON.stringify(BASE)), { seed: 4 }));
  const small = suggest(BASE, { budget: 60 });
  assert.ok(small.kind !== "unsupported" && small.kind !== "impossible" && small.tried <= 60);
});

test("wishes are met where that is possible, and otherwise named", () => {
  const [wide] = optionsOf({ ...BASE, areas: { "bedroom-1": { want: 18e6 } } }) as [Option];
  assert.ok(Math.abs((wide.areas["bedroom-1"] ?? 0) - 18e6) < 2.5e6, String(wide.areas["bedroom-1"]));
  const [view] = optionsOf({ ...BASE, outlook: "north" }) as [Option];
  assert.deepEqual(view.missed, []);
  const [near] = optionsOf({ ...BASE, near: [{ rooms: ["bath", "bedroom-1"], how: "wall" }, { rooms: ["kitchen", "living"], how: "door" }] }) as [Option];
  assert.deepEqual(near.missed, []);
  // Bedrooms and the bathroom only open from the hall or the living room.
  for (const { missed } of optionsOf({ ...BASE, near: [{ rooms: ["bedroom-1", "bath"], how: "door" }] })) assert.match(missed.join(" "), /main bedroom and the bathroom have no door between them/);
  for (const { missed, areas } of optionsOf({ ...BASE, areas: { living: { want: 60e6 } } })) assert.ok(missed.some(text => text.includes("60 m²") && text.includes(`${Math.round((areas.living ?? 0) / 1e5) / 10} m²`)), missed.join());
});

/** Up to three options of every page, until there are no more. */
const pagesOf = (brief: Brief, most: number) => Array.from({ length: most }, (_, page) => suggest(brief, { page })).flatMap(answer => answer.kind === "options" ? [answer.options] : []);

test("every further page brings other options that keep the rules, until there are none", () => {
  for (const brief of [BASE, home(8000, 8000, 2, "open", "south")]) {
    const pages = pagesOf(brief, 4), all = pages.flat();
    assert.ok(pages.length > 1 && all.length > 3);
    assert.equal(new Set(all.map(({ plan }) => JSON.stringify(plan))).size, all.length, "nothing comes twice");
    for (const { plan } of all) assert.deepEqual(check(brief, plan), []);
  }
  assert.equal(suggest(home(8000, 8000, 2, "open", "south"), { page: 3 }).kind, "none", "a small home runs out");
});

test("a missed outlook or common wall is told exactly when the plan does not have it", () => {
  const brief = home(10000, 7500, 2, "separate", "east", { outlook: "west", near: [{ rooms: ["bedroom-1", "bath"], how: "wall" }] }), seen = { outlook: new Set<boolean>(), wall: new Set<boolean>() };
  for (const { plan, missed } of pagesOf(brief, 3).flat()) {
    const faces = new Map(analyze(plan).faces.map(face => [face.room?.id, face.outline])), living = faces.get("living") ?? [], edges = (points: readonly Point[]) => points.map((a, i) => [a, points[(i + 1) % points.length] as Point] as const);
    const cuts = analyze(plan).cuts, outlook = plan.openings.some(({ id, kind }) => {
      const cut = cuts.get(id);
      return kind === "window" && !!cut && cut[0] === 0 && cut[2] === 200 && contains(living, { x: 260, y: cut[1] + cut[3] / 2 });
    });
    // Two rooms share a wall where their edges run beside each other, one inner wall apart.
    const wall = edges(faces.get("bedroom-1") ?? []).some(([a, b]) => edges(faces.get("bath") ?? []).some(([c, d]) => (["x", "y"] as const).some(at => {
      const along = at === "x" ? "y" : "x";
      return a[at] === b[at] && c[at] === d[at] && Math.abs(a[at] - c[at]) === 100 && Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along])) - Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along])) > 100;
    })));
    assert.equal(missed.some(text => text.includes("no window to the west")), !outlook, missed.join());
    assert.equal(missed.some(text => text.includes("no common wall")), !wall, missed.join());
    seen.outlook.add(outlook); seen.wall.add(wall);
  }
  assert.deepEqual([seen.outlook.size, seen.wall.size], [2, 2], "both cases came up");
});

test("without a layout, the answer names one change that does bring one", () => {
  for (const [brief, says, changed] of [
    [home(8950, 8900, 3, "separate", "west"), /kitchen open/, "kitchen"],
    // Half a metre more is not enough here, whichever way.
    [home(9000, 8000, 3, "separate", "south"), /^With 750 mm more width, which makes 9,750 mm/, "width"],
  ] as const) {
    const answer = suggest(brief);
    assert.ok(answer.kind === "none" && answer.easier, JSON.stringify(answer).slice(0, 200));
    const { brief: other, change } = answer.easier;
    assert.match(change, says);
    assert.deepEqual(Object.keys(other).filter(key => JSON.stringify(other[key as keyof Brief]) !== JSON.stringify(brief[key as keyof Brief])), [changed]);
    assert.equal(suggest(other).kind, "options");
  }
  for (const more of [{ width: 9500 }, { depth: 8500 }, { kitchen: "open" as const }]) assert.equal(suggest({ ...home(9000, 8000, 3, "separate", "south"), ...more }).kind, "none");
});

test("the check finds every rule that a plan breaks", () => {
  const { plan } = basic, broken = (change: Partial<Plan>, brief = BASE) => check(brief, { ...plan, ...change }).join(" ");
  const item = (kind: Item["kind"]) => plan.items.find(each => each.kind === kind) as Item, without = (kind: Item["kind"]) => ({ items: plan.items.filter(each => each !== item(kind)) });
  const moved = (kind: Item["kind"], x: number, y: number) => ({ items: plan.items.map(each => each === item(kind) ? { ...each, footprint: [x, y, each.footprint[2], each.footprint[3]] as const } : each) });
  const opening = (id: string, change: object) => ({ openings: plan.openings.map(each => each.id === id ? { ...each, ...change } : each) });
  for (const kind of ["sofa", "dining-table", "toilet", "vanity", "sink-counter", "hob-counter", "fridge"] as const) assert.match(broken(without(kind)), /lacks/, kind);
  assert.match(broken({ items: plan.items.filter(({ kind }) => kind !== "bed") }), /main bedroom lacks a bed.*[Bb]edroom 2 lacks a bed/);
  assert.match(broken({ items: plan.items.filter(({ id }) => id !== "dining-chair-1") }), /four chairs/);
  assert.match(broken(moved("sofa", 0, 0)), /overlaps a wall/);
  assert.match(broken(moved("sofa", item("dining-table").footprint[0], item("dining-table").footprint[1])), /overlaps/);
  assert.match(broken(opening("front-door", { width: 850 })), /front door is only 850 mm/);
  assert.match(broken(opening("door-bath", { width: 750 })), /only 750 mm wide/);
  assert.match(broken({ openings: plan.openings.filter(({ id }) => id !== "door-bath") }), /Nobody gets to the bathroom/);
  assert.match(broken({ openings: plan.openings.filter(({ id }) => id !== "front-door") }), /0 front doors/);
  assert.match(broken({ openings: plan.openings.filter(({ kind }) => kind !== "window") }), /living room has less than 1,200 mm of window/);
  assert.match(broken({}, { ...BASE, entry: "north" }), /not on the north side/);
  assert.match(broken({}, { ...BASE, neighbours: [plan.openings.find(({ kind }) => kind === "window")?.host as "north"] }), /against the neighbour/);
  assert.match(broken({}, { ...BASE, width: BASE.width + 10 }), /outside faces/);
  assert.match(broken({}, { ...BASE, areas: { living: { min: 50e6 } } }), /living room has .* and needs 50 m²/);
  assert.match(broken({}, { ...BASE, bedrooms: 3 }), /[Bb]edroom 3 is missing/);
  assert.match(broken({ walls: plan.walls.map(wall => wall.id === "wall-1" ? { ...wall, thickness: 120 } : wall) }), /120 mm thick/);
  assert.match(broken({ rooms: plan.rooms.slice(1) }), /has no name/);
  // Shifted by a little, a door comes too close to the next wall.
  const door = plan.openings.find(({ id }) => id === "door-bedroom-1");
  assert.match(broken(opening("door-bedroom-1", { offset: (door?.offset ?? 0) - 60 })) + broken(opening("door-bedroom-1", { offset: (door?.offset ?? 0) + 60 })), /less than 100 mm/);
  // A row of cupboards across the hall passage keeps everyone out.
  const view = analyze(plan), [x, y, w, h] = view.cuts.get("passage") as readonly [number, number, number, number], wall: Item = { id: "barrier", kind: "wardrobe", footprint: w > h ? [x - 400, y + h + 150, w + 800, 300] : [x + w + 150, y - 400, 300, h + 800] };
  assert.notEqual(broken({ items: [...plan.items, wall] }), "");
  assert.match(broken({ items: [...plan.items, { id: "block", kind: "wardrobe", footprint: [x, y, w, h] }] }), /doorway/);
});
