export interface Aim { readonly x: number; readonly y: number; readonly z: number }

/**
 * Where a ray meets the level plane at `height`, or nothing when it runs away from the plane or meets it farther than
 * `reach`. Near the horizon a pixel covers metres of floor, so what is held there waits for a better aim.
 * `direction` has length 1.
 */
export function onPlane(origin: Aim, direction: Aim, height: number, reach: number): { readonly x: number; readonly z: number } | undefined {
  const along = (height - origin.y) / direction.y;
  if (!(along >= 0) || along > reach) return undefined;
  return { x: origin.x + direction.x * along, z: origin.z + direction.z * along };
}

export type Step = readonly [x: -1 | 0 | 1, y: -1 | 0 | 1];

/**
 * The plan direction that an arrow key points to on screen. `right` is the way to the right of the picture along the
 * floor. The four keys always go four different ways, also when the view stands exactly between two axes.
 */
export function screenStep(right: { readonly x: number; readonly z: number }, key: string): Step | undefined {
  const across: Step = Math.abs(right.x) >= Math.abs(right.z) ? [right.x < 0 ? -1 : 1, 0] : [0, right.z < 0 ? -1 : 1];
  const turned = (x: number, y: number) => [x || 0, y || 0] as unknown as Step;
  switch (key) {
    case "ArrowRight": return across;
    case "ArrowLeft": return turned(-across[0], -across[1]);
    case "ArrowUp": return turned(across[1], -across[0]);
    case "ArrowDown": return turned(-across[1], across[0]);
    default: return undefined;
  }
}
