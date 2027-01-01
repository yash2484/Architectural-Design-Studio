import { CEILING_MM, FAN_BLADES } from "../../../packages/plan/furniture.ts";
import type { Finish } from "../finishes.ts";
import { ENDS, GAP } from "./common.ts";
import type { Corner, Ring, Sculptor } from "./shapes.ts";

const { cos, max, min, PI, sin } = Math;

/** A round body around an upright axis, from its underside up. Each slice has a width, a depth, a height and the way it faces. */
type Slice = readonly [w: number, d: number, y: number, out: number, up: number];
const turned = (m: Sculptor, finish: Finish, z: number, slices: readonly Slice[], round: number, open: "" | "start" | "end" = "") =>
  m.loft(finish, slices.map(([w, d, y, out, up]): Ring => ({ x: 0, z, w, d, rx: w / 2, rz: d / 2, y, out, up })), { round, open });

/** The indoor part of a split unit. The air goes in through the grille on top and out under the flap at the front. */
export function airConditioner(m: Sculptor, w: number, d: number) {
  const low = 2200 + GAP, high = 2500 - GAP, back = -d / 2, lip = min(5, d * 0.04), face = d / 2 - lip, deep = face - back, inset = min(34, w * 0.05), slot = low + 58;
  // The back is square at the wall. The front is rounded, and ends above the slot.
  m.block("ceramic", { y: slot, z: back + deep / 2, w, h: high - slot, d: deep }, { corner: min(26, w * 0.1), edge: min(38, deep * 0.3), under: 5, round: 3, bevel: 4 });
  m.block("ceramic", { y: low, z: back + deep * 0.3, w, h: high - low - 1.5, d: deep * 0.6 }, { corner: 3, edge: 3, under: min(14, deep * 0.1), bevel: 2 });
  for (const x of ENDS) m.block("ceramic", { x: x * (w - inset) / 2, y: low + 5, z: back + deep * 0.47, w: inset, h: slot - low + 20, d: deep * 0.94 }, { corner: min(14, inset * 0.45), under: min(14, inset * 0.4), round: 2, bevel: 2 });
  // Dark inside, with upright vanes that steer the air.
  const inner = w - 2 * inset, vanes = max(2, min(16, Math.round(inner / 62)));
  m.block("graphite", { y: low + 14, z: back + deep * 0.68, w: inner, h: slot - low - 8, d: deep * 0.3 });
  for (let i = 0; i < vanes; i++) m.block("steel", { x: inner * ((i + 0.5) / vanes - 0.5), y: low + 18, z: back + deep * 0.835, w: min(3, inner * 0.02), h: slot - low - 20, d: deep * 0.05 });
  // The flap is a little open: its lower edge stands forward.
  m.block("ceramic", { y: low + 7, z: face - min(9, d * 0.06), w: inner - min(8, inner * 0.04), h: slot - low - 15, d: min(9, d * 0.06) }, { corner: 3, edge: 3, under: 3, lean: -min(12, d * 0.07), round: 2 });
  // A seam below the front panel, and a small display.
  m.block("graphite", { y: slot + 24, z: face - 3, w: w - 2 * min(26, w * 0.1), h: 2.5, d: 3.6 }, { front: true });
  m.block("steel", { y: slot + 23, z: face - 2, w: w * 0.36, h: 4.5, d: d / 2 - face + 2 }, { corner: 1, front: true });
  m.block("graphite", { x: w * 0.36, y: slot + 48, z: face - 2, w: min(56, w * 0.09), h: 20, d: 3 }, { corner: 5, front: true });
  // The grille lies on the flat part of the top.
  const grille = deep * 0.56, z = back + deep * 0.36, across = w - 2 * min(48, w * 0.1);
  m.block("graphite", { y: high - 4, z, w: across, h: 4.4, d: grille });
  for (let i = 0; i < 6; i++) m.block("ceramic", { y: high - 4, z: z + grille * (i / 5 - 0.5), w: across + 4, h: 5, d: grille * 0.085 }, { edge: 1 });
}

/** A canopy, a rod, a motor and three blades on their irons. The blades are pitched, as they have to push the air down. */
export function ceilingFan(m: Sculptor, w: number, d: number) {
  const low = 2380 + GAP, top = CEILING_MM - GAP, small = min(w, d), r = small / 2, motor = min(210, small * 0.175), blades = low + 74;
  turned(m, "graphite", 0, [[motor * 0.42, motor * 0.42, top - 58, 0.6, -1], [motor * 0.62, motor * 0.62, top - 42, 1, -0.5], [motor * 0.68, motor * 0.68, top - 8, 1, 0], [motor * 0.68, motor * 0.68, top, 1, 0]], 6);
  const rod = min(22, small * 0.03);
  m.post("graphite", 0, 0, low + 120, top - 50, rod, rod, { corner: 0.5, round: 2 });
  turned(m, "steel", 0, [[rod * 2.2, rod * 2.2, low + 128, 1, 0], [rod * 2.2, rod * 2.2, low + 146, 1, 0.3], [rod * 1.2, rod * 1.2, low + 160, 0.5, 1]], 4, "start");
  // The housing bulges in the middle and has a steel cap below, which is the lowest part.
  turned(m, "graphite", 0, [[motor * 0.6, motor * 0.6, low + 16, 0.3, -1], [motor * 0.86, motor * 0.86, low + 26, 0.7, -0.7], [motor, motor, low + 48, 1, -0.1], [motor, motor, low + 92, 1, 0.1], [motor * 0.88, motor * 0.88, low + 116, 0.7, 0.7], [motor * 0.4, motor * 0.4, low + 132, 0.3, 1]], 7);
  turned(m, "steel", 0, [[motor * 0.2, motor * 0.2, low, 0.15, -1], [motor * 0.44, motor * 0.44, low + 5, 0.6, -0.8], [motor * 0.56, motor * 0.56, low + 18, 1, -0.2]], 6, "end");
  const slope = Math.tan(12 * PI / 180);
  for (const degrees of FAN_BLADES) {
    const angle = degrees * PI / 180, c = cos(angle), s = sin(angle);
    /** A place `along` the blade, `aside` of its middle and `up` from its pitched plane. An oval fan is a stretched round one. */
    const at = (along: number, aside: number, up: number): Corner =>
      ({ x: (c * along - s * aside) * w / small, y: blades + up - aside * slope, z: (s * along + c * aside) * d / small, u: along / 1000 + degrees, v: (aside + up) / 1000 });
    /** A thin plank through its half widths. Its corners run once around it, so that its edges look rounded. Both ends are closed. */
    const plank = (finish: Finish, stations: readonly (readonly [along: number, half: number])[], from: number, height: number) => {
      const [first, last] = [stations[0], stations.at(-1)].map(end => end ?? [0, 0]) as [readonly [number, number], readonly [number, number]];
      const row = ([along, half]: readonly [number, number], thick = height) => {
        const under = from + (height - thick) / 2, edge = half - min(6, half * 0.3), corner = ([aside, up]: readonly [number, number]) => at(along, aside, up);
        return ([[0, under], [-edge, under], [-half, under + thick / 2], [-edge, under + thick], [edge, under + thick], [half, under + thick / 2], [edge, under], [0, under]] as const).map(corner);
      };
      m.sheet(finish, stations.map(each => row(each)));
      // The ends bend sharply, so they do not share the light of the long sides.
      m.sheet(finish, [row([first[0] - 2, first[1]], 1), row(first)]);
      m.sheet(finish, [row(last), row([last[0] + 2, last[1]], 1)]);
    };
    // A very wide fan has longer blades, not broader ones that would dip below its motor.
    const reach = r / Math.hypot(1, 0.05) - 2.5, broad = min(r, 640);
    // The tip is half an oval.
    const tip = [0, 0.35, 0.6, 0.8, 0.93, 0.99].map((t): [number, number] => [reach * (0.88 + 0.12 * t), broad * 0.124 * Math.sqrt(1 - t * t)]);
    plank("oak", [[r * 0.24, broad * 0.074], [r * 0.55, broad * 0.102], ...tip], 0, 7);
    plank("steel", [[motor * 0.4, broad * 0.028], [r * 0.38, broad * 0.05]], -5, 5.5);
  }
}

/** A flat screen that is off, on a bracket. A narrower one is lower too, so that it keeps its shape. */
export function tv(m: Sculptor, w: number, d: number) {
  const low = 900 + GAP, high = min(1600 - GAP - low, w * 0.565), back = -d / 2, thick = min(26, d * 0.4), z = d / 2 - thick, bezel = min(7, w * 0.03), chin = bezel * 1.8;
  m.block("graphite", { y: low, z, w, h: high, d: thick - 1.5 }, { corner: min(6, bezel), edge: min(3, thick * 0.2), round: 2, front: true });
  // The frame is slightly in front of the screen.
  m.block("steel", { y: low, z: d / 2 - 5, w, h: chin, d: 5 }, { corner: min(3, bezel * 0.4), edge: 1, front: true });
  m.block("steel", { y: low + high - bezel, z: d / 2 - 5, w, h: bezel, d: 5 }, { corner: min(3, bezel * 0.4), edge: 1, front: true });
  for (const x of ENDS) m.block("steel", { x: x * (w - bezel) / 2, y: low + chin, z: d / 2 - 5, w: bezel, h: high - chin - bezel, d: 5 }, { front: true });
  // The electronics are in the lower half of the back, and the bracket holds it at the wall.
  m.block("graphite", { y: low + high * 0.08, z: back + (z - back) * 0.4, w: w * 0.74, h: high * 0.46, d: (z - back) * 0.6 + 1 }, { corner: min(20, w * 0.05), edge: 2, front: true });
  m.block("steel", { y: low + high * 0.32, z: back, w: w * 0.3, h: high * 0.4, d: (z - back) * 0.3 }, { corner: min(8, w * 0.02), front: true });
  for (const x of ENDS) m.block("steel", { x: x * w * 0.1, y: low + high * 0.26, z: back + (z - back) * 0.25, w: min(30, w * 0.03), h: high * 0.52, d: (z - back) * 0.75 + 1 }, { front: true });
}

/** An upright tank with domed ends. Cold water comes in and hot water goes out through the pipes below it. */
export function waterHeater(m: Sculptor, w: number, d: number) {
  const low = 2100 + GAP, high = 2550 - GAP, back = -d / 2, gap = min(24, d * 0.07), knob = min(14, d * 0.04), deep = d - gap - knob, z = back + gap + deep / 2, foot = low + 74;
  const ring = (k: number, y: number, out: number, up: number): Slice => [w * k, deep * k, y, out, up];
  turned(m, "ceramic", z, [ring(0.4, foot, 0.12, -1), ring(0.7, foot + 9, 0.35, -1), ring(0.9, foot + 26, 0.8, -0.8), ring(0.985, foot + 48, 1, -0.3), ring(1, foot + 66, 1, 0),
    ring(1, high - 66, 1, 0), ring(0.985, high - 48, 1, 0.3), ring(0.9, high - 26, 0.8, 0.8), ring(0.7, high - 9, 0.35, 1), ring(0.4, high, 0.12, 1)], 7);
  // The seams where the ends meet the tank.
  for (const y of [foot + 62, high - 66]) turned(m, "steel", z, [[w - 1, deep - 1, y, 0, -1], [w, deep, y, 1, 0], [w, deep, y + 4, 1, 0], [w - 1, deep - 1, y + 4, 0, 1]], 7);
  for (const y of [foot + 90, high - 120]) m.block("steel", { y, z: back, w: w * 0.5, h: 30, d: gap + deep * 0.12 }, { corner: 3, front: true });
  // A dial in a ring and a small lamp above it, low at the front where a hand reaches it.
  const face = z + deep / 2, size = min(66, w * 0.18), y = foot + 118;
  const round = (finish: Finish, across: number, from: number, to: number, at = y) => m.block(finish, { y: at - across / 2, z: from, w: across, h: across, d: to - from }, { corner: across / 2, edge: min(2, (to - from) * 0.3), round: 4, front: true });
  round("steel", size, face - 6, face + knob * 0.35);
  round("graphite", size * 0.72, face, face + knob * 0.7);
  m.block("steel", { y: y + size * 0.02, z: face + knob * 0.5, w: size * 0.09, h: size * 0.3, d: knob * 0.5 }, { front: true });
  round("clay", size * 0.16, face - 5, face + knob * 0.3, y + size * 0.82);
  // The pipes go down from the tank and then into the wall.
  const pipe = min(22, w * 0.06, d * 0.06);
  for (const x of ENDS) {
    m.post("steel", x * w * 0.15, z, low, foot + 12, pipe, pipe, { corner: 0.5, round: 2 });
    m.post("steel", x * w * 0.15, z, foot - 16, foot + 6, pipe * 1.7, pipe * 1.7, { corner: 0.5, round: 2 });
    m.block("steel", { x: x * w * 0.15, y: low, z: back, w: pipe, h: pipe, d: z - back }, { corner: pipe / 2, round: 2, front: true });
  }
}
