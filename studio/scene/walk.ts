import { Euler, type PerspectiveCamera, type Quaternion, Vector3 } from "three";
import type { Point } from "../../packages/plan/model.ts";
import { BODY_MM, type Route, type Stand, type Walkable } from "../../packages/plan/walk.ts";
import { onPlane } from "./aim.ts";
import type { BuildingModel } from "./building.ts";
import { detour, fieldOfView, Gait, inParts, Stroll, turnTo } from "./gait.ts";
import { type Met, Pointing } from "./pointing.ts";

/** What the app hears during a walk. */
export interface WalkApp {
  /** The room someone is in now, `""` outside. */
  room(id: string): void;
  /** Where a click leads: `there`, `beside` something, or only as near as possible because the place is `cut off`. */
  way(end: Route["end"]): void;
  /** Where someone stands in the plan, and which way they look, in radians clockwise from its X axis. This comes with every step, so it has to be quick. */
  stands(at: Point, yaw: number): void;
  /** The pointer is over the floor of this room, at this place in the window, or no longer over any. */
  aims(room: string | undefined, x: number, y: number): void;
  /** The pointer is over this switch, at this place in the window, or no longer over any. `on` tells about what it runs, or about the switch itself if that is nothing to see. */
  points?(at: SwitchAt | undefined, x: number, y: number): void;
  /** Somebody pressed a switch, in the picture or through `SceneHandle.press`. */
  switched?(plate: string, module: number, on: boolean): void;
}
/** One switch of a plate, by its place in the list of the plan. */
export interface SwitchAt { readonly plate: string; readonly module: number; readonly on: boolean }

/** What the walk needs of the picture. */
export interface Picture {
  /** Draws right now. */
  draw(): void;
  /** Draws with the next frame. */
  request(): void;
  /** How far away the ground can still be aimed at, in metres. */
  reach(): number;
  /** Whether less motion is asked for. */
  still(): boolean;
  /** Marks a spot of the floor, or none. */
  mark(at: Point | undefined): void;
  /** Presses a switch. */
  press?(plate: string, module: number): void;
}

/** Ways on the floor as [forward, right], by the place of the key, so that other keyboard layouts work too. */
const WAYS: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1],
};
const TURNS: Readonly<Record<string, number>> = { KeyQ: -1, KeyE: 1 };
/** Things that need the letters and arrows for themselves. */
const FIELDS = "input, select, textarea, dialog, [contenteditable]";

/** Close enough that a wall at half the width of a body stays whole, also in the corners of a wide picture. */
const NEAR_M = 0.05;
const STEEPEST = 65 * Math.PI / 180;
/** How far a press may wander and still be a click, in pixels. */
const SLOP_PX = 4, TOUCH_SLOP_PX = 9;
/** How fast the view turns: by keys, and at most along a route, in radians per second. */
const TURN = 1.7, STEER = 2.6, STEER_EASE_S = 0.28, TURN_EASE_S = 0.09;
/** A route looks this far ahead. A shorter one does not turn the view. */
const AHEAD = 800;
/** After a longer pause, such as another tab, a walk goes on from where it was. */
const LONGEST_S = 0.5;
/** What a click on the side of something means: the floor this far in front of it. */
const IN_FRONT = 250;
const LABEL = "The home at eye level. W A S D or the arrow keys walk, Q and E turn, Escape leaves. Drag to look around, click the floor to walk there or a switch to press it. Choose a room from the list to stand in it at once.";

interface Press { readonly pointer: number; readonly slop: number; readonly startX: number; readonly startY: number; x: number; y: number; moved: boolean; joined: boolean }

/** A walk through the home at eye level. It moves the camera and nothing else, and gives it back as it was. */
export class Walk {
  readonly #canvas: HTMLCanvasElement;
  readonly #camera: PerspectiveCamera;
  readonly #model: BuildingModel;
  readonly #picture: Picture;
  readonly #win: Window & typeof globalThis;
  readonly #pointing: Pointing;
  readonly #gait = new Gait();
  readonly #held = new Set<string>();
  #floor: Walkable | undefined;
  #app: WalkApp | undefined;
  #before: { readonly position: Vector3; readonly quaternion: Quaternion; readonly fov: number; readonly label: string | null } | undefined;
  #at: Point = { x: 0, y: 0 };
  #elevation = 0;
  /** Where the view points, clockwise from the X axis of the plan, and how far up. */
  #yaw = 0;
  #pitch = 0;
  #turning = 0;
  #stroll: Stroll | undefined;
  /** Whether the view follows the route. Looking around ends that. */
  #steers = false;
  #press: Press | undefined;
  /** What is down on the picture. A finger that rests anywhere else on the screen does not count. */
  readonly #touching = new Set<number>();
  #room: string | undefined;
  #frame = 0;
  #last = 0;
  #changed = false;
  /** A stick under a thumb: how far it is pushed forward and to the right, at most 1. */
  #stick = { forward: 0, right: 0 };
  /** Where the mouse was last seen, until the spot under it is marked. */
  #hover: PointerEvent | undefined;
  #aiming = 0;
  /** Whether that is over a switch. */
  #pointed = false;

  constructor(canvas: HTMLCanvasElement, camera: PerspectiveCamera, model: BuildingModel, picture: Picture) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#model = model;
    this.#picture = picture;
    this.#pointing = new Pointing(canvas, camera, model);
    this.#win = canvas.ownerDocument.defaultView as Window & typeof globalThis;
  }

  get on() { return !!this.#floor; }

  start(floor: Walkable, stand: Stand, elevation: number, app: WalkApp) {
    const { position, quaternion, fov } = this.#camera, canvas = this.#canvas;
    this.#before = { position: position.clone(), quaternion: quaternion.clone(), fov, label: canvas.getAttribute("aria-label") };
    this.#floor = floor;
    this.#app = app;
    this.#elevation = elevation;
    this.#room = undefined;
    canvas.setAttribute("aria-label", LABEL);
    canvas.style.cursor = "grab";
    this.#camera.clearViewOffset();
    this.#camera.near = NEAR_M;
    this.resize();
    this.#listen(true);
    this.#stand(stand);
  }

  /** Puts the camera back exactly where it was. */
  stop() {
    if (!this.#before) return;
    const { position, quaternion, fov, label } = this.#before;
    this.halt();
    this.#listen(false);
    this.#camera.position.copy(position);
    this.#camera.quaternion.copy(quaternion);
    this.#camera.fov = fov;
    if (label !== null) this.#canvas.setAttribute("aria-label", label);
    this.#canvas.style.cursor = "";
    this.#canvas.classList.remove("keyed");
    this.#before = this.#floor = this.#app = undefined;
  }

  /** Stands still until the next key or click. */
  halt() {
    this.#held.clear();
    this.#stick = { forward: 0, right: 0 };
    this.#unaim();
    this.#gait.velocity = { x: 0, y: 0 };
    this.#turning = 0;
    this.#stroll = this.#press = undefined;
    this.#canvas.style.cursor = "grab";
    if (this.#frame) this.#win.cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  resize() { this.#camera.fov = fieldOfView(this.#camera.aspect); }

  /** The plan changed. The place stays, or moves to the nearest free one. */
  change(floor: Walkable, elevation: number) {
    this.#floor = floor;
    this.#elevation = elevation;
    this.#stroll = undefined;
    // Another plan can have the same room under another name.
    this.#room = undefined;
    this.#at = floor.near(this.#at) ?? this.#at;
    this.#show();
  }

  /** Stands in a room at once, or outside the front door for `""`. Returns false when it has no place to stand. */
  go(room: string): boolean {
    const stand = this.#floor?.spot(room);
    if (stand) this.#stand(stand);
    return !!stand;
  }

  /** Stands at a point of the home at once, or as near to it as there is room. Returns false for a point outside. */
  drop(p: Point): boolean {
    const stand = this.#floor?.drop(p);
    if (stand) this.#stand(stand);
    return !!stand;
  }

  /** Walks as far as a stick is pushed. It can go in any direction, and gently. */
  push(forward: number, right: number) {
    if (!this.#floor) return;
    if (forward || right) this.#takeOver();
    if (this.#frame) this.#advance();
    this.#stick = { forward, right };
    if (forward || right) this.#wake();
  }

  #stand({ at, towards, height }: Stand) {
    const x = towards.x - at.x, y = towards.y - at.y;
    this.halt();
    this.#at = at;
    this.#yaw = Math.atan2(y, x);
    this.#pitch = height === undefined ? 0 : Math.max(-0.5, Math.atan2(height - BODY_MM.eye, Math.hypot(x, y)));
    this.#show();
  }

  #follow({ path }: Route) {
    const { x, y } = this.#gait.velocity, speed = this.#stroll ? this.#stroll.velocity : { x, y }, way = new Stroll(path), next = way.ahead(100), far = Math.hypot(next.x - this.#at.x, next.y - this.#at.y);
    // What is already going the right way carries on.
    const along = far ? Math.max(0, (speed.x * (next.x - this.#at.x) + speed.y * (next.y - this.#at.y)) / far) : 0;
    this.#gait.velocity = { x: 0, y: 0 };
    this.#held.clear();
    this.#stroll = new Stroll(path, along);
    this.#steers = way.length > AHEAD;
    this.#wake();
  }

  /** Ends a route. A key goes on at the same speed. */
  #takeOver() {
    if (!this.#stroll) return;
    this.#gait.velocity = this.#stroll.velocity;
    this.#stroll = undefined;
  }

  /** Puts the camera where the person stands. */
  #show(now = false) {
    const { position, quaternion } = this.#camera, { x, y } = this.#at;
    position.set(x / 1000, (this.#elevation + BODY_MM.eye) / 1000, y / 1000);
    quaternion.setFromEuler(new Euler(this.#pitch, Math.atan2(-Math.cos(this.#yaw), -Math.sin(this.#yaw)), 0, "YXZ"));
    this.#app?.stands(this.#at, this.#yaw);
    const room = this.#floor?.room(this.#at);
    if (room !== undefined && room !== this.#room) {
      this.#room = room;
      this.#app?.room(room);
    }
    if (now) this.#picture.draw();
    // A running walk draws with its next step.
    else if (this.#frame) this.#changed = true;
    else this.#picture.request();
  }

  #wake() {
    if (this.#frame || !this.#floor) return;
    this.#last = this.#win.performance.now();
    this.#frame = this.#win.requestAnimationFrame(this.#tick);
  }

  readonly #tick = () => {
    this.#frame = 0;
    const goes = this.#advance();
    // The next step is asked for first, so that the picture knows whether the walk goes on.
    if (goes) this.#frame = this.#win.requestAnimationFrame(this.#tick);
    if (!this.#changed) return;
    this.#changed = false;
    this.#show(true);
  };

  /** Walks for the time since the last call. Returns whether there is more to come. */
  #advance(): boolean {
    const now = this.#win.performance.now(), floor = this.#floor, seconds = Math.min(LONGEST_S, Math.max(0, now - this.#last) / 1000), from = this.#at, yaw = this.#yaw;
    this.#last = now;
    if (!floor) return false;
    let goes = true;
    if (this.#stroll) inParts(seconds, part => goes = this.#along(part));
    else inParts(seconds, part => goes = this.#byKeys(floor, part));
    this.#changed ||= this.#at.x !== from.x || this.#at.y !== from.y || this.#yaw !== yaw;
    return goes;
  }

  #along(seconds: number): boolean {
    const stroll = this.#stroll;
    if (!stroll) return false;
    let share = 1;
    if (this.#steers && stroll.left > 1) {
      const { x, y } = stroll.ahead(AHEAD), off = turnTo(this.#yaw, Math.atan2(y - this.#at.y, x - this.#at.x)), most = STEER * seconds;
      this.#yaw += Math.max(-most, Math.min(most, off * (1 - Math.exp(-seconds / STEER_EASE_S))));
      // Nobody walks fast while turning around.
      share = Math.max(0.15, Math.cos(off));
    }
    stroll.advance(seconds, share);
    this.#at = stroll.ahead();
    if (!stroll.done) return true;
    this.#stroll = undefined;
    return false;
  }

  #byKeys(floor: Walkable, seconds: number): boolean {
    const ways = [...this.#held].map(code => WAYS[code] ?? [0, 0]), sum = (k: 0 | 1) => Math.sign(ways.reduce((all, way) => all + way[k], 0)), forward = sum(0), right = sum(1);
    const turn = Math.sign([...this.#held].reduce((all, code) => all + (TURNS[code] ?? 0), 0)) * TURN, fade = Math.exp(-seconds / TURN_EASE_S);
    this.#turning = turn + (this.#turning - turn) * fade;
    if (!turn && Math.abs(this.#turning) < 0.02) this.#turning = 0;
    this.#yaw += this.#turning * seconds;
    // Two keys at once are no faster than one.
    const cos = Math.cos(this.#yaw), sin = Math.sin(this.#yaw), ahead = forward + this.#stick.forward, aside = right + this.#stick.right, size = Math.max(1, Math.hypot(ahead, aside));
    const wish = { x: (ahead * cos - aside * sin) / size, y: (ahead * sin + aside * cos) / size };
    this.#at = this.#gait.advance(seconds, this.#at, detour(this.#at, wish, floor.step), floor.step);
    return !!ahead || !!aside || !!turn || !!this.#turning || this.#gait.moving;
  }

  #listen(on: boolean) {
    const change = on ? "addEventListener" : "removeEventListener", win = this.#win, canvas = this.#canvas;
    win[change]("keydown", this.#down as EventListener);
    win[change]("keyup", this.#up as EventListener);
    win[change]("blur", this.#away);
    canvas.ownerDocument[change]("visibilitychange", this.#away);
    canvas.ownerDocument[change]("focusin", this.#focus as EventListener);
    for (const [name, run] of [["pointerdown", this.#pressed], ["pointermove", this.#moved], ["pointerup", this.#released], ["pointercancel", this.#lost], ["lostpointercapture", this.#lost], ["pointerleave", this.#unaim], ["keydown", this.#keyed], ["focus", this.#keyed], ["blur", this.#keyed]] as const) canvas[change](name, run as EventListener);
  }

  readonly #down = (event: KeyboardEvent) => {
    // A Mac does not tell when a letter comes up again next to its command key.
    if (event.metaKey) this.#letGo();
    const code = event.code || event.key;
    if (event.ctrlKey || event.metaKey || event.altKey || !(code in WAYS || code in TURNS) || (event.target instanceof this.#win.Element && event.target.closest(FIELDS))) return;
    event.preventDefault();
    if (this.#held.has(code)) return;
    this.#takeOver();
    if (this.#frame) this.#advance();
    this.#held.add(code);
    this.#unaim();
    this.#wake();
  };
  /** The time a key was held counts to the moment it comes up, also when the picture is slower than that. */
  readonly #up = (event: KeyboardEvent) => {
    const code = event.code || event.key;
    if (!this.#held.has(code)) return;
    this.#advance();
    this.#held.delete(code);
  };
  #letGo() {
    if (!this.#held.size && !this.#stick.forward && !this.#stick.right) return;
    this.#advance();
    this.#held.clear();
    this.#stick = { forward: 0, right: 0 };
  }
  readonly #away = () => { this.#letGo(); this.#lost(); };
  /** An open list or a text field keeps the key that comes up in it to itself. */
  readonly #focus = (event: FocusEvent) => { if (event.target instanceof this.#win.Element && event.target.closest(FIELDS)) this.#letGo(); };

  /** The ring around the picture shows while the keyboard is in use, and goes with the next press of a mouse or finger. */
  readonly #keyed = ({ type }: Event) => { this.#canvas.classList.toggle("keyed", type === "keydown" || (type === "focus" && this.#canvas.matches(":focus-visible"))); };

  readonly #pressed = (event: PointerEvent) => {
    this.#canvas.classList.remove("keyed");
    this.#unaim();
    // The first finger on the screen has no other one beside it, also when one came up unnoticed.
    if (event.isPrimary) this.#touching.clear();
    this.#touching.add(event.pointerId);
    if (this.#press) {
      // Two fingers never look or walk, also not when one of them stays.
      this.#press.joined = true;
      return;
    }
    if (event.button !== 0 || this.#touching.size > 1) return;
    const { pointerId: pointer, clientX: x, clientY: y } = event;
    this.#press = { pointer, slop: event.pointerType === "touch" ? TOUCH_SLOP_PX : SLOP_PX, startX: x, startY: y, x, y, moved: false, joined: false };
    this.#canvas.setPointerCapture(pointer);
  };
  readonly #moved = (event: PointerEvent) => {
    const press = this.#press, { clientX: x, clientY: y } = event;
    if (!press && event.pointerType === "mouse") this.#aim(event);
    if (event.pointerId !== press?.pointer || press.joined) return;
    if (!press.moved && Math.hypot(x - press.startX, y - press.startY) <= press.slop) return;
    press.moved = true;
    this.#steers = false;
    this.#canvas.style.cursor = "grabbing";
    // The picture follows the pointer, as if held by it.
    const scale = this.#camera.fov * Math.PI / 180 / this.#canvas.clientHeight;
    this.#yaw -= (x - press.x) * scale;
    this.#pitch = Math.max(-STEEPEST, Math.min(STEEPEST, this.#pitch + (y - press.y) * scale));
    press.x = x;
    press.y = y;
    this.#show();
  };
  readonly #released = (event: PointerEvent) => {
    const press = this.#press;
    this.#lost(event);
    if (event.pointerId !== press?.pointer) return;
    if (!press.moved && !press.joined && event.button === 0) this.#click(event);
  };
  readonly #lost = (event?: Event) => {
    if (event) {
      const { pointerId } = event as PointerEvent;
      this.#touching.delete(pointerId);
      if (pointerId !== this.#press?.pointer) return;
    }
    this.#press = undefined;
    this.#canvas.style.cursor = "grab";
  };

  /** Shows where a click would lead, once per picture. While someone walks, nothing is aimed at. */
  #aim(event: PointerEvent) {
    this.#hover = event;
    this.#aiming ||= this.#win.requestAnimationFrame(() => {
      this.#aiming = 0;
      const floor = this.#floor, hover = this.#hover;
      if (!floor || !hover) return;
      const met = this.#frame ? undefined : this.#pointing.meet(hover.clientX, hover.clientY, false), plate = met && this.#switchIn(met);
      this.#point(plate, hover);
      const target = this.#frame || plate || met?.piece?.kind === "plate" ? undefined : this.#target(met), at = target && floor.route(this.#at, target)?.path.at(-1), room = at && floor.room(at);
      this.#picture.mark(room ? at : undefined);
      this.#app?.aims(room || undefined, hover.clientX, hover.clientY);
    });
  }
  /** The switch that a click there would press. */
  #switchIn({ plate }: Met): SwitchAt | undefined {
    const { id = "", module = -1 } = plate?.piece ?? {}, on = plate && this.#model.isOn(id, module);
    return on === undefined ? undefined : { plate: id, module, on };
  }
  #point(at: SwitchAt | undefined, { clientX, clientY }: { readonly clientX: number; readonly clientY: number }) {
    if (!at && !this.#pointed) return;
    this.#pointed = !!at;
    this.#canvas.style.cursor = at ? "pointer" : "grab";
    this.#app?.points?.(at, clientX, clientY);
  }
  readonly #unaim = () => {
    if (this.#aiming) this.#win.cancelAnimationFrame(this.#aiming);
    this.#aiming = 0;
    if (!this.#hover) return;
    this.#hover = undefined;
    this.#point(undefined, { clientX: 0, clientY: 0 });
    this.#picture.mark(undefined);
    this.#app?.aims(undefined, 0, 0);
  };

  /** Tells the app about a switch that was pressed. */
  switched(plate: string, module: number, on: boolean) {
    this.#app?.switched?.(plate, module, on);
    this.relabel();
  }
  /** Lamps changed, and the name beside a resting pointer follows. */
  relabel() {
    if (this.#hover) this.#aim(this.#hover);
  }

  #click(event: PointerEvent) {
    const met = this.#pointing.meet(event.clientX, event.clientY, event.pointerType === "touch"), pressed = met && this.#switchIn(met);
    if (pressed) {
      if (event.pointerType === "mouse") this.#hover = event;
      this.#picture.press?.(pressed.plate, pressed.module);
      return;
    }
    // Nobody who clicks a socket wants to walk into the wall behind it.
    if (met?.piece?.kind === "plate") return;
    const target = this.#target(met), route = target && this.#floor?.route(this.#at, target);
    if (!route) return;
    this.#app?.way(route.end);
    if (!this.#picture.still()) {
      this.#follow(route);
      return;
    }
    this.halt();
    this.#at = route.path.at(-1) ?? this.#at;
    this.#show();
  }

  /** The spot of the plan that a point of the picture stands for, with what was met there. */
  #target(met: Met | undefined): Point | undefined {
    const { origin, direction } = this.#pointing.ray.ray, { hit, piece } = met ?? {};
    if (!hit) {
      const ground = onPlane(origin, direction, this.#elevation / 1000, this.#picture.reach());
      return ground && { x: ground.x * 1000, y: ground.z * 1000 };
    }
    // The side of a wall, a window or a sofa stands for the floor in front of that side.
    const facing = hit.face && piece?.kind !== "floor" ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new Vector3();
    return { x: hit.point.x * 1000 + facing.x * IN_FRONT, y: hit.point.z * 1000 + facing.z * IN_FRONT };
  }
}
