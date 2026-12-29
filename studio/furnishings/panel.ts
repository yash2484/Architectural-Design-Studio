import { type FurnitureCatalogEntry, furnitureCatalog } from "./catalog.ts";
import { lengths } from "../units.ts";
import { bestMatch, groupFurniture, pictureScale, searchFurniture } from "./search.ts";

export interface FurniturePanel {
  readonly open: boolean;
  /** Shows the panel and moves focus to the search field. */
  show(): void;
  hide(): void;
  /** Shows whether the next object has to wait, because a preview is open. */
  wait(waiting: boolean): void;
  /** Marks the entry that the next click on the plan places. */
  mark(entry?: FurnitureCatalogEntry): void;
  /** Returns focus to the entry that was picked last. */
  focusPicked(): void;
  /** Tells the sizes again, after someone changed the units. */
  measure(): void;
}

const MARGIN = 80;

function picture({ width, height, symbol }: FurnitureCatalogEntry): string {
  const scale = pictureScale(width, height), w = width + 2 * MARGIN, h = height + 2 * MARGIN;
  return `<svg aria-hidden="true" width="${(w * scale).toFixed(1)}" height="${(h * scale).toFixed(1)}" viewBox="${-MARGIN} ${-MARGIN} ${w} ${h}">${symbol}</svg>`;
}

/** Fills the panel of `workspace.html`. `pick` starts placing an entry and `hint` explains the keys. */
export function mountFurniturePanel(pick: (entry: FurnitureCatalogEntry) => void, hint: (text: string) => void): FurniturePanel {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const panel = el("furniture-panel"), list = el("catalog"), search = el<HTMLInputElement>("furniture-search");
  const clear = el("furniture-clear"), empty = el("furniture-empty"), status = el("furniture-status");
  const catalog = furnitureCatalog(), buttons = new Map<string, HTMLButtonElement>();
  let results = catalog, picked: string | undefined;

  const visible = () => results.flatMap(({ id }) => buttons.get(id) ?? []);
  /** The list is one stop for the Tab key, and arrow keys move inside it. */
  function setStop(stop: HTMLButtonElement | undefined) {
    for (const button of buttons.values()) button.tabIndex = button === stop ? 0 : -1;
  }
  const stop = () => visible().find((button) => button.tabIndex === 0) ?? visible()[0];

  function choose(entry: FurnitureCatalogEntry) {
    picked = entry.id;
    const button = buttons.get(entry.id);
    setStop(button);
    button?.scrollIntoView({ block: "nearest" });
    pick(entry);
  }

  function refresh() {
    const query = search.value.trim();
    results = searchFurniture(catalog, query);
    const shown = new Set(results.map(({ id }) => id));
    for (const [id, button] of buttons) button.hidden = !shown.has(id);
    for (const section of list.children) (section as HTMLElement).hidden = !section.querySelector("button:not([hidden])");
    setStop(stop());
    const best = query ? bestMatch(results, query) : undefined;
    status.textContent = `${results.length} ${results.length === 1 ? "object" : "objects"}${best ? ` · Enter picks ${best.name}` : ""}`;
    clear.hidden = !search.value;
    list.hidden = !results.length;
    empty.hidden = !!results.length;
    el("furniture-unmatched").textContent = results.length ? "" : `Nothing matches “${query}”. Try a simpler word, or a group such as Kitchen.`;
    list.scrollTop = 0;
  }

  for (const { group, entries } of groupFurniture(catalog)) {
    const section = document.createElement("section"), heading = document.createElement("h3"), grid = document.createElement("div");
    heading.id = `furniture-${group.toLowerCase()}`;
    heading.textContent = group;
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-labelledby", heading.id);
    for (const entry of entries) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.kind = entry.kind;
      button.innerHTML = `${picture(entry)}<span>${entry.name}<small></small></span>`;
      button.onclick = () => choose(entry);
      buttons.set(entry.id, button);
      grid.append(button);
    }
    section.append(heading, grid);
    list.append(section);
  }

  /** Tells every size in the units that are shown. */
  function measure() {
    for (const entry of catalog) {
      const button = buttons.get(entry.id), size = button?.querySelector("small");
      if (!button || !size) continue;
      button.setAttribute("aria-label", `Place ${entry.name}, ${lengths(entry.width, entry.height, " by ").replace(/ mm$/, " millimetres")}`);
      size.textContent = lengths(entry.width, entry.height);
    }
  }
  measure();

  list.addEventListener("focusin", (event) => {
    const button = event.target as HTMLButtonElement;
    setStop(button);
    if (button.matches(":focus-visible")) hint("Arrows choose an object · Enter picks it · Tab leaves the list");
  });
  list.onkeydown = (event) => {
    const shown = visible(), from = shown.indexOf(event.target as HTMLButtonElement);
    if (from < 0 || event.ctrlKey || event.altKey || event.metaKey) return;
    let next: HTMLButtonElement | undefined;
    if (event.key === "ArrowRight") next = shown[from + 1];
    else if (event.key === "ArrowLeft") next = shown[from - 1];
    else if (event.key === "Home") next = shown[0];
    else if (event.key === "End") next = shown.at(-1);
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const down = event.key === "ArrowDown", here = shown[from]?.getBoundingClientRect();
      if (!here) return;
      const distance = (button: HTMLButtonElement) => {
        const there = button.getBoundingClientRect(), rows = down ? there.top - here.top : here.top - there.top;
        return rows > 1 ? rows * 1000 + Math.abs(there.left - here.left) : Infinity;
      };
      const nearest = shown.toSorted((a, b) => distance(a) - distance(b))[0];
      if (nearest && distance(nearest) < Infinity) next = nearest;
      else if (!down) { event.preventDefault(); search.focus(); return; }
    } else return;
    event.preventDefault();
    next?.focus();
  };
  search.oninput = refresh;
  search.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter" && search.value.trim()) {
      event.preventDefault();
      const best = bestMatch(results, search.value);
      if (best) choose(best);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      stop()?.focus();
    } else if (event.key === "Escape" && search.value) {
      // The first Escape clears the search and the next one closes the panel.
      event.preventDefault();
      event.stopPropagation();
      reset();
    }
  };
  function reset() { search.value = ""; refresh(); search.focus(); }
  clear.onclick = el("furniture-all").onclick = reset;
  refresh();

  return {
    get open() { return !panel.hidden; },
    show() {
      panel.hidden = false;
      panel.closest("aside")?.classList.add("furnishing");
      search.focus();
      search.select();
    },
    wait(waiting) {
      for (const button of buttons.values()) {
        if (waiting) button.setAttribute("aria-disabled", "true");
        else button.removeAttribute("aria-disabled");
      }
    },
    hide() {
      if (panel.hidden) return;
      panel.hidden = true;
      panel.closest("aside")?.classList.remove("furnishing");
      search.value = "";
      refresh();
    },
    mark(entry) {
      for (const button of buttons.values()) button.removeAttribute("aria-current");
      if (entry) buttons.get(entry.id)?.setAttribute("aria-current", "true");
    },
    measure,
    focusPicked() { (picked && !buttons.get(picked)?.hidden ? buttons.get(picked) : search)?.focus(); },
  };
}
