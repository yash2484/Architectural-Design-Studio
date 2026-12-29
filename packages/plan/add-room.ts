import { analyze, type Edit, previewProposal } from "./engine.ts";
import { axis, bounds, contains, labelPoint } from "./geometry.ts";
import type { Plan, Point, Room, Wall } from "./model.ts";

/** The least a drawn room measures inside, in millimetres. Less is a slip of the hand. */
export const SMALLEST_ROOM_MM = 300;
/** What a wall is thick while the plan has none to take after. */
const OUTER_MM = 200, INNER_MM = 100;

/** Why there is no room for it. `id` is the wall or the room that is there. */
export class RoomError extends Error {
  override name = "RoomError";
  readonly code: "small" | "crossed" | "taken";
  readonly id: string | undefined;
  constructor(code: RoomError["code"], id?: string) {
    super(`No place for a room: ${code}`);
    this.code = code;
    this.id = id;
  }
}

type Run = ReturnType<typeof axis>;
type View = ReturnType<typeof analyze>;
interface Side { readonly horizontal: boolean; readonly at: number; readonly min: number; readonly max: number }
interface Stretch { readonly from: number; readonly to: number; readonly outer: boolean }

const spot = (horizontal: boolean, along: number, across: number): Point => horizontal ? { x: along, y: across } : { x: across, y: along };

/** The walls of a plan with what they are to the rooms beside them. */
function read(plan: Plan, view: View) {
  const floor = (p: Point) => view.faces.find(({ outline }) => contains(outline, p));
  const walls = plan.walls.map(wall => {
    const run = axis(wall), reach = wall.thickness / 2 + 1;
    /** Whether the open air is beside the wall at this place. */
    const outer = (along: number) => [1, -1].some(way => !floor(spot(run.horizontal, along, run.at + way * reach)));
    return { wall, run, outer };
  });
  const usual = (outer: boolean, otherwise: number) => {
    const lengths = new Map<number, number>();
    // One wall can stand between two rooms for a part of its length only.
    for (const { wall, run, outer: open } of walls) for (const part of [.1, .3, .5, .7, .9])
      if (open(run.min + (run.max - run.min) * part) === outer) lengths.set(wall.thickness, (lengths.get(wall.thickness) ?? 0) + run.max - run.min);
    return [...lengths].sort((a, b) => b[1] - a[1])[0]?.[0] ?? otherwise;
  };
  return { floor, walls, thickness: { outer: usual(true, OUTER_MM), inner: usual(false, INNER_MM) } };
}

/** The parts of a side where no wall stands yet, each either beside the open air or through a room. */
function missing(side: Side, runs: readonly Run[], floor: (p: Point) => unknown): Stretch[] {
  let free: { from: number; to: number }[] = [{ from: side.min, to: side.max }];
  for (const run of runs) if (run.horizontal === side.horizontal && run.at === side.at)
    free = free.flatMap(part => run.min >= part.to || run.max <= part.from ? [part] : [{ from: part.from, to: run.min }, { from: run.max, to: part.to }].filter(({ from, to }) => to > from));
  // A wall that crosses the side can have a room before it and the open air behind it.
  const crossings = runs.filter(run => run.horizontal !== side.horizontal && run.min <= side.at && side.at <= run.max).map(run => run.at);
  return free.flatMap(({ from, to }) => {
    const stops = [from, ...new Set(crossings.filter(at => at > from && at < to).sort((a, b) => a - b)), to], parts: Stretch[] = [];
    for (const [i, start] of stops.slice(0, -1).entries()) {
      const end = stops[i + 1] as number, outer = !floor(spot(side.horizontal, (start + end) / 2, side.at)), last = parts.at(-1);
      if (last?.outer === outer) parts[parts.length - 1] = { ...last, to: end };
      else parts.push({ from: start, to: end, outer });
    }
    return parts;
  });
}

/**
 * Adds a room whose walls have their middle on this rectangle. A side that lies on walls shares them and gets only what is
 * missing. Inside another room it divides that one, which keeps its name on the largest part that is left.
 */
export function addRoom(plan: Plan, p: Point, q: Point, { wall: wallId, room }: { readonly wall: () => string; readonly room: Pick<Room, "id" | "name"> }) {
  const view = analyze(plan), { floor, walls, thickness } = read(plan, view), runs = walls.map(({ run }) => run);
  let x = [Math.min(p.x, q.x), Math.max(p.x, q.x)] as const, y = [Math.min(p.y, q.y), Math.max(p.y, q.y)] as const;
  // Two walls cannot stand in each other. A side so near a wall that they would do so lies on that wall.
  const pull = (horizontal: boolean, at: number, [min, max]: readonly [number, number]) => {
    let nearest = Infinity, found = at;
    for (const { run, wall } of walls) {
      const off = Math.abs(run.at - at);
      if (run.horizontal === horizontal && run.min <= max && run.max >= min && off < (wall.thickness + thickness.outer) / 2 && off < nearest) { nearest = off; found = run.at; }
    }
    return found;
  };
  // One side can move along the next one, so what is near is looked at again.
  for (let turn = 0; turn < 2; turn++) {
    y = [pull(true, y[0], x), pull(true, y[1], x)];
    x = [pull(false, x[0], y), pull(false, x[1], y)];
  }
  const sides: readonly Side[] = [
    { horizontal: true, at: y[0], min: x[0], max: x[1] }, { horizontal: false, at: x[1], min: y[0], max: y[1] },
    { horizontal: true, at: y[1], min: x[0], max: x[1] }, { horizontal: false, at: x[0], min: y[0], max: y[1] },
  ];
  if (x[1] - x[0] < SMALLEST_ROOM_MM || y[1] - y[0] < SMALLEST_ROOM_MM) throw new RoomError("small");
  for (const { run, wall } of walls) {
    const [across, along] = run.horizontal ? [y, x] : [x, y];
    if (run.at > across[0] && run.at < across[1] && run.max > along[0] && run.min < along[1]) throw new RoomError("crossed", wall.id);
  }
  const fresh = sides.flatMap(side => missing(side, runs, floor).map(({ from, to, outer }): Wall => {
    // A wall that goes on in line with an outside wall is as thick as that one. Otherwise there would be a step in the front of the home.
    const next = walls.filter(({ run }) => run.horizontal === side.horizontal && run.at === side.at && (run.max === from || run.min === to))
      .map(one => {
        const joint = one.run.max === from ? from : to, away = Math.min(500, one.run.max - one.run.min) * (joint === from ? -1 : 1);
        // Another wall that meets it has no floor in it either, so more than one place counts.
        return { thickness: one.wall.thickness, outer: [.4, .6, .9].every(part => one.outer(joint + away * part)) };
      });
    const like = next.find(one => one.outer) ?? next.find(one => one.outer === outer);
    return { id: wallId(), start: spot(side.horizontal, from, side.at), end: spot(side.horizontal, to, side.at), thickness: like?.thickness ?? thickness[outer ? "outer" : "inner"] };
  }));
  const middle = { x: Math.round((x[0] + x[1]) / 2), y: Math.round((y[0] + y[1]) / 2) }, old = floor(middle)?.room;
  if (!fresh.length && old) throw new RoomError("taken", old.id);
  const half = (side: Side) => Math.max(...[...plan.walls, ...fresh].filter(wall => {
    const run = axis(wall);
    return run.horizontal === side.horizontal && run.at === side.at && run.max > side.min && run.min < side.max;
  }).map(wall => wall.thickness)) / 2;
  const [top, right, bottom, left] = sides.map(half) as [number, number, number, number];
  if (x[1] - x[0] - left - right < SMALLEST_ROOM_MM || y[1] - y[0] - top - bottom < SMALLEST_ROOM_MM) throw new RoomError("small");
  const build = fresh.map((wall): Edit => ({ type: "createWall", wall })), name: Edit = { type: "assignRoom", room: { ...room, anchor: middle } };
  const done = ({ plan: next, view: after }: ReturnType<typeof previewProposal>) => {
    const { minX, minY, maxX, maxY } = bounds(after.faces.find(face => face.room?.id === room.id)?.outline ?? []);
    return { plan: next, view: after, inside: { width: maxX - minX, depth: maxY - minY } };
  };
  try { return done(previewProposal(plan, [...build, name], plan.revision)); } catch (e) {
    if (!old || old.locked) throw e;
    // The name of the old room stands in the new one, or a door led to it. It goes to the largest part that is left.
    const { faces } = analyze({ ...plan, walls: [...plan.walls, ...fresh], rooms: [] });
    const was = view.faces.find(face => face.room === old)?.outline ?? [];
    const rest = faces.filter(({ outline }) => !contains(outline, middle)).map(({ outline, areaMm2 }) => {
      const { x: px, y: py } = labelPoint(outline);
      return { areaMm2, anchor: { x: Math.round(px), y: Math.round(py) } };
    }).filter(({ anchor }) => contains(was, anchor)).sort((a, b) => b.areaMm2 - a.areaMm2)[0];
    if (!rest) throw e;
    return done(previewProposal(plan, [{ type: "unassignRoom", id: old.id }, ...build, { type: "assignRoom", room: { ...old, anchor: rest.anchor } }, name], plan.revision));
  }
}
