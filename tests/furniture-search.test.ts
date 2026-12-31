import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { FURNITURE_GROUPS, furnitureCatalog } from "../studio/furnishings/catalog.ts";
import { bestMatch, groupFurniture, pictureScale, searchFurniture } from "../studio/furnishings/search.ts";

const all = furnitureCatalog();
const ids = (query: string) => searchFurniture(all, query).map((entry) => entry.id);

describe("furniture search", () => {
  test("shows everything for an empty or blank search", () => {
    for (const query of ["", "   "]) assert.equal(ids(query).length, all.length);
  });
  test("finds the name, the group and the other words", () => {
    assert.ok(ids("bookshelf").includes("bookshelf"));
    assert.deepEqual(ids("couch"), ["sofa"]);
    const bath = all.filter((entry) => entry.group === "Bath").map((entry) => entry.id);
    assert.ok(bath.every((id) => ids("bath").includes(id)));
  });
  test("ignores case, extra spaces, punctuation and word order", () => {
    assert.deepEqual(ids("  TABLE   coffee "), ["coffee-table"]);
    assert.deepEqual(ids("coffee-table"), ["coffee-table"]);
  });
  test("needs every word, in any field", () => {
    assert.deepEqual(ids("kitchen pantry"), ["tall-cabinet"]);
    assert.deepEqual(ids("sofa kitchen"), []);
  });
  test("finds part of a word and a plural", () => {
    assert.ok(ids("chair").includes("armchair"));
    assert.deepEqual(ids("chairs"), ids("chair"));
    assert.deepEqual(ids("stools"), ["bar-stool"]);
    assert.deepEqual(ids("benches"), ids("bench"));
    assert.deepEqual(ids("bookshelves"), ids("bookshelf"));
    assert.deepEqual(ids("glass"), ids("glas"));
  });
  test("finds nothing for unknown words", () => {
    assert.deepEqual(ids("piano"), []);
    for (const symbols of ["!!!", " - ", "×"]) {
      assert.deepEqual(ids(symbols), [], symbols);
      assert.equal(bestMatch(searchFurniture(all, symbols), symbols), undefined);
    }
  });
  test("prefers a name over the other words as the best match", () => {
    const best = (query: string) => bestMatch(searchFurniture(all, query), query)?.id;
    assert.equal(best("table"), "coffee-table");
    assert.equal(best("sink"), "sink-counter");
    assert.equal(best("chair"), "dining-chair");
    assert.equal(best("fridge"), "fridge");
    assert.equal(best("couch"), "sofa");
    assert.equal(best("piano"), undefined);
    assert.equal(best("stand"), "nightstand");
    assert.equal(best("shelves"), "bookshelf");
  });
});

test("finds appliances by the words people use", () => {
  const best = (query: string) => bestMatch(searchFurniture(all, query), query)?.id;
  for (const [id, queries] of [["air-conditioner", ["ac", "AC", "aircon", "air con", "split", "split unit", "air conditioner", "conditioner"]], ["ceiling-fan", ["fan", "fans", "ceiling fan"]],
    ["tv", ["tv", "telly", "television", "flat screen"]], ["water-heater", ["geyser", "boiler", "heater", "hot water", "water heater"]], ["tv-unit", ["tv unit", "media"]], ["washing-machine", ["machine", "washer"]]] as const)
    for (const query of queries) assert.equal(best(query), id, query);
});

test("groups keep the order of the catalog and leave out the empty ones", () => {
  assert.deepEqual(groupFurniture(all.toReversed()).map(({ group }) => group), [...FURNITURE_GROUPS]);
  assert.equal(groupFurniture(all).flatMap(({ entries }) => entries).length, all.length);
  assert.deepEqual(groupFurniture(searchFurniture(all, "desk")).map(({ group }) => group), ["Work", "Lighting"]);
  assert.deepEqual(groupFurniture([]), []);
});

test("pictures fit their space, and a larger object never looks smaller", () => {
  const drawn = all.map(({ id, width, height }) => ({ id, long: Math.max(width, height), w: width * pictureScale(width, height), h: height * pictureScale(width, height) }));
  for (const { id, w, h } of drawn) {
    assert.ok(w <= 100 && h <= 64, `${id} is ${w} by ${h}`);
    assert.ok(Math.max(w, h) >= 32, `${id} is too small to read`);
  }
  const wide = all.filter(({ width, height }) => width / height > 2).toSorted((a, b) => a.width - b.width).map(({ width, height }) => width * pictureScale(width, height));
  assert.deepEqual(wide, wide.toSorted((a, b) => a - b));
});
