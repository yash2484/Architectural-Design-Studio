import { furnitureForm } from "../../packages/plan/furniture.ts";
import type { Item, Module, Plan, Plate } from "../../packages/plan/model.ts";
import { bulbsIn } from "./lamps.ts";

/** Whether someone can press this use of a plate. */
export const pressable = (module: Module | undefined) => module?.kind === "switch" || module?.kind === "fan";
/** Lamps and ceiling fans go on and off. For a water heater only the switch itself moves. */
function obeys(item: Item) {
  const { kind, footprint: [, , w, d] } = furnitureForm(item);
  return kind === "ceiling-fan" || bulbsIn(kind, w, d).length > 0;
}

/**
 * Which switches were pressed since the page opened. It is a way to look at the home and no part of the plan. It goes by
 * the names of plates and items, so an edit of the plan leaves it alone, and what is deleted and comes back is as it was.
 */
export class Switches {
  /** Rockers that are not where they were at first, by plate. */
  readonly #turned = new Map<string, Set<number>>();
  readonly #off = new Set<string>();

  /** The lamps and fans that are off, also of earlier plans. */
  get off(): ReadonlySet<string> { return this.#off; }

  /** Whether the rocker itself is in its on position. The switches of one lamp can stand differently. */
  position({ id }: Pick<Plate, "id">, module: number): boolean { return !this.#turned.get(id)?.has(module); }

  #run(plan: Pick<Plan, "items">, { runs = [] }: Module): string[] {
    return runs.filter(id => plan.items.some(item => item.id === id && obeys(item)));
  }

  /** Whether something that a switch runs is on. Where it runs nothing that shows, its own position counts. There is no answer for anything but a switch or a fan control. */
  isOn(plan: Pick<Plan, "items" | "plates">, plateId: string, index: number): boolean | undefined {
    const plate = plan.plates?.find(({ id }) => id === plateId), module = plate?.modules[index];
    if (!plate || !module || !pressable(module)) return undefined;
    const run = this.#run(plan, module);
    return run.length ? run.some(id => !this.#off.has(id)) : this.position(plate, index);
  }

  /** Presses a switch. What it runs goes off together if any of it was on, and comes on together otherwise. Returns what `isOn` tells afterwards. */
  press(plan: Pick<Plan, "items" | "plates">, plateId: string, index: number): boolean | undefined {
    const plate = plan.plates?.find(({ id }) => id === plateId), module = plate?.modules[index], before = this.isOn(plan, plateId, index);
    if (!module || before === undefined) return undefined;
    const turned = this.#turned.get(plateId) ?? new Set<number>();
    this.#turned.set(plateId, turned);
    if (!turned.delete(index)) turned.add(index);
    for (const id of this.#run(plan, module)) if (before) this.#off.add(id); else this.#off.delete(id);
    return !before;
  }

  /** Brings some lamps to one state, whatever overlaps their switches have. One rocker moves for each lamp that changes. */
  turn(plan: Pick<Plan, "items" | "plates">, lamps: readonly string[], on: boolean) {
    const change = new Set(this.#run(plan, { kind: "switch", runs: lamps }).filter(id => this.#off.has(id) === on));
    for (const id of change) if (on) this.#off.delete(id); else this.#off.add(id);
    for (const { id, modules } of plan.plates ?? []) for (const [index, { kind, runs = [] }] of modules.entries()) {
      if (kind !== "switch" || !runs.some(run => change.has(run))) continue;
      for (const run of runs) change.delete(run);
      const turned = this.#turned.get(id) ?? new Set<number>();
      this.#turned.set(id, turned);
      if (!turned.delete(index)) turned.add(index);
    }
  }
}
