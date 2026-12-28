// The journeys compare screenshots. They may overlook what a graphics driver does, and nothing else.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { deflateSync } from "node:zlib";

const { difference, same } = createRequire(import.meta.url)("../benchmarks/pictures.cjs") as { difference(a: Buffer, b: Buffer): { count: number; most: number }; same(a: Buffer, b: Buffer): boolean };
const WIDE = 40, HIGH = 25;

/** A PNG that uses each of the five row filters. Its checksums are left out, as nothing here reads them. */
function png(change: (data: Uint8Array) => void = () => {}, high = HIGH) {
  const row = WIDE * 3, data = Uint8Array.from({ length: row * high }, (_, i) => (i * 37 + (i >> 4) * 11) % 251), raw = Buffer.alloc((row + 1) * high);
  change(data);
  for (let y = 0; y < high; y++) {
    const filter = y % 5;
    raw[y * (row + 1)] = filter;
    for (let i = 0; i < row; i++) {
      const at = y * row + i, a = i < 3 ? 0 : data[at - 3] as number, b = y ? data[at - row] as number : 0, c = y && i >= 3 ? data[at - row - 3] as number : 0, p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)], paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      raw[y * (row + 1) + 1 + i] = (data[at] as number) - ([0, a, b, (a + b) >> 1, paeth][filter] as number) & 255;
    }
  }
  const chunk = (name: string, body: Buffer) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length); head.write(name, 4, "latin1"); return Buffer.concat([head, body, Buffer.alloc(4)]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(WIDE); header.writeUInt32BE(high, 4); header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const pixels = (count: number, step: number) => (data: Uint8Array) => { for (let i = 0; i < count; i++) { const at = i * 71 * 3 + 1; data[at] = (data[at] as number) + step; } };

test("counts the pixels that differ and by how much", () => {
  assert.deepEqual(difference(png(), png()), { count: 0, most: 0 });
  assert.deepEqual(difference(png(), png(pixels(1, 1))), { count: 1, most: 1 });
  assert.deepEqual(difference(png(), png(pixels(9, 4))), { count: 9, most: 4 });
  assert.equal(difference(png(), png(undefined, HIGH - 1)).count, Infinity);
});

test("three pixels may move by one step, and no more", () => {
  assert.ok(same(png(), png(pixels(3, 1))));
  assert.ok(!same(png(), png(pixels(4, 1))));
  assert.ok(!same(png(), png(pixels(1, 2))));
  assert.ok(!same(png(), png(undefined, HIGH - 1)));
});
