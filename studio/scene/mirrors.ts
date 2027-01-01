import {
  AlwaysDepth, AlwaysStencilFunc, BufferAttribute, BufferGeometry, type Camera, EqualStencilFunc, Frustum, type Group, KeepStencilOp, type Material, Matrix4, Mesh, PerspectiveCamera, Plane,
  PlaneGeometry, ReplaceStencilOp, ShaderMaterial, Sphere, Vector2, Vector3, Vector4, type WebGLRenderer,
} from "three";
import { furnitureBounds } from "../../packages/plan/furniture.ts";
import type { Box, Point } from "../../packages/plan/model.ts";
import type { Building } from "./building.ts";
import type { Furnishings } from "./furnishings.ts";

/** The most walls whose mirrors show the room in one picture, the nearest ones first. Each draws the home once more, in the pixels of its mirrors only. */
export const MIRRORS = 3;
/** How many drawings of mirrors keep their furniture ready. Someone who walks past many mirrors sees ever new ones together. */
const READY = 12;
/** Metres from which a mirror is so small that plain silver does. */
const FAR = 7;
/** Metres that a mirror is drawn in front of its glass. */
const PROUD = 0.0006;
/** Where along a mirror it is tested whether a wall hides it. */
const SPOTS = [0.01, 0.13, 0.25, 0.38, 0.5, 0.62, 0.75, 0.87, 0.99];

/** The glass of a mirror. `frame` takes a square from -0.5 to 0.5, which faces +Z, to its place in the home. */
export interface Glass { readonly frame: Matrix4; readonly middle: Vector3; readonly facing: Vector3; readonly size: readonly [w: number, h: number]; readonly ends: readonly [Point, Point] }

/** The mirrors that show something. Outside a walk, one that overlaps something has the warning colour instead. A hidden one is not there. */
export function glasses({ items }: Pick<Building, "items">): Glass[] {
  return items.flatMap(({ object, parts }) => parts.flatMap(({ mesh, part }) => {
    const box = mesh.geometry.boundingBox;
    if (part !== "silver" || mesh.material.name !== "silver" || !mesh.layers.isEnabled(0) || !box) return [];
    const middle = box.getCenter(new Vector3()).setZ(box.max.z + PROUD), w = box.max.x - box.min.x, h = box.max.y - box.min.y;
    object.updateMatrix();
    const end = (x: number): Point => { const p = new Vector3(x, middle.y, middle.z).applyMatrix4(object.matrix); return { x: p.x * 1000, y: p.z * 1000 }; };
    return [{
      frame: object.matrix.clone().multiply(new Matrix4().makeTranslation(middle)).multiply(new Matrix4().makeScale(w, h, 1)),
      ends: [end(box.min.x), end(box.max.x)] as const, middle: middle.applyMatrix4(object.matrix), facing: new Vector3(0, 0, 1).transformDirection(object.matrix), size: [w, h] as const,
    }];
  }));
}

/** Whether the line between two points of the plan runs through a box. */
export function crosses(a: Point, b: Point, [x, y, w, d]: Box): boolean {
  let from = 0, to = 1;
  for (const [start, way, low, high] of [[a.x, b.x - a.x, x, x + w], [a.y, b.y - a.y, y, y + d]] as const) {
    if (Math.abs(way) < 1e-9) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const one = (low - start) / way, other = (high - start) / way;
    from = Math.max(from, Math.min(one, other));
    to = Math.min(to, Math.max(one, other));
  }
  return from < to;
}

/** Which items a mirror may show to someone, wherever they stand: those before it with no wall in between. */
export function reflected({ facing, ends: [a, b] }: Glass, boxes: readonly Box[], walls: readonly Box[]): boolean[] {
  const from = [0.02, 0.26, 0.5, 0.74, 0.98].map((at): Point => ({ x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at }));
  return boxes.map(([x, y, w, d]) => [0, 0.5, 1].some(u => [0, 0.5, 1].some(v => {
    const to = { x: x + w * u, y: y + d * v };
    return (to.x - a.x) * facing.x + (to.y - a.y) * facing.z > 0 && from.some(spot => !walls.some(wall => crosses(spot, to, wall)));
  })));
}

const middles = new Sphere(), view = new Matrix4(), seen = new Frustum();
/** Mirrors that hang flat on one wall see the same room, so one drawing does for all of them. */
const alongside = (a: Glass, b: Glass) => a.facing.dot(b.facing) > 0.999999 && Math.abs(a.facing.dot(a.middle) - a.facing.dot(b.middle)) < 0.001;

/** The mirrors in the picture that someone at the camera sees the front of, together with those beside them on the same wall, the nearest one first. `walls` holds what hides them, without openings. */
export function inSight(all: readonly Glass[], camera: Camera, walls: readonly Box[]): Glass[][] {
  const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld), from = { x: eye.x * 1000, y: eye.z * 1000 };
  seen.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const found = all.filter(({ middle, facing, size: [w, h], ends: [a, b] }) =>
    (eye.x - middle.x) * facing.x + (eye.z - middle.z) * facing.z > 0.01 && middle.distanceTo(eye) < FAR && seen.intersectsSphere(middles.set(middle, Math.hypot(w, h) / 2)) &&
    SPOTS.some(at => { const spot = { x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at }; return !walls.some(wall => crosses(from, spot, wall)); }))
    .toSorted((a, b) => a.middle.distanceToSquared(eye) - b.middle.distanceToSquared(eye)), groups: Glass[][] = [];
  for (const glass of found) {
    const group = groups.find(([first]) => first && alongside(first, glass));
    if (group) group.push(glass);
    else if (groups.length < MIRRORS) groups.push([glass]);
  }
  return groups;
}

const point = new Vector3();
/** The part of the canvas around some mirrors, from its lower left corner, or nothing if someone stands so close that a corner is behind them. */
export function frameOf(group: readonly Glass[], camera: Camera, canvas: Vector2): Vector4 | undefined {
  let left = 1, right = -1, low = 1, high = -1;
  for (const { frame } of group) for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) {
    if (point.set(x, y, 0).applyMatrix4(frame).applyMatrix4(camera.matrixWorldInverse).z > -0.01) return undefined;
    point.applyMatrix4(camera.projectionMatrix);
    [left, right, low, high] = [Math.min(left, point.x), Math.max(right, point.x), Math.min(low, point.y), Math.max(high, point.y)];
  }
  const at = (share: number, size: number) => (Math.min(1, Math.max(-1, share)) + 1) / 2 * size, x0 = Math.floor(at(left, canvas.x)), y0 = Math.floor(at(low, canvas.y));
  return new Vector4(x0, y0, Math.ceil(at(right, canvas.x)) - x0, Math.ceil(at(high, canvas.y)) - y0);
}

const mirror = new Matrix4(), plane = new Plane(), near = new Vector4(), corner = new Vector4();
/** Puts `twin` where `camera` is seen in a mirror. Its picture is what the mirror shows, and leaves out what is behind the mirror. */
export function reflect(twin: PerspectiveCamera, camera: PerspectiveCamera, { middle, facing: { x, y, z }, facing }: Glass) {
  const off = 2 * middle.dot(facing);
  mirror.set(1 - 2 * x * x, -2 * x * y, -2 * x * z, off * x, -2 * x * y, 1 - 2 * y * y, -2 * y * z, off * y, -2 * x * z, -2 * y * z, 1 - 2 * z * z, off * z, 0, 0, 0, 1);
  twin.matrixWorld.multiplyMatrices(mirror, camera.matrixWorld);
  twin.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, mirror);
  // The near side of the picture is laid along the mirror (Lengyel, "Oblique View Frustum Depth Projection and Clipping").
  plane.setFromNormalAndCoplanarPoint(facing, middle).applyMatrix4(twin.matrixWorldInverse);
  near.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const lens = twin.projectionMatrix.copy(camera.projectionMatrix), at = lens.elements;
  corner.set((Math.sign(near.x) + at[8]) / at[0], (Math.sign(near.y) + at[9]) / at[5], -1, (1 + at[10]) / at[14]);
  near.multiplyScalar(2 / near.dot(corner));
  [at[2], at[6], at[10], at[14]] = [near.x, near.y, near.z + 1, near.w];
  twin.projectionMatrixInverse.copy(lens).invert();
}

const flat = /* glsl */`
varying vec2 vAt;
void main() {
  vAt = position.xy + 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
/** Turns front faces into back faces and leaves everything else to the camera. The shaders of the walk read no such matrix. */
const TURNED = new Matrix4().makeScale(-1, 1, 1), AS_IT_IS = new Matrix4();

function free(view: ReadonlyMap<string, BufferGeometry>) {
  for (const part of view.values()) {
    // The vertices belong to the furniture, which still needs them.
    for (const name of Object.keys(part.attributes)) part.deleteAttribute(name);
    part.dispose();
  }
}

/**
 * Draws what mirrors show, after the picture itself. A mirror marks its pixels, empties their depth, and the home is drawn
 * into them once more as seen from behind the mirror. So a mirror costs nothing while none is in the picture, it is as sharp
 * as the rest, and it needs no shaders but those that are there already. In a mirror, another one looks like plain silver.
 */
export class Mirrors {
  readonly #room: Group;
  readonly #twin = new PerspectiveCamera();
  readonly #square = new PlaneGeometry(1, 1);
  readonly #canvas = new Vector2();
  readonly #size = { value: new Vector2() };
  /** Marks the pixels where the mirror is in front of everything else. */
  readonly #mark = this.#layer("mirror mark", { colorWrite: false, polygonOffset: true, polygonOffsetUnits: -4, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp }, flat, "void main() { gl_FragColor = vec4(1.0); }");
  /** Moves those pixels as far away as anything can be. */
  readonly #empty = this.#layer("mirror depth", { colorWrite: false, depthWrite: true, depthFunc: AlwaysDepth }, flat.replace("}", "  gl_Position.z = gl_Position.w;\n}"), "void main() { gl_FragColor = vec4(1.0); }");
  /** Glass takes a little light away, and its edge is cut. */
  readonly #film = this.#layer("mirror glass", { transparent: true, depthTest: false }, flat, /* glsl */`
varying vec2 vAt;
uniform vec2 uSize;
void main() {
  vec2 in_ = min(vAt, 1.0 - vAt) * uSize;
  float edge = min(in_.x, in_.y), soft = fwidth(edge), cut = 1.0 - smoothstep(0.012 - soft, 0.012 + soft, edge);
  gl_FragColor = mix(vec4(0.5, 0.57, 0.55, 0.07), vec4(0.93, 0.96, 0.95, 0.2), cut);
}`);
  /** The furniture in the mirrors that are drawn together, by the mesh that draws it. Going through the furniture of the whole home again would take longest. */
  readonly #views = new Map<string, ReadonlyMap<string, BufferGeometry>>();
  #furnishings: Furnishings | undefined;
  #boxes: readonly Box[] = [];
  #all: readonly Glass[] = [];
  #walls: readonly Box[] = [];

  /** `room` holds everything that a mirror can show. The layers are in it as well, so their shaders are made with the others. */
  constructor(room: Group) {
    this.#room = room;
    room.add(this.#mark, this.#empty, this.#film);
  }

  #layer(name: string, look: Partial<ShaderMaterial>, vertexShader: string, fragmentShader: string): Mesh<PlaneGeometry, ShaderMaterial> {
    const mesh = new Mesh(this.#square, new ShaderMaterial({
      name, depthWrite: false, stencilWrite: true, stencilFunc: EqualStencilFunc, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp,
      ...look, uniforms: { uSize: this.#size }, vertexShader, fragmentShader,
    }));
    mesh.name = name;
    mesh.visible = mesh.matrixAutoUpdate = mesh.frustumCulled = false;
    mesh.raycast = () => {};
    return mesh;
  }

  get #layers() { return [this.#mark, this.#empty, this.#film]; }

  /** Follows the building after any change. */
  show(building: Building, furnishings: Furnishings, walls: readonly Box[]) {
    this.#forget();
    this.#furnishings = furnishings;
    this.#boxes = [...building.items.map(({ item }) => furnitureBounds(item)), ...building.plates.map(({ box }) => box)];
    this.#all = glasses(building);
    this.#walls = walls;
  }

  #view(group: readonly Glass[]): ReadonlyMap<string, BufferGeometry> {
    const key = group.map(glass => this.#all.indexOf(glass)).sort((a, b) => a - b).join();
    let view = this.#views.get(key);
    if (!view) {
      const kept = group.map(glass => reflected(glass, this.#boxes, this.#walls)), meshes = new Map(this.#furnishings?.meshes.map(mesh => [mesh.name, mesh.geometry]));
      view = new Map([...this.#furnishings?.only(i => kept.some(each => each[i] === true)) ?? []].map(([name, index]) => {
        const part = new BufferGeometry().setIndex(new BufferAttribute(index, 1));
        Object.assign(part.attributes, meshes.get(name)?.attributes);
        return [name, part];
      }));
      const [oldest] = this.#views;
      if (oldest && this.#views.size >= READY) {
        free(oldest[1]);
        this.#views.delete(oldest[0]);
      }
    }
    // The one that was used last goes to the end, so the first is the one to give up.
    this.#views.delete(key);
    this.#views.set(key, view);
    return view;
  }

  #forget() {
    for (const view of this.#views.values()) free(view);
    this.#views.clear();
  }

  /** Draws into the picture that `camera` has just taken. Returns how many mirrors show the room. */
  draw(renderer: WebGLRenderer, camera: PerspectiveCamera): number {
    if (!this.#all.length) return 0;
    const found = inSight(this.#all, camera, this.#walls);
    if (!found.length) return 0;
    const drawn = (this.#room.children as Mesh[]).filter(mesh => mesh.visible).map(mesh => ({ mesh, culled: mesh.frustumCulled, whole: mesh.geometry, look: mesh.material as Material })), looks = new Set(drawn.map(({ look }) => look));
    const { autoClear } = renderer, follows = this.#room.matrixWorldAutoUpdate;
    renderer.autoClear = false;
    this.#twin.matrixWorldAutoUpdate = false;
    renderer.getSize(this.#canvas);
    try {
      found.forEach((group, i) => {
        // Nothing outside this frame needs to be looked at twice.
        const [first] = group as [Glass, ...Glass[]], part = frameOf(group, camera, this.#canvas);
        if (part) renderer.setScissor(part);
        renderer.setScissorTest(part !== undefined);
        const lay = (layer: Mesh<PlaneGeometry, ShaderMaterial>) => {
          layer.material.stencilRef = i + 1;
          layer.visible = true;
          for (const glass of group) {
            this.#size.value.set(...glass.size);
            layer.matrix.copy(glass.frame);
            layer.matrixWorldNeedsUpdate = true;
            renderer.render(layer, camera);
          }
          layer.visible = false;
        };
        lay(this.#mark);
        lay(this.#empty);
        reflect(this.#twin, camera, first);
        this.#room.matrixWorldAutoUpdate = false;
        const view = this.#view(group);
        for (const { mesh, look, whole } of drawn) {
          mesh.geometry = view.get(mesh.name) ?? whole;
          mesh.matrixWorld.copy(look instanceof ShaderMaterial ? TURNED : AS_IT_IS);
          mesh.frustumCulled = false;
        }
        for (const look of looks) Object.assign(look, { stencilWrite: true, stencilWriteMask: 0, stencilFunc: EqualStencilFunc, stencilRef: i + 1 });
        renderer.render(this.#room, this.#twin);
        this.#room.matrixWorldAutoUpdate = follows;
        lay(this.#film);
      });
    } finally {
      renderer.setScissorTest(false);
      for (const { mesh, culled, whole } of drawn) {
        mesh.geometry = whole;
        mesh.matrixWorld.copy(AS_IT_IS);
        mesh.frustumCulled = culled;
      }
      for (const look of looks) look.stencilWrite = false;
      this.#room.matrixWorldAutoUpdate = follows;
      renderer.autoClear = autoClear;
    }
    return found.flat().length;
  }

  /** Frees the mirrors but not their shaders. All of it comes back with the next picture. */
  leave() {
    this.#square.dispose();
    this.#forget();
  }

  release() {
    for (const { material } of this.#layers) material.dispose();
  }
}
