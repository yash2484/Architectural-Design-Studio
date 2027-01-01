import { doorGeometry } from "./door.ts";
import { formatNumber } from "./dxf.ts";
import type { analyze } from "./engine.ts";
import { furnitureBounds, furnitureForm, furnitureKind, hangs, liesFlat } from "./furniture.ts";
import { axis, bounds, contains } from "./geometry.ts";
import { type Chain, chains, type SideOfPlan } from "./measures.ts";
import type { Box, FurnitureKind, Item, Plan, Point } from "./model.ts";
import { type Numbered, numberedPlates } from "./plate-order.ts";
import { feetAndInches, metresSquared, squareFeet } from "./units.ts";

// A whole plan as a drawing for CAD programs, in AutoCAD R12 (AC1009) because the most programs read it.
// R12 has no LWPOLYLINE, ELLIPSE or MTEXT. Its DIMENSION entities each need a block with the picture of the dimension,
// so measurements are plain lines and text: they measure 1:1, but do not follow when someone stretches the drawing.

// Colours of the AutoCAD Color Index. 7 is black on white paper and white on a black screen.
const LAYERS = { WALLS: 7, DOORS: 30, WINDOWS: 4, FURNITURE: 8, ROOMS: 3, DIMENSIONS: 1, NOTES: 6 } as const;
/** Switches and sockets. Only a drawing that has some has their layer. */
const PLATES = { ELECTRICAL: 150 } as const;
type Layer = keyof typeof LAYERS | keyof typeof PLATES;
const NOTE = "Concept only - verify dimensions and consult a qualified professional";
const PLATES_NOTES = ["Switches and sockets: the number as on the printed list, and the height of the middle above the finished floor",
  "Positions and wishes only. An electrician decides wires, loads and safety."] as const;
/** What R12 allows for one text. */
const MAX_TEXT = 255;
/** Kinds with a round top or shade, as in the plan of the studio. They have no back. */
const ROUND: ReadonlySet<FurnitureKind | undefined> = new Set<FurnitureKind>(
  ["coffee-table", "side-table", "round-rug", "plant", "bar-stool", "floor-lamp", "table-lamp", "ceiling-light", "pendant", "chandelier", "ceiling-fan"]);

type Edges = readonly [left: number, top: number, right: number, bottom: number];
const edges = ([x, y, w, h]: Box): Edges => [x, y, x + w, y + h];
const meets = (a: Edges, b: Edges) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const inside = (a: Edges, b: Edges) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
const around = ({ x, y }: Point, w: number, h: number): Edges => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
const area = ([left, top, right, bottom]: Edges) => (right - left) * (bottom - top);
const corners = ([x, y, w, h]: Box): Point[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];

/** A name on one line, without what would end the line or the text. */
const oneLine = (name: string) => name.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").replace(/\p{Cs}/gu, "\ufffd").trim();
/**
 * Text as the file holds it. Letters outside ASCII become \U+XXXX, in two halves beyond FFFF as AutoCAD does. A backslash
 * that would start such an escape, a caret and a double percent sign mean something to CAD programs, so they are escaped.
 */
function written(text: string): string {
  const parts = text.match(/%{2,}|./gsu)?.map(part => part.startsWith("%%") ? "%%%".repeat(part.length) : part === "^" ? "^ "
    : part === "\\" && /\\[UM]\+/.test(text) ? "\\U+005C"
    : /^[\x20-\x7e]$/.test(part) ? part : Array.from({ length: part.length }, (_, i) => `\\U+${part.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0")}`).join("")) ?? [];
  if (parts.join("").length <= MAX_TEXT) return parts.join("");
  let kept = "";
  for (const part of parts) { if (kept.length + part.length > MAX_TEXT - 3) break; kept += part; }
  return `${kept}...`;
}
/** About how wide a text is at height 1, a little more than in the common fonts. Programs replace fonts that they lack. */
function wide(text: string): number {
  let sum = 0;
  for (const letter of text) sum += (letter.codePointAt(0) as number) >= 0x1100 ? 1.5 : /[MWmw@%]/.test(letter) ? 1.25 : /[A-Z]/.test(letter) ? 1.02 : /[ '"/.,()-]/.test(letter) ? 0.5 : 0.85;
  return sum;
}

/**
 * The outlines around boxes that touch or overlap, without any line inside. Holes are outlines of their own, the other
 * way round. Where two areas only touch at a corner, each keeps its own outline.
 */
function outlines(boxes: readonly Box[]): Point[][] {
  const line = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
  const xs = line(boxes.flatMap(([x, , w]) => [x, x + w])), ys = line(boxes.flatMap(([, y, , h]) => [y, y + h]));
  const column = new Map(xs.map((x, i) => [x, i])), row = new Map(ys.map((y, i) => [y, i])), wide = xs.length + 1;
  // One empty cell all around, so that no edge needs a check of its own. Cell i, j lies at the upper left of corner i, j.
  const solid = new Uint8Array(wide * (ys.length + 1));
  for (const [x, y, w, h] of boxes) for (let j = (row.get(y) as number) + 1; j <= (row.get(y + h) as number); j++)
    solid.fill(1, j * wide + (column.get(x) as number) + 1, j * wide + (column.get(x + w) as number) + 1);
  // Right, down, left and up, with the wall on the right hand. The bits hold the edges that still leave a corner.
  const steps = [1, wide, -1, -wide] as const, leaving = new Uint8Array(solid.length);
  for (let at = wide + 1; at < solid.length; at++) {
    if (!solid[at]) continue;
    const upperLeft = at - wide - 1;
    if (!solid[at - wide]) leaving[upperLeft] = (leaving[upperLeft] as number) | 1;
    if (!solid[at + 1]) leaving[at - wide] = (leaving[at - wide] as number) | 2;
    if (!solid[at + wide]) leaving[at] = (leaving[at] as number) | 4;
    if (!solid[at - 1]) leaving[at - 1] = (leaving[at - 1] as number) | 8;
  }
  const found: Point[][] = [];
  for (let start = 0; start < leaving.length; start++) while (leaving[start]) {
    const outline: Point[] = [], turns: number[] = [];
    let at = start, way = [0, 1, 2, 3].find(one => (leaving[start] as number) & 1 << one) as number;
    do {
      if (way !== turns.at(-1)) { outline.push({ x: xs[at % wide] as number, y: ys[Math.floor(at / wide)] as number }); turns.push(way); }
      leaving[at] = (leaving[at] as number) & ~(1 << way);
      at += steps[way] as number;
      // To the right first, which stays with the same wall at a corner where two of them touch.
      const next = [1, 0, 3].map(turn => (way + turn) % 4).find(one => (leaving[at] as number) & 1 << one);
      if (next === undefined) break;
      way = next;
    } while (at !== start);
    if (turns.length > 1 && turns[0] === turns.at(-1)) outline.shift();
    found.push(outline);
  }
  return found;
}

/** Collects entities. Everything comes in plan millimetres, Y down, and is mirrored and scaled only here. */
function drawing(left: number, bottom: number, scale: number) {
  const out: string[] = [];
  const pair = (code: number, value: string | number) => { out.push(String(code), typeof value === "number" ? formatNumber(value) : value); };
  const extent = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const place = ({ x, y }: Point) => [(x - left) / scale, (bottom - y) / scale] as const;
  const grow = ({ x, y }: Point) => {
    extent.left = Math.min(extent.left, x); extent.right = Math.max(extent.right, x);
    extent.top = Math.min(extent.top, y); extent.bottom = Math.max(extent.bottom, y);
  };
  const at = (point: Point, codes = 10) => {
    const [x, y] = place(point);
    grow(point); pair(codes, x); pair(codes + 10, y); pair(codes + 20, 0);
  };
  const begin = (type: string, layer: Layer, dashed = false) => { pair(0, type); pair(8, layer); if (dashed) pair(6, "DASHED"); };
  return {
    out, pair, extent, place,
    line(layer: Layer, a: Point, b: Point, dashed?: boolean) { begin("LINE", layer, dashed); at(a); at(b, 11); },
    closed(layer: Layer, points: readonly Point[], dashed?: boolean) {
      begin("POLYLINE", layer, dashed);
      pair(66, 1); pair(10, 0); pair(20, 0); pair(30, 0); pair(70, 1);
      for (const point of points) { begin("VERTEX", layer, dashed); at(point); }
      begin("SEQEND", layer);
    },
    circle(layer: Layer, middle: Point, radius: number, dashed?: boolean) {
      begin("CIRCLE", layer, dashed); at(middle); pair(40, radius / scale);
      grow({ x: middle.x - radius, y: middle.y - radius }); grow({ x: middle.x + radius, y: middle.y + radius });
    },
    /** A quarter circle between two points. CAD draws arcs counterclockwise, so the order depends on the side. */
    quarter(layer: Layer, middle: Point, radius: number, a: Point, b: Point) {
      const degrees = ({ x, y }: Point) => (Math.round(Math.atan2(middle.y - y, x - middle.x) / Math.PI * 2) * 90 + 360) % 360;
      const [from, to] = (degrees(b) - degrees(a) + 360) % 360 === 90 ? [degrees(a), degrees(b)] : [degrees(b), degrees(a)];
      begin("ARC", layer); at(middle); pair(40, radius / scale); pair(50, from); pair(51, to);
      grow(a); grow(b);
    },
    /** A line of text that begins at this point. */
    note(layer: Layer, name: string, start: Point, height: number) {
      begin("TEXT", layer); at(start); grow({ x: start.x + wide(name) * height, y: start.y - height });
      pair(40, height / scale); pair(1, written(name)); pair(7, "STANDARD");
    },
    /** Text around its middle, or read from below to above. `name` must be one line. */
    text(layer: Layer, name: string, middle: Point, height: number, upwards = false) {
      if (!name) return;
      const w = wide(name) * height, [a, b] = upwards ? [height, w] : [w, height], box = around(middle, a, b);
      begin("TEXT", layer);
      at(upwards ? { x: box[2], y: box[3] } : { x: box[0], y: box[3] }); grow({ x: box[2], y: box[1] }); grow({ x: box[0], y: box[1] });
      pair(40, height / scale); pair(1, written(name)); pair(50, upwards ? 90 : 0); pair(7, "STANDARD"); pair(72, 1); at(middle, 11); pair(73, 2);
    },
  };
}
type Drawing = ReturnType<typeof drawing>;

/** Middles for texts of these widths beside each other, in order, inside `from` to `to` and as near as they can be to where they belong. */
function spread(texts: readonly { readonly middle: number; readonly width: number }[], from: number, to: number): number[] {
  const placed = texts.map(({ middle }) => middle);
  // Texts that push each other form a group, which stands around the mean of where they belong.
  let groups: { readonly first: number; readonly width: number; readonly wanted: number; readonly count: number; readonly start: number }[] = [];
  const settle = (group: { first: number; width: number; wanted: number; count: number }) =>
    ({ ...group, start: Math.max(from, Math.min(to - group.width, group.wanted / group.count)) });
  texts.forEach(({ middle, width }, first) => {
    let last = settle({ first, width, wanted: middle - width / 2, count: 1 });
    for (let before = groups.at(-1); before && before.start + before.width > last.start; before = groups.at(-1)) {
      groups = groups.slice(0, -1);
      last = settle({ first: before.first, width: before.width + last.width, wanted: before.wanted + last.wanted - last.count * before.width, count: before.count + last.count });
    }
    groups.push(last);
  });
  for (const { first, count, start } of groups) {
    let at = start;
    for (let i = first; i < first + count; i++) { const { width } = texts[i] as (typeof texts)[number]; placed[i] = at + width / 2; at += width; }
  }
  return placed;
}

/** The rows of measurements on one side, from the home outwards. `taken` is what reaches out of the home there. */
function measurements(to: Drawing, side: SideOfPlan, rows: readonly Chain[], home: Edges, taken: readonly Edges[], size: number, name: (mm: number) => string) {
  const [left, top, right, bottom] = home, upwards = side === "left" || side === "right";
  /** `u` along the side and `v` away from the home. */
  const point = (u: number, v: number): Point =>
    side === "top" ? { x: u, y: top - v } : side === "bottom" ? { x: u, y: bottom + v } : side === "left" ? { x: left - v, y: u } : { x: right + v, y: u };
  const line = (u: number, v: number, u2: number, v2: number) => to.line("DIMENSIONS", point(u, v), point(u2, v2));
  const laid = rows.map(({ stretches }) => {
    const texts = stretches.map(({ from, to }) => ({ from, to, middle: (from + to) / 2, name: name(to - from) }));
    const from = texts[0]?.from ?? 0, end = texts.at(-1)?.to ?? 0;
    // A text without room stands farther out, in the order of the stretches. Too many of them become smaller together.
    const fitted = (high: number) => {
      const narrow = texts.filter(({ from, to, name }) => wide(name) * high > to - from - high * 0.4), gap = high * 0.5;
      const small = high * Math.min(1, (end - from) / narrow.reduce((sum, one) => sum + wide(one.name) * high + gap, 0));
      const places = spread(narrow.map(one => ({ middle: one.middle, width: (wide(one.name) * high + gap) * small / high })), from, end);
      return { high, small, moved: new Map(narrow.map((one, i) => [one, places[i] as number])), far: Math.max(0, ...narrow.map((one, i) => Math.abs((places[i] as number) - one.middle))) };
    };
    // Where they push each other far from their stretches, smaller text in the whole row leaves more of them in place.
    const tries = [1, 0.85, 0.7].map(share => fitted(size * share)), best = tries.find(({ far }) => far < size * 4) ?? tries.reduce((a, b) => b.far < a.far ? b : a);
    return { texts, from, end, ...best, deep: size * (best.moved.size ? 4.6 : 2.4) };
  });
  // Doors and furniture that stand out from this side, one behind the other, push the rows away. Far things do not.
  const depth = size * 3 + laid.reduce((sum, { deep }) => sum + deep, 0);
  const out = taken.map(([a, b, c, d]) => side === "top" ? [top - d, top - b] as const : side === "bottom" ? [b - bottom, d - bottom] as const : side === "left" ? [left - c, left - a] as const : [a - right, c - right] as const);
  let clear = 0;
  for (const [near, far] of out.sort((a, b) => a[0] - b[0])) if (far > clear && near < clear + depth) clear = far;
  let at = clear + size * 3;
  laid.forEach(({ texts, from, end, high, small, moved, deep }, row) => {
    const inner = row ? at - size * 0.6 : clear + size * 0.8;
    line(from, at, end, at);
    for (const u of [from, ...texts.map(one => one.to)]) {
      line(u, inner, u, at + size * 0.4);
      line(u - size * 0.3, at - size * 0.3, u + size * 0.3, at + size * 0.3);
    }
    for (const one of texts) {
      const u = moved.get(one);
      if (u === undefined) { to.text("DIMENSIONS", one.name, point(one.middle, at + size), high, upwards); continue; }
      // The line to its stretch passes the other texts before it slants, so that nothing crosses.
      line(one.middle, at, one.middle, at + size * 1.8);
      line(one.middle, at + size * 1.8, u, at + size * 2.5);
      to.text("DIMENSIONS", one.name, point(u, at + size * 2.7 + small / 2), small, upwards);
    }
    at += deep;
  });
}

/** Whether a label stays inside a room. */
function within(outline: readonly Point[], [left, top, right, bottom]: Edges): boolean {
  // The middle is in the room, so the label leaves it only where a wall face passes through.
  return outline.every((p, i) => {
    const q = outline.at(i - 1) as Point;
    return Math.max(p.x, q.x) <= left || Math.min(p.x, q.x) >= right || Math.max(p.y, q.y) <= top || Math.min(p.y, q.y) >= bottom;
  });
}

/** Where the name of an item fits best: inside it, clear of other texts, and with as few lines through it as possible. */
function nameSpot(name: string, box: Edges, margin: number, size: number, texts: readonly Edges[], others: readonly Edges[]) {
  const [left, top, right, bottom] = box, w = right - left - margin * 2, h = bottom - top - margin * 2, long = wide(name);
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const near = texts.filter(text => meets(text, box)), lines = others.filter(other => meets(other, box));
  let best: { readonly at: Point; readonly height: number; readonly upwards: boolean } | undefined, least = Infinity;
  const largest = (upwards: boolean) => Math.min(size, (upwards ? w : h) * 0.9, (upwards ? h : w) / long);
  for (const upwards of [false, true]) for (const [step, share] of [1, 0.75, 0.55, 0.4].entries()) {
    const height = largest(upwards) * share, [a, b] = upwards ? [height, long * height] : [long * height, height];
    // Small text costs as much as a line through it.
    const cost = (1 - height / size) * 4 + step * 0.1 + (upwards ? 0.5 : 0);
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const at = { x: middle.x + (w - a) * i / 8, y: middle.y + (h - b) * j / 8 }, clear = around(at, a + height * 0.4, b + height * 0.4);
      const total = cost + (Math.abs(i) + Math.abs(j)) * 0.05;
      if (total >= least || near.some(text => meets(text, clear))) continue;
      let crossed = total;
      // Inside something smaller, the name would seem to belong to that.
      for (const other of lines) if (meets(other, clear) && !(inside(clear, other) && area(other) > area(box))) crossed += 3;
      if (crossed < least) { least = crossed; best = { at, height, upwards }; }
    }
  }
  if (best) return best;
  // Things that cover each other completely, such as a lamp above another: the name goes beside them.
  const height = Math.max(size * 0.3, largest(false)), a = long * height;
  for (let ring = 0; ring < 40; ring++) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const at = { x: middle.x + dx * ((right - left + a) / 2 + height * (1 + ring)), y: middle.y + dy * ((bottom - top) / 2 + height * (1 + ring)) };
    const clear = around(at, a + height * 0.4, height * 1.4);
    if (!texts.some(text => meets(text, clear))) return { at, height, upwards: false };
  }
  return { at: middle, height, upwards: false };
}

function furniture(to: Drawing, items: readonly Item[], texts: Edges[], size: number, name: (item: Item) => string) {
  const all = items.map(item => {
    const { kind, rotation, footprint: [x, y, w, h] } = furnitureForm(item), box = edges(furnitureBounds(item)), dashed = hangs(item);
    const middle = { x: x + w / 2, y: y + h / 2 }, round = ROUND.has(kind);
    // The first two corners are the ends of the back. Quarter turns stay exact without sines.
    const turned = (dx: number, dy: number): Point => {
      const [u, v] = rotation === 90 ? [-dy, dx] : rotation === 180 ? [-dx, -dy] : rotation === 270 ? [dy, -dx] : [dx, dy];
      return { x: middle.x + u, y: middle.y + v };
    };
    const inset = Math.min(60, h * 0.15);
    if (round && w === h) to.circle("FURNITURE", middle, w / 2, dashed);
    else if (round) to.closed("FURNITURE", Array.from({ length: 48 }, (_, i) => turned(w / 2 * Math.cos(i * Math.PI / 24), h / 2 * Math.sin(i * Math.PI / 24))), dashed);
    else {
      to.closed("FURNITURE", [turned(-w / 2, -h / 2), turned(w / 2, -h / 2), turned(w / 2, h / 2), turned(-w / 2, h / 2)], dashed);
      if (!liesFlat(item)) to.line("FURNITURE", turned(-w / 2, inset - h / 2), turned(w / 2, inset - h / 2), dashed);
    }
    return { item, box, margin: round ? Math.min(w, h) * 0.08 : inset * 1.3 };
  });
  // Small things have the least choice, so they come first.
  for (const { item, box, margin } of all.toSorted((a, b) => area(a.box) - area(b.box))) {
    const label = oneLine(name(item));
    if (!label) continue;
    const { at, height, upwards } = nameSpot(label, box, margin, size, texts, all.flatMap(other => other.item === item ? [] : [other.box]));
    const long = wide(label) * height;
    texts.push(upwards ? around(at, height, long) : around(at, long, height));
    to.text("FURNITURE", label, at, height, upwards);
  }
}

/**
 * Switches and sockets on their walls: a circle with a lever for one that has switches, and half a circle for all others.
 * The number and the height stand in the room beside them, clear of each other and of the names of the rooms.
 */
function plates(to: Drawing, all: readonly Numbered[], walls: readonly Edges[], texts: Edges[], size: number, length: (mm: number) => string) {
  const r = size * 0.4, high = size * 0.8, low = size * 0.55, layer = "ELECTRICAL";
  const signs = all.map(({ spot: { x, y, nx, ny } }) => around({ x: x + nx * r, y: y + ny * r }, r * 2.4, r * 2.4));
  for (const { plate, spot, number, face } of all) {
    /** A point beside the wall, `u` along it and `v` into the room. */
    const point = (u: number, v: number): Point => ({ x: spot.x + spot.nx * v + spot.ny * u, y: spot.y + spot.ny * v + spot.nx * u });
    if (plate.modules.some(({ kind }) => kind === "switch" || kind === "fan")) {
      to.circle(layer, point(0, r), r);
      to.line(layer, point(0, r), point(r * 1.6, r * 2.6));
    } else {
      to.line(layer, point(-r, 0), point(r, 0));
      to.quarter(layer, spot, r, point(-r, 0), point(0, r));
      to.quarter(layer, spot, r, point(0, r), point(r, 0));
      to.line(layer, point(0, r), point(0, r * 1.8));
    }
    const name = String(number), height = length(plate.height), w = Math.max(wide(name) * high, wide(height) * low), h = high + low * 1.4;
    const [along, deep] = spot.horizontal ? [w, h] : [h, w];
    let best = point(0, r * 2.8 + deep / 2), least = Infinity;
    for (let step = 0; step <= 24; step++) for (let shift = -12; shift <= 12; shift++) {
      const u = shift * (along + size * 0.2) / 6, v = r * 2.8 + deep / 2 + step * size * 0.25, far = Math.abs(u) + v;
      if (far >= least) continue;
      const at = point(u, v), box = around(at, w + size * 0.2, h + size * 0.2);
      if (texts.some(text => meets(text, box))) continue;
      const cost = far + (signs.some(sign => meets(sign, box)) ? size * 8 : 0) + (walls.some(wall => meets(wall, box)) ? size * 30 : 0) + (face && !contains(face.outline, at) ? size * 30 : 0);
      if (cost < least) { least = cost; best = at; }
    }
    // A line leads to a number that had to move away.
    const away = { x: best.x - spot.x, y: best.y - spot.y }, aside = Math.abs(spot.horizontal ? away.x : away.y), out = Math.abs(spot.horizontal ? away.y : away.x);
    if (aside > along / 2 + r || out > r * 4 + deep / 2) {
      const near = around(best, w, h), from = point(0, r * 1.8);
      to.line(layer, from, { x: Math.max(near[0], Math.min(near[2], from.x)), y: Math.max(near[1], Math.min(near[3], from.y)) });
    }
    texts.push(around(best, w + size * 0.2, h + size * 0.2));
    to.text(layer, name, { x: best.x, y: best.y - h / 2 + high / 2 }, high);
    to.text(layer, height, { x: best.x, y: best.y + h / 2 - low / 2 }, low);
  }
}

/**
 * The plan as a DXF drawing at 1:1, in millimetres or inches, with the lower left outer corner of the home at 0,0.
 * `name` tells what an item is called, which is its kind otherwise.
 */
export function planDxf(plan: Plan, view: ReturnType<typeof analyze>, options: { readonly unit: "mm" | "in"; readonly name?: (item: Item) => string }): string {
  const inches = options.unit === "in", scale = inches ? 25.4 : 1;
  const solids = [...view.solids.values()].flat(), built = [...solids, ...view.cuts.values()];
  // Without walls the furniture tells where the drawing is.
  const all = bounds((built.length ? built : plan.items.map(furnitureBounds)).flatMap(corners));
  const home: Edges = Number.isFinite(all.minX) ? [all.minX, all.minY, all.maxX, all.maxY] : [0, 0, 0, 0];
  const [left, top, right, bottom] = home, to = drawing(left, bottom, scale), texts: Edges[] = [], outside: Edges[] = plan.items.map(item => edges(furnitureBounds(item)));
  const standing: Edges[] = plan.items.filter(item => !hangs(item)).map(item => edges(furnitureBounds(item)));
  // Readable on paper at 1:50 for a small home and at 1:100 for a large one.
  const size = Math.round(Math.max(100, Math.min(250, Math.max(right - left, bottom - top) / 100)) / 10) * 10;

  for (const outline of outlines(solids)) to.closed("WALLS", outline);
  const hosts = new Map(plan.walls.map(wall => [wall.id, axis(wall).horizontal]));
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id), horizontal = hosts.get(opening.host) === true;
    if (!cut) continue;
    const [x, y, w, h] = cut;
    /** A line along the wall, at a share of its thickness. */
    const lengthwise = (layer: Layer, share: number, dashed?: boolean) => horizontal
      ? to.line(layer, { x, y: y + h * share }, { x: x + w, y: y + h * share }, dashed) : to.line(layer, { x: x + w * share, y }, { x: x + w * share, y: y + h }, dashed);
    if (opening.kind === "window") {
      to.closed("WINDOWS", corners(cut));
      for (const share of [0.35, 0.65]) lengthwise("WINDOWS", share);
    } else if (opening.kind === "door") {
      const { pivot, tip, closed, radius } = doorGeometry(opening, cut, horizontal);
      to.line("DOORS", pivot, tip);
      to.quarter("DOORS", pivot, radius, tip, closed);
      const swept = bounds([pivot, tip, closed]);
      const door: Edges = [swept.minX, swept.minY, swept.maxX, swept.maxY];
      outside.push(door);
      standing.push(door);
    } else for (const share of [0, 1]) lengthwise("DOORS", share, true); // the wall above a passage
  }

  for (const { room, outline, areaMm2 } of view.faces) {
    if (!room) continue;
    const name = oneLine(room.name), floor = inches ? `${squareFeet(areaMm2).toFixed(1)} sq ft` : `${metresSquared(areaMm2).toFixed(2)} m²`;
    // The name stands above the anchor and the area on it, as in the studio, where people move the anchor to a free spot.
    const { x, y } = room.anchor, long = Math.max(wide(name), wide(floor) * 0.8), box = (h: number): Edges => [x - long * h / 2, y - h * 1.8, x + long * h / 2, y + h];
    // The largest size that stays in the room and has the fewest edges of furniture and door swings through it.
    // Lamps hang in the middle of most rooms, so their dashes do not count.
    let height = 0, fewest = Infinity;
    for (let h = size * 1.3; h > size * 0.1 && (!height || h >= 120); h *= 0.92) {
      const label = box(h);
      if (!within(outline, label)) continue;
      const crossed = standing.filter(other => meets(other, label) && !inside(label, other)).length;
      if (crossed < fewest) { fewest = crossed; height = h; }
    }
    height ||= size * 0.1;
    to.text("ROOMS", name, { x, y: y - height * 1.2 }, height);
    to.text("ROOMS", floor, { x, y: y + height * 0.4 }, height * 0.8);
    texts.push(box(height));
  }
  const length = inches ? feetAndInches : (mm: number) => String(Math.round(mm * 10) / 10), numbered = numberedPlates(plan, view);
  plates(to, numbered, solids.map(edges), texts, size, length);
  furniture(to, plan.items, texts, size * 0.6, item => options.name?.(item) ?? furnitureKind(item) ?? "");

  const rows = chains(plan, view);
  for (const side of ["top", "left", "bottom", "right"] as const) measurements(to, side, rows.filter(chain => chain.side === side), home, outside, size, length);

  // Below everything else, from the left edge of the home.
  let below = Number.isFinite(to.extent.bottom) ? to.extent.bottom + size : 0;
  for (const note of [NOTE, ...numbered.length ? PLATES_NOTES : [], `Drawn in ${inches ? "inches" : "millimetres"} at scale 1:1`]) {
    below += size * 2;
    to.note("NOTES", note, { x: left, y: below }, size);
  }
  return file(to, scale, inches, numbered.length ? { ...LAYERS, ...PLATES } : LAYERS);
}

/** The entities with everything that has to come before them. */
function file({ out, extent, place }: Drawing, scale: number, inches: boolean, layers: Readonly<Record<string, number>>): string {
  const [x, y] = place({ x: extent.left, y: extent.bottom }), [u, v] = place({ x: extent.right, y: extent.top });
  const head: (string | number)[] = [];
  const add = (...pairs: (string | number)[]) => { for (const value of pairs) head.push(typeof value === "number" ? formatNumber(value) : value); };
  const table = (name: string, count: number, body: () => void) => { add(0, "TABLE", 2, name, 70, count); body(); add(0, "ENDTAB"); };
  add(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009");
  // R12 did not know this one, but the programs of today read it here too.
  add(9, "$INSUNITS", 70, inches ? 1 : 4);
  add(9, "$EXTMIN", 10, x, 20, y, 30, 0, 9, "$EXTMAX", 10, u, 20, v, 30, 0, 0, "ENDSEC", 0, "SECTION", 2, "TABLES");
  // The view that AutoCAD opens with: the whole drawing.
  table("VPORT", 1, () => add(0, "VPORT", 2, "*ACTIVE", 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, (x + u) / 2, 22, (y + v) / 2, 13, 0, 23, 0, 14, 1, 24, 1, 15, 0, 25, 0,
    16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, Math.max(v - y, (u - x) / 1.6) * 1.05, 41, 1.6, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 1, 75, 0, 76, 0, 77, 0, 78, 0));
  table("LTYPE", 2, () => {
    add(0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, 0);
    add(0, "LTYPE", 2, "DASHED", 70, 0, 3, "__ __ __ __", 72, 65, 73, 2, 40, 120 / scale, 49, 75 / scale, 49, -45 / scale);
  });
  table("LAYER", Object.keys(layers).length + 1, () => {
    for (const [name, colour] of [["0", 7] as const, ...Object.entries(layers)]) add(0, "LAYER", 2, name, 70, 0, 62, colour, 6, "CONTINUOUS");
  });
  // Arial has the letters of most languages, unlike the line fonts of R12.
  table("STYLE", 1, () => add(0, "STYLE", 2, "STANDARD", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 100 / scale, 3, "arial.ttf", 4, ""));
  add(0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  return `${head.join("\r\n")}\r\n${out.length ? `${out.join("\r\n")}\r\n` : ""}0\r\nENDSEC\r\n0\r\nEOF\r\n`;
}
