import type { analyze } from "./engine.ts";
import { contains } from "./geometry.ts";
import type { Box, Plan, Point } from "./model.ts";

export type SideOfPlan = "top" | "right" | "bottom" | "left";
/** A stretch between two marks along a side. `wall` is the thickness of a wall, and not a room or an opening. */
export interface Stretch { readonly from: number; readonly to: number; readonly wall: boolean }
/**
 * What is measured along one side of the home, in plan millimetres: X at the top and bottom, Y at the left and right.
 * `openings` runs from corner to jamb to jamb along the outside, `rooms` from wall face to wall face behind it, and
 * `overall` over everything. All three begin and end at the outside of the home.
 */
export interface Chain { readonly side: SideOfPlan; readonly kind: "openings" | "rooms" | "overall"; readonly stretches: readonly Stretch[] }

/** One side seen from outside: `u` runs along it and `v` into the home. */
type Turned = readonly [u: number, v: number, along: number, into: number, wall: string | undefined];
const TURNS: Readonly<Record<SideOfPlan, (box: Box) => Box>> = {
  top: ([x, y, w, h]) => [x, y, w, h],
  bottom: ([x, y, w, h]) => [x, -y - h, w, h],
  left: ([x, y, w, h]) => [y, x, h, w],
  right: ([x, y, w, h]) => [y, -x - w, h, w],
};

/** A point seen from a side, back in the plan. */
const BACK: Readonly<Record<SideOfPlan, (u: number, v: number) => Point>> = {
  top: (x, y) => ({ x, y }), bottom: (x, v) => ({ x, y: -v }), left: (y, x) => ({ x, y }), right: (y, v) => ({ x: -v, y }),
};
/** No room has these numbers. */
const IN_A_WALL = -1, OUTSIDE = -2;

/** The wall that someone outside sees at `u`, or nothing where they look past the home. */
function front(boxes: readonly Turned[], u: number): Turned | undefined {
  let first: Turned | undefined;
  for (const box of boxes) if (box[0] < u && u < box[0] + box[2] && (!first || box[1] < first[1])) first = box;
  return first;
}

/** How far in that wall ends. A thick wall can be made of boxes behind each other, and an opening goes through all of it. */
function backOf(boxes: readonly Turned[], u: number, [, v, , into, wall]: Turned): number {
  let end = v + into;
  for (;;) {
    const next = boxes.find(box => box[4] === wall && box[0] < u && u < box[0] + box[2] && box[1] <= end && box[1] + box[3] > end);
    if (!next) return end;
    end = next[1] + next[3];
  }
}

function between(marks: readonly number[]): Stretch[] {
  const all = [...new Set(marks)].sort((a, b) => a - b);
  return all.slice(1).map((to, i) => ({ from: all[i] as number, to, wall: false }));
}

/**
 * The measurements around a home, side by side from the inside out. A side without openings has no `openings`, and one
 * that would repeat the rooms of the side across from it has no `rooms`. An empty plan has no measurements.
 */
export function chains(plan: Plan, view: ReturnType<typeof analyze>): Chain[] {
  const found: Chain[] = [];
  for (const side of ["top", "left", "bottom", "right"] as const) {
    const turn = TURNS[side], host = (id: string) => plan.openings.find(o => o.id === id)?.host;
    const cuts = [...view.cuts].map(([id, box]) => [id, [...turn(box), host(id)] as Turned] as const);
    const solid = [...[...view.solids].flatMap(([id, boxes]) => boxes.map(box => [...turn(box), id] as const)), ...cuts.map(([, box]) => box)];
    if (!solid.length) return [];
    const marks = [...new Set(solid.flatMap(([u, , along]) => [u, u + along]))].sort((a, b) => a - b);
    const from = marks[0] as number, to = marks.at(-1) as number;
    // Doors and windows in the walls that can be seen from this side.
    const jambs = cuts.flatMap(([, [u, v, along, , id]]) => {
      const wall = plan.walls.find(w => w.id === id);
      const lengthwise = wall && (wall.start.y === wall.end.y) === (side === "top" || side === "bottom");
      return lengthwise && front(solid, u + along / 2)?.[1] === v ? [u, u + along] : [];
    });
    if (jambs.length) found.push({ side, kind: "openings", stretches: between([from, ...jambs, to]) });

    // Behind the wall in front lies a room, or another wall that meets it there.
    const rooms: (Stretch & { readonly room: number })[] = [];
    for (const { from: a, to: b } of between(marks)) {
      const u = (a + b) / 2, wall = front(solid, u), at = wall ? BACK[side](u, backOf(solid, u, wall) + 1) : undefined;
      const room = at ? view.faces.findIndex(({ outline }) => contains(outline, at)) : OUTSIDE, last = rooms.at(-1);
      if (last?.room === room) rooms[rooms.length - 1] = { ...last, to: b };
      else rooms.push({ from: a, to: b, wall: room === IN_A_WALL, room });
    }
    found.push({ side, kind: "rooms", stretches: rooms.map(({ from: a, to: b, wall }) => ({ from: a, to: b, wall })) });
    found.push({ side, kind: "overall", stretches: [{ from, to, wall: false }] });
  }
  const same = (a: Chain, b: Chain) => a.kind === "rooms" && JSON.stringify(a.stretches) === JSON.stringify(b.stretches);
  return found.filter(chain => {
    const across = { bottom: "top", right: "left" } as const;
    if (chain.side === "top" || chain.side === "left") return true;
    const other = found.find(({ side, kind }) => side === across[chain.side as "bottom" | "right"] && kind === chain.kind);
    return chain.kind !== "overall" && !(other && same(chain, other));
  });
}
