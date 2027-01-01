import type { Plan } from "../plan/model.ts";
import { type Change, changesBetween } from "./changes.ts";
import { sameHome } from "./home.ts";
import { read, type Side } from "./read.ts";
import { pairRooms, type RoomPair } from "./rooms.ts";

export type * from "./changes.ts";
export type { Link } from "./match.ts";
export { type Face, type ItemSeen, type OpeningSeen, type PlateSeen, read, type Side, type View, type WallSeen } from "./read.ts";
export type { RoomPair } from "./rooms.ts";

export interface Comparison {
  readonly a: Side; readonly b: Side;
  /** The second plan is the first one with changes, or the other way around. Only then are there `changes`. */
  readonly same: boolean;
  readonly rooms: readonly RoomPair[];
  /** From the first plan to the second. Without any the plans look the same. */
  readonly changes: readonly Change[];
}

/** What is different from the first plan to the second. It only reads, and the same two plans always give the same answer. */
export function compare(first: Plan, second: Plan): Comparison {
  const a = read(first), b = read(second), same = sameHome(a, b), rooms = pairRooms(a, b, same);
  return { a, b, same, rooms, changes: same ? changesBetween(a, b, rooms) : [] };
}
