import { Box3, type BufferGeometry, Group, type Intersection, type Material, Mesh, type Texture, Vector3 } from "three";
import { analyze } from "../../packages/plan/engine.ts";
import { type FloorFinish, floorFinish, presentFinishes, wallFinish } from "../../packages/plan/finishes.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Plate, Point } from "../../packages/plan/model.ts";
import { plateFace, plateSpot } from "../../packages/plan/plates.ts";
import {CEILING_MM,DOOR_HEAD_MM,furnitureBounds,furnitureClashes,furnitureForm,furnitureHeights,furnitureHitsWall,furnitureObstacleBoxes,hangs,hangsFromCeiling,liesFlat,overlap,restingHeight,rests} from '../../packages/plan/furniture.ts';
import { dressing } from "./dressing.ts";
import { Edges, type Exposure } from "./edges.ts";
import { createFinishes, createSurfaces, type Finish, type Finishes, GROUND, isPaint, isWall, type Surfaces, type WallSurface, wallSurface } from "./finishes.ts";
import { ContactShade, type Drawing, type Foot, groundShade, type Halo } from "./floors.ts";
import { Furnishings, type Shown } from "./furnishings.ts";
import { furnitureModel, type Part } from "./models/index.ts";
import { PLATE_DEPTH, plateKey, plateModel } from "./models/plates.ts";
import { casing, furnishOpening, type OpeningPart, paneLine, SKIRTING } from "./openings.ts";
import { CORNER_M } from "./textures.ts";
import { Shell } from "./shell.ts";
import { type Apart, type Clear, type Drawn, drawn, type Heights, type Side, slice, Solids, type Stretch, UPRIGHTS } from "./solids.ts";
import { Switches } from "./switches.ts";

/**
 * Fixed vertical profile in millimetres above finished floor. The plan records no heights yet,
 * so every level, wall and opening of a kind shares these until the document stores them.
 */
export const HEIGHTS_MM = {
  wall: CEILING_MM,
  /** Slab depth below finished floor. Walls and thresholds reach down to the ground plane. */
  slab: 150,
  doorHead: DOOR_HEAD_MM,
  passageHead: 2100,
  windowSill: 900,
  windowHead: 2100,
} as const;

/** How far the shading reaches around what stands on legs or one foot. Light comes in under it, so the shading is fainter. */
const ON_LEGS:Partial<Record<FurnitureKind,number>>={'dining-table':420,'coffee-table':420,desk:420,console:220,bench:220,'side-table':180,
  'dining-chair':180,'office-chair':220,'bar-stool':150,'floor-lamp':130,'table-lamp':80,plant:200};
/** What is round seen from above. A box of shading would show its corners. */
const ROUND=new Set<FurnitureKind|undefined>(['coffee-table','side-table','bar-stool','floor-lamp','table-lamp','plant']);
/** The shading around something that stands on the floor. That of a round thing starts further in and has rounder corners. */
function haloOf(kind:FurnitureKind|undefined,box:Box):Halo{
  const under=kind&&ON_LEGS[kind],[x,y,w,d]=box,inset=ROUND.has(kind)?Math.min(w,d)*0.4:0;
  return {box:[x+inset,y+inset,w-2*inset,d-2*inset],reach:(under??240)+inset,shade:under?0.22+inset*0.0002:0.4};
}
/** How far from a wall something may be and still count as hanging on it. */
const ON_WALL_MM=60;
/** More than the thickness of a rug's pattern above its border. */
const RUG_MM=5;
/** Height of the pattern of a rug above the floor it lies on. */
const RUG_TOP_MM=12.5;

/** Every outside wall at its real height. */
export const FULL: Heights = [HEIGHTS_MM.wall, HEIGHTS_MM.wall, HEIGHTS_MM.wall, HEIGHTS_MM.wall];

/** What a triangle of the building belongs to in the plan. */
export interface Piece {
  readonly kind: "wall" | "skirting" | "lintel" | "threshold" | "floor" | "furniture" | "plate" | OpeningPart;
  /** Wall, opening or room ID. An unnamed enclosure is `face:<index>` for this revision only. */
  readonly id: string;
  /** Which use of a plate, by its place in the list of the plan. */
  readonly module?: number;
}

/** Where an item stands or a plate hangs, in plan millimetres seen from above and in metres upwards. */
export interface Stand { readonly box: Box; readonly low: number; readonly high: number; readonly floor: number; readonly hidden: boolean }

/** Clear vertical span of an opening above finished floor. */
export function openingSpan(kind: Opening["kind"]): { readonly sill: number; readonly head: number } {
  if (kind === "window") return { sill: HEIGHTS_MM.windowSill, head: HEIGHTS_MM.windowHead };
  return { sill: 0, head: kind === "door" ? HEIGHTS_MM.doorHead : HEIGHTS_MM.passageHead };
}

/** The finishes of every enclosure, by its index in the plan view. */
interface Paint { readonly floors: readonly FloorFinish[]; readonly walls: readonly WallSurface[] }
type Room = Stretch<number | undefined>;
export type View = ReturnType<typeof analyze>;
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
/** Splits painted stretches where the shade of a corner of their room starts, so each part changes evenly from end to end. */
export function cornered(stretches: readonly Stretch[], seen: readonly Exposure[]): Stretch[] {
  const reach = CORNER_M * 1000;
  return stretches.flatMap(stretch => {
    if (!isPaint(stretch.finish)) return stretch;
    const parts: Stretch[] = [], { finish } = stretch;
    let at = stretch.lo;
    const put = (hi: number, clear?: Clear) => {
      if (hi > at) parts.push({ lo: at, hi, finish, ...(clear ? { clear } : {}) });
      at = Math.max(at, hi);
    };
    for (const { lo: from, hi: to, edge } of [...seen].sort((a, b) => a.lo - b.lo)) {
      const lo = Math.max(at, from), hi = Math.min(stretch.hi, to);
      if (hi <= lo) continue;
      const first = edge.corners[0] > 0 ? edge.lo : -Infinity, last = edge.corners[1] > 0 ? edge.hi : Infinity;
      const near = first + reach > lo, far = last - reach < hi;
      if (!near && !far) continue;
      put(lo);
      const middle = (first + last) / 2, start = (value: number) => (value - first) / reach, end = (value: number) => (last - value) / reach;
      if (near && far && middle > lo && middle < hi) {
        put(middle, [start(lo), start(middle)]);
        put(hi, [end(middle), end(hi)]);
      } else if (near && (!far || middle >= hi)) put(hi, [start(lo), start(hi)]);
      else put(hi, [end(lo), end(hi)]);
    }
    if (!parts.length) return stretch;
    put(stretch.hi);
    return parts;
  });
}
/** Where two floors meet, the threshold follows the first of these. */
const THRESHOLDS: readonly FloorFinish[] = ["boards", "walnut-boards", "stone", "tile", "dark-tile", "carpet"];

/** Something that furniture can hang on. Outside walls name the side they face. */
interface Backing { readonly box: Box; readonly side: number | undefined }

// Painted parts live on in later revisions. They are made out here, because a function made inside a building keeps all of that building in memory.
const floorCoat = (owner: number, index: number, outline: readonly Point[]): Coat => (coat, { floors }) => coat.floor(owner, floors[index] as FloorFinish, outline);
const wallCoat = (owner: number, box: Box, from: number, to: number, faces: readonly (readonly Room[])[], seen: readonly ReturnType<Edges["along"]>[], side: Side | undefined): Coat =>
  (coat, { walls }) => coat.wall(owner, box, from, to, faces.map((face, i) => cornered(coated(face, walls), seen[i] ?? [])), side);
const thresholdCoat = (owner: number, cut: Box, base: number, beside: readonly number[]): Coat =>
  (coat, { floors }) => coat.box(owner, cut, base, 0, { top: THRESHOLDS.find(floor => beside.some(room => floors[room] === floor)) ?? "boards", sides: "plaster" });
/** `under` holds the rooms that see the lintel from below. */
const lintelCoat = (owner: number, cut: Box, along: boolean, head: number, top: number, under: readonly Room[], side: Side | undefined): Coat => (coat, { walls }) => {
  const [x, y, w, d] = cut;
  for (const { lo, hi, finish } of under.length ? coated(under, walls) : [{ lo: along ? y : x, hi: along ? y + d : x + w, finish: "plaster" as const }])
    coat.box(owner, along ? [x, lo, w, hi - lo] : [lo, y, hi - lo, d], head, top, { bottom: finish }, side);
};

/** Draws the floors and wall faces, which are all that a finish of a room changes. */
type Coat = (solids: Solids, paint: Paint) => void;
/**
 * What one room, wall or opening adds to the building. The next revision takes it over when nothing it was made from
 * changed. Its owners count from its own first piece, because others before it can come or go.
 */
class Section {
  /** Everything it was made from, apart from the walls and rooms that touch it. */
  readonly key: string;
  readonly pieces: Piece[] = [];
  readonly solids: Solids;
  readonly coats: Coat[] = [];
  readonly feet: Foot[] = [];
  readonly backing: Backing[] = [];
  readonly #elevation: number;
  #coated: { readonly paint: string; readonly solids: Solids } | undefined;

  constructor(key: string, elevation: number) {
    this.key = key;
    this.#elevation = elevation;
    this.solids = new Solids(elevation);
  }

  readonly own = (kind: Piece["kind"], id: string) => this.pieces.push({ kind, id }) - 1;

  /** Its floors and wall faces in these finishes, which `key` names. */
  coated(paint: Paint, key: string): Solids {
    if (this.#coated?.paint === key) return this.#coated.solids;
    const solids = new Solids(this.#elevation);
    for (const coat of this.coats) coat(solids, paint);
    this.#coated = { paint: key, solids };
    return solids;
  }
}

/** One item in the scene. The next revision takes it over when only its colour or its neighbours changed. */
interface Placed extends Shown {
  readonly item: Item;
  readonly parts: readonly { readonly mesh: Mesh<BufferGeometry, Material>; readonly part: Finish }[];
  readonly bounds: Box3;
  readonly height: number;
  /** A lamp stands on it, in the place of what lies there otherwise. */
  readonly bare: boolean;
  readonly halo?: Halo;
  /** The shading around it as drawn before. */
  readonly shaded: Map<string, Drawing>;
  overlaps: boolean;
  /** The item as it was dressed last. A choice of finishes does not make another `item`. */
  dressed: Item;
}
const sameItem = (a: Item, b: Item) => a === b || (a.id === b.id && a.kind === b.kind && (a.rotation ?? 0) === (b.rotation ?? 0) && a.footprint.every((value, i) => value === b.footprint[i]));
/** Switches and sockets in the scene. */
interface Mounted extends Shown {
  plate: Plate;
  readonly parts: readonly { readonly mesh: Mesh<BufferGeometry, Material>; readonly part: Finish }[];
  /** The space it takes up in the plan. */
  readonly box: Box;
}
/** Around the outline of a chosen plate, in millimetres. */
const CLEAR_MM = 6;
const NO_PLATES: readonly Plate[] = [];
/** Whether two plates look the same. What their switches run does not show on them. */
const samePlate = (a: Plate, b: Plate | undefined) => a === b || (!!b && a.id === b.id && a.host === b.host && a.side === b.side && a.offset === b.offset && a.height === b.height &&
  a.modules.length === b.modules.length && a.modules.every(({ kind }, i) => kind === b.modules[i]?.kind));
const samePlates = ({ plates: a = NO_PLATES }: Plan, { plates: b = NO_PLATES }: Plan) => a === b || (a.length === b.length && a.every((plate, i) => samePlate(plate, b[i])));
const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Whether two plans differ in nothing but names and finishes, which change no shape. */
const sameShape = (a: Plan, b: Plan) => equal(a.level, b.level) && equal(a.walls, b.walls) && equal(a.openings, b.openings) &&
  a.rooms.length === b.rooms.length && a.rooms.every((room, i) => { const other = b.rooms[i]; return room === other || (room.id === other?.id && equal(room.anchor, other.anchor)); }) &&
  a.items.length === b.items.length && a.items.every((item, i) => sameItem(item, b.items[i] as Item)) && samePlates(a, b);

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
  #sliced: Drawn[] = [];
  /** Rooms, then walls, then openings, by name. */
  readonly #sections = new Map<string, Section>();
  readonly #edges: Edges;
  #coated: Mesh<BufferGeometry, Material>[] = [];
  #paint = "";
  #placed: ReadonlyMap<string, Placed> = new Map();
  #items: Plan["items"] = [];
  #mounted: ReadonlyMap<string, Mounted> = new Map();
  readonly #plateOf = new Map<Mesh, Mounted>();
  readonly #switches: Switches;
  /** Items that stand in each other's way. */
  #clashing: ReadonlySet<string> = new Set();
  /** Everything of the walls that furniture can stand in. */
  readonly #obstacles: readonly Box[];
  readonly #backing: readonly Backing[];
  readonly #shade: ContactShade;
  /** The building without its furniture. */
  readonly #shell = new Box3();
  /** The shading along walls and around furniture. */
  #contact: Mesh<BufferGeometry, Material> | undefined;
  readonly #owners = new Map<Mesh<BufferGeometry, Material>, Uint32Array>();
  readonly #furnitureOwners=new Map<Mesh,number>();
  /** What hangs on an outside wall, by side, and how high it reaches. */
  #hung:{readonly object:Group;readonly side:number;readonly high:number}[]=[];
  /** What hangs from the ceiling would cover the rooms from above. It shows to someone inside, and while it is chosen or overlaps. Someone inside sees the home as it is, without warnings. */
  #inside=false;
  #chosen="";
  readonly #ownedGeometry=new Set<BufferGeometry>();
  /** Item geometry by kind and size. */
  readonly models=new Map<string,readonly Part[]>();

  /** `view` is what the engine made of the plan. It is the only validator, so an invalid plan never gets here. */
  constructor(plan: Plan, view: View, surfaces: Surfaces, finishes: Finishes, heights: Heights = FULL, previous?: Building, switches = new Switches()) {
    const { elevation } = plan.level;
    this.#elevation = elevation;
    this.#surfaces = surfaces;
    this.#finishes = finishes;
    this.#heights = heights;
    this.#switches = switches;
    // Another level has everything at another height.
    const earlier = previous && previous.#elevation === elevation ? previous : undefined, edges = new Edges(plan, view, earlier ? earlier.#edges : undefined);
    this.#edges = edges;
    /** Draws a room, wall or opening, or takes it over from the previous revision. `from` is everything but `edges` that it is drawn from, and `near` holds every place where it asks `edges`. */
    const section = (name: string, from: unknown, near: readonly Box[], draw: (section: Section) => void) => {
      const key = JSON.stringify(from), old = earlier ? earlier.#sections.get(name) : undefined, kept = old?.key === key && (!near.length || edges.unchanged(near)) ? old : new Section(key, elevation);
      if (kept !== old) draw(kept);
      this.#sections.set(name, kept);
    };
    const top = HEIGHTS_MM.wall, base = -HEIGHTS_MM.slab;
    const horizontal = new Map(plan.walls.map(wall => [wall.id, wall.start.y === wall.end.y]));

    // Finished floors from the derived enclosures. Walls and thresholds close the slab edge.
    view.faces.forEach((face, index) => {
      const id = face.room?.id ?? `face:${index}`, outline: readonly Point[] = face.outline;
      section(`floor ${index}`, [id, outline], [], ({ own, coats }) => {
        const owner = own("floor", id);
        coats.push(floorCoat(owner, index, outline));
      });
    });
    /** The wall faces of a box, each with the rooms that look at it. */
    const wall = ({ coats }: Section, owner: number, box: Box, from: number, to: number, faces: readonly (readonly Room[])[], side: Side | undefined) => {
      const seen = UPRIGHTS.map(([horizontal, into]) => edges.along(box, horizontal, into));
      coats.push(wallCoat(owner, box, from, to, faces, seen, side));
    };
    /** The recess of a window from one face of its wall to the other. Each side of the glass belongs to the room there. */
    const recess = (cut: Box, along: boolean, end: 0 | -1): readonly Room[] => edges.across(cut, along, end, paneLine(cut, along, edges));
    /** The faces of what lies in the wall line at each end of `box`: a jamb, or the strip of wall that meets it there. Half a wall shows its half of them. */
    const ended = (box: Box, along: boolean, first: readonly Room[] | undefined, last: readonly Room[] | undefined) => UPRIGHTS.map(face => {
      const room = face[0] === along ? undefined : face[1] < 0 ? first : last;
      if (!room) return edges.seen(box, along, face);
      const [start, end] = along ? [box[1], box[1] + box[3]] : [box[0], box[0] + box[2]];
      return room.filter(({ lo, hi }) => hi > start && lo < end).map(({ lo, hi, finish }) => ({ lo: Math.max(lo, start), hi: Math.min(hi, end), finish }));
    });

    /** Skirting and shading along the foot of a wall. `jambs` holds the wall left for casing at an end where a door or passage starts. */
    const foot = ({ own, solids, feet }: Section, id: string, box: Box, along: boolean, jambs: readonly [number | undefined, number | undefined]) => {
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
        // Floors are the first pieces, in the order of the rooms.
        feet.push({ owner: edge.face, horizontal: along, at, into, lo, hi, ends: [jamb[0] !== undefined, jamb[1] !== undefined] });
      }
    };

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
      boxes.forEach((box, index) => {
        const [start, end] = along ? [box[0], box[0] + box[2]] : [box[1], box[1] + box[3]];
        const before = spans.find(span => span.hi === start), after = spans.find(span => span.lo === end);
        // Two openings share the wall between them, so neither casing passes its middle.
        const room = before && after ? (end - start) / 2 : end - start;
        if (before) (beside.get(before.opening) as [number, number])[1] = room;
        if (after) (beside.get(after.opening) as [number, number])[0] = room;
        const sides = edges.outside(box, along);
        section(`wall ${index} ${id}`, [along, box, before, after, room, sides], [box, ...before ? [before.cut] : [], ...after ? [after.cut] : []], made => {
          const owner = made.own("wall", id);
          sides.forEach((half, i) => {
            made.backing.push(half);
            made.solids.box(owner, half.box, base, top, { top: "cut" }, half.side);
            const middle = along ? half.box[1] + half.box[3] / 2 : half.box[0] + half.box[2] / 2;
            const first = i ? edges.across(half.box, along, 0, middle) : before && recess(before.cut, along, -1);
            const last = i < sides.length - 1 ? edges.across(half.box, along, -1, middle) : after && recess(after.cut, along, 0);
            wall(made, owner, half.box, base, top, ended(half.box, along, first, last), half.side);
          });
          foot(made, id, box, along, [before?.solid ? room : undefined, after?.solid ? room : undefined]);
        });
      });
    }
    // Each opening span keeps a solid strip below its sill and above its head.
    for (const opening of plan.openings) {
      const cut = view.cuts.get(opening.id), along = horizontal.get(opening.host);
      if (!cut || along === undefined) throw new Error(`Opening ${opening.id} has no cut in its host wall`);
      const [x, y, w, d] = cut, side = edges.outside(cut, along)[0]?.side, jambs = beside.get(opening.id) ?? [0, 0];
      // The open leaf of a door also looks for walls on both sides of it.
      const reach = opening.kind === "door" ? opening.width + 200 : 0;
      section(`opening ${opening.id}`, [opening, cut, along, side, jambs], [[x - reach, y - reach, w + 2 * reach, d + 2 * reach]], made => {
        const { own, solids, coats } = made, span = openingSpan(opening.kind), ends = ended(cut, along, recess(cut, along, 0), recess(cut, along, -1));
        if (opening.kind === "window") made.backing.push({ box: cut, side });
        if (span.sill > 0) {
          const owner = own("sill", opening.id);
          solids.box(owner, cut, base, span.sill - 30, { top: "trim" }, side);
          wall(made, owner, cut, base, span.sill - 30, ends, side);
          foot(made, opening.host, cut, along, [undefined, undefined]);
        } else {
          const owner = own("threshold", opening.id), beside = [-1, 1].flatMap(into => edges.along(cut, along, into as 1 | -1).map(({ edge }) => edge.face));
          coats.push(thresholdCoat(owner, cut, base, beside));
        }
        const lintel = own("lintel", opening.id);
        solids.box(lintel, cut, span.head, top, { top: "cut" }, side);
        wall(made, lintel, cut, span.head, top, ends, side);
        // The lining of a door or passage hides what is above it.
        coats.push(lintelCoat(lintel, cut, along, span.head, top, opening.kind === "window" ? recess(cut, along, 0) : [], side));
        furnishOpening(solids, opening, cut, along, span, edges, jambs, side, part => own(part, opening.id));
      });
    }

    const pieces: Piece[] = [], shade = new ContactShade(view.faces.map(({ outline }, owner) => ({ owner, outline })), elevation), sections = [...this.#sections.values()];
    const solids = sections.map((section): Apart => {
      const first = pieces.length;
      pieces.push(...section.pieces);
      for (const foot of section.feet) shade.foot(foot);
      return { solids: section.solids, first };
    });
    this.#obstacles=furnitureObstacleBoxes(plan,[...view.solids.values()].flat(),view.cuts);
    this.#backing=sections.flatMap(({backing})=>backing);
    this.#shade=shade;
    const owners=new Map(plan.items.map(({id})=>[id,pieces.push({kind:'furniture',id})-1]));
    this.revision = plan.revision;
    this.pieces = pieces;
    this.group.name = `building@${plan.revision}`;
    this.group.userData = { revision: plan.revision, level: plan.level.id };
    this.#add(solids);
    const thickest = Math.max(0, ...plan.walls.map(({ thickness }) => thickness));
    const ground = groundShade(view.faces.map(face => face.outline), thickest, elevation + base + 1, GROUND);
    // The ground belongs to nothing in the plan, so a ray passes its shade.
    if (ground) this.#mesh("ground", ground, new Uint32Array()).raycast = () => {};
    this.#coat(view.faces);
    this.#shell.copy(this.bounds);
    this.#furnish(plan, owners, previous);
    if (heights.some(height => height < top)) this.lower(heights);
    else this.#hide();
    this.group.updateMatrixWorld(true);
  }

  /** Puts every item in its place, with the shading around it. What stands as in `previous`, which can be this building, moves over from there. */
  #furnish(plan: Plan, owners: ReadonlyMap<string, number>, previous: Building | undefined) {
    // Items only have to be compared with each other when one of them changed. A wall being dragged leaves them all alone.
    this.#clashing=previous&&previous.#items===plan.items?previous.#clashing:new Set(plan.items.filter(item=>furnitureClashes(plan,item).length).map(({id})=>id));
    this.#items=plan.items;
    const collisions=new Set(plan.items.filter(item=>this.#clashing.has(item.id)||furnitureHitsWall(item,this.#obstacles)).map(({id})=>id));
    const rugs:{bounds:Box;lift:number}[]=[];
    const lamps=plan.items.filter(item=>rests(item)&&restingHeight(plan,item)>0).map(furnitureBounds);
    const earlier=previous?previous.#placed:undefined,next=new Map<string,Placed>(),shade=this.#shade,elevation=this.#elevation,finishes=this.#finishes;
    this.#hung=[];
    this.#furnitureOwners.clear();
    shade.clear();
    this.bounds.copy(this.#shell);
    for(const item of plan.items){
      const {kind,rotation,footprint}=furnitureForm(item),[x,y,w,d]=footprint,owner=owners.get(item.id) as number,flat=liesFlat(item);
      const bounds=furnitureBounds(item),bare=(kind==='console'||kind==='chest-of-drawers')&&lamps.some(lamp=>overlap(lamp,bounds)),key=`${kind} ${w} ${d}${bare?' bare':''}`;
      const parts=this.models.get(key)??previous?.models.get(key)??furnitureModel(kind,w,d,bare);
      this.models.set(key,parts);
      // Each rug lies on the ones it crosses, so their patterns never share a plane.
      const lift=flat?Math.max(0,...rugs.filter(rug=>overlap(rug.bounds,bounds)).map(rug=>rug.lift+RUG_MM)):restingHeight(plan,item);
      if(flat)rugs.push({bounds,lift});
      const old=earlier?.get(item.id),kept=old&&old.height===elevation+lift&&old.bare===bare&&sameItem(old.item,item)?old:undefined;
      let object=kept?.object,placed=kept;
      if(!object||!placed){
        object=new Group();
        object.position.set((x+w/2)/1000,(elevation+lift)/1000,(y+d/2)/1000);
        object.rotation.y=-rotation*Math.PI/180;
        object.userData={kind:'furniture',id:item.id};
        // Rays ignore this. `Furnishings` draws all items together.
        object.visible=false;
        const meshes=parts.map(({finish,geometry})=>{
          const mesh:Mesh<BufferGeometry,Material>=new Mesh(geometry,finishes[finish]);
          mesh.castShadow=!flat&&finish!=='glass';mesh.receiveShadow=true;
          mesh.userData=(object as Group).userData;(object as Group).add(mesh);
          return {mesh,part:finish};
        });
        placed={item,object,parts:meshes,upholstered:!!presentFinishes(kind).fabric,bounds:new Box3().setFromObject(object),height:elevation+lift,bare,overlaps:false,dressed:item,shaded:new Map(),
          ...(flat?{rug:{box:bounds,height:lift+RUG_TOP_MM,round:kind==='round-rug'}}:hangs(item)||lift?{}:{halo:haloOf(kind,bounds)})};
      }
      next.set(item.id,placed);
      for(const {mesh} of placed.parts)this.#furnitureOwners.set(mesh,owner);
      this.bounds.union(placed.bounds);
      if(hangs(item)&&!hangsFromCeiling(item)){
        // Its own back comes first, so a cabinet in a corner stays while the wall beside it is lowered.
        const [bx,by,bw,bd]=bounds,near:readonly Box[]=[[bx,by-ON_WALL_MM,bw,ON_WALL_MM],[bx+bw,by,ON_WALL_MM,bd],[bx,by+bd,bw,ON_WALL_MM],[bx-ON_WALL_MM,by,ON_WALL_MM,bd]];
        const wall=[rotation/90,0,1,2,3].flatMap(turn=>this.#backing.filter(({box,side})=>(side===undefined||side===turn)&&overlap(box,near[turn] as Box)))[0];
        if(wall?.side!==undefined&&!collisions.has(item.id))this.#hung.push({object,side:wall.side,high:furnitureHeights(item)[1]});
      }
      if(placed.halo)shade.around(placed.halo,placed.shaded);
    }
    for (const placed of this.#placed.values()) if (next.get(placed.item.id) !== placed) placed.object.removeFromParent();
    this.#placed = next;
    for (const item of plan.items) {
      const placed = next.get(item.id) as Placed;
      placed.overlaps = collisions.has(item.id);
      for (const { mesh } of placed.parts) mesh.layers.set(0);
      this.#dress(placed, item);
      // Added again even when it stayed, so the group keeps the order of the plan.
      this.group.add(placed.object);
    }
    this.#mount(plan, previous);
    if (this.#contact) this.#drop(this.#contact);
    const contact = shade.geometry();
    this.#contact = contact && this.#mesh("contact", contact, shade.owners);
  }

  #plateParts({ id, modules }: Plate, previous?: Building): readonly Part[] {
    const on = modules.map((_, i) => this.#switches.position({ id }, i)), key = plateKey(modules, on), parts = this.models.get(key) ?? previous?.models.get(key) ?? plateModel(modules, on);
    this.models.set(key, parts);
    return parts;
  }

  /** Puts the switches and sockets on their walls. What hangs as in `previous`, which can be this building, moves over from there. */
  #mount(plan: Plan, previous: Building | undefined) {
    const earlier = previous ? previous.#mounted : undefined, next = new Map<string, Mounted>();
    this.#plateOf.clear();
    for (const plate of plan.plates ?? NO_PLATES) {
      const { x, y, nx, ny } = plateSpot(plan, plate), { width, height } = plateFace(plate), parts = this.#plateParts(plate, previous), old = earlier?.get(plate.id);
      const at = new Vector3(x / 1000, (this.#elevation + plate.height) / 1000, y / 1000), turn = Math.atan2(nx, ny);
      let mounted = old?.object.position.equals(at) && old.object.rotation.y === turn && old.parts.length === parts.length && old.parts.every(({ mesh }, i) => mesh.geometry === parts[i]?.geometry) ? old : undefined;
      if (!mounted) {
        const object = new Group(), across = nx ? PLATE_DEPTH : width, deep = nx ? width : PLATE_DEPTH;
        object.position.copy(at);
        object.rotation.y = turn;
        object.userData = { kind: "plate", id: plate.id };
        // Rays ignore this. `Furnishings` draws all plates together.
        object.visible = false;
        mounted = {
          plate, object, onWall: true, box: [x + nx * PLATE_DEPTH / 2 - across / 2, y + ny * PLATE_DEPTH / 2 - deep / 2, across, deep],
          parts: parts.map(({ finish, geometry }) => {
            const mesh: Mesh<BufferGeometry, Material> = new Mesh(geometry, this.#finishes[finish]);
            mesh.userData = object.userData;
            object.add(mesh);
            return { mesh, part: finish };
          }),
        };
      }
      mounted.plate = plate;
      next.set(plate.id, mounted);
      for (const { mesh } of mounted.parts) { mesh.layers.set(0); this.#plateOf.set(mesh, mounted); }
      // The wall behind it, which it goes with once that is lowered. A side is where the wall looks out, so the other way from the plate.
      const [bx, by, bw, bd] = mounted.box, behind: Box = [bx - (nx > 0 ? ON_WALL_MM : 0), by - (ny > 0 ? ON_WALL_MM : 0), bw + (nx ? ON_WALL_MM : 0), bd + (ny ? ON_WALL_MM : 0)], out = ny > 0 ? 0 : nx < 0 ? 1 : ny < 0 ? 2 : 3;
      const side = this.#backing.find(({ box, side }) => side === out && overlap(box, behind))?.side;
      if (side !== undefined) this.#hung.push({ object: mounted.object, side, high: plate.height + height / 2 });
    }
    for (const mounted of this.#mounted.values()) if (next.get(mounted.plate.id) !== mounted) mounted.object.removeFromParent();
    this.#mounted = next;
    for (const { object } of next.values()) this.group.add(object);
  }

  /** Follows the switches: their rockers, and the look of the lamps they run. Returns whether anything changed. */
  switched(): boolean {
    let changed = false;
    for (const { plate, parts } of this.#mounted.values()) this.#plateParts(plate).forEach(({ geometry }, i) => {
      const mesh = parts[i]?.mesh;
      if (!mesh || mesh.geometry === geometry) return;
      mesh.geometry = geometry;
      changed = true;
    });
    for (const placed of this.#placed.values()) if (this.#dress(placed, placed.dressed)) changed = true;
    return changed;
  }

  /** Moves furniture, switches and sockets in a plan where nothing else changed. Returns whether that was all, and leaves everything as it was if not. */
  rearrange(previous: Plan, plan: Plan): boolean {
    if (!(equal(previous.level, plan.level) && equal(previous.walls, plan.walls) && equal(previous.openings, plan.openings) && equal(previous.rooms, plan.rooms) &&
      plan.items.length === previous.items.length && plan.items.every((item, i) => { const old = previous.items[i] as Item; return item.id === old.id && item.kind === old.kind && item.footprint[2] === old.footprint[2] && item.footprint[3] === old.footprint[3]; }))) return false;
    this.#furnish(plan, new Map(this.pieces.flatMap(({ kind, id }, i) => kind === "furniture" ? [[id, i] as const] : [])), this);
    this.#hide();
    this.revision = plan.revision;
    this.group.name = `building@${plan.revision}`;
    this.group.userData.revision = plan.revision;
    this.group.updateMatrixWorld();
    return true;
  }

  #drop(mesh: Mesh<BufferGeometry, Material>) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    this.#owners.delete(mesh);
    this.#ownedGeometry.delete(mesh.geometry);
  }

  #mesh(surface: keyof Surfaces, geometry: BufferGeometry, owners: Uint32Array) {
    const mesh: Mesh<BufferGeometry, Material> = new Mesh(geometry, this.#surfaces[surface]);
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

  #add(solids: readonly Apart[]): Mesh<BufferGeometry, Material>[] {
    return drawn(solids).map(part => {
      const { surface, geometry, owners, cuts } = part;
      if (cuts.length) this.#sliced.push(part);
      if (geometry.boundingBox) this.bounds.union(geometry.boundingBox);
      return this.#mesh(surface, geometry, owners);
    });
  }

  /** Draws floors and wall faces again when a room changed its finish. Returns whether one did. */
  #coat(faces: View["faces"]): boolean {
    const paint: Paint = { floors: faces.map(({ room }) => floorFinish(room)), walls: faces.map(({ room }) => wallSurface(wallFinish(room))) }, key = JSON.stringify(paint);
    if (key === this.#paint) return false;
    this.#paint = key;
    const gone = new Set(this.#coated.map(mesh => mesh.geometry));
    let next = 0;
    const solids = [...this.#sections.values()].map((section): Apart => {
      const first = next;
      next += section.pieces.length;
      return { solids: section.coated(paint, key), first };
    });
    for (const mesh of this.#coated) this.#drop(mesh);
    this.#sliced = this.#sliced.filter(({ geometry }) => !gone.has(geometry));
    this.#coated = this.#add(solids);
    return true;
  }

  /** Gives each part of an item its material. Returns whether any changed. */
  #dress(placed: Placed, item: Item): boolean {
    const { parts, overlaps } = placed, warns = overlaps && !this.#inside, off = this.#switches.off.has(item.id);
    placed.dressed = item;
    const dress = dressing(item);
    let changed = false;
    for (const { mesh, part } of parts) {
      const material = this.#finishes[warns ? "warning" : off && part === "shade" ? "unlit" : dress(part)];
      changed ||= mesh.material !== material;
      mesh.material = material;
    }
    return changed;
  }

  /** Shows the finishes of a plan with the same shape, without building anything that keeps its look. Returns whether any changed. */
  repaint(plan: Plan, { faces }: View): boolean {
    this.revision = plan.revision;
    this.group.name = `building@${plan.revision}`;
    this.group.userData.revision = plan.revision;
    // A switch can run something else and look the same.
    for (const plate of plan.plates ?? NO_PLATES) (this.#mounted.get(plate.id) as Mounted).plate = plate;
    const dressed = plan.items.map(item => this.#dress(this.#placed.get(item.id) as Placed, item)), coated = this.#coat(faces);
    if (coated) this.lower(this.#heights);
    return coated || dressed.includes(true);
  }

  /** Redraws the outside walls at new heights. What hangs on a wall goes once the wall no longer reaches its top, so nothing floats. */
  lower(heights: Heights) {
    this.#heights = heights;
    for (const part of this.#sliced) slice(part, heights, this.#elevation);
    this.#hide();
  }

  /** Tells whether someone is inside and which element is chosen. Returns whether that shows or hides anything. */
  reveal(inside: boolean, chosen: string): boolean {
    const turned = this.#inside !== inside;
    this.#inside = inside;
    this.#chosen = chosen;
    const dressed = turned ? [...this.#placed.values()].map(placed => this.#dress(placed, placed.dressed)) : [];
    return this.#hide() || dressed.includes(true);
  }

  /** Takes what hangs on a lowered wall away with it, and what hangs from the ceiling with the ceiling. Returns whether anything came or went. */
  #hide(): boolean {
    let changed=false;
    // Rays ignore `visible` but respect layers, as drawing and shadows do.
    const show=(object:Group,on:boolean)=>{for(const mesh of object.children)if(mesh.layers.isEnabled(0)!==on){changed=true;if(on)mesh.layers.set(0);else mesh.layers.disableAll();}};
    for(const {object,side,high} of this.#hung)show(object,(this.#heights[side] as number)>=high);
    for(const {item,object,overlaps} of this.#placed.values())if(hangsFromCeiling(item))show(object,this.#inside||overlaps||item.id===this.#chosen);
    return changed;
  }

  /** Everything but the furniture, in lists that share their vertices. */
  get shell(): ReadonlyMap<string, readonly Mesh<BufferGeometry, Material>[]> {
    const lists = new Map<string, Mesh<BufferGeometry, Material>[]>(), coated = new Set(this.#coated);
    for (const mesh of this.#owners.keys()) {
      const alone = mesh.name === "glazing" || mesh.name === "ground" || mesh.name === "contact", name = alone ? mesh.name : coated.has(mesh) ? "coated" : "solid";
      lists.set(name, [...lists.get(name) ?? [], mesh]);
    }
    return lists;
  }

  /** Every item, in the order of the plan. */
  get items(): readonly (Shown & { readonly item: Item })[] { return [...this.#placed.values()]; }

  /** All switches and sockets, in the order of the plan. */
  get plates(): readonly (Shown & { readonly plate: Plate; readonly box: Box })[] { return [...this.#mounted.values()]; }

  /** The space an item or a plate takes up, or nothing without such an item. `hidden` tells that it went with a lowered wall or with the ceiling. */
  stand(id: string): Stand | undefined {
    const placed = this.#placed.get(id), mounted = this.#mounted.get(id);
    if (mounted) {
      const { box: [x, y, w, d], plate, parts } = mounted, half = plateFace(plate).height / 2 + CLEAR_MM, middle = this.#elevation + plate.height;
      return { box: [x - CLEAR_MM, y - CLEAR_MM, w + 2 * CLEAR_MM, d + 2 * CLEAR_MM], low: (middle - half) / 1000, high: (middle + half) / 1000, floor: this.#elevation / 1000, hidden: !parts[0]?.mesh.layers.isEnabled(0) };
    }
    return placed && { box: furnitureBounds(placed.item), low: placed.bounds.min.y, high: placed.bounds.max.y, floor: placed.height / 1000, hidden: !placed.parts[0]?.mesh.layers.isEnabled(0) };
  }

  /** The triangles drawn for a wall, opening or room, nine numbers each, by the kind of piece. Lowered walls count as they are drawn. */
  triangles(id: string): ReadonlyMap<Piece["kind"], readonly number[]> {
    const own = new Map(this.pieces.flatMap((piece, i) => piece.id === id && piece.kind !== "furniture" ? [[i, piece.kind] as const] : []));
    const found = new Map<Piece["kind"], number[]>(), corners = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const first = Math.min(...own.keys()), last = Math.max(...own.keys());
    if (own.size) for (const [mesh, owners] of this.#owners) {
      if (mesh.name === "contact" || mesh.name === "ground") continue;
      const { index, attributes: { position } } = mesh.geometry;
      if (!index || !position) continue;
      for (let face = 0; face < owners.length; face++) {
        // Most triangles are of something else, and the pieces of one element lie close together.
        const owner = owners[face] as number, kind = owner < first || owner > last ? undefined : own.get(owner);
        if (kind === undefined) continue;
        const at = corners.map((_, i) => position.array[index.getX(face * 3 + Math.floor(i / 3)) * 3 + i % 3] as number);
        // What a lowered wall took away is still there as a triangle without height.
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = at as [number, number, number, number, number, number, number, number, number];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
        if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-9) continue;
        const list = found.get(kind);
        if (list) list.push(...at);
        else found.set(kind, at);
      }
    }
    return found;
  }

  /** Maps a raycast hit on this building back to the plan entity it belongs to. On a plate the point tells which use it means. The frame counts for the nearest one. */
  pick(hit: Pick<Intersection, "object" | "faceIndex"> & Partial<Pick<Intersection, "point">>): Piece | undefined {
    const mounted = this.#plateOf.get(hit.object as Mesh);
    if (mounted) {
      const { plate, object } = mounted, piece = { kind: "plate", id: plate.id } as const;
      if (!hit.point) return piece;
      const at = object.worldToLocal(hit.point.clone()).multiplyScalar(1000), off = (from: number, size: number) => Math.max(0, Math.abs(from) - size / 2);
      const [nearest] = plateFace(plate).cells.map(({ index, x, y, width, height }) => ({ index, far: Math.hypot(off(at.x - x, width), off(at.y - y, height)) })).sort((a, b) => a.far - b.far);
      return nearest ? { ...piece, module: nearest.index } : piece;
    }
    const object=hit.object as Mesh<BufferGeometry,Material>;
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
    this.#sliced.length = this.#coated.length = 0;
    this.#sections.clear();
    this.#placed = new Map();
    this.#mounted = new Map();
    this.#plateOf.clear();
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
  readonly #surfaces: ReturnType<typeof createSurfaces>;
  readonly #borrowed: boolean;
  // An item can stand a quarter millimetre in front of a wall it overlaps, less than the depth buffer resolves from afar.
  // The offset keeps the item, and its warning, in front. A slope factor would pull edge-on legs and doors through thin tops.
  readonly #finishes = createFinishes({ polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 });
  /** Draws the furniture of the building. Add its meshes to the scene next to `root`, which only answers rays. */
  readonly furnishings: Furnishings;
  /** Which switches were pressed. It outlasts every plan. */
  readonly switches = new Switches();
  /** Draws everything else of the building in the same way. */
  readonly shell = new Shell();
  #plan: Plan | undefined;
  #view: View | undefined;
  #building: Building | undefined;
  #heights = FULL;
  #inside = false;
  #chosen = "";

  /** Two homes in one picture can have the same surfaces, whose patterns take most of the memory. The model that `lender` is has to go last. */
  constructor(lender?: BuildingModel) {
    this.#borrowed = !!lender;
    this.#surfaces = lender ? lender.#surfaces : createSurfaces();
    this.furnishings = new Furnishings(this.#finishes, this.#surfaces, this.#surfaces.surfaces.contact);
    this.root.name = "plan";
    // It answers rays, which ignore this. `shell` and `furnishings` draw it.
    this.root.visible = false;
  }

  get building(): Building | undefined {
    return this.#building;
  }

  /** The plan that is shown and what the engine made of it. */
  get shown(): { readonly plan: Plan; readonly view: View } | undefined { return this.#plan && this.#view && { plan: this.#plan, view: this.#view }; }

  /** The pattern of all wood. */
  get grain(): Texture { return this.#surfaces.grain; }
  get relief(): Texture { return this.#surfaces.relief; }
  /** Draws one more pattern of the surfaces, if any is left. Returns whether the picture needs drawing again. They come after the first picture, which would wait for them otherwise. */
  refine(): boolean { return this.#surfaces.refine(); }

  /** Every material the building has used so far, also those it does not show now. */
  get materials(): readonly Material[] { return [...this.#surfaces.made, ...Object.values(this.#finishes), ...this.furnishings.materials]; }

  #show() {
    this.shell.show(this.#building?.shell ?? new Map());
    this.furnishings.show(this.#building ? [...this.#building.items, ...this.#building.plates] : [], this.#plan?.level.elevation ?? 0);
  }

  /** Returns whether the meshes changed. Throws on an invalid plan. `view` is what the engine made of the plan, if that is known already. */
  update(plan: Plan, known?: View): boolean {
    if (plan === this.#plan) return false;
    const view = known ?? analyze(plan);
    const previous = this.#building;
    if (previous && this.#plan && sameShape(this.#plan, plan)) {
      const changed = previous.repaint(plan, view);
      this.#plan = plan;
      this.#view = view;
      if (changed) this.#show();
      return changed;
    }
    if (previous && this.#plan && previous.rearrange(this.#plan, plan)) {
      this.#plan = plan;
      this.#view = view;
      this.#show();
      return true;
    }
    const next = new Building(plan, view, this.#surfaces.surfaces, this.#finishes, this.#heights, previous, this.switches);
    next.reveal(this.#inside, this.#chosen);
    this.root.add(next.group);
    this.#building = next;
    this.#plan = plan;
    this.#view = view;
    previous?.dispose(next);
    this.#show();
    return true;
  }

  /** Draws the outside walls on each side up to a height, to look into the rooms. Later revisions keep it. */
  lower(heights: Heights) {
    this.#heights = heights;
    this.#building?.lower(heights);
    // What hangs on a wall comes and goes with it.
    this.#show();
  }

  /** Shows what hangs from the ceiling to someone inside, and everything in its real material. From above, lights would cover the rooms, and what overlaps has the warning colour. */
  enter(inside: boolean): boolean { return this.#reveal(inside, this.#chosen); }
  /** Shows the chosen element, also when it hangs from the ceiling. Like `enter`, it returns whether the picture changed. */
  choose(id: string): boolean { return this.#reveal(this.#inside, id); }
  #reveal(inside: boolean, chosen: string): boolean {
    this.#inside = inside;
    this.#chosen = chosen;
    const changed = this.#building?.reveal(inside, chosen) ?? false;
    if (changed) this.#show();
    return changed;
  }

  /** Presses a switch. Returns whether what it runs is on now, or nothing where there is no switch. */
  press(plate: string, module: number): boolean | undefined {
    const on = this.#plan && this.switches.press(this.#plan, plate, module);
    if (on !== undefined && this.#building?.switched()) this.#show();
    return on;
  }
  /** Turns lamps on or off together. */
  turn(lamps: readonly string[], on: boolean) {
    if (!this.#plan) return;
    this.switches.turn(this.#plan, lamps, on);
    if (this.#building?.switched()) this.#show();
  }
  /** Whether what a switch runs is on. */
  isOn(plate: string, module: number): boolean | undefined { return this.#plan && this.switches.isOn(this.#plan, plate, module); }

  pick(hit: Pick<Intersection, "object" | "faceIndex"> & Partial<Pick<Intersection, "point">>): Piece | undefined {
    return this.#building?.pick(hit);
  }

  dispose() {
    this.#building?.dispose();
    this.#building = undefined;
    this.#plan = this.#view = undefined;
    this.furnishings.dispose();
    this.shell.dispose();
    for (const material of this.#borrowed ? [...Object.values(this.#finishes), ...this.furnishings.materials] : this.materials) material.dispose();
  }
}
