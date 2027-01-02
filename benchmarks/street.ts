// How fast a walk is with the building and the street around an apartment, next to the same home as a house.
// Needs a real graphics card and a quiet computer, so it is not part of `npm run check`. Reports numbers and has no limits.
import { existsSync } from "node:fs";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { preview } from "vite";

/** The window of a laptop with a screen of 2256 by 1504 at 150%. */
const WINDOW = { viewport: { width: 1504, height: 900 }, deviceScaleFactor: 1.5 };
/** An ordinary home connection that is not fast: 10 Mbit/s with 40 ms of delay. */
const SLOW = { offline: false, latency: 40, downloadThroughput: 1_250_000, uploadThroughput: 250_000 };
const ROUNDS = 2, TURN = 2000, SWITCH = 2500;
/** With more than this part of the processor in use by others, the numbers say nothing about the app. */
const BUSY = 0.25;

type Gauge = { gaps: number[]; costs: number[]; calls: number; faces: number[]; bytes: number; force: boolean; count: boolean };
declare global { interface Window { gauge: Gauge } }

/** Runs in the page before the app. Notes the time between pictures, the uploads of the street, and on request what each picture costs up to its last pixel. */
function watch() {
  localStorage.setItem("plan-studio-welcomed", "yes");
  const gauge: Gauge = { gaps: [], costs: [], calls: 0, faces: [], bytes: 0, force: false, count: false }, proto = WebGL2RenderingContext.prototype, pixel = new Uint8Array(4);
  window.gauge = gauge;
  let drawn = 0, used: WebGL2RenderingContext | undefined;
  const { drawElements, drawArrays, texSubImage2D, texImage2D } = proto;
  proto.drawElements = function (...all) { drawn++; used = this; drawElements.apply(this, all); };
  proto.drawArrays = function (...all) { drawn++; used = this; drawArrays.apply(this, all); };
  const upload = (target: number, level: unknown, source: unknown) => {
    if (target < 0x8515 || target > 0x851a || level !== 0 || !(source instanceof HTMLImageElement || source instanceof ImageBitmap)) return;
    gauge.faces.push(performance.now());
    gauge.bytes += source.width * source.height * 4 * 4 / 3;
  };
  proto.texSubImage2D = function (this: WebGL2RenderingContext, ...all: unknown[]) { (texSubImage2D as (...all: unknown[]) => void).apply(this, all); upload(all[0] as number, all[1], all.at(-1)); } as typeof texSubImage2D;
  proto.texImage2D = function (this: WebGL2RenderingContext, ...all: unknown[]) { (texImage2D as (...all: unknown[]) => void).apply(this, all); upload(all[0] as number, all[1], all.at(-1)); } as typeof texImage2D;
  /** Reading one pixel waits for everything that was asked of the graphics card. */
  const finish = (gl: WebGL2RenderingContext) => {
    const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
  };
  const ask = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = run => ask(time => {
    if (!gauge.force) { run(time); return; }
    if (used) finish(used);
    const from = performance.now();
    drawn = 0;
    run(time);
    if (drawn && used) { finish(used); gauge.costs.push(performance.now() - from); gauge.calls = Math.max(gauge.calls, drawn); }
  });
  let last = performance.now();
  const beat = () => { const now = performance.now(); if (gauge.count) gauge.gaps.push(now - last); last = now; ask(beat); };
  ask(beat);
}

const at = (sorted: readonly number[], part: number) => sorted[Math.floor((sorted.length - 1) * part)] ?? Number.NaN;
const sum = (values: readonly number[]) => { const all = [...values].sort((a, b) => a - b); return { half: at(all, 0.5), most: at(all, 0.95), worst: at(all, 1), count: all.length }; };
const rows = new Map<string, Map<string, number[]>>();
const note = (kind: string, what: string, value: number) => { const row = rows.get(what) ?? new Map<string, number[]>(); rows.set(what, row); row.set(kind, [...row.get(kind) ?? [], value]); };

/** Between two pictures while something happens. The first two belong to what was before. */
async function gaps(page: Page, doing: () => Promise<unknown>) {
  await page.evaluate(() => { window.gauge.gaps = []; window.gauge.count = true; });
  await doing();
  return sum((await page.evaluate(() => { window.gauge.count = false; return window.gauge.gaps; })).slice(2));
}
const turn = async (page: Page, time = TURN) => { await page.locator("#scene canvas").focus(); await page.keyboard.down("e"); await page.waitForTimeout(time); await page.keyboard.up("e"); };
/** Milliseconds from a click until all six sides of the street are on the graphics card. */
async function until(page: Page, button: string) {
  const { had, from } = await page.evaluate(() => ({ had: window.gauge.faces.length, from: performance.now() }));
  await page.click(button);
  await page.waitForFunction(count => window.gauge.faces.length >= count, had + 6, { polling: 50 });
  return (await page.evaluate(() => window.gauge.faces.at(-1) as number)) - from;
}
async function open(browser: Browser, url: string, kind: "house" | "apartment", slow = false) {
  const page = await (await browser.newContext(WINDOW)).newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", error => { throw error; });
  await page.addInitScript(watch);
  await page.goto(url);
  await page.locator("#element option").nth(1).waitFor({ state: "attached" });
  await page.click("#plan-options");
  await page.click("#new");
  await page.locator("#starts input[value=banyan]").check();
  await page.click("#confirm");
  await page.locator("#starts").waitFor({ state: "hidden" });
  await page.locator("label", { has: page.locator(`input[name=home][value=${kind}]`) }).click();
  await page.waitForTimeout(500);
  if (slow) await (await page.context().newCDPSession(page)).send("Network.emulateNetworkConditions", SLOW);
  return page;
}
async function speed(page: Page, kind: string) {
  const street = kind === "apartment";
  const start = await gaps(page, async () => {
    if (street) note(kind, "walk until the street shows, ms", await until(page, "#walk")); else await page.click("#walk");
    await page.waitForTimeout(street ? 1500 : 3500);
  });
  note(kind, "start of the first walk, longest freeze, ms", start.worst);
  for (const hour of ["day", "evening"]) {
    if (hour === "evening") {
      const first = await gaps(page, async () => { await page.click("#walk-evening"); await page.waitForTimeout(SWITCH); });
      note(kind, "first switch to evening, longest freeze, ms", first.worst);
    }
    for (const room of ["Living room", "Outside"]) {
      await page.locator("#walk-room").selectOption({ label: room });
      await page.waitForTimeout(400);
      // The first turn draws everything once, as somebody who has just looked around has done.
      await turn(page, 500);
      const { half, most, worst } = await gaps(page, () => turn(page));
      note(kind, `${hour}, ${room}: between pictures, half, ms`, half);
      note(kind, `${hour}, ${room}: between pictures, 95%, ms`, most);
      note(kind, `${hour}, ${room}: between pictures, worst, ms`, worst);
      await page.evaluate(() => { window.gauge.costs = []; window.gauge.calls = 0; window.gauge.force = true; });
      await turn(page, 1000);
      const { costs, calls } = await page.evaluate(() => { window.gauge.force = false; return window.gauge; });
      note(kind, `${hour}, ${room}: one picture, half, ms`, sum(costs).half);
      note(kind, `${hour}, ${room}: draw calls`, calls);
    }
  }
  await page.click("#walk-evening");
  await page.waitForTimeout(600);
  note(kind, "second switch to evening, longest freeze, ms", (await gaps(page, async () => { await page.click("#walk-evening"); await page.waitForTimeout(1000); })).worst);
  note(kind, "pictures of the street on the graphics card, MB (calculated)", await page.evaluate(() => window.gauge.bytes) / 1e6);
}

/** How much of the processor is in use, from 0 to 1, while this waits. */
async function load() {
  const read = () => cpus().reduce((all, { times: { user, nice, sys, irq, idle } }) => ({ busy: all.busy + user + nice + sys + irq, idle: all.idle + idle }), { busy: 0, idle: 0 });
  const from = read();
  await new Promise(done => setTimeout(done, 3000));
  const to = read(), busy = to.busy - from.busy;
  return busy / (busy + to.idle - from.idle);
}

const busy = await load();
if (busy > BUSY && !process.argv.includes("--anyway")) throw new Error(`Other programs use ${Math.round(busy * 100)}% of the processor. Close them first, or add --anyway and do not trust the numbers.`);
const root = fileURLToPath(new URL("../studio", import.meta.url));
if (!existsSync(`${root}/dist/index.html`)) throw new Error("Run npm run build first.");
const server = await preview({ root, logLevel: "warn", preview: { host: "127.0.0.1", port: 5410 } });
const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("The preview server has no local address.");
  const battery = await browser.newPage(), probe = await browser.newPage();
  await battery.goto(url);
  const card = await probe.evaluate(() => { const gl = document.createElement("canvas").getContext("webgl2"), info = gl?.getExtension("WEBGL_debug_renderer_info"); return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ""; });
  await probe.close();
  if (!card || /SwiftShader|llvmpipe|Basic Render/i.test(card)) throw new Error(`This needs a real graphics card, and the browser has "${card}".`);
  console.log(`${card}\nChromium ${browser.version()}, ${WINDOW.viewport.width} x ${WINDOW.viewport.height} at ${WINDOW.deviceScaleFactor}, ${ROUNDS} rounds`);
  const charging = await battery.evaluate(async () => { const power = await (navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> }).getBattery?.(); return power ? power.charging : undefined; });
  await battery.close();
  console.log(`${Math.round(busy * 100)}% of the processor in use before the start, ${charging === undefined ? "power unknown" : charging ? "plugged in" : "on battery"}\n`);
  for (let round = 0; round < ROUNDS; round++) for (const kind of ["house", "apartment"] as const) {
    const page = await open(browser, url, kind);
    await speed(page, kind);
    await page.context().close();
  }
  const page = await open(browser, url, "apartment", true);
  note("apartment", "10 Mbit/s: walk until the street shows, ms", await until(page, "#walk"));
  note("apartment", "10 Mbit/s: evening until the street shows, ms", await until(page, "#walk-evening"));
  await page.context().close();
  const show = (values?: readonly number[]) => (values?.map(value => value.toFixed(value < 100 ? 1 : 0)).join(" / ") ?? "-").padStart(16);
  console.log(`${"".padEnd(64)}${"as a house".padStart(16)}${"as an apartment".padStart(18)}`);
  for (const [what, row] of rows) console.log(`${what.padEnd(64)}${show(row.get("house"))}  ${show(row.get("apartment"))}`);
} finally {
  await browser.close();
  await server.close();
}
