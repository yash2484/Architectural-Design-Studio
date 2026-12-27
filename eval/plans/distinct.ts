import type { Plan } from "../../packages/plan/model.ts";
import type { Brief } from "../../packages/layout/brief.ts";
import { outline } from "./check.ts";

/** Zones lie elsewhere when one of them has moved by this share of the home, whatever way the plan is mirrored. */
const MOVED = 0.2;

/** Whether two options are two ideas: other rooms connect, or living, sleeping or bath lie elsewhere. A mirror image is the same idea. */
export function distinct(brief: Pick<Brief, "width" | "depth">, a: Plan, b: Plan): boolean {
  const first = outline(brief, a), second = outline(brief, b);
  return joins(first) !== joins(second) || Math.min(...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x = 1, y = 1]) => {
    const from = zones(first), to = zones(second);
    return Math.max(...from.map((at, i) => Math.max(Math.abs(at.x - x * (to[i]?.x ?? 0)) / brief.width, Math.abs(at.y - y * (to[i]?.y ?? 0)) / brief.depth)));
  })) > MOVED;

  /** Bedrooms 2 and 3 may swap their names. */
  function joins({ joins: all }: typeof first) {
    const names = [["bedroom-2", "bedroom-3"], ["bedroom-3", "bedroom-2"]].map(([two = "", three = ""]) =>
      [...new Set(all.map(pair => pair.map(room => room === "bedroom-2" ? two : room === "bedroom-3" ? three : room).sort().join("+")))].sort().join());
    return names.sort()[0];
  }
  /** The middles of living with an own kitchen, sleeping and bath, measured from the middle of the home. */
  function zones({ areas, middles }: typeof first) {
    return [["living", "kitchen"], ["bedroom-1", "bedroom-2", "bedroom-3"], ["bath"]].map(rooms => {
      let x = 0, y = 0, sum = 0;
      for (const room of rooms) { const area = areas.get(room) ?? 0, at = middles.get(room); if (at) { x += at.x * area; y += at.y * area; sum += area; } }
      return { x: x / sum - brief.width / 2, y: y / sum - brief.depth / 2 };
    });
  }
}
