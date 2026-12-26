import type { RoomKey, Side } from "./brief.ts";
import type { Home } from "./home.ts";
import { inM2, isBedroom } from "./rules.ts";

/** A name is read at a glance, on a card. */
const LONGEST = 45;

interface Place { readonly room: RoomKey; readonly x: number; readonly y: number }
/** The rooms of a home by their place in it, from 0 to 1. A hall lies everywhere and nowhere. */
export function places({ sketch }: Home): Place[] {
  const xs = sketch.cells.map(({ box }) => box[0] + box[2]), ys = sketch.cells.map(({ box }) => box[1] + box[3]), wide = Math.max(...xs) - 150, high = Math.max(...ys) - 150, sums = new Map<RoomKey, [number, number, number]>();
  for (const { room, box: [x, y, w, h] } of sketch.cells) {
    const sum = sums.get(room) ?? [0, 0, 0], size = w * h;
    sums.set(room, [sum[0] + (x - 150 + w / 2) / wide * size, sum[1] + (y - 150 + h / 2) / high * size, sum[2] + size]);
  }
  return [...sums].filter(([room]) => room !== "hall").map(([room, [x, y, size]]) => ({ room, x: x / size, y: y / size }));
}

/** The side on which all of these rooms clearly lie. */
function sideOf(rooms: readonly Place[]): Side | undefined {
  const least = (off: (place: Place) => number) => Math.min(...rooms.map(off));
  const [best] = ([["north", least(({ y }) => 0.5 - y)], ["south", least(({ y }) => y - 0.5)], ["west", least(({ x }) => 0.5 - x)], ["east", least(({ x }) => x - 0.5)]] as [Side, number][]).sort((a, b) => b[1] - a[1]);
  return best && best[1] > 0.1 ? best[0] : undefined;
}

/** What can be said about a home beside its family, the most telling first. All of it is true, or left out. */
const TRAITS: readonly ((home: Home) => string | undefined)[] = [
  home => {
    const beds = places(home).filter(({ room }) => isBedroom(room)), side = sideOf(beds);
    if (side) return `bedrooms in the ${side}`;
    const apart = (at: (place: Place) => number) => Math.min(0.4 - Math.min(...beds.map(at)), Math.max(...beds.map(at)) - 0.6), across = apart(({ x }) => x), down = apart(({ y }) => y);
    return Math.max(across, down) <= 0 ? undefined : across > down ? "bedrooms east and west" : "bedrooms north and south";
  },
  ({ links }) => links.includes("front hall") ? "hall at the front door" : "front door to the living room",
  home => placed(home, "living", "living room"),
  home => placed(home, "kitchen", "kitchen"),
  home => placed(home, "bedroom-1", "main bedroom"),
  home => placed(home, "bath", "bathroom"),
  ({ links, sketch }) => {
    if (!sketch.cells.some(({ room }) => room === "hall")) return undefined;
    const own = links.filter(link => isBedroom(link.split(" ")[0] as RoomKey)), off = own.filter(link => link.endsWith("living")).length;
    return off === 0 ? "all bedrooms off the hall" : off === 1 ? "one bedroom off the living room" : undefined;
  },
  ({ links }) => links.includes("kitchen hall") ? "kitchen off the hall" : links.includes("kitchen living") ? "kitchen off the living room" : undefined,
  ({ links }) => links.includes("bath hall") ? "bathroom off the hall" : "bathroom off the living room",
];
function placed(home: Home, room: RoomKey, name: string) {
  const own = places(home).filter(place => place.room === room), side = sideOf(own);
  return side ? `${name} in the ${side}` : own.length ? `${name} in the middle` : undefined;
}

const join = (family: string, trait: string) => `${family}, ${trait}`.replace("bedroom wing, bedrooms in", "bedroom wing in");

/** A name for each option of one answer. Options of the same family get what sets them apart. */
export function namesOf(homes: readonly Home[], areas: readonly (number | undefined)[]): string[] {
  const names = homes.map(({ sketch }) => sketch.family);
  for (const family of new Set(names)) {
    const alike = homes.flatMap((home, i) => home.sketch.family === family ? [i] : []);
    if (alike.length < 2) continue;
    const traits = [...TRAITS.map(trait => alike.map(i => trait(homes[i] as Home))), alike.map(i => `${inM2(areas[i] ?? 0)} living room`)];
    const told = (trait: readonly (string | undefined)[]) => trait.map(text => text && join(family, text)).map(name => name && name.length <= LONGEST ? name : undefined);
    // One trait that is different for each says most. Otherwise each gets one that is true for it alone.
    const lines = traits.map(told), one = lines.find(line => line.every(Boolean) && new Set(line).size === line.length);
    alike.forEach((i, k) => { names[i] = (one ?? lines.find(line => line[k] && line.filter(name => name === line[k]).length === 1))?.[k] ?? family; });
  }
  return names;
}
