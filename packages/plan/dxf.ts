// Lightweight ASCII DXF for 2D linework. Coordinates are millimetres with y up, as in CAD.
//
// Limitations:
// - Export writes LINE entities only, as AutoCAD R12 (AC1009) with $INSUNITS = 4 (mm).
//   $INSUNITS is an R2000 header variable; R12-only readers ignore it, so the 1:1 mm
//   scale must also be stated wherever the file is handed off.
// - Import reads LINE entities in the ENTITIES section only. Z, thickness and extrusion
//   are dropped (plan projection). Every other entity there, including POLYLINE,
//   LWPOLYLINE, ARC, CIRCLE, TEXT, DIMENSION and INSERT (blocks), counts as skipped.
//   POLYLINE sub-entities (VERTEX, SEQEND) are not counted separately.
// - Binary DXF and DWG are rejected.

export interface Line {
  layer: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const DXF_LAYERS = ["WALLS", "OPENINGS", "FURNITURE", "DIMENSIONS"] as const;
export type DxfLayer = (typeof DXF_LAYERS)[number];

/** Largest coordinate magnitude accepted on export or after import scaling: 1000 km. */
export const MAX_COORDINATE_MM = 1e9;
export const MAX_LINES = 200_000;
export const MAX_DXF_CHARS = 32 * 1024 * 1024;

// AutoCAD Color Index per layer, so layers stay distinguishable in a viewer.
const LAYER_COLORS: Record<DxfLayer, number> = {
  WALLS: 7,
  OPENINGS: 4,
  FURNITURE: 3,
  DIMENSIONS: 1,
};

// $INSUNITS codes this importer accepts, in millimetres per drawing unit.
const MM_PER_INSUNIT: ReadonlyMap<number, number> = new Map([
  [1, 25.4], // inches
  [2, 304.8], // feet
  [4, 1], // millimetres
  [5, 10], // centimetres
  [6, 1000], // metres
  [14, 100], // decimetres
]);

export class DxfError extends Error {
  override name = "DxfError";
}

function isLayer(name: string): name is DxfLayer {
  return (DXF_LAYERS as readonly string[]).includes(name);
}

export function formatNumber(n: number): string {
  if (Object.is(n, -0) || n === 0) return "0";
  const text = String(n);
  // String() switches to exponent form below 1e-6; keep plain decimals for old readers.
  return text.includes("e") ? n.toFixed(12).replace(/\.?0+$/, "") : text;
}

export function writeDxf(lines: readonly Line[]): string {
  if (lines.length > MAX_LINES) {
    throw new RangeError(`Too many lines to export: ${lines.length} > ${MAX_LINES}`);
  }
  const out: string[] = [];
  const pair = (code: number, value: string | number) => {
    out.push(String(code), typeof value === "number" ? formatNumber(value) : value);
  };

  pair(0, "SECTION");
  pair(2, "HEADER");
  pair(9, "$ACADVER");
  pair(1, "AC1009");
  pair(9, "$INSUNITS");
  pair(70, 4);
  pair(0, "ENDSEC");

  pair(0, "SECTION");
  pair(2, "TABLES");
  pair(0, "TABLE");
  pair(2, "LTYPE");
  pair(70, 1);
  pair(0, "LTYPE");
  pair(2, "CONTINUOUS");
  pair(70, 0);
  pair(3, "Solid line");
  pair(72, 65);
  pair(73, 0);
  pair(40, 0);
  pair(0, "ENDTAB");
  pair(0, "TABLE");
  pair(2, "LAYER");
  pair(70, DXF_LAYERS.length);
  for (const layer of DXF_LAYERS) {
    pair(0, "LAYER");
    pair(2, layer);
    pair(70, 0);
    pair(62, LAYER_COLORS[layer]);
    pair(6, "CONTINUOUS");
  }
  pair(0, "ENDTAB");
  pair(0, "ENDSEC");

  pair(0, "SECTION");
  pair(2, "ENTITIES");
  lines.forEach((line, index) => {
    if (!isLayer(line.layer)) {
      throw new RangeError(`Line ${index} uses unknown layer ${JSON.stringify(line.layer)}`);
    }
    const coords = [line.x1, line.y1, line.x2, line.y2];
    if (coords.some((n) => !Number.isFinite(n) || Math.abs(n) > MAX_COORDINATE_MM)) {
      throw new RangeError(`Line ${index} has a coordinate outside ±${MAX_COORDINATE_MM} mm`);
    }
    pair(0, "LINE");
    pair(8, line.layer);
    pair(10, line.x1);
    pair(20, line.y1);
    pair(30, 0);
    pair(11, line.x2);
    pair(21, line.y2);
    pair(31, 0);
  });
  pair(0, "ENDSEC");
  pair(0, "EOF");
  return `${out.join("\r\n")}\r\n`;
}

type Pair = readonly [code: number, value: string];

function parsePairs(text: string): Pair[] {
  if (text.length > MAX_DXF_CHARS) {
    throw new DxfError(`DXF exceeds ${MAX_DXF_CHARS} characters`);
  }
  if (text.startsWith("AutoCAD Binary DXF")) {
    throw new DxfError("Binary DXF is not supported; save as ASCII DXF");
  }
  const raw = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  if (raw.at(-1) === "") raw.pop();
  if (raw.length % 2 !== 0) {
    throw new DxfError("Malformed DXF: group codes and values are unpaired");
  }
  const pairs: Pair[] = [];
  for (let i = 0; i < raw.length; i += 2) {
    const codeText = (raw[i] as string).trim();
    if (!/^-?\d{1,4}$/.test(codeText)) {
      throw new DxfError(`Malformed DXF: invalid group code at line ${i + 1}`);
    }
    const code = Number(codeText);
    if (code === 999) continue; // comment
    pairs.push([code, (raw[i + 1] as string).trim()]);
  }
  return pairs;
}

function parseCoordinate(value: string, where: string): number {
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value)) {
    throw new DxfError(`Malformed DXF: non-numeric coordinate ${JSON.stringify(value)} ${where}`);
  }
  return Number(value);
}

function readInsunits(pairs: readonly Pair[]): number | undefined {
  let inHeader = false;
  for (let i = 0; i < pairs.length; i++) {
    const [code, value] = pairs[i] as Pair;
    if (code === 0 && value === "SECTION" && pairs[i + 1]?.[1] === "HEADER") inHeader = true;
    else if (code === 0 && value === "ENDSEC" && inHeader) return undefined;
    else if (inHeader && code === 9 && value === "$INSUNITS") {
      const next = pairs[i + 1];
      if (next?.[0] !== 70 || !/^-?\d+$/.test(next[1])) {
        throw new DxfError("Malformed DXF: $INSUNITS has no integer value");
      }
      return Number(next[1]);
    }
  }
  return undefined;
}

function resolveScale(pairs: readonly Pair[], mmPerUnit: number | undefined): number {
  if (mmPerUnit !== undefined) {
    if (!Number.isFinite(mmPerUnit) || mmPerUnit <= 0 || mmPerUnit > 1e6 || mmPerUnit < 1e-6) {
      throw new RangeError("mmPerUnit must be a finite number between 1e-6 and 1e6");
    }
    return mmPerUnit;
  }
  const units = readInsunits(pairs);
  if (units === undefined) {
    throw new DxfError("DXF declares no $INSUNITS; pass mmPerUnit to set the scale");
  }
  const scale = MM_PER_INSUNIT.get(units);
  if (scale === undefined) {
    throw new DxfError(`Unsupported $INSUNITS ${units}; pass mmPerUnit to set the scale`);
  }
  return scale;
}

/**
 * Reads LINE entities as reference linework in millimetres, y up.
 * The scale comes from $INSUNITS unless mmPerUnit overrides it.
 * `skipped` counts other entities in the ENTITIES section.
 */
export function readDxf(text: string, mmPerUnit?: number): { lines: Line[]; skipped: number } {
  const pairs = parsePairs(text);
  if (pairs.at(-1)?.[0] !== 0 || pairs.at(-1)?.[1] !== "EOF") {
    throw new DxfError("Malformed DXF: missing EOF marker (file may be truncated)");
  }
  const scale = resolveScale(pairs, mmPerUnit);

  const start = pairs.findIndex(
    ([code, value], i) => code === 0 && value === "SECTION" && pairs[i + 1]?.[1] === "ENTITIES",
  );
  const lines: Line[] = [];
  let skipped = 0;
  if (start === -1) return { lines, skipped };

  let i = start + 2;
  for (;;) {
    const head = pairs[i];
    if (!head) throw new DxfError("Malformed DXF: ENTITIES section has no ENDSEC");
    if (head[0] !== 0) throw new DxfError("Malformed DXF: expected an entity start");
    const type = head[1];
    if (type === "ENDSEC") break;
    let end = i + 1;
    while (end < pairs.length && (pairs[end] as Pair)[0] !== 0) end++;
    const fields = pairs.slice(i + 1, end);
    i = end;

    if (type !== "LINE") {
      if (type !== "VERTEX" && type !== "SEQEND") skipped++;
      continue;
    }
    if (lines.length >= MAX_LINES) {
      throw new DxfError(`DXF has more than ${MAX_LINES} LINE entities`);
    }
    const where = `in LINE ${lines.length}`;
    const field = (code: number): string | undefined => fields.find(([c]) => c === code)?.[1];
    const coord = (code: number): number => {
      const value = field(code);
      if (value === undefined) {
        throw new DxfError(`Malformed DXF: missing group ${code} ${where}`);
      }
      const mm = parseCoordinate(value, where) * scale;
      if (!Number.isFinite(mm) || Math.abs(mm) > MAX_COORDINATE_MM) {
        throw new DxfError(`Coordinate ${value} ${where} is outside ±${MAX_COORDINATE_MM} mm`);
      }
      return mm === 0 ? 0 : mm;
    };
    const layer = field(8) ?? "0";
    if (layer.length === 0 || layer.length > 255) {
      throw new DxfError(`Malformed DXF: invalid layer name ${where}`);
    }
    lines.push({ layer, x1: coord(10), y1: coord(20), x2: coord(11), y2: coord(21) });
  }
  return { lines, skipped };
}
