import { type Intersection, type PerspectiveCamera, Raycaster, Vector2 } from "three";
import type { BuildingModel, Piece } from "./building.ts";

/** What a point of the picture shows. */
export interface Met {
  readonly hit: Intersection;
  readonly piece: Piece | undefined;
  /** The switches or sockets there, or a few pixels beside a piece of bare wall. */
  readonly plate?: { readonly hit: Intersection; readonly piece: Piece } | undefined;
}
/** How far beside a plate a mouse or a finger still means it, in pixels. */
const BESIDE_PX = 4, TOUCH_BESIDE_PX = 9;
/** What a plate is on. Everything else that is beside a plate keeps its clicks. */
const BARE: ReadonlySet<Piece["kind"]> = new Set<Piece["kind"]>(["wall", "lintel", "sill"]);
const AROUND = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)] as const);

/** Finds what a point of the window meets in the home. */
export class Pointing {
  readonly ray = new Raycaster();
  readonly #canvas: Pick<HTMLCanvasElement, "getBoundingClientRect">;
  readonly #camera: PerspectiveCamera;
  readonly #model: BuildingModel;
  readonly #spot = new Vector2();

  constructor(canvas: Pick<HTMLCanvasElement, "getBoundingClientRect">, camera: PerspectiveCamera, model: BuildingModel) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#model = model;
  }

  aim(x: number, y: number) {
    const { left, top, width, height } = this.#canvas.getBoundingClientRect();
    this.#camera.updateMatrixWorld();
    this.ray.setFromCamera(this.#spot.set((x - left) / width * 2 - 1, 1 - (y - top) / height * 2), this.#camera);
    // What is closer than this is not drawn either.
    this.ray.near = this.#camera.near;
  }

  #first(): { readonly hit: Intersection; readonly piece: Piece | undefined } | undefined {
    const hit = this.ray.intersectObject(this.#model.root, true)[0];
    return hit && { hit, piece: this.#model.pick(hit) };
  }

  /** Leaves `ray` at this point. */
  meet(x: number, y: number, touch: boolean): Met | undefined {
    this.aim(x, y);
    const met = this.#first(), plates = this.#model.building?.plates;
    if (!met?.piece || !plates?.length) return met;
    const { hit, piece } = met;
    if (piece.kind === "plate") return { hit, piece, plate: { hit, piece } };
    if (!BARE.has(piece.kind)) return met;
    const objects = plates.map(({ object }) => object), reach = touch ? TOUCH_BESIDE_PX : BESIDE_PX;
    let plate: Met["plate"];
    for (const far of [reach / 2, reach]) for (const [across, down] of AROUND) {
      if (plate) break;
      this.aim(x + across * far, y + down * far);
      if (!this.ray.intersectObjects(objects, true).length) continue;
      // Something may stand in front of it.
      const near = this.#first();
      if (near?.piece?.kind === "plate") plate = { hit: near.hit, piece: near.piece };
    }
    this.aim(x, y);
    return { hit, piece, plate };
  }
}
