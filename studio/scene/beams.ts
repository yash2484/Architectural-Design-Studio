import { type Vector3, Vector4 } from "three";
import type { Enclosure, Sun } from "./roomlight.ts";

/** Sunlit air under one window. Its numbers are in the order in which the shader reads them. */
export interface Beam {
  /** Whether the wall runs along X, and where its inner face is on the other axis. */
  readonly wall: Vector4;
  /**
   * The least and the most of four numbers of a place in the beam: where its ray of sun passes the wall, along it and up,
   * and then the place itself, along the wall and away from it. The last two keep a beam in its room.
   */
  readonly low: Vector4;
  readonly high: Vector4;
}

/** How many beams are drawn at once, the nearest ones first. */
export const BEAMS = 6;
const NONE: Beam = { wall: new Vector4(), low: new Vector4(), high: new Vector4() };

/** Every beam of sun in the home. Rooms on the shady side have none. */
export function beamsOf(rooms: readonly Enclosure[], floor: number, sun: Sun): Beam[] {
  return rooms.flatMap(({ outline, gaps }) => {
    const xs = outline.map(({ x }) => x / 1000), zs = outline.map(({ y }) => y / 1000), x = [Math.min(...xs), Math.max(...xs)] as const, z = [Math.min(...zs), Math.max(...zs)] as const;
    return gaps.flatMap(({ along, lo, hi, at, into, sill, head, deep, beyond }): Beam[] => {
      const [beside, towards] = along ? [sun.x, sun.z] : [sun.z, sun.x], [wide, far] = along ? [x, z] : [z, x];
      if (beyond !== undefined || towards * into >= -0.05) return [];
      // The sun has to pass the outer face of the wall as well, which cuts a little off one side and off the top.
      const shift = beside * deep / Math.abs(towards), rise = sun.y * deep / Math.abs(towards);
      const [left, right, top] = [Math.max(lo, lo - shift), Math.min(hi, hi - shift), head - rise];
      if (left >= right || sill >= top) return [];
      return [{ wall: new Vector4(along ? 1 : 0, at), low: new Vector4(left, floor + sill, wide[0], into > 0 ? at : far[0]), high: new Vector4(right, floor + top, wide[1], into > 0 ? far[1] : at) }];
    });
  });
}

/** Puts the beams nearest to the visitor where the shaders look for them. Returns how many there are. */
export function nearest(beams: readonly Beam[], eye: Vector3, into: Vector4[]): number {
  const away = ({ wall, low, high }: Beam) => { const middle = (low.x + high.x) / 2, [x, z] = wall.x ? [middle, wall.y] : [wall.y, middle]; return (x - eye.x) ** 2 + (z - eye.z) ** 2; };
  const near = beams.length > BEAMS ? [...beams].sort((a, b) => away(a) - away(b)) : beams, count = Math.min(BEAMS, near.length);
  for (let i = 0; i < BEAMS; i++) { const { wall, low, high } = near[i] ?? NONE; into[3 * i]?.copy(wall); into[3 * i + 1]?.copy(low); into[3 * i + 2]?.copy(high); }
  return count;
}

/** Expects `uSun`, `uSunView`, `uSunShadow` and `noise`. */
export const beamShader = /* glsl */`
uniform vec4 uBeams[${3 * BEAMS}];
uniform int uBeamCount;
/** The light that sunny air adds on the way from the eye to a place. Every surface asks for itself, so this needs no picture of its own. */
float sunInAir(vec3 from, vec3 to) {
  vec3 way = to - from;
  float far = length(way), start = noise() + 0.5;
  way /= far;
  // The two longest ways through a beam: where they begin and end, how far the sun has come from the wall there, and how much further for each metre.
  vec4 most = vec4(0.0), next = vec4(0.0);
  for (int i = 0; i < uBeamCount; i++) {
    vec4 wall = uBeams[3 * i], low = uBeams[3 * i + 1], high = uBeams[3 * i + 2];
    vec2 at = mix(from.zx, from.xz, wall.x), step = mix(way.zx, way.xz, wall.x), sun = mix(uSun.zx, uSun.xz, wall.x);
    float reach = (wall.y - at.y) / sun.y, more = -step.y / sun.y;
    vec4 place = vec4(at.x + sun.x * reach, from.y + uSun.y * reach, at), each = vec4(step.x + sun.x * more, way.y + uSun.y * more, step);
    each += vec4(lessThan(abs(each), vec4(1e-5))) * 2e-5;
    vec4 a = (low - place) / each, b = (high - place) / each, enter = min(a, b), leave = max(a, b);
    float begin = max(max(max(enter.x, enter.y), max(enter.z, enter.w)), 0.0), end = min(min(min(leave.x, leave.y), min(leave.z, leave.w)), far);
    vec4 found = vec4(begin, end, reach, more);
    if (end - begin > most.y - most.x) { next = most; most = found; }
    else if (end - begin > next.y - next.x) next = found;
  }
  if (most.y <= most.x) return 0.0;
  float sum = 0.0;
  // Frames and furniture keep the sun off parts of a beam.
  #pragma unroll_loop_start
  for ( int i = 0; i < 8; i ++ ) {
    { vec4 beam = UNROLLED_LOOP_INDEX < 5 ? most : next;
      float along = mix(beam.x, beam.y, UNROLLED_LOOP_INDEX < 5 ? (float(UNROLLED_LOOP_INDEX) + start) / 5.0 : (float(UNROLLED_LOOP_INDEX - 5) + start) / 3.0);
      vec4 spot = uSunView * vec4(from + way * along, 1.0);
      sum += textureLod(uSunShadow, vec3(spot.xy, spot.z - 0.0004), 0.0) * exp(-0.3 * (beam.z + beam.w * along)) * smoothstep(0.0, 2.5, along) * (beam.y - beam.x) / (UNROLLED_LOOP_INDEX < 5 ? 5.0 : 3.0); }
  }
  #pragma unroll_loop_end
  // Dust sends most light onwards, so a beam shows best against the sun.
  float against = max(0.0, dot(way, uSun));
  return 0.35 * (1.0 - exp(-sum * (0.04 + 0.85 * against * against)));
}`;
