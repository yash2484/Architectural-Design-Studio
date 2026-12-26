import { analyze } from "../plan/engine.ts";
import type { Plan, Point } from "../plan/model.ts";
import { type Walkable, walkable } from "../plan/walk.ts";
import { axis } from "../plan/geometry.ts";
import type { Brief, Option, RoomKey, Side } from "./brief.ts";
import type { Home } from "./home.ts";
import { inM2, isBedroom, roomsOf, theRoom } from "./rules.ts";

/** Rooms that are at most this far apart on foot, from middle to middle, are near each other. */
export const SHORT_WALK = 8000;
/** How far below or above a wished area still counts as what was asked for. */
const CLOSE = [0.97, 1.2] as const;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (parts: readonly string[]) => parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
const meters = (mm: number) => `${Math.round(mm / 1000)} m`;

/** What is true about a finished plan, measured in the plan itself. */
function measured(plan: Plan) {
  const view = analyze(plan), areas: Partial<Record<RoomKey, number>> = {}, walk: Walkable = walkable(plan, view), anchors = new Map(plan.rooms.map(room => [room.id, room.anchor]));
  for (const { room, areaMm2 } of view.faces) if (room) areas[room.id as RoomKey] = areaMm2;
  const facing = new Map<string, Side[]>(), roomAt = (p: Point) => walk.room(p);
  for (const opening of plan.openings) {
    const cut = view.cuts.get(opening.id), wall = plan.walls.find(({ id }) => id === opening.host);
    if (opening.kind !== "window" || !cut || !wall) continue;
    const { horizontal } = axis(wall), [x, y, w, h] = cut, into = [{ x: x + w / 2, y: y + h / 2 + 200 }, { x: x + w / 2, y: y + h / 2 - 200 }, { x: x + w / 2 + 200, y: y + h / 2 }, { x: x + w / 2 - 200, y: y + h / 2 }][horizontal ? wall.id === "north" ? 0 : 1 : wall.id === "west" ? 2 : 3] as Point;
    const room = roomAt(into);
    if (room) facing.set(room, [...new Set([...facing.get(room) ?? [], wall.id as Side])]);
  }
  const length = (path: readonly Point[] | undefined) => path?.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - (path[i] as Point).x, p.y - (path[i] as Point).y), 0) ?? Infinity;
  const apart = (a: string, b: string) => { const from = anchors.get(a), to = anchors.get(b); return from && to ? length(walk.route(from, to)?.path) : Infinity; };
  const front = view.cuts.get("front-door"), side = plan.openings.find(({ id }) => id === "front-door")?.host;
  const step = front && { x: front[0] + front[2] / 2 + (side === "west" ? 400 : side === "east" ? -400 : 0), y: front[1] + front[3] / 2 + (side === "north" ? 400 : side === "south" ? -400 : 0) };
  const fromDoor = (room: string) => { const to = anchors.get(room); return step && to ? length(walk.route(step, to)?.path) : Infinity; };
  return { view, areas, facing, apart, fromDoor };
}

/** The outline of each room as the walls beside it, to find out which rooms share one. */
function shareWall(view: ReturnType<typeof analyze>, a: string, b: string) {
  const [one, two] = [a, b].map(id => view.faces.find(face => face.room?.id === id)?.outline);
  if (!one || !two) return false;
  return one.some((p, i) => {
    const q = one[(i + 1) % one.length] as Point, level = p.y === q.y;
    return two.some((r, k) => {
      const s = two[(k + 1) % two.length] as Point;
      if ((r.y === s.y) !== level) return false;
      const [gap, from, to] = level ? [Math.abs(p.y - r.y), Math.max(Math.min(p.x, q.x), Math.min(r.x, s.x)), Math.min(Math.max(p.x, q.x), Math.max(r.x, s.x))] : [Math.abs(p.x - r.x), Math.max(Math.min(p.y, q.y), Math.min(r.y, s.y)), Math.min(Math.max(p.y, q.y), Math.max(r.y, s.y))];
      return gap <= 100 && to - from >= 100;
    });
  });
}

/** Everything that the page shows about an option. Each sentence is true on its own, without the other options. */
export function describe(brief: Brief, { plan, sketch, links }: Home): Option {
  const { view, areas, facing, apart, fromDoor } = measured(plan), missed: string[] = [], tradeoffs: string[] = [], joined = new Set(links), rooms = roomsOf(brief);
  const linked = (a: RoomKey, b: RoomKey) => joined.has(`${a} ${b}`) || joined.has(`${b} ${a}`);

  for (const room of rooms) {
    const want = brief.areas?.[room]?.want, area = areas[room] ?? 0;
    if (want === undefined) continue;
    if (area < want * CLOSE[0]) missed.push(`${capital(theRoom(room))} has ${inM2(area)}, and you wished for ${inM2(want)}.`);
    else if (area > want * CLOSE[1]) missed.push(`${capital(theRoom(room))} has ${inM2(area)}, which is more than the ${inM2(want)} you wished for.`);
  }
  for (const { rooms: [a, b], how } of brief.near ?? []) {
    const pair = `${theRoom(a)} and ${theRoom(b)}`;
    if ([a, b].includes("hall") && areas.hall === undefined) missed.push(`There is no hall, so ${theRoom(a === "hall" ? b : a)} cannot be near one.`);
    else if (how === "wall" && !shareWall(view, a, b)) missed.push(`${capital(pair)} have no common wall.`);
    else if (how === "door" && !linked(a, b)) missed.push(`${capital(pair)} have no door between them${[a, b].some(room => room === "living" || room === "hall") ? "" : ", because both open from the hall or the living room"}.`);
    else if (how === "walk") {
      const way = apart(a, b);
      if (way > SHORT_WALK) missed.push(`From ${theRoom(a)} to ${theRoom(b)} it is about ${meters(way)} on foot.`);
    }
  }
  const sees = facing.get("living") ?? [];
  if (brief.outlook && !sees.includes(brief.outlook)) missed.push(`The living room has no window to the ${brief.outlook}.`);

  const floor = Object.values(areas).reduce((sum, area) => sum + area, 0), hall = areas.hall, beds = rooms.filter(isBedroom), ontoLiving = beds.filter(bed => linked(bed, "living"));
  tradeoffs.push(`The living room has ${inM2(areas.living ?? 0)}${sees.length ? ` and looks out to the ${list(sees)}` : ""}.`);
  if (hall === undefined) tradeoffs.push(`There is no hall. That leaves all ${inM2(floor)} for the rooms, but every way leads through the living room.`);
  else {
    const share = Math.round(hall / floor * 100);
    tradeoffs.push(`The hall takes ${inM2(hall)}, which is ${share}% of the floor.`);
    if (!ontoLiving.length) tradeoffs.push(`${beds.length === 2 ? "Both" : "All three"} bedrooms open from the hall, away from the living room.`);
    else tradeoffs.push(`${capital(list(ontoLiving.map(theRoom)))} ${ontoLiving.length > 1 ? "open" : "opens"} straight from the living room, so ${ontoLiving.length > 1 ? "they are" : "it is"} less quiet.`);
  }
  if (joined.has("front living")) tradeoffs.push(hall === undefined ? "The front door opens straight into the living room." : "The front door opens into the living room and not into the hall.");
  if (hall !== undefined && linked("bath", "living")) tradeoffs.push("The bathroom opens from the living room.");
  if (brief.kitchen === "separate" && linked("kitchen", "hall")) tradeoffs.push(`The kitchen opens from the hall, about ${meters(apart("kitchen", "living"))} on foot from the middle of the living room.`);
  const night = apart("bedroom-1", "bath"), carry = fromDoor("bedroom-1");
  if (Number.isFinite(night)) tradeoffs.push(`From the main bedroom to the bathroom it is about ${meters(night)} on foot${Number.isFinite(carry) ? `, and from the front door to the main bedroom about ${meters(carry)}` : ""}.`);
  if (!facing.has("bath")) tradeoffs.push("The bathroom has no window.");
  if (brief.kitchen === "separate" && !facing.has("kitchen")) tradeoffs.push("The kitchen has no window.");
  return { plan, family: sketch.family, areas, tradeoffs, missed };
}
