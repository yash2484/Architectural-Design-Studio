import { Euler, type PerspectiveCamera, type Quaternion, Raycaster, Vector2, Vector3 } from "three";
import type { Point } from "../../packages/plan/model.ts";
import { BODY_MM, type Route, type Stand, type Walkable } from "../../packages/plan/walk.ts";
import { onPlane } from "./aim.ts";
import type { BuildingModel } from "./building.ts";
import { fieldOfView, Gait, inParts, Stroll, turnTo } from "./gait.ts";

/** What the app hears during a walk. */
export interface WalkApp {
  /** The room someone is in now, `""` outside. `going` tells that a chosen way still leads on. Also called when such a way ends. */
  room(id: string, going: boolean): void;
  /** Where a click leads: `there`, `beside` something, or only as near as possible because the place is `cut off`. */
  way(end: Route["end"]): void;
}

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
const LABEL = "The home at eye level. W A S D or the arrow keys walk, Q and E turn, Escape leaves. Drag to look around, click the floor to walk there. The list of rooms goes to any room.";

interface Press { readonly pointer: number; readonly slop: number; readonly startX: number; readonly startY: number; x: number; y: number; moved: boolean }

/** A walk through the home at eye level. It moves the camera and nothing else, and gives it back as it was. */
export class Walk {
  readonly #canvas: HTMLCanvasElement;
  readonly #camera: PerspectiveCamera;
  readonly #model: BuildingModel;
  readonly #picture: Picture;
  readonly #win: Window & typeof globalThis;
  readonly #ray = new Raycaster();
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
  /** Where to look at the end of a route to a room. */
  #facing: number | undefined;
  #press: Press | undefined;
  #room: string | undefined;
  #frame = 0;
  #last = 0;
  #changed = false;
  /** A route ended, which the app has not heard yet. */
  #arrived = false;

  constructor(canvas: HTMLCanvasElement, camera: PerspectiveCamera, model: BuildingModel, picture: Picture) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#model = model;
    this.#picture = picture;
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
    this.#before = this.#floor = this.#app = undefined;
  }

  /** Stands still until the next key or click. */
  halt() {
    this.#held.clear();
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

  /** Walks to a room, or goes there at once when no way leads to it. Returns false when it has no place to stand. */
  go(room: string): boolean {
    const floor = this.#floor, stand = floor?.spot(room), route = stand && floor?.route(this.#at, stand.at);
    if (!stand) return false;
    if (route?.end === "there" && !this.#picture.still()) this.#follow(route, Math.atan2(stand.towards.y - stand.at.y, stand.towards.x - stand.at.x));
    else this.#stand(stand);
    return true;
  }

  /** Stands somewhere at once. */
  #stand({ at, towards, height }: Stand) {
    const x = towards.x - at.x, y = towards.y - at.y;
    this.halt();
    this.#at = at;
    this.#yaw = Math.atan2(y, x);
    this.#pitch = height === undefined ? 0 : Math.max(-0.5, Math.atan2(height - BODY_MM.eye, Math.hypot(x, y)));
    this.#show();
  }

  #follow({ path }: Route, facing?: number) {
    const { x, y } = this.#gait.velocity, speed = this.#stroll ? this.#stroll.velocity : { x, y }, way = new Stroll(path), next = way.ahead(100), far = Math.hypot(next.x - this.#at.x, next.y - this.#at.y);
    // What is already going the right way carries on.
    const along = far ? Math.max(0, (speed.x * (next.x - this.#at.x) + speed.y * (next.y - this.#at.y)) / far) : 0;
    this.#gait.velocity = { x: 0, y: 0 };
    this.#held.clear();
    this.#stroll = new Stroll(path, along);
    this.#facing = facing;
    this.#steers = way.length > AHEAD || facing !== undefined;
    this.#wake();
  }

  /** Ends a route. A key goes on at the same speed. */
  #takeOver() {
    if (!this.#stroll) return;
    this.#gait.velocity = this.#stroll.velocity;
    this.#stroll = undefined;
    this.#tell();
  }

  /** Puts the camera where the person stands. */
  #show(now = false) {
    const { position, quaternion } = this.#camera, { x, y } = this.#at;
    position.set(x / 1000, (this.#elevation + BODY_MM.eye) / 1000, y / 1000);
    quaternion.setFromEuler(new Euler(this.#pitch, Math.atan2(-Math.cos(this.#yaw), -Math.sin(this.#yaw)), 0, "YXZ"));
    const room = this.#floor?.room(this.#at);
    if (this.#arrived || (room !== undefined && room !== this.#room)) {
      this.#room = room ?? this.#room;
      this.#arrived = false;
      this.#tell();
    }
    if (now) this.#picture.draw();
    // A running walk draws with its next step.
    else if (this.#frame) this.#changed = true;
    else this.#picture.request();
  }

  #tell() { if (this.#room !== undefined) this.#app?.room(this.#room, !!this.#stroll); }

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
    let share = 1, turning = false;
    if (this.#steers) {
      const { x, y } = stroll.ahead(AHEAD), arriving = stroll.left < AHEAD && this.#facing !== undefined;
      if (arriving || stroll.left > 1) {
        const off = turnTo(this.#yaw, arriving ? this.#facing as number : Math.atan2(y - this.#at.y, x - this.#at.x)), most = STEER * seconds;
        this.#yaw += Math.max(-most, Math.min(most, off * (1 - Math.exp(-seconds / STEER_EASE_S))));
        turning = arriving && Math.abs(off) > 0.01;
        // Nobody walks fast while turning around. At the end of the way the eyes turn first.
        if (!arriving) share = Math.max(0.15, Math.cos(off));
      }
    }
    stroll.advance(seconds, share);
    this.#at = stroll.ahead();
    if (!stroll.done || turning) return true;
    this.#stroll = undefined;
    this.#arrived = this.#changed = true;
    return false;
  }

  #byKeys(floor: Walkable, seconds: number): boolean {
    const ways = [...this.#held].map(code => WAYS[code] ?? [0, 0]), sum = (k: 0 | 1) => Math.sign(ways.reduce((all, way) => all + way[k], 0)), forward = sum(0), right = sum(1);
    const turn = Math.sign([...this.#held].reduce((all, code) => all + (TURNS[code] ?? 0), 0)) * TURN, fade = Math.exp(-seconds / TURN_EASE_S);
    this.#turning = turn + (this.#turning - turn) * fade;
    if (!turn && Math.abs(this.#turning) < 0.02) this.#turning = 0;
    this.#yaw += this.#turning * seconds;
    // Two keys at once are no faster than one.
    const cos = Math.cos(this.#yaw), sin = Math.sin(this.#yaw), size = Math.hypot(forward, right) || 1;
    this.#at = this.#gait.advance(seconds, this.#at, { x: (forward * cos - right * sin) / size, y: (forward * sin + right * cos) / size }, floor.step);
    return !!forward || !!right || !!turn || !!this.#turning || this.#gait.moving;
  }

  #listen(on: boolean) {
    const change = on ? "addEventListener" : "removeEventListener", win = this.#win, canvas = this.#canvas;
    win[change]("keydown", this.#down as EventListener);
    win[change]("keyup", this.#up as EventListener);
    win[change]("blur", this.#away);
    canvas.ownerDocument[change]("visibilitychange", this.#away);
    canvas.ownerDocument[change]("focusin", this.#focus as EventListener);
    for (const [name, run] of [["pointerdown", this.#pressed], ["pointermove", this.#moved], ["pointerup", this.#released], ["pointercancel", this.#lost], ["lostpointercapture", this.#lost]] as const) canvas[change](name, run as EventListener);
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
    if (!this.#held.size) return;
    this.#advance();
    this.#held.clear();
  }
  readonly #away = () => { this.#letGo(); this.#lost(); };
  /** An open list or a text field keeps the key that comes up in it to itself. */
  readonly #focus = (event: FocusEvent) => { if (event.target instanceof this.#win.Element && event.target.closest(FIELDS)) this.#letGo(); };

  readonly #pressed = (event: PointerEvent) => {
    if (this.#press) {
      // A second finger never looks or walks, and with it the first one no longer means a tap.
      this.#press.moved = true;
      return;
    }
    if (event.button !== 0) return;
    const { pointerId: pointer, clientX: x, clientY: y } = event;
    this.#press = { pointer, slop: event.pointerType === "touch" ? TOUCH_SLOP_PX : SLOP_PX, startX: x, startY: y, x, y, moved: false };
    this.#canvas.setPointerCapture(pointer);
  };
  readonly #moved = (event: PointerEvent) => {
    const press = this.#press, { clientX: x, clientY: y } = event;
    if (event.pointerId !== press?.pointer) return;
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
    if (event.pointerId !== press?.pointer) return;
    this.#lost();
    if (!press.moved && event.button === 0) this.#click(event);
  };
  readonly #lost = (event?: Event) => {
    if (event && (event as PointerEvent).pointerId !== this.#press?.pointer) return;
    this.#press = undefined;
    this.#canvas.style.cursor = "grab";
  };

  #click({ clientX, clientY }: PointerEvent) {
    const target = this.#target(clientX, clientY), route = target && this.#floor?.route(this.#at, target);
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

  /** The spot of the plan that a point of the picture stands for. */
  #target(clientX: number, clientY: number): Point | undefined {
    const { left, top, width, height } = this.#canvas.getBoundingClientRect(), { origin, direction } = this.#ray.ray;
    this.#camera.updateMatrixWorld();
    this.#ray.setFromCamera(new Vector2((clientX - left) / width * 2 - 1, 1 - (clientY - top) / height * 2), this.#camera);
    this.#ray.near = this.#camera.near;
    const hit = this.#ray.intersectObject(this.#model.root, true)[0], piece = hit && this.#model.pick(hit);
    if (!hit) {
      const ground = onPlane(origin, direction, this.#elevation / 1000, this.#picture.reach());
      return ground && { x: ground.x * 1000, y: ground.z * 1000 };
    }
    // The side of a wall, a window or a sofa stands for the floor in front of that side.
    const facing = hit.face && piece?.kind !== "floor" ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new Vector3();
    return { x: hit.point.x * 1000 + facing.x * IN_FRONT, y: hit.point.z * 1000 + facing.z * IN_FRONT };
  }
}
