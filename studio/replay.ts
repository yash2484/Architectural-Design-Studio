// Unit 03 benchmark: SVG vs Canvas 2D replay.
// 200 walls + 100 objects (reference) and 4× stress (800 w + 400 o).
// 5 warm-up runs + 30 measured runs × 50 gesture steps each.
// Exposes window.__benchResults when done.

type Box = [number, number, number, number]; // x, y, w, h

interface Scene {
  walls: Box[];
  objects: Box[];
}

interface Camera {
  zoom: number;
  panX: number;
  panY: number;
}

export interface BenchResult {
  renderer: 'svg' | 'canvas';
  workload: string;
  walls: number;
  objects: number;
  cold_ms: number;
  warm_p50_ms: number;
  warm_p95_ms: number;
  frame_interval_p95_ms: number;
  missed_60hz: number;
  missed_30hz: number;
  sample_count: number;
}

declare global {
  interface Window { __benchResults?: BenchResult[] }
}

// LCG for deterministic scene generation
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// --- Scene generation ---
function buildScene(wallCount: number, objCount: number): Scene {
  const r = lcg(0xc0ffee);
  const BW = 20000, BH = 15000;
  const walls: Box[] = [];
  const objects: Box[] = [];

  // Outer envelope (4 perimeter walls, 200 mm thick)
  walls.push([0, 0, BW, 200]);
  walls.push([0, BH - 200, BW, 200]);
  walls.push([0, 0, 200, BH]);
  walls.push([BW - 200, 0, 200, BH]);

  // Interior partitions filling up to wallCount
  while (walls.length < wallCount) {
    if (r() > 0.5) {
      // Vertical partition
      const x = Math.round((200 + r() * (BW - 400)) / 100) * 100;
      const y = Math.round((200 + r() * (BH * 0.7)) / 100) * 100;
      const len = Math.round((1000 + r() * 4500) / 100) * 100;
      walls.push([x, y, 100, Math.min(len, BH - y - 200)]);
    } else {
      // Horizontal partition
      const y = Math.round((200 + r() * (BH - 400)) / 100) * 100;
      const x = Math.round((200 + r() * (BW * 0.7)) / 100) * 100;
      const len = Math.round((1000 + r() * 4500) / 100) * 100;
      walls.push([x, y, Math.min(len, BW - x - 200), 100]);
    }
  }

  // Furniture footprints
  for (let i = 0; i < objCount; i++) {
    const w = Math.round((600 + r() * 1200) / 10) * 10;
    const h = Math.round((400 + r() * 800) / 10) * 10;
    objects.push([
      Math.round((200 + r() * (BW - w - 400)) / 10) * 10,
      Math.round((200 + r() * (BH - h - 400)) / 10) * 10,
      w,
      h,
    ]);
  }

  return { walls: walls.slice(0, wallCount), objects };
}

// --- Gesture trace (50 camera states) ---
function buildTrace(): Camera[] {
  const cameras: Camera[] = [];
  const cx = 10000, cy = 7500;

  // Zoom in 1.0 → 2.0 (11 steps incl. start)
  for (let i = 0; i <= 10; i++) cameras.push({ zoom: 1 + i * 0.1, panX: cx, panY: cy });
  // Pan right at max zoom (10 steps)
  for (let i = 1; i <= 10; i++) cameras.push({ zoom: 2, panX: cx + i * 400, panY: cy });
  // Pan down (9 steps)
  for (let i = 1; i <= 9; i++) cameras.push({ zoom: 2, panX: cx + 4000, panY: cy + i * 300 });
  // Zoom out 2.0 → 1.0 (10 steps)
  for (let i = 1; i <= 10; i++) cameras.push({ zoom: 2 - i * 0.1, panX: cx + 4000, panY: cy + 2700 });
  // Pan back to origin (10 steps)
  for (let i = 1; i <= 10; i++) cameras.push({ zoom: 1, panX: cx + 4000 - i * 400, panY: cy + 2700 - i * 270 });

  return cameras; // 50 states
}

// --- SVG renderer (innerHTML-swap, same pattern as editor) ---
function renderSVG(svg: SVGSVGElement, scene: Scene, cam: Camera): void {
  const vw = 20000 / cam.zoom;
  const vh = 15000 / cam.zoom;
  svg.setAttribute('viewBox', `${cam.panX - vw / 2} ${cam.panY - vh / 2} ${vw} ${vh}`);

  let html = '<g fill="#282d30">';
  for (const [x, y, w, h] of scene.walls) {
    html += `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  }
  html += '</g><g fill="#f0ede8" stroke="#888" stroke-width="18">';
  for (const [x, y, w, h] of scene.objects) {
    html += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="25"/>`;
    html += `<line x1="${x + 30}" y1="${y + h * 0.5}" x2="${x + w - 30}" y2="${y + h * 0.5}" stroke-width="14"/>`;
  }
  html += '</g>';
  svg.innerHTML = html;
}

// --- Canvas 2D renderer ---
function renderCanvas(canvas: HTMLCanvasElement, scene: Scene, cam: Camera): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);

  const scale = width / (20000 / cam.zoom);
  const tx = width / 2 - cam.panX * scale;
  const ty = height / 2 - cam.panY * scale;

  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(scale, scale);

  ctx.fillStyle = '#282d30';
  for (const [x, y, w, h] of scene.walls) {
    ctx.fillRect(x, y, w, h);
  }

  ctx.strokeStyle = '#888';
  for (const [x, y, w, h] of scene.objects) {
    ctx.fillStyle = '#f0ede8';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(x + 30, y + h * 0.5);
    ctx.lineTo(x + w - 30, y + h * 0.5);
    ctx.stroke();
  }

  ctx.restore();
}

// --- Timing helpers ---
function raf(): Promise<DOMHighResTimeStamp> {
  return new Promise(resolve => requestAnimationFrame(resolve));
}

function pct(arr: number[], p: number): number {
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil(s.length * p / 100) - 1;
  return +(s[Math.max(0, idx)] ?? 0).toFixed(2);
}

// --- Benchmark runner ---
const WARMUP = 5;
const MEASURED = 30;

async function runBench(
  renderFn: (cam: Camera) => void,
  trace: Camera[],
  label: string,
  setStatus: (s: string) => void,
): Promise<{ coldMs: number; latencies: number[]; frameIntervals: number[] }> {
  const latencies: number[] = [];
  const frameIntervals: number[] = [];

  // Cold: first render from blank state
  setStatus(`${label} · cold…`);
  const coldT0 = performance.now();
  if (!trace[0]) throw new Error('Missing replay trace');
  renderFn(trace[0]);
  await raf();
  const coldMs = +(performance.now() - coldT0).toFixed(2);

  // Warm-up + measured
  for (let run = 0; run < WARMUP + MEASURED; run++) {
    setStatus(`${label} · run ${run + 1}/${WARMUP + MEASURED}`);
    let prevTs = -1;

    for (const camera of trace) {
      const t0 = performance.now();
      renderFn(camera);
      const ts = await raf();
      const elapsed = performance.now() - t0;

      if (run >= WARMUP) {
        latencies.push(elapsed);
        if (prevTs >= 0) frameIntervals.push(ts - prevTs);
      }
      prevTs = ts;
    }
  }

  return { coldMs, latencies, frameIntervals };
}

// --- Page layout ---
const VW = 660, VH = 495; // viewport dimensions for each renderer

function buildPage(): {
  svgEl: SVGSVGElement;
  canvasEl: HTMLCanvasElement;
  statusEl: HTMLElement;
  tableEl: HTMLElement;
} {
  document.body.innerHTML = `<style>
  *{box-sizing:border-box}
  body{margin:0;padding:16px 20px;font:13px/1.5 'Segoe UI',system-ui,sans-serif;color:#23282f;background:#f8f7f4}
  h1{font-size:15px;font-weight:650;margin:0 0 2px}
  .meta{font-size:11px;color:#58616c;margin:0 0 14px}
  #views{display:flex;gap:14px;margin-bottom:14px}
  .vbox{flex:1;border:1px solid #dfe2e6;background:#fff;border-radius:4px;overflow:hidden}
  .vlabel{font-size:11px;font-weight:600;padding:4px 8px;background:#f3f4f6;border-bottom:1px solid #dfe2e6;color:#374151}
  #svg-view,#canvas-view{display:block;width:100%}
  #status{font-size:12px;padding:7px 11px;background:#eaf1ff;border-left:3px solid #2056d9;margin-bottom:12px;border-radius:0 3px 3px 0}
  table{border-collapse:collapse;width:100%;font-size:12px;margin-bottom:10px}
  th{background:#282d30;color:#fff;padding:6px 10px;text-align:left;white-space:nowrap;font-weight:600}
  td{padding:5px 10px;border-bottom:1px solid #eee;white-space:nowrap}
  tr:nth-child(even) td{background:#fafafa}
  .pass{color:#15803d;font-weight:700}
  .fail{color:#dc2626;font-weight:700}
  .note{font-size:10.5px;color:#6b7280;margin:0}
</style>
<h1>Unit 03 · SVG vs Canvas 2D replay benchmark</h1>
<p class="meta">Reference: 200 walls + 100 objects &nbsp;|&nbsp; Stress: 800 walls + 400 objects &nbsp;|&nbsp; ${WARMUP} warm-up + ${MEASURED} measured runs × 50 gesture steps</p>
<div id="views">
  <div class="vbox"><div class="vlabel">SVG renderer</div>
    <svg id="svg-view" viewBox="0 0 20000 15000" width="${VW}" height="${VH}" style="display:block"></svg></div>
  <div class="vbox"><div class="vlabel">Canvas 2D renderer</div>
    <canvas id="canvas-view" width="${VW}" height="${VH}" style="display:block"></canvas></div>
</div>
<div id="status">Initialising…</div>
<div id="results"></div>
<p class="note">Targets: p95 pointer-to-presentation ≤ 50 ms · p95 frame interval ≤ 20 ms (60 Hz). Cold = first render; warm = post-warmup runs.</p>`;

  return {
    svgEl: document.getElementById('svg-view') as unknown as SVGSVGElement,
    canvasEl: document.getElementById('canvas-view') as HTMLCanvasElement,
    statusEl: document.getElementById('status') as HTMLElement,
    tableEl: document.getElementById('results') as HTMLElement,
  };
}

function updateTable(results: BenchResult[], el: HTMLElement): void {
  const rows = results.map(r => {
    const pClass = r.warm_p95_ms <= 50 ? 'pass' : 'fail';
    const fClass = r.frame_interval_p95_ms <= 20 ? 'pass' : 'fail';
    return `<tr>
      <td>${r.renderer.toUpperCase()}</td>
      <td>${r.workload}</td>
      <td>${r.cold_ms}</td>
      <td>${r.warm_p50_ms}</td>
      <td class="${pClass}">${r.warm_p95_ms}</td>
      <td class="${fClass}">${r.frame_interval_p95_ms}</td>
      <td>${r.missed_60hz}</td>
      <td>${r.missed_30hz}</td>
    </tr>`;
  }).join('');
  el.innerHTML = `<table>
    <tr><th>Renderer</th><th>Workload</th><th>Cold (ms)</th><th>p50 (ms)</th>
    <th>p95 ptr→frame (ms)</th><th>Frame p95 (ms)</th><th>&gt;20 ms frames</th><th>&gt;33 ms frames</th></tr>
    ${rows}</table>`;
}

// --- Entry point ---
async function main(): Promise<void> {
  const { svgEl, canvasEl, statusEl, tableEl } = buildPage();
  const setStatus = (s: string) => { statusEl.textContent = s; };

  const workloads = [
    { label: '200w-100o', walls: 200, objects: 100 },
    { label: '800w-400o', walls: 800, objects: 400 },
  ];

  const trace = buildTrace();
  const results: BenchResult[] = [];

  for (const wl of workloads) {
    const scene = buildScene(wl.walls, wl.objects);

    // SVG
    {
      const { coldMs, latencies, frameIntervals } = await runBench(
        cam => renderSVG(svgEl, scene, cam),
        trace, `SVG · ${wl.label}`, setStatus,
      );
      results.push({
        renderer: 'svg', workload: wl.label,
        walls: wl.walls, objects: wl.objects,
        cold_ms: coldMs,
        warm_p50_ms: pct(latencies, 50),
        warm_p95_ms: pct(latencies, 95),
        frame_interval_p95_ms: pct(frameIntervals, 95),
        missed_60hz: frameIntervals.filter(t => t > 20).length,
        missed_30hz: frameIntervals.filter(t => t > 33.4).length,
        sample_count: latencies.length,
      });
      updateTable(results, tableEl);
    }

    // Canvas
    {
      const { coldMs, latencies, frameIntervals } = await runBench(
        cam => renderCanvas(canvasEl, scene, cam),
        trace, `Canvas · ${wl.label}`, setStatus,
      );
      results.push({
        renderer: 'canvas', workload: wl.label,
        walls: wl.walls, objects: wl.objects,
        cold_ms: coldMs,
        warm_p50_ms: pct(latencies, 50),
        warm_p95_ms: pct(latencies, 95),
        frame_interval_p95_ms: pct(frameIntervals, 95),
        missed_60hz: frameIntervals.filter(t => t > 20).length,
        missed_30hz: frameIntervals.filter(t => t > 33.4).length,
        sample_count: latencies.length,
      });
      updateTable(results, tableEl);
    }
  }

  setStatus('Benchmark complete.');
  window.__benchResults = results;
}

main().catch(err => {
  const s = document.getElementById('status');
  if (s) s.textContent = `Error: ${(err as Error).message}`;
  console.error(err);
});
