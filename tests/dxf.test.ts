import assert from "node:assert/strict";
import { test } from "node:test";
import { DxfError, type Line, readDxf, writeDxf } from "../packages/plan/dxf.ts";

const plan: Line[] = [
  { layer: "WALLS", x1: 0, y1: 0, x2: 7600, y2: 0 },
  { layer: "WALLS", x1: 7600, y1: 0, x2: 7600, y2: 3400 },
  { layer: "OPENINGS", x1: 900, y1: 0, x2: 1800, y2: 0 },
  { layer: "FURNITURE", x1: -12.5, y1: 0.000001, x2: 2000.25, y2: 1600 },
  { layer: "DIMENSIONS", x1: 0, y1: -600, x2: 7600, y2: -600 },
];

const dxf = (headerUnits: string | null, entities: string[]): string =>
  [
    ...(headerUnits === null
      ? []
      : ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", headerUnits, "0", "ENDSEC"]),
    "0",
    "SECTION",
    "2",
    "ENTITIES",
    ...entities,
    "0",
    "ENDSEC",
    "0",
    "EOF",
    "",
  ].join("\n");

const line = (layer: string, ...xy: [string, string, string, string]) => [
  "0", "LINE", "8", layer, "10", xy[0], "20", xy[1], "30", "0", "11", xy[2], "21", xy[3], "31", "0",
];

test("export round-trips exactly through the reader, in millimetres with y up", () => {
  const text = writeDxf(plan);
  assert.match(text, /\$INSUNITS\r\n70\r\n4\r\n/);
  for (const layer of ["WALLS", "OPENINGS", "FURNITURE", "DIMENSIONS"]) {
    assert.match(text, new RegExp(`\r\nLAYER\r\n2\r\n${layer}\r\n`));
  }
  assert.doesNotMatch(text, /e-/, "no exponent notation for old readers");
  assert.deepEqual(readDxf(text), { lines: plan, skipped: 0 });
  assert.deepEqual(readDxf(writeDxf([])), { lines: [], skipped: 0 });
});

test("export rejects unknown layers and unsafe coordinates", () => {
  assert.throws(() => writeDxf([{ ...(plan[0] as Line), layer: "0" }]), RangeError);
  for (const bad of [NaN, Infinity, 1e9 + 1, -1e10]) {
    assert.throws(() => writeDxf([{ ...(plan[0] as Line), y2: bad }]), RangeError);
  }
  assert.doesNotThrow(() => writeDxf([{ ...(plan[0] as Line), x1: -1e9 }]));
});

test("import scales by $INSUNITS and counts unsupported entities", () => {
  const entities = [
    ...line("A-WALL", "1", "2.5", "-3", "4"),
    "0", "CIRCLE", "8", "0", "10", "0", "20", "0", "40", "5",
    "0", "POLYLINE", "8", "0", "66", "1",
    "0", "VERTEX", "10", "0", "20", "0",
    "0", "VERTEX", "10", "1", "20", "1",
    "0", "SEQEND",
    "0", "LINE", "10", "0", "20", "0", "11", "1E3", "21", ".5",
  ];
  const metres = readDxf(dxf("6", entities));
  assert.equal(metres.skipped, 2);
  assert.deepEqual(metres.lines, [
    { layer: "A-WALL", x1: 1000, y1: 2500, x2: -3000, y2: 4000 },
    { layer: "0", x1: 0, y1: 0, x2: 1e6, y2: 500 },
  ]);
  assert.deepEqual(readDxf(dxf("1", line("X", "1", "0", "0", "10"))).lines[0], {
    layer: "X", x1: 25.4, y1: 0, x2: 0, y2: 254,
  });
});

test("import refuses unknown or missing units unless the caller sets the scale", () => {
  const entities = line("X", "1", "1", "2", "2");
  for (const units of [null, "0", "3", "99"]) {
    assert.throws(() => readDxf(dxf(units, entities)), DxfError);
    assert.deepEqual(readDxf(dxf(units, entities), 10).lines[0], {
      layer: "X", x1: 10, y1: 10, x2: 20, y2: 20,
    });
  }
  // An override also wins over declared units.
  assert.equal(readDxf(dxf("6", entities), 1).lines[0]?.x2, 2);
  for (const scale of [0, -1, NaN, Infinity, 1e7]) {
    assert.throws(() => readDxf(dxf("4", entities), scale), RangeError);
  }
});

test("import rejects malformed, truncated and out-of-range files", () => {
  const good = dxf("4", line("X", "0", "0", "1", "1"));
  const cases: string[] = [
    good.replace(/0\nEOF\n$/, ""), // truncated
    good.replace("\n10\n", "\nten\n"), // bad group code
    good.replace("$INSUNITS\n70\n4\n", "$INSUNITS\n70\n"), // unpaired
    good.replace("\n10\n0\n", "\n10\n1,5\n"), // non-numeric coordinate
    good.replace("\n21\n1\n", "\n21\nNaN\n"),
    good.replace("\n11\n1\n", "\n11\n1e400\n"), // overflows to Infinity
    good.replace("\n11\n1\n", "\n11\n2e9\n"), // beyond the coordinate limit
    good.replace("8\nX\n10\n0\n", "8\nX\n"), // missing start point
    good.replace("0\nENDSEC\n0\nEOF", "0\nEOF"), // ENTITIES without ENDSEC
    "AutoCAD Binary DXF\r\n\u001a\u0000",
    "",
  ];
  for (const text of cases) assert.throws(() => readDxf(text), DxfError, JSON.stringify(text));
  // Scaling can also push a coordinate past the limit.
  assert.throws(() => readDxf(dxf("6", line("X", "0", "0", "2000000", "0"))), DxfError);
});

test("import tolerates CRLF, padding, comments and files without entities", () => {
  const padded = dxf("4", ["999", "a comment", ...line(" X ", " 1 ", "2", "3", "4")]).replaceAll(
    "\n",
    "\r\n",
  );
  assert.deepEqual(readDxf(`﻿${padded}`), {
    lines: [{ layer: "X", x1: 1, y1: 2, x2: 3, y2: 4 }],
    skipped: 0,
  });
  assert.deepEqual(readDxf("0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nEOF\n"), {
    lines: [],
    skipped: 0,
  });
});
