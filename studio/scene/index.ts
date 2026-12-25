import {
  Box3,
  DirectionalLight,
  Mesh,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Plan } from "../../packages/plan/model.ts";
import { BuildingModel, HEIGHTS_MM } from "./building.ts";
import { Cutaway } from "./cutaway.ts";
import { skyLight } from "./daylight.ts";
import { BACKGROUND, GROUND_LINE } from "./finishes.ts";
import { Ground, groundReach } from "./ground.ts";

export { HEIGHTS_MM } from "./building.ts";

export interface SceneHandle {
  /** Replaces the meshes with another revision. The camera keeps its pose. Throws on an invalid plan. */
  update(plan: Plan): void;
  /** Releases the GPU context and removes the canvas. Later calls do nothing. */
  dispose(): void;
  /** Frames the whole level from the default oblique viewpoint. */
  fit(): void;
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
      stencil: false,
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
 * right-drag or arrow keys to pan, scroll to zoom. Frames render only after a change.
 */
export function mountScene(container: HTMLElement, plan: Plan, look: Look = DEFAULT_LOOK): SceneHandle {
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
  scene.add(model.root, ...model.furnishings.meshes, ground.mesh);

  const sun = new DirectionalLight(0xfffaf3, 1.35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  sun.shadow.blurSamples = 8;
  // Rooms are deep relative to their width. Lighter shadows keep interiors legible.
  sun.shadow.intensity = 0.7;
  scene.add(skyLight(0.92), sun, sun.target);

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
    "3D cutaway of the plan. Drag to orbit, right-drag or arrow keys to pan, scroll to zoom.",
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
    if (!cutaway) return;
    towards.subVectors(camera.position, controls.target).normalize();
    if (cutaway.look(towards, win.performance.now(), instant)) {
      model.lower(cutaway.heights);
      renderer.shadowMap.needsUpdate = true;
    }
    if (cutaway.moving) requestRender();
  };
  const render = () => {
    frame = 0;
    if (lost || disposed) return;
    // While damping settles, update() reports a change and requests the next frame.
    controls.update();
    lowerWalls(still.matches);
    // Keep depth precision where the view is, whether it frames the house or one tap.
    const distance = camera.position.distanceTo(controls.target);
    camera.near = Math.max(0.02, Math.min(0.5, distance / 40));
    camera.far = camera.position.distanceTo(sphere.center) + groundReach(sphere.radius);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const requestRender = () => {
    if (frame || lost || disposed) return;
    frame = win.requestAnimationFrame(render);
  };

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

  const fit = () => {
    if (disposed) return;
    const bounds = model.building?.bounds;
    const center = new Vector3();
    const corners: Vector3[] = [];
    if (bounds && !bounds.isEmpty()) {
      bounds.getCenter(center);
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z]) corners.push(new Vector3(x, y, z));
    } else {
      corners.push(new Vector3(-5, 0, -5), new Vector3(5, 3, 5));
    }
    // Choose the nearest distance that keeps every corner inside both halves of the frustum.
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), view).normalize();
    const up = new Vector3().crossVectors(view, right);
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const tanH = tanV * camera.aspect;
    let distance = 1;
    const offset = new Vector3();
    for (const corner of corners) {
      offset.subVectors(corner, center);
      const depth = offset.dot(view);
      distance = Math.max(
        distance,
        Math.abs(offset.dot(right)) / tanH + depth,
        Math.abs(offset.dot(up)) / tanV + depth,
      );
    }
    distance *= 1.08;
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(view, distance);
    controls.maxDistance = distance * 3;
    stage();
    controls.update();
    lowerWalls(true);
    requestRender();
  };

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
    camera.updateProjectionMatrix();
    requestRender();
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
    // Every upload belongs to the lost context. Freeing one after the restore would be an error.
    // Whatever is still in use goes up again with the next frame.
    scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
    });
    // A finish that was shown before has uploads too.
    for (const material of model.materials) material.dispose();
    ground.mesh.material.dispose();
    sun.shadow.dispose();
    sun.shadow.map = sun.shadow.mapPass = null;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    announce("lost");
  };
  const onRestored = () => {
    lost = false;
    renderer.shadowMap.needsUpdate = true;
    announce("ready");
    requestRender();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  controls.addEventListener("change", requestRender);

  container.append(canvas);
  resize();
  observer.observe(container);
  win.addEventListener("resize", resize);
  fit();

  return {
    update(next: Plan) {
      if (disposed) return;
      if (!model.update(next)) return;
      stage();
      requestRender();
    },
    fit,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
      observer.disconnect();
      win.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      controls.removeEventListener("change", requestRender);
      controls.stopListenToKeyEvents();
      controls.dispose();
      model.dispose();
      ground.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
