import { Box3, type BufferGeometry, Group, type Intersection, Mesh } from "three";
import { analyze } from "../../packages/plan/engine.ts";
import { floorFinish } from "../../packages/plan/finishes.ts";
import type { Box, FurnitureKind, Opening, Plan, Point } from "../../packages/plan/model.ts";
import {DOOR_HEAD_MM,furnitureBounds,furnitureCollisionIds,furnitureForm,furnitureHeights,furnitureObstacleBoxes,hangs,liesFlat,overlap} from '../../packages/plan/furniture.ts';
import { Edges } from "./edges.ts";
import { BACKGROUND, createFinishes, createSurfaces, type Finishes, type Surfaces } from "./finishes.ts";
import { ContactShade, groundShade } from "./floors.ts";
import { furnitureModel, type Part } from "./models/index.ts";
import { casing, furnishOpening, type OpeningPart, SKIRTING } from "./openings.ts";
import { type Heights, slice, Solids } from "./solids.ts";

/**
 * Fixed vertical profile in millimetres above finished floor. The plan records no heights yet,
 * so every level, wall and opening of a kind shares these until the document stores them.
 */
export const HEIGHTS_MM = {
  wall: 2700,
  /** Slab depth below finished floor. Walls and thresholds reach down to the ground plane. */
  slab: 150,
  doorHead: DOOR_HEAD_MM,
  passageHead: 2100,
  windowSill: 900,
  windowHead: 2100,
} as const;

/** How far the shading reaches around what stands on legs or one foot. Light comes in under it, so the shading is fainter. */
const ON_LEGS:Partial<Record<FurnitureKind,number>>={'dining-table':420,'coffee-table':420,desk:420,console:220,bench:220,'side-table':180,
  'dining-chair':180,'office-chair':220,'bar-stool':150,'floor-lamp':130,plant:200};
/** How far from a wall something may be and still count as hanging on it. */
const ON_WALL_MM=60;
/** More than the thickness of a rug's pattern above its border. */
const RUG_MM=5;

/** Every outside wall at its real height. */
export const FULL: Heights = [HEIGHTS_MM.wall, HEIGHTS_MM.wall, HEIGHTS_MM.wall, HEIGHTS_MM.wall];

/** What a triangle of the building belongs to in the plan. */
export interface Piece {
  readonly kind: "wall" | "skirting" | "lintel" | "threshold" | "floor" | "furniture" | OpeningPart;
  /** Wall, opening or room ID. An unnamed enclosure is `face:<index>` for this revision only. */
  readonly id: string;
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
  /** The whole building at full height, however low its walls are drawn. */
  readonly bounds = new Box3();
  readonly pieces: readonly Piece[];
  readonly #elevation: number;
  readonly #sliced: { readonly geometry: BufferGeometry; readonly bucket: { readonly positions: Float32Array; readonly cuts: Parameters<typeof slice>[2] }; readonly tones: boolean }[] = [];
  readonly #owners = new Map<Mesh, readonly number[]>();
  readonly #furnitureOwners=new Map<Mesh,number>();
  /** What hangs on an outside wall, by side, and how high it reaches. */
  readonly #hung:{readonly object:Group;readonly side:number;readonly high:number}[]=[];
  readonly #ownedGeometry=new Set<BufferGeometry>();
  /** Item geometry by kind and size. */
  readonly models=new Map<string,readonly Part[]>();

  constructor(plan: Plan, surfaces: Surfaces, finishes: Finishes, heights: Heights = FULL, previous?: Building) {
    // The engine is the only validator. An invalid plan throws here, before any mesh exists.
    const view = analyze(plan);
    const { elevation } = plan.level;
    this.#elevation = elevation;
    const pieces: Piece[] = [], own = (kind: Piece["kind"], id: string) => pieces.push({ kind, id }) - 1;
    const solids = new Solids(elevation), edges = new Edges(view.faces, [...view.solids.values()].flat());
    const top = HEIGHTS_MM.wall, base = -HEIGHTS_MM.slab;
    const horizontal = new Map(plan.walls.map(wall => [wall.id, wall.start.y === wall.end.y]));

    // Finished floors from the derived enclosures. Walls and thresholds close the slab edge.
    const rooms = view.faces.map((face, index) => {
      const finish = floorFinish(face.room), owner = own("floor", face.room?.id ?? `face:${index}`);
      solids.floor(owner, finish, face.outline);
      return { owner, outline: face.outline as readonly Point[], finish };
    });
    const shade = new ContactShade(rooms, elevation);

    /** Skirting and shading along the foot of a wall. `jambs` holds the wall left for casing at an end where a door or passage starts. */
    const foot = (id: string, box: Box, along: boolean, jambs: readonly [number | undefined, number | undefined]) => {
      const [start, end] = along ? [box[0], box[0] + box[2]] : [box[1], box[1] + box[3]], { height, depth } = SKIRTING;
      for (const into of [-1, 1] as const) for (const { lo, hi, edge } of edges.along(box, along, into)) {
        const at = along ? (into > 0 ? box[1] + box[3] : box[1]) : (into > 0 ? box[0] + box[2] : box[0]);
        // Where two walls meet, the one along X runs through and the other stops against it.
        const corner = (turn: number) => along ? (turn < 0 ? depth : 0) : (turn > 0 ? -depth : 0);
        const jamb = [
          lo === start && jambs[0] !== undefined ? casing(jambs[0], edge.hi - lo) : undefined,
          hi === end && jambs[1] !== undefined ? casing(jambs[1], hi - edge.lo) : undefined] as const;
        const from = lo + (jamb[0] ?? (lo === edge.lo ? -corner(edge.corners[0]) : 0)), to = hi - (jamb[1] ?? (hi === edge.hi ? -corner(edge.corners[1]) : 0));
        const near = into > 0 ? at : at - depth;
        solids.box(own("skirting", id), along ? [from, near, to - from, depth] : [near, from, depth, to - from], 0, height, { sides: "trim", top: "trim" });
        shade.foot((rooms[edge.face] as { owner: number }).owner, along, at, into, lo, hi, [jamb[0] !== undefined, jamb[1] !== undefined], 380, 0.2);
      }
    };

    /** Everything something can hang on. Outside walls name the side they face. */
    const backing:{box:Box;side:number|undefined}[]=[];
    // Wall solids come from the same bands the plan view draws, already split at every jamb.
    const hosted = new Map<string, Opening[]>();
    for (const opening of plan.openings) hosted.set(opening.host, [...hosted.get(opening.host) ?? [], opening]);
    const beside = new Map<string, [number, number]>();
    for (const [id, boxes] of view.solids) {
      const along = horizontal.get(id) as boolean, spans = (hosted.get(id) ?? []).map(({ id: opening, kind }) => {
        const [x, y, w, d] = view.cuts.get(opening) as Box;
        beside.set(opening, [0, 0]);
        return { opening, solid: kind !== "window", lo: along ? x : y, hi: along ? x + w : y + d };
      });
      for (const box of boxes) {
        const owner = own("wall", id), [start, end] = along ? [box[0], box[0] + box[2]] : [box[1], box[1] + box[3]];
        for (const part of edges.outside(box, along)) {
          backing.push(part);
          solids.box(owner, part.box, base, top, { top: "cut", sides: "plaster" }, part.side);
        }
        const before = spans.find(span => span.hi === start), after = spans.find(span => span.lo === end);
        // Two openings share the wall between them, so neither casing passes its middle.
        const room = before && after ? (end - start) / 2 : end - start;
        if (before) (beside.get(before.opening) as [number, number])[1] = room;
        if (after) (beside.get(after.opening) as [number, number])[0] = room;
        foot(id, box, along, [before?.solid ? room : undefined, after?.solid ? room : undefined]);
      }
    }
    // Each opening span keeps a solid strip below its sill and above its head.
    for (const opening of plan.openings) {
      const cut = view.cuts.get(opening.id), along = horizontal.get(opening.host);
      if (!cut || along === undefined) throw new Error(`Opening ${opening.id} has no cut in its host wall`);
      const span = openingSpan(opening.kind), side = edges.outside(cut, along)[0]?.side;
      if (opening.kind === "window") backing.push({ box: cut, side });
      if (span.sill > 0) {
        solids.box(own("sill", opening.id), cut, base, span.sill - 30, { sides: "plaster", top: "trim" }, side);
        foot(opening.host, cut, along, [undefined, undefined]);
      } else {
        const floors = [-1, 1].flatMap(into => edges.along(cut, along, into as 1 | -1).map(({ edge }) => rooms[edge.face]?.finish));
        const finish = floors.every(floor => floor === floors[0]) ? floors[0] ?? "boards" : "boards";
        solids.box(own("threshold", opening.id), cut, base, 0, { top: finish, sides: "plaster" });
      }
      solids.box(own("lintel", opening.id), cut, span.head, top, { top: "cut", sides: "plaster", bottom: "plaster" }, side);
      furnishOpening(solids, opening, cut, along, span, edges, beside.get(opening.id) ?? [0, 0], side, part => own(part, opening.id));
    }

    const collisions=furnitureCollisionIds(plan,furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts));
    const rugs:{bounds:Box;lift:number}[]=[];
    for(const item of plan.items){
      const {kind,rotation,footprint}=furnitureForm(item),[x,y,w,d]=footprint,owner=own('furniture',item.id),flat=liesFlat(item);
      const key=`${kind} ${w} ${d}`,bounds=furnitureBounds(item);
      const parts=this.models.get(key)??previous?.models.get(key)??furnitureModel(kind,w,d);
      this.models.set(key,parts);
      const object=new Group();
      // Each rug lies on the ones it crosses, so their patterns never share a plane.
      const lift=flat?Math.max(0,...rugs.filter(rug=>overlap(rug.bounds,bounds)).map(rug=>rug.lift+RUG_MM)):0;
      if(flat)rugs.push({bounds,lift});
      object.position.set((x+w/2)/1000,(elevation+lift)/1000,(y+d/2)/1000);
      object.rotation.y=-rotation*Math.PI/180;
      object.userData={kind:'furniture',id:item.id};
      for(const {finish,geometry} of parts){
        const mesh=new Mesh(geometry,finishes[collisions.has(item.id)?'warning':finish]);
        mesh.castShadow=!flat&&finish!=='glass';mesh.receiveShadow=true;
        mesh.userData=object.userData;object.add(mesh);
        this.#furnitureOwners.set(mesh,owner);
      }
      this.group.add(object);
      this.bounds.expandByObject(object);
      if(hangs(item)){
        // Its own back comes first, so a cabinet in a corner stays while the wall beside it is lowered.
        const [bx,by,bw,bd]=bounds,near:readonly Box[]=[[bx,by-ON_WALL_MM,bw,ON_WALL_MM],[bx+bw,by,ON_WALL_MM,bd],[bx,by+bd,bw,ON_WALL_MM],[bx-ON_WALL_MM,by,ON_WALL_MM,bd]];
        const wall=[rotation/90,0,1,2,3].flatMap(turn=>backing.filter(({box,side})=>(side===undefined||side===turn)&&overlap(box,near[turn] as Box)))[0];
        if(wall?.side!==undefined&&!collisions.has(item.id))this.#hung.push({object,side:wall.side,high:furnitureHeights(item)[1]});
      }
      if(flat||hangs(item))continue;
      const reach=kind&&ON_LEGS[kind];
      shade.around(bounds,reach??240,reach?0.22:0.4);
    }

    this.revision = plan.revision;
    this.pieces = pieces;
    this.group.name = `building@${plan.revision}`;
    this.group.userData = { revision: plan.revision, level: plan.level.id };
    const add = (surface: keyof Surfaces, geometry: BufferGeometry, owners: readonly number[]) => {
      const mesh = new Mesh(geometry, surfaces[surface]);
      mesh.name = surface;
      mesh.castShadow = surface === "plaster" || surface === "cut" || surface === "trim" || surface === "joinery" || surface === "door";
      mesh.receiveShadow = surface !== "contact" && surface !== "ground";
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      this.#owners.set(mesh, owners);
      this.#ownedGeometry.add(geometry);
      return mesh;
    };
    for (const [surface, bucket] of solids.buckets) {
      const geometry = bucket.geometry();
      if (!geometry) continue;
      add(surface, geometry, bucket.owners);
      if (bucket.cuts.length) this.#sliced.push({ geometry, bucket, tones: surface === "plaster" });
      if (geometry.boundingBox) this.bounds.union(geometry.boundingBox);
    }
    const contact = shade.geometry();
    if (contact) add("contact", contact, shade.owners);
    const wall = Math.max(0, ...plan.walls.map(({ thickness }) => thickness));
    const ground = groundShade(view.faces.map(face => face.outline), wall, elevation + base + 1, BACKGROUND);
    // The ground belongs to nothing in the plan, so a ray passes its shade.
    if (ground) add("ground", ground, []).raycast = () => {};
    if (heights.some(height => height < top)) this.lower(heights);
    this.group.updateMatrixWorld(true);
  }

  /** Redraws the outside walls at new heights. What hangs on a wall goes once the wall no longer reaches its top, so nothing floats. */
  lower(heights: Heights) {
    for (const { geometry, bucket, tones } of this.#sliced) slice(geometry, bucket.positions, bucket.cuts, heights, this.#elevation, tones);
    // Rays ignore `visible` but respect layers, as drawing and shadows do.
    for(const {object,side,high} of this.#hung)for(const mesh of object.children){
      if((heights[side] as number)<high)mesh.layers.disableAll();else mesh.layers.set(0);
    }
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
    this.#sliced.length = 0;
    for(const [key,parts] of this.models)if(next?.models.get(key)!==parts)for(const {geometry} of parts)geometry.dispose();
    this.models.clear();
    this.group.removeFromParent();
    this.group.clear();
    this.#owners.clear();
    this.#furnitureOwners.clear();
    this.#hung.length=0;
  }
}

/**
 * The building as one replaceable child of `root`. An update builds the next revision first and
 * swaps it in only when the plan is valid, so a rejected plan leaves the previous meshes intact.
 */
export class BuildingModel {
  readonly root = new Group();
  readonly #surfaces = createSurfaces();
  // An item can stand a quarter millimetre in front of a wall it overlaps, less than the depth buffer resolves from afar.
  // The offset keeps the item, and its warning, in front. A slope factor would pull edge-on legs and doors through thin tops.
  readonly #finishes = createFinishes({ polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 });
  #plan: Plan | undefined;
  #building: Building | undefined;
  #heights = FULL;

  constructor() {
    this.root.name = "plan";
  }

  get building(): Building | undefined {
    return this.#building;
  }

  /** Returns whether the meshes changed. */
  update(plan: Plan): boolean {
    if (plan === this.#plan) return false;
    const next = new Building(plan, this.#surfaces, this.#finishes, this.#heights, this.#building);
    const previous = this.#building;
    this.root.add(next.group);
    this.#building = next;
    this.#plan = plan;
    previous?.dispose(next);
    return true;
  }

  /** Draws the outside walls on each side up to a height, to look into the rooms. Later revisions keep it. */
  lower(heights: Heights) {
    this.#heights = heights;
    this.#building?.lower(heights);
  }

  pick(hit: Pick<Intersection, "object" | "faceIndex">): Piece | undefined {
    return this.#building?.pick(hit);
  }

  dispose() {
    this.#building?.dispose();
    this.#building = undefined;
    this.#plan = undefined;
    for (const material of [...Object.values(this.#surfaces), ...Object.values(this.#finishes)]) material.dispose();
  }
}
