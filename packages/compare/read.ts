import { handing } from "../plan/door.ts";
import { analyze } from "../plan/engine.ts";
import { type FinishUse, floorFinish, ITEM_USES, presentFinishes, wallFinish } from "../plan/finishes.ts";
import { furnitureBounds, furnitureForm, furnitureKind } from "../plan/furniture.ts";
import { axis, contains } from "../plan/geometry.ts";
import type { Box, FurnitureKind, Item, Opening, Plan, Plate, Wall } from "../plan/model.ts";

export type View = ReturnType<typeof analyze>;
export type Face = View["faces"][number];

/** A wall with its run, and the enclosures that it touches on either side: first above or on the left, then the other way. */
export interface WallSeen { readonly id: string; readonly wall: Wall; readonly run: ReturnType<typeof axis>; readonly box: Box; readonly beside: readonly [readonly number[], readonly number[]]; /** Whether open air is along all of one side. */ readonly outside: boolean }
export interface OpeningSeen { readonly id: string; readonly opening: Opening; readonly host: WallSeen; readonly box: Box; readonly from: number; readonly to: number; readonly hinge: string; readonly swing: string; readonly beside: readonly number[] }
export interface ItemSeen { readonly id: string; readonly item: Item; readonly kind: FurnitureKind | undefined; readonly box: Box; readonly width: number; readonly depth: number; readonly turn: number; readonly finishes: Readonly<Partial<Record<FinishUse, string>>>; readonly room: number | undefined }
export interface PlateSeen { readonly id: string; readonly plate: Plate; readonly host: WallSeen; readonly along: number }

/** One plan, read once: everything in the world coordinates in which the other plan is as well. */
export interface Side {
  readonly plan: Plan; readonly view: View;
  readonly walls: readonly WallSeen[]; readonly openings: readonly OpeningSeen[]; readonly items: readonly ItemSeen[]; readonly plates: readonly PlateSeen[];
}

export const middle = ([x, y, w, h]: Box) => ({ x: x + w / 2, y: y + h / 2 });

/** What a person sees of the finishes. A choice that looks like no choice is none. */
export const roomFinishes = ({ room }: Face) => ({ floor: floorFinish(room), walls: wallFinish(room) });
const itemFinishes = (item: Item): Readonly<Partial<Record<FinishUse, string>>> => {
  const usual = presentFinishes(furnitureKind(item));
  return Object.fromEntries(ITEM_USES.flatMap(use => { const name = item[use] ?? usual[use]; return name ? [[use, name]] : []; }));
};

export function read(plan: Plan): Side {
  const view = analyze(plan), at = (x: number, y: number) => view.faces.findIndex(({ outline }) => contains(outline, { x, y }));
  const walls = plan.walls.map((wall): WallSeen => {
    const run = axis(wall), half = wall.thickness / 2, { horizontal, min, max } = run;
    // Where other walls end at this one the enclosure beside it can change, and only there.
    const ends = new Set([min, max]);
    for (const other of plan.walls) {
      const r = axis(other);
      if (r.horizontal !== horizontal && r.at > min && r.at < max && r.min <= run.at && r.max >= run.at) ends.add(r.at);
    }
    const stops = [...ends].sort((a, b) => a - b), probes = stops.slice(1).map((stop, i) => (stop + (stops[i] ?? stop)) / 2);
    const found = [-1, 1].map(side => probes.map(along => { const across = run.at + side * (half + 0.5); return horizontal ? at(along, across) : at(across, along); }));
    const rooms = (side: number) => [...new Set(found[side]?.filter(i => i >= 0))];
    return {
      id: wall.id, wall, run, beside: [rooms(0), rooms(1)], outside: found.some(side => side.every(i => i < 0)),
      box: horizontal ? [min, run.at - half, max - min, wall.thickness] : [run.at - half, min, wall.thickness, max - min],
    };
  });
  const byId = new Map(walls.map(wall => [wall.id, wall]));
  const openings = plan.openings.flatMap((opening): OpeningSeen[] => {
    const host = byId.get(opening.host), box = view.cuts.get(opening.id);
    if (!host || !box) return [];
    const { horizontal } = host.run, { x, y } = middle(box), [, , w, h] = box;
    const beside = [-1, 1].map(side => horizontal ? at(x, y + side * (h / 2 + 1)) : at(x + side * (w / 2 + 1), y)).filter(i => i >= 0);
    return [{ id: opening.id, opening, host, box, from: horizontal ? box[0] : box[1], to: horizontal ? box[0] + w : box[1] + h, beside, ...(opening.kind === "door" ? handing(opening, horizontal) : { hinge: "", swing: "" }) }];
  });
  const items = plan.items.map((item): ItemSeen => {
    const { kind, rotation, footprint } = furnitureForm(item), box = furnitureBounds(item), { x, y } = middle(box), room = at(x, y);
    return { id: item.id, item, kind, box, width: footprint[2], depth: footprint[3], turn: rotation, finishes: itemFinishes(item), room: room < 0 ? undefined : room };
  });
  const plates = (plan.plates ?? []).flatMap((plate): PlateSeen[] => {
    const host = byId.get(plate.host);
    return host ? [{ id: plate.id, plate, host, along: host.run.start + host.run.sign * plate.offset }] : [];
  });
  return { plan, view, walls, openings, items, plates };
}
