import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Sphere,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Plan } from "../../packages/plan/model.ts";
import { BuildingModel, HEIGHTS_MM } from "./building.ts";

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

const BACKGROUND = 0xebeae6;
const GROUND = 0xe3e1db;
/** Default view from the lower right of the drawing, 40 degrees above the horizon. */
const VIEW = new Vector3(0.62, 0.84, 0.78).normalize();
/**
 * High sun over the viewer's left shoulder, from the lower left of the drawing. The two facades
 * the default view shows then split into a lit and a shaded face.
 */
const SUN = new Vector3(-0.5, 1.25, 0.65).normalize();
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
export function mountScene(container: HTMLElement, plan: Plan): SceneHandle {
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
  let elevation = plan.level.elevation;

  renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // The sun is fixed to the building, so shadows only change with the geometry.
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  // Fog mixes in after tone mapping, so the far ground meets the sky colour exactly.
  const fog = new Fog(BACKGROUND, 100, 200);
  scene.fog = fog;
  scene.add(model.root);

  const daylight = new HemisphereLight(0xf6f8fc, 0xd6cdbf, 1.7);
  const sun = new DirectionalLight(0xfff5e8, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  // Rooms are deep relative to their width. Lighter shadows keep interiors legible.
  sun.shadow.intensity = 0.7;
  scene.add(daylight, sun, sun.target);

  // Dither the long fog gradient on the ground so it does not band.
  const groundMaterial = new MeshStandardMaterial({
    color: GROUND,
    roughness: 1,
    metalness: 0,
    dithering: true,
  });
  const ground = new Mesh(new PlaneGeometry(1, 1), groundMaterial);
  ground.name = "ground";
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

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
  const render = () => {
    frame = 0;
    if (lost || disposed) return;
    // While damping settles, update() reports a change and requests the next frame.
    controls.update();
    // Start the fade just behind the furthest point of the building, so the ground softens
    // into the sky at any zoom without fogging the model itself.
    fog.near = camera.position.distanceTo(sphere.center) + sphere.radius;
    fog.far = fog.near + sphere.radius * 6;
    if (camera.far !== fog.far + sphere.radius) {
      camera.far = fog.far + sphere.radius;
      camera.updateProjectionMatrix();
    }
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
    // Panning stays near the building, so the ground always reaches past the fully fogged range.
    controls.cursor.copy(sphere.center);
    controls.maxTargetRadius = radius;
    const groundY = (elevation - HEIGHTS_MM.slab) / 1000;
    const zoom = Number.isFinite(controls.maxDistance) ? controls.maxDistance : 0;
    const half = 2 * Math.max(zoom, radius * 4) + radius * 10;
    ground.position.set(sphere.center.x, groundY - 0.001, sphere.center.z);
    ground.scale.set(half * 2, half * 2, 1);
    ground.updateMatrix();
    sun.position.copy(sphere.center).addScaledVector(SUN, radius * 3);
    sun.target.position.copy(sphere.center);
    sun.target.updateMatrixWorld();
    const shadow = sun.shadow.camera;
    shadow.left = shadow.bottom = -radius * 1.15;
    shadow.right = shadow.top = radius * 1.15;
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
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), VIEW).normalize();
    const up = new Vector3().crossVectors(VIEW, right);
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const tanH = tanV * camera.aspect;
    let distance = 1;
    const offset = new Vector3();
    for (const corner of corners) {
      offset.subVectors(corner, center);
      const depth = offset.dot(VIEW);
      distance = Math.max(
        distance,
        Math.abs(offset.dot(right)) / tanH + depth,
        Math.abs(offset.dot(up)) / tanV + depth,
      );
    }
    distance *= 1.08;
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(VIEW, distance);
    camera.near = Math.max(0.02, Math.min(0.1, distance / 200));
    controls.maxDistance = distance * 3;
    stage();
    controls.update();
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
      elevation = next.level.elevation;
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
      ground.geometry.dispose();
      groundMaterial.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
