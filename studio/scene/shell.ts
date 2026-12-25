import { BufferAttribute, BufferGeometry, Group, type Material, Mesh } from "three";

type Source = Mesh<BufferGeometry, Material>;

/** Meshes on the same vertices, drawn from buffers that stay on the graphics card when the building changes. */
class Batch {
  readonly #meshes = new Map<string, Mesh>();
  #attributes = new Map<string, BufferAttribute>();
  #index = new BufferAttribute(new Uint32Array(0), 1);
  readonly #group: Group;
  /** What was copied last. Lowered walls move vertices in place, which counts up the version. */
  #copied: readonly (readonly [geometry: BufferGeometry, version: number])[] = [];

  constructor(group: Group) { this.#group = group; }

  mesh(name: string): Mesh {
    let mesh = this.#meshes.get(name);
    if (!mesh) {
      mesh = new Mesh(new BufferGeometry());
      mesh.name = name;
      mesh.visible = mesh.matrixAutoUpdate = false;
      mesh.raycast = () => {};
      this.#meshes.set(name, mesh);
      this.#group.add(mesh);
    }
    return mesh;
  }

  /** Draws these meshes, which share their vertices, and no others. */
  show(sources: readonly Source[]) {
    const copied = sources.map(({ geometry }) => [geometry, (geometry.getAttribute("position") as BufferAttribute).version] as const);
    // Furniture that moves leaves the walls as they are.
    if (copied.length === this.#copied.length && copied.every(([geometry, version], i) => this.#copied[i]?.[0] === geometry && this.#copied[i]?.[1] === version)) return;
    this.#copied = copied;
    const [first] = sources, length = sources.reduce((sum, { geometry }) => sum + (geometry.getIndex()?.count ?? 0), 0);
    for (const mesh of this.#meshes.values()) mesh.visible = false;
    if (!first) return;
    const vertices = Object.entries(first.geometry.attributes) as [string, BufferAttribute][];
    if (length > this.#index.count || vertices.some(([name, { count }]) => count > (this.#attributes.get(name)?.count ?? 0))) {
      // Some room to spare, so that a few more vertices do not need new buffers at once.
      const room = (count: number) => Math.ceil(count * 1.25);
      this.dispose();
      this.#attributes = new Map(vertices.map(([name, { count, itemSize }]) => [name, new BufferAttribute(new Float32Array(room(count) * itemSize), itemSize)]));
      this.#index = new BufferAttribute(new Uint32Array(room(length)), 1);
    }
    /** A plain copy takes less time than a search for what differs. */
    const copy = (to: BufferAttribute, values: BufferAttribute["array"], start = 0) => {
      to.array.set(values, start);
      to.addUpdateRange(start, values.length);
      to.needsUpdate = true;
    };
    for (const [name, { array }] of vertices) copy(this.#attributes.get(name) as BufferAttribute, array);
    let start = 0;
    for (const { name, geometry, material, castShadow, receiveShadow } of sources) {
      const mesh = this.mesh(name), drawn = mesh.geometry, index = geometry.getIndex() as BufferAttribute;
      if (drawn.getIndex() !== this.#index) {
        for (const [key, attribute] of this.#attributes) drawn.setAttribute(key, attribute);
        drawn.setIndex(this.#index);
      }
      copy(this.#index, index.array, start);
      drawn.setDrawRange(start, index.count);
      start += index.count;
      // The renderer sorts and skips meshes by these.
      drawn.boundingBox = geometry.boundingBox;
      drawn.boundingSphere = geometry.boundingSphere;
      Object.assign(mesh, { material, castShadow, receiveShadow, visible: true });
    }
  }

  /** Frees the buffers. Whatever is shown next goes up again. */
  dispose() { for (const { geometry } of this.#meshes.values()) geometry.dispose(); }
}

/**
 * Draws the walls, floors and openings of a building. The building has its own meshes for each revision, which rays meet.
 * Making and freeing their buffers on the graphics card for every step of a moving wall costs more than the shadows, so
 * here they are copied into buffers that stay.
 */
export class Shell {
  /** Add it to the scene next to the building. */
  readonly group = new Group();
  readonly #batches = new Map<string, Batch>();

  constructor() {
    // See-through surfaces at one distance blend in the order they were made, whatever the first plan has.
    for (const name of ["glazing", "ground", "contact"]) this.#batch(name).mesh(name);
  }

  #batch(name: string): Batch {
    let batch = this.#batches.get(name);
    if (!batch) {
      batch = new Batch(this.group);
      this.#batches.set(name, batch);
    }
    return batch;
  }

  /** Draws these meshes and nothing else, each list from its own buffers. The meshes of one list share their vertices. */
  show(lists: ReadonlyMap<string, readonly Source[]>) {
    for (const [name, batch] of this.#batches) if (!lists.has(name)) batch.show([]);
    for (const [name, sources] of lists) this.#batch(name).show(sources);
  }

  dispose() { for (const batch of this.#batches.values()) batch.dispose(); }
}
