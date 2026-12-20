import { type Box, furniture } from "../fixtures/willow.ts";
import type {FurnitureKind} from '../packages/plan/model.ts';

// Top-down furnishing art for the plan editor, in absolute mm from the upper-left inside corner.
// Each solid part draws three passes: a paper wipeout, a `finish` paint and a graphite outline.
// Draft mode hides `.finish` and whitens the other fills, so parts still occlude cleanly.

type Attrs = Record<string, string | number>;
const INK = "#3b3f3d";
const SOFT = "#7f817b";
const PAPER = "#fdfcf9";
const C = {
  oak: "#f4efe6", seam: "#e4dbcb", figure: "#ece4d6", wood: "#efe6d6", woodGrain: "#e1d4bd",
  stone: "#f2f1ec", vein: "#e2e0d8", tile: "#eef1ec", tile2: "#eaede7", grout: "#d7dcd4",
  linen: "#f3eee5", linenT: "#e4dccd", sage: "#d9e0d3", sageT: "#c5cfbe", clay: "#ead6c6",
  clayT: "#dbbca7", carpet: "#efeee9", carpetT: "#e2e0d8", pot: "#eadacb", water: "#e8eeec",
  shade: "#f8f4ea", metal: "#e8e7e2", screen: "#5b605f",
} as const;
const LEAVES = ["#b8c6af", "#a7b89f", "#c8d3bf"] as const;
const SAGE = "url(#art-weave-sage)";
const CLAY = "url(#art-weave-clay)";
const OAT = "url(#art-weave-linen)";
const GRAIN = "url(#art-grain)";

const num = (v: number) => String(Math.round(v * 10) / 10);
const attrs = (a: Attrs) =>
  Object.entries(a).map(([k, v]) => ` ${k}="${typeof v === "number" ? num(v) : v}"`).join("");
/** Path data with every interpolated number rounded to 0.1 mm. */
const d = (s: TemplateStringsArray, ...v: number[]) =>
  s.reduce((out, chunk, i) => out + chunk + (i < v.length ? num(v[i] ?? 0) : ""), "");
const el = (tag: string, a: Attrs) => `<${tag}${attrs(a)}/>`;
const rect = (x: number, y: number, width: number, height: number, rx = 0, a: Attrs = {}) =>
  el("rect", rx ? { x, y, width, height, rx, ...a } : { x, y, width, height, ...a });
const circle = (cx: number, cy: number, r: number, a: Attrs = {}) => el("circle", { cx, cy, r, ...a });
const ellipse = (cx: number, cy: number, rx: number, ry: number) => el("ellipse", { cx, cy, rx, ry });
const path = (dd: string, a: Attrs = {}) => el("path", { d: dd, ...a });
const g = (body: string, a: Attrs = {}) => `<g${attrs(a)}>${body}</g>`;
const place = (x: number, y: number, rotate = 0, scale = 1) =>
  `translate(${num(x)} ${num(y)})${rotate ? ` rotate(${num(rotate)})` : ""}${scale === 1 ? "" : ` scale(${scale})`}`;
const at = (x: number, y: number, body: string, rotate = 0, scale = 1) =>
  g(body, { transform: place(x, y, rotate, scale) });
/** Stable pseudo-random value in [0, 1) so hand-placed variety survives re-renders. */
const rnd = (k: number) => {
  const s = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const paint = (shapes: string, fill: string) => shapes.replaceAll("/>", ` fill="${fill}"/>`);
const finish = (s: string) => g(s, { class: "finish" });
const ink = (s: string, w = 16, stroke = INK, dash = "") =>
  g(paint(s, "none"), {
    stroke, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round",
    ...(dash ? { "stroke-dasharray": dash } : {}),
  });
const fine = (s: string, w = 10, dash = "") => ink(s, w, SOFT, dash);
const part = (s: string, fill: string, w = 16) =>
  g(s, { fill: PAPER }) + (fill === PAPER ? "" : finish(paint(s, fill))) + ink(s, w);

function fixture(i: number): Box {
  const box = furniture[i];
  if (!box) throw new Error(`Missing Willow fixture ${i}`);
  return box;
}

function defs(): string {
  const pat = (id: string, w: number, h: number, body: string, extra: Attrs = {}) =>
    `<pattern${attrs({ id: `art-${id}`, width: w, height: h, patternUnits: "userSpaceOnUse", ...extra })}>${body}</pattern>`;
  const lines = (dd: string, stroke: string, w: number) =>
    path(dd, { fill: "none", stroke, "stroke-width": w, "stroke-linecap": "round" });
  const weave = (id: string, base: string, thread: string, q = 96) => {
    const run = (x: number, y: number, across: boolean) => [0.25, 0.5, 0.75].map(t =>
      across ? d`M${x + 12} ${y + q * t}H${x + q - 12}` : d`M${x + q * t} ${y + 12}V${y + q - 12}`).join("");
    return pat(id, 2 * q, 2 * q, rect(0, 0, 2 * q, 2 * q, 0, { fill: base }) +
      lines(run(0, 0, true) + run(q, 0, false) + run(0, q, false) + run(q, q, true), thread, 9));
  };
  const joints = [[600, 1800], [150, 1350], [1000, 2150], [450, 1650], [1200, 2300]] as const;
  const boards = joints.map(([a, b], i) => d`M0 ${i * 180}H2400M${a} ${i * 180}v180M${b} ${i * 180}v180`);
  const figure = joints.map((_, i) =>
    d`M40 ${i * 180 + 58}c400-12 800 10 1160 0s720-10 1160 6M90 ${i * 180 + 124}c500 12 900-10 1400 2`);
  let tufts = "";
  for (let k = 21; k < 500; k += 42) tufts += `M10 ${k}H490M510 ${500 + k}H990M${500 + k} 10V490M${k} 510V990`;
  return `<defs>${[
    pat("oak", 2400, 900, rect(0, 0, 2400, 900, 0, { fill: C.oak }) + lines(figure.join(""), C.figure, 6) +
      lines(boards.join(""), C.seam, 7)),
    pat("tile", 600, 600, rect(0, 0, 600, 600, 0, { fill: C.tile }) + rect(300, 0, 300, 300, 0, { fill: C.tile2 }) +
      rect(0, 300, 300, 300, 0, { fill: C.tile2 }) + lines("M0 0H600M0 300H600M0 0V600M300 0V600", C.grout, 8)),
    pat("carpet", 1000, 1000, rect(0, 0, 1000, 1000, 0, { fill: C.carpet }) + lines(tufts, C.carpetT, 9) +
      lines("M0 0H1000M0 500H1000M0 0V1000M500 0V1000", C.seam, 6)),
    pat("grain", 760, 150, rect(0, 0, 760, 150, 0, { fill: C.wood }) +
      lines("M0 22c190-9 390 9 760 0M0 62c250 11 510-11 760 0M0 99c210-7 530 9 760 0M0 132c300 8 460-8 760 0",
        C.woodGrain, 6)),
    '<pattern id="art-grain-v" href="#art-grain" patternTransform="rotate(90)"/>',
    pat("stone", 1400, 1400, rect(0, 0, 1400, 1400, 0, { fill: C.stone }) + lines(
      "M-100 300C300 180 600 520 1000 380S1400 260 1500 330M200 1500C380 1100 700 1000 1100 900S1300 760 1500 700M600-100C700 200 900 300 1500 520",
      C.vein, 7)),
    pat("linen", 44, 44, rect(0, 0, 44, 44, 0, { fill: C.linen }) + lines("M-4 22H48", C.linenT, 6),
      { patternTransform: "rotate(38)" }),
    pat("keys", 36, 34, rect(0, 0, 36, 34, 0, { fill: "#f6f5f1" }) + rect(3, 3, 30, 28, 6, { fill: "#e2e0da" })),
    pat("boucle", 64, 64, rect(0, 0, 64, 64, 0, { fill: "#efe9df" }) + circle(16, 16, 9, { fill: "#e0d7c8" }) +
      circle(48, 48, 9, { fill: "#e0d7c8" }) + circle(48, 16, 6, { fill: "#e7e0d3" }) + circle(16, 48, 6, { fill: "#e7e0d3" })),
    weave("weave-sage", C.sage, C.sageT), weave("weave-clay", C.clay, C.clayT), weave("weave-linen", C.linen, C.linenT),
  ].join("")}</defs>`;
}

// Soft goods and small objects -------------------------------------------------------------

function rug([x, y, w, h]: Box, field: string, border: string, fringe = true): string {
  const b = Math.min(w, h) * 0.07;
  let ticks = "";
  if (fringe) for (let k = y + 30; k < y + h - 10; k += 45) ticks += d`M${x} ${k}h-55M${x + w} ${k}h55`;
  return finish(rect(x, y, w, h, 0, { fill: `url(#art-${border})` }) +
      rect(x + b, y + b, w - 2 * b, h - 2 * b, 0, { fill: `url(#art-${field})` })) +
    fine(rect(x, y, w, h) + rect(x + b, y + b, w - 2 * b, h - 2 * b) + (ticks ? path(ticks) : ""), 10);
}

function roundRug(cx: number, cy: number, r: number, field: string, border: string): string {
  return finish(circle(cx, cy, r, { fill: `url(#art-${border})` }) + circle(cx, cy, r * 0.86, { fill: `url(#art-${field})` })) +
    fine(circle(cx, cy, r) + circle(cx, cy, r * 0.86), 10);
}

function plant(cx: number, cy: number, R: number, seed: number, slender = false): string {
  const n = slender ? 20 : 11;
  const leaves = Array.from({ length: n }, (_, i) => ({
    i,
    a: (i * 360) / n + rnd(seed * 7 + i) * 22,
    L: R * (slender ? (i % 2 ? 0.62 : 0.97) : 0.68 + 0.32 * rnd(seed + i)),
  })).sort((p, q) => q.L - p.L);
  const r0 = R * 0.06;
  const body = leaves.map(({ i, a, L }) => {
    const W = L * (slender ? 0.17 : 0.3);
    const t = { transform: `rotate(${num(a)})` };
    return part(path(d`M${r0} 0C${L * 0.34} ${-W} ${L * 0.74} ${-W * 0.86} ${L} 0C${L * 0.74} ${W * 0.86} ${L * 0.34} ${W} ${r0} 0Z`, t),
      LEAVES[(i + seed) % 3] ?? C.sage, 11) + fine(path(d`M${r0 * 2} 0Q${L * 0.5} ${W * 0.15} ${L * 0.88} 0`, t), 8);
  }).join("");
  return at(cx, cy, part(circle(0, 0, R * 0.44), C.pot, 13) + fine(circle(0, 0, R * 0.36), 9) + body);
}

const lamp = (cx: number, cy: number, r: number) => {
  const a = r * 0.19, b = r * 0.7;
  return part(circle(cx, cy, r), C.shade, 13) + fine(circle(cx, cy, r * 0.26) + path(
    d`M${cx - a} ${cy - a}L${cx - b} ${cy - b}M${cx + a} ${cy - a}L${cx + b} ${cy - b}M${cx - a} ${cy + a}L${cx - b} ${cy + b}M${cx + a} ${cy + a}L${cx + b} ${cy + b}`), 9);
};
const bowl = (cx: number, cy: number, r: number) => part(circle(cx, cy, r), C.pot, 12) + fine(circle(cx, cy, r * 0.68), 9);
const glass = (cx: number, cy: number) => part(circle(cx, cy, 36), C.water, 10) + fine(circle(cx, cy, 24), 8);
const mug = (cx: number, cy: number) => part(circle(cx, cy, 44), PAPER, 11) + fine(circle(cx, cy, 31), 8) +
  ink(path(d`M${cx + 42} ${cy - 16}Q${cx + 84} ${cy} ${cx + 42} ${cy + 16}`), 11);
const book = (cx: number, cy: number, w: number, h: number, rot: number, fill: string) =>
  at(cx, cy, part(rect(-w / 2, -h / 2, w, h, 8), fill, 11) + fine(path(d`M${-w / 2 + 22} ${-h / 2}V${h / 2}`), 8), rot);

// Bedrooms ------------------------------------------------------------------------------------

function bed([x, y, w, h]: Box, tossed: boolean): string {
  const pw = w / 2 - 135;
  const top = d`M0 700C380 684 ${w - 420} 716 ${w} 696`;
  const throwShape = tossed
    ? path(d`M${w - 800} 1270L${w - 70} 1130L${w - 30} 1690Q${w - 380} 1790 ${w - 720} 1840Z`)
    : rect(0, 1440, w, 330);
  const throwLines = tossed ? d`M${w - 770} 1560L${w - 50} 1420` : d`M0 1484H${w}M0 1726H${w}`;
  return at(x, y,
    part(rect(0, 0, w, h, 40), C.linen) +
    part(rect(0, 0, w, 120, 36), GRAIN, 14) +
    part(rect(95, 165, pw, 400, 95) + rect(w / 2 + 40, 165, pw, 400, 95), PAPER, 13) +
    fine(rect(135, 205, pw - 80, 320, 70) + rect(w / 2 + 80, 205, pw - 80, 320, 70), 9) +
    part(path(top + d`V${h - 40}Q${w} ${h} ${w - 40} ${h}H40Q0 ${h} 0 ${h - 40}Z`), "url(#art-linen)", 14) +
    part(path(top + d`V872C${w - 450} 894 420 866 0 880Z`), "#f8f5ef", 12) +
    fine(path(d`M170 1090c150 46 290 50 430 16M${w - 180} 1200c-150 56-280 72-430 38M280 ${h - 230}c230-34 430-22 640 22`)) +
    part(throwShape, tossed ? CLAY : SAGE, 13) + fine(path(throwLines), 9, "34 26") +
    at(w / 2, 620, part(rect(-200, -125, 400, 250, 70), tossed ? SAGE : CLAY, 12) +
      fine(rect(-165, -92, 330, 184, 52), 8), tossed ? 6 : -5) +
    ink(rect(0, 0, w, h, 40)));
}

function nightstand(x: number, y: number): string {
  return at(x, y, part(rect(0, 0, 420, 400, 22), GRAIN, 14) + book(110, 335, 150, 100, -7, C.sage) + lamp(236, 186, 118));
}

function wardrobe([x, y, w, h]: Box): string {
  let hangers = "";
  for (let k = 90; k < h - 60; k += 64 + 26 * rnd(k)) hangers += d`M${x + 95} ${y + k - 14}L${x + w - 95} ${y + k + 14}`;
  return part(rect(x, y, w, h, 8), "#faf7f1", 15) + fine(path(hangers), 9) +
    fine(path(d`M${x + w / 2} ${y + 50}V${y + h - 50}`), 10, "50 34") +
    ink(path(d`M${x + 40} ${y}V${y + h}M${x} ${y + h / 2}H${x + 40}`), 12);
}

function armchair(x: number, y: number, rot: number, scale: number, cushion: string): string {
  return at(x, y,
    part(rect(-410, -380, 820, 770, 170), "url(#art-boucle)", 15) +
    part(rect(-255, -330, 510, 560, 100), "url(#art-boucle)", 12) +
    fine(path("M-300 300Q0 352 300 300"), 9) +
    part(rect(-170, 120, 340, 120, 55), cushion, 11), rot, scale);
}

// Bath ------------------------------------------------------------------------------------------

function bathtub([x, y, w, h]: Box): string {
  const m = h / 2;
  return at(x, y,
    part(rect(0, 0, w, h, 70), PAPER) +
    part(rect(110, 100, w - 220, h - 200, 330), C.water, 14) +
    fine(rect(230, 190, w - 460, h - 380, 250), 9) +
    ink(circle(330, m, 40) + circle(330, m, 14), 11) +
    part(rect(22, m - 85, 64, 170, 26), PAPER, 12) + ink(path(d`M86 ${m}H195`), 15) +
    part(rect(1250, 30, 160, h - 60, 24), "url(#art-grain-v)", 12) +
    part(circle(1330, 270, 40), C.shade, 10) + ink(circle(1330, 270, 8), 9) +
    part(rect(1272, 520, 116, 170, 14), OAT, 10));
}

function vanity([x, y, w, h]: Box): string {
  const m = h / 2;
  return at(x, y,
    part(rect(0, 0, w, h, 18), "url(#art-stone)", 14) + fine(path(d`M${w - 40} 0V${h}`), 9) +
    part(ellipse(330, m, 215, 330), PAPER, 14) + part(ellipse(330, m, 172, 282), C.water, 10) +
    ink(circle(310, m, 22), 10) +
    part(rect(590, m - 45, 70, 90, 22), PAPER, 11) + ink(path(d`M590 ${m}H455`), 14) +
    part(circle(560, 175, 52), C.clay, 11) + fine(circle(560, 175, 22), 8) +
    part(circle(585, h - 190, 44) + circle(560, h - 100, 34), C.metal, 11));
}

function toilet(x: number, y: number): string {
  return at(x, y,
    part(ellipse(0, 470, 195, 270), PAPER, 14) + part(ellipse(0, 492, 126, 184), C.water, 11) +
    fine(path("M-140 255Q0 228 140 255"), 9) +
    part(rect(-250, 0, 500, 210, 40), PAPER, 14) + fine(rect(-215, 28, 430, 150, 28), 9) +
    ink(circle(0, 104, 26) + circle(0, 104, 10), 10), -90);
}

// Hall, kitchen and dining ---------------------------------------------------------------------

function hall(): string {
  return part(rect(1250, 3505, 1200, 330, 14), GRAIN, 14) + bowl(1520, 3670, 95) +
    book(1880, 3670, 240, 170, 4, C.sage) + plant(2270, 3670, 165, 11, true) +
    part(rect(9700, 4250, 1200, 340, 30), GRAIN, 14) +
    fine(path("M9730 4363H10870M9730 4477H10870"), 9) +
    part(rect(9770, 4295, 480, 250, 60), SAGE, 12) + plant(10930, 3770, 230, 7);
}

function stool(cx: number, cy: number): string {
  return fine(circle(cx, cy, 205), 10) + part(circle(cx, cy, 168), CLAY, 14) + fine(circle(cx, cy, 118), 9);
}

function kitchen(omitFixtures:ReadonlySet<number>=new Set()): string {
  const [wx, wy] = fixture(4), [sx, sy, sw, sh] = fixture(5), [ix, iy, iw, ih] = fixture(6);
  const drainer = [1580, 1640, 1700, 1760, 1820].map(k => `M130 ${k}H470`).join("");
  const west = omitFixtures.has(4)?'':part(rect(0, 0, 600, 2300), "url(#art-stone)") +
    part(rect(0, 0, 600, 700), C.metal, 14) + fine(path("M0 0L600 700M600 0L0 700"), 9) + ink(path("M560 120V580"), 12) +
    part(rect(95, 960, 410, 540, 60), PAPER, 14) + part(rect(135, 1000, 330, 460, 44), C.water, 10) +
    ink(circle(300, 1230, 28) + circle(300, 1230, 10), 10) + part(circle(48, 1230, 26), PAPER, 10) +
    ink(path("M48 1230H190"), 15) + fine(path(drainer), 9) + plant(310, 2080, 150, 5, true);
  const burners = ([[1830, 170, 105], [2210, 170, 82], [1830, 430, 82], [2210, 430, 105]] as const)
    .map(([cx, cy, r]) => ink(circle(cx, cy, r), 12) + fine(circle(cx, cy, r * 0.55) + path(
      [45, 135, 225, 315].map(a => {
        const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
        return d`M${cx + c * r * 0.66} ${cy + s * r * 0.66}L${cx + c * r * 0.94} ${cy + s * r * 0.94}`;
      }).join("")), 9)).join("");
  const south = omitFixtures.has(5)?'':part(rect(0, 0, sw, sh), "url(#art-stone)") +
    part(rect(1640, 48, 760, 504, 28), C.metal, 14) + burners + fine(rect(1590, 0, 860, sh), 10, "70 50") +
    part(circle(820, 300, 105), PAPER, 13) + fine(circle(820, 300, 52), 9) + ink(path("M720 268l-80-42M820 195V405"), 12) +
    at(2860, 300, part(rect(-230, -150, 460, 300, 40), GRAIN, 12) + part(circle(-80, 10, 46) + circle(30, -40, 42), C.clay, 10), -6);
  const island = omitFixtures.has(6)?'':part(rect(0, 0, iw, ih, 14), "url(#art-stone)") + fine(path(d`M42 0V${ih}M${iw - 42} 0V${ih}`), 10) +
    bowl(1240, 375, 165) + part(circle(1200, 330, 44) + circle(1285, 350, 40) + circle(1235, 428, 42), C.clay, 10) +
    book(510, 385, 300, 210, -9, C.sage) + book(530, 395, 280, 190, 4, C.linen);
  return at(wx, wy, west) + at(sx, sy, south) + (omitFixtures.has(6)?'':stool(ix + iw + 230, 5230) + stool(ix + iw + 230, 5640)) + at(ix, iy, island);
}

function chair(x: number, y: number, rot: number, seat: string): string {
  return at(x, y, part(rect(-210, -220, 420, 410, 80), seat, 14) +
    part(path("M-205 168Q0 236 205 168L198 236Q0 304-198 236Z"), GRAIN, 13), rot);
}

function dining(box:Box=fixture(7),withChairs = true): string {
  const [x, y, w, h] = box;
  const rows = [y+h*.25,y+h*.5,y+h*.75];
  const cx = x + w / 2, cy = y + h / 2;
  return (withChairs ? rows.map(r => chair(x - 200, r, 90, OAT) + chair(x + w + 200, r, -90, OAT)).join("") : '') +
    part(rect(x, y, w, h, 300), "url(#art-grain-v)") + fine(rect(x + 45, y + 45, w - 90, h - 90, 258), 9) +
    rows.map(r => [x + 235, x + w - 235].map(px => part(circle(px, r, 125), PAPER, 11) + fine(circle(px, r, 88), 8)).join("")).join("") +
    [cy - 470, cy + 470].map(k => part(circle(cx, k, 38), C.shade, 10) + ink(circle(cx, k, 8), 9)).join("") +
    plant(cx, cy, 250, 3, true);
}

// Living ----------------------------------------------------------------------------------------

function sofa([x, y, w, h]: Box): string {
  const f = "url(#art-linen)";
  const half = w / 2;
  return at(x, y,
    part(rect(0, 0, w, h, 70), C.linen) +
    part(rect(190, 40, half - 190, 660, 56) + rect(half, 40, half - 190, 660, 56), f, 13) +
    part(rect(200, 560, half - 205, 250, 100) + rect(half + 5, 560, half - 205, 250, 100), f, 13) +
    part(rect(0, 0, 200, h, 80) + rect(w - 200, 0, 200, h, 80), f, 14) +
    part(path(d`M${w - 700} 110L${w - 240} 40Q${w - 40} 20 ${w - 30} 230L${w - 60} 650Q${w - 330} 700 ${w - 640} 640Z`), OAT, 12) +
    fine(path(d`M${w - 660} 330L${w - 120} 250M${w - 620} 520L${w - 140} 470`), 9) +
    at(440, 470, part(rect(-200, -200, 400, 400, 120), CLAY, 12) + fine(path("M-130-130Q0-60 130-130"), 9), -13) +
    at(w - 470, 500, part(rect(-185, -185, 370, 370, 115), SAGE, 12), 11) +
    ink(rect(0, 0, w, h, 70)));
}

function coffeeTable([x, y, w]: Box): string {
  const r = w / 2;
  return at(x, y, part(circle(r, r, r), GRAIN) + fine(circle(r, r, r - 42), 9) +
    book(r - 120, r - 130, 340, 240, -12, C.sage) + book(r - 110, r - 140, 300, 200, -4, C.linen) +
    bowl(r + 190, r + 150, 92) + part(circle(r - 150, r + 210, 42), C.shade, 10) + ink(circle(r - 150, r + 210, 9), 9));
}

function sideTable(cx: number, cy: number): string {
  return part(circle(cx, cy, 215), GRAIN, 14) + lamp(cx - 30, cy - 25, 100) + mug(cx + 100, cy + 110);
}

function willowFit(floor=true,omitFixtures:ReadonlySet<number>=new Set()): string {
  const bedA = fixture(0);
  const bedB = fixture(1);
  return (floor ? finish(rect(0, 0, 11200, 7600, 0, { fill: "url(#art-oak)" }) +
      rect(8100, 0, 3100, 3400, 0, { fill: "url(#art-tile)" })) : '') +
    rug([260, 1170, 2180, 1360], "weave-sage", "weave-linen") +
    roundRug(6720, 1700, 560, "weave-linen", "weave-clay") +
    rug([1150, 3940, 2200, 500], "weave-linen", "weave-clay") +
    rug([4400, 4980, 2400, 2180], "weave-linen", "weave-sage", false) +
    rug([7880, 4880, 3080, 2380], "weave-clay", "weave-linen") +
    rug([9150, 1270, 800, 480], "weave-sage", "weave-sage", false) +
    (omitFixtures.has(0)?'':nightstand(bedA[0] - 460, 380) + nightstand(bedA[0] + bedA[2] + 50, 380) + bed(bedA, false)) +
    plant(3180, 470, 300, 1) +
    (omitFixtures.has(1)?'':nightstand(bedB[0] + bedB[2] + 50, 380) + bed(bedB, true)) + wardrobe([7400, 1000, 600, 1300]) +
    armchair(6720, 1660, -25, 0.88, SAGE) + lamp(7200, 1130, 120) + plant(7630, 470, 320, 2) +
    (omitFixtures.has(2)?'':bathtub(fixture(2))) + (omitFixtures.has(3)?'':vanity(fixture(3))) + toilet(8100, 1750) + plant(10920, 3110, 240, 6, true) +
    hall() + kitchen(omitFixtures) + (omitFixtures.has(7)?'':dining()) + plant(4120, 7280, 280, 10) +
    (omitFixtures.has(8)?'':sofa(fixture(8))) + (omitFixtures.has(9)?'':coffeeTable(fixture(9))) + armchair(10630, 5570, -98, 1, CLAY) +
    sideTable(10880, 6290) + plant(10790, 7160, 360, 9);
}

// Office ----------------------------------------------------------------------------------------

function taskChair(x: number, y: number, rot: number, fabric: string): string {
  const legs = [18, 90, 162, 234, 306].map(a => [Math.cos((a * Math.PI) / 180) * 330, Math.sin((a * Math.PI) / 180) * 330] as const);
  return at(x, y,
    fine(path(legs.map(([lx, ly]) => d`M0 0L${lx} ${ly}`).join("")), 14) +
    part(legs.map(([lx, ly]) => circle(lx, ly, 30)).join(""), PAPER, 10) +
    part(rect(-245, -235, 490, 450, 120), fabric, 14) + fine(path("M-195-190Q0-214 195-190"), 10) +
    part(rect(-285, -110, 60, 250, 30) + rect(225, -110, 60, 250, 30), C.metal, 11) +
    part(path("M-235 218Q0 300 235 218L228 280Q0 362-228 280Z"), fabric, 13), rot);
}

function desk([x, y, w, h]: Box, i: number): string {
  const monitor = (cx: number, cy: number, rot: number) =>
    at(cx, cy, part(rect(-64, -34, 128, 96, 22), C.metal, 11) + part(rect(-275, 24, 550, 42, 14), C.screen, 12), rot);
  const keyboard = at(w / 2, 445, part(rect(-230, -68, 460, 136, 16), "url(#art-keys)", 12));
  const mouse = at(w / 2 + 320, 455, part(rect(-31, -52, 62, 104, 31), PAPER, 11) + fine(path("M0-52V-14"), 8), 6);
  const note = (cx: number, cy: number, rot: number) =>
    book(cx, cy, 230, 300, rot, i < 6 ? C.sage : C.clay) + ink(path(d`M${cx + 135} ${cy - 120}L${cx + 152} ${cy + 110}`), 10);
  const kit = [
    monitor(w / 2, 150, 0) + keyboard + mouse + note(250, 430, -7) + lamp(1250, 190, 92) + mug(1210, 450),
    monitor(w / 2 - 280, 175, -9) + monitor(w / 2 + 280, 175, 9) + keyboard + mouse + mug(130, 470) +
      plant(1290, 560, 100, i, true),
    at(560, 360, part(rect(-185, -125, 370, 250, 18), C.metal, 12) + part(rect(-150, -95, 300, 120, 8), "url(#art-keys)", 9) +
      fine(rect(-60, 45, 120, 62, 10), 8) + part(rect(-185, -152, 370, 26, 10), C.screen, 11), -4) +
      at(1080, 300, part(ellipse(-95, 0, 45, 70) + ellipse(95, 0, 45, 70), C.metal, 11) +
        ink(path("M-95-70Q0-170 95-70"), 12), 8) + mug(240, 250) + note(1160, 470, 5),
  ][i % 3] ?? "";
  return at(x, y, part(rect(0, 0, w, h, 14), GRAIN, 15) + fine(path(d`M30 ${h - 34}H${w - 30}`), 8) + kit);
}

function bookshelf([x, y, w, h]: Box): string {
  const tones = [C.clay, C.sage, C.linen, "#e9e3d6"];
  let books = "";
  for (let k = y + 40, i = 0; k < y + h - 70; i++) {
    if (i % 9 === 8) {
      k += 60;
      continue;
    }
    const t = 32 + 34 * rnd(i + 40);
    books += part(rect(x + 14, k, 200 + 80 * rnd(i + 90), t, 4), tones[i % 4] ?? C.linen, 9);
    k += t + 4;
  }
  return part(rect(x, y, w, h, 6), "#f8f5ee", 14) + books;
}

function officeFit(): string {
  const desks = Array.from({ length: 12 }, (_, i): Box =>
    [3000 + (i % 4) * 1700, 600 + Math.floor(i / 4) * 1800, 1400, 700]);
  const studio = desks.map(([x, y, w, h], i) =>
    taskChair(x + w / 2 + (rnd(i + 3) - 0.5) * 60, y + h + 235 + rnd(i + 7) * 40, (rnd(i + 11) - 0.5) * 16,
      i < 6 ? SAGE : CLAY) + desk([x, y, w, h], i)).join("");
  const meeting = rug([300, 3560, 1900, 1420], "weave-sage", "weave-linen") + bookshelf([50, 1750, 330, 1500]) +
    chair(615, 4270, 90, "url(#art-boucle)") + chair(1885, 4270, -90, "url(#art-boucle)") +
    part(circle(1250, 4270, 450), GRAIN) + fine(circle(1250, 4270, 412), 9) +
    part(circle(1250, 4270, 62), C.water, 11) + fine(circle(1250, 4270, 24), 8) +
    book(985, 4300, 170, 240, 4, C.sage) + book(1515, 4230, 170, 240, -6, C.clay) + glass(1080, 4040) + glass(1420, 4500) +
    part(rect(700, 5550, 1100, 400, 16), GRAIN, 14) + part(rect(830, 5893, 840, 50, 14), C.screen, 12) +
    bowl(980, 5720, 85) + plant(1610, 5730, 150, 4, true) + plant(380, 380, 260, 8) + plant(2170, 5650, 210, 9, true);
  return finish(rect(50, 50, 9900, 5900, 0, { fill: "url(#art-carpet)" })) + meeting + studio +
    plant(9700, 330, 230, 12) + plant(9745, 1960, 210, 13, true) + plant(9690, 5680, 240, 14) +
    plant(3060, 5690, 230, 15, true);
}

/** Interior art for Willow House or the studio office as one SVG fragment, including its defs. */
export function furnishings(office: boolean, floor=true,omitFixtures:ReadonlySet<number>=new Set(),includeDefs=true): string {
  return (includeDefs?defs():'') + (office ? officeFit() : willowFit(floor,omitFixtures));
}

export function furnitureArtDefinitions():string{return defs();}

/** Draw each object on its own, without neighbouring furniture or floor finishes. */
export function catalog(office: boolean): string {
  function card(name: string, bounds: Box, symbol: string) {
    const [x, y, w, h] = bounds;
    return `<figure><svg aria-hidden="true" viewBox="${x-40} ${y-40} ${w+80} ${h+80}">${symbol}</svg><figcaption>${name}<small>${w} × ${h}</small></figcaption></figure>`;
  }
  if (office) return card('Work desk', [0,0,1400,700], desk([0,0,1400,700],0));
  return [card('Double bed',fixture(0),bed(fixture(0),false)),
    card('Dining table',[0,0,fixture(7)[2],fixture(7)[3]],dining([0,0,fixture(7)[2],fixture(7)[3]],false)),
    card('Sofa',fixture(8),sofa(fixture(8))),
    card('Bathtub',fixture(2),bathtub(fixture(2)))].join('');
}

export type FurnitureCatalogEntry={kind:FurnitureKind;name:string;width:number;height:number;symbol:string};

/** A small typed, locally rendered catalog using the existing plan art. */
export function furnitureCatalog():FurnitureCatalogEntry[]{
  const [,,bw,bh]=fixture(0),[,,tw,th]=fixture(7),[,,sw,sh]=fixture(8),[,,uw,uh]=fixture(2);
  return [
    {kind:'bed',name:'Double bed',width:bw,height:bh,symbol:bed([0,0,bw,bh],false)},
    {kind:'dining-table',name:'Dining table',width:tw,height:th,symbol:dining([0,0,tw,th],false)},
    {kind:'sofa',name:'Sofa',width:sw,height:sh,symbol:sofa([0,0,sw,sh])},
    {kind:'bathtub',name:'Bathtub',width:uw,height:uh,symbol:bathtub([0,0,uw,uh])},
    {kind:'desk',name:'Work desk',width:1400,height:700,symbol:desk([0,0,1400,700],0)},
  ];
}

export function furnitureSymbol(kind:FurnitureCatalogEntry['kind']|undefined,width:number,height:number):string{
  const fit=(symbol:string,sourceWidth:number,sourceHeight:number)=>`<g transform="scale(${width/sourceWidth} ${height/sourceHeight})">${symbol}</g>`;
  if(kind==='bed')return fit(bed([0,0,1600,2000],false),1600,2000);
  if(kind==='dining-table')return fit(dining([0,0,1340,1800],false),1340,1800);
  if(kind==='sofa')return fit(sofa([0,0,2180,900]),2180,900);
  if(kind==='bathtub')return fit(bathtub([0,0,2200,950]),2200,950);
  if(kind==='desk')return fit(desk([0,0,1400,700],0),1400,700);
  if(kind==='vanity')return fit(vanity([0,0,700,1200]),700,1200);
  if(kind==='counter')return counter([0,0,width,height]);
  if(kind==='island')return island([0,0,width,height]);
  if(kind==='coffee-table')return fit(coffeeTable([0,0,990,990]),990,990);
  return '';
}

export function fixtureFurnitureKindById(id:string):FurnitureCatalogEntry['kind']|undefined{
  const match=/^item-(\d+)$/.exec(id);
  return match?({0:'bed',1:'bed',2:'bathtub',3:'vanity',4:'counter',5:'counter',6:'island',7:'dining-table',8:'sofa',9:'coffee-table'} as const)[Number(match[1])]:undefined;
}

function counter([x,y,w,h]:Box):string{
  const vertical=h>w,short=vertical?w:h,long=vertical?h:w,sink=short>=450?Math.min(long*.62,long-180):0;
  const fixture=sink?vertical?part(rect((w-short)/2,Math.max(80,sink-420),short,340,80),C.water,11):part(rect(Math.max(70,sink-270),(h-short)/2,400,short-160,80),C.water,11):'';
  return at(x,y,part(rect(0,0,w,h),'url(#art-stone)',14)+fixture+fine(path(vertical?`M${w/2} 80V${h-80}`:`M80 ${h/2}H${w-80}`),9));
}

function island([x,y,w,h]:Box):string{
  return at(x,y,part(rect(0,0,w,h,14),'url(#art-stone)',14)+fine(path(`M40 ${h/2}H${w-40}`),10)+
    part(circle(w*.68,h/2,Math.max(34,Math.min(w,h)*.08)),C.water,10));
}
