import { doorGeometry, handing, intersectsSwing } from "../plan/door.ts";
import { analyze, type Edit } from "../plan/engine.ts";
import { furnitureBounds, furnitureClashes, furnitureForm, furnitureHeights, furnitureHitsWall, furnitureKind, furnitureObstacleBoxes } from "../plan/furniture.ts";
import { axis, bounds, contains, labelPoint } from "../plan/geometry.ts";
import type { Box, FurnitureKind, Item, Module, Opening, Plan, Plate, Point, Wall } from "../plan/model.ts";
import { feeds, hasRoomFor, hiddenBy, PLUGGED, plateFace, plateFits, plateNear, plateSpot, pluggedPart, roomAt, slidePlate, type Spot, stretchesOn } from "../plan/plates.ts";
import { backOf } from "./place.ts";

type View = ReturnType<typeof analyze>;
type Face = View["faces"][number];

/** What somebody wants to have that the plan does not show yet. */
export const WISHES = ["bedroom-ac", "living-ac", "fans", "heater", "tv", "wifi"] as const;
export type Wish = typeof WISHES[number];

/** Usual heights in millimetres above the floor, from a trade guide for homes in India. An electrician has the last word. */
export const USUAL_MM = {
  board: 1200, bedside: 750, socket: 300, desk: 950, counter: 1220, basin: 1200, fridge: 450, washer: 1000, hob: 500, tv: 1000, wifi: 900, heater: 2000, ac: 2250,
} as const;

// What a room is for -------------------------------------------------------------------------------

export type Use = "bedroom" | "bath" | "kitchen" | "living" | "hall";
const NAMED: Readonly<Record<Use, RegExp>> = {
  bedroom: /bed|guest room|kids|children|nursery/i, bath: /bath|toilet|\bwc\b|wash ?room|shower|powder/i, kitchen: /kitchen|pantry/i, living: /living|lounge|sitting|drawing|family|\btv\b/i, hall: /\bhall\b|hallway|entry|entrance|foyer|corridor|passage|lobby/i,
};
const SHOWN: Readonly<Record<Exclude<Use, "hall">, readonly FurnitureKind[]>> = { bedroom: ["bed"], bath: ["toilet", "shower", "bathtub"], kitchen: ["hob-counter", "sink-counter"], living: ["sofa"] };

const middle = (item: Item): Point => { const [x, y, w, h] = furnitureBounds(item); return { x: Math.round(x + w / 2), y: Math.round(y + h / 2) }; };
export const itemsIn = (plan: Plan, { outline }: Face) => plan.items.filter(item => contains(outline, middle(item)));
/** What a room is for, by its furniture first and by its name where there is none. A living room can be a kitchen as well. */
export function usesOf(plan: Plan, face: Face): ReadonlySet<Use> {
  const kinds = new Set(itemsIn(plan, face).map(furnitureKind)), found = new Set<Use>();
  for (const [use, shown] of Object.entries(SHOWN) as [Exclude<Use, "hall">, readonly FurnitureKind[]][]) if (shown.some(kind => kinds.has(kind))) found.add(use);
  if (!found.size) for (const [use, name] of Object.entries(NAMED) as [Use, RegExp][]) if (name.test(face.room?.name ?? "")) { found.add(use); break; }
  return found;
}

/** Lamps that are fixed to a ceiling or wall, so that only a switch turns them on. */
const FIXED: ReadonlySet<FurnitureKind | undefined> = new Set<FurnitureKind>(["ceiling-light", "pendant", "bar-pendants", "chandelier", "wall-light", "mirror-light"]);
/** Pieces with a lamp that has a plug. */
const STANDING: ReadonlySet<FurnitureKind | undefined> = new Set<FurnitureKind>(["nightstand", "side-table", "table-lamp", "floor-lamp"]);
export const isLamp = (item: Item) => { const kind = furnitureKind(item); return FIXED.has(kind) || STANDING.has(kind); };

/** Which of the wishes still make sense in this home, and are not there already. */
export function openWishes(plan: Plan, view: View): readonly Wish[] {
  const rooms = view.faces.map(face => ({ uses: usesOf(plan, face), kinds: new Set(itemsIn(plan, face).map(furnitureKind)) }));
  const lacks = (use: Use, ...kinds: FurnitureKind[]) => rooms.some(room => room.uses.has(use) && !kinds.some(kind => room.kinds.has(kind)));
  return WISHES.filter(wish => {
    if (wish === "bedroom-ac") return lacks("bedroom", "air-conditioner");
    if (wish === "living-ac") return lacks("living", "air-conditioner");
    if (wish === "fans") return lacks("bedroom", "ceiling-fan") || lacks("living", "ceiling-fan");
    if (wish === "heater") return lacks("bath", "water-heater");
    if (wish === "tv") return rooms.some(({ kinds }) => kinds.has("sofa") && !kinds.has("tv") && !kinds.has("tv-unit"));
    return rooms.length > 0 && !plan.plates?.some(({ modules, suggested }) => !suggested && modules.some(({ kind }) => kind === "network"));
  });
}

// Finding places -----------------------------------------------------------------------------------

const TURNS = [0, 90, 180, 270] as const;
/** The way to the right of someone who faces the front of an item, and the way to its back, by the side of its back. */
const RIGHT = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const, BACK = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
interface Stand { readonly x: number; readonly y: number; readonly right: readonly [number, number]; readonly back: readonly [number, number]; readonly w: number; readonly d: number }
function stand(item: Item): Stand {
  const [x, y, w, h] = furnitureBounds(item), turn = backOf({ kind: furnitureKind(item) as FurnitureKind, rotation: furnitureForm(item).rotation });
  return { x: x + w / 2, y: y + h / 2, right: RIGHT[turn], back: BACK[turn], w: turn % 2 ? h : w, d: turn % 2 ? w : h };
}

/** The wall faces of a room, as `Spot`s say where they look. */
interface Side { readonly wall: Wall; readonly side: Plate["side"]; readonly nx: number; readonly ny: number; readonly at: number; readonly outside: boolean }

/** A plate belongs to a piece that stands no farther from its wall. */
const ARM_MM = 700;

/** Collects what is suggested. Each step sees the furniture and plates that the steps before it brought. */
class Home {
  plan: Plan;
  view: View;
  readonly edits: Edit[] = [];
  readonly #id: (kind: string) => string;
  constructor(plan: Plan, id: (kind: string) => string) {
    this.plan = plan;
    this.view = analyze(plan);
    this.#id = id;
  }
  get plates() { return this.plan.plates ?? []; }

  /** Nothing here moves a wall, so the rooms stay as they are and the engine checks everything once at the end. */
  add(modules: readonly Module[], find: (plate: Plate) => Plate | undefined): Plate | undefined {
    const plate = find({ id: this.#id("plate"), host: "", side: "positive", offset: 0, height: 0, modules, suggested: true });
    if (!plate || hiddenBy(this.plan, plate) || this.crowds(plate)) return undefined;
    this.plan = { ...this.plan, plates: [...this.plates, plate] };
    this.edits.push({ type: "createPlate", plate });
    return plate;
  }
  /** Whether another plate is in the same place. */
  crowds(plate: Plate) {
    const spot = plateSpot(this.plan, plate), { width, height } = plateFace(plate);
    return this.plates.some(other => {
      const its = plateSpot(this.plan, other), size = plateFace(other);
      return its.nx === spot.nx && its.ny === spot.ny && Math.abs(its.x - spot.x) < (spot.horizontal ? (width + size.width) / 2 + 20 : 1) && Math.abs(its.y - spot.y) < (spot.horizontal ? 1 : (width + size.width) / 2 + 20) && Math.abs(other.height - plate.height) < (height + size.height) / 2 + 20;
    });
  }
  /** Puts more on a suggested switchboard that is right beside a point, so that no two of them sit next to each other. */
  join(modules: readonly Module[], at: Point, room: Face, facing: readonly [number, number], within: number): Plate | undefined {
    for (const plate of this.plates) {
      const spot = plateSpot(this.plan, plate);
      if (!plate.suggested || plate.height !== USUAL_MM.board || spot.nx !== facing[0] || spot.ny !== facing[1] || Math.hypot(spot.x - at.x, spot.y - at.y) > within || roomAt(this.view, spot) !== room) continue;
      const runs = (module: Module) => [...module.runs ?? []].sort().join(), more = modules.filter(module => module.kind === "socket" ? !plate.modules.some(({ kind }) => kind === "socket") : !plate.modules.some(own => own.kind === module.kind && runs(own) === runs(module)));
      if (!more.length) return plate;
      // Its sockets stay at the end.
      const last = plate.modules.filter(({ kind }) => kind === "socket"), all = [...plate.modules.filter(({ kind }) => kind !== "socket"), ...more, ...last];
      if (!hasRoomFor({ modules: all.slice(0, -1) }, (all.at(-1) as Module).kind)) continue;
      const others = this.plates.filter(other => other !== plate), next = slidePlate(this.plan, this.view, { ...plate, modules: all }, spot.along, 10);
      if (!next || hiddenBy(this.plan, next)) continue;
      const kept = this.plan;
      this.plan = { ...kept, plates: others };
      if (this.crowds(next)) { this.plan = kept; continue; }
      this.plan = { ...kept, plates: this.plates.length ? kept.plates?.map(other => other === plate ? next : other) ?? [] : [next] };
      this.edits.splice(this.edits.findIndex(edit => edit.type === "createPlate" && edit.plate === plate), 1, { type: "createPlate", plate: next });
      return next;
    }
    return undefined;
  }
  /** Places a plate near a point, on the wall that looks the given way. It may give way by `most` millimetres. */
  near(modules: readonly Module[], height: number, at: Point, room: Face, most: number, facing?: readonly [number, number]): Plate | undefined {
    for (const off of [0, 100, -100, 200, -200, 300, -300, 450, -450, 600, -600]) {
      if (Math.abs(off) > most) break;
      const made = this.add(modules, plate => {
        const spots = this.sides(room).filter(({ nx, ny }) => !facing || nx === facing[0] && ny === facing[1]).flatMap(({ wall, side }) => {
          const run = axis(wall), placed = slidePlate(this.plan, this.view, { ...plate, host: wall.id, side, height }, at[run.along] + off, 10);
          if (!placed) return [];
          const spot = plateSpot(this.plan, placed);
          return roomAt(this.view, spot) === room ? [{ placed, along: Math.abs(spot.along - at[run.along] - off), far: Math.abs(spot[run.across] - at[run.across]) }] : [];
        }).filter(({ along, far }) => along <= Math.max(60, most) && far <= ARM_MM).sort((a, b) => a.far + a.along - b.far - b.along);
        return spots[0]?.placed;
      });
      if (made) return made;
    }
    return undefined;
  }
  addItem(item: Omit<Item, "id">): Item {
    const made = { ...item, id: this.#id("item") };
    this.plan = { ...this.plan, items: [...this.plan.items, made] };
    this.edits.push({ type: "createItem", item: made });
    return made;
  }

  readonly #sides = new Map<Face, readonly Side[]>();
  sides(room: Face): readonly Side[] {
    const known = this.#sides.get(room);
    if (known) return known;
    const found = this.plan.walls.flatMap(wall => (["negative", "positive"] as const).flatMap((side): Side[] => {
      const run = axis(wall), way = side === "positive" ? 1 : -1, at = run.at + way * wall.thickness / 2, [nx, ny] = run.horizontal ? [0, way] : [way, 0];
      const spots = (sign: 1 | -1) => [0.02, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 0.98].map(share => {
        const along = run.min + (run.max - run.min) * share, off = run.at + sign * way * (wall.thickness / 2 + 1);
        return run.horizontal ? { x: along, y: off } : { x: off, y: along };
      });
      if (!spots(1).some(spot => contains(room.outline, spot))) return [];
      return [{ wall, side, nx, ny, at, outside: !spots(-1).some(spot => this.view.faces.some(({ outline }) => contains(outline, spot))) }];
    }));
    this.#sides.set(room, found);
    return found;
  }

  #obstacles: readonly Box[] | undefined;
  /** Whether something can hang here: clear of walls and windows, and of everything else in its height. */
  hangs(item: Item) {
    this.#obstacles ??= furnitureObstacleBoxes(this.plan, [...this.view.solids.values()].flat(), this.view.cuts);
    return !furnitureHitsWall(item, this.#obstacles) && !furnitureClashes({ items: [...this.plan.items, item] }, item).length;
  }
  /** Hangs something on a wall of a room, in the place with the least that speaks against it. */
  hang(kind: FurnitureKind, [w, d]: readonly [number, number], room: Face, against: (spot: Spot, side: Side) => number | undefined): Item | undefined {
    const [low, high] = furnitureHeights({ id: "", kind, footprint: [0, 0, w, d] });
    const places = this.sides(room).flatMap(side => {
      const { wall, nx, ny, at } = side, run = axis(wall), rotation = TURNS[BACK.findIndex(([x, y]) => x === -nx && y === -ny)] as 0 | 90 | 180 | 270;
      return stretchesOn(this.plan, this.view, wall, side.side, { width: w + 2 * 40, height: (low + high) / 2, tall: high - low }).flatMap(({ from, to }) => {
        const steps = Math.max(1, Math.ceil((to - from) / 100));
        return Array.from({ length: steps + 1 }, (_, i) => {
          const along = Math.round(from + (to - from) * i / steps), spot: Spot = run.horizontal ? { x: along, y: at, nx, ny, horizontal: true, along } : { x: at, y: along, nx, ny, horizontal: false, along };
          const x = spot.x + nx * d / 2, y = spot.y + ny * d / 2, item: Item = { id: "", kind, rotation, footprint: [Math.round((x - w / 2) * 2) / 2, Math.round((y - d / 2) * 2) / 2, w, d] };
          return { item, spot, cost: against(spot, side) };
        });
      });
    }).filter((place): place is typeof place & { cost: number } => place.cost !== undefined).sort((a, b) => a.cost - b.cost);
    const found = places.find(({ item, spot }) => roomAt(this.view, spot) === room && this.hangs(item))?.item;
    if (!found) return undefined;
    const { id: _, ...rest } = found;
    return this.addItem(rest);
  }
}

// What goes where ----------------------------------------------------------------------------------

const on = (kind: "switch" | "fan", items: readonly Item[]): Module => items.length ? { kind, runs: items.map(({ id }) => id) } : { kind };
const SOCKET: Module = { kind: "socket" }, USB: Module = { kind: "usb" }, POWER: Module = { kind: "power" };

/** A door or passage as one of its rooms sees it. */
interface Way { readonly opening: Opening; readonly room: Face; readonly other: Face | undefined; readonly wall: Wall; readonly nx: number; readonly ny: number; /** The two jambs, first the one where the handle is. */ readonly jambs: readonly [number, number] }
function waysInto({ plan, view }: Home, room: Face): Way[] {
  return plan.openings.flatMap((opening): Way[] => {
    const cut = view.cuts.get(opening.id), wall = plan.walls.find(({ id }) => id === opening.host);
    if (!cut || !wall || opening.kind === "window") return [];
    const run = axis(wall), [x, y, w, h] = cut, from = run.horizontal ? x : y, to = from + opening.width, half = wall.thickness / 2 + 1;
    const beyond = (way: 1 | -1) => { const p = run.horizontal ? { x: x + w / 2, y: run.at + way * half } : { x: run.at + way * half, y: y + h / 2 }; return view.faces.find(({ outline }) => contains(outline, p)); };
    return ([1, -1] as const).flatMap((way): Way[] => {
      const other = beyond(-way as 1 | -1);
      if (beyond(way) !== room || other === room) return [];
      const last = opening.kind === "door" && handing(opening, run.horizontal).hinge === "max";
      return [{ opening, room, other, wall, nx: run.horizontal ? 0 : way, ny: run.horizontal ? way : 0, jambs: last ? [from, to] : [to, from] }];
    });
  });
}
/** Puts switches beside a door, on the side of its handle if it can. Where furniture stands there, the next walls are tried. */
function beside(home: Home, { opening, wall, nx, ny, jambs, room }: Way, modules: readonly Module[]): Plate | undefined {
  const { width } = plateFace({ modules }), { plan, view } = home, run = axis(wall), cut = view.cuts.get(opening.id), face = run.at + (nx + ny) * wall.thickness / 2;
  const [handle, hinge] = jambs, out = Math.sign(handle - hinge), off = width / 2 + 80;
  const spot = (along: number, away = 0): Point => run.horizontal ? { x: along, y: face + ny * away } : { x: face + nx * away, y: along };
  for (const [jamb, way] of [[handle, out], [hinge, -out]] as const) {
    const made = home.join(modules, spot(jamb + way * off), room, [nx, ny], 700) ?? home.near(modules, USUAL_MM.board, spot(jamb + way * off), room, 450, [nx, ny]);
    if (made) return made;
  }
  // The wall around the corner, out of the way of the open door.
  const door = opening.kind === "door" && cut ? doorGeometry(opening, cut, run.horizontal) : undefined;
  for (const [jamb, way] of [[handle, out], [hinge, -out]] as const) for (const away of [250, 600, 950, 1300]) {
    const made = home.near(modules, USUAL_MM.board, spot(jamb + way * 200, away), room, 200, run.horizontal ? [-way, 0] : [0, -way]);
    if (!made) continue;
    const at = plateSpot(plan, made);
    if (door && intersectsSwing(door, [at.x + at.nx * 60 - 30, at.y + at.ny * 60 - 30, 60, 60])) { home.edits.pop(); home.plan = { ...home.plan, plates: home.plates.slice(0, -1) }; continue; }
    return made;
  }
  // In a room with little free wall it is the nearest place that there is.
  const from = spot((handle + hinge) / 2), size = plateFace({ modules });
  const places = home.sides(room).flatMap(({ wall, side }) => stretchesOn(plan, view, wall, side, { width: size.width, height: USUAL_MM.board, tall: size.height }).flatMap(part => {
    const { start, sign } = axis(wall);
    return Array.from({ length: Math.floor((part.to - part.from) / 50) + 1 }, (_, i) => { const seat = { host: wall.id, side, offset: Math.round((Math.round(part.from + i * 50) - start) * sign), height: USUAL_MM.board }, at = plateSpot(plan, seat); return { seat, at, far: Math.hypot(at.x - from.x, at.y - from.y) }; });
  })).filter(({ at }) => roomAt(view, at) === room).sort((a, b) => a.far - b.far);
  for (const { seat } of places) { const made = home.add(modules, plate => plateFits(plan, view, { ...plate, ...seat }) ? { ...plate, ...seat } : undefined); if (made) return made; }
  return undefined;
}

/** The fixed lamps of a room. Those of one kind share a switch, and the longest lists come first. */
function lampGroups(home: Home, room: Face): Item[][] {
  const groups = new Map<FurnitureKind | undefined, Item[]>();
  for (const item of itemsIn(home.plan, room)) if (FIXED.has(furnitureKind(item))) groups.set(furnitureKind(item), [...groups.get(furnitureKind(item)) ?? [], item]);
  return [...groups.values()];
}
const ofKind = (home: Home, room: Face, ...kinds: FurnitureKind[]) => itemsIn(home.plan, room).filter(item => kinds.includes(furnitureKind(item) as FurnitureKind));

/** Machines, air conditioners, fans and screens that somebody will have. */
function furnish(home: Home, uses: ReadonlyMap<Face, ReadonlySet<Use>>, wishes: ReadonlySet<Wish>) {
  for (const [room, use] of uses) {
    const has = (kind: FurnitureKind) => ofKind(home, room, kind).length > 0, box = bounds(room.outline), centre = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
    const sofa = ofKind(home, room, "sofa")[0], bed = ofKind(home, room, "bed")[0];
    if (wishes.has("tv") && sofa && !has("tv") && !has("tv-unit")) {
      const { x, y, back: [bx, by], d } = stand(sofa);
      home.hang("tv", [1230, 60], room, ({ x: u, y: v, nx, ny }) => {
        // It looks at the sofa, from in front of it.
        if (nx !== bx || ny !== by) return undefined;
        const away = Math.abs(bx ? u - x : v - y) - d / 2, aside = Math.abs(bx ? v - y : u - x);
        return (bx ? (u - x) * bx : (v - y) * by) < 0 && away > 1300 && away < 7000 && aside < 1500 ? aside : undefined;
      });
    }
    if ((use.has("bedroom") && wishes.has("bedroom-ac") || !use.has("bedroom") && use.has("living") && wishes.has("living-ac")) && !has("air-conditioner")) {
      const seat = bed ?? sofa, sits = seat && stand(seat), feet = bed && sits ? { x: sits.x - sits.back[0] * (sits.d / 2 + 300), y: sits.y - sits.back[1] * (sits.d / 2 + 300) } : sits ?? centre;
      home.hang("air-conditioner", [900, 220], room, ({ x, y, nx, ny }, { outside }) => {
        const far = Math.abs(nx ? y - feet.y : x - feet.x);
        // The pipe to the unit outside stays short, and nobody has the cold air on their head.
        const blows = sits && nx === -sits.back[0] && ny === -sits.back[1] ? 1600 : 0;
        return (outside ? 0 : 900) + blows + far / 4;
      });
    }
    if (wishes.has("fans") && (use.has("bedroom") || use.has("living")) && !has("ceiling-fan")) {
      const seat = !bed && sofa ? stand(sofa) : undefined, wanted = seat ? { x: seat.x - seat.back[0] * (seat.d / 2 + 700), y: seat.y - seat.back[1] * (seat.d / 2 + 700) } : contains(room.outline, centre) ? centre : labelPoint(room.outline);
      for (const size of [1200, 900]) {
        const spots: Point[] = [], least = size / 2 + 300;
        for (let x = Math.ceil((box.minX + least) / 50) * 50; x <= box.maxX - least; x += 50) for (let y = Math.ceil((box.minY + least) / 50) * 50; y <= box.maxY - least; y += 50) spots.push({ x, y });
        const made = spots.sort((a, b) => Math.hypot(a.x - wanted.x, a.y - wanted.y) - Math.hypot(b.x - wanted.x, b.y - wanted.y)).map((p): Item => ({ id: "", kind: "ceiling-fan", rotation: 0, footprint: [p.x - size / 2, p.y - size / 2, size, size] }))
          .find(item => { const [x, y, w, h] = item.footprint; return [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].every(([px = 0, py = 0]) => contains(room.outline, { x: px, y: py })) && home.hangs(item); });
        if (!made) continue;
        const { id: _, ...item } = made;
        home.addItem(item);
        break;
      }
    }
    if (use.has("bath") && wishes.has("heater") && !has("water-heater")) {
      const wet = ofKind(home, room, "bathtub", "shower").map(middle), sink = ofKind(home, room, "vanity").map(middle);
      const nearest = (all: readonly Point[], x: number, y: number) => Math.min(...all.map(p => Math.hypot(p.x - x, p.y - y)));
      // Out of reach of the water, and not over the head of whoever washes their hands.
      home.hang("water-heater", [400, 400], room, ({ x, y }) => (wet.length ? Math.max(0, 1500 - nearest(wet, x, y)) : 0) + (sink.length ? Math.max(0, 900 - nearest(sink, x, y)) : 0) + Math.min(...[box.minX, box.maxX].map(edge => Math.abs(edge - x))) / 20 + Math.min(...[box.minY, box.maxY].map(edge => Math.abs(edge - y))) / 20);
    }
  }
}

/** Sockets for one machine each. */
function plugIn(home: Home, room: Face) {
  for (const item of itemsIn(home.plan, room)) {
    const kind = furnitureKind(item);
    if (!PLUGGED.has(kind) || home.plates.some(plate => feeds(home.plan, home.view, plate, item))) continue;
    const [x, y, w, h] = pluggedPart(item), { back: [bx, by], right: [rx, ry] } = stand(item), at = { x: x + w / 2 + bx * w / 2, y: y + h / 2 + by * h / 2 }, facing = [-bx, -by] as const;
    const wide = Math.abs(rx) * w + Math.abs(ry) * h, next = (gap: number, way: 1 | -1) => ({ x: at.x + way * rx * (wide / 2 + gap), y: at.y + way * ry * (wide / 2 + gap) });
    const put = (modules: readonly Module[], height: number, spots: readonly Point[]) => { for (const spot of spots) { const made = home.near(modules, height, spot, room, 200, facing); if (made && feeds(home.plan, home.view, made, item)) return; } };
    if (kind === "air-conditioner") put([POWER], USUAL_MM.ac, [next(110, 1), next(110, -1)]);
    else if (kind === "water-heater") put([POWER], USUAL_MM.heater, [next(110, 1), next(110, -1)]);
    else if (kind === "tv" || kind === "tv-unit") put([{ kind: "tv" }, { kind: "network" }, SOCKET, SOCKET], USUAL_MM.tv, [at]);
    else if (kind === "washing-machine") put([POWER], USUAL_MM.washer, [at, next(110, 1), next(110, -1)]);
    else put([POWER], kind === "fridge" ? USUAL_MM.fridge : USUAL_MM.hob, [at, next(110, 1), next(110, -1)]);
  }
}

/** On both sides of a bed. With a nightstand there is a lamp to switch. */
function bedsides(home: Home, room: Face) {
  const tables = ofKind(home, room, "nightstand");
  for (const bed of ofKind(home, room, "bed")) {
    const { x, y, w, d, right: [rx, ry], back: [bx, by] } = stand(bed), heads: Point[] = [], before = home.plates;
    for (const way of [1, -1] as const) {
      const head = { x: x + bx * d / 2 + way * rx * (w / 2 + 250), y: y + by * d / 2 + way * ry * (w / 2 + 250) };
      heads.push({ x: x + bx * (d / 2 + 120) + way * rx * w / 2, y: y + by * (d / 2 + 120) + way * ry * w / 2 });
      const table = tables.find(item => { const at = middle(item); return Math.hypot(at.x - head.x, at.y - head.y) < 700; }), at = table ? middle(table) : { x: head.x - way * rx * 120, y: head.y - way * ry * 120 };
      // A switchboard at the bed can do this as well.
      if (home.join(table ? [on("switch", [table]), SOCKET, USB] : [SOCKET, USB], at, room, [-bx, -by], 400)) continue;
      // Between two beds one plate is enough.
      if (home.plates.some(plate => { const spot = plateSpot(home.plan, plate); return plate.height === USUAL_MM.bedside && Math.hypot(spot.x - at.x, spot.y - at.y) < 500; })) continue;
      home.near(table ? [on("switch", [table]), SOCKET, USB] : [SOCKET, USB], USUAL_MM.bedside, at, room, 200, [-bx, -by]);
    }
    // The head of a bed along a wall can be far from the wall behind it.
    if (home.plates === before) for (const at of heads) if (home.near([SOCKET, USB], USUAL_MM.bedside, at, room, 300)) break;
  }
}

/** Above the counters, away from the tap and the cooktop. */
function counters(home: Home, room: Face) {
  for (const item of ofKind(home, room, "counter", "sink-counter", "hob-counter")) {
    const { x, y, w, d, right: [rx, ry], back: [bx, by] } = stand(item), kind = furnitureKind(item);
    const taken = kind === "hob-counter" ? w < 700 ? [-w / 2, w / 2] : [-w * 0.103 - 380, -w * 0.103 + 380] : kind === "sink-counter" ? w < 560 ? [-w / 2, w / 2] : [-w * 0.035 - 270, -w * 0.035 + 270] : [0, 0];
    const [from = 0, to = 0] = taken, keep = to > from ? 300 : 0;
    for (const [low, high] of to > from ? [[-w / 2, from - keep], [to + keep, w / 2]] as const : [[-w / 2, w / 2]] as const) {
      if (high - low < 250) continue;
      const along = (low + high) / 2, at = { x: x + rx * along + bx * d / 2, y: y + ry * along + by * d / 2 };
      const close = home.plates.some(plate => { const spot = plateSpot(home.plan, plate); return plate.height === USUAL_MM.counter && Math.hypot(spot.x - at.x, spot.y - at.y) < 700; });
      if (!close) home.near(kind === "hob-counter" ? [POWER, SOCKET] : [SOCKET, SOCKET], USUAL_MM.counter, at, room, Math.min(200, (high - low) / 2), [-bx, -by]);
    }
  }
}

/** Whether a socket near the floor or beside a bed is close to a point already. */
const served = (home: Home, room: Face, at: Point, within: number) => home.plates.some(plate => {
  const spot = plateSpot(home.plan, plate);
  return plate.height < 1100 && plate.modules.some(({ kind }) => kind === "socket" || kind === "power") && roomAt(home.view, spot) === room && Math.hypot(spot.x - at.x, spot.y - at.y) < within;
});

/** For lamps with a plug, desks, the sofa and the vacuum cleaner. */
function sockets(home: Home, room: Face, use: ReadonlySet<Use>) {
  for (const desk of ofKind(home, room, "desk")) {
    const { x, y, d, back: [bx, by] } = stand(desk);
    home.near([SOCKET, SOCKET, USB], USUAL_MM.desk, { x: x + bx * d / 2, y: y + by * d / 2 }, room, 300, [-bx, -by]);
  }
  for (const sofa of ofKind(home, room, "sofa")) {
    const { x, y, w, d, right: [rx, ry], back: [bx, by] } = stand(sofa);
    for (const way of [1, -1]) {
      const at = { x: x + bx * d / 2 + way * rx * (w / 2 + 120), y: y + by * d / 2 + way * ry * (w / 2 + 120) };
      if (served(home, room, at, 1000)) continue;
      const made = home.near([SOCKET, USB], USUAL_MM.socket, at, room, 300, [-bx, -by]);
      // One is enough for a phone. The other end may have a lamp, which asks for its own.
      if (made) break;
    }
  }
  for (const lamp of ofKind(home, room, "floor-lamp", "side-table", "table-lamp")) if (!served(home, room, middle(lamp), 1100)) home.add([SOCKET], plate => {
    const placed = plateNear(home.plan, home.view, { ...plate, height: USUAL_MM.socket }, middle(lamp), 10);
    if (!placed) return undefined;
    const spot = plateSpot(home.plan, placed), at = middle(lamp);
    return Math.hypot(spot.x - at.x, spot.y - at.y) < 1500 ? placed : undefined;
  });
  if (!use.has("bedroom") && !use.has("living") && !use.has("hall")) return;
  // The longest wall that has none yet and that nothing stands at.
  const width = plateFace({ modules: [SOCKET] }).width, free = home.sides(room).flatMap(({ wall, side }) => stretchesOn(home.plan, home.view, wall, side, { width, height: USUAL_MM.socket, tall: 76 }).flatMap(({ from, to }) => {
    const run = axis(wall), open: number[] = [];
    for (let along = Math.ceil(from / 100) * 100; along <= to; along += 100) {
      const plate: Plate = { id: "", host: wall.id, side, offset: Math.max(0, (along - run.start) * run.sign), height: USUAL_MM.socket, modules: [SOCKET] }, spot = plateSpot(home.plan, plate);
      if (roomAt(home.view, spot) === room && !hiddenBy(home.plan, plate) && !served(home, room, spot, 1500)) open.push(along);
    }
    return open.length ? [{ wall, side, open }] : [];
  })).sort((a, b) => b.open.length - a.open.length)[0];
  if (!free || free.open.length < 5) return;
  const run = axis(free.wall), along = free.open[Math.floor(free.open.length / 2)] as number;
  home.add([SOCKET], plate => slidePlate(home.plan, home.view, { ...plate, host: free.wall.id, side: free.side, height: USUAL_MM.socket }, along, 10) ?? { ...plate, host: free.wall.id, side: free.side, height: USUAL_MM.socket, offset: (along - run.start) * run.sign });
}

/** The switches of a room beside the door that people come in by, and for a bathroom outside of it. */
function boards(home: Home, uses: ReadonlyMap<Face, ReadonlySet<Use>>) {
  const reach = (way: Way) => (way.other ? 0 : -2) + (way.other && uses.get(way.other)?.has("hall") ? -1 : 0) - way.opening.width / 10_000;
  const waysOf = new Map([...uses.keys()].map(room => [room, waysInto(home, room).sort((a, b) => reach(a) - reach(b))]));
  const second: (() => void)[] = [];
  for (const [room, use] of uses) {
    const ways = waysOf.get(room) ?? [], [main, ...others] = ways, lamps = lampGroups(home, room), fans = ofKind(home, room, "ceiling-fan");
    if (!main) continue;
    const switches = lamps.length ? lamps.map(group => on("switch", group)) : [on("switch", [])];
    if (use.has("bath") && main.other) {
      const outside = (waysOf.get(main.other) ?? []).find(({ opening }) => opening === main.opening), heater = ofKind(home, room, "water-heater"), modules = [...switches, ...heater.length ? [on("switch", heater)] : []];
      if (outside && beside(home, outside, modules)) continue;
    }
    const wet = use.has("bath") ? [] : [SOCKET], modules = [...switches.slice(0, 6), ...fans.slice(0, 2).map(fan => on("fan", [fan])), ...wet];
    beside(home, main, modules);
    // From the other end of a hall, and from the front door of an open room, nobody crosses the dark.
    if (use.has("hall") || use.has("living")) second.push(() => {
      const at = (way: Way) => { const [x, y, w, h] = home.view.cuts.get(way.opening.id) as Box; return { x: x + w / 2, y: y + h / 2 }; }, from = at(main);
      const far = others.map(way => ({ way, away: Math.hypot(at(way).x - from.x, at(way).y - from.y) })).sort((a, b) => b.away - a.away)[0];
      if (far && far.away > 3000 && lamps.length) beside(home, far.way, lamps.slice(0, 2).map(group => on("switch", group)));
    });
  }
  // They come after the boards that a room cannot do without.
  for (const place of second) place();
}

/** Close to the middle of the home, on a console if there is one. */
function wifi(home: Home, uses: ReadonlyMap<Face, ReadonlySet<Use>>) {
  const rooms = [...uses].filter(([, use]) => use.has("hall") || use.has("living")).map(([room]) => room), all = home.view.faces.flatMap(({ outline }) => outline), box = bounds(all), centre = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const modules: Module[] = [{ kind: "network" }, SOCKET];
  if (home.plates.some(plate => plate.modules.some(({ kind }) => kind === "network") && plate.height === USUAL_MM.wifi)) return;
  for (const room of rooms) for (const table of ofKind(home, room, "console")) {
    const { x, y, d, back: [bx, by] } = stand(table);
    if (home.near(modules, USUAL_MM.wifi, { x: x + bx * d / 2, y: y + by * d / 2 }, room, 450, [-bx, -by])) return;
  }
  const spots = (rooms.length ? rooms : home.view.faces).flatMap(room => home.sides(room).flatMap(({ wall, side }) => {
    const run = axis(wall), { width, height } = plateFace({ modules });
    return stretchesOn(home.plan, home.view, wall, side, { width, height: USUAL_MM.wifi, tall: height }).map(({ from, to }) => {
      const along = Math.round(Math.max(from, Math.min(to, centre[run.along]))), spot = run.horizontal ? { x: along, y: run.at } : { x: run.at, y: along };
      return { wall, side, along, far: Math.hypot(spot.x - centre.x, spot.y - centre.y) };
    });
  })).sort((a, b) => a.far - b.far);
  for (const { wall, side, along } of spots) if (home.add(modules, plate => slidePlate(home.plan, home.view, { ...plate, host: wall.id, side, height: USUAL_MM.wifi }, along, 10))) return;
}

/**
 * Switches and sockets for the furniture of a home, as edits for one step to undo. What somebody placed or changed stays,
 * and what was suggested before and never touched gives way. The same plan and wishes always give the same answer.
 */
export function suggestPlates(plan: Plan, wishes: readonly Wish[], id: (kind: string) => string): Edit[] {
  const old = plan.plates?.filter(({ suggested }) => suggested) ?? [], kept = plan.plates?.filter(({ suggested }) => !suggested) ?? [];
  const home = new Home({ ...plan, plates: kept }, id), wanted = new Set(wishes), uses = new Map(home.view.faces.map(face => [face, usesOf(plan, face)]));
  furnish(home, uses, wanted);
  boards(home, uses);
  for (const [room, use] of uses) {
    plugIn(home, room);
    bedsides(home, room);
    counters(home, room);
    if (use.has("bath")) for (const basin of ofKind(home, room, "vanity")) {
      const { x, y, w, d, right: [rx, ry], back: [bx, by] } = stand(basin), wet = ofKind(home, room, "bathtub", "shower").map(middle);
      const ends = [1, -1].map(way => ({ x: x + bx * d / 2 + way * rx * (w / 2 - 90), y: y + by * d / 2 + way * ry * (w / 2 - 90) })), far = (p: Point) => wet.length ? Math.min(...wet.map(q => Math.hypot(p.x - q.x, p.y - q.y))) : 0;
      for (const at of ends.sort((a, b) => far(b) - far(a))) if (home.near([SOCKET], USUAL_MM.basin, at, room, 600, [-bx, -by])) break;
    }
    sockets(home, room, use);
  }
  if (wanted.has("wifi")) wifi(home, uses);
  return [...old.map(({ id }): Edit => ({ type: "deletePlate", id })), ...home.edits];
}

/** What the plan shows already that needs a switch or a socket, for whoever wonders what the suggestion goes by. */
export function foundIn(plan: Plan): readonly { readonly what: "machine" | "bed" | "sofa" | "desk" | "lamp"; readonly kind: FurnitureKind | undefined; readonly count: number }[] {
  const counts = new Map<string, { what: "machine" | "bed" | "sofa" | "desk" | "lamp"; kind: FurnitureKind | undefined; count: number }>();
  for (const item of plan.items) {
    const kind = furnitureKind(item), what = PLUGGED.has(kind) ? "machine" : kind === "bed" || kind === "sofa" || kind === "desk" ? kind : isLamp(item) ? "lamp" : undefined;
    if (!what) continue;
    const key = what === "machine" ? `${kind}` : what, found = counts.get(key);
    if (found) found.count++;
    else counts.set(key, { what, kind: what === "lamp" ? undefined : kind, count: 1 });
  }
  const order = ["machine", "bed", "sofa", "desk", "lamp"];
  return [...counts.values()].sort((a, b) => order.indexOf(a.what) - order.indexOf(b.what));
}
