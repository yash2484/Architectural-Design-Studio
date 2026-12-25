import { BufferAttribute, BufferGeometry, Sphere } from "three";
import type { Finish } from "../finishes.ts";

/** Its UVs are metres of plank, along the grain and across it. */
export interface Part { readonly finish: Finish; readonly geometry: BufferGeometry }

/** Millimetres. X and Z locate the centre, Y the underside. A block that faces the front starts at Z instead. */
export interface Block { readonly x?: number; readonly y: number; readonly z?: number; readonly w: number; readonly h: number; readonly d: number }

interface Outline { readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly rx: number; readonly rz: number }
/** One closed slice of a loft. `out` and `up` mix the outline normal with the vertical. */
export interface Ring extends Outline { readonly y: number; readonly out: number; readonly up: number }

export interface Soften {
  /** Corner radius seen from above. */
  readonly corner?: number;
  /** Radius of the top edge, and of the bottom edge when `under` is set. */
  readonly edge?: number;
  readonly under?: number;
  /** Extra height at the middle of the top, included in `h`. */
  readonly crown?: number;
  /** Sideways shift of the top, along Z. */
  readonly lean?: number;
  /** Segments per corner and per edge. */
  readonly round?: number;
  readonly bevel?: number;
  /** Lay the block down so its top faces +Z. The block still reads as X, Y, Z. */
  readonly front?: boolean;
  /** Opening cut through the top, lined to `depth`. */
  readonly hole?: Outline & { readonly depth: number };
}

interface Buffer { readonly positions: number[]; readonly normals: number[]; readonly uvs: number[]; readonly indices: number[] }

const tidy = (value: number) => Math.round(value * 1e9) / 1e9;
const arcs = new Map<number, readonly (readonly [cos: number, sin: number])[]>();
/** Directions around a full turn, with both ends of every corner. */
function arc(round: number) {
  let points = arcs.get(round);
  if (!points) {
    points = Array.from({ length: 4 * (round + 1) }, (_, i) => {
      const angle = (Math.floor(i / (round + 1)) + (i % (round + 1)) / round) * Math.PI / 2;
      return [tidy(Math.cos(angle)), tidy(Math.sin(angle))] as const;
    });
    arcs.set(round, points);
  }
  return points;
}

/** Collects lofted solids by finish. Models are written with their front towards +Z. */
export class Sculptor {
  /** Extra quarter turns for what is drawn next. One turn takes +Z to +X. */
  turn = 0;
  readonly #base: number;
  readonly #buffers = new Map<Finish, Buffer>();
  #pieces = 0;

  constructor(turn = 0) { this.#base = turn; }

  #buffer(finish: Finish) {
    let buffer = this.#buffers.get(finish);
    if (!buffer) {
      buffer = { positions: [], normals: [], uvs: [], indices: [] };
      this.#buffers.set(finish, buffer);
    }
    return buffer;
  }

  /**
   * Lays the grain along the longest side of what was drawn since `start`, as if it were cut from one plank. Across it
   * the grain runs over the edge from one face to the next. On the two ends it follows the longer side of the end. Each
   * piece comes from another part of the plank.
   */
  #plank({ positions, normals, uvs }: Buffer, start: number) {
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < positions.length; i++) {
      const axis = (i - start) % 3, value = positions[i] as number;
      low[axis] = Math.min(low[axis] as number, value);
      high[axis] = Math.max(high[axis] as number, value);
    }
    const size = high.map((value, axis) => value - (low[axis] as number)), [w, h, d] = size as [number, number, number];
    const long = h > w && h > d ? 1 : w >= d ? 0 : 2, sides = [0, 1, 2].filter(axis => axis !== long).sort((a, b) => (size[a] as number) - (size[b] as number));
    const [narrow, wide] = sides as [number, number], shift = this.#pieces++ * 0.377;
    for (let i = start; i < positions.length; i += 3) {
      const along = positions[i + long] as number, across = positions[i + narrow] as number, over = positions[i + wide] as number;
      const end = Math.abs(normals[i + long] as number) > 0.71;
      uvs.push((end ? along + over : along) / 1000 + shift, (end ? across : across + over) / 1000 + shift * 0.61);
    }
  }

  #facing() {
    const turn = (this.#base + this.turn) % 4;
    return { flip: turn === 1 || turn === 2 ? -1 : 1, swap: turn % 2 === 1, across: turn > 1 ? -1 : 1 };
  }

  /** Skins the slices in order, from the underside up, then closes each end that is not `open`. Without `plank` it has no grain. */
  loft(finish: Finish, rings: readonly Ring[], { round = 1, crown = 0, open = "", front, plank = true }: { round?: number; crown?: number; open?: "" | "start" | "end" | "both"; front?: Block; plank?: boolean } = {}) {
    const buffer = this.#buffer(finish), { positions, normals, indices } = buffer, begin = positions.length, { swap, across, flip } = this.#facing(), directions = arc(round), n = directions.length;
    const put = (target: number[], x: number, y: number, z: number) => {
      if (swap) target.push(z * across, y, x * flip);
      else target.push(x * across, y, z * flip);
    };
    const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      if (front) {
        put(positions, (front.x ?? 0) + x, front.y + front.h / 2 - z, (front.z ?? 0) + y);
        put(normals, nx, -nz, ny);
      } else {
        put(positions, x, y, z);
        put(normals, nx, ny, nz);
      }
      return positions.length / 3 - 1;
    };
    const same = (a: number, b: number) => positions[a * 3] === positions[b * 3] &&
      positions[a * 3 + 1] === positions[b * 3 + 1] && positions[a * 3 + 2] === positions[b * 3 + 2];
    const triangle = (a: number, b: number, c: number) => { if (!same(a, b) && !same(b, c) && !same(a, c)) indices.push(a, b, c); };
    const starts = rings.map(ring => {
      const start = positions.length / 3, length = Math.sqrt(ring.out * ring.out + ring.up * ring.up);
      directions.forEach(([cos, sin], i) => {
        const corner = Math.floor(i / (round + 1));
        const cx = (ring.w / 2 - ring.rx) * (corner === 0 || corner === 3 ? 1 : -1), cz = (ring.d / 2 - ring.rz) * (corner < 2 ? 1 : -1);
        const oval = ring.rx > 0 && ring.rz > 0, nx = oval ? cos * ring.rz : cos, nz = oval ? sin * ring.rx : sin;
        const flat = ring.out / length / Math.sqrt(nx * nx + nz * nz);
        vertex(ring.x + cx + cos * ring.rx, ring.y, ring.z + cz + sin * ring.rz, nx * flat, ring.up / length, nz * flat);
      });
      return start;
    });
    for (let i = 1; i < starts.length; i++) {
      const low = starts[i - 1] as number, high = starts[i] as number;
      for (let k = 0; k < n; k++) {
        const next = (k + 1) % n;
        triangle(low + k, high + k, low + next);
        triangle(low + next, high + k, high + next);
      }
    }
    const cap = (index: number, up: number) => {
      const ring = rings.at(index) as Ring, start = starts.at(index) as number;
      const centre = vertex(ring.x, ring.y + (up > 0 ? crown : 0), ring.z, 0, up, 0);
      for (let k = 0; k < n; k++) {
        const next = (k + 1) % n;
        if (up > 0) triangle(centre, start + next, start + k); else triangle(centre, start + k, start + next);
      }
    };
    if (open === "" || open === "end") cap(0, -1);
    if (open === "" || open === "start") cap(-1, 1);
    if (plank) this.#plank(buffer, begin);
    else for (let i = begin; i < positions.length; i += 3) buffer.uvs.push(0, 0);
  }

  /** A block with softened corners and edges. */
  block(finish: Finish, box: Block, soften: Soften = {}) {
    const { x = 0, z = 0 } = box, { front = false, lean = 0, hole, round = 1 } = soften;
    // Laid down, the depth becomes the height of the loft and the height its depth.
    const [w, h, d, y] = front ? [box.w, box.d, box.h, 0] : [box.w, box.h, box.d, box.y];
    if (!(w > 0 && h > 0 && d > 0)) return;
    const half = Math.min(w, d) / 2, crown = Math.min(soften.crown ?? 0, h / 2), body = h - crown;
    const edge = Math.min(soften.edge ?? 0, half * 0.9, body / 2), under = Math.min(soften.under ?? 0, half * 0.9, body / 2);
    const corner = Math.min(Math.max(soften.corner ?? 0, edge, under), half), bevel = soften.bevel ?? 1;
    const slope = crown * 1.6 / (half - edge);
    const ring = (inset: number, height: number, out: number, up: number): Ring => {
      const r = Math.max(0, corner - inset);
      return { x: front ? 0 : x, z: (front ? 0 : z) + lean * (height / h), y: y + height, w: w - 2 * inset, d: d - 2 * inset, rx: r, rz: r, out, up };
    };
    const rings: Ring[] = [];
    const steps = (radius: number) => radius > 0 ? bevel : 1;
    for (let i = 0; i <= steps(under); i++) {
      const t = i / steps(under) * Math.PI / 2;
      rings.push(ring(under * (1 - Math.sin(t)), under * (1 - Math.cos(t)), Math.sin(t), -Math.cos(t)));
    }
    for (let i = 0; i <= steps(edge); i++) {
      const t = i / steps(edge) * Math.PI / 2;
      rings.push(ring(edge * (1 - Math.cos(t)), body - edge * (1 - Math.sin(t)), Math.cos(t) + slope * Math.sin(t), Math.sin(t)));
    }
    if (crown > 0) rings.push(ring(edge + (half - edge) * 0.45, body + crown * 0.72, slope * 0.6, 1));
    if (hole) for (const [out, up, drop] of [[0, 1, 0], [-1, 0, 0], [-1, 0, hole.depth]] as const) rings.push({ ...hole, y: y + h - drop, out, up });
    this.loft(finish, rings, { round, crown: crown * 0.28, open: hole ? "end" : "", ...(front ? { front: { ...box, x, z } } : {}) });
  }

  /** A hollow that starts at a rim and curves down to a floor. */
  bowl(finish: Finish, rim: Outline & { readonly y: number }, depth: number, slope: number, round: number) {
    const base = depth * 0.45, ring = (inset: number, y: number, out: number, up: number): Ring => {
      const kx = Math.max(0.1, 1 - 2 * inset / rim.w), kz = Math.max(0.1, 1 - 2 * inset / rim.d);
      return { x: rim.x, z: rim.z, w: rim.w * kx, d: rim.d * kz, rx: rim.rx * kx, rz: rim.rz * kz, y, out, up };
    };
    const rings = [ring(0, rim.y, -1, 0.25)];
    for (const t of [0, Math.PI / 4, Math.PI / 2])
      rings.push(ring(slope + base * (1 - Math.cos(t)), rim.y - depth + base * (1 - Math.sin(t)), -Math.cos(t), Math.sin(t) + 0.1));
    this.loft(finish, rings, { round, open: "start" });
  }

  /** An upright round or square post that can taper and splay towards its foot. */
  post(finish: Finish, x: number, z: number, from: number, to: number, top: number, foot = top, { splayX = 0, splayZ = 0, round = 1, corner = 0.22 } = {}) {
    const ring = (y: number, size: number, k: number, out: number, up: number): Ring =>
      ({ x: x + splayX * k, z: z + splayZ * k, y, w: size, d: size, rx: size * corner, rz: size * corner, out, up });
    this.loft(finish, [ring(from, foot, 1, 0, -1), ring(from, foot, 1, 1, 0), ring(to, top, 0, 1, 0), ring(to, top, 0, 0, 1)], { round });
  }

  /** A thin leaf along `spine`, from stem to tip, seen from both sides. `sx` and `sz` reach from the spine to its right edge. */
  leaf(finish: Finish, spine: readonly { readonly x: number; readonly y: number; readonly z: number; readonly sx: number; readonly sz: number }[]) {
    const fold = 0.25, rows = spine.map((p, i) => {
      const a = spine[Math.max(0, i - 1)] ?? p, b = spine[Math.min(spine.length - 1, i + 1)] ?? p;
      // The tip has no width, so it borrows the direction of the row before it.
      const { sx, sz } = p.sx || p.sz ? p : a, [tx, ty, tz] = [b.x - a.x, b.y - a.y, b.z - a.z];
      const [nx, ny, nz] = [-ty * sz, tx * sz - tz * sx, ty * sx], n = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const s = Math.sqrt(sx * sx + sz * sz), width = Math.sqrt(p.sx * p.sx + p.sz * p.sz), up = [nx / n, ny / n, nz / n] as const;
      return [-1, 0, 1].map(k => {
        const [ex, ey, ez] = [up[0] - k * fold * sx / s, up[1], up[2] - k * fold * sz / s], e = Math.sqrt(ex * ex + ey * ey + ez * ez);
        return { x: p.x + k * p.sx, y: p.y + Math.abs(k) * Math.min(width, 200) * fold, z: p.z + k * p.sz, n: [ex / e, ey / e, ez / e] as const };
      });
    });
    const buffer = this.#buffer(finish), { positions, normals, indices } = buffer, begin = positions.length, { swap, across, flip } = this.#facing();
    for (const side of [1, -1]) {
      const start = positions.length / 3;
      for (const row of rows) for (const { x, y, z, n: [nx, ny, nz] } of row) {
        if (swap) { positions.push(z * across, y, x * flip); normals.push(side * nz * across, side * ny, side * nx * flip); }
        else { positions.push(x * across, y, z * flip); normals.push(side * nx * across, side * ny, side * nz * flip); }
      }
      for (let i = 1; i < rows.length; i++) for (const k of [0, 1]) {
        const a = start + (i - 1) * 3 + k, b = a + 1, c = a + 3, e = a + 4;
        const put = (p: number, q: number, r: number) => { if (side > 0) indices.push(p, q, r); else indices.push(p, r, q); };
        put(a, b, c);
        if (i < rows.length - 1) put(b, e, c);
      }
    }
    this.#plank(buffer, begin);
  }

  /** Metres. `width` and `depth` squeeze a model that was drawn larger than its footprint. */
  parts(width = 1, depth = 1): readonly Part[] {
    return [...this.#buffers].map(([finish, { positions, normals, uvs, indices }]) => {
      const geometry = new BufferGeometry();
      const place = new Float32Array(positions.length), facing = new Float32Array(normals);
      for (let i = 0; i < positions.length; i += 3) {
        place[i] = (positions[i] as number) * width / 1000;
        place[i + 1] = (positions[i + 1] as number) / 1000;
        place[i + 2] = (positions[i + 2] as number) * depth / 1000;
        if (width === 1 && depth === 1) continue;
        const nx = (normals[i] as number) / width, ny = normals[i + 1] as number, nz = (normals[i + 2] as number) / depth;
        const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
        facing[i] = nx / length;
        facing[i + 1] = ny / length;
        facing[i + 2] = nz / length;
      }
      geometry.setAttribute("position", new BufferAttribute(place, 3));
      geometry.setAttribute("normal", new BufferAttribute(facing, 3));
      geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
      geometry.setIndex(indices);
      geometry.computeBoundingBox();
      geometry.boundingSphere = geometry.boundingBox?.getBoundingSphere(new Sphere()) ?? null;
      return { finish, geometry };
    });
  }
}
