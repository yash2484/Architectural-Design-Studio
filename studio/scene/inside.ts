import {
  type BufferGeometry, ClampToEdgeWrapping, Color, Data3DTexture, DataTexture, DepthTexture, DoubleSide, FloatType, Group, HalfFloatType, LessEqualCompare,
  LinearFilter, LinearMipmapLinearFilter, type Material, Mesh, MeshBasicMaterial, type MeshStandardMaterial, NearestFilter, OrthographicCamera, Matrix4, type PerspectiveCamera,
  RedFormat, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, type Texture, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { BEAMS, type Beam, beamsOf, nearest } from "./beams.ts";
import { type BuildingModel, HEIGHTS_MM } from "./building.ts";
import { isPaint, isWall, PALETTE, type Surface } from "./finishes.ts";
import { feelUniform, GRAIN, NAMES } from "./furnishings.ts";
import { leafColours } from "./leaves.ts";
import { feelUniforms } from "./relief.ts";
import { glowing, GLOWS, LAMP_ROW, LAMPS_AT, lampsSeen, lightsOf, writeLamps } from "./glow.ts";
import { Mirrors } from "./mirrors.ts";
import { type Enclosure, type Gap, type Lit, type RoomLight, RoomLights, LEVELS, PANES } from "./roomlight.ts";
import { ceilings, enclosures, type RoomMap, roomMap } from "./roommap.ts";
import type { Street } from "./street.ts";
import { backdropShader, glassShader, leafShader, surfaceShader } from "./inside-shaders.ts";

/** Lower than over the model from outside, so it reaches a good way into the rooms. */
export const LOW_SUN = new Vector3(-0.5, 0.68, 0.74).normalize();
/** Metres in one texel of the sun's shadow, the most texels along a side, and room for its soft edge in metres. */
const TEXEL_M = 0.024, SHADOW = 2048, SOFT_M = 0.4;
/** Sun falls into a room, so none of it lands above the highest opening. */
const HIGHEST = Math.max(HEIGHTS_MM.windowHead, HEIGHTS_MM.doorHead, HEIGHTS_MM.passageHead) / 1000;
/** Metres between the places that know how much furniture is around them. */
const CLUTTER = 0.125;
/** Shade on the floor, then glass, from the far one to the near one. */
const SEEN_THROUGH = ["contact", "rug-shade", "glazing", "furniture-glass"];
/** Milliseconds for new light in one frame, after a change while someone is inside. */
const WORK_MS = 5;
const DAYTIME = JSON.stringify("day");

/** What a roller leaves on a painted wall. It is too fine to see from outside. */
const ROLLER = feelUniforms({ relief: "plaster", deep: 1, laid: true });

/** A texture that keeps its place on the graphics card while its size stays the same. */
class Slot {
  readonly uniform: { value: Texture | null } = { value: null };
  #size = "";
  /** Shows these texels. `make` creates the texture around them when none of that size is there. */
  write(texels: Uint8Array | Uint16Array | Float32Array, size: readonly number[], make: () => Texture) {
    const key = size.join();
    if (this.uniform.value && this.#size === key) (this.uniform.value.image as { data: unknown }).data = texels;
    else {
      this.dispose();
      this.uniform.value = make();
      this.#size = key;
    }
    this.uniform.value.needsUpdate = true;
  }
  dispose() {
    this.uniform.value?.dispose();
    this.uniform.value = null;
    this.#size = "";
  }
}

const flat = (texture: Texture, filter: typeof LinearFilter | typeof NearestFilter) => {
  texture.magFilter = texture.minFilter = filter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  return texture;
};

/** Half precision for numbers from 0 to 60,000. What is smaller than it can tell from 0 becomes 0. */
export function halves(values: Float32Array): Uint16Array {
  const all = new Uint32Array(values.buffer, values.byteOffset, values.length), out = new Uint16Array(values.length);
  for (let i = 0; i < all.length; i++) { const word = all[i] as number; out[i] = word > 0x38800000 ? word - 0x38000000 >> 13 : 0; }
  return out;
}
/** Most rooms keep their light when one of them changes. */
const kept = new WeakMap<Float32Array, Uint16Array>();
function halved(values: Float32Array): Uint16Array {
  const found = kept.get(values) ?? halves(values);
  kept.set(values, found);
  return found;
}

const NOTHING = { points: new Float32Array(), area: new Float32Array() };
/**
 * Where the surface of a model is, as one point for each small cell of space it runs through and the area in that cell.
 * It is the same for every item of a kind and size.
 */
const spread = new WeakMap<BufferGeometry, { readonly points: Float32Array; readonly area: Float32Array }>();
function pointsOn(geometry: BufferGeometry) {
  let found = spread.get(geometry);
  const box = geometry.boundingBox, position = geometry.getAttribute("position").array, index = geometry.getIndex()?.array;
  if (found || !box || !index) return found;
  const { min, max } = box, nx = Math.floor((max.x - min.x) / CLUTTER) + 1, ny = Math.floor((max.y - min.y) / CLUTTER) + 1, nz = Math.floor((max.z - min.z) / CLUTTER) + 1;
  /** Area, then the place times the area. */
  const cells = new Float32Array(nx * ny * nz * 4);
  for (let i = 0; i < index.length; i += 3) {
    const a = (index[i] as number) * 3, b = (index[i + 1] as number) * 3, c = (index[i + 2] as number) * 3, ax = position[a] as number, ay = position[a + 1] as number, az = position[a + 2] as number;
    const ux = (position[b] as number) - ax, uy = (position[b + 1] as number) - ay, uz = (position[b + 2] as number) - az, vx = (position[c] as number) - ax, vy = (position[c + 1] as number) - ay, vz = (position[c + 2] as number) - az;
    const px = uy * vz - uz * vy, py = uz * vx - ux * vz, pz = ux * vy - uy * vx, area = Math.sqrt(px * px + py * py + pz * pz) / 2;
    if (area < 1e-6) continue;
    const n = Math.min(24, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)) / CLUTTER)), share = area / n / n;
    // The middles of n by n smaller triangles.
    for (let r = 0; r < n; r++) for (let k = 0; k < 2 * (n - r) - 1; k++) {
      const third = k % 2 === 0 ? 1 / 3 : 2 / 3, s = ((k >> 1) + third) / n, t = (r + third) / n, x = ax + ux * s + vx * t, y = ay + uy * s + vy * t, z = az + uz * s + vz * t;
      const at = ((Math.floor((y - min.y) / CLUTTER) * nz + Math.floor((z - min.z) / CLUTTER)) * nx + Math.floor((x - min.x) / CLUTTER)) * 4;
      cells[at] = (cells[at] as number) + share;
      cells[at + 1] = (cells[at + 1] as number) + x * share;
      cells[at + 2] = (cells[at + 2] as number) + y * share;
      cells[at + 3] = (cells[at + 3] as number) + z * share;
    }
  }
  const points: number[] = [], areas: number[] = [];
  for (let i = 0; i < cells.length; i += 4) {
    const area = cells[i] as number;
    if (!area) continue;
    points.push((cells[i + 1] as number) / area, (cells[i + 2] as number) / area, (cells[i + 3] as number) / area);
    areas.push(area);
  }
  found = { points: new Float32Array(points), area: new Float32Array(areas) };
  spread.set(geometry, found);
  return found;
}

interface Uniform { value: unknown }

/**
 * The home for someone standing in it: the same walls, floors and furniture as from outside, with a ceiling over every
 * room, light that comes in at the windows, and a horizon behind the glass. The light is worked out once for each
 * change of the plan and looked up from then on, so a frame costs no more than from outside. In the `evening` it comes
 * from the lamps instead. That has shaders of its own, so neither time of day pays for the other.
 */
export class Inside {
  readonly group = new Group();
  readonly #twins = new Map<Mesh, Mesh>();
  readonly #casters = new Map<Mesh, Mesh>();
  readonly #looks = new Map<string, Material>();
  /** Whether it is evening from the next `show` on. */
  evening = false;
  readonly #mirrors = new Mirrors(this.group);
  readonly #ceiling: Mesh;
  readonly #backdrop: Mesh;
  /** Each time of day keeps its light, so that it is there at once when it comes back. */
  readonly #daylight = new RoomLights();
  readonly #lamplight = new RoomLights();
  readonly #map = new Slot();
  readonly #walls = new Slot();
  readonly #table = new Slot();
  readonly #volume = new Slot();
  readonly #clutter = new Slot();
  readonly #uniforms: Record<string, Uniform>;
  /** What the sun sees, drawn once per change into `#shadow`. */
  readonly #stage = new Scene();
  readonly #eye = new OrthographicCamera();
  readonly #solid = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
  #shadow: WebGLRenderTarget | undefined;
  #texels: readonly [number, number] = [1, 1];
  #stale = true;
  /** Whether some room still shows the light it had before a change. */
  #dark = false;
  #shape = "";
  /** The lamps that the light was made for. */
  #hour = DAYTIME;
  #rooms: readonly Enclosure[] = [];
  #where: RoomMap | undefined;
  #standing = "";
  /** Follows furniture that may have moved, one frame after everything else. */
  #moved: (() => void) | undefined;
  /** The windows of each room, as the shaders read them. */
  #panes: readonly (readonly number[])[] = [];
  /** The sunlit air of all rooms. */
  #beams: readonly Beam[] = [];
  /** The light that is in `#volume`. */
  #lit: readonly Float32Array[] = [];

  constructor() {
    this.group.name = "inside";
    this.#uniforms = {
      uRooms: this.#map.uniform, uWalls: this.#walls.uniform, uTable: this.#table.uniform, uLight: this.#volume.uniform, uClutter: this.#clutter.uniform,
      uPlan: { value: new Vector4() }, uAcross: { value: new Vector2() }, uLevels: { value: new Vector3() },
      uClutterLow: { value: new Vector3() }, uClutterSize: { value: new Vector3(1, 1, 1) },
      uSunShadow: { value: null }, uSunView: { value: new Matrix4() }, uSun: { value: LOW_SUN }, uSoft: { value: new Vector2() },
      uBeams: { value: Array.from({ length: 3 * BEAMS }, () => new Vector4()) }, uBeamCount: { value: 0 },
      uGlows: { value: Array.from({ length: 2 * GLOWS }, () => new Vector4()) }, uGlowCount: { value: 0 },
    };
    this.#ceiling = new Mesh(undefined, this.#ceilingLook());
    this.#ceiling.name = "ceiling";
    this.#ceiling.renderOrder = 2;
    this.#backdrop = new Mesh(new SphereGeometry(1, 32, 24), this.#backdropLook());
    this.#backdrop.name = "backdrop";
    this.#backdrop.renderOrder = 3;
    for (const mesh of [this.#ceiling, this.#backdrop]) {
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.group.add(mesh);
    }
    this.#stage.matrixWorldAutoUpdate = false;
  }

  /** A look for the time of day. It is made once and kept. */
  #kept(name: string, make: () => Material): Material {
    const key = this.evening ? `${name} in the evening` : name, look = this.#looks.get(key) ?? make();
    this.#looks.set(key, look);
    return look;
  }
  #shader(name: string, shader: { readonly vertexShader: string; readonly fragmentShader: string }, own: Record<string, Uniform> = {}, defines: Record<string, string> = {}): ShaderMaterial {
    return new ShaderMaterial({ name, ...shader, defines: this.evening ? { ...defines, EVENING: "" } : defines, uniforms: { ...this.#uniforms, ...own } });
  }
  #surface(name: string, defines: Record<string, string>, own: Record<string, Uniform>): ShaderMaterial {
    return this.#shader(name, surfaceShader, own, defines);
  }
  #ceilingLook() { return this.#kept("ceiling", () => this.#surface("ceiling", { CEILING: "", MATTE: "" }, { uColor: { value: new Color(0xfffbf3) }, uRough: { value: 1 } })); }
  /** What lies around the home instead of level ground. */
  street: Street | undefined;
  #backdropLook() {
    const street = this.street?.view(this.evening);
    if (street) return street;
    return this.#kept("backdrop", () => { const look = this.#shader("backdrop", backdropShader); look.side = DoubleSide; look.depthWrite = false; return look; });
  }

  /** How a surface looks from inside. It keeps the colour, pattern and offset it has from outside. */
  #look(source: Material, grain: Texture, relief: Texture): Material {
    return this.#kept(source.name, () => this.#like(source, grain, relief));
  }
  #like(source: Material, grain: Texture, relief: Texture): Material {
    let look: Material;
    const { name } = source, { color, map, roughness } = source as MeshStandardMaterial, shape = source.userData.relief as Record<string, Uniform> | undefined, paint = isPaint(name as Surface);
    if (name === "contact") {
      look = source.clone();
      look.opacity = 0.7;
      // In a mirror it is seen the other way round.
      look.side = DoubleSide;
    } else if (name === "leaves") {
      look = this.#shader(name, leafShader, { ...leafColours(), uLeaves: { value: map } });
      look.side = DoubleSide;
      look.alphaToCoverage = true;
    } else if (name === "glazing" || name === "glass") {
      look = this.#shader(name, glassShader, { uPane: { value: name === "glass" ? 1 : 0 } });
      look.transparent = true;
      look.depthWrite = false;
    }
    else if (name === "furniture") look = this.#surface(name, { FURNITURE: "", POLISHED: "", KINDS: String(NAMES.length) }, {
      uGrain: { value: grain }, uGrainSize: { value: grain.repeat }, uTints: { value: NAMES.map(kind => new Color(PALETTE[kind].color)) },
      uLooks: { value: NAMES.map(kind => { const { roughness, emissiveIntensity = 0 } = PALETTE[kind] as { roughness: number; emissiveIntensity?: number }; return new Vector4(roughness, kind === "steel" || kind === "silver" ? 1 : 0, GRAIN[kind] ?? 0, emissiveIntensity); }) },
      uGlow: { value: new Color(PALETTE.shade.emissive) }, uRelief: { value: relief }, ...feelUniform,
    });
    else look = this.#surface(name, { ...(map ? { PATTERN: "", ...(map === grain ? { WOOD: "" } : {}), ...(name.endsWith("boards") ? { BOARDS: "" } : {}) } : {}), ...(shape ? { SHAPED: "" } : {}), ...(paint ? { PAINTED: "" } : {}), ...((roughness ?? 1) > 0.9 ? { MATTE: "" } : shape && map !== grain ? { POLISHED: "" } : {}) }, {
      uColor: { value: color }, uRough: { value: roughness ?? 1 }, uRelief: { value: relief }, ...shape, ...(paint ? { uFeel: { value: ROLLER[0] }, uFine: { value: ROLLER[1] } } : {}), ...(map ? { uMap: { value: map }, uRepeat: { value: map.repeat }, uGrain: { value: grain } } : {}),
    });
    look.polygonOffset = source.polygonOffset;
    look.polygonOffsetFactor = source.polygonOffsetFactor;
    look.polygonOffsetUnits = source.polygonOffsetUnits;
    return look;
  }

  /** What the sun sees of leaves, with the gaps in them. */
  #cut({ map }: Material & { map?: Texture | null }): Material {
    const cut = this.#looks.get("cut leaves") ?? new MeshBasicMaterial({ map: map ?? null, alphaTest: 0.5, colorWrite: false, side: DoubleSide });
    this.#looks.set("cut leaves", cut);
    return cut;
  }

  /** A mesh on the same vertices, which follows what the model shows. */
  #twin(of: Mesh, twins: Map<Mesh, Mesh>, parent: Group | Scene): Mesh {
    let twin = twins.get(of);
    if (!twin) {
      twin = new Mesh(of.geometry, this.#ceiling.material);
      twin.name = of.name;
      twin.matrixAutoUpdate = false;
      twin.raycast = () => {};
      twins.set(of, twin);
      parent.add(twin);
    }
    twin.geometry = of.geometry;
    twin.visible = of.visible;
    twin.frustumCulled = of.frustumCulled;
    return twin;
  }

  /** Gives everything its look for the time of day. */
  #dress(model: BuildingModel) {
    for (const mesh of [...model.shell.group.children, ...model.furnishings.meshes] as Mesh[]) {
      if (mesh.name === "ground") continue;
      const twin = this.#twin(mesh, this.#twins, this.group);
      if (mesh.visible) twin.material = this.#look(mesh.material as Material, model.grain, model.relief);
    }
    this.#ceiling.material = this.#ceilingLook();
    this.#backdrop.material = this.#backdropLook();
  }

  /** Lets `compile` start the shaders of a time of day that nobody looks at yet, so that nobody has to wait for them later. */
  ahead(model: BuildingModel, evening: boolean, compile: () => void) {
    const now = this.evening;
    this.evening = evening;
    this.#dress(model);
    compile();
    this.evening = now;
    this.#dress(model);
  }

  /** Looks outside again, because the street has arrived. */
  lookOut() { this.#backdrop.material = this.#backdropLook(); }

  /** Follows the building after any change. `dressed` runs once every mesh has its material, before the light is worked out. */
  show(model: BuildingModel, dressed?: () => void) {
    const { shown } = model;
    if (!shown) return;
    const { plan, view } = shown, elevation = plan.level.elevation, floor = elevation / 1000, high = HEIGHTS_MM.wall / 1000;
    this.#dress(model);
    for (const [mesh, twin] of this.#twins) {
      const { name } = mesh, wall = isWall(name as Surface);
      // Walls first, because they hide most of the home. What one can see through has an order of its own, which would change with the furniture otherwise.
      twin.renderOrder = wall ? 0 : 1 + Math.max(0, SEEN_THROUGH.indexOf(name));
      if (wall || ["cut", "trim", "joinery", "door", "furniture", "leaves"].includes(name)) this.#twin(mesh, this.#casters, this.#stage).material = name === "leaves" && mesh.visible ? this.#cut(mesh.material as Material) : this.#solid;
    }

    // Only walls, openings and finishes change the light. Furniture just stands in it, except for lamps in the evening.
    const shape = JSON.stringify([elevation, plan.walls, plan.openings, plan.rooms]), first = !this.#shape, changed = shape !== this.#shape;
    const [lamps, dark] = this.#lamps(model), hour = JSON.stringify(lamps ?? "day"), turned = !!lamps !== (this.#hour !== DAYTIME), other = hour !== this.#hour;
    this.#hour = hour;
    if (changed) {
      const ceiling = ceilings(view.faces.map(({ outline }) => outline), elevation + HEIGHTS_MM.wall);
      this.#ceiling.geometry.dispose();
      if (ceiling) this.#ceiling.geometry = ceiling;
      this.#ceiling.visible = ceiling !== undefined;
      this.#twin(this.#ceiling, this.#casters, this.#stage).material = this.#solid;
    }
    dressed?.();
    if (changed) {
      this.#shape = shape;
      this.#where = roomMap(view);
      this.#cover(this.#where, floor, high);
      const rooms = enclosures(plan, view), size = ({ lo, hi, sill, head }: Gap) => (hi - lo) * (head - sill);
      this.#panes = rooms.map(({ gaps }) => gaps.filter(({ beyond }) => beyond === undefined).sort((a, b) => size(b) - size(a)).slice(0, PANES)
        .flatMap(({ along, at, lo, hi, sill, head }) => [along ? 1 : 0, at, lo, hi, floor + sill, floor + head, 0, 0]));
      this.#beams = beamsOf(rooms, floor, LOW_SUN);
      this.#rooms = rooms;
    }
    if (changed || other) {
      this.#lights.plan(this.#rooms, high, LOW_SUN, lamps && this.#sorted(lamps, floor), dark && this.#sorted(dark, floor));
      // At first all light is made at once, and when it gets evening. Later the walls move at once and the light of each room follows within a few frames.
      this.#dark = first || turned ? !this.#lights.work() : true;
      this.#illuminate(this.#lights.rooms);
    }
    if (first) this.#furnish(model, floor, high);
    else this.#moved = () => this.#furnish(model, floor, high);
    this.#aim(model);
    this.#stale = true;
    if (model.building) this.#mirrors.show(model.building, model.furnishings, [...view.solids.values()].flat());
  }

  /** The lamps that are on in the evening, and those that are off. */
  #lamps({ building, switches: { off } }: BuildingModel): [on?: Lit[], off?: Lit[]] {
    const items = building?.items ?? [];
    return this.evening ? [lightsOf(items, off), lightsOf(items.filter(({ item }) => off.has(item.id)))] : [];
  }

  /** Follows a switch. By day only the lamp itself looks different. In the evening all new light is made at once, because a room that changes in steps would flicker. */
  relight(model: BuildingModel) {
    const [lamps, dark] = this.#lamps(model), hour = JSON.stringify(lamps ?? "day");
    if (!lamps || !dark || !this.#shape || hour === this.#hour) return;
    const { x: floor } = (this.#uniforms.uLevels as { value: Vector3 }).value;
    this.#hour = hour;
    this.#lights.plan(this.#rooms, HEIGHTS_MM.wall / 1000, LOW_SUN, this.#sorted(lamps, floor), this.#sorted(dark, floor));
    this.#dark = !this.#lights.work();
    this.#illuminate(this.#lights.rooms);
  }

  /** Lets the mirrors in the picture that `camera` has just taken show the room. */
  mirror(renderer: WebGLRenderer, camera: PerspectiveCamera) {
    const air = [this.#uniforms.uBeamCount, this.#uniforms.uGlowCount] as { value: number }[], before = air.map(({ value }) => value);
    // Bright air is measured from the eye on, which is behind the wall for a mirror.
    for (const count of air) count.value = 0;
    this.#mirrors.draw(renderer, camera);
    air.forEach((count, i) => { count.value = before[i] as number; });
  }

  get #lights() { return this.evening ? this.#lamplight : this.#daylight; }
  /** The lamps of each room, with the height above its floor. */
  #sorted(lamps: readonly Lit[], floor: number): Lit[][] {
    const rooms: Lit[][] = this.#rooms.map(() => []), map = this.#where;
    if (map) for (const lamp of lamps) {
      const across = Math.floor((lamp.x * 1000 - map.x) / map.cell), down = Math.floor((lamp.z * 1000 - map.y) / map.cell);
      if (across >= 0 && across < map.width && down >= 0) rooms[(map.rooms[down * map.width + across] ?? 0) - 1]?.push({ ...lamp, y: lamp.y - floor });
    }
    return rooms;
  }

  #cover(map: RoomMap, floor: number, high: number) {
    const { x, y, cell, width, height, rooms, walls } = map, size = [width, height];
    this.#map.write(rooms, size, () => flat(new DataTexture(rooms, width, height, RedFormat, UnsignedByteType), NearestFilter));
    this.#walls.write(walls, size, () => flat(new DataTexture(walls, width, height, RedFormat, UnsignedByteType), LinearFilter));
    (this.#uniforms.uPlan as { value: Vector4 }).value.set(x / 1000, y / 1000, 1000 / cell / width, 1000 / cell / height);
    (this.#uniforms.uLevels as { value: Vector3 }).value.set(floor, high, floor + HIGHEST);
  }

  /** Lays the light of all rooms out in one texture, with a table that tells where each room is in it. */
  #illuminate(rooms: readonly RoomLight[]) {
    // Rooms that only change their size keep their light until `prepare` has made new light.
    const same = rooms.length === this.#lit.length && rooms.every(({ values }, i) => values === this.#lit[i]);
    this.#lit = rooms.map(({ values }) => values);
    const width = Math.max(64, ...rooms.map(({ nx }) => nx)), places: (readonly [number, number])[] = [];
    let x = 0, y = 0, tall = 0;
    for (const { nx, nz } of rooms) {
      if (x + nx > width) { x = 0; y += tall; tall = 0; }
      places.push([x, y]);
      x += nx;
      tall = Math.max(tall, nz);
    }
    const height = Math.max(8, Math.ceil((y + tall) / 8) * 8), depth = 3 * LEVELS, all = new Uint16Array(same ? 0 : width * height * depth * 4), count = Math.max(1, rooms.length), across = this.evening ? LAMP_ROW : LAMPS_AT, table = new Float32Array(count * across * 4);
    const lamps = this.evening ? lampsSeen(this.#rooms, rooms) : undefined, floor = (this.#uniforms.uLevels as { value: Vector3 }).value.x;
    rooms.forEach((room, i) => {
      const { nx, nz, values, low, size, tint, sunny } = room;
      const [u, v] = places[i] as readonly [number, number], light = same ? all : halved(values), row = nx * 4;
      for (let layer = 0; layer < depth && !same; layer++) for (let k = 0; k < nz; k++) {
        const from = (layer * nz + k) * row;
        all.set(light.subarray(from, from + row), ((layer * height + v + k) * width + u) * 4);
      }
      table.set([...low, 1 / size[0], 1 / size[1], (u + 0.5) / width, (v + 0.5) / height, (nx - 1) / width, (nz - 1) / height, ...tint, sunny ? 1 : 0], i * across * 4);
      table.set(this.#panes[i] ?? [], (i * across + 4) * 4);
      if (lamps) writeLamps(table, i * across * 4, lamps[i] ?? [], room, floor);
    });
    if (!same) this.#volume.write(all, [width, height, depth], () => {
      const texture = flat(new Data3DTexture(all, width, height, depth), LinearFilter) as Data3DTexture;
      texture.format = RGBAFormat;
      texture.type = HalfFloatType;
      return texture;
    });
    this.#table.write(table, [across, count], () => flat(new DataTexture(table, across, count, RGBAFormat, FloatType), NearestFilter));
  }

  /** Notes how much of the space around each place is taken up by furniture, which keeps light away from what is near it. */
  #furnish({ building }: BuildingModel, floor: number, high: number) {
    if (!building) return;
    // Whole metres, so that moving a wall seldom changes anything here.
    const { min, max } = building.bounds, items = building.items.filter(({ rug }) => !rug);
    const x0 = Math.floor(min.x), z0 = Math.floor(min.z), wide = Math.max(1, Math.ceil(max.x) - x0), deep = Math.max(1, Math.ceil(max.z) - z0);
    const standing = `${x0} ${z0} ${wide} ${deep} ${floor} ${items.map(({ object: { position: { x, y, z }, rotation }, parts }) => `${x} ${y} ${z} ${rotation.y} ${parts[0]?.mesh.geometry.id} ${parts.some(({ mesh }) => mesh.material.name === "glass")}`).join()}`;
    if (standing === this.#standing) return;
    this.#standing = standing;
    const nx = Math.min(512, Math.ceil(wide / CLUTTER)), nz = Math.min(512, Math.ceil(deep / CLUTTER)), ny = Math.ceil(high / CLUTTER) + 1, sum = new Float32Array(nx * ny * nz);
    const sx = nx / wide, sz = nz / deep, sy = 1 / CLUTTER, layer = nx * nz;
    for (const { object: { position, rotation }, parts } of items) {
      const cos = Math.cos(rotation.y), sin = Math.sin(rotation.y);
      for (const { mesh } of parts) {
        if (mesh.material.name === "glass") continue;
        const { points, area } = pointsOn(mesh.geometry) ?? NOTHING;
        for (let i = 0, k = 0; i < points.length; i += 3, k++) {
          const px = points[i] as number, pz = points[i + 2] as number;
          const u = (px * cos + pz * sin + position.x - x0) * sx - 0.5, v = ((points[i + 1] as number) + position.y - floor) * sy - 0.5, w = (pz * cos - px * sin + position.z - z0) * sz - 0.5;
          const iu = Math.floor(u), iv = Math.floor(v), iw = Math.floor(w);
          if (iu < 0 || iw < 0 || iv < 0 || iu >= nx - 1 || iw >= nz - 1 || iv >= ny - 1) continue;
          const fu = u - iu, fv = v - iv, fw = w - iw, full = (area[k] as number) / (CLUTTER * CLUTTER), at = iv * layer + iw * nx + iu;
          for (let c = 0; c < 8; c++) {
            const to = at + (c & 1) + (c & 2 ? layer : 0) + (c & 4 ? nx : 0);
            sum[to] = (sum[to] as number) + full * (c & 1 ? fu : 1 - fu) * (c & 2 ? fv : 1 - fv) * (c & 4 ? fw : 1 - fw);
          }
        }
      }
    }
    const texels = new Uint8Array(sum.length);
    for (let i = 0; i < sum.length; i++) texels[i] = Math.min(255, (sum[i] as number) * 255);
    // Always a new texture. In Chromium on Windows the smaller levels of a 3D texture came out wrong when it was written a second time.
    this.#clutter.dispose();
    this.#clutter.write(texels, [nx, nz, ny], () => {
      const texture = flat(new Data3DTexture(texels, nx, nz, ny), LinearFilter) as Data3DTexture;
      texture.format = RedFormat;
      texture.type = UnsignedByteType;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.generateMipmaps = true;
      return texture;
    });
    (this.#uniforms.uClutterLow as { value: Vector3 }).value.set(x0, floor, z0);
    (this.#uniforms.uClutterSize as { value: Vector3 }).value.set(1 / wide, 1 / deep, 1 / (ny * CLUTTER));
  }

  /** Points the sun at the home, no wider than it is. */
  #aim({ building }: BuildingModel) {
    const bounds = building?.bounds;
    if (!bounds || bounds.isEmpty()) return;
    const eye = this.#eye, middle = bounds.getCenter(new Vector3()), far = bounds.getSize(new Vector3()).length();
    eye.up.set(0, 0, -1);
    eye.position.copy(middle).addScaledVector(LOW_SUN, far);
    eye.lookAt(middle);
    eye.updateMatrixWorld();
    const seen = bounds.clone().applyMatrix4(eye.matrixWorldInverse);
    // Whole steps, so that a moving wall seldom needs another texture.
    const [across, up] = [seen.max.x - seen.min.x, seen.max.y - seen.min.y].map(size => Math.min(SHADOW, Math.ceil((size + 2 * SOFT_M) / TEXEL_M / 64) * 64)) as [number, number];
    const wide = Math.max(across * TEXEL_M, seen.max.x - seen.min.x + 2 * SOFT_M) / 2, high = Math.max(up * TEXEL_M, seen.max.y - seen.min.y + 2 * SOFT_M) / 2, x = (seen.min.x + seen.max.x) / 2, y = (seen.min.y + seen.max.y) / 2;
    [eye.left, eye.right, eye.bottom, eye.top, eye.near, eye.far] = [x - wide, x + wide, y - high, y + high, 0.1, far * 2];
    eye.updateProjectionMatrix();
    (this.#uniforms.uSunView as { value: Matrix4 }).value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    (this.#uniforms.uSoft as { value: Vector2 }).value.set(1 / across, 1 / up);
    this.#texels = [across, up];
  }

  /** Gets ready for a frame after a change. Returns whether another frame has to follow, because some light or shade is still missing. `eye` is where the visitor stands. */
  prepare(renderer: WebGLRenderer, eye = new Vector3()): boolean {
    if (this.evening) (this.#uniforms.uGlowCount as { value: number }).value = glowing(this.#lights.rooms, (this.#uniforms.uLevels as { value: Vector3 }).value.x, eye, (this.#uniforms.uGlows as { value: Vector4[] }).value);
    else (this.#uniforms.uBeamCount as { value: number }).value = nearest(this.#beams, eye, (this.#uniforms.uBeams as { value: Vector4[] }).value);
    if (this.#stale && !this.evening) this.#cast(renderer);
    else if (this.#moved) {
      this.#moved();
      this.#moved = undefined;
    } else if (this.#dark) {
      this.#dark = !this.#lights.work(WORK_MS);
      this.#illuminate(this.#lights.rooms);
    }
    return this.#dark || this.#moved !== undefined;
  }

  /** Draws the shadow of the sun. */
  #cast(renderer: WebGLRenderer) {
    this.#stale = false;
    const [across, up] = this.#texels;
    if (this.#shadow?.width !== across || this.#shadow.height !== up) {
      this.#dropShadow();
      const depth = new DepthTexture(across, up, UnsignedIntType);
      depth.compareFunction = LessEqualCompare;
      depth.minFilter = depth.magFilter = LinearFilter;
      this.#shadow = new WebGLRenderTarget(across, up, { depthTexture: depth, generateMipmaps: false });
      (this.#uniforms.uSunShadow as Uniform).value = depth;
    }
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.#shadow);
    renderer.render(this.#stage, this.#eye);
    renderer.setRenderTarget(before);
  }

  #dropShadow() {
    this.#shadow?.depthTexture?.dispose();
    this.#shadow?.dispose();
    this.#shadow = undefined;
    (this.#uniforms.uSunShadow as Uniform).value = null;
  }

  /** Frees everything on the graphics card but the shaders, which take longest to make. It comes back with the next `show`. */
  leave() {
    for (const slot of [this.#map, this.#walls, this.#table, this.#volume, this.#clutter]) slot.dispose();
    this.#dropShadow();
    this.#ceiling.geometry.dispose();
    this.#backdrop.geometry.dispose();
    this.#mirrors.leave();
    this.#daylight.clear();
    this.#lamplight.clear();
    this.#hour = DAYTIME;
    this.#shape = this.#standing = "";
    this.#lit = [];
    this.#moved = undefined;
    this.#stale = true;
    this.#dark = false;
  }

  /** Every upload belonged to a graphics context that is gone. What is in use goes up again with the next `show`. */
  lost() {
    this.leave();
    this.#release();
  }

  #release() {
    for (const look of [...this.#looks.values(), this.#solid]) look.dispose();
    this.#mirrors.release();
  }

  dispose() {
    this.leave();
    this.#release();
    this.#looks.clear();
    this.#twins.clear();
    this.#casters.clear();
    this.#stage.clear();
    this.group.clear();
    this.group.removeFromParent();
  }
}
