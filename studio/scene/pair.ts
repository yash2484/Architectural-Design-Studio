import { Box3, Group, type Material, Mesh, NeutralToneMapping, PerspectiveCamera, Scene, Sphere, Vector3, VSMShadowMap, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Plan } from "../../packages/plan/model.ts";
import { BuildingModel, HEIGHTS_MM } from "./building.ts";
import { Cutaway } from "./cutaway.ts";
import { skyLight } from "./daylight.ts";
import { BACKGROUND, GROUND_LINE } from "./finishes.ts";
import { frameEveryTurn } from "./framing.ts";
import { Ground, groundReach } from "./ground.ts";
import { FOV, LOOKS, MAX_PIXEL_RATIO, NO_RENDERER, SceneUnavailableError, webgl2 } from "./index.ts";
import { BLUE, Marks, type Shape, shapeOf } from "./marks.ts";
import { aimSun, sunlight } from "./sun.ts";

export interface PairHandle {
  /** Shows other homes. `together` says that both stand on the same spot, so that what did not change is at the same place in both pictures. */
  show(plans: readonly [Plan, Plan], together: boolean): void;
  /** Shows all of both homes from where the 3D view looks at first. */
  fit(): void;
  /** Outlines these elements in the first and in the second home and brings them into view, or none. */
  choose(ids: readonly [readonly string[], readonly string[]]): void;
  /** Gives the graphics memory back. Later calls do nothing. */
  dispose(): void;
}

const GRAPHITE = 0x3a3b3c;
/** How much closer or further away one press of a key goes, and how far the camera comes up to what was chosen. */
const KEY_ZOOM = 1.2, CLOSEST_M = 6;

/** One home in a scene of its own, since the sun and the ground belong to a home. */
class Home {
  readonly scene = new Scene();
  readonly model: BuildingModel;
  readonly marks: Marks;
  readonly ground = new Ground(GROUND_LINE);
  readonly sun = sunlight();
  readonly sphere = new Sphere(new Vector3(), 5);
  /** From the camera that somebody moves to the one that looks at this home. */
  readonly offset = new Vector3();
  /** Its shadows are drawn again with the next picture. */
  stale = true;
  ids: readonly string[] = [];

  constructor(color: number, lender?: BuildingModel) {
    this.model = new BuildingModel(lender);
    this.marks = new Marks(color);
    this.scene.background = BACKGROUND;
    const outside = new Group();
    outside.add(...this.model.furnishings.meshes, this.model.shell.group, this.ground.mesh, skyLight(0.92), this.sun, this.sun.target);
    this.scene.add(this.model.root, outside, this.marks.group);
  }

  /** An empty plan still has a piece of ground to look at. */
  get bounds(): Box3 {
    const bounds = this.model.building?.bounds;
    return bounds && !bounds.isEmpty() ? bounds : new Box3(new Vector3(-5, 0, -5), new Vector3(5, 3, 5));
  }
  show(plan: Plan) {
    this.model.update(plan);
    this.ids = [];
    this.bounds.getBoundingSphere(this.sphere);
    this.sphere.radius = Math.max(this.sphere.radius, 1);
    this.ground.place(this.sphere, this.bounds.min.y);
    aimSun(this.sun, this.sphere, this.model.building?.bounds);
    this.stale = true;
  }
  /** Everything that is chosen as one shape. It is made again when walls come down, because an outline follows its wall. */
  mark() {
    const { building } = this.model, shapes = building ? this.ids.flatMap(id => shapeOf(building, id) ?? []) : [];
    const placed = (values: readonly number[], at: Shape["at"]) => values.map((value, i) => value + (at[i % 3] ?? 0));
    const lines = shapes.flatMap(({ lines, at }) => placed(lines, at)), faces = shapes.flatMap(({ faces, at }) => placed(faces, at));
    this.marks.choose(building, { ghost: shapes.length ? { key: "", lines, faces, at: [0, 0, 0] } : undefined });
    return new Box3().setFromArray(lines);
  }
  dispose() {
    this.model.dispose();
    this.marks.dispose();
    this.ground.dispose();
    this.sun.shadow.dispose();
  }
}

/**
 * Draws two homes next to each other on one canvas in `stage`, each where its pane is, with one camera for both. One
 * renderer means one graphics context, and the shaders and surface patterns exist once. Frames render only after a change.
 * `lost` is called when the graphics context is gone, after everything was given back.
 */
export function mountPair(stage: HTMLElement, panes: readonly [HTMLElement, HTMLElement], plans: readonly [Plan, Plan], together: boolean, lost: () => void): PairHandle {
  const { view, lowered } = LOOKS.open, win = window, canvas = document.createElement("canvas"), gl = webgl2(canvas);
  const first = new Home(GRAPHITE), homes = [first, new Home(BLUE, first.model)] as const;
  /** The home that lends its surfaces goes last. */
  const clear = () => { for (const home of homes.toReversed()) home.dispose(); };
  let renderer: WebGLRenderer;
  try {
    homes.forEach((home, i) => { home.show(plans[i] as Plan); });
    renderer = new WebGLRenderer({ canvas, context: gl, antialias: true });
  } catch (error) {
    clear();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    throw new SceneUnavailableError("renderer", NO_RENDERER, error);
  }
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setScissorTest(true);

  const camera = new PerspectiveCamera(FOV, 1, 0.05, 500), eye = camera.clone(), controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.screenSpacePanning = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minDistance = 0.5;
  controls.listenToKeyEvents(canvas);
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Both homes in 3D. Drag to turn them together, right-drag or use the arrow keys to move them, scroll or press plus and minus to zoom.");
  canvas.dataset.sceneState = "ready";

  const still = win.matchMedia("(prefers-reduced-motion: reduce)"), cutaway = new Cutaway(HEIGHTS_MM.wall, lowered), towards = new Vector3();
  let frame = 0, finishing = 0, started = false, disposed = false, shared = together;
  const request = () => { if (!frame && !disposed) frame = win.requestAnimationFrame(render); };
  const lowerWalls = (instant: boolean) => {
    towards.subVectors(camera.position, controls.target).normalize();
    // The camera looks the same way at both, so the same sides are down.
    if (cutaway.look(towards, win.performance.now(), instant)) for (const home of homes) {
      home.model.lower(cutaway.heights);
      home.mark();
      home.stale = true;
    }
    if (cutaway.moving) request();
  };
  /** Patterns that are still missing come one between two frames, as in the view of one home. */
  const finish = () => {
    if (first.model.refine()) finishing = win.requestAnimationFrame(finish);
    else if (finishing) { finishing = 0; request(); }
  };
  /** Starts all shaders together. Drawn one by one, each would wait for the one before it. */
  const start = () => {
    started = true;
    for (const { scene } of homes) {
      const materials = new Map<Material, Mesh>();
      scene.traverseVisible(object => { if (object instanceof Mesh && !materials.has(object.material)) materials.set(object.material, object); });
      for (const mesh of materials.values()) renderer.compile(mesh, camera, scene);
    }
  };
  const render = () => {
    frame = 0;
    if (disposed) return;
    controls.enableDamping = !still.matches;
    controls.update();
    lowerWalls(still.matches);
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(0.02, Math.min(0.5, distance / 40));
    camera.far = Math.max(...homes.map(({ sphere, offset }) => camera.position.distanceTo(towards.subVectors(sphere.center, offset)) + groundReach(sphere.radius)));
    camera.updateProjectionMatrix();
    if (!started) start();
    const around = canvas.getBoundingClientRect();
    homes.forEach((home, i) => {
      const { left, bottom, width, height } = (panes[i] as HTMLElement).getBoundingClientRect();
      if (!width || !height) return;
      // WebGL counts from the lower edge.
      const box = [left - around.left, around.bottom - bottom, width, height] as const;
      renderer.setViewport(...box);
      renderer.setScissor(...box);
      eye.copy(camera);
      eye.position.add(home.offset);
      renderer.shadowMap.needsUpdate = home.stale;
      home.stale = false;
      renderer.render(home.scene, eye);
    });
    if (!finishing) finish();
  };

  /** Where both homes stand for the one camera: on the same spot, or each with its middle there. */
  const stand = () => {
    const both = shared ? homes[0].bounds.clone().union(homes[1].bounds) : undefined, centre = (both ?? homes[0].bounds).getCenter(new Vector3());
    for (const home of homes) home.offset.copy(both ? new Vector3() : home.bounds.getCenter(new Vector3()).sub(centre));
    const sizes = (both ? [both] : homes.map(({ bounds }) => bounds)).map(box => box.getSize(new Vector3()));
    return { centre, radius: Math.max(...sizes.map(({ x, z }) => Math.hypot(x, z) / 2)), rise: Math.max(...sizes.map(({ y }) => y / 2)) };
  };
  const tanV = Math.tan((FOV * Math.PI) / 360);
  let shift = 0, size = "";
  const aside = () => {
    const { clientWidth: width, clientHeight: height } = panes[0];
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, 0, shift / tanV * height / 2, width, height);
    for (const { marks } of homes) marks.size.set(width, height);
  };
  const fit = () => {
    if (disposed) return;
    aside();
    const { centre, radius, rise } = stand(), framing = frameEveryTurn({ radius, rise }, Math.acos(view.y), { across: tanV * camera.aspect, up: tanV }), distance = framing.distance * 1.01;
    shift = framing.shift;
    aside();
    // Without damping an update uses up what is left of a drag.
    controls.enableDamping = false;
    controls.update();
    controls.target.copy(centre);
    controls.cursor.copy(centre);
    controls.maxTargetRadius = Math.max(radius, 1);
    camera.position.copy(centre).addScaledVector(view, distance);
    controls.maxDistance = distance * 3;
    controls.update();
    lowerWalls(true);
    request();
  };
  const resize = () => {
    const width = stage.clientWidth, height = stage.clientHeight, ratio = Math.min(win.devicePixelRatio || 1, MAX_PIXEL_RATIO), key = `${width}x${height}@${ratio} ${panes[0].clientWidth}x${panes[0].clientHeight}`;
    if (disposed || !width || !height || key === size) return;
    size = key;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    aside();
    // A new size empties the canvas.
    if (frame) win.cancelAnimationFrame(frame);
    render();
  };
  const observer = new win.ResizeObserver(resize);
  const keys = (event: KeyboardEvent) => {
    const closer = event.key === "+" || event.key === "=", back = event.key === "-";
    if (!closer && !back || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const offset = camera.position.clone().sub(controls.target);
    camera.position.copy(controls.target).add(offset.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, offset.length() * (closer ? 1 / KEY_ZOOM : KEY_ZOOM)))));
    request();
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    win.cancelAnimationFrame(frame);
    win.cancelAnimationFrame(finishing);
    observer.disconnect();
    win.removeEventListener("resize", resize);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("keydown", keys);
    controls.removeEventListener("change", request);
    controls.stopListenToKeyEvents();
    controls.dispose();
    clear();
    renderer.dispose();
    if (!gl.isContextLost()) renderer.forceContextLoss();
    canvas.remove();
  };
  const onLost = () => { dispose(); lost(); };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("keydown", keys);
  controls.addEventListener("change", request);
  win.addEventListener("resize", resize);
  stage.prepend(canvas);
  fit();
  resize();
  observer.observe(stage);

  return {
    show(next, sameSpot) {
      if (disposed) return;
      shared = sameSpot;
      homes.forEach((home, i) => {
        home.show(next[i] as Plan);
        home.mark();
      });
      fit();
    },
    fit,
    choose(ids) {
      if (disposed) return;
      const box = new Box3();
      homes.forEach((home, i) => {
        home.ids = ids[i] ?? [];
        const marked = home.mark();
        if (!marked.isEmpty()) box.union(marked.translate(home.offset.clone().negate()));
      });
      request();
      if (box.isEmpty()) return;
      camera.updateMatrixWorld();
      const corners = [box.min, box.max].flatMap(({ x }) => [box.min, box.max].flatMap(({ y }) => [box.min, box.max].map(({ z }) => new Vector3(x, y, z).project(camera))));
      // Nobody wants the picture to jump to what they already see.
      if (corners.every(({ x, y, z }) => Math.abs(x) < 0.92 && Math.abs(y) < 0.92 && z < 1)) return;
      const away = camera.position.clone().sub(controls.target), reach = box.getSize(new Vector3()).length() / 2;
      const wanted = Math.max(CLOSEST_M, reach * 1.15 / Math.sin(Math.atan(tanV * Math.min(1, camera.aspect))));
      controls.target.copy(box.getCenter(new Vector3()));
      camera.position.copy(controls.target).add(away.setLength(Math.min(controls.maxDistance, Math.max(wanted, Math.min(away.length(), wanted * 2)))));
    },
    dispose,
  };
}
