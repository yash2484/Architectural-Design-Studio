// Shared by the tests that look at the 3D building triangle by triangle.
import assert from "node:assert/strict";
import { Box3, type BufferGeometry, Mesh, Vector3 } from "three";
import type { Opening, Plan, Wall } from "../packages/plan/model.ts";
import { type Building, BuildingModel, type Piece } from "../studio/scene/building.ts";

/** Meshes that only darken what is below them. They write no depth, so they may overlap. */
export const SHADES = new Set(["contact", "ground"]);

export function load(plan: Plan) {
  const model = new BuildingModel();
  model.update(plan);
  return model;
}
export const built = (model: BuildingModel): Building => {
  assert.ok(model.building);
  return model.building;
};
export const meshes = (building: Building) =>
  building.group.children.filter((child): child is Mesh<BufferGeometry> => child instanceof Mesh);

export const wall = (id: string, x: number, y: number, u: number, v: number, thickness = 100): Wall => ({ id, start: { x, y }, end: { x: u, y: v }, thickness });
/** Two rooms side by side or stacked, with one opening in the wall between them. */
export function pair(horizontal: boolean, opening: Omit<Opening, "id" | "host">, thickness = 100): Plan {
  const [w, d] = horizontal ? [4000, 6000] : [6000, 4000];
  return {
    revision: 0, level: { id: "l", elevation: 0 }, rooms: [], items: [],
    walls: [wall("n", 0, 0, w, 0, 200), wall("e", w, 0, w, d, 200), wall("s", w, d, 0, d, 200), wall("w", 0, d, 0, 0, 200),
      horizontal ? wall("mid", 0, 3000, 4000, 3000, thickness) : wall("mid", 3000, 0, 3000, 4000, thickness)],
    openings: [{ id: "gap", host: "mid", ...opening }],
  };
}

export interface Triangle { readonly piece: Piece; readonly surface: string; readonly corners: readonly Vector3[] }
export function triangles(building: Building): Triangle[] {
  return meshes(building).flatMap(mesh => {
    const index = mesh.geometry.getIndex(), position = mesh.geometry.getAttribute("position");
    assert.ok(index && position);
    if (mesh.name === "ground") return [];
    return Array.from({ length: index.count / 3 }, (_, i) => {
      const piece = building.pick({ object: mesh, faceIndex: i });
      assert.ok(piece, `${mesh.name} ${i} resolves`);
      return { piece, surface: mesh.name, corners: [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, index.getX(i * 3 + k)).multiplyScalar(1000)) };
    });
  });
}
/** Flat axis-aligned triangles that share a plane, a direction and some area. */
export function fighting(all: readonly Triangle[]) {
  const planes = new Map<string, { t: Triangle; box: Box3 }[]>(), clashes: string[] = [];
  for (const t of all) {
    if (SHADES.has(t.surface)) continue;
    const [a, b, c] = t.corners as [Vector3, Vector3, Vector3], normal = b.clone().sub(a).cross(c.clone().sub(a));
    if (normal.length() < 1) continue;
    const axis = normal.normalize().toArray().findIndex(v => Math.abs(v) > 0.999);
    if (axis < 0) continue;
    const key = `${axis} ${Math.sign(normal.getComponent(axis))} ${Math.round(a.getComponent(axis) * 100)}`, plane = planes.get(key) ?? [];
    planes.set(key, plane);
    const box = new Box3().setFromPoints([a, b, c]);
    for (const other of plane) {
      if (other.t.piece === t.piece) continue;
      const size = other.box.clone().intersect(box).getSize(new Vector3()).toArray();
      if (size.every((v, i) => i === axis || v > 0.02)) clashes.push(`${key}: ${other.t.piece.kind} ${other.t.piece.id} / ${t.piece.kind} ${t.piece.id}`);
    }
    plane.push({ t, box });
  }
  return [...new Set(clashes)];
}
