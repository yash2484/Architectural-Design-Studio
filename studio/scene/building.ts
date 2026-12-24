import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  type Intersection,
  type Material,
  Mesh,
  MeshStandardMaterial,
  ShapeUtils,
  Vector2,
  Vector3,
} from "three";
import { analyze } from "../../packages/plan/engine.ts";
import type { Box, Opening, Plan, Point } from "../../packages/plan/model.ts";
import {doorGeometry} from '../../packages/plan/door.ts';
import {furnitureCollisionIds,furnitureObstacleBoxes} from '../../packages/plan/furniture.ts';
import { fixtureFurnitureKindById } from "../furnishings.ts";
import { createFinishes, type Finishes } from "./finishes.ts";
import { furnitureModel, type Part } from "./models/index.ts";

/**
 * Fixed vertical profile in millimetres above finished floor. The plan records no heights yet,
 * so every level, wall and opening of a kind shares these until the document stores them.
 */
export const HEIGHTS_MM = {
  wall: 2700,
  /** Slab depth below finished floor. Walls and thresholds reach down to the ground plane. */
  slab: 150,
  doorHead: 2100,
  passageHead: 2100,
  windowSill: 900,
  windowHead: 2100,
} as const;

/** What a triangle of the building belongs to in the plan. */
export interface Piece {
  readonly kind: "wall" | "sill" | "lintel" | "threshold" | "floor" | "door" | "furniture";
  /** Wall, opening or room ID. An unnamed enclosure is `face:<index>` for this revision only. */
  readonly id: string;
}

type Surface = "plaster" | "cut" | "floor";
const SURFACES: readonly Surface[] = ["plaster", "cut", "floor"];

/** Daylight model palette. Cut wall tops reuse the plan's graphite so both views read alike. */
function createMaterials(): Record<Surface, MeshStandardMaterial> {
  return {
    plaster: new MeshStandardMaterial({ color: 0xf3efe7, roughness: 0.92, metalness: 0 }),
    cut: new MeshStandardMaterial({ color: 0x282d30, roughness: 0.85, metalness: 0 }),
    floor: new MeshStandardMaterial({ color: 0xd8c09b, roughness: 0.78, metalness: 0 }),
  };
}

/** Scene units are metres, Y up. Plan X maps to X and plan Y, which points down the drawing, to Z. */
export function toScene(point: Point, heightAboveFloorMm: number, elevationMm: number): Vector3 {
  return new Vector3(point.x / 1000, (elevationMm + heightAboveFloorMm) / 1000, point.y / 1000);
}

class Bucket {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly indices: number[] = [];
  /** Piece index of each triangle, in index order. */
  readonly owners: number[] = [];

  /** Emits a planar polygon facing `normal`, flipping the winding when needed. */
  polygon(owner: number, normal: Vector3, corners: readonly Vector3[], triangles: readonly (readonly number[])[]) {
    const base = this.positions.length / 3;
    for (const c of corners) {
      this.positions.push(c.x, c.y, c.z);
      this.normals.push(normal.x, normal.y, normal.z);
    }
    const ab = new Vector3(), ac = new Vector3();
    for (const t of triangles) {
      const [i, j, k] = t as [number, number, number];
      const a = corners[i] as Vector3, b = corners[j] as Vector3, c = corners[k] as Vector3;
      const facing = ab.subVectors(b, a).cross(ac.subVectors(c, a)).dot(normal);
      if (facing >= 0) this.indices.push(base + i, base + j, base + k);
      else this.indices.push(base + i, base + k, base + j);
      this.owners.push(owner);
    }
  }

  quad(owner: number, normal: Vector3, a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
    this.polygon(owner, normal, [a, b, c, d], QUAD);
  }

  geometry(): BufferGeometry | undefined {
    if (this.indices.length === 0) return undefined;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const QUAD = [[0, 1, 2], [0, 2, 3]] as const;
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const EAST = new Vector3(1, 0, 0), WEST = new Vector3(-1, 0, 0);
const SOUTH = new Vector3(0, 0, 1), NORTH = new Vector3(0, 0, -1);

interface Faces { readonly top?: Surface; readonly sides: Surface; readonly bottom?: Surface }

/** An axis-aligned prism over a plan box, between two heights above finished floor. */
function prism(
  buckets: Record<Surface, Bucket>, owner: number, box: Box, fromMm: number, toMm: number,
  elevationMm: number, faces: Faces,
) {
  if (!(toMm > fromMm) || !(box[2] > 0) || !(box[3] > 0)) return;
  const [x, y, w, d] = box;
  const x0 = x / 1000, x1 = (x + w) / 1000, z0 = y / 1000, z1 = (y + d) / 1000;
  const y0 = (elevationMm + fromMm) / 1000, y1 = (elevationMm + toMm) / 1000;
  const v = (px: number, py: number, pz: number) => new Vector3(px, py, pz);
  const sides = buckets[faces.sides];
  sides.quad(owner, EAST, v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1));
  sides.quad(owner, WEST, v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0));
  sides.quad(owner, SOUTH, v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1));
  sides.quad(owner, NORTH, v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0));
  if (faces.top) buckets[faces.top].quad(owner, UP, v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0));
  if (faces.bottom) buckets[faces.bottom].quad(owner, DOWN, v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1));
}

/** Clear vertical span of an opening above finished floor. */
export function openingSpan(kind: Opening["kind"]): { readonly sill: number; readonly head: number } {
  if (kind === "window") return { sill: HEIGHTS_MM.windowSill, head: HEIGHTS_MM.windowHead };
  return { sill: 0, head: kind === "door" ? HEIGHTS_MM.doorHead : HEIGHTS_MM.passageHead };
}

/** Meshes for one plan revision. Owns its geometry, not the materials it is given. */
export class Building {
  readonly group = new Group();
  readonly revision: number;
  readonly bounds = new Box3();
  readonly pieces: readonly Piece[];
  readonly #owners = new Map<Mesh, readonly number[]>();
  readonly #furnitureOwners=new Map<Mesh,number>();
  readonly #ownedGeometry=new Set<BufferGeometry>();
  /** Item geometry by kind and size. */
  readonly models=new Map<string,readonly Part[]>();

  constructor(plan: Plan, materials: Record<Surface, Material>, finishes: Finishes, previous?: Building) {
    // The engine is the only validator. An invalid plan throws here, before any mesh exists.
    const view = analyze(plan);
    const elevation = plan.level.elevation;
    const pieces: Piece[] = [];
    const buckets = { plaster: new Bucket(), cut: new Bucket(), floor: new Bucket() };
    const top = HEIGHTS_MM.wall, base = -HEIGHTS_MM.slab;

    // Wall solids come from the same bands the plan view draws, already split at every jamb.
    for (const [id, boxes] of view.solids) {
      for (const box of boxes) {
        const owner = pieces.push({ kind: "wall", id }) - 1;
        prism(buckets, owner, box, base, top, elevation, { top: "cut", sides: "plaster" });
      }
    }
    // Each opening span keeps a solid strip below its sill and above its head.
    const horizontal=new Set(plan.walls.filter(w=>w.start.y===w.end.y).map(w=>w.id));
    for (const opening of plan.openings) {
      const cut = view.cuts.get(opening.id);
      if (!cut) throw new Error(`Opening ${opening.id} has no cut in its host wall`);
      const { sill, head } = openingSpan(opening.kind);
      if(opening.kind==='door'){
        const {leaf}=doorGeometry(opening,cut,horizontal.has(opening.host));
        const owner=pieces.push({kind:'door',id:opening.id})-1;
        prism(buckets,owner,leaf,8,head-5,elevation,{top:'floor',sides:'floor',bottom:'floor'});
      }
      if (sill > 0) {
        const owner = pieces.push({ kind: "sill", id: opening.id }) - 1;
        prism(buckets, owner, cut, base, sill, elevation, { top: "plaster", sides: "plaster" });
      } else {
        const owner = pieces.push({ kind: "threshold", id: opening.id }) - 1;
        prism(buckets, owner, cut, base, 0, elevation, { top: "floor", sides: "plaster" });
      }
      if (head < top) {
        const owner = pieces.push({ kind: "lintel", id: opening.id }) - 1;
        prism(buckets, owner, cut, head, top, elevation, { top: "cut", sides: "plaster", bottom: "plaster" });
      }
    }
    // Finished floors from the derived enclosures. Walls and thresholds close the slab edge.
    view.faces.forEach((face, index) => {
      const owner = pieces.push({ kind: "floor", id: face.room?.id ?? `face:${index}` }) - 1;
      const contour = face.outline.map(p => new Vector2(p.x, p.y));
      const triangles = ShapeUtils.triangulateShape(contour, []);
      const corners = face.outline.map(p => toScene(p, 0, elevation));
      buckets.floor.polygon(owner, UP, corners, triangles);
    });
    const collisions=furnitureCollisionIds(plan,furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts));
    for(const item of plan.items){
      const [x,y,w,d]=item.footprint,owner=pieces.push({kind:'furniture',id:item.id})-1;
      // Old projects name their fixtures by ID only. The plan view reads the kind the same way.
      const kind=item.kind??fixtureFurnitureKindById(item.id),key=`${kind} ${w} ${d}`;
      const parts=this.models.get(key)??previous?.models.get(key)??furnitureModel(kind,w,d);
      this.models.set(key,parts);
      const object=new Group();
      object.position.set((x+w/2)/1000,elevation/1000,(y+d/2)/1000);
      object.rotation.y=-(item.rotation??0)*Math.PI/180;
      object.userData={kind:'furniture',id:item.id};
      for(const {finish,geometry} of parts){
        const mesh=new Mesh(geometry,finishes[collisions.has(item.id)?'warning':finish]);
        mesh.castShadow=true;mesh.receiveShadow=true;
        mesh.userData=object.userData;object.add(mesh);
        this.#furnitureOwners.set(mesh,owner);
      }
      this.group.add(object);
      this.bounds.expandByObject(object);
    }

    this.revision = plan.revision;
    this.pieces = pieces;
    this.group.name = `building@${plan.revision}`;
    this.group.userData = { revision: plan.revision, level: plan.level.id };
    for (const surface of SURFACES) {
      const bucket = buckets[surface];
      const geometry = bucket.geometry();
      if (!geometry) continue;
      const mesh = new Mesh(geometry, materials[surface]);
      mesh.name = surface;
      mesh.castShadow = surface !== "floor";
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      this.#owners.set(mesh, bucket.owners);
      this.#ownedGeometry.add(geometry);
      if (geometry.boundingBox) this.bounds.union(geometry.boundingBox);
    }
    this.group.updateMatrixWorld(true);
  }

  /** Maps a raycast hit on this building back to the plan entity it belongs to. */
  pick(hit: Pick<Intersection, "object" | "faceIndex">): Piece | undefined {
    const object=hit.object as Mesh;
    const owners = this.#owners.get(object);
    const furnitureOwner=this.#furnitureOwners.get(object);
    if(furnitureOwner!==undefined)return this.pieces[furnitureOwner];
    if(!owners)return undefined;
    if (hit.faceIndex == null) return undefined;
    const owner = owners[hit.faceIndex];
    return owner === undefined ? undefined : this.pieces[owner];
  }

  /** `next` takes over the item geometry it still draws, so a drag does not upload every model again. */
  dispose(next?: Building) {
    for(const geometry of this.#ownedGeometry)geometry.dispose();
    this.#ownedGeometry.clear();
    for(const [key,parts] of this.models)if(next?.models.get(key)!==parts)for(const {geometry} of parts)geometry.dispose();
    this.models.clear();
    this.group.removeFromParent();
    this.group.clear();
    this.#owners.clear();
    this.#furnitureOwners.clear();
  }
}

/**
 * The building as one replaceable child of `root`. An update builds the next revision first and
 * swaps it in only when the plan is valid, so a rejected plan leaves the previous meshes intact.
 */
export class BuildingModel {
  readonly root = new Group();
  readonly #materials = createMaterials();
  // An item can stand a quarter millimetre in front of a wall it overlaps, less than the depth buffer resolves from afar.
  // The offset keeps the item, and its warning, in front. A slope factor would pull edge-on legs and doors through thin tops.
  readonly #finishes = createFinishes({ polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 });
  #plan: Plan | undefined;
  #building: Building | undefined;

  constructor() {
    this.root.name = "plan";
  }

  get building(): Building | undefined {
    return this.#building;
  }

  /** Returns whether the meshes changed. */
  update(plan: Plan): boolean {
    if (plan === this.#plan) return false;
    const next = new Building(plan, this.#materials, this.#finishes, this.#building);
    const previous = this.#building;
    this.root.add(next.group);
    this.#building = next;
    this.#plan = plan;
    previous?.dispose(next);
    return true;
  }

  pick(hit: Pick<Intersection, "object" | "faceIndex">): Piece | undefined {
    return this.#building?.pick(hit);
  }

  dispose() {
    this.#building?.dispose();
    this.#building = undefined;
    this.#plan = undefined;
    for (const material of [...Object.values(this.#materials), ...Object.values(this.#finishes)]) material.dispose();
  }
}
