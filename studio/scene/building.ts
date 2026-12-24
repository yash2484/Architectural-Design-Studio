import { Box3, type BufferGeometry, Group, type Intersection, type Material, Mesh } from "three";
import { analyze } from "../../packages/plan/engine.ts";
import { type FloorFinish, floorFinish, wallFinish } from "../../packages/plan/finishes.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Point } from "../../packages/plan/model.ts";
import {DOOR_HEAD_MM,furnitureBounds,furnitureCollisionIds,furnitureForm,furnitureHeights,furnitureObstacleBoxes,hangs,liesFlat,overlap} from '../../packages/plan/furniture.ts';
import { dressing } from "./dressing.ts";
import { Edges } from "./edges.ts";
import { BACKGROUND, createFinishes, createSurfaces, type Finish, type Finishes, isWall, type Surfaces, type WallSurface, wallSurface } from "./finishes.ts";
import { ContactShade, groundShade } from "./floors.ts";
import { furnitureModel, type Part } from "./models/index.ts";
import { casing, furnishOpening, type OpeningPart, paneLine, SKIRTING } from "./openings.ts";
import { type Heights, type Side, slice, Solids, type Stretch, UPRIGHTS } from "./solids.ts";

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

/** The finishes of every enclosure, by its index in the plan view. */
interface Paint { readonly floors: readonly FloorFinish[]; readonly walls: readonly WallSurface[] }
type Room = Stretch<number | undefined>;
/** Neighbours of one finish become one face, so a home with white walls has as few as it needs. */
function coated(stretches: readonly Room[], walls: readonly WallSurface[]): Stretch[] {
  const runs: { lo: number; hi: number; finish: WallSurface }[] = [];
  for (const { lo, hi, finish: room } of stretches) {
    const finish = (room === undefined ? undefined : walls[room]) ?? "plaster", last = runs.at(-1);
    if (last?.finish === finish) last.hi = hi;
    else runs.push({ lo, hi, finish });
  }
  return runs;
}
/** Where two floors meet, the threshold follows the first of these. */
const THRESHOLDS: readonly FloorFinish[] = ["boards", "walnut-boards", "stone", "tile", "dark-tile", "carpet"];

/** One item in the scene. The next revision takes it over when only its colour or its neighbours changed. */
interface Placed {
  readonly item: Item;
  readonly object: Group;
  readonly parts: readonly { readonly mesh: Mesh; readonly part: Finish }[];
  readonly bounds: Box3;
  readonly height: number;
  overlaps: boolean;
}
const sameItem = (a: Item, b: Item) => a === b || (a.id === b.id && a.kind === b.kind && (a.rotation ?? 0) === (b.rotation ?? 0) && a.footprint.every((value, i) => value === b.footprint[i]));
const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Whether two plans differ in nothing but names and finishes, which change no shape. */
const sameShape = (a: Plan, b: Plan) => equal(a.level, b.level) && equal(a.walls, b.walls) && equal(a.openings, b.openings) &&
  a.rooms.length === b.rooms.length && a.rooms.every((room, i) => { const other = b.rooms[i]; return room === other || (room.id === other?.id && equal(room.anchor, other.anchor)); }) &&
  a.items.length === b.items.length && a.items.every((item, i) => sameItem(item, b.items[i] as Item));

/** Meshes for one plan revision. Owns its geometry, not the materials it is given. */
export class Building {
  readonly group = new Group();
  revision: number;
  /** The whole building at full height, however low its walls are drawn. */
  readonly bounds = new Box3();
  readonly pieces: readonly Piece[];
  readonly #elevation: number;
  readonly #surfaces: Surfaces;
  readonly #finishes: Finishes;
  #heights: Heights;
  #sliced: { readonly geometry: BufferGeometry; readonly bucket: { readonly positions: Float32Array; readonly rise: number | undefined; readonly cuts: Parameters<typeof slice>[2] } }[] = [];
  /** Draws the floors and wall faces, which are all that a finish of a room changes. */
  readonly #coats: ((solids: Solids, paint: Paint) => void)[] = [];
  #coated: Mesh[] = [];
  #paint = "";
  readonly #placed = new Map<string, Placed>();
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
    this.#surfaces = surfaces;
    this.#finishes = finishes;
    this.#heights = heights;
    const pieces: Piece[] = [], own = (kind: Piece["kind"], id: string) => pieces.push({ kind, id }) - 1;
    const solids = new Solids(elevation), edges = new Edges(view.faces, [...view.solids.values()].flat());
    const top = HEIGHTS_MM.wall, base = -HEIGHTS_MM.slab;
    const horizontal = new Map(plan.walls.map(wall => [wall.id, wall.start.y === wall.end.y]));

    // Finished floors from the derived enclosures. Walls and thresholds close the slab edge.
    const rooms = view.faces.map((face, index) => {
      const owner = own("floor", face.room?.id ?? `face:${index}`), outline: readonly Point[] = face.outline;
      this.#coats.push((coat, { floors }) => coat.floor(owner, floors[index] as FloorFinish, outline));
      return { owner, outline };
    });
    /** The wall faces of a box, each with the rooms that look at it. */
    const wall = (owner: number, box: Box, from: number, to: number, faces: readonly (readonly Room[])[], side: Side | undefined) =>
      this.#coats.push((coat, { walls }) => coat.wall(owner, box, from, to, faces.map(face => coated(face, walls)), side));
    /** The recess of a window from one face of its wall to the other. Each side of the glass belongs to the room there. */
    const recess = (cut: Box, along: boolean, end: 0 | -1): readonly Room[] => edges.across(cut, along, end, paneLine(cut, along, edges));
    /** The faces of what lies in the wall line at each end of `box`: a jamb, or the strip of wall that meets it there. */
    const ended = (box: Box, along: boolean, first: readonly Room[] | undefined, last: readonly Room[] | undefined) => UPRIGHTS.map(face => {
      const room = face[0] === along ? undefined : face[1] < 0 ? first : last;
      return room ?? edges.seen(box, face);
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
        return { opening, cut: [x, y, w, d] as Box, solid: kind !== "window", lo: along ? x : y, hi: along ? x + w : y + d };
      });
      for (const box of boxes) {
        const owner = own("wall", id), [start, end] = along ? [box[0], box[0] + box[2]] : [box[1], box[1] + box[3]];
        const before = spans.find(span => span.hi === start), after = spans.find(span => span.lo === end);
        const parts = edges.outside(box, along);
        parts.forEach((part, i) => {
          backing.push(part);
          solids.box(owner, part.box, base, top, { top: "cut" }, part.side);
          const middle = along ? part.box[1] + part.box[3] / 2 : part.box[0] + part.box[2] / 2;
          const first = i ? edges.across(part.box, along, 0, middle) : before && recess(before.cut, along, -1);
          const last = i < parts.length - 1 ? edges.across(part.box, along, -1, middle) : after && recess(after.cut, along, 0);
          wall(owner, part.box, base, top, ended(part.box, along, first, last), part.side);
        });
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
      const span = openingSpan(opening.kind), side = edges.outside(cut, along)[0]?.side, ends = ended(cut, along, recess(cut, along, 0), recess(cut, along, -1));
      if (opening.kind === "window") backing.push({ box: cut, side });
      if (span.sill > 0) {
        const owner = own("sill", opening.id);
        solids.box(owner, cut, base, span.sill - 30, { top: "trim" }, side);
        wall(owner, cut, base, span.sill - 30, ends, side);
        foot(opening.host, cut, along, [undefined, undefined]);
      } else {
        const owner = own("threshold", opening.id), beside = [-1, 1].flatMap(into => edges.along(cut, along, into as 1 | -1).map(({ edge }) => edge.face));
        this.#coats.push((coat, { floors }) => coat.box(owner, cut, base, 0, { top: THRESHOLDS.find(floor => beside.some(room => floors[room] === floor)) ?? "boards", sides: "plaster" }));
      }
      const lintel = own("lintel", opening.id);
      solids.box(lintel, cut, span.head, top, { top: "cut" }, side);
      wall(lintel, cut, span.head, top, ends, side);
      const [x, y, w, d] = cut, under = opening.kind === "window" ? recess(cut, along, 0) : [];
      // The lining of a door or passage hides what is above it.
      this.#coats.push((coat, { walls }) => {
        for (const { lo, hi, finish } of under.length ? coated(under, walls) : [{ lo: along ? y : x, hi: along ? y + d : x + w, finish: "plaster" as const }])
          coat.box(lintel, along ? [x, lo, w, hi - lo] : [lo, y, hi - lo, d], span.head, top, { bottom: finish }, side);
      });
      furnishOpening(solids, opening, cut, along, span, edges, beside.get(opening.id) ?? [0, 0], side, part => own(part, opening.id));
    }

    const collisions=furnitureCollisionIds(plan,furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts));
    const rugs:{bounds:Box;lift:number}[]=[];
    const earlier=previous?previous.#placed:undefined;
    for(const item of plan.items){
      const {kind,rotation,footprint}=furnitureForm(item),[x,y,w,d]=footprint,owner=own('furniture',item.id),flat=liesFlat(item);
      const key=`${kind} ${w} ${d}`,bounds=furnitureBounds(item);
      const parts=this.models.get(key)??previous?.models.get(key)??furnitureModel(kind,w,d);
      this.models.set(key,parts);
      // Each rug lies on the ones it crosses, so their patterns never share a plane.
      const lift=flat?Math.max(0,...rugs.filter(rug=>overlap(rug.bounds,bounds)).map(rug=>rug.lift+RUG_MM)):0;
      if(flat)rugs.push({bounds,lift});
      const old=earlier?.get(item.id),kept=old&&old.height===elevation+lift&&sameItem(old.item,item)?old:undefined;
      let object=kept?.object,placed=kept;
      if(!object||!placed){
        object=new Group();
        object.position.set((x+w/2)/1000,(elevation+lift)/1000,(y+d/2)/1000);
        object.rotation.y=-rotation*Math.PI/180;
        object.userData={kind:'furniture',id:item.id};
        const meshes=parts.map(({finish,geometry})=>{
          const mesh=new Mesh(geometry,finishes[finish]);
          mesh.castShadow=!flat&&finish!=='glass';mesh.receiveShadow=true;
          mesh.userData=(object as Group).userData;(object as Group).add(mesh);
          return {mesh,part:finish};
        });
        placed={item,object,parts:meshes,bounds:new Box3().setFromObject(object),height:elevation+lift,overlaps:false};
      }
      this.#placed.set(item.id,placed);
      for(const {mesh} of placed.parts)this.#furnitureOwners.set(mesh,owner);
      this.bounds.union(placed.bounds);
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
    this.#add(solids);
    const contact = shade.geometry();
    if (contact) this.#mesh("contact", contact, shade.owners);
    const thickest = Math.max(0, ...plan.walls.map(({ thickness }) => thickness));
    const ground = groundShade(view.faces.map(face => face.outline), thickest, elevation + base + 1, BACKGROUND);
    // The ground belongs to nothing in the plan, so a ray passes its shade.
    if (ground) this.#mesh("ground", ground, []).raycast = () => {};
    this.#coat(view.faces);
    // Nothing can fail from here on, so items may leave the previous building.
    for (const item of plan.items) {
      const placed = this.#placed.get(item.id) as Placed;
      placed.overlaps = collisions.has(item.id);
      for (const { mesh } of placed.parts) mesh.layers.set(0);
      this.#dress(placed, item);
      this.group.add(placed.object);
    }
    if (heights.some(height => height < top)) this.lower(heights);
    this.group.updateMatrixWorld(true);
  }

  #mesh(surface: keyof Surfaces, geometry: BufferGeometry, owners: readonly number[]) {
    const mesh = new Mesh(geometry, this.#surfaces[surface]);
    mesh.name = surface;
    mesh.castShadow = isWall(surface) || surface === "cut" || surface === "trim" || surface === "joinery" || surface === "door";
    mesh.receiveShadow = surface !== "contact" && surface !== "ground";
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    this.#owners.set(mesh, owners);
    this.#ownedGeometry.add(geometry);
    return mesh;
  }

  #add(solids: Solids): Mesh[] {
    return [...solids.buckets].flatMap(([surface, bucket]) => {
      const geometry = bucket.geometry();
      if (!geometry) return [];
      if (bucket.cuts.length) this.#sliced.push({ geometry, bucket });
      if (geometry.boundingBox) this.bounds.union(geometry.boundingBox);
      return [this.#mesh(surface, geometry, bucket.owners)];
    });
  }

  /** Draws floors and wall faces again when a room changed its finish. Returns whether one did. */
  #coat(faces: ReturnType<typeof analyze>["faces"]): boolean {
    const paint: Paint = { floors: faces.map(({ room }) => floorFinish(room)), walls: faces.map(({ room }) => wallSurface(wallFinish(room))) }, key = JSON.stringify(paint);
    if (key === this.#paint) return false;
    this.#paint = key;
    const solids = new Solids(this.#elevation), gone = new Set(this.#coated.map(mesh => mesh.geometry));
    for (const coat of this.#coats) coat(solids, paint);
    for (const mesh of this.#coated) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      this.#owners.delete(mesh);
      this.#ownedGeometry.delete(mesh.geometry);
    }
    this.#sliced = this.#sliced.filter(({ geometry }) => !gone.has(geometry));
    this.#coated = this.#add(solids);
    return true;
  }

  /** Gives each part of an item its material. Returns whether any changed. */
  #dress({ parts, overlaps }: Placed, item: Item): boolean {
    const dress = dressing(item);
    let changed = false;
    for (const { mesh, part } of parts) {
      const material = this.#finishes[overlaps ? "warning" : dress(part)];
      changed ||= mesh.material !== material;
      mesh.material = material;
    }
    return changed;
  }

  /** Shows the finishes of a plan with the same shape, without building anything that keeps its look. Returns whether any changed. */
  repaint(plan: Plan): boolean {
    const { faces } = analyze(plan);
    this.revision = plan.revision;
    this.group.name = `building@${plan.revision}`;
    this.group.userData.revision = plan.revision;
    const dressed = plan.items.map(item => this.#dress(this.#placed.get(item.id) as Placed, item)), coated = this.#coat(faces);
    if (coated) this.lower(this.#heights);
    return coated || dressed.includes(true);
  }

  /** Redraws the outside walls at new heights. What hangs on a wall goes once the wall no longer reaches its top, so nothing floats. */
  lower(heights: Heights) {
    this.#heights = heights;
    for (const { geometry, bucket } of this.#sliced) slice(geometry, bucket.positions, bucket.cuts, heights, this.#elevation, bucket.rise);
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
    this.#sliced.length = this.#coated.length = this.#coats.length = 0;
    this.#placed.clear();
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

  /** Every material the building has used so far, also those it does not show now. */
  get materials(): readonly Material[] { return [...this.#surfaces.made, ...Object.values(this.#finishes)]; }

  /** Returns whether the meshes changed. */
  update(plan: Plan): boolean {
    if (plan === this.#plan) return false;
    const previous = this.#building;
    if (previous && this.#plan && sameShape(this.#plan, plan)) {
      const changed = previous.repaint(plan);
      this.#plan = plan;
      return changed;
    }
    const next = new Building(plan, this.#surfaces.surfaces, this.#finishes, this.#heights, previous);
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
    for (const material of this.materials) material.dispose();
  }
}
