/** Requests outside the page of rules, or unclear. `fields` are the keys of the brief that an answer has to name. */
export interface Unsupported { readonly id: string; readonly about: string; readonly request: unknown; readonly fields: readonly string[] }

const M2 = 1_000_000;
const good = { version: 1, width: 9870, depth: 8640, bedrooms: 2, bathrooms: 1, kitchen: "open", entry: "south" };
const { kitchen: _, ...undecided } = good;

export const unsupported: readonly Unsupported[] = ([
  ["one bedroom", { ...good, bedrooms: 1 }, ["bedrooms"]],
  ["four bedrooms", { ...good, width: 15200, bedrooms: 4 }, ["bedrooms"]],
  ["two bathrooms", { ...good, width: 12400, bathrooms: 2 }, ["bathrooms"]],
  ["a side below 4 m", { ...good, width: 3900, depth: 16000 }, ["width"]],
  ["a side above 30 m", { ...good, depth: 30500 }, ["depth"]],
  ["half a millimetre", { ...good, width: 9870.5 }, ["width"]],
  ["a width as text", { ...good, width: "9870" }, ["width"]],
  ["no word about the kitchen", undecided, ["kitchen"]],
  ["a second level", { ...good, levels: 2 }, ["levels"]],
  ["neighbours all around", { ...good, neighbours: ["north", "east", "south", "west"] }, ["neighbours"]],
  ["a view of the neighbour", { ...good, neighbours: ["west"], outlook: "west" }, ["outlook"]],
  ["a wish below the minimum", { ...good, areas: { living: { min: 34 * M2, want: 30 * M2 } } }, ["areas"]],
  ["an area for a third bedroom that is not there", { ...good, areas: { "bedroom-3": { min: 11 * M2 } } }, ["areas"]],
  ["an area for an open kitchen", { ...good, areas: { kitchen: { want: 12 * M2 } } }, ["areas"]],
  ["near a kitchen that is no room", { ...good, near: [{ rooms: ["kitchen", "bath"], how: "wall" }] }, ["near"]],
  ["an area for the hall", { ...good, areas: { hall: { min: 6 * M2 } } }, ["areas"]],
  ["a room near itself", { ...good, near: [{ rooms: ["bath", "bath"], how: "door" }] }, ["near"]],
  ["near without saying how", { ...good, near: [{ rooms: ["bath", "bedroom-1"], how: "close" }] }, ["near"]],
  ["two problems at once", { ...good, bedrooms: 5, entry: "street" }, ["bedrooms", "entry"]],
  // Which field is wrong when there is no brief at all is not settled, so any will do.
  ["nothing at all", null, []],
] satisfies [string, unknown, string[]][]).map(([about, request, fields], i) => ({ id: `unsupported-${String(i + 1).padStart(2, "0")}`, about, request, fields }));
