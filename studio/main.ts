import { bedrooms } from "../fixtures/bedrooms.ts";
import { measurePartition } from "../packages/plan/partition.ts";

function element(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing study element ${id}`);
  return node;
}

const slider = element("move");
if (!(slider instanceof HTMLInputElement)) throw new Error("Missing offset input");
element("rightBed").setAttribute("x", String(bedrooms.rightBedStartMm));

function preview(move: number) {
  const result = measurePartition(bedrooms, move);
  const [first, second] = result.areasMm2;
  element("left").setAttribute("width", String(result.leftMm));
  element("wall").setAttribute("x", String(result.leftMm));
  element("first").textContent = `${(first / 1e6).toFixed(2)} m²`;
  element("second").textContent = `${(second / 1e6).toFixed(2)} m²`;
  element("offset").textContent = `${move > 0 ? "+" : ""}${move} mm`;
  const status = element("status");
  status.classList.toggle("warning", Boolean(result.bedOverlapMm || result.doorShortfallMm));
  if (result.bedOverlapMm) {
    status.textContent = `The wall overlaps the second bed by ${result.bedOverlapMm} mm.`;
  } else if (result.doorShortfallMm) {
    status.textContent = `The first door needs ${result.doorShortfallMm} mm more space beside it.`;
  } else {
    status.textContent = "The bed fits and the door has at least 150 mm beside it.";
  }
}

slider.addEventListener("input", () => preview(slider.valueAsNumber));
element("reset").addEventListener("click", () => {
  slider.value = "0";
  preview(0);
});
preview(slider.valueAsNumber);
