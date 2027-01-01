import { middle, type Side, type WallSeen } from "./read.ts";

/** A wall that moved further than this is taken for another one, unless the rest of the home says otherwise. */
const NEAR_MM = 1000;
/** IDs that the studio made up at random. Two plans share one only where one is a copy of the other. */
const MADE = /[0-9a-f]{8}$/;

const length = ({ run }: WallSeen) => run.max - run.min;
const total = (walls: readonly WallSeen[]) => walls.reduce((sum, wall) => sum + length(wall), 0);
const inner = ({ walls }: Side) => walls.filter(({ beside: [one, two] }) => one.length > 0 && two.length > 0);

/** How much of these walls, in millimetres, the other plan has in the same line. `known` also finds a wall that moved a little. */
function kept(walls: readonly WallSeen[], others: readonly WallSeen[], known: (wall: WallSeen) => boolean) {
  let sum = 0;
  for (const wall of walls) {
    let found = 0;
    for (const other of others) {
      if (wall.run.horizontal !== other.run.horizontal) continue;
      if (wall.run.at !== other.run.at && !(wall.id === other.id && Math.abs(wall.run.at - other.run.at) <= NEAR_MM && known(wall))) continue;
      found += Math.max(0, Math.min(wall.run.max, other.run.max) - Math.max(wall.run.min, other.run.min));
    }
    sum += Math.min(found, length(wall));
  }
  return sum;
}
/** The same share whichever plan comes first, measured against the plan with less to keep. */
function share(a: readonly WallSeen[], b: readonly WallSeen[], known: (wall: WallSeen) => boolean) {
  const least = Math.min(total(a), total(b));
  return least ? Math.min(kept(a, b, known), kept(b, a, known)) / least : 1;
}

/** The part of the doors, windows and furniture that stands in both plans at the same place. */
function furnishedAlike(a: Side, b: Side) {
  const marks = (side: Side) => new Set([
    ...side.openings.map(({ opening, box }) => `${opening.kind} ${middle(box).x} ${middle(box).y} ${opening.width}`),
    ...side.items.map(({ kind, box, turn }) => `${kind} ${box} ${turn}`),
  ]);
  const one = marks(a), two = marks(b), least = Math.min(one.size, two.size);
  return least ? [...one].filter(mark => two.has(mark)).length / least : 0;
}

/**
 * Whether two plans are one home that was changed, or two homes. Only then does a list of single changes mean anything.
 * IDs cannot tell, because every suggested home calls its walls and rooms the same. So half of all walls have to be where
 * they were, and as the outside is often the same plot, also the walls inside: half of them, or a third if a third of the
 * doors, windows and furniture never moved either. Few walls inside say little, so four fifths of all walls are enough too.
 */
export function sameHome(a: Side, b: Side): boolean {
  if (!a.walls.length || !b.walls.length) return a.walls.length === b.walls.length;
  const made = ({ id }: WallSeen) => MADE.test(id), all = () => true, [one, two] = [inner(a), inner(b)];
  if (share(a.walls, b.walls, all) < 0.5) return false;
  if (!one.length || !two.length || share(a.walls, b.walls, made) >= 0.8 || share(one, two, made) >= 0.5) return true;
  return share(one, two, all) >= 1 / 3 && furnishedAlike(a, b) >= 1 / 3;
}
