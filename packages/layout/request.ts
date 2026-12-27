import { type Brief, type Problem, type RoomKey, SIDES, type Side } from "./brief.ts";
import { roomsOf } from "./rules.ts";

const FIELDS = ["version", "width", "depth", "bedrooms", "bathrooms", "kitchen", "entry", "neighbours", "areas", "near", "outlook"] as const;
const ROOMS: readonly RoomKey[] = ["living", "kitchen", "bath", "bedroom-1", "bedroom-2", "bedroom-3", "hall"];
const HOW = ["wall", "door", "walk"];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isSide = (value: unknown): value is Side => SIDES.includes(value as Side);
const isRoom = (value: unknown): value is RoomKey => ROOMS.includes(value as RoomKey);
const isArea = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Reads a request from outside. It lists every problem, so that someone can mend them in one go. */
export function readRequest(request: unknown): { readonly brief: Brief } | { readonly problems: readonly Problem[] } {
  const given = isRecord(request) ? request : {}, problems: Problem[] = [];
  const wrong = (field: string, message: string) => { problems.push({ field, message }); };
  if (!isRecord(request)) wrong("version", "The request is not a set of fields.");
  for (const field of Object.keys(given)) if (!(FIELDS as readonly string[]).includes(field)) wrong(field, `The field "${field}" is unknown.`);

  if (given.version !== 1) wrong("version", "The version has to be 1.");
  for (const field of ["width", "depth"] as const) {
    const size = given[field];
    if (typeof size !== "number" || !Number.isSafeInteger(size)) wrong(field, `The ${field} has to be a whole number of millimetres.`);
    else if (size < 4000 || size > 30000) wrong(field, `The ${field} has to be between 4,000 and 30,000 mm. It is ${size.toLocaleString("en-US")} mm.`);
  }
  if (given.bedrooms !== 2 && given.bedrooms !== 3) wrong("bedrooms", "Only homes with 2 or 3 bedrooms are supported.");
  if (given.bathrooms !== 1) wrong("bathrooms", "Only homes with 1 bathroom are supported.");
  if (given.kitchen !== "open" && given.kitchen !== "separate") wrong("kitchen", 'The kitchen has to be "open" or "separate".');
  if (!isSide(given.entry)) wrong("entry", "The entry has to be on the north, east, south or west side.");

  // Without these two fields, nobody knows which rooms the home has. Then no room counts as missing.
  const known = (given.bedrooms === 2 || given.bedrooms === 3) && (given.kitchen === "open" || given.kitchen === "separate");
  const has = known ? new Set<unknown>([...roomsOf({ bedrooms: given.bedrooms as 2 | 3, kitchen: given.kitchen as "open" }), "hall"]) : new Set<unknown>(ROOMS);
  const absent = (room: RoomKey) => room === "kitchen" ? "An open kitchen is part of the living room, so it has no area or place of its own." : `The home has no ${room}.`;

  const { neighbours, areas, near, outlook } = given;
  if (neighbours !== undefined) {
    if (!Array.isArray(neighbours) || !neighbours.every(isSide)) wrong("neighbours", "The neighbours have to be a list of sides: north, east, south or west.");
    else if (new Set(neighbours).size === 4) wrong("neighbours", "With neighbours on all four sides no room can have a window.");
  }
  if (outlook !== undefined) {
    if (!isSide(outlook)) wrong("outlook", "The outlook has to be north, east, south or west.");
    else if (Array.isArray(neighbours) && neighbours.includes(outlook)) wrong("outlook", `The ${outlook} side is against a neighbour, so there is nothing to look out on.`);
  }
  if (areas !== undefined && !isRecord(areas)) wrong("areas", "The areas have to be given for each room.");
  else for (const [room, area] of Object.entries(areas ?? {})) {
    if (area === undefined) continue;
    if (!isRoom(room)) wrong("areas", `The room "${room}" is unknown.`);
    else if (room === "hall") wrong("areas", "The hall gets the area that is left, so it cannot have one of its own.");
    else if (!has.has(room)) wrong("areas", absent(room));
    if (!isRecord(area)) { wrong("areas", `The area of ${room} has to be a "min", a "want" or both.`); continue; }
    for (const field of Object.keys(area)) if (field !== "min" && field !== "want") wrong("areas", `The field "${field}" of ${room} is unknown.`);
    const { min, want } = area;
    for (const [name, value] of [["min", min], ["want", want]] as const)
      if (value !== undefined && !isArea(value)) wrong("areas", `The "${name}" of ${room} has to be a number of square millimetres.`);
    if (isArea(min) && isArea(want) && want < min) wrong("areas", `The wish for ${room} is smaller than its own minimum.`);
  }
  if (near !== undefined && !Array.isArray(near)) wrong("near", "The rooms to keep near each other have to be a list.");
  else for (const wish of (near as unknown[] | undefined) ?? []) {
    if (!isRecord(wish)) { wrong("near", 'Each entry needs two "rooms" and "how" they are near.'); continue; }
    for (const field of Object.keys(wish)) if (field !== "rooms" && field !== "how") wrong("near", `The field "${field}" is unknown.`);
    if (!HOW.includes(wish.how as string)) wrong("near", 'Rooms are near by a "wall", a "door" or a "walk".');
    const { rooms } = wish;
    if (!Array.isArray(rooms) || rooms.length !== 2 || !rooms.every(isRoom)) { wrong("near", "Each entry needs exactly two rooms of the home."); continue; }
    if (rooms[0] === rooms[1]) wrong("near", `A room cannot be near itself: ${rooms[0]}.`);
    for (const room of new Set(rooms)) if (!has.has(room)) wrong("near", absent(room));
  }
  // Every field has been checked above.
  return problems.length ? { problems } : { brief: given as unknown as Brief };
}
