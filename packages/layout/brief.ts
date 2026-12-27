import type { Plan } from "../plan/model.ts";

/** What a household asks for, and what the search answers. The rules both are held to are in README.md. */

/** North is the top of the plan. */
export type Side = "north" | "east" | "south" | "west";
export const SIDES: readonly Side[] = ["north", "east", "south", "west"];

/** The rooms of a suggested home. They are also the room IDs in its plan. `bedroom-1` is the main bedroom. */
export type RoomKey = "living" | "kitchen" | "bath" | "bedroom-1" | "bedroom-2" | "bedroom-3" | "hall";

/** What "near" means: a common wall, a door or passage between the two, or a short way on foot. */
export type Nearness = "wall" | "door" | "walk";

export interface Brief {
  readonly version: 1;
  /** Outside measures in whole millimetres: `width` from west to east, `depth` from north to south. */
  readonly width: number;
  readonly depth: number;
  readonly bedrooms: 2 | 3;
  readonly bathrooms: 1;
  /** An open kitchen is part of the living room. */
  readonly kitchen: "open" | "separate";
  /** The side with the front door. */
  readonly entry: Side;
  /** Sides against another home or a corridor. They have no windows. */
  readonly neighbours?: readonly Side[];
  /** Floor areas in square millimetres. `min` has to be met. `want` is a wish. */
  readonly areas?: Partial<Record<RoomKey, { readonly min?: number; readonly want?: number }>>;
  /** Wishes. An option may miss them, and then says so. */
  readonly near?: readonly { readonly rooms: readonly [RoomKey, RoomKey]; readonly how: Nearness }[];
  /** A wish: the side that the living room looks out on. */
  readonly outlook?: Side;
}

/** Something in a request that the search cannot use. `field` is a key of the brief. */
export interface Problem { readonly field: string; readonly message: string }

export interface Option {
  /** A furnished plan that passes every rule. */
  readonly plan: Plan;
  /** The arrangement it comes from, for example "central hall". */
  readonly family: string;
  /** Clear floor areas in square millimetres. */
  readonly areas: Partial<Record<RoomKey, number>>;
  /** What sets this option apart and what it costs, in plain sentences with real numbers. */
  readonly tradeoffs: readonly string[];
  /** The wishes that it does not meet, in plain sentences. */
  readonly missed: readonly string[];
}

export type Answer =
  /** One to three options that differ in how the rooms connect or where they lie, the best first. */
  | { readonly kind: "options"; readonly options: readonly Option[]; readonly tried: number }
  /** Proved by arithmetic. `because` states the numbers. */
  | { readonly kind: "impossible"; readonly because: string }
  /** The search ran out. `easier` is a changed brief that does have an option, if one change is enough. */
  | { readonly kind: "none"; readonly tried: number; readonly easier?: { readonly brief: Brief; readonly change: string } }
  /** The request is outside what the search can do, or unclear. */
  | { readonly kind: "unsupported"; readonly problems: readonly Problem[] };
