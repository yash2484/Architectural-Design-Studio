import {
  type Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, CubeTexture, DataTexture, DoubleSide, Group, LinearMipmapLinearFilter, Mesh, NoColorSpace, RepeatWrapping, ShaderMaterial,
  SRGBColorSpace, type Texture, TextureLoader, Vector2, Vector3, Vector4,
} from "three";
import type { Surround } from "../../packages/plan/apartment.ts";
import { type Part, STOREY, STREET, apartmentParts } from "./apartment.ts";
import { BACKGROUND } from "./finishes.ts";
import { LOW_SUN } from "./inside.ts";
import { streetShader, towerShader } from "./street-shaders.ts";

/** Metres from the home to the houses across the street, which are in the pictures. */
const ACROSS = 18;
/** The height of the eyes above the floor where the pictures were taken. */
const TAKEN = 1.6;
/** Nobody can tell how high the sky is. */
const SKY = 400;
/** The sides of the pictures, in the order in which the graphics card takes them. East and west change places, because such pictures are seen from inside. */
const SIDES = ["nx", "px", "py", "ny", "pz", "nz"] as const;
type Hour = "day" | "evening";
const file = (name: string) => new URL(`./street/${name}.webp`, import.meta.url).href;

/** How each part looks: its colour, how bright it is, and its pattern with the metres that one repeat covers. */
const LOOKS: Readonly<Record<Part, { readonly tint: number; readonly bright?: number; readonly pattern?: readonly [name: string, size: number] }>> = {
  skin: { tint: 0xf3e9dc, bright: 2.1, pattern: ["brick", 0.95] }, base: { tint: 0xe9e0d2, bright: 1.5, pattern: ["stone", 1.9] }, deck: { tint: 0xcfcac2, pattern: ["paving", 1.2] },
  trim: { tint: 0xd6ccb8, bright: 1.3 }, band: { tint: 0xbfb6a5, bright: 1.3 }, ceiling: { tint: 0xe2ddd2 }, iron: { tint: 0x0c0e10 }, wood: { tint: 0x6b4a2c }, door: { tint: 0x203a35 }, mat: { tint: 0x4a3b2e },
  lamp: { tint: 0xffffff }, pane: { tint: 0xffffff },
};

/** The patterns of the building, each with its colour on average, which the walls have until their picture is there. */
const PLAIN = { brick: [186, 171, 152], stone: [132, 121, 106], paving: [198, 191, 173] } as const;
/** A normal that points straight out of the wall. */
const FLAT = [128, 128, 255] as const;
function plain([red, green, blue]: readonly [number, number, number], colour: boolean) {
  const texture = new DataTexture(new Uint8Array([red, green, blue, 255]), 1, 1);
  texture.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Eight windows of other people, four by two: curtains, blinds and what one guesses of a room behind them. At night some have their lights on. */
function windows(lit: boolean) {
  const wide = 256, high = 384, canvas = document.createElement("canvas");
  canvas.width = 4 * wide;
  canvas.height = 2 * high;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser cannot draw the windows of the building.");
  for (let i = 0; i < 8; i++) {
    const on = [0, 3, 5].includes(i), back = pen.createLinearGradient(0, 0, 0, high), fill = (style: string | CanvasGradient, x: number, y: number, w: number, h: number) => { pen.fillStyle = style; pen.fillRect(x, y, w, h); };
    for (const [at, colour] of (lit ? (on ? [[0, "#ffcf8e"], [1, "#b9773c"]] : [[0, "#05070b"], [1, "#020304"]]) : [[0, "#8fa3b0"], [0.45, "#54636c"], [1, "#2f393e"]]) as [number, string][]) back.addColorStop(at, colour);
    pen.save();
    pen.beginPath();
    pen.rect((i % 4) * wide, (i >> 2) * high, wide, high);
    pen.clip();
    pen.translate((i % 4) * wide, (i >> 2) * high);
    fill(back, 0, 0, wide, high);
    const cloth = lit ? (on ? "#ffe2b4" : "#0a0c10") : ["#d9d2c4", "#c9cfcf", "#e4ded2", "#cfc3b1"][i % 4] as string;
    // A curtain on each side, or a blind.
    if (i % 3 === 2) { pen.globalAlpha = 0.9; fill(cloth, 0, 0, wide, 120); }
    else for (const [from, width] of [[0, 46 + 22 * (i % 2)], [204, 52]] as const) for (let x = 0; x < width; x += 8) { pen.globalAlpha = 0.72 + 0.25 * Math.sin(x * 0.9 + i); fill(cloth, from + x, 0, 8, high); }
    pen.globalAlpha = 1;
    if (lit && on) {
      pen.fillStyle = "#fff3d4";
      pen.beginPath();
      pen.arc(130, 120, 17, 0, 7);
      pen.fill();
      fill("rgba(70,40,20,.6)", 60, 270, 140, 114);
    }
    for (const [x, y, w, h] of [[0, 0, wide, 12], [0, 372, wide, 12], [0, 0, 12, high], [244, 0, 12, high], [122, 0, 12, high], [0, 108, wide, 8]] as const) fill(lit ? "#040404" : "#eeeae1", x, y, w, h);
    pen.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** One building in the scene: the whole of it in a walk, or its lower floors under the open home. */
class Tower {
  readonly group = new Group();
  readonly #whole: boolean;
  readonly #materials = new Map<Part, ShaderMaterial>();
  readonly #uniforms = { uSun: { value: LOW_SUN }, uDark: { value: 0 }, uAway: { value: BACKGROUND }, uLanding: { value: new Vector4() }, uFront: { value: new Vector4() }, uLamps: { value: [new Vector2(), new Vector2(), new Vector2()] }, uLit: { value: 0 } };

  constructor(whole: boolean) {
    this.#whole = whole;
    this.group.name = whole ? "building" : "floors below";
  }

  set evening(on: boolean) { this.#uniforms.uDark.value = on ? 1 : 0; }

  #look(part: Part, { all, panes }: Surfaces): ShaderMaterial {
    const known = this.#materials.get(part);
    if (known) return known;
    const { tint, bright = 1, pattern } = LOOKS[part], [name = "", size = 1] = pattern ?? [], skin = all.get(name);
    const look = new ShaderMaterial({
      name: `building ${part}`, ...towerShader,
      defines: { STOREY: STOREY.toFixed(2), STREET: STREET.toFixed(2), ...(this.#whole ? {} : { PALE: "" }), ...(skin ? { PATTERN: "" } : {}), ...(part === "pane" ? { PANE: "" } : part === "lamp" ? { LAMP: "" } : {}) },
      uniforms: {
        ...this.#uniforms, uTint: { value: new Color(tint).multiplyScalar(bright) }, uSize: { value: size },
        uMap: part === "pane" ? { value: panes.day } : skin?.colour ?? { value: null }, uRelief: part === "pane" ? { value: panes.evening } : skin?.relief ?? { value: null },
      },
    });
    this.#materials.set(part, look);
    return look;
  }

  show(surround: Surround, surfaces: Surfaces) {
    this.clear();
    const { parts, landing } = apartmentParts(surround, this.#whole), { uLanding, uFront, uLamps, uLit } = this.#uniforms;
    uLit.value = landing?.lamps.length ?? 0;
    if (landing) {
      const { area, at, out, lamps } = landing;
      uLanding.value.set(...area);
      uFront.value.set(out.x, out.y, out.x * at.x + out.y * at.y, 0);
      lamps.forEach(({ x, y }, i) => { uLamps.value[i]?.set(x, y); });
    }
    for (const [part, { position, normal, uv }] of parts) {
      const geometry = new BufferGeometry();
      for (const [name, values, size] of [["position", position, 3], ["normal", normal, 3], ["uv", uv, 2]] as const) geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
      const mesh = new Mesh(geometry, this.#look(part, surfaces));
      mesh.name = part;
      mesh.raycast = () => {};
      mesh.castShadow = !this.#whole;
      this.group.add(mesh);
    }
  }

  clear() {
    for (const mesh of this.group.children as Mesh[]) mesh.geometry.dispose();
    this.group.clear();
  }

  /** Gives back what the graphics card has of it. Whatever is still in use goes up again with the next frame. */
  free() {
    for (const mesh of this.group.children as Mesh[]) mesh.geometry.dispose();
    for (const material of this.#materials.values()) material.dispose();
  }
}

interface Surfaces {
  /** All materials with a pattern share its picture, so that they change together when it arrives. */
  readonly all: ReadonlyMap<string, { readonly colour: { value: Texture }; readonly relief: { value: Texture } }>;
  readonly panes: Readonly<Record<Hour, Texture>>;
}

/**
 * What lies around an apartment: its own building, which is near and moves past someone who walks, and the street, which is
 * six finished pictures for the day and six for the evening. Nothing of it is loaded before an apartment is shown.
 */
export class Street {
  /** Seen from inside and from the landing. */
  readonly near = new Tower(true);
  /** Seen from outside, under the home. */
  readonly below = new Tower(false);
  #surfaces: Surfaces | undefined;
  #shown: { near?: string; below?: string } = {};
  #gone = false;
  readonly #pictures = new Map<Hour, CubeTexture>();
  readonly #asked = new Set<string>();
  readonly #place = { uBoxLow: { value: new Vector3() }, uBoxHigh: { value: new Vector3() }, uTaken: { value: new Vector3() } };
  readonly #views = new Map<Hour, ShaderMaterial>();
  readonly #loaded: () => void;

  /** `loaded` runs whenever a picture has arrived that the next frame can show. */
  constructor(loaded: () => void) { this.#loaded = loaded; }

  /** What the building is made of. Pictures that are missing are asked for, also those that failed before. */
  #load(): Surfaces {
    this.#surfaces ??= {
      all: new Map(Object.entries(PLAIN).map(([name, colour]) => [name, { colour: { value: plain(colour, true) }, relief: { value: plain(FLAT, false) } }])),
      panes: { day: windows(false), evening: windows(true) },
    };
    const loader = new TextureLoader(), want = (name: string, slot: { value: Texture }, colour: boolean) => {
      if (this.#asked.has(name)) return;
      this.#asked.add(name);
      loader.load(file(name), texture => {
        if (this.#gone) { texture.dispose(); return; }
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.anisotropy = 8;
        texture.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
        slot.value.dispose();
        slot.value = texture;
        this.#loaded();
      }, undefined, () => this.#asked.delete(name));
    };
    for (const [name, { colour, relief }] of this.#surfaces.all) { want(`${name}-albedo`, colour, true); want(`${name}-normal`, relief, false); }
    return this.#surfaces;
  }

  /** Builds the one that is about to be seen, unless it stands already. `home` is the space the home takes up, and `floor` the height of its floor, both in metres. */
  show(which: "near" | "below", surround: Surround, home: Box3, floor: number) {
    const key = JSON.stringify(surround), tower = this[which], surfaces = this.#load();
    if (this.#shown[which] !== key) {
      this.#shown[which] = key;
      tower.show(surround, surfaces);
    }
    tower.group.position.y = floor;
    const { uBoxLow, uBoxHigh, uTaken } = this.#place;
    uTaken.value.set((home.min.x + home.max.x) / 2, floor + TAKEN, (home.min.z + home.max.z) / 2);
    uBoxLow.value.set(home.min.x - ACROSS, floor + STREET, home.min.z - ACROSS);
    uBoxHigh.value.set(home.max.x + ACROSS, floor + SKY, home.max.z + ACROSS);
  }

  /** The street at a time of day, or nothing while its pictures have not been fetched. */
  view(evening: boolean): ShaderMaterial | undefined {
    const hour = evening ? "evening" : "day", picture = this.#pictures.get(hour);
    if (!picture) return undefined;
    let view = this.#views.get(hour);
    if (!view) {
      view = new ShaderMaterial({ name: "street", ...streetShader, side: DoubleSide, depthWrite: false, uniforms: { ...this.#place, uOutside: { value: picture } } });
      this.#views.set(hour, view);
    }
    return view;
  }

  /** Fetches the pictures of a time of day that somebody is about to see. */
  async fetch(evening: boolean) {
    const hour = evening ? "evening" : "day";
    if (this.#asked.has(hour)) return;
    this.#asked.add(hour);
    try {
      const sides = await Promise.all(SIDES.map(async side => {
        const image = new Image();
        image.src = file(`${hour}-${side}`);
        await image.decode();
        return image;
      }));
      if (this.#gone) return;
      const texture = new CubeTexture(sides);
      texture.colorSpace = SRGBColorSpace;
      texture.generateMipmaps = true;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      this.#pictures.set(hour, texture);
      this.#loaded();
    } catch {
      // Without them the plain sky stays. The next walk asks again.
      this.#asked.delete(hour);
    }
  }

  /** The uploads belonged to a graphics context that is gone. */
  free() {
    this.near.free();
    this.below.free();
    for (const material of this.#views.values()) material.dispose();
    for (const texture of this.#pictures.values()) texture.dispose();
    for (const { colour, relief } of this.#surfaces?.all.values() ?? []) { colour.value.dispose(); relief.value.dispose(); }
    for (const texture of Object.values(this.#surfaces?.panes ?? {})) texture.dispose();
  }

  dispose() {
    this.#gone = true;
    this.free();
  }
}
