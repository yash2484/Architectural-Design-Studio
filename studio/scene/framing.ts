/** A home as the camera turns around it: half its diagonal on the floor, and half its height. */
export interface Extent { readonly radius: number; readonly rise: number }
/** Half the picture in each direction, as the tangent of its angle. */
export interface Lens { readonly across: number; readonly up: number }
/** `shift` moves the picture up by so much of the tangent. The near corner of a home needs more room than the far one. */
export interface Framing { readonly distance: number; readonly shift: number }

/**
 * The nearest camera distance from which every corner of the home stays in the picture at every turn around its centre.
 * `tilt` is the angle of the view from straight down.
 */
export function frameEveryTurn({ radius, rise }: Extent, tilt: number, { across, up }: Lens): Framing {
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  /** How far away a corner has to be to stay above or below the edge of the picture at tangent `edge`. `side` is 1 for the near corner. */
  const away = (side: 1 | -1, edge: number) => Math.max(...[rise, -rise].map(y => side * radius * sin + y * cos + (radius * cos - side * y * sin) / edge));
  const wide = rise * cos + radius * Math.hypot(1 / across, sin);
  let low = 0, high = up / 2;
  // Both get closer as the shift grows until the far corner touches the upper edge.
  for (let i = 0; i < 40; i++) {
    const shift = (low + high) / 2;
    if (away(1, up + shift) > Math.max(wide, away(-1, up - shift))) low = shift;
    else high = shift;
  }
  return { distance: Math.max(wide, away(1, up + high), away(-1, up - high)), shift: high };
}

export interface Outline { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/** Whether two homes cover about the same ground, so that one camera suits both and they can be compared. */
export function sameOutline(a: Outline, b: Outline): boolean {
  const slack = Math.max(a.width, a.height, b.width, b.height) * 0.1;
  return [a.left - b.left, a.top - b.top, a.left + a.width - b.left - b.width, a.top + a.height - b.top - b.height].every(gap => Math.abs(gap) <= slack);
}
