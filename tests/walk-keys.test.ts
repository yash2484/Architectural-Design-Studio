import assert from "node:assert/strict";
import { test } from "node:test";
import { Object3D, PerspectiveCamera, Vector3 } from "three";
import { willowPlan } from "../fixtures/willow.ts";
import { analyze } from "../packages/plan/engine.ts";
import type { Point } from "../packages/plan/model.ts";
import { walkable } from "../packages/plan/walk.ts";
import type { BuildingModel } from "../studio/scene/building.ts";
import { Walk } from "../studio/scene/walk.ts";

const floor = walkable(willowPlan, analyze(willowPlan));

/** A walk that starts at Willow's front door and looks east along the hall, in a window whose clock and pictures the test controls. */
function enter() {
  let now = 0, asked = new Map<number, FrameRequestCallback>(), id = 0;
  const win = Object.assign(new EventTarget(), {
    Element: class {}, performance: { now: () => now },
    requestAnimationFrame: (work: FrameRequestCallback) => { asked.set(++id, work); return id; },
    cancelAnimationFrame: (id: number) => { asked.delete(id); },
  });
  const marks: (Point | undefined)[] = [], aims: (string | undefined)[] = [];
  const classes = new Set<string>(), canvas = Object.assign(new EventTarget(), {
    ownerDocument: Object.assign(new EventTarget(), { defaultView: win }), style: { cursor: "" }, clientHeight: 600,
    classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name), toggle: (name: string, on: boolean) => on ? classes.add(name) : classes.delete(name) },
    getAttribute: () => null, setAttribute() {}, setPointerCapture() {}, matches: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
  });
  const camera = new PerspectiveCamera(50, 1.5), walk = new Walk(canvas as unknown as HTMLCanvasElement, camera, { root: new Object3D() } as BuildingModel, { draw() {}, request() {}, reach: () => 100, still: () => false, mark: at => { marks.push(at); } });
  const { at } = floor.start("") ?? assert.fail(), told: { at: Point; yaw: number }[] = [];
  walk.start(floor, { at, towards: { x: at.x + 1000, y: at.y } }, 0, { room() {}, way() {}, stands: (at, yaw) => { told.push({ at, yaw }); }, aims: room => { aims.push(room); } });
  const send = (to: EventTarget, type: string, values: object) => to.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), values));
  return {
    /** Lets time pass at one picture every `each` seconds. */
    pass(seconds: number, each: number) {
      for (let left = seconds; left > 1e-9; left -= each) {
        now += Math.min(left, each) * 1000;
        const due = asked;
        asked = new Map();
        for (const work of due.values()) work(now);
      }
    },
    down: (code: string) => send(win, "keydown", { code }), up: (code: string) => send(win, "keyup", { code }), blur: () => send(win, "blur", {}),
    /** The first finger on the screen is the primary one. One that comes while another is down is not. */
    finger: (type: "down" | "move" | "up", pointerId: number, clientX: number, isPrimary = true) => send(canvas, `pointer${type}`, { pointerId, isPrimary, clientX, clientY: 500, button: 0, pointerType: "touch" }),
    click: (clientX: number, clientY: number) => { for (const type of ["down", "up"]) send(canvas, `pointer${type}`, { pointerId: 9, isPrimary: true, clientX, clientY, button: 0, pointerType: "mouse" }); },
    /** Where someone stands, in millimetres from the start. */
    get from() { return { x: camera.position.x * 1000 - at.x, y: camera.position.z * 1000 - at.y }; },
    /** The way of the view on the plan, where east is x and south is y. */
    get view() { const { x, z } = camera.getWorldDirection(new Vector3()); return { x, y: z }; },
    /** What the app was told last of where someone stands. */
    get told() { return told.at(-1) ?? assert.fail(); }, drop: (p: Point) => walk.drop(p),
    get idle() { return asked.size === 0; }, marks, aims, push: (forward: number, right: number) => walk.push(forward, right),
    mouse: (clientX: number, clientY: number) => send(canvas, "pointermove", { pointerId: 9, clientX, clientY, pointerType: "mouse" }),
  };
}

/** From sixty pictures a second to one that takes almost half a second, as when software draws. */
const PACES = [1 / 60, 0.45];

test("each key goes its own way, on a fast and on a slow machine", () => {
  for (const each of PACES) for (const [codes, x, y] of [[["KeyW", "ArrowUp"], 1, 0], [["KeyD", "ArrowRight"], 0, 1]] as const) for (const code of codes) {
    const walk = enter();
    walk.down(code);
    walk.pass(0.45, each);
    walk.up(code);
    walk.pass(1.8, each);
    const along = () => walk.from.x * x + walk.from.y * y, aside = () => Math.abs(walk.from.x * y) + Math.abs(walk.from.y * x), there = along();
    assert.ok(there > 200 && aside() < 1, `${code} at ${each} s: ${there}, ${aside()}`);
    assert.ok(walk.idle, "nothing more to draw");
    const back = { KeyW: "KeyS", ArrowUp: "ArrowDown", KeyD: "KeyA", ArrowRight: "ArrowLeft" }[code];
    walk.down(back);
    walk.pass(0.45, each);
    walk.up(back);
    walk.pass(1.8, each);
    assert.ok(along() < there - 200 && aside() < 1, `${back} at ${each} s goes back: ${along()}, ${aside()}`);
  }
});

test("Q turns to the left and E to the right, as far on a slow machine as on a fast one", () => {
  for (const [code, side] of [["KeyQ", -1], ["KeyE", 1]] as const) {
    const turned = PACES.map(each => {
      const walk = enter();
      walk.down(code);
      walk.pass(0.45, each);
      walk.up(code);
      walk.pass(1.8, each);
      assert.ok(walk.idle);
      return Math.atan2(walk.view.y, walk.view.x) * side;
    });
    for (const angle of turned) assert.ok(angle > 0.5 && Math.abs(angle - (turned[0] as number)) < 0.02, `${code}: ${turned}`);
  }
});

test("a walk stops when the window loses the keys, and the next key works", () => {
  for (const each of PACES) {
    const walk = enter();
    walk.down("KeyW");
    walk.pass(0.45, each);
    walk.blur();
    const { x } = walk.from;
    walk.pass(1.8, each);
    assert.ok(walk.idle, "it comes to rest although the key never came up");
    assert.ok(walk.from.x - x < 700, `${walk.from.x - x} mm further`);
    const rested = walk.from.x;
    walk.down("KeyS");
    walk.pass(0.45, each);
    assert.ok(walk.from.x < rested - 100, "there was room, so no wall had stopped the walk");
  }
});

test("one finger looks around, two do not, and the next touch looks again", () => {
  const walk = enter(), way = () => Math.atan2(walk.view.y, walk.view.x);
  walk.finger("down", 1, 100);
  walk.finger("move", 1, 200);
  const looked = way();
  assert.ok(looked < -0.1, "the picture follows the finger");
  walk.finger("down", 2, 400, false);
  walk.finger("move", 1, 300);
  walk.finger("move", 2, 500, false);
  walk.finger("up", 2, 500, false);
  walk.finger("move", 1, 350);
  assert.equal(way(), looked, "a second finger ends it");
  walk.finger("up", 1, 350);
  assert.equal(way(), looked, "and the end of a pinch is no tap");
  walk.finger("down", 3, 200);
  walk.finger("move", 3, 100);
  walk.finger("up", 3, 100);
  assert.ok(Math.abs(way()) < 1e-9, "back to where it was");
});

test("a tap walks, and two fingers that go up without moving do not, also when one of them comes back", () => {
  const tapped = enter();
  tapped.finger("down", 1, 450);
  tapped.finger("up", 1, 450);
  assert.ok(!tapped.idle, "a tap on the floor walks");
  const walk = enter(), way = () => Math.atan2(walk.view.y, walk.view.x), before = way();
  walk.finger("down", 1, 450);
  walk.finger("down", 2, 600, false);
  walk.finger("up", 1, 450);
  assert.ok(walk.idle, "two fingers do not walk");
  walk.finger("down", 3, 450, false);
  walk.finger("move", 3, 550, false);
  walk.finger("up", 3, 550, false);
  walk.finger("down", 4, 450, false);
  walk.finger("up", 4, 450, false);
  assert.ok(walk.idle && way() === before, "nor does the first one when it comes back while the second stays");
  walk.finger("up", 2, 600, false);
  walk.finger("down", 5, 450);
  walk.finger("up", 5, 450);
  assert.ok(!walk.idle, "the next tap walks again");
});

test("a thumb that rests beside the picture does not stop another finger from looking and walking", () => {
  // The picture hears nothing of the thumb, only that the next finger is not the first one on the screen.
  const walk = enter(), way = () => Math.atan2(walk.view.y, walk.view.x), ahead = way();
  walk.finger("down", 2, 100, false);
  walk.finger("move", 2, 200, false);
  walk.finger("up", 2, 200, false);
  const looked = way();
  assert.ok(looked < ahead - 0.1, "the picture follows the finger");
  walk.finger("down", 3, 450, false);
  walk.finger("down", 4, 600, false);
  walk.finger("move", 3, 550, false);
  walk.finger("up", 3, 550, false);
  walk.finger("up", 4, 600, false);
  assert.equal(way(), looked, "two fingers on the picture still do nothing");
  walk.finger("down", 5, 450, false);
  walk.finger("up", 5, 450, false);
  assert.ok(!walk.idle, "a tap walks");
});

test("the app hears of every step and turn, and of the place where someone is set down", () => {
  const walk = enter(), start = walk.told;
  assert.equal(start.yaw, 0);
  walk.down("KeyW");
  walk.pass(0.45, 1 / 60);
  assert.ok(walk.told.at.x > start.at.x + 200 && Math.abs(walk.told.at.x - start.at.x - walk.from.x) < 1e-6);
  // Set down in the middle of a step, someone stands still and has the best view of that place, wherever they looked before.
  walk.finger("down", 1, 450);
  walk.finger("move", 1, 440);
  walk.finger("up", 1, 440);
  assert.ok(walk.told.yaw > 0);
  const { towards } = floor.drop({ x: 4000, y: 5000 }) ?? assert.fail();
  assert.equal(walk.drop({ x: 4000, y: 5000 }), true);
  assert.deepEqual(walk.told, { at: { x: 4000, y: 5000 }, yaw: Math.atan2(towards.y - 5000, towards.x - 4000) });
  walk.pass(1, 1 / 60);
  assert.deepEqual(walk.told.at, { x: 4000, y: 5000 }, "the key that was down is forgotten");
  // Right in front of the east wall the view turns into the room, and outside nothing happens.
  assert.equal(walk.drop({ x: 10_600, y: 3950 }), true);
  assert.ok(Math.cos(walk.told.yaw) < 0 && walk.view.x < 0);
  const last = walk.told;
  assert.equal(walk.drop({ x: -4000, y: 2000 }), false);
  assert.equal(walk.told, last);
  // Steps never turn the head, wherever they lead.
  walk.down("KeyD");
  walk.pass(3, 1 / 60);
  walk.up("KeyD");
  assert.ok(walk.told.at.y !== last.at.y || walk.told.at.x !== last.at.x);
  assert.equal(walk.told.yaw, last.yaw);
});

test("who walks straight into the end of the hall table goes around it, and a wall still stops them", () => {
  for (const each of PACES) {
    const walk = enter();
    walk.down("KeyW");
    walk.pass(4, each);
    assert.ok(walk.from.x > 3000, `${walk.from.x} mm along the hall at ${each} s`);
    assert.ok(Math.abs(walk.view.y) < 1e-9, "the view stays straight");
  }
  const walk = enter();
  walk.down("KeyA");
  walk.pass(3, 1 / 60);
  walk.up("KeyA");
  walk.pass(1, 1 / 60);
  const { x, y } = walk.from;
  walk.down("KeyA");
  walk.pass(2, 1 / 60);
  assert.ok(Math.hypot(walk.from.x - x, walk.from.y - y) < 1, "in front of a wall there is nothing to go around");
});

test("a stick walks as fast as it is pushed, in any direction, and stops when it is let go", () => {
  const far = (forward: number, right: number) => { const walk = enter(); walk.push(forward, right); walk.pass(0.4, 1 / 60); const { x, y } = walk.from; walk.push(0, 0); walk.pass(1.5, 1 / 60); assert.ok(walk.idle); return { x, y }; };
  const full = far(1, 0), half = far(0.5, 0), slanted = far(0.8, 0.6);
  assert.ok(full.x > 300 && Math.abs(half.x / full.x - 0.5) < 0.05, `${half.x} of ${full.x}`);
  assert.ok(Math.abs(slanted.y / slanted.x - 0.75) < 0.05 && slanted.y > 0, "to the right is south");
  const walk = enter();
  walk.push(1, 0);
  walk.pass(0.3, 1 / 60);
  walk.finger("down", 2, 450, false);
  walk.finger("move", 2, 500, false);
  assert.ok(Math.atan2(walk.view.y, walk.view.x) < 0, "another finger looks around meanwhile");
  walk.blur();
  walk.pass(1.5, 1 / 60);
  assert.ok(walk.idle, "a stick does not keep walking in a window that is gone");
});

test("the mouse marks the free spot under it and names its room, and nothing is marked while someone walks", () => {
  const walk = enter();
  walk.mouse(450, 500);
  walk.pass(0.05, 1 / 60);
  const at = walk.marks.at(-1) ?? assert.fail();
  assert.ok(floor.free(at) && floor.room(at) === walk.aims.at(-1) && walk.aims.at(-1) === "hall", `${at.x}, ${at.y}`);
  walk.down("KeyS");
  assert.deepEqual([walk.marks.at(-1), walk.aims.at(-1)], [undefined, undefined]);
  walk.mouse(450, 510);
  walk.pass(0.1, 1 / 60);
  assert.equal(walk.marks.at(-1), undefined);
});

test("a click leads to the marked spot, also where furniture is in the way", () => {
  let marked = 0;
  for (let x = 30; x < 900; x += 60) for (const y of [320, 360, 420, 524, 548, 566]) {
    const walk = enter();
    walk.mouse(x, y);
    walk.pass(0.02, 1 / 60);
    const mark = walk.marks.at(-1);
    if (!mark) continue;
    walk.click(x, y);
    walk.pass(30, 1 / 20);
    const { at } = walk.told;
    assert.ok(Math.hypot(at.x - mark.x, at.y - mark.y) < 1, `${x}, ${y}: marked ${mark.x}, ${mark.y} and went to ${at.x}, ${at.y}`);
    marked++;
  }
  assert.ok(marked > 20, String(marked));
});
