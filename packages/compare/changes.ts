import type { FinishUse } from "../plan/finishes.ts";
import { furnitureLayer } from "../plan/furniture.ts";
import type { Box } from "../plan/model.ts";
import { type Link, match } from "./match.ts";
import { type Face, type ItemSeen, middle, type OpeningSeen, type PlateSeen, roomFinishes, type Side, type WallSeen } from "./read.ts";
import type { RoomPair } from "./rooms.ts";

/** What became of something from the first plan to the second. */
export type Act = "added" | "removed" | "changed";
/** From the first plan to the second, in millimetres to the right and down. */
export interface Shift { readonly x: number; readonly y: number }
export interface Refinish { readonly use: FinishUse; readonly from: string; readonly to: string }

export interface WallChange {
  readonly about: "wall"; readonly act: Act; readonly walls: readonly Link<WallSeen>[];
  readonly shift: Shift; readonly thicker: boolean; readonly longer: boolean;
  /** Doors, windows and passages that came, went or moved along with the wall. */
  readonly openings: readonly Link<OpeningSeen>[];
}
export interface RoomChange {
  readonly about: "room"; readonly act: Act; readonly rooms: readonly RoomPair[]; readonly renamed: boolean; readonly finishes: readonly Refinish[];
  /** The walls that came or went with the room, and what is in them. */
  readonly walls: readonly Link<WallSeen>[]; readonly openings: readonly Link<OpeningSeen>[];
}
export interface OpeningChange {
  readonly about: "opening"; readonly act: Act; readonly openings: readonly Link<OpeningSeen>[];
  readonly shift: Shift; readonly wider: boolean; readonly turned: boolean; readonly swapped: boolean;
}
export interface ItemChange {
  readonly about: "item"; readonly act: Act | "rearranged"; readonly items: readonly Link<ItemSeen>[];
  readonly shift: Shift; readonly turned: boolean; readonly resized: boolean; readonly swapped: boolean; readonly finishes: readonly Refinish[];
  /** The rooms they stand in, by their place among the pairs of rooms. */
  readonly from: number | undefined; readonly to: number | undefined;
}
export interface PlateChange { readonly about: "plate"; readonly act: "changed"; readonly plates: readonly Link<PlateSeen>[] }
export interface LockChange { readonly about: "lock"; readonly act: "added" | "removed"; readonly ids: readonly Link<string>[] }
export type Change = WallChange | RoomChange | OpeningChange | ItemChange | PlateChange | LockChange;

/** In one room more separate moves than this are told as one. */
const MANY_MOVES = 4;
const STILL: Shift = { x: 0, y: 0 };
const act = ({ a, b }: Link<unknown>): Act => a === undefined ? "added" : b === undefined ? "removed" : "changed";
const moves = ({ x, y }: Shift) => x !== 0 || y !== 0;
const between = (a: Box, b: Box): Shift => { const from = middle(a), to = middle(b); return { x: to.x - from.x, y: to.y - from.y }; };
/** How much of the larger of two boxes the other one covers. */
function shared([x, y, w, h]: Box, [u, v, s, t]: Box) {
  const both = Math.max(0, Math.min(x + w, u + s) - Math.max(x, u)) * Math.max(0, Math.min(y + h, v + t) - Math.max(y, v));
  return both / Math.max(w * h, s * t);
}
const half = (score: number) => score >= 0.5 ? score : 0;
const sameBox = (a: Box, b: Box) => a.every((mm, i) => mm === b[i]);

/** Puts links with the same words together, in the order in which they came. */
function grouped<T>(all: readonly T[], words: (one: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const one of all) { const key = words(one), group = groups.get(key); if (group) group.push(one); else groups.set(key, [one]); }
  return [...groups.values()];
}

// Walls -------------------------------------------------------------------------------------------

/** Walls in one line that cover the same stretches with the same thickness look alike, however many pieces they are made of. */
function unchangedLines(a: Side, b: Side): ReadonlySet<WallSeen> {
  const lines = (side: Side) => {
    const found = new Map<string, WallSeen[]>();
    for (const wall of side.walls) { const key = `${wall.run.horizontal} ${wall.run.at} ${wall.wall.thickness}`; found.set(key, [...found.get(key) ?? [], wall]); }
    return found;
  };
  const spans = (walls: readonly WallSeen[]) => {
    const joined: [number, number][] = [];
    for (const { run: { min, max } } of walls.toSorted((one, two) => one.run.min - two.run.min)) { const last = joined.at(-1); if (last && min <= last[1]) last[1] = Math.max(last[1], max); else joined.push([min, max]); }
    return joined.join();
  };
  const one = lines(a), two = lines(b);
  return new Set([...one].flatMap(([key, walls]) => { const others = two.get(key); return others && spans(walls) === spans(others) ? [...walls, ...others] : []; }));
}

const wallKey = ({ run, wall }: WallSeen) => `${run.horizontal} ${run.at} ${run.min} ${run.max} ${wall.thickness}`;
const along = (a: WallSeen, b: WallSeen) => Math.max(0, Math.min(a.run.max, b.run.max) - Math.max(a.run.min, b.run.min));
const pairWalls = (a: Side, b: Side) => match(a.walls, b.walls, wallKey, wallKey, [
  (one, two) => wallKey(one) === wallKey(two) ? 1 : 0,
  (one, two) => one.id === two.id && one.run.horizontal === two.run.horizontal ? along(one, two) : 0,
  (one, two) => one.run.horizontal === two.run.horizontal && one.run.at === two.run.at ? half(along(one, two) / Math.max(one.run.max - one.run.min, two.run.max - two.run.min)) : 0,
]);

const wallShift = ({ a, b }: Link<WallSeen>): Shift => a && b ? { [a.run.across]: b.run.at - a.run.at, [a.run.along]: 0 } as unknown as Shift : STILL;

// Doors, windows and passages ---------------------------------------------------------------------

/** The partners of openings. `moved` says how far the wall of one went, since an opening goes where its wall goes. */
function pairOpenings(a: Side, b: Side, moved: (host: WallSeen) => Shift) {
  const key = ({ opening, box, hinge, swing }: OpeningSeen) => `${opening.kind} ${box} ${hinge} ${swing}`;
  const carried = (one: OpeningSeen): Box => { const { x, y } = moved(one.host), [u, v, w, h] = one.box; return [u + x, v + y, w, h]; };
  const inLine = (one: OpeningSeen, two: OpeningSeen) => one.host.run.horizontal === two.host.run.horizontal && one.host.run.at + (one.host.run.horizontal ? moved(one.host).y : moved(one.host).x) === two.host.run.at;
  const alike = (one: OpeningSeen, two: OpeningSeen) => one.opening.kind === two.opening.kind && one.hinge === two.hinge && one.swing === two.swing && one.from === two.from && one.to === two.to;
  const over = (one: OpeningSeen, two: OpeningSeen) => inLine(one, two) ? half(shared(carried(one), two.box)) : 0;
  return match(a.openings, b.openings, key, key, [
    (one, two) => inLine(one, two) && alike(one, two) ? one.id === two.id ? 2 : 1 : 0,
    (one, two) => one.id === two.id && one.opening.kind === two.opening.kind && inLine(one, two) ? 1 : 0,
    (one, two) => one.opening.kind === two.opening.kind ? over(one, two) : 0,
    over,
  ]);
}

// Everything together -----------------------------------------------------------------------------

/** Every difference between two plans of one home, each thing once. */
export function changesBetween(a: Side, b: Side, rooms: readonly RoomPair[]): readonly Change[] {
  const roomOf = { a: new Map(rooms.flatMap((pair, i) => pair.a === undefined ? [] : [[pair.a, i] as const])), b: new Map(rooms.flatMap((pair, i) => pair.b === undefined ? [] : [[pair.b, i] as const])) };
  const quiet = unchangedLines(a, b), walls = pairWalls(a, b).filter(({ a: one, b: two }) => !(one && quiet.has(one) && two && quiet.has(two) && wallKey(one) !== wallKey(two)) && !(!two && one && quiet.has(one)) && !(!one && two && quiet.has(two)));
  const shifts = new Map(walls.flatMap(link => link.a && link.b ? [[link.a, wallShift(link)] as const] : []));
  const openings = pairOpenings(a, b, host => shifts.get(host) ?? STILL);
  const told = new Set<Link<OpeningSeen>>();

  // Walls that reached to one that moved still do. They are longer or shorter now, but nobody did that to them.
  const shifted = walls.filter(link => moves(wallShift(link)));
  const pulledBy = (wall: Link<WallSeen>, end: "min" | "max") => shifted.find(({ a: one, b: two }) => one && two && wall.a && wall.b && one.run.horizontal !== wall.a.run.horizontal &&
    one.run.at === wall.a.run[end] && two.run.at === wall.b.run[end] && one.run.min <= wall.a.run.at && one.run.max >= wall.a.run.at);
  const rowFor = (link: Link<OpeningSeen>) => {
    const host = walls.find(({ a: one, b: two }) => link.a ? one === link.a.host : two === link.b?.host);
    if (!host) return undefined;
    if (!link.a || !link.b) return act(host) === act(link) ? host : undefined;
    const { a: from, b: to } = link, way = host.a && host.b ? to.from - from.from : 0;
    if (from.opening.kind !== to.opening.kind || from.hinge !== to.hinge || from.swing !== to.swing || to.to - from.to !== way) return undefined;
    if (!way) return moves(wallShift(host)) ? host : undefined;
    // The wall it is in begins at the wall that moved, and a door keeps its distance from there.
    const end = host.a && host.a.run.sign > 0 ? "min" : "max", puller = pulledBy(host, end), by = puller && wallShift(puller);
    return by && by.x + by.y === way ? puller : undefined;
  };
  const withWall = new Map<Link<WallSeen>, Link<OpeningSeen>[]>();
  for (const link of openings) { const row = rowFor(link); if (row) { told.add(link); withWall.set(row, [...withWall.get(row) ?? [], link]); } }

  const changes: Change[] = [], inRoom = new Set<Link<WallSeen>>();
  // A room that is only in one plan belongs together with the walls that made it.
  for (const pair of rooms) {
    const [side, index] = pair.a === undefined ? [b, pair.b] as const : [a, pair.a] as const;
    if (pair.a !== undefined && pair.b !== undefined || index === undefined || !side.view.faces[index]?.room) continue;
    const around = walls.filter(link => !inRoom.has(link) && act(link) === act(pair) && (link.a ?? link.b)?.beside.some(rooms => rooms.includes(index)));
    for (const link of around) inRoom.add(link);
    changes.push({ about: "room", act: act(pair), rooms: [pair], renamed: false, finishes: [], walls: around, openings: around.flatMap(link => withWall.get(link) ?? []) });
  }
  for (const link of walls) {
    if (inRoom.has(link)) continue;
    const { a: one, b: two } = link, shift = wallShift(link), thicker = !!one && !!two && one.wall.thickness !== two.wall.thickness;
    const longer = !!one && !!two && (["min", "max"] as const).some(end => one.run[end] !== two.run[end] && !pulledBy(link, end));
    if (!one || !two || moves(shift) || thicker || longer) changes.push({ about: "wall", act: act(link), walls: [link], shift, thicker, longer, openings: withWall.get(link) ?? [] });
  }
  changes.push(...roomChanges(a, b, rooms), ...openingChanges(openings.filter(link => !told.has(link))), ...itemChanges(a, b, roomOf), ...plateChanges(a, b, walls, quiet), ...lockChanges(a, b));
  return changes.map(change => ({ change, place: place(change, a, b, rooms) })).toSorted((one, two) => one.place.rank - two.place.rank || one.place.x - two.place.x || one.place.y - two.place.y).map(({ change }) => change);
}

/** Large things come first, and things of one sort from left to right. */
function place(change: Change, a: Side, b: Side, rooms: readonly RoomPair[]) {
  const rank = ["wall", "room", "opening", "item", "plate", "lock"].indexOf(change.about);
  if (change.about === "item") return { rank, x: Math.min(change.from ?? rooms.length, change.to ?? rooms.length), y: ["added", "removed"].includes(change.act) ? 1 : 0 };
  if (change.about === "room" && change.act !== "changed") return { rank: -1, x: 0, y: 0 };
  const boxes = change.about === "wall" ? change.walls : change.about === "opening" ? change.openings : [];
  const corners = change.about === "room" ? change.rooms.flatMap(({ a: i, b: j }) => [i === undefined ? undefined : a.view.faces[i], j === undefined ? undefined : b.view.faces[j]].flatMap(face => face?.outline ?? []))
    : boxes.flatMap(({ a: one, b: two }) => [one, two].flatMap(seen => seen ? [{ x: seen.box[0], y: seen.box[1] }] : []));
  return { rank, x: Math.min(...corners.map(({ x }) => x), Infinity) || 0, y: Math.min(...corners.map(({ y }) => y), Infinity) || 0 };
}

const refinished = (from: Readonly<Partial<Record<FinishUse, string>>>, to: Readonly<Partial<Record<FinishUse, string>>>): Refinish[] =>
  (Object.keys({ ...from, ...to }) as FinishUse[]).toSorted().flatMap(use => { const [was, is] = [from[use], to[use]]; return was && is && was !== is ? [{ use, from: was, to: is }] : []; });

function roomChanges(a: Side, b: Side, rooms: readonly RoomPair[]): RoomChange[] {
  const changed = rooms.flatMap(pair => {
    const one = pair.a === undefined ? undefined : a.view.faces[pair.a], two = pair.b === undefined ? undefined : b.view.faces[pair.b];
    if (!one || !two) return [];
    const finishes = refinished(roomFinishes(one), roomFinishes(two)), renamed = name(one) !== name(two);
    return renamed || finishes.length ? [{ pair, renamed, finishes }] : [];
  });
  return grouped(changed, ({ pair, renamed, finishes }) => renamed ? `${pair.a}` : JSON.stringify(finishes))
    .map(group => ({ about: "room", act: "changed", rooms: group.map(({ pair }) => pair), renamed: group[0]?.renamed ?? false, finishes: group[0]?.finishes ?? [], walls: [], openings: [] }));
}
const name = ({ room }: Face) => room?.name;

function openingChanges(links: readonly Link<OpeningSeen>[]): OpeningChange[] {
  const changed = links.flatMap(link => {
    const { a, b } = link;
    if (!a || !b) return [{ link, shift: STILL, wider: false, turned: false, swapped: false }];
    const wider = a.opening.width !== b.opening.width, swapped = a.opening.kind !== b.opening.kind, turned = !swapped && (a.hinge !== b.hinge || a.swing !== b.swing);
    const from = b.from - a.from, to = b.to - a.to;
    // A wider door that kept one side or its middle did not move.
    const by = wider && (!from || !to || Math.abs(from + to) <= 1) ? 0 : (from + to) / 2, shift = a.host.run.horizontal ? { x: by, y: 0 } : { x: 0, y: by };
    return wider || swapped || turned || by ? [{ link, shift, wider, turned, swapped }] : [];
  });
  const words = ({ link: { a, b }, shift, wider, turned, swapped }: typeof changed[number]) =>
    JSON.stringify([a?.opening.kind, b?.opening.kind, shift, wider && [a?.opening.width, b?.opening.width], turned, swapped, a && !b ? [a.beside, a.opening.width] : b && !a ? [b.beside, b.opening.width] : turned || moves(shift) ? [a?.id, b?.id] : 0]);
  return grouped(changed, words).flatMap(group => { const first = group[0]; return first ? [{ about: "opening" as const, act: act(first.link), openings: group.map(({ link }) => link), shift: first.shift, wider: first.wider, turned: first.turned, swapped: first.swapped }] : []; });
}

function itemChanges(a: Side, b: Side, roomOf: { readonly a: ReadonlyMap<number, number>; readonly b: ReadonlyMap<number, number> }): ItemChange[] {
  const looks = new Map([...a.items, ...b.items].map(item => [item, `${item.kind} ${item.box} ${item.turn} ${JSON.stringify(item.finishes)}`]));
  const look = (item: ItemSeen) => looks.get(item) ?? "";
  const links = match(a.items, b.items, look, look, [
    (one, two) => look(one) === look(two) ? one.id === two.id ? 2 : 1 : 0,
    (one, two) => one.id === two.id && one.kind === two.kind ? 1 : 0,
    (one, two) => one.kind === two.kind ? half(shared(one.box, two.box)) : 0,
    (one, two) => furnitureLayer(one.item) === furnitureLayer(two.item) ? half(shared(one.box, two.box)) : 0,
  ]);
  const rows = links.flatMap(link => {
    const { a: one, b: two } = link, from = one?.room === undefined ? undefined : roomOf.a.get(one.room), to = two?.room === undefined ? undefined : roomOf.b.get(two.room), row = { link, from, to, shift: STILL, turned: false, resized: false, swapped: false, finishes: [] as readonly Refinish[] };
    if (!one || !two) return [row];
    if (one.kind !== two.kind) return [{ ...row, swapped: true }];
    const resized = one.width !== two.width || one.depth !== two.depth, by = between(one.box, two.box);
    // A piece that grew from one side has another middle, but it did not go anywhere.
    const stayed = resized && Math.abs(by.x) <= Math.abs(one.box[2] - two.box[2]) / 2 + 0.5 && Math.abs(by.y) <= Math.abs(one.box[3] - two.box[3]) / 2 + 0.5;
    const shift = stayed ? STILL : by, turned = one.turn !== two.turn, finishes = refinished(one.finishes, two.finishes);
    return moves(shift) || turned || resized || finishes.length || !sameBox(one.box, two.box) ? [{ ...row, shift, turned, resized, finishes }] : [];
  });
  type Row = typeof rows[number];
  const change = (group: readonly Row[], rearranged = false): ItemChange[] => {
    const first = group[0];
    if (!first) return [];
    const { link, ...rest } = first;
    return [{ about: "item", act: rearranged ? "rearranged" : act(link), ...rest, ...(rearranged ? { shift: STILL, turned: false } : {}), items: group.map(row => row.link) }];
  };
  // Pieces that came or went are told by room. Of the others only those to which exactly the same happened.
  const words = ({ link, from, to, ...what }: Row) => JSON.stringify([act(link), from, to, act(link) === "changed" && { ...what, turned: what.turned && [link.a?.turn, link.b?.turn], resized: what.resized && [link.a?.width, link.a?.depth, link.b?.width, link.b?.depth], swapped: what.swapped && [link.a?.kind, link.b?.kind] }]);
  const only = ({ link, resized, swapped, finishes, from, to }: Row) => act(link) === "changed" && !resized && !swapped && !finishes.length && from === to;
  const crowded = grouped(grouped(rows, words).filter(group => group[0] && only(group[0])), group => `${group[0]?.from}`).filter(room => room.length > MANY_MOVES), gone = new Set(crowded.flat(2));
  return [...crowded.flatMap(room => change(room.flat(), true)), ...grouped(rows.filter(row => !gone.has(row)), words).flatMap(group => change(group))];
}

function plateChanges(a: Side, b: Side, walls: readonly Link<WallSeen>[], quiet: ReadonlySet<WallSeen>): PlateChange[] {
  const partner = new Map(walls.flatMap(link => link.a && link.b ? [[link.a, link.b] as const] : []));
  // What a switch turns on is an item, and an item that was put there again has another ID but is the same lamp.
  const lamp = (side: Side) => { const at = new Map(side.items.map(item => [item.id, `${item.kind} ${item.box}`])); return (id: string) => at.get(id) ?? id; };
  const uses = ({ plate }: PlateSeen) => JSON.stringify(plate.modules.map(({ kind, runs }) => [kind, (runs ?? []).toSorted()]));
  const shown = (side: Side, { plate }: PlateSeen) => { const named = lamp(side); return JSON.stringify(plate.modules.map(({ kind, runs }) => [kind, (runs ?? []).map(named).toSorted()])); };
  const sameWall = (one: PlateSeen, two: PlateSeen) => partner.get(one.host) === two.host || quiet.has(one.host) && quiet.has(two.host) && one.host.run.horizontal === two.host.run.horizontal && one.host.run.at === two.host.run.at;
  const alike = (one: PlateSeen, two: PlateSeen) => sameWall(one, two) && one.along === two.along && one.plate.side === two.plate.side && one.plate.height === two.plate.height && (uses(one) === uses(two) || shown(a, one) === shown(b, two));
  const key = ({ plate, host, along }: PlateSeen) => `${host.run.at} ${along} ${plate.height} ${plate.side}`;
  const plates = match(a.plates, b.plates, key, key, [(one, two) => alike(one, two) ? one.id === two.id ? 2 : 1 : 0, (one, two) => one.id === two.id ? 1 : 0]).filter(({ a: one, b: two }) => !one || !two || !alike(one, two));
  return plates.length ? [{ about: "plate", act: "changed", plates }] : [];
}

function lockChanges(a: Side, b: Side): LockChange[] {
  const all = ({ plan }: Side) => new Map([...plan.walls, ...plan.openings, ...plan.rooms, ...plan.items].map(one => [one.id, one.locked === true])), was = all(a), is = all(b);
  const both = [...was].filter(([id, locked]) => is.has(id) && is.get(id) !== locked).map(([id]) => id);
  return (["added", "removed"] as const).flatMap(act => { const ids = both.filter(id => is.get(id) === (act === "added")).map(id => ({ a: id, b: id })); return ids.length ? [{ about: "lock" as const, act, ids }] : []; });
}
