import {
  Box3,
  DirectionalLight,
  Group,
  type Material,
  MOUSE,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Sphere,
  TOUCH,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { analyze } from "../../packages/plan/engine.ts";
import type { Plan, Point } from "../../packages/plan/model.ts";
import { walkable } from "../../packages/plan/walk.ts";
import { type Step, screenStep } from "./aim.ts";
import { BuildingModel, FULL, HEIGHTS_MM, type View } from "./building.ts";
import { Cutaway } from "./cutaway.ts";
import { skyLight } from "./daylight.ts";
import { BACKGROUND, GROUND_LINE } from "./finishes.ts";
import { frameEveryTurn } from "./framing.ts";
import { Ground, groundReach } from "./ground.ts";
import { mountHands, type SceneApp } from "./hands.ts";
import { Inside } from "./inside.ts";
import { ghostShape, type Marked, Marks } from "./marks.ts";
import { Walk, type WalkApp } from "./walk.ts";

export { HEIGHTS_MM } from "./building.ts";
export type { SceneApp, Target } from "./hands.ts";
export type { SwitchAt, WalkApp } from "./walk.ts";

export interface SceneHandle {
  /** Replaces the meshes with another revision. The camera keeps its pose. Throws on an invalid plan. `view` is what the engine made of the plan, if that is known already. */
  update(plan: Plan, view?: View): void;
  /** Releases the GPU context and removes the canvas. Later calls do nothing. */
  dispose(): void;
  /** Frames the whole level from the default oblique viewpoint, so that it stays in the picture at every turn. */
  fit(): void;
  /** Marks a plan element as selected, or none. `steers` says that the arrow keys act on it and no longer move the camera. */
  select(id: string, steers: boolean): void;
  /** Marks an element quietly, as if the pointer were over it. */
  point(id: string | undefined): void;
  /** A drag slides the view when `on`, and turns it otherwise. */
  pan(on: boolean): void;
  /** The plan direction an arrow key points to on screen. */
  direction(key: string): Step | undefined;
  /** Ends a drag in the picture without telling the app. */
  release(): void;
  /** Stands someone in the home at eye level, in or beside the selected element. Like `leave`, it draws at once in the size that the container has now. Returns `instead` when that has no room and the walk starts elsewhere, and nothing when nobody can stand anywhere. */
  walk(selected: string, app: WalkApp): "here" | "instead" | undefined;
  /** Stands in a room at once during a walk, or outside the front door for `""`. Returns false when it has no place to stand. */
  goTo(room: string): boolean;
  /** Stands at a point of the plan at once during a walk, or at the nearest free spot. Returns false for a point outside the home. */
  standAt(p: Point): boolean;
  /** Walks as far as a stick is pushed forward and to the right, at most 1 each. Zeros stop. */
  push(forward: number, right: number): void;
  /** Shows walks in the evening, with all lamps on, or by day. It can be chosen before a walk as well. */
  evening(on: boolean): void;
  /** Presses a switch or a fan control, also outside a walk. `module` is its place in `modules` of the plate. Returns whether what it runs is on now, or nothing where there is no such switch. */
  press(plate: string, module: number): boolean | undefined;
  /** Turns these lamps on or off together, as somebody would with their switches. */
  turn(lamps: readonly string[], on: boolean): void;
  /** Whether what a switch runs is on. A switch that runs nothing to see tells its own position. */
  switchedOn(plate: string, module: number): boolean | undefined;
  /** The lamps and ceiling fans of the plan that are off. Everything is on at first, and it lasts as long as the scene. */
  lampsOff(): ReadonlySet<string>;
  /** Ends a walk. The view of the whole home comes back as it was. */
  leave(): void;
}

/** Context state reported on the container as a `scene-context` event and on the canvas. */
export type SceneContextState = "ready" | "lost";

/** The browser or device cannot provide the 3D view. The plan view does not depend on it. */
export class SceneUnavailableError extends Error {
  override name = "SceneUnavailableError";
  readonly reason: "webgl2" | "renderer";

  constructor(reason: "webgl2" | "renderer", message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.reason = reason;
  }
}

const NO_WEBGL2 =
  "The 3D view needs WebGL 2, which this browser or device is not providing. Turn on hardware " +
  "acceleration in the browser settings or update the graphics driver, then reload. The plan " +
  "view still works.";
const NO_RENDERER =
  "The 3D view could not start its renderer on this device. Close other 3D tabs or reload. The " +
  "plan view still works.";

/** Ways to look into the building. `lowered` is how high the outside walls nearest the viewer are drawn, if not in full. */
export const LOOKS = {
  /** Outside walls between the viewer and the rooms are cut down while orbiting. */
  open: { view: new Vector3(0.26, 1.5, 0.8).normalize(), lowered: 500 },
  /** Full walls, seen from high enough to look over them. */
  steep: { view: new Vector3(0.24, 1.7, 0.62).normalize(), lowered: undefined },
} as const;
export type Look = keyof typeof LOOKS;
/** The look the app opens with. The other one stays available to `mountScene`. */
const DEFAULT_LOOK: Look = "open";
/** High sun over the viewer's left shoulder. Steep enough to reach the floor of most rooms, and slanted enough for the home to throw a shadow on the ground. */
const SUN = new Vector3(-0.56, 1.5, 0.6).normalize();
const NOBODY: SceneApp = { over: () => ({ cursor: "" }), click() {}, grab: () => false, move() {}, drop() {}, cancel() {} };
/** Room for the soft edge of the shadow around the home. */
const SOFT_M = 0.4;
const FOV = 35;
const MAX_PIXEL_RATIO = 2;

function webgl2(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: true,
      depth: true,
      // Mirrors in a walk mark their pixels in it.
      stencil: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
  } catch (cause) {
    throw new SceneUnavailableError("webgl2", NO_WEBGL2, cause);
  }
  if (!gl) throw new SceneUnavailableError("webgl2", NO_WEBGL2);
  return gl;
}

/**
 * Mounts a daylight cutaway of `plan` in a visible, sized, empty container. Drag to orbit,
 * right-drag or arrow keys to pan, scroll to zoom. `app` decides what a click or a drag of an object does.
 * Frames render only after a change.
 */
export function mountScene(container: HTMLElement, plan: Plan, app: SceneApp = NOBODY, look: Look = DEFAULT_LOOK): SceneHandle {
  const { view, lowered } = LOOKS[look];
  const doc = container.ownerDocument;
  const canvas = doc.createElement("canvas");
  const gl = webgl2(canvas);
  const release = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const win = doc.defaultView;
  if (!win) {
    release();
    throw new Error("mountScene needs a container in a browsing context");
  }

  // An invalid plan throws the engine's own error before anything reaches the container.
  const model = new BuildingModel();
  try {
    model.update(plan);
  } catch (error) {
    model.dispose();
    release();
    throw error;
  }
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, context: gl, antialias: true });
  } catch (error) {
    model.dispose();
    release();
    throw new SceneUnavailableError("renderer", NO_RENDERER, error);
  }

  renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  // The sun is fixed to the building, so shadows only change with the geometry.
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.background = BACKGROUND;
  const ground = new Ground(GROUND_LINE);
  const marks = new Marks();
  /** Everything that is only seen from outside. */
  const outside = new Group();
  scene.add(model.root, outside, marks.group);

  const sun = new DirectionalLight(0xfffaf3, 1.35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  sun.shadow.blurSamples = 8;
  // Rooms are deep relative to their width. Lighter shadows keep interiors legible.
  sun.shadow.intensity = 0.7;
  outside.add(...model.furnishings.meshes, model.shell.group, ground.mesh, skyLight(0.92), sun, sun.target);

  const camera = new PerspectiveCamera(FOV, 1, 0.05, 500);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.screenSpacePanning = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minDistance = 0.5;
  controls.listenToKeyEvents(canvas);

  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    "3D cutaway of the plan. Click to select. Drag the selected furniture or use the arrow keys to move it. Drag elsewhere to orbit, right-drag to pan, scroll to zoom.",
  );
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.dataset.sceneState = "ready";

  let frame = 0;
  let lost = false;
  let disposed = false;

  const sphere = new Sphere(new Vector3(), 5);
  const still = win.matchMedia("(prefers-reduced-motion: reduce)");
  const cutaway = lowered === undefined ? undefined : new Cutaway(HEIGHTS_MM.wall, lowered), towards = new Vector3();
  /** Only a change of side costs anything. */
  const lowerWalls = (instant: boolean) => {
    if (!cutaway || within) return;
    towards.subVectors(camera.position, controls.target).normalize();
    if (cutaway.look(towards, win.performance.now(), instant)) {
      model.lower(cutaway.heights);
      marks.refresh(model.building);
      renderer.shadowMap.needsUpdate = true;
    }
    if (cutaway.moving) requestRender();
  };
  const orbit = () => {
    // Coasting on after a drag is motion too.
    controls.enableDamping = !still.matches;
    // While damping settles, update() reports a change and requests the next frame.
    controls.update();
    lowerWalls(still.matches);
    // Keep depth precision where the view is, whether it frames the house or one tap.
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(0.02, Math.min(0.5, distance / 40));
  };
  /** Starts all shaders of the outside together. Drawn one by one, each would wait for the one before it. */
  let started = false;
  const start = () => {
    started = true;
    const materials = new Map<Material, Mesh>();
    // Meshes that only answer rays are not visible, and need no shader.
    scene.traverseVisible(object => { if (object instanceof Mesh && !materials.has(object.material)) materials.set(object.material, object); });
    for (const mesh of materials.values()) renderer.compile(mesh, camera, scene);
  };
  /** Draws the patterns that are still missing, one between two frames, and takes one new picture at the end. A picture for each of them takes many seconds without a graphics card. */
  let finishing = 0;
  const finish = () => {
    const more = model.refine();
    if (more) finishing = win.requestAnimationFrame(finish);
    else if (finishing) {
      finishing = 0;
      requestRender();
    }
  };
  const render = () => {
    frame = 0;
    if (lost || disposed) return;
    if (!walk.on) orbit();
    camera.far = camera.position.distanceTo(sphere.center) + groundReach(sphere.radius);
    camera.updateProjectionMatrix();
    if (within && interior?.prepare(renderer, camera.position)) requestRender();
    if (!started && !within) start();
    renderer.render(scene, camera);
    if (within) interior?.mirror(renderer, camera);
    if (!finishing) finish();
  };
  const requestRender = () => {
    if (frame || lost || disposed) return;
    frame = win.requestAnimationFrame(render);
  };
  const renderNow = () => {
    if (frame) win.cancelAnimationFrame(frame);
    render();
  };

  /** The home as someone standing in it sees it. Nothing of it exists before the first walk. */
  let interior: Inside | undefined;
  let within = false;
  let evening = false;
  /** Shows the inside with all of its shaders started together, so they are made while the light is worked out. */
  const furnish = (rooms: Inside) => rooms.show(model, () => renderer.compile(rooms.group, camera, scene));
  /** Makes the shaders that may be needed next while nothing else happens: those of a walk, then those of the evening. */
  let quiet = 0;
  const ahead = (hour: boolean) => {
    win.clearTimeout(quiet);
    // Without this extension a browser makes shaders while the page stands still, so there they wait until they are needed. GitHub's test machines are like that.
    if (!renderer.extensions.has("KHR_parallel_shader_compile")) return;
    quiet = win.setTimeout(() => {
      if (disposed || lost) return;
      interior ??= new Inside();
      const rooms = interior, { visible } = outside;
      // A shader is made for the lights around it, and those of the outside are off during a walk.
      outside.visible = false;
      // The browser only finishes shaders when something asks for them, which `compileAsync` does now and then.
      rooms.ahead(model, hour, () => void renderer.compileAsync(rooms.group, camera, scene));
      outside.visible = visible;
    }, 900);
  };
  /** Called once when a walk starts and once when it ends. */
  const inside = (on: boolean) => {
    if (disposed || on === within) return;
    within = on;
    outside.visible = marks.group.visible = !on;
    // Walls stand at full height at once, and come back as they were drawn before.
    model.enter(on);
    if (cutaway) model.lower(on ? FULL : cutaway.heights);
    marks.refresh(model.building);
    if (on) {
      interior ??= new Inside();
      interior.evening = evening;
      scene.add(interior.group);
      furnish(interior);
      ahead(!evening);
    } else if (interior) {
      interior.group.removeFromParent();
      interior.leave();
      renderer.shadowMap.needsUpdate = true;
    }
    requestRender();
  };

  const mark = (ids: Marked) => { if (marks.choose(model.building, ids)) requestRender(); };
  const hands = mountHands(canvas, camera, controls, model, app, (hovered, ghost) => mark({ hovered, ghost: ghost && ghostShape(ghost, shown.plan.level.elevation / 1000) }), () => camera.position.distanceTo(sphere.center) + sphere.radius * 3);

  /** The spot on the floor where a click during a walk leads. */
  const spot = new Mesh(new RingGeometry(0.105, 0.13, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  spot.visible = false;
  scene.add(spot);

  const relight = () => {
    // Without a graphics context the new light comes with the next one.
    if (within && !lost) interior?.relight(model);
    requestRender();
  };
  const press = (plate: string, module: number) => {
    const on = disposed ? undefined : model.press(plate, module);
    if (on === undefined) return undefined;
    relight();
    walk.switched(plate, module, on);
    return on;
  };
  const walk = new Walk(canvas, camera, model, {
    draw: renderNow, request: requestRender, still: () => still.matches, reach: () => camera.position.distanceTo(sphere.center) + sphere.radius * 3,
    mark(at) {
      if (!at && !spot.visible) return;
      if (at) spot.position.set(at.x / 1000, shown.plan.level.elevation / 1000 + 0.012, at.y / 1000);
      spot.visible = !!at;
      requestRender();
    },
    press,
  });
  /** What the 3D view shows now, for finding out where one can walk. */
  let shown: { readonly plan: Plan; readonly view: View | undefined } = { plan, view: undefined };
  const floor = () => walkable(shown.plan, shown.view ?? analyze(shown.plan));
  /** Another home was framed during a walk, so that waits until the walk ends. */
  let refit = false;

  const stage = () => {
    const bounds = model.building?.bounds;
    if (bounds && !bounds.isEmpty()) bounds.getBoundingSphere(sphere);
    else sphere.set(new Vector3(), 5);
    sphere.radius = Math.max(sphere.radius, 1);
    const radius = sphere.radius;
    ground.place(sphere, bounds && !bounds.isEmpty() ? bounds.min.y : 0);
    controls.cursor.copy(sphere.center);
    controls.maxTargetRadius = radius;
    sun.position.copy(sphere.center).addScaledVector(SUN, radius * 3);
    sun.target.position.copy(sphere.center);
    sun.target.updateMatrixWorld();
    const shadow = sun.shadow.camera;
    // The map covers no more than the home as the sun sees it, so its shadows are as sharp as they can be. Its axes follow the walls.
    shadow.up.set(0, 0, -1);
    shadow.position.copy(sun.position);
    shadow.lookAt(sphere.center);
    shadow.updateMatrixWorld();
    const seen = new Box3().copy(bounds && !bounds.isEmpty() ? bounds : new Box3().setFromCenterAndSize(sphere.center, new Vector3(1, 1, 1))).applyMatrix4(shadow.matrixWorldInverse);
    const wide = (seen.max.x - seen.min.x) / 2 + SOFT_M, high = (seen.max.y - seen.min.y) / 2 + SOFT_M, x = (seen.max.x + seen.min.x) / 2, y = (seen.max.y + seen.min.y) / 2;
    // A long narrow home keeps shadows that are about as soft along it as across.
    const across = Math.max(wide, high / 1.6), up = Math.max(high, wide / 1.6);
    shadow.left = x - across;
    shadow.right = x + across;
    shadow.bottom = y - up;
    shadow.top = y + up;
    shadow.near = radius * 0.5;
    shadow.far = radius * 5;
    shadow.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  };

  const tanV = Math.tan((camera.fov * Math.PI) / 360);
  /** How far up the picture stands, as `fit` chose it. */
  let shift = 0;
  const aside = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width && height) camera.setViewOffset(width, height, 0, shift / tanV * height / 2, width, height);
  };
  const fit = () => {
    if (disposed) return;
    if (walk.on) {
      refit = true;
      return;
    }
    const bounds = model.building?.bounds;
    const home = bounds && !bounds.isEmpty() ? bounds : new Box3(new Vector3(-5, 0, -5), new Vector3(5, 3, 5));
    const center = home.getCenter(new Vector3()), size = home.getSize(new Vector3());
    const framing = frameEveryTurn({ radius: Math.hypot(size.x, size.z) / 2, rise: size.y / 2 }, Math.acos(view.y), { across: tanV * camera.aspect, up: tanV });
    const distance = framing.distance * 1.01;
    shift = framing.shift;
    aside();
    // What is left of a drag would still move the new view. Without damping an update uses all of it up.
    controls.enableDamping = false;
    controls.update();
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(view, distance);
    controls.maxDistance = distance * 3;
    stage();
    controls.update();
    lowerWalls(true);
    requestRender();
  };

  /** Whether the arrow keys act on the selected object. */
  let steering = false;
  let size = "";
  const resize = () => {
    if (disposed) return;
    const width = container.clientWidth, height = container.clientHeight;
    const ratio = Math.min(win.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const key = `${width}x${height}@${ratio}`;
    if (width === 0 || height === 0 || key === size) return;
    size = key;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    marks.size.set(width, height);
    if (walk.on) walk.resize();
    else aside();
    camera.updateProjectionMatrix();
    // A new size empties the canvas. The change is large around a walk, so that must not be seen.
    if (walk.on) renderNow();
    else requestRender();
  };
  const observer = new win.ResizeObserver(resize);

  const announce = (state: SceneContextState) => {
    canvas.dataset.sceneState = state;
    container.dispatchEvent(new win.CustomEvent("scene-context", { detail: { state } }));
  };
  // The renderer prevents the default on loss and rebuilds its GL state on restore. Uploads
  // happen again on the next frame, so the view only needs a fresh shadow map and a render.
  const onLost = () => {
    lost = true;
    if (walk.on) walk.halt();
    else hands.release();
    // Every upload belongs to the lost context. Freeing one after the restore would be an error.
    // Whatever is still in use goes up again with the next frame.
    scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
    });
    // A finish that was shown before has uploads too.
    for (const material of [...model.materials, ...marks.materials, spot.material]) material.dispose();
    ground.mesh.material.dispose();
    sun.shadow.dispose();
    sun.shadow.map = sun.shadow.mapPass = null;
    interior?.lost();
    if (frame) win.cancelAnimationFrame(frame);
    win.cancelAnimationFrame(finishing);
    frame = finishing = 0;
    announce("lost");
  };
  const onRestored = () => {
    lost = false;
    renderer.shadowMap.needsUpdate = true;
    if (within && interior) furnish(interior);
    ahead(within ? !evening : evening);
    announce("ready");
    requestRender();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  controls.addEventListener("change", requestRender);

  container.append(canvas);
  resize();
  observer.observe(container);
  ahead(evening);
  win.addEventListener("resize", resize);
  fit();

  return {
    update(next: Plan, view?: View) {
      if (disposed) return;
      const changed = model.update(next, view);
      shown = { plan: next, view };
      if (!changed) return;
      if (walk.on) walk.change(floor(), next.level.elevation);
      marks.refresh(model.building);
      stage();
      if (within) interior?.show(model);
      requestRender();
    },
    fit,
    select(id: string, steers: boolean) {
      if (disposed) return;
      if (steers !== steering) {
        steering = steers;
        if (steers) controls.stopListenToKeyEvents();
        else controls.listenToKeyEvents(canvas);
      }
      if (model.choose(id)) {
        renderer.shadowMap.needsUpdate = true;
        requestRender();
      }
      mark({ selected: id });
      hands.refresh();
    },
    point: hovered => mark({ hovered }),
    pan(on) {
      controls.mouseButtons.LEFT = on ? MOUSE.PAN : MOUSE.ROTATE;
      controls.touches.ONE = on ? TOUCH.PAN : TOUCH.ROTATE;
      hands.refresh();
    },
    direction: key => {
      const [x = 1, , z = 0] = camera.matrix.elements;
      return screenStep({ x, z }, key);
    },
    release: hands.release,
    walk(selected, app) {
      if (disposed || lost || walk.on) return undefined;
      const ground = floor(), stand = ground.start(selected);
      if (!stand) return undefined;
      hands.pause(true);
      // Walls that are still on their way get there first, so that the view comes back the same.
      lowerWalls(true);
      inside(true);
      walk.start(ground, stand, shown.plan.level.elevation, app);
      // The app has made room for the picture, so the first one is drawn before the page is shown again.
      resize();
      renderNow();
      return stand.instead ? "instead" : "here";
    },
    goTo: room => walk.on && walk.go(room),
    standAt: p => walk.on && walk.drop(p),
    push: (forward, right) => walk.push(forward, right),
    press,
    turn(lamps, on) {
      if (disposed) return;
      model.turn(lamps, on);
      relight();
      walk.relabel();
    },
    switchedOn: (plate, module) => model.isOn(plate, module),
    lampsOff: () => new Set(shown.plan.items.flatMap(({ id }) => model.switches.off.has(id) ? [id] : [])),
    evening(on) {
      if (disposed || on === evening) return;
      evening = on;
      // Nothing may be drawn with half of each time of day. Without a graphics context the new one comes with the next.
      if (!within || !interior) return;
      interior.evening = on;
      if (lost) return;
      furnish(interior);
      requestRender();
    },
    leave() {
      if (disposed || !walk.on) return;
      walk.stop();
      inside(false);
      hands.pause(false);
      resize();
      aside();
      if (refit) {
        refit = false;
        fit();
      }
      renderNow();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      win.clearTimeout(quiet);
      walk.stop();
      if (frame) win.cancelAnimationFrame(frame);
      win.cancelAnimationFrame(finishing);
      frame = finishing = 0;
      observer.disconnect();
      hands.dispose();
      win.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      controls.removeEventListener("change", requestRender);
      if (!steering) controls.stopListenToKeyEvents();
      controls.dispose();
      model.dispose();
      marks.dispose();
      spot.geometry.dispose();
      spot.material.dispose();
      ground.dispose();
      interior?.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
