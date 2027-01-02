import { Box3, BufferAttribute, BufferGeometry, EdgesGeometry, Group, type Material, Mesh, MeshBasicMaterial, Vector2, Vector3 } from "three";
import { furnitureBounds, furnitureHeights } from "../../packages/plan/furniture.ts";
import type { Item } from "../../packages/plan/model.ts";
import type { Building, Piece } from "./building.ts";
import { lineGeometry, lineMaterial } from "./lines.ts";

/** The blue of a selection in the plan. */
export const BLUE = 0x2056d9;
/** What lies flatter than this gets an outline instead of a box. */
const FLAT_M = 0.05;

/** What marks one element: line segments of six numbers, faces of nine, and where both stand. */
export interface Shape { readonly key: string; readonly lines: readonly number[]; readonly faces: readonly number[]; readonly at: readonly [number, number, number]; /** How much of the usual tint the faces get. */ readonly tint?: number }

/** The twelve edges of a box around the origin, or the four at its foot when it has no height. */
function boxEdges(w: number, d: number, low: number, high: number): number[] {
  const corners = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x = 0, z = 0]) => [x / 2, z / 2] as const);
  return corners.flatMap(([x, z], i) => {
    const [nx, nz] = corners[(i + 1) % 4] as readonly [number, number];
    return high > low ? [x, low, z, nx, low, nz, x, high, z, nx, high, nz, x, low, z, x, high, z] : [x, low, z, nx, low, nz];
  });
}

/** The creases and borders of triangles. Faces in one plane join without a line. */
function creases(triangles: readonly number[]): number[] {
  const solid = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(triangles), 3)), edges = new EdgesGeometry(solid, 10);
  const lines = [...edges.getAttribute("position").array];
  solid.dispose();
  edges.dispose();
  return lines;
}

/** How an element shows that it is selected or under the pointer, or nothing when the building does not have it. */
export function shapeOf(building: Building, id: string): Shape | undefined {
  const stand = building.stand(id);
  if (stand) {
    const [x, y, w, d] = stand.box.map(value => value / 1000) as [number, number, number, number], { floor, hidden } = stand;
    const low = stand.low - floor, high = stand.high - floor, foot = boxEdges(w, d, 0, 0);
    // What went with a lowered wall or the ceiling leaves its outline on the floor, and so does what hangs.
    const lines = hidden || high < FLAT_M ? foot : low > FLAT_M ? [...foot, ...boxEdges(w, d, low, high)] : boxEdges(w, d, 0, high);
    return { key: [w, d, low, high, hidden].join(), lines, faces: [], at: [x + w / 2, floor, y + d / 2] };
  }
  const found = building.triangles(id), of = (...kinds: Piece["kind"][]) => kinds.flatMap(kind => found.get(kind) ?? []);
  const still = (lines: readonly number[], faces: readonly number[]): Shape => ({ key: "", lines, faces, at: [0, 0, 0] });
  // As in the plan, a floor keeps its pattern and most of its colour, because it is chosen while the room is selected.
  if (found.has("floor")) return { ...still(creases(of("floor")), of("floor")), tint: 0.4 };
  if (found.has("wall")) return still(creases(of("wall")), of("wall", "skirting"));
  const leaf = of("frame", "glass", "door", "handle"), faces = leaf.length ? [...leaf, ...of("threshold")] : of("threshold", "sill");
  // An open door sticks out of its wall, so only what stands in the wall makes the outline.
  const outline = of("frame", "threshold"), box = new Box3().setFromArray(outline.length ? outline : faces);
  if (box.isEmpty()) return undefined;
  const size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3());
  const edges = boxEdges(size.x, size.z, -size.y / 2, size.y / 2).map((value, i) => value + centre.getComponent(i % 3));
  return still(edges, faces);
}

/** The outline of an item that is not there yet, in its real size on this floor. */
export function ghostShape(item: Item, floor: number): Shape {
  const [x, y, w, d] = furnitureBounds(item).map(value => value / 1000) as [number, number, number, number], [low, high] = furnitureHeights(item).map(value => value / 1000) as [number, number];
  // What hangs shows its place on the floor as well.
  const lines = low > FLAT_M ? [...boxEdges(w, d, 0, 0), ...boxEdges(w, d, low, high)] : boxEdges(w, d, 0, high < FLAT_M ? 0 : high);
  return { key: [w, d, low, high].join(), lines, faces: [], at: [x + w / 2, floor, y + d / 2] };
}

interface Style { readonly width: number; readonly casing?: number; readonly behind: number; readonly front: number; readonly fill: number }
/** A light edge around the blue keeps it readable on dark wood as well as on white walls. */
const SELECTED: Style = { width: 2.6, casing: 5, behind: 0.5, front: 1, fill: 0.3 };
const COMING: Style = { width: 2, casing: 4, behind: 0.4, front: 1, fill: 0 };
const HOVERED: Style = { width: 1.6, behind: 0, front: 0.75, fill: 0.1 };

/** One element marked in the scene, also through what stands in front of it. */
class Mark {
  readonly group = new Group();
  readonly materials: readonly Material[];
  readonly #lines: readonly Mesh[];
  readonly #fill: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly #tint: number;
  #key: string | undefined;

  constructor({ width, casing, behind, front, fill }: Style, order: number, size: Vector2, color: number) {
    const materials = [...(behind ? [lineMaterial({ color, width, opacity: behind, through: true }, size)] : []),
      ...(casing ? [lineMaterial({ color: 0xffffff, width: casing, opacity: 0.85 }, size)] : []), lineMaterial({ color, width, opacity: front }, size)];
    const tint = new MeshBasicMaterial({ color, opacity: fill, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });
    this.materials = [...materials, tint];
    this.#tint = fill;
    this.#fill = new Mesh(new BufferGeometry(), tint);
    this.#lines = materials.map(material => new Mesh(new BufferGeometry(), material));
    [this.#fill, ...this.#lines].forEach((mesh, i) => {
      mesh.renderOrder = order + i;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    });
    this.group.visible = false;
  }

  /** Returns whether the picture changed. An item that only moves keeps its lines. */
  show(shape: Shape | undefined): boolean {
    const { visible, position } = this.group;
    if (!shape) {
      this.group.visible = false;
      return visible;
    }
    const [x, y, z] = shape.at, moved = !visible || position.x !== x || position.y !== y || position.z !== z;
    position.set(x, y, z);
    this.group.visible = true;
    if (shape.key && shape.key === this.#key) return moved;
    this.#key = shape.key;
    const lines = lineGeometry(shape.lines);
    for (const mesh of this.#lines) {
      mesh.geometry.dispose();
      mesh.geometry = lines;
    }
    this.#fill.geometry.dispose();
    this.#fill.geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(shape.faces), 3));
    this.#fill.visible = shape.faces.length > 0;
    this.#fill.material.opacity = this.#tint * (shape.tint ?? 1);
    return true;
  }

  dispose() {
    this.#fill.geometry.dispose();
    for (const { geometry } of this.#lines) geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}

/** Element IDs. */
export interface Marked { readonly selected?: string | undefined; readonly hovered?: string | undefined; /** Something that a click would put there. */ readonly ghost?: Shape | undefined }

/** Marks the selected element clearly and the one under the pointer quietly. Add `group` to the scene, outside what rays meet. */
export class Marks {
  readonly group = new Group();
  /** The picture in the pixels that line widths are given in. */
  readonly size = new Vector2(1, 1);
  readonly #selected: Mark;
  readonly #hovered: Mark;
  readonly #ghost: Mark;
  #ids: Marked = {};

  constructor(color = BLUE) {
    this.#selected = new Mark(SELECTED, 20, this.size, color);
    this.#hovered = new Mark(HOVERED, 10, this.size, color);
    this.#ghost = new Mark(COMING, 30, this.size, color);
    this.group.add(this.#hovered.group, this.#selected.group, this.#ghost.group);
  }

  get materials(): readonly Material[] { return [...this.#selected.materials, ...this.#hovered.materials, ...this.#ghost.materials]; }

  /** Marks other elements. Returns whether the picture changed. */
  choose(building: Building | undefined, ids: Marked): boolean {
    const old = this.#ids;
    this.#ids = { ...old, ...ids };
    const other = this.#ids.selected !== old.selected || this.#ids.hovered !== old.hovered || this.#ids.ghost !== old.ghost;
    return other && this.refresh(building);
  }

  /** Follows the building after it changed. */
  refresh(building: Building | undefined): boolean {
    const { selected, hovered, ghost } = this.#ids, shape = (id: string | undefined) => building && id ? shapeOf(building, id) : undefined;
    const changed = [this.#selected.show(shape(selected)), this.#hovered.show(hovered === selected ? undefined : shape(hovered)),
      this.#ghost.show(ghost)];
    return changed.includes(true);
  }

  dispose() {
    this.#selected.dispose();
    this.#hovered.dispose();
    this.#ghost.dispose();
  }
}
