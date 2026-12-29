import { type PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Item, Point } from "../../packages/plan/model.ts";
import { onPlane } from "./aim.ts";
import type { BuildingModel, Piece } from "./building.ts";

/** What the pointer meets in the home: the plan element, and the spot in plan millimetres. */
export interface Target extends Piece { readonly at: Point }

/** What the app does with the pointer in 3D. A target is missing where the pointer meets nothing of the home. */
export interface SceneApp {
  /** The cursor over a target, the element to mark quietly, and an item that a click would put there. `free` asks for no snapping. */
  over(target: Target | undefined, free: boolean): { readonly cursor: string; readonly mark?: string; readonly ghost?: Item | undefined };
  click(target: Target | undefined, free: boolean): void;
  /** Asked at every press. Returns whether dragging moves this target. Otherwise it turns the view. */
  grab(target: Target): boolean;
  /** The held target follows the pointer to `at`. `free` asks for no snapping. */
  move(at: Point, free: boolean): void;
  drop(): void;
  /** The browser took the pointer away in the middle of a drag. */
  cancel(): void;
}

/** How far a press may wander and still be a click, in pixels. */
const SLOP_PX = 4, TOUCH_SLOP_PX = 9;

interface Press { readonly pointer: number; readonly x: number; readonly y: number; readonly slop: number; readonly target: Target | undefined; readonly height: number; readonly held: boolean; moved: boolean }

export interface Hands {
  /** Looks again at what is under a resting pointer. */
  refresh(): void;
  /** Ends a press without telling the app. */
  release(): void;
  /** Takes the hands and the camera controls off the picture, with the view at rest, or gives it back to them. */
  pause(on: boolean): void;
  dispose(): void;
}

/**
 * Tells clicks, drags of the selected object and turns of the view apart. It hears each press before the camera controls
 * and keeps it from them while an object is held. `reach` is how far away the floor can still be aimed at.
 */
export function mountHands(canvas: HTMLCanvasElement, camera: PerspectiveCamera, controls: OrbitControls, model: BuildingModel, app: SceneApp,
  mark: (id: string | undefined, ghost?: Item) => void, reach: () => number): Hands {
  const win = canvas.ownerDocument.defaultView as Window & typeof globalThis;
  const ray = new Raycaster(), spot = new Vector2(), eye = new Vector3(), goal = new Vector3();
  let press: Press | undefined, last: PointerEvent | undefined, frame = 0;

  const aim = ({ clientX, clientY }: PointerEvent) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(spot.set((clientX - left) / width * 2 - 1, 1 - (clientY - top) / height * 2), camera);
    // What is closer than this is not drawn either.
    ray.near = camera.near;
  };
  const plan = ({ x, z }: { x: number; z: number }): Point => ({ x: x * 1000, y: z * 1000 });
  const meet = (event: PointerEvent): { target: Target; height: number } | undefined => {
    aim(event);
    const hit = ray.intersectObject(model.root, true)[0], piece = hit && model.pick(hit);
    return hit && piece && { target: { ...piece, at: plan(hit.point) }, height: hit.point.y };
  };

  const look = () => {
    frame = 0;
    if (press || !last) return;
    const { cursor, mark: id, ghost } = app.over(meet(last)?.target, last.altKey);
    canvas.style.cursor = cursor;
    mark(id, ghost);
  };
  const refresh = () => { if (last && !press && !frame) frame = win.requestAnimationFrame(look); };
  const forget = () => {
    last = undefined;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    mark(undefined);
  };

  /** Stops a view that is still turning, so that it does not slide away under a held object. */
  const settle = () => {
    const damped = controls.enableDamping;
    eye.copy(camera.position);
    goal.copy(controls.target);
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damped;
    camera.position.copy(eye);
    controls.target.copy(goal);
    controls.update();
  };
  const end = () => {
    const done = press;
    press = undefined;
    if (done?.held) controls.enabled = true;
    return done;
  };

  const down = (event: PointerEvent) => {
    canvas.classList.remove("keyed");
    if (press) {
      // A second finger or button never joins a drag of an object. Next to a turning view it means pinching, not clicking.
      if (press.held) event.stopImmediatePropagation();
      else press.moved = true;
      return;
    }
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const met = meet(event), held = !!met && app.grab(met.target);
    press = { pointer: event.pointerId, x: event.clientX, y: event.clientY, slop: event.pointerType === "touch" ? TOUCH_SLOP_PX : SLOP_PX, target: met?.target, height: met?.height ?? 0, held, moved: false };
    if (!held) return;
    event.stopImmediatePropagation();
    settle();
    controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (!press) {
      if (event.buttons || event.pointerType === "touch") return;
      last = event;
      refresh();
      return;
    }
    if (event.pointerId !== press.pointer) return;
    last = event.pointerType === "touch" ? undefined : event;
    if (!press.moved) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= press.slop) return;
      press.moved = true;
      canvas.style.cursor = "grabbing";
      mark(undefined);
    }
    if (!press.held) return;
    aim(event);
    const at = onPlane(ray.ray.origin, ray.ray.direction, press.height, reach());
    if (at) app.move(plan(at), event.altKey);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== press?.pointer) return;
    const done = end();
    if (done?.held) app.drop();
    // Another mouse button may have joined in and be the last to come up.
    else if (done && !done.moved && event.button === 0) app.click(done.target, event.altKey);
    refresh();
  };
  const stop = (event: PointerEvent) => {
    if (event.pointerId !== press?.pointer) return;
    if (end()?.held) app.cancel();
  };
  const leave = () => { if (!press) forget(); };
  // The browser's menu would end a drag that is still held.
  const menu = (event: Event) => { if (press) event.preventDefault(); };
  // After a click the browser shows no focus ring. It has to be there once the keys act on the picture.
  const key = () => canvas.classList.add("keyed");
  const blur = () => canvas.classList.remove("keyed");

  const listeners = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", stop], ["lostpointercapture", stop], ["pointerleave", leave]] as const;
  const listen = (on: boolean) => {
    const change = on ? "addEventListener" : "removeEventListener";
    for (const [name, run] of listeners) canvas[change](name, run as EventListener, { capture: true });
    canvas[change]("contextmenu", menu);
    canvas[change]("keydown", key);
    canvas[change]("blur", blur);
  };
  const release = () => {
    const done = end();
    if (done?.held && canvas.hasPointerCapture(done.pointer)) canvas.releasePointerCapture(done.pointer);
    forget();
  };
  listen(true);

  return {
    refresh,
    release,
    pause(on) {
      if (on) {
        release();
        blur();
        settle();
      }
      controls.enabled = !on;
      listen(!on);
    },
    dispose() {
      end();
      forget();
      listen(false);
    },
  };
}
