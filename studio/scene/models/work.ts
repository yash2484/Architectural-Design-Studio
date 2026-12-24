import { ENDS, GAP } from "./common.ts";
import type { Sculptor } from "./shapes.ts";

const { min } = Math;

export function desk(m: Sculptor, w: number, d: number) {
  const chest = min(420, w * 0.32), twin = w >= 2200, body = d - min(60, d * 0.1), size = min(52, d * 0.12);
  m.block("oak", { y: 698, w, h: 32, d }, { corner: 14, edge: 6 });
  for (const side of twin ? ENDS : [1] as const) {
    const x = side * (w / 2 - 24 - chest / 2);
    m.block("walnut", { x, y: GAP, w: chest - 40, h: 60, d: body - 60 });
    m.block("painted", { x, y: 60, z: -8, w: chest, h: 639, d: body - 16 }, { corner: 6, edge: 0 });
    [270, 170, 170].reduce((y, h) => {
      m.block("painted", { x, y, z: body / 2 - 16, w: chest - 8, h: h - 8, d: 16 }, { corner: 6, edge: 3, front: true });
      m.block("steel", { x, y: y + h - 44, z: body / 2, w: min(140, chest * 0.5), h: 10, d: min(18, (d - body) / 2) }, { front: true });
      return y + h;
    }, 70);
  }
  if (!twin) for (const z of ENDS) m.post("walnut", -w / 2 + 24 + size / 2, z * (body - size) / 2, GAP, 700, size, size * 0.7);
  if (twin && w > 4200) for (const z of ENDS) m.post("walnut", 0, z * (body - size) / 2, GAP, 700, size, size * 0.7);
  // The panel at the back marks the side the desk faces.
  const from = -w / 2 + 24 + (twin ? chest : size), to = w / 2 - 24 - chest;
  m.block("oak", { x: (from + to) / 2, y: 340, z: -body / 2 + size / 2, w: to - from, h: 360, d: 20 });
}

/** Its back is towards -Z. Two of the five feet and the back touch the footprint, as on the plan symbol. */
export function officeChair(m: Sculptor, w: number, d: number) {
  const castor = min(60, min(w, d) * 0.09), reachX = (w - castor) / 2, reachZ = (d - castor) / 2, hub = d * 0.05;
  for (const angle of [18, 90, 162, 234, 306]) {
    const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
    // The star is wider towards its single foot, which points backwards.
    const x = -cos / 0.951 * reachX, z = -((sin + 0.809) / 1.809 * 2 - 1) * reachZ;
    m.post("graphite", x, z, GAP, castor, castor, castor, { corner: 0.5, round: 3 });
    m.post("graphite", 0, hub, castor - 8, 128, castor * 0.9, castor * 0.7, { splayX: x, splayZ: z - hub, corner: 0.3 });
  }
  const seat = min(520, w * 0.7), deep = min(500, d * 0.7);
  m.post("graphite", 0, hub, 90, 450, 54, 70, { corner: 0.5, round: 3 });
  m.block("graphite", { y: 430, z: hub, w: seat * 0.6, h: 30, d: deep * 0.6 }, { corner: 20 });
  m.block("sage", { y: 455, z: hub, w: seat, h: 85, d: deep }, { corner: min(110, seat * 0.22), edge: 34, under: 20, crown: 12, round: 3, bevel: 3 });
  const back = min(70, d * 0.11), z = -d / 2 + back / 2 + min(46, d * 0.07);
  m.block("sage", { y: 580, z, w: seat * 0.94, h: 420, d: back }, { corner: min(60, back / 2), edge: 30, under: 30, lean: -min(40, d * 0.06), round: 3, bevel: 3 });
  m.block("graphite", { y: 440, z: z + back * 0.1, w: 50, h: 200, d: 24 });
  for (const x of ENDS) {
    m.block("graphite", { x: x * (seat / 2 + min(24, w * 0.035)), y: 650, z: hub, w: min(48, w * 0.07), h: 28, d: deep * 0.6 }, { corner: 14, edge: 8, round: 2 });
    m.block("graphite", { x: x * (seat / 2 + min(24, w * 0.035)), y: 460, z: hub, w: 22, h: 195, d: 40 });
    m.block("graphite", { x: x * seat * 0.32, y: 440, z: hub, w: seat * 0.42, h: 22, d: 40 });
  }
}
