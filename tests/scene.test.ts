import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3, type BufferGeometry, type Material } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze, applyEdit } from "../packages/plan/engine.ts";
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
    const axis = normal.findIndex(value => Math.abs(value) > 0.999);
    return { index: triangle, axis, sign: Math.sign(normal[axis] ?? 0), box: new Box3().setFromPoints([a, b, c]) };
  });
}

/** Faces fight for depth when they look the same way in one plane and overlap by a positive area. */
function coincide(a: Face, b: Face) {
  if (a.axis < 0 || a.axis !== b.axis || a.sign !== b.sign) return false;
  const low = a.box.min.clone().max(b.box.min).toArray(), high = a.box.max.clone().min(b.box.max).toArray();
  return low.every((value, i) => i === a.axis ? Math.abs(high[i] as number - value) < EPSILON : high[i] as number - value > EPSILON);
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
    // Wall bands batch by surface, while each editable furniture object keeps its own identity.
    assert.deepEqual(model.root.children[0]?.children.slice(-3).map(m => m.name), ["plaster", "cut", "floor"]);
    assert.equal(model.root.children[0]?.children.filter(m=>m.userData.kind==='furniture').length,willowPlan.items.length);
  });

  test('the sofa crossing the south window gets the same warning material as a solid wall overlap',()=>{
    const moved=applyEdit(willowPlan,{type:'moveItem',id:'item-8',x:8190,y:7000},0);
    const scene=load(applyEdit(moved,{type:'moveItem',id:'item-0',x:-50,y:350},1));
    try{
      const material=(id:string)=>{
        const mesh=scene.building?.group.children.find(child=>child.userData.id===id);
        assert.ok(mesh instanceof Mesh);return mesh.material;
      };
      assert.notEqual(material('item-0'),material('item-1'));
      assert.equal(material('item-8'),material('item-0'));
    }finally{scene.dispose();}
  });

  test("furniture faces that coincide with the building win the depth test without moving", () => {
    for (const { label, footprint, expected } of [
      { label: "halfway into the south sill", footprint: [8190, 7000, 2180, 900], expected: ["sill:y"] },
      { label: "0.5 mm into the sill", footprint: [8190, 6700.5, 2180, 900], expected: ["sill:y"] },
      { label: "flush with the outer sill face", footprint: [8190, 6900, 2180, 900], expected: ["sill:y", "sill:z"] },
      { label: "flush with the outer wall face", footprint: [-200, 1000, 900, 900], expected: ["wall:x"] },
      { label: "touching the sill", footprint: [8190, 6700, 2180, 900], expected: [] },
      { label: "on the open floor", footprint: [2000, 6000, 800, 800], expected: [] },
    ] as const) {
      const moved = load({ ...willowPlan, items: [{ id: "seat", footprint }] });
      try {
        const building = moved.building;
        assert.ok(building);
        const seat = building.group.children.find(child => child.userData.id === "seat");
        assert.ok(seat instanceof Mesh);
        const shared = new Set<string>();
        for (const mesh of building.group.children) {
          if (!(mesh instanceof Mesh) || mesh === seat) continue;
          for (const face of faces(mesh)) {
            if (!faces(seat).some(other => coincide(face, other))) continue;
            const piece = building.pick({ object: mesh, faceIndex: face.index });
            shared.add(`${piece?.kind}:${"xyz"[face.axis]}`);
            const front = seat.material, back = mesh.material;
            assert.ok(front instanceof MeshStandardMaterial && back instanceof MeshStandardMaterial);
            assert.ok(front.polygonOffset && front.polygonOffsetFactor < 0 && front.polygonOffsetUnits < 0, `${label}: furniture is drawn in front`);
            assert.ok(!back.polygonOffset, `${label}: the building keeps its depth`);
          }
        }
        assert.deepEqual([...shared].sort(), expected, label);
        const box = new Box3().setFromObject(seat), [x, y, w, h] = footprint;
        [x, 0, y, x + w, 900, y + h].forEach((value, i) => {
          assert.ok(Math.abs([...box.min.toArray(), ...box.max.toArray()][i] as number - mm(value)) < EPSILON, `${label}: bounds`);
        });
      } finally { moved.dispose(); }
    }
  });

  test("overlapping furniture shares one material, so its coincident tops look the same", () => {
    const moved = load(applyEdit(willowPlan, { type: "moveItem", id: "item-9", x: 8930, y: 6000 }, 0));
    try {
      const mesh = (id: string) => moved.building?.group.children.find(child => child.userData.id === id);
      const sofa = mesh("item-8"), table = mesh("item-9");
      assert.ok(sofa instanceof Mesh && table instanceof Mesh);
      assert.ok(faces(sofa).some(face => faces(table).some(other => coincide(face, other))));
      assert.equal(sofa.material, table.material);
    } finally { moved.dispose(); }
  });

  test("a quarter-turn uses rotated world extents in 3D",()=>{
    const rotated=applyEdit(willowPlan,{type:'rotateItem',id:'item-0'},0),model=load(rotated);
    try{
      const mesh=model.building?.group.children.find(child=>child instanceof Mesh&&child.userData.id==='item-0');
      assert.ok(mesh instanceof Mesh);
      const bounds=new Box3().setFromObject(mesh);
      assert.deepEqual([bounds.min.x,bounds.min.z,bounds.max.x,bounds.max.z].map(value=>Math.round(value*1000)),[350,550,2350,2150]);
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
      for (const height of clear) {
        expectHits(model, across(willowPlan, cut, opening, along, height), undefined, `${opening.id} at ${height}`);
      }
      // Near each jamb, still inside the clear span.
      for (const edge of [along - opening.width / 2 + 20, along + opening.width / 2 - 20]) {
        expectHits(model, across(willowPlan, cut, opening, edge, opening.kind === "window" ? 1500 : 1000), undefined, `${opening.id} jamb`);
      }
    }
  });

  test("rays below a window sill and above any head hit the solid strip of that opening", () => {
    for (const opening of willowPlan.openings) {
      const cut = view.cuts.get(opening.id);
      assert.ok(cut);
      const along = middle(willowPlan, cut, opening);
      const { sill, head } = openingSpan(opening.kind);
      for (const height of [head + 20, (head + HEIGHTS_MM.wall) / 2, HEIGHTS_MM.wall - 20]) {
        expectHits(model, across(willowPlan, cut, opening, along, height), { kind: "lintel", id: opening.id }, `${opening.id} lintel ${height}`);
      }
      if (opening.kind === "window") {
        for (const height of [20, sill / 2, sill - 20]) {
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
      for (const beside of [along - opening.width / 2 - 30, along + opening.width / 2 + 30]) {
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
      assert.deepEqual([up?.kind, up?.id], ["lintel", opening.id]);
      assert.ok(Math.abs((up?.point.y ?? NaN) - mm(head)) < EPSILON);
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
    for (const room of willowPlan.rooms) {
      const hit = probe(model, new Vector3(mm(room.anchor.x), 4, mm(room.anchor.y)), new Vector3(0, -1, 0));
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
    expectHits(model, northWindow(willowPlan, 1500), undefined, "before delete");
    const closed = applyEdit(willowPlan, { type: "deleteOpening", id: "north-3" }, 0);
    assert.equal(model.update(closed), true);
    assert.equal(model.building?.revision, 1);
    expectHits(model, northWindow(closed, 1500), { kind: "wall", id: "north" }, "after delete");
    const original = willowPlan.openings.find(o => o.id === "north-3");
    assert.ok(original);
    const reopened = applyEdit(closed, { type: "createOpening", opening: original }, 1);
    model.update(reopened);
    expectHits(model, northWindow(reopened, 1500), undefined, "after recreate");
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
    expectHits(model, northWindow(willowPlan, 1500), undefined, "after rejected update");
  });

  test("replacing a revision disposes the old geometry and detaches its group", () => {
    const model = load(willowPlan);
    const old = model.building;
    assert.ok(old);
    const resources = new Map<BufferGeometry | Material, number>();
    for (const child of old.group.children) {
      if (!(child instanceof Mesh)) continue;
      resources.set(child.geometry, 0);
      if (child.userData.kind === "furniture") {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) resources.set(material, 0);
      }
    }
    assert.ok(resources.size > 0);
    for (const resource of resources.keys()) {
      resource.addEventListener("dispose", () => resources.set(resource, (resources.get(resource) ?? 0) + 1));
    }
    const staleFurniture = old.group.children.find(child => child instanceof Mesh && child.userData.kind === "furniture");
    assert.ok(staleFurniture instanceof Mesh);

    model.update(applyEdit(willowPlan, { type: "moveWall", id: "partition", delta: 100 }, 0));
    assert.deepEqual([...resources.values()], [...resources.keys()].map(() => 1));
    assert.equal(old.group.parent, null);
    assert.equal(model.root.children.length, 1);
    assert.equal(model.root.children[0]?.userData.revision, 1);
    assert.equal(model.pick({ object: staleFurniture, faceIndex: null }), undefined);

    const foreignModel = load(willowPlan);
    const foreignFurniture = foreignModel.building?.group.children.find(
      child => child instanceof Mesh && child.userData.kind === "furniture",
    );
    assert.ok(foreignFurniture instanceof Mesh);
    assert.equal(model.pick({ object: foreignFurniture, faceIndex: null }), undefined);
    foreignModel.dispose();

    old.dispose();
    assert.deepEqual([...resources.values()], [...resources.keys()].map(() => 1));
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
