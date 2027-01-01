import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Box3, Group, Material, Mesh, MeshStandardMaterial, Raycaster, Vector3, type BufferGeometry } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
import { FURNITURE_KINDS, furnitureHeights } from "../packages/plan/furniture.ts";
import type { Box, Opening, Plan } from "../packages/plan/model.ts";
import { BuildingModel, HEIGHTS_MM, openingSpan, type Piece } from "../studio/scene/building.ts";
import { mountScene, SceneUnavailableError } from "../studio/scene/index.ts";

const mm = (value: number) => value / 1000;
const EPSILON = 1e-6;

function load(plan: Plan) {
  const model = new BuildingModel();
  model.update(plan);
  return model;
}

/** Everything a ray meets, in order. A window has to be free of wall behind its glass, not only in front of it. */
function through(model: BuildingModel, { origin, direction, far }: { origin: Vector3; direction: Vector3; far: number }) {
  return new Raycaster(origin, direction, 0, far).intersectObject(model.root, true).map(hit => model.pick(hit));
}

/** First thing a ray meets, mapped back to the plan, within `far` metres. */
function probe(model: BuildingModel, origin: Vector3, direction: Vector3, far = Infinity) {
  const ray = new Raycaster(origin, direction.clone().normalize(), 0, far);
  const [hit] = ray.intersectObject(model.root, true);
  if (!hit) return undefined;
  const piece = model.pick(hit);
  assert.ok(piece, "every triangle maps back to a plan entity");
  return { ...piece, distance: hit.distance, point: hit.point };
}

const hostOf = (plan: Plan, opening: Opening) => {
  const wall = plan.walls.find(w => w.id === opening.host);
  assert.ok(wall);
  return wall;
};

/**
 * Horizontal rays across an opening's host wall from 50 mm in front of either face, limited to
 * the wall thickness plus 100 mm, so any hit is the host band itself.
 */
function across(plan: Plan, cut: Box, opening: Opening, alongMm: number, heightMm: number) {
  const wall = hostOf(plan, opening);
  const horizontal = wall.start.y === wall.end.y;
  const [x, y, w, d] = cut;
  const thickness = horizontal ? d : w;
  const far = mm(thickness + 100);
  const height = mm(plan.level.elevation + heightMm);
  if (horizontal) {
    return [
      { origin: new Vector3(mm(alongMm), height, mm(y - 50)), direction: new Vector3(0, 0, 1), far },
      { origin: new Vector3(mm(alongMm), height, mm(y + d + 50)), direction: new Vector3(0, 0, -1), far },
    ];
  }
  return [
    { origin: new Vector3(mm(x - 50), height, mm(alongMm)), direction: new Vector3(1, 0, 0), far },
    { origin: new Vector3(mm(x + w + 50), height, mm(alongMm)), direction: new Vector3(-1, 0, 0), far },
  ];
}

const middle = (plan: Plan, cut: Box, opening: Opening) =>
  hostOf(plan, opening).start.y === hostOf(plan, opening).end.y ? cut[0] + cut[2] / 2 : cut[1] + cut[3] / 2;

function expectHits(model: BuildingModel, rays: ReturnType<typeof across>, expected: Partial<Piece> | undefined, label: string) {
  for (const { origin, direction, far } of rays) {
    const hit = probe(model, origin, direction, far);
    if (!expected) assert.equal(hit, undefined, `${label}: clear from ${origin.toArray()}`);
    else {
      assert.ok(hit, `${label}: blocked from ${origin.toArray()}`);
      assert.deepEqual({ kind: hit.kind, id: hit.id }, { ...{ kind: hit.kind, id: hit.id }, ...expected }, label);
    }
  }
}

interface Face { readonly index: number; readonly axis: number; readonly sign: number; readonly box: Box3 }

/** Axis-aligned triangles of a mesh in world space, as flat boxes with the side they face. */
function faces(mesh: Mesh): Face[] {
  const geometry = mesh.geometry as BufferGeometry, index = geometry.getIndex(), position = geometry.getAttribute("position");
  assert.ok(index && position);
  mesh.updateMatrixWorld(true);
  return Array.from({ length: index.count / 3 }, (_, triangle) => {
    const [a, b, c] = [0, 1, 2].map(corner =>
      new Vector3().fromBufferAttribute(position, index.getX(triangle * 3 + corner)).applyMatrix4(mesh.matrixWorld)) as [Vector3, Vector3, Vector3];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize().toArray();
    const box = new Box3().setFromPoints([a, b, c]), size = box.getSize(new Vector3()).toArray();
    // A facet of a curve can tilt by a degree. It crosses a plane in a line, so only flat triangles count.
    const axis = normal.findIndex((value, i) => Math.abs(value) > 0.999 && (size[i] as number) < EPSILON);
    return { index: triangle, axis, sign: Math.sign(normal[axis] ?? 0), box };
  });
}

/** Faces fight for depth when they look the same way, overlap by a positive area and lie within `gap` of one plane. */
function coincide(a: Face, b: Face, gap = EPSILON) {
  if (a.axis < 0 || a.axis !== b.axis || a.sign !== b.sign) return false;
  if (Math.abs(a.box.min.getComponent(a.axis) - b.box.min.getComponent(b.axis)) >= gap) return false;
  const low = a.box.min.clone().max(b.box.min).toArray(), high = a.box.max.clone().min(b.box.max).toArray();
  return low.every((value, i) => i === a.axis ? Math.abs(high[i] as number - value) < gap : high[i] as number - value > EPSILON);
}

/** The meshes that draw one item. */
function itemMeshes(model: BuildingModel, id: string): Mesh<BufferGeometry, MeshStandardMaterial>[] {
  const item = model.building?.group.children.find(child => child.userData.id === id);
  assert.ok(item instanceof Group && item.children.length > 0);
  return item.children.map(child => {
    assert.ok(child instanceof Mesh && child.material instanceof MeshStandardMaterial);
    return child as Mesh<BufferGeometry, MeshStandardMaterial>;
  });
}

describe("scene meshes from the Willow plan", () => {
  const view = analyze(willowPlan);
  const model = load(willowPlan);

  test("map plan millimetres to metres with Y up and plan Y as scene Z", () => {
    const bounds = model.building?.bounds;
    assert.ok(bounds);
    assert.deepEqual(bounds.min.toArray().map(v => Math.round(v * 1000)), [-200, -HEIGHTS_MM.slab, -200]);
    assert.deepEqual(bounds.max.toArray().map(v => Math.round(v * 1000)), [11400, HEIGHTS_MM.wall, 7800]);
    assert.equal(model.building?.revision, willowPlan.revision);
    // The building batches by surface, while each editable furniture object keeps its own identity.
    const surfaces = model.root.children[0]?.children.filter(child => child instanceof Mesh).map(mesh => mesh.name);
    assert.deepEqual(surfaces?.toSorted(), ["boards", "contact", "cut", "door", "glazing", "ground", "handle", "joinery", "plaster", "tile", "trim"]);
    assert.equal(model.root.children[0]?.children.filter(m=>m.userData.kind==='furniture').length,willowPlan.items.length);
  });

  test('the sofa crossing the south window gets the same warning material as a solid wall overlap',()=>{
    const moved=applyEdit(willowPlan,{type:'moveItem',id:'item-8',x:8190,y:7000},0);
    const scene=load(applyEdit(moved,{type:'moveItem',id:'item-0',x:-50,y:350},1));
    try{
      const materials=(id:string)=>new Set(itemMeshes(scene,id).map(mesh=>mesh.material));
      assert.deepEqual([...materials('item-0')].map(material=>material.name),['warning']);
      assert.deepEqual(materials('item-8'),materials('item-0'));
      assert.ok(![...materials('item-1')].some(material=>material.name==='warning'));
    }finally{scene.dispose();}
  });

  test("furniture faces never share a plane with the building, and win the depth test when nearly level", () => {
    const kinds = [...FURNITURE_KINDS, undefined];
    for (const { label, footprint } of [
      { label: "halfway into the south sill", footprint: [8190, 7000, 2180, 900] },
      { label: "0.5 mm into the sill", footprint: [8190, 6700.5, 2180, 900] },
      { label: "1.5 mm past the outer sill face", footprint: [8190, 6901.5, 2180, 900] },
      { label: "flush with the outer sill face", footprint: [8190, 6900, 2180, 900] },
      { label: "flush with the outer wall face", footprint: [-200, 1000, 900, 900] },
      { label: "1 mm inside the outer wall face", footprint: [-199, 1000, 900, 900] },
      { label: "touching the sill", footprint: [8190, 6700, 2180, 900] },
      { label: "on the open floor", footprint: [2000, 6000, 800, 800] },
    ] as const) for (const kind of kinds) {
      const name = `${kind} ${label}`;
      const moved = load({ ...willowPlan, items: [{ id: "seat", footprint, ...(kind ? { kind } : {}) }] });
      try {
        const building = moved.building;
        assert.ok(building);
        const seat = itemMeshes(moved, "seat"), seatFaces = seat.flatMap(faces).filter(face => face.axis >= 0);
        for (const { material } of seat)
          assert.ok(material.polygonOffset && material.polygonOffsetFactor <= 0 && material.polygonOffsetUnits < 0, `${name}: furniture is drawn in front`);
        for (const mesh of building.group.children) {
          if (!(mesh instanceof Mesh)) continue;
          assert.ok(mesh.material instanceof Material && !mesh.material.polygonOffset, `${name}: the building keeps its depth`);
          for (const face of faces(mesh)) {
            const piece = building.pick({ object: mesh, faceIndex: face.index });
            assert.ok(!seatFaces.some(other => coincide(face, other, 0.0002)), `${name}: shares a plane with ${piece?.kind}:${"xyz"[face.axis]}`);
          }
        }
        // The gap that keeps the planes apart is too small to see, and always inside the footprint.
        const box = new Box3(), [x, y, w, h] = footprint, [low] = furnitureHeights({ id: "seat", footprint, ...(kind ? { kind } : {}) });
        for (const mesh of seat) box.expandByObject(mesh);
        // The blades of a fan sweep a circle and never touch all four sides of it at once.
        const least = kind === "ceiling-fan" ? 1 : 0.002;
        [box.min.x - mm(x), box.min.y - mm(low), box.min.z - mm(y), mm(x + w) - box.max.x, mm(y + h) - box.max.z].forEach(gap => {
          assert.ok(gap > 0 && gap < least, `${name}: bounds ${gap}`);
        });
      } finally { moved.dispose(); }
    }
  });

  test("overlapping furniture shares one material, so its coincident tops look the same", () => {
    // The island and the counter have one worktop height.
    const moved = load(applyEdit(willowPlan, { type: "moveItem", id: "item-6", x: 1450, y: 6600 }, 0));
    try {
      const island = itemMeshes(moved, "item-6"), counter = itemMeshes(moved, "item-5");
      const counterFaces = counter.flatMap(faces);
      assert.ok(island.flatMap(faces).some(face => counterFaces.some(other => coincide(face, other))));
      assert.equal(new Set([...island, ...counter].map(mesh => mesh.material)).size, 1);
    } finally { moved.dispose(); }
  });

  test("a quarter-turn uses rotated world extents in 3D",()=>{
    const rotated=applyEdit(willowPlan,{type:'rotateItem',id:'item-0'},0),model=load(rotated);
    try{
      const bounds=new Box3();
      for(const mesh of itemMeshes(model,'item-0'))bounds.expandByObject(mesh);
      const gaps=[bounds.min.x-0.35,bounds.min.z-0.55,2.35-bounds.max.x,2.15-bounds.max.z];
      assert.ok(gaps.every(gap=>gap>0&&gap<0.002),`within 2 mm of the turned footprint: ${gaps}`);
    }finally{model.dispose();}
  });

  test('a reversed door moves its open leaf to the other jamb and side',()=>{
    const doors=load(willowPlan);
    const leaf=(x:number,z:number)=>probe(doors,new Vector3(x,3,z),new Vector3(0,-1,0));
    try{
      assert.equal(leaf(2.6,3)?.id,'door-1');
      doors.update(applyEdit(willowPlan,{type:'setDoorSwing',id:'door-1',hinge:'max',swing:'positive'},0));
      assert.equal(leaf(2.6,3)?.kind,'floor');
      assert.equal(leaf(3.5,4)?.id,'door-1');
    }finally{doors.dispose();}
  });

  test("a ray passes through every door, passage and window from both sides", () => {
    assert.equal(willowPlan.openings.length, 11);
    for (const opening of willowPlan.openings) {
      const cut = view.cuts.get(opening.id);
      assert.ok(cut);
      const along = middle(willowPlan, cut, opening);
      const { sill } = openingSpan(opening.kind);
      const clear = opening.kind === "window" ? [sill + 20, 1500, HEIGHTS_MM.windowHead - 20] : [20, 1000, 2080];
      // Doors and passages are empty. A window holds its own glass and frame, and no wall.
      const expectOpen = (rays: ReturnType<typeof across>, label: string) => {
        if (opening.kind !== "window") return expectHits(model, rays, undefined, label);
        for (const ray of rays) {
          const met = through(model, ray);
          assert.ok(met.length > 0, `${label}: glazed`);
          assert.ok(met.every(piece => piece?.id === opening.id && (piece.kind === "glass" || piece.kind === "frame")), `${label}: ${JSON.stringify(met)}`);
        }
      };
      for (const height of clear) expectOpen(across(willowPlan, cut, opening, along, height), `${opening.id} at ${height}`);
      // Near each jamb, still inside the clear span.
      for (const edge of [along - opening.width / 2 + 20, along + opening.width / 2 - 20]) {
        expectOpen(across(willowPlan, cut, opening, edge, opening.kind === "window" ? 1500 : 1000), `${opening.id} jamb`);
      }
    }
  });

  test("rays below a window sill and above any head hit the solid strip of that opening", () => {
    for (const opening of willowPlan.openings) {
      const cut = view.cuts.get(opening.id);
      assert.ok(cut);
      const along = middle(willowPlan, cut, opening);
      const { sill, head } = openingSpan(opening.kind);
      for (const height of [head + 60, (head + HEIGHTS_MM.wall) / 2, HEIGHTS_MM.wall - 20]) {
        expectHits(model, across(willowPlan, cut, opening, along, height), { kind: "lintel", id: opening.id }, `${opening.id} lintel ${height}`);
      }
      if (opening.kind === "window") {
        for (const height of [100, sill / 2, sill - 20]) {
          expectHits(model, across(willowPlan, cut, opening, along, height), { kind: "sill", id: opening.id }, `${opening.id} sill ${height}`);
        }
      }
    }
  });

  test("rays beside each jamb hit the wall that owns that band", () => {
    for (const opening of willowPlan.openings) {
      const cut = view.cuts.get(opening.id);
      assert.ok(cut);
      const along = middle(willowPlan, cut, opening);
      const wall = hostOf(willowPlan, opening);
      const horizontal = wall.start.y === wall.end.y;
      // Casing covers the first 55 mm beside a door or passage.
      for (const beside of [along - opening.width / 2 - 80, along + opening.width / 2 + 80]) {
        const point = horizontal ? { x: beside, y: cut[1] + cut[3] / 2 } : { x: cut[0] + cut[2] / 2, y: beside };
        const owner = [...view.solids].find(([, boxes]) =>
          boxes.some(([x, y, w, d]) => point.x > x && point.x < x + w && point.y > y && point.y < y + d))?.[0];
        assert.ok(owner, `${opening.id} has solid wall beside its jamb`);
        expectHits(model, across(willowPlan, cut, opening, beside, 1000), { kind: "wall", id: owner }, `${opening.id} beside`);
      }
    }
  });

  test("vertical rays meet the sill top, threshold, head soffit and cut wall tops at fixed heights", () => {
    for (const opening of willowPlan.openings) {
      const cut = view.cuts.get(opening.id);
      assert.ok(cut);
      const { sill, head } = openingSpan(opening.kind);
      const center = (h: number) => new Vector3(mm(cut[0] + cut[2] / 2), mm(h), mm(cut[1] + cut[3] / 2));
      const from = (sill + head) / 2;
      const down = probe(model, center(from), new Vector3(0, -1, 0));
      assert.equal(down?.kind, sill > 0 ? "sill" : "threshold");
      assert.equal(down?.id, opening.id);
      assert.ok(Math.abs((down?.point.y ?? NaN) - mm(sill)) < EPSILON);
      const up = probe(model, center(from), new Vector3(0, 1, 0));
      // Doors and passages are lined 15 mm thick, right up against the lintel.
      const lined = opening.kind === "window" ? 0 : 15;
      assert.deepEqual([up?.kind, up?.id], [lined ? "frame" : "lintel", opening.id]);
      assert.ok(Math.abs((up?.point.y ?? NaN) - mm(head - lined)) < EPSILON);
      const lintel = probe(model, center(head - 5), new Vector3(0, 1, 0));
      assert.deepEqual([lintel?.kind, lintel?.id], ["lintel", opening.id]);
      assert.ok(Math.abs((lintel?.point.y ?? NaN) - mm(head)) < EPSILON);
      const above = probe(model, center(HEIGHTS_MM.wall + 1000), new Vector3(0, -1, 0));
      assert.deepEqual([above?.kind, above?.id], ["lintel", opening.id]);
      assert.ok(Math.abs((above?.point.y ?? NaN) - mm(HEIGHTS_MM.wall)) < EPSILON);
    }
    for (const [id, boxes] of view.solids) {
      for (const [x, y, w, d] of boxes) {
        const hit = probe(model, new Vector3(mm(x + w / 2), 4, mm(y + d / 2)), new Vector3(0, -1, 0));
        assert.deepEqual([hit?.kind, hit?.id], ["wall", id]);
        assert.ok(Math.abs((hit?.point.y ?? NaN) - mm(HEIGHTS_MM.wall)) < EPSILON);
      }
    }
  });

  test("each named room has a finished floor at its anchor", () => {
    // Rugs cover two of the anchors in the furnished home.
    const empty = load({ ...willowPlan, items: [] });
    for (const room of willowPlan.rooms) {
      const hit = probe(empty, new Vector3(mm(room.anchor.x), 4, mm(room.anchor.y)), new Vector3(0, -1, 0));
      assert.deepEqual([hit?.kind, hit?.id], ["floor", room.id]);
      assert.ok(Math.abs(hit?.point.y ?? NaN) < EPSILON);
    }
    // Outside the envelope there is nothing to stand on but the ground the view adds.
    assert.equal(probe(model, new Vector3(-1, 4, -1), new Vector3(0, -1, 0)), undefined);
  });

  test("a raised level lifts floors, sills and heads by its elevation", () => {
    const upper = load({ ...willowPlan, level: { id: "upper", elevation: 3000 } });
    const room = willowPlan.rooms[0];
    assert.ok(room);
    const floor = probe(upper, new Vector3(mm(room.anchor.x), 9, mm(room.anchor.y)), new Vector3(0, -1, 0));
    assert.ok(Math.abs((floor?.point.y ?? NaN) - 3) < EPSILON);
    const window = willowPlan.openings.find(o => o.id === "north-1");
    const cut = view.cuts.get("north-1");
    assert.ok(window && cut);
    expectHits(upper, across({ ...willowPlan, level: { id: "upper", elevation: 3000 } }, cut, window, middle(willowPlan, cut, window), 450), { kind: "sill", id: "north-1" }, "upper sill");
  });
});

describe("scene updates follow plan edits", () => {
  const northWindow = (plan: Plan, height: number) => {
    const opening = willowPlan.openings.find(o => o.id === "north-3");
    const cut = analyze(willowPlan).cuts.get("north-3");
    assert.ok(opening && cut);
    return across(plan, cut, opening, middle(plan, cut, opening), height);
  };

  test("deleting and recreating a window closes and reopens its sightline", () => {
    const model = load(willowPlan);
    expectHits(model, northWindow(willowPlan, 1500), { kind: "glass", id: "north-3" }, "before delete");
    const closed = applyEdit(willowPlan, { type: "deleteOpening", id: "north-3" }, 0);
    assert.equal(model.update(closed), true);
    assert.equal(model.building?.revision, 1);
    expectHits(model, northWindow(closed, 1500), { kind: "wall", id: "north" }, "after delete");
    const original = willowPlan.openings.find(o => o.id === "north-3");
    assert.ok(original);
    const reopened = applyEdit(closed, { type: "createOpening", opening: original }, 1);
    model.update(reopened);
    expectHits(model, northWindow(reopened, 1500), { kind: "glass", id: "north-3" }, "after recreate");
    expectHits(model, northWindow(reopened, 450), { kind: "sill", id: "north-3" }, "recreated sill");
  });

  test("a moved partition carries its solid and leaves floor where it stood", () => {
    const model = load(willowPlan);
    const top = (x: number) => probe(model, new Vector3(mm(x), 4, 1.5), new Vector3(0, -1, 0));
    assert.deepEqual([top(3850)?.kind, top(3850)?.id], ["wall", "partition"]);
    assert.deepEqual([top(4050)?.kind, top(4050)?.id], ["floor", "bedroom-2"]);
    model.update(applyEdit(willowPlan, { type: "moveWall", id: "partition", delta: 200 }, 0));
    assert.deepEqual([top(3850)?.kind, top(3850)?.id], ["floor", "bedroom-1"]);
    assert.deepEqual([top(4050)?.kind, top(4050)?.id], ["wall", "partition"]);
  });

  test("a rejected plan keeps the previous meshes and an unchanged plan rebuilds nothing", () => {
    const model = load(willowPlan);
    const before = model.building;
    assert.equal(model.update(willowPlan), false);
    assert.equal(model.building, before);
    const broken: Plan = { ...willowPlan, revision: 1, openings: [...willowPlan.openings, { id: "stray", host: "missing", kind: "window", offset: 0, width: 900 }] };
    assert.throws(() => model.update(broken), /Missing host for stray/);
    assert.equal(model.building, before);
    assert.equal(model.root.children.length, 1);
    expectHits(model, northWindow(willowPlan, 1500), { kind: "glass", id: "north-3" }, "after rejected update");
  });

  test("replacing a revision disposes what it no longer draws, once, and detaches its group", () => {
    const model = load(willowPlan), old = model.building;
    assert.ok(old);
    const disposed = new Map<BufferGeometry | Material, number>(), track = () => model.root.traverse(child => {
      if (!(child instanceof Mesh)) return;
      for (const resource of [child.geometry, child.material] as (BufferGeometry | Material)[]) {
        if (disposed.has(resource)) continue;
        disposed.set(resource, 0);
        resource.addEventListener("dispose", () => disposed.set(resource, (disposed.get(resource) ?? 0) + 1));
      }
    });
    const times = (resources: readonly (BufferGeometry | Material | undefined)[]) => [...new Set(resources.map(resource => resource && disposed.get(resource)))];
    const geometry = (id: string) => itemMeshes(model, id).map(mesh => mesh.geometry);
    track();
    const walls = old.group.children.filter(child => child instanceof Mesh).map(mesh => mesh.geometry as BufferGeometry);
    const materials = [...disposed.keys()].filter(resource => "isMaterial" in resource);
    const [keptFurniture] = itemMeshes(model, "item-0"), staleWall = old.group.children.find(child => child instanceof Mesh), sofa = geometry("item-8"), table = geometry("item-7");
    assert.ok(keptFurniture && staleWall && walls.length === 11 && materials.length > 3);

    model.update(applyEdit(willowPlan, { type: "moveWall", id: "partition", delta: 100 }, 0));
    track();
    // Walls are new. Items of the same kind and size keep their geometry, which now belongs to the new revision.
    assert.deepEqual([times(walls), times(sofa), times(materials)], [[1], [0], [0]]);
    assert.deepEqual(geometry("item-8"), sofa);
    assert.equal(old.group.parent, null);
    assert.equal(model.root.children.length, 1);
    assert.equal(model.root.children[0]?.userData.revision, 1);
    // An item that did not change moves to the new revision. The walls of the old one belong to nothing.
    assert.equal(itemMeshes(model, "item-0")[0], keptFurniture);
    assert.deepEqual(model.pick({ object: keptFurniture, faceIndex: null }), { kind: "furniture", id: "item-0" });
    assert.equal(model.pick({ object: staleWall, faceIndex: 0 }), undefined);
    old.dispose();
    assert.deepEqual([times(walls), times(sofa)], [[1], [0]]);

    const foreignModel = load(willowPlan);
    const [foreignFurniture] = itemMeshes(foreignModel, "item-0");
    assert.ok(foreignFurniture);
    assert.equal(model.pick({ object: foreignFurniture, faceIndex: null }), undefined);
    foreignModel.dispose();

    // A new size replaces that item's geometry only.
    const [staleFurniture] = itemMeshes(model, "item-8");
    assert.ok(staleFurniture);
    model.update({ ...willowPlan, revision: 2, items: willowPlan.items.map(item => item.id === "item-8" ? { ...item, footprint: [8190, 6500, 2000, 900] } : item) });
    track();
    assert.deepEqual([times(sofa), times(table)], [[1], [0]]);
    assert.equal(model.pick({ object: staleFurniture, faceIndex: null }), undefined);
    model.dispose();
    assert.deepEqual([...new Set(disposed.values())], [1]);
  });
});

describe("mounting without a usable GPU", () => {
  function fakeContainer(getContext: () => unknown) {
    const appended: unknown[] = [];
    const canvas = { getContext };
    const container = {
      ownerDocument: { createElement: () => canvas, defaultView: {} },
      append: (...nodes: unknown[]) => appended.push(...nodes),
    };
    return { container: container as unknown as HTMLElement, appended };
  }

  test("a missing WebGL 2 context throws a recoverable explanation and leaves the container empty", () => {
    const { container, appended } = fakeContainer(() => null);
    assert.throws(() => mountScene(container, willowPlan), (error: unknown) => {
      assert.ok(error instanceof SceneUnavailableError);
      assert.equal(error.reason, "webgl2");
      assert.match(error.message, /needs WebGL 2/);
      assert.match(error.message, /hardware acceleration/);
      assert.match(error.message, /plan view still works/);
      return true;
    });
    assert.equal(appended.length, 0);
  });

  test("a blocked context request keeps its cause", () => {
    const blocked = new Error("blocked by policy");
    const { container } = fakeContainer(() => { throw blocked; });
    assert.throws(() => mountScene(container, willowPlan), (error: unknown) =>
      error instanceof SceneUnavailableError && error.cause === blocked);
  });

  test("an invalid plan raises the engine error and releases the context", () => {
    let released = 0;
    const gl = { getExtension: (name: string) => name === "WEBGL_lose_context" ? { loseContext: () => released++ } : null };
    const { container, appended } = fakeContainer(() => gl);
    const broken: Plan = { ...willowPlan, openings: [{ id: "stray", host: "missing", kind: "door", offset: 0, width: 900 }] };
    assert.throws(() => mountScene(container, broken), (error: unknown) =>
      !(error instanceof SceneUnavailableError) && /Missing host for stray/.test(String(error)));
    assert.equal(released, 1);
    assert.equal(appended.length, 0);
  });
});
