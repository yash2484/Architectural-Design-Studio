import { bedrooms } from "../fixtures/bedrooms.ts";
import { type Box, depth, furniture, willow } from "../fixtures/willow.ts";
import { type Line, readDxf, writeDxf } from "../packages/plan/dxf.ts";
import { metresSquared } from "../packages/plan/units.ts";

function byId<T extends Element = HTMLElement>(id: string): T {
  const node = document.querySelector<T>(`#${id}`);
  if (!node) throw new Error(`Missing ${id}`);
  return node;
}

const svg = byId<SVGSVGElement>("drawing");
const viewBox = svg.getAttribute("viewBox") ?? "";
const handle = byId<SVGGElement>("handle");
const slider = byId<HTMLInputElement>("move");
const input = byId<HTMLInputElement>("offset");
const download = byId<HTMLButtonElement>("export");
const picker = byId<HTMLDialogElement>("picker");
let offset = 0;
let current = willow(0);

function rect([x,y,w,h]:Box) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
}

for (const {room} of current.view.faces) {
  if (!room) continue;
  const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
  label.setAttribute("x",String(room.anchor.x));
  label.setAttribute("y",String(room.anchor.y));
  label.textContent = room.name;
  byId("rooms").append(label);
}
byId("glazing").innerHTML = current.windows.map(rect).join("");
byId("swings").innerHTML = current.doors.map(x => `<use href="#door" x="${x}" y="3400"/>`).join("") +
  '<use href="#door" transform="translate(0 3550) rotate(90)"/>';
byId("furniture").innerHTML = furniture.map(([x,y,w,h],i) => {
  if (i < 2) return `<use href="#bed" x="${x}" y="${y}"/>`;
  const fill = ["#fefefb","#fefefb","#faf7ed","#faf7ed","#fcf7ec","#cea579","#b3c6b8","#d0ac84"][i-2];
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${i===7 || i===9 ? 500 : 60}" fill="${fill}" stroke="#897c69" stroke-width="14"/>`;
}).join("");
byId("ghost").setAttribute("d",`M${bedrooms.leftWidthMm + bedrooms.thicknessMm/2} 0V${bedrooms.depthMm}`);

function render(move:number) {
  offset = move;
  current = willow(offset);
  input.value = slider.value = String(move);
  byId("walls").innerHTML = current.walls.map(rect).join("");
  handle.setAttribute("transform",`translate(${current.leftMm} 0)`);
  byId("net").textContent = `${metresSquared(current.view.netAreaMm2).toFixed(2)} m²`;
  byId("gross").textContent = `${metresSquared(current.view.grossAreaMm2).toFixed(2)} m²`;
  current.areasMm2.forEach((area,i) => {
    const label = `${metresSquared(area).toFixed(2)} m²`;
    byId(i === 0 ? "first" : "second").textContent = label;
    byId(`area${i+1}`).textContent = label;
  });
  const status = byId("status");
  const { bedOverlapMm, doorShortfallMm } = current;
  status.classList.toggle("warning", Boolean(bedOverlapMm || doorShortfallMm));
  status.textContent = bedOverlapMm ? `The wall overlaps the second bed by ${bedOverlapMm} mm.` :
    doorShortfallMm ? `The first door needs ${doorShortfallMm} mm more space beside it.` :
    `The bed fits and the door has at least ${bedrooms.doorReserveMm} mm beside it.`;
  drawLines(current.lines.filter(l => l.layer === "DIMENSIONS"));
}

slider.oninput = () => render(slider.valueAsNumber);
input.onchange = () => {
  if (input.reportValidity()) render(input.valueAsNumber);
};
input.onkeydown = e => {
  if (e.key === "Escape") render(offset);
  if (e.key === "Enter" && input.reportValidity()) render(input.valueAsNumber);
};
byId("reset").onclick = () => render(0);

let drag: {id:number; start:number; initial:number} | undefined;
function position(e:PointerEvent) {
  const matrix = svg.getScreenCTM();
  if (!matrix) throw new Error("Drawing is unavailable");
  return new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()).x;
}
handle.onpointerdown = e => {
  if (e.button !== 0 || drag) return;
  handle.setPointerCapture(e.pointerId);
  drag = {id:e.pointerId, start:position(e), initial:offset};
};
handle.onpointermove = e => {
  if (drag?.id !== e.pointerId) return;
  const next = drag.initial + Math.round(position(e)-drag.start);
  render(Math.max(Number(input.min),Math.min(Number(input.max),next)));
};
handle.onpointerup = e => { if (drag?.id === e.pointerId) drag = undefined; };
function cancelDrag() {
  if (!drag) return;
  render(drag.initial);
  drag = undefined;
}
handle.onlostpointercapture = cancelDrag;
document.addEventListener("keydown", e => { if (e.key === "Escape") cancelDrag(); });

// Group paths by layer so a reference with many lines needs few DOM nodes.
function drawLines(lines:readonly Line[]) {
  const paths = new Map<string,string[]>();
  for (const l of lines) {
    const parts = paths.get(l.layer) ?? [];
    parts.push(`M${l.x1} ${depth-l.y1}L${l.x2} ${depth-l.y2}`);
    paths.set(l.layer,parts);
  }
  const group = byId("linework");
  group.replaceChildren();
  byId("checks").replaceChildren();
  for (const [name,parts] of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg","path");
    path.setAttribute("d",parts.join(""));
    path.setAttribute("stroke",name === "DIMENSIONS" ? "#6b8380" : name === "OPENINGS" ? "#02745e" : "#263938");
    path.setAttribute("vector-effect","non-scaling-stroke");
    path.setAttribute("stroke-width",name === "WALLS" ? "1.7" : "1");
    group.append(path);
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.onchange = () => {
      path.style.display = checkbox.checked ? "" : "none";
      if (name === "DIMENSIONS" && !download.disabled) byId("measurements").style.display = checkbox.checked ? "" : "none";
    };
    label.append(checkbox,` ${name} (${parts.length})`);
    byId("checks").append(label);
  }
}

function view(mode:"plan"|"draft"|"reference") {
  cancelDrag();
  const editing = mode === "plan";
  byId("editor").hidden = !editing;
  byId("layers").hidden = editing;
  byId("interior").style.display = editing ? "" : "none";
  byId("measurements").style.display = mode === "reference" ? "none" : "";
  download.disabled = mode === "reference";
  byId("message").textContent = "";
  for (const id of ["plan","draft"]) byId(id).setAttribute("aria-pressed", String(mode === id));
  if (mode === "reference") return;
  svg.setAttribute("viewBox",viewBox);
  byId("caption").textContent = "Inside dimensions in mm · Concept study";
  if (editing) render(offset);
  else {
    drawLines(current.lines);
    byId("summary").textContent = "Visibility affects this preview only. Export includes all four layers as lines.";
  }
}
byId("plan").onclick = byId("back").onclick = () => view("plan");
byId("draft").onclick = () => view("draft");
download.onclick = () => {
  if (!byId("editor").hidden && !input.reportValidity()) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([writeDxf(current.lines)],{type:"application/dxf"}));
  link.download = "willow-house.dxf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),30000);
  byId("message").textContent = "Exported concept linework in mm. Verify dimensions before use.";
};

byId("import").onclick = () => {
  byId<HTMLFormElement>("load").reset();
  byId("error").textContent = "";
  picker.showModal();
};
byId("cancel").onclick = () => picker.close();
byId("load").onsubmit = async e => {
  e.preventDefault();
  const file = byId<HTMLInputElement>("file").files?.[0];
  const unit = byId<HTMLSelectElement>("units").value;
  if (!file) return;
  try {
    if (file.size > 4 * 1024 * 1024) throw new Error("Choose a DXF up to 4 MB.");
    const {lines,skipped} = readDxf(await file.text(),unit ? Number(unit) : undefined);
    if (!picker.open) return;
    if (!lines.length) throw new Error(`No supported lines. Skipped ${skipped} entities.`);
    if (new Set(lines.map(l=>l.layer)).size > 128) throw new Error("Choose a drawing with up to 128 layers.");
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const l of lines) {
      minX=Math.min(minX,l.x1,l.x2); maxX=Math.max(maxX,l.x1,l.x2);
      minY=Math.min(minY,l.y1,l.y2); maxY=Math.max(maxY,l.y1,l.y2);
    }
    const w = maxX-minX, h = maxY-minY, pad = Math.max(w,h,1)*0.08;
    view("reference");
    svg.setAttribute("viewBox",`${minX-pad} ${depth-maxY-pad} ${w+2*pad} ${h+2*pad}`);
    drawLines(lines);
    byId("caption").textContent = `Read-only reference · ${file.name}`;
    byId("summary").textContent = `${lines.length} lines · ${skipped} skipped. Drawing extents including annotations: ${w.toFixed(1)} × ${h.toFixed(1)} mm.`;
    picker.close();
  } catch (error) {
    byId("error").textContent = error instanceof Error ? error.message : "Unable to open drawing.";
  }
};
render(0);
