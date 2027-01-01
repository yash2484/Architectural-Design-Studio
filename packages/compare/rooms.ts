import { NAMED, type Use, usesOf } from "../layout/sockets.ts";
import { overlapArea } from "../plan/geometry.ts";
import type { Side } from "./read.ts";
import { type Link, match } from "./match.ts";

/** The same room in both plans, by its place in the list of enclosures. One side is missing where there is no sure partner. */
export type RoomPair = Link<number>;

const indexes = ({ view }: Side) => view.faces.map((_, i) => i);
const called = ({ view }: Side, i: number) => view.faces[i]?.room?.name.trim().toLowerCase().replace(/\s+/g, " ");

/** Rooms of a home that was changed: what covers the same floor is the same room, whatever it is called now. */
function byFloor(a: Side, b: Side): RoomPair[] {
  const covered = (i: number, j: number) => {
    const one = a.view.faces[i], two = b.view.faces[j];
    if (!one || !two) return { both: 0, least: 1, most: 1, known: false };
    return { both: overlapArea(one.outline, two.outline), least: Math.min(one.areaMm2, two.areaMm2), most: Math.max(one.areaMm2, two.areaMm2), known: !!one.room && one.room.id === two.room?.id };
  };
  const key = (side: Side) => (i: number) => `${side.view.faces[i]?.outline[0]?.x} ${side.view.faces[i]?.outline[0]?.y}`;
  return match(indexes(a), indexes(b), key(a), key(b), [
    (i, j) => { const { both, least, known } = covered(i, j); return known && both / least >= 0.5 ? both / least : 0; },
    (i, j) => { const { both, most } = covered(i, j); return both / most >= 0.5 ? both / most : 0; },
    (i, j) => { const { both, least, known } = covered(i, j); return known && called(a, i) === called(b, j) ? both / least : 0; },
  ]);
}

const ROLES: readonly Use[] = ["bath", "living", "kitchen", "bedroom", "hall"];
/** What a room is for, by its furniture and its name together. A bedroom with a sofa is a bedroom and nothing else. */
function roles({ plan, view }: Side, i: number): ReadonlySet<Use> {
  const face = view.faces[i];
  if (!face) return new Set();
  const found = new Set([...usesOf(plan, face), ...ROLES.filter(role => NAMED[role].test(face.room?.name ?? ""))]);
  for (const alone of ["bedroom", "bath"] as const) if (found.has(alone)) return new Set([alone]);
  return found;
}

/** Rooms of two homes: those with the same name, then those that are the only one of their kind in both. */
function byRole(a: Side, b: Side): RoomPair[] {
  const pairs: RoomPair[] = [], left = new Set(indexes(a)), right = new Set(indexes(b));
  const join = (one: readonly number[], two: readonly number[]) => {
    const [i, j] = [one[0], two[0]];
    if (one.length !== 1 || two.length !== 1 || i === undefined || j === undefined || !left.has(i) || !right.has(j)) return;
    pairs.push({ a: i, b: j }); left.delete(i); right.delete(j);
  };
  for (const name of new Set(indexes(a).map(i => called(a, i)))) if (name) join(indexes(a).filter(i => called(a, i) === name), indexes(b).filter(j => called(b, j) === name));
  const mine = indexes(a).map(i => roles(a, i)), yours = indexes(b).map(j => roles(b, j));
  for (const role of ROLES) join(indexes(a).filter(i => mine[i]?.has(role)), indexes(b).filter(j => yours[j]?.has(role)));
  return [...pairs, ...[...left].map(i => ({ a: i, b: undefined })), ...[...right].map(j => ({ a: undefined, b: j }))];
}

/** Every enclosure of both plans once, in the order of the first plan and then that of the second. */
export function pairRooms(a: Side, b: Side, same: boolean): readonly RoomPair[] {
  return (same ? byFloor : byRole)(a, b).toSorted((one, two) => (one.a ?? Infinity) === (two.a ?? Infinity) ? (one.b ?? 0) - (two.b ?? 0) : (one.a ?? Infinity) - (two.a ?? Infinity));
}
