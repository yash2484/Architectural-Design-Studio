import { chandelierArms, FAN_BLADES, HOB_BESIDE_MM, pendantsAlong } from '../../packages/plan/furniture.ts';
import type { Box } from '../../packages/plan/model.ts';

// Top-down furnishing art for the plan editor, in absolute mm from the upper-left inside corner.
// Each solid part draws three passes: a paper wipeout, a `finish` paint and a graphite outline.
// Draft mode hides `.finish` and whitens the other fills, so parts still occlude cleanly.

type Attrs = Record<string, string | number>;
export const INK = "#3b3f3d";
export const SOFT = "#7f817b";
export const PAPER = "#fdfcf9";
export const C = {
  oak: "#f4efe6", seam: "#e4dbcb", figure: "#ece4d6", wood: "#efe6d6", woodGrain: "#e1d4bd",
  stone: "#f2f1ec", vein: "#e2e0d8", tile: "#eef1ec", tile2: "#eaede7", grout: "#d7dcd4",
  linen: "#f3eee5", linenT: "#e4dccd", sage: "#d9e0d3", sageT: "#c5cfbe", clay: "#ead6c6",
  clayT: "#dbbca7", carpet: "#efeee9", carpetT: "#e2e0d8", pot: "#eadacb", water: "#e8eeec",
  shade: "#f8f4ea", metal: "#e8e7e2", screen: "#5b605f",
} as const;
const CHARCOAL = "#a2a8aa", CHARCOAL_T = "#8d9496", BLUE = "#d0dce7", BLUE_T = "#b3c5d6";
const LEAVES = ["#b8c6af", "#a7b89f", "#c8d3bf"] as const;
export const SAGE = "url(#art-weave-sage)";
export const CLAY = "url(#art-weave-clay)";
export const OAT = "url(#art-weave-linen)";
export const GRAIN = "url(#art-grain)";

const num = (v: number) => String(Math.round(v * 10) / 10);
const attrs = (a: Attrs) =>
  Object.entries(a).map(([k, v]) => ` ${k}="${typeof v === "number" ? num(v) : v}"`).join("");
/** Path data with every interpolated number rounded to 0.1 mm. */
export const d = (s: TemplateStringsArray, ...v: number[]) =>
  s.reduce((out, chunk, i) => out + chunk + (i < v.length ? num(v[i] ?? 0) : ""), "");
const el = (tag: string, a: Attrs) => `<${tag}${attrs(a)}/>`;
export const rect = (x: number, y: number, width: number, height: number, rx = 0, a: Attrs = {}) =>
  el("rect", rx ? { x, y, width, height, rx, ...a } : { x, y, width, height, ...a });
export const circle = (cx: number, cy: number, r: number, a: Attrs = {}) => el("circle", { cx, cy, r, ...a });
export const ellipse = (cx: number, cy: number, rx: number, ry: number) => el("ellipse", { cx, cy, rx, ry });
export const path = (dd: string, a: Attrs = {}) => el("path", { d: dd, ...a });
const g = (body: string, a: Attrs = {}) => `<g${attrs(a)}>${body}</g>`;
const place = (x: number, y: number, rotate = 0, scale = 1) =>
  `translate(${num(x)} ${num(y)})${rotate ? ` rotate(${num(rotate)})` : ""}${scale === 1 ? "" : ` scale(${scale})`}`;
export const at = (x: number, y: number, body: string, rotate = 0, scale = 1) =>
  g(body, { transform: place(x, y, rotate, scale) });
/** Stable pseudo-random value in [0, 1) so hand-placed variety survives re-renders. */
export const rnd = (k: number) => {
  const s = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const paint = (shapes: string, fill: string) => shapes.replaceAll("/>", ` fill="${fill}"/>`);
export const finish = (s: string) => g(s, { class: "finish" });
export const ink = (s: string, w = 16, stroke = INK, dash = "") =>
  g(paint(s, "none"), {
    stroke, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round",
    ...(dash ? { "stroke-dasharray": dash } : {}),
  });
export const fine = (s: string, w = 10, dash = "") => ink(s, w, SOFT, dash);
export const part = (s: string, fill: string, w = 16) =>
  g(s, { fill: PAPER }) + (fill === PAPER ? "" : finish(paint(s, fill))) + ink(s, w);

export function defs(): string {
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
  const floorboards = (id: string, wood: string, grain: string, seam: string) => pat(id, 2400, 900, rect(0, 0, 2400, 900, 0, { fill: wood }) +
    lines(figure.join(""), grain, 6) + lines(boards.join(""), seam, 7));
  const tiles = (id: string, light: string, cool: string, grout: string) => pat(id, 600, 600, rect(0, 0, 600, 600, 0, { fill: light }) + rect(300, 0, 300, 300, 0, { fill: cool }) +
    rect(0, 300, 300, 300, 0, { fill: cool }) + lines("M0 0H600M0 300H600M0 0V600M300 0V600", grout, 8));
  const grain = (id: string, wood: string, line: string) => pat(id, 760, 150, rect(0, 0, 760, 150, 0, { fill: wood }) +
    lines("M0 22c190-9 390 9 760 0M0 62c250 11 510-11 760 0M0 99c210-7 530 9 760 0M0 132c300 8 460-8 760 0", line, 6));
  const veined = (id: string, stone: string, vein: string) => pat(id, 1400, 1400, rect(0, 0, 1400, 1400, 0, { fill: stone }) + lines(
    "M-100 300C300 180 600 520 1000 380S1400 260 1500 330M200 1500C380 1100 700 1000 1100 900S1300 760 1500 700M600-100C700 200 900 300 1500 520", vein, 7));
  const twill = (id: string, cloth: string, thread: string) => pat(id, 44, 44, rect(0, 0, 44, 44, 0, { fill: cloth }) + lines("M-4 22H48", thread, 6),
    { patternTransform: "rotate(38)" });
  const standing = (id: string) => `<pattern id="art-grain-v${id}" href="#art-grain${id}" patternTransform="rotate(90)"/>`;
  // Short loops of yarn at many angles, without the joints of the office carpet tiles.
  const pile = Array.from({ length: 150 }, (_, i) => {
    const a = rnd(i + 200) * Math.PI, x = rnd(i + 400) * 760 + 20, y = rnd(i + 600) * 760 + 20;
    return d`M${x} ${y}l${Math.cos(a) * 26} ${Math.sin(a) * 26}`;
  });
  let tufts = "";
  for (let k = 21; k < 500; k += 42) tufts += `M10 ${k}H490M510 ${500 + k}H990M${500 + k} 10V490M${k} 510V990`;
  return `<defs>${[
    floorboards("oak", C.oak, C.figure, C.seam), floorboards("walnut-boards", "#ccb39d", "#c1a58c", "#a4866d"),
    tiles("tile", C.tile, C.tile2, C.grout), tiles("dark-tile", "#a5adae", "#9da5a7", "#c3c9c8"),
    pat("wall-tile", 200, 200, rect(0, 0, 200, 200, 0, { fill: "#e6edeb" }) + lines("M0 0H200M0 100H200M0 0V100M100 100V200M200 0V100", "#b9c6c3", 7)),
    pat("floor-stone", 2800, 2800, rect(0, 0, 2800, 2800, 0, { fill: "#dfdbd1" }) + lines(
      "M-100 500C500 300 900 900 1500 700S2300 300 2900 500M300 2900C500 2300 1100 2100 1500 1700S2300 1500 2900 1300M-100 1700C300 1600 500 1300 900 1250M1700 2900C1800 2600 2200 2500 2400 2100", "#cdc8bb", 11) +
      lines("M1500 700C1700 1000 1600 1300 1500 1700M900 1250C1100 1200 1200 1000 1180 780M2300 1500C2450 1800 2380 1900 2400 2100", "#d3cec2", 7)),
    pat("floor-carpet", 800, 800, rect(0, 0, 800, 800, 0, { fill: "#ddd2c9" }) + lines(pile.filter((_, i) => i % 2).join(""), "#cfc1b6", 10) +
      lines(pile.filter((_, i) => i % 2 === 0).join(""), "#e8dfd8", 10)),
    pat("carpet", 1000, 1000, rect(0, 0, 1000, 1000, 0, { fill: C.carpet }) + lines(tufts, C.carpetT, 9) +
      lines("M0 0H1000M0 500H1000M0 0V1000M500 0V1000", C.seam, 6)),
    grain("grain", C.wood, C.woodGrain), grain("grain-walnut", "#c7a78c", "#b39073"), grain("grain-white", "#fbfaf7", "#e9e6df"), grain("grain-black", "#7b8082", "#6a6f71"),
    ...["", "-walnut", "-white", "-black"].map(standing),
    veined("stone", C.stone, C.vein), veined("dark-stone", "#a3abac", "#bac1c1"),
    twill("linen", C.linen, C.linenT), twill("twill-sage", C.sage, C.sageT), twill("twill-clay", C.clay, C.clayT),
    twill("twill-charcoal", CHARCOAL, CHARCOAL_T), twill("twill-blue", BLUE, BLUE_T),
    pat("keys", 36, 34, rect(0, 0, 36, 34, 0, { fill: "#f6f5f1" }) + rect(3, 3, 30, 28, 6, { fill: "#e2e0da" })),
    pat("boucle", 64, 64, rect(0, 0, 64, 64, 0, { fill: "#efe9df" }) + circle(16, 16, 9, { fill: "#e0d7c8" }) +
      circle(48, 48, 9, { fill: "#e0d7c8" }) + circle(48, 16, 6, { fill: "#e7e0d3" }) + circle(16, 48, 6, { fill: "#e7e0d3" })),
    weave("weave-sage", C.sage, C.sageT), weave("weave-clay", C.clay, C.clayT), weave("weave-linen", C.linen, C.linenT),
    weave("weave-charcoal", CHARCOAL, CHARCOAL_T), weave("weave-blue", BLUE, BLUE_T),
  ].join("")}</defs>`;
}

// Soft goods and small objects -------------------------------------------------------------

export function rug([x, y, w, h]: Box, field: string, border: string, fringe = 55): string {
  const b = Math.min(w, h) * 0.07;
  let ticks = "";
  if (fringe) for (let k = y + 30; k < y + h - 10; k += 45) ticks += d`M${x} ${k}h${-fringe}M${x + w} ${k}h${fringe}`;
  return finish(rect(x, y, w, h, 0, { fill: `url(#art-${border})` }) +
      rect(x + b, y + b, w - 2 * b, h - 2 * b, 0, { fill: `url(#art-${field})` })) +
    fine(rect(x, y, w, h) + rect(x + b, y + b, w - 2 * b, h - 2 * b) + (ticks ? path(ticks) : ""), 10);
}

export function roundRug(cx: number, cy: number, r: number, field: string, border: string): string {
  return finish(circle(cx, cy, r, { fill: `url(#art-${border})` }) + circle(cx, cy, r * 0.86, { fill: `url(#art-${field})` })) +
    fine(circle(cx, cy, r) + circle(cx, cy, r * 0.86), 10);
}

export function plant(cx: number, cy: number, R: number, seed: number, slender = false): string {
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

export const lamp = (cx: number, cy: number, r: number) => {
  const a = r * 0.19, b = r * 0.7;
  return part(circle(cx, cy, r), C.shade, 13) + fine(circle(cx, cy, r * 0.26) + path(
    d`M${cx - a} ${cy - a}L${cx - b} ${cy - b}M${cx + a} ${cy - a}L${cx + b} ${cy - b}M${cx - a} ${cy + a}L${cx - b} ${cy + b}M${cx + a} ${cy + a}L${cx + b} ${cy + b}`), 9);
};
export const bowl = (cx: number, cy: number, r: number) => part(circle(cx, cy, r), C.pot, 12) + fine(circle(cx, cy, r * 0.68), 9);
export const glass = (cx: number, cy: number) => part(circle(cx, cy, 36), C.water, 10) + fine(circle(cx, cy, 24), 8);
export const mug = (cx: number, cy: number) => part(circle(cx, cy, 44), PAPER, 11) + fine(circle(cx, cy, 31), 8) +
  ink(path(d`M${cx + 42} ${cy - 16}Q${cx + 84} ${cy} ${cx + 42} ${cy + 16}`), 11);
export const book = (cx: number, cy: number, w: number, h: number, rot: number, fill: string) =>
  at(cx, cy, part(rect(-w / 2, -h / 2, w, h, 8), fill, 11) + fine(path(d`M${-w / 2 + 22} ${-h / 2}V${h / 2}`), 8), rot);

// Bedrooms ------------------------------------------------------------------------------------

export function bed([x, y, w, h]: Box, tossed: boolean, pillows: 1 | 2 = 2): string {
  const pw = w / 2 - 135, k = Math.min(1, w / 1600);
  const row = (inset: number, height: number, round: number) => pillows === 1
    ? rect(w / 2 - 310 + inset, 165 + inset, 620 - 2 * inset, height, round)
    : rect(95 + inset, 165 + inset, pw - 2 * inset, height, round) + rect(w / 2 + 40 + inset, 165 + inset, pw - 2 * inset, height, round);
  const top = d`M0 700C380 684 ${w - 420} 716 ${w} 696`;
  const throwShape = tossed
    ? path(d`M${w - 800} 1270L${w - 70} 1130L${w - 30} 1690Q${w - 380} 1790 ${w - 720} 1840Z`)
    : rect(0, 1440, w, 330);
  const throwLines = tossed ? d`M${w - 770} 1560L${w - 50} 1420` : d`M0 1484H${w}M0 1726H${w}`;
  return at(x, y,
    part(rect(0, 0, w, h, 40), C.linen) +
    part(rect(0, 0, w, 120, 36), GRAIN, 14) +
    part(row(0, 400, 95), PAPER, 13) +
    fine(row(40, 320, 70), 9) +
    part(path(top + d`V${h - 40}Q${w} ${h} ${w - 40} ${h}H40Q0 ${h} 0 ${h - 40}Z`), "url(#art-linen)", 14) +
    part(path(top + d`V872C${w - 450} 894 420 866 0 880Z`), "#f8f5ef", 12) +
    fine(path(d`M170 1090c150 46 290 50 430 16M${w - 180} 1200c-150 56-280 72-430 38M${280 * k} ${h - 230}c${230 * k}-34 ${430 * k}-22 ${640 * k} 22`)) +
    part(throwShape, tossed ? CLAY : SAGE, 13) + fine(path(throwLines), 9, "34 26") +
    at(w / 2, 620, part(rect(-200, -125, 400, 250, 70), tossed ? SAGE : CLAY, 12) +
      fine(rect(-165, -92, 330, 184, 52), 8), tossed ? 6 : -5) +
    ink(rect(0, 0, w, h, 40)));
}

export function nightstand(x: number, y: number): string {
  return at(x, y, part(rect(0, 0, 420, 400, 22), GRAIN, 14) + book(110, 335, 150, 100, -7, C.sage) + lamp(236, 186, 118));
}

export function wardrobe([x, y, w, h]: Box): string {
  let hangers = "";
  for (let k = 90; k < h - 60; k += 64 + 26 * rnd(k)) hangers += d`M${x + 95} ${y + k - 14}L${x + w - 95} ${y + k + 14}`;
  return part(rect(x, y, w, h, 8), "#faf7f1", 15) + fine(path(hangers), 9) +
    fine(path(d`M${x + w / 2} ${y + 50}V${y + h - 50}`), 10, "50 34") +
    ink(path(d`M${x + 40} ${y}V${y + h}M${x} ${y + h / 2}H${x + 40}`), 12);
}

export function armchair(x: number, y: number, rot: number, scale: number, cushion: string): string {
  return at(x, y,
    part(rect(-410, -380, 820, 770, 170), "url(#art-boucle)", 15) +
    part(rect(-255, -330, 510, 560, 100), "url(#art-boucle)", 12) +
    fine(path("M-300 300Q0 352 300 300"), 9) +
    part(rect(-170, 120, 340, 120, 55), cushion, 11), rot, scale);
}

// Bath ------------------------------------------------------------------------------------------

export function bathtub([x, y, w, h]: Box): string {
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

export function vanity([x, y, w, h]: Box): string {
  const m = h / 2;
  return at(x, y,
    part(rect(0, 0, w, h, 18), "url(#art-stone)", 14) + fine(path(d`M${w - 40} 0V${h}`), 9) +
    part(ellipse(330, m, 215, 330), PAPER, 14) + part(ellipse(330, m, 172, 282), C.water, 10) +
    ink(circle(310, m, 22), 10) +
    part(rect(590, m - 45, 70, 90, 22), PAPER, 11) + ink(path(d`M590 ${m}H455`), 14) +
    part(circle(560, 175, 52), C.clay, 11) + fine(circle(560, 175, 22), 8) +
    part(circle(585, h - 190, 44) + circle(560, h - 100, 34), C.metal, 11));
}

/** From the middle of the wall behind it, with the bowl downwards. */
export function toilet(): string {
  return part(ellipse(0, 470, 195, 270), PAPER, 14) + part(ellipse(0, 492, 126, 184), C.water, 11) +
    fine(path("M-140 255Q0 228 140 255"), 9) +
    part(rect(-250, 0, 500, 210, 40), PAPER, 14) + fine(rect(-215, 28, 430, 150, 28), 9) +
    ink(circle(0, 104, 26) + circle(0, 104, 10), 10);
}

// Kitchen and dining --------------------------------------------------------------------------

export function stool(cx: number, cy: number): string {
  return fine(circle(cx, cy, 205), 10) + part(circle(cx, cy, 168), CLAY, 14) + fine(circle(cx, cy, 118), 9);
}

export function islandSymbol(iw:number,ih:number){
  return part(rect(0, 0, iw, ih, 14), "url(#art-stone)") + fine(path(d`M42 0V${ih}M${iw - 42} 0V${ih}`), 10) +
    bowl(1240, 375, 165) + part(circle(1200, 330, 44) + circle(1285, 350, 40) + circle(1235, 428, 42), C.clay, 10) +
    book(510, 385, 300, 210, -9, C.sage) + book(530, 395, 280, 190, 4, C.linen);
}

export function chair(x: number, y: number, rot: number, seat: string): string {
  return at(x, y, part(rect(-210, -220, 420, 410, 80), seat, 14) +
    part(path("M-205 168Q0 236 205 168L198 236Q0 304-198 236Z"), GRAIN, 13), rot);
}

/** A set table without its chairs. */
export function diningTable([x, y, w, h]: Box): string {
  const cx = x + w / 2, cy = y + h / 2;
  return part(rect(x, y, w, h, 300), "url(#art-grain-v)") + fine(rect(x + 45, y + 45, w - 90, h - 90, 258), 9) +
    [y+h*.25,y+h*.5,y+h*.75].map(r => [x + 235, x + w - 235].map(px => part(circle(px, r, 125), PAPER, 11) + fine(circle(px, r, 88), 8)).join("")).join("") +
    [cy - 470, cy + 470].map(k => part(circle(cx, k, 38), C.shade, 10) + ink(circle(cx, k, 8), 9)).join("") + plant(cx, cy, 250, 3, true);
}

// Living ----------------------------------------------------------------------------------------

export function sofa([x, y, w, h]: Box): string {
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

export function coffeeTable([x, y, w]: Box): string {
  const r = w / 2;
  return at(x, y, part(circle(r, r, r), GRAIN) + fine(circle(r, r, r - 42), 9) +
    book(r - 120, r - 130, 340, 240, -12, C.sage) + book(r - 110, r - 140, 300, 200, -4, C.linen) +
    bowl(r + 190, r + 150, 92) + part(circle(r - 150, r + 210, 42), C.shade, 10) + ink(circle(r - 150, r + 210, 9), 9));
}

export function sideTable(cx: number, cy: number): string {
  return part(circle(cx, cy, 215), GRAIN, 14) + lamp(cx - 30, cy - 25, 100) + mug(cx + 100, cy + 110);
}

// Work ------------------------------------------------------------------------------------------

export function taskChair(x: number, y: number, rot: number, fabric: string): string {
  const legs = [18, 90, 162, 234, 306].map(a => [Math.cos((a * Math.PI) / 180) * 330, Math.sin((a * Math.PI) / 180) * 330] as const);
  return at(x, y,
    fine(path(legs.map(([lx, ly]) => d`M0 0L${lx} ${ly}`).join("")), 14) +
    part(legs.map(([lx, ly]) => circle(lx, ly, 30)).join(""), PAPER, 10) +
    part(rect(-245, -235, 490, 450, 120), fabric, 14) + fine(path("M-195-190Q0-214 195-190"), 10) +
    part(rect(-285, -110, 60, 250, 30) + rect(225, -110, 60, 250, 30), C.metal, 11) +
    part(path("M-235 218Q0 300 235 218L228 280Q0 362-228 280Z"), fabric, 13), rot);
}

export function desk([x, y, w, h]: Box, i: number): string {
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

export function bookshelf([x, y, w, h]: Box): string {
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

// Drawn to size for the catalog, with the back at the top ---------------------------------------

export function drawers(w: number, h: number): string {
  const n = Math.max(1, Math.round(w / 500)), each = w / n;
  return part(rect(0, 0, w, h, 14), GRAIN, 15) + fine(path(d`M0 ${h - 40}H${w}` + Array.from({ length: n - 1 }, (_, i) => d`M${each * (i + 1)} ${h - 40}V${h}`).join("")), 9) +
    ink(path(Array.from({ length: n }, (_, i) => d`M${each * (i + 0.5) - each * 0.12} ${h - 18}h${each * 0.24}`).join("")), 13) +
    bowl(w * 0.22, h * 0.42, Math.min(w, h) * 0.2) + book(w * 0.72, h * 0.42, Math.min(230, w * 0.3), Math.min(170, h * 0.4), -6, C.sage);
}

export function tvUnit(w: number, h: number): string {
  const y = h * 0.36;
  return part(rect(0, 0, w, h, 14), GRAIN, 15) + fine(path(d`M0 ${h - 34}H${w}M${w / 3} ${h - 34}V${h}M${w * 2 / 3} ${h - 34}V${h}`), 9) +
    part(rect(w / 2 - w * 0.11, y - h * 0.16, w * 0.22, h * 0.36, 20), C.metal, 11) + part(rect(w * 0.17, y - 22, w * 0.66, 44, 12), C.screen, 12);
}

export function console(w: number, h: number): string {
  const r = Math.min(h * 0.29, w * 0.12);
  return part(rect(0, 0, w, h, 14), GRAIN, 14) + bowl(w * 0.2, h / 2, r) + book(w * 0.52, h / 2, Math.min(240, w * 0.24), Math.min(170, h * 0.52), 4, C.sage) +
    plant(w * 0.82, h / 2, r * 1.45, 11, true);
}

export function bench(w: number, h: number): string {
  return part(rect(0, 0, w, h, 30), GRAIN, 14) + fine(path(d`M30 ${h / 3}H${w - 30}M30 ${h * 2 / 3}H${w - 30}`), 9) +
    part(rect(w * 0.06, h * 0.13, w * 0.4, h * 0.74, Math.min(w, h) * 0.17), SAGE, 12);
}

/** The line near the front edge shows which way a counter faces. */
export const worktop = (w: number, h: number) => part(rect(0, 0, w, h), "url(#art-stone)", 14) + fine(path(d`M0 ${h - 34}H${w}`), 9);

export function sinkCounter(w: number, h: number): string {
  const x = w * 0.465, sw = Math.min(540, w * 0.6), sh = Math.min(410, h * 0.68), left = x - sw / 2, gap = Math.min(60, left / 8), rim = Math.min(38, sh / 4);
  const drainer = left > 330 ? Array.from({ length: 5 }, (_, i) => d`M${left - gap - 70 - i * 55} ${h / 2 - sh * 0.4}v${sh * 0.8}`).join("") : "";
  return worktop(w, h) + part(rect(left, (h - sh) / 2, sw, sh, 60), PAPER, 14) + part(rect(left + rim, (h - sh) / 2 + rim, sw - 2 * rim, sh - 2 * rim, 44), C.water, 10) +
    ink(circle(x, h / 2, 28) + circle(x, h / 2, 10), 10) + part(circle(x, 46, 26), PAPER, 10) + ink(path(d`M${x} 46V${h * 0.32}`), 15) + (drainer ? fine(path(drainer), 9) : "");
}

export function hobCounter(w: number, h: number): string {
  const unit = w < HOB_BESIDE_MM, x = unit ? w / 2 : w * 0.397, pw = Math.min(760, w * 0.74), ph = Math.min(504, h * 0.84), oven = unit ? w - 20 : Math.min(600, w * 0.6);
  const burners = ([[1, -1, 105], [-1, -1, 82], [1, 1, 82], [-1, 1, 105]] as const).map(([sx, sy, size]) => {
    const r = Math.min(size, pw * 0.17, ph * 0.22), cx = x + sx * pw / 4, cy = h / 2 + sy * ph * 0.258;
    return ink(circle(cx, cy, r), 12) + fine(circle(cx, cy, r * 0.55), 9);
  }).join("");
  return worktop(w, h) + part(rect(x - pw / 2, (h - ph) / 2, pw, ph, 28), C.metal, 14) + burners + fine(rect(x - oven / 2, 0, oven, h), 10, "70 50");
}

export function fridge(w: number, h: number): string {
  return part(rect(0, 0, w, h, 10), C.metal, 15) + fine(path(d`M0 0L${w} ${h}M${w} 0L0 ${h}`), 9) + ink(path(d`M${w * 0.17} ${h - 40}H${w * 0.83}`), 12);
}

export function shower(w: number, h: number): string {
  const r = Math.min(w, h), glass = 34;
  return part(rect(0, 0, w, h, 24), "url(#art-tile)", 14) + fine(path(d`M${glass} ${glass}L${w / 2} ${h / 2}L${w - glass} ${glass}M${glass} ${h - glass}L${w / 2} ${h / 2}L${w - glass} ${h - glass}`), 8) +
    part(circle(w / 2, h / 2, r * 0.06), C.metal, 10) + ink(path(d`M${w / 2} 10V${h * 0.22}`), 15) + part(circle(w / 2, h * 0.24, r * 0.12), PAPER, 12) + fine(circle(w / 2, h * 0.24, r * 0.07), 8) +
    part(rect(0, 0, glass, h) + rect(w - glass, 0, glass, h) + rect(0, h - glass, w, glass), C.water, 11) + ink(path(d`M${w * 0.62} ${h - glass}v${glass}`), 14);
}

export function washingMachine(w: number, h: number): string {
  const r = Math.min(w, h) * 0.3, y = h * 0.46;
  return part(rect(0, 0, w, h, 24), PAPER, 15) + fine(path(d`M0 ${h - 44}H${w}`), 9) + part(circle(w / 2, y, r), C.water, 12) + fine(circle(w / 2, y, r * 0.68), 9) +
    part(path(d`M${w * 0.24} ${h - 44}Q${w / 2} ${h - 2} ${w * 0.76} ${h - 44}Z`), C.metal, 12);
}

/** A frame at the wall with its glass in front. */
export const mirror = (w: number, h: number, edge = Math.min(3, w / 4, h / 4)) => part(rect(edge, edge, w - 2 * edge, h - 2 * edge, 3), GRAIN, 7) + finish(rect(w * 0.03, h * 0.58, w * 0.94, h * 0.28, 0, { fill: C.water })) + fine(path(d`M${w * 0.03} ${h * 0.56}H${w * 0.97}`), 5);

export function tallCabinet(w: number, h: number): string {
  const n = Math.max(1, Math.round(w / 480));
  return part(rect(0, 0, w, h, 8), C.sage, 15) + fine(path(d`M0 0L${w} ${h}M${w} 0L0 ${h}M0 ${h - 36}H${w}`), 9) +
    ink(path(Array.from({ length: n }, (_, i) => d`M${w * (i + (i % 2 ? 0.1 : 0.7)) / n} ${h - 16}h${w * 0.2 / n}`).join("")), 13);
}

/** Dashed, as drawings show what hangs overhead. What stands below stays visible. */
export function wallCabinet(w: number, h: number): string {
  const n = Math.max(1, Math.round(w / 480));
  return finish(rect(0, 0, w, h, 0, { fill: C.sage, "fill-opacity": 0.35 })) + ink(rect(0, 0, w, h), 16, INK, "70 46") +
    fine(path(d`M0 ${h - 34}H${w}` + Array.from({ length: n - 1 }, (_, i) => d`M${w * (i + 1) / n} 0V${h}`).join("")), 9, "46 34");
}

// Lights ------------------------------------------------------------------------------------------
// What hangs from the ceiling or on a wall is dashed and see-through, like a wall cabinet. The middle of each light is solid.

const sheer = (s: string, fill: string) => finish(paint(s, fill).replaceAll("/>", ' fill-opacity="0.6"/>'));
const glow = (s: string) => sheer(s, C.shade);
const hung = (s: string, w: number, dash: string) => glow(s) + ink(s, w, INK, dash);
/** Four short rays between two rings, as drawings mark a light. */
const rays = (cx: number, cy: number, from: number, to: number, turn = 0.25) => path(Array.from({ length: 4 }, (_, i) => {
  const a = (i / 2 + turn) * Math.PI;
  return d`M${cx + Math.cos(a) * from} ${cy + Math.sin(a) * from}L${cx + Math.cos(a) * to} ${cy + Math.sin(a) * to}`;
}).join(""));

/** A ring with a cross through it. */
export const ceilingLight = (r: number) => {
  const e = r - 7;
  return hung(circle(r, r, e), 14, "46 30") + ink(rays(r, r, 0, e * 0.62), 12) + fine(circle(r, r, e * 0.62), 10);
};

/** Its cord is the solid point in the middle of a wide shade. */
export const pendant = (r: number) => {
  const e = r - 8;
  return hung(circle(r, r, e), 16, "56 36") + fine(circle(r, r, e * 0.55), 10) + part(circle(r, r, e * 0.2), C.metal, 12);
};

export function barPendants(w: number, h: number): string {
  const along = pendantsAlong(w), r = Math.min(h, w / along.length * 0.8) / 2, e = Math.max(r * 0.9, r - 7), y = h / 2;
  return ink(path(d`M${w * 0.01 + 7} ${y}H${w * 0.99 - 7}`), 14) +
    along.map((x) => hung(circle(w / 2 + x, y, e), 13, "38 26") + part(circle(w / 2 + x, y, e * 0.26), C.metal, 11)).join("");
}

export function chandelier(w: number, h: number): string {
  const globe = Math.min(130, Math.min(w, h) * 0.15) / 2, x = w / 2, y = h / 2;
  const spots = chandelierArms.map(({ across, along }) => [x + across * (x - globe - 8), y + along * (y - globe - 8)] as const);
  return ink(path(spots.map(([u, v]) => d`M${x} ${y}L${u} ${v}`).join("")), 13) + hung(spots.map(([u, v]) => circle(u, v, globe)).join(""), 13, "28 18") + part(circle(x, y, globe * 0.8), C.metal, 14);
}

/** Half a ring with its flat side at the wall. */
export function wallLight(w: number, h: number): string {
  const b = 5, plate = h * 0.16, r = w / 2 - b;
  return hung(path(d`M${b} ${plate}H${w - b}A${r} ${h - b - plate} 0 0 1 ${b} ${plate}Z`), 8, "20 13") + part(rect(w * 0.18, b * 0.8, w * 0.64, plate, 3), C.metal, 7);
}

/** A long bar on a short plate at the wall. */
export const mirrorLight = (w: number, h: number) => part(rect(w * 0.35, 5, w * 0.3, h * 0.24, 4), C.metal, 8) + hung(rect(6, h * 0.36, w - 12, h * 0.64 - 6, Math.min(w, h) * 0.2), 10, "34 20") +
  fine(path(d`M${w * 0.05} ${h * 0.66}H${w * 0.95}`), 7);

/** A shade with an open top above its foot. */
export const tableLamp = (r: number) => part(circle(r, r, r - 6), C.shade, 11) + fine(circle(r, r, r * 0.68), 7) + part(circle(r, r, r * 0.2), C.metal, 8);

// Appliances on walls and ceilings ------------------------------------------------------------------

/** A flat box at the wall with the flap where the air comes out along its front. */
export function airConditioner(w: number, h: number): string {
  const e = Math.min(7, w / 8), from = w * 0.09, to = w * 0.91, flap = h * 0.66, n = Math.max(2, Math.min(24, Math.round(w / 75)));
  return sheer(rect(e, 7, w - 2 * e, h - 14, Math.min(34, w / 6)), C.water) + ink(rect(e, 7, w - 2 * e, h - 14, Math.min(34, w / 6)), 14, INK, "46 30") +
    fine(path(d`M${from} ${h * 0.2}H${to}M${from} ${h * 0.32}H${to}`), 8) + ink(path(d`M${from} ${flap}H${to}`), 11) +
    fine(path(Array.from({ length: n }, (_, i) => d`M${from + (to - from) * (i + 0.5) / n} ${flap + 18}V${h - 28}`).join("")), 8);
}

/** Three blades around a motor, inside the circle that they sweep. The grain runs along each blade. */
export function ceilingFan(r: number): string {
  const blade = path(d`M${r * 0.24} ${-r * 0.075}L${r * 0.86} ${-r * 0.125}Q${r * 0.965} ${-r * 0.12} ${r * 0.965} 0Q${r * 0.965} ${r * 0.12} ${r * 0.86} ${r * 0.125}L${r * 0.24} ${r * 0.075}Z`);
  const iron = path(d`M${r * 0.12} ${-r * 0.03}L${r * 0.33} ${-r * 0.045}V${r * 0.045}L${r * 0.12} ${r * 0.03}Z`);
  return fine(circle(r, r, r - 8), 10, "46 34") + FAN_BLADES.map((angle) => at(r, r, sheer(blade, GRAIN) + ink(blade, 14) + part(iron, C.metal, 10), angle)).join("") +
    part(circle(r, r, r * 0.165), C.metal, 14) + fine(circle(r, r, r * 0.085), 9);
}

/** A dark screen in front of its bracket on the wall. */
export const tv = (w: number, h: number) => part(rect(w * 0.36, 3, w * 0.28, h * 0.4, 3), C.metal, 6) + part(rect(Math.min(3, w / 8), h * 0.4, w - 2 * Math.min(3, w / 8), h * 0.6 - 3, Math.min(6, w / 8)), C.screen, 6);

/** A round tank on its bracket, with the two pipes that lie under it and the dial at its front. */
export function waterHeater(w: number, h: number): string {
  const x = w / 2, r = w / 2 - 7, y = h - 7 - r, tank = circle(x, y, r);
  return part(rect(w * 0.24, 5, w * 0.52, h * 0.09, 6), C.metal, 10) + sheer(tank, C.water) + ink(tank, 14, INK, "46 30") + fine(circle(x, y, r * 0.72), 9) +
    [-1, 1].map((side) => part(circle(x + side * w * 0.15, y, w * 0.045), C.metal, 10)).join("") + part(rect(x - w * 0.08, h * 0.84, w * 0.16, h * 0.07, 10), C.metal, 9);
}
