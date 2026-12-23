# Unit 03 · Renderer replay benchmark results

**Purpose.** Lock or challenge the DECISION-BRIEF choice between SVG and Canvas 2D for the plan drawing by replaying an identical zoom/pan gesture trace at the reference workload and at 4× stress.

**Run date.** 2026-12-17

---

## Environment

| Field | Value |
|---|---|
| Device | Intel Core i7-1265U (Alder Lake, integrated Iris Xe) |
| OS | Windows 11 Pro 10.0.26300 |
| Browser | Playwright Chromium 1208 (headless, via ms-playwright cache) |
| Viewport | 1440 × 900, deviceScaleFactor 1 |
| Power mode | Unrecorded |
| Node | 24.22.3 |
| Renderer element size | 660 × 495 px |

---

## Methodology

The benchmark (`studio/replay.ts`, `studio/replay.html`) is a self-contained browser module loaded by Vite at `http://127.0.0.1:5199/replay.html`. It does not use the production plan engine or furnishings; it generates a seeded deterministic synthetic scene.

### Scene generation (seeded LCG, seed `0xc0ffee`)

| Workload | Walls | Objects | Total elements |
|---|---|---|---|
| Reference | 200 | 100 | 300 `<rect>` / `fillRect` + 100 detail `<line>` / path |
| Stress (4×) | 800 | 400 | 1 200 `<rect>` / `fillRect` + 400 detail lines |

Walls are axis-aligned rectangles (outer envelope: 4 × 200 mm; interior partitions: 100 mm). Objects are rectangular furniture footprints with one centred detail line. Both renderers draw the same `Box[]` arrays. SVG furniture has 25 mm rounded corners and Canvas furniture has square ones, so the shape work is close but not identical. Above roughly 1280 px of window width the two views also display at slightly different scales, which affects the screenshot but not the 660 × 495 Canvas bitmap.

### SVG renderer

`svg.setAttribute('viewBox', …)` to apply camera; `svg.innerHTML = html` to swap the full scene string each frame. This matches the production `drawing()` approach in `editor.ts`.

### Canvas 2D renderer

`ctx.clearRect()` + `ctx.translate/scale` transform + `fillRect` / `beginPath/rect/fill/stroke` per object. Same scene data, same camera logic.

### Gesture trace (50 camera states)

```
Phase 1 (11 steps): zoom 1.0 → 2.0, centre pan
Phase 2 (10 steps): pan right +400 mm/step at zoom 2.0
Phase 3 ( 9 steps): pan down  +300 mm/step at zoom 2.0
Phase 4 (10 steps): zoom 2.0 → 1.0, pan held
Phase 5 (10 steps): pan back to origin at zoom 1.0
```

### Timing protocol

- **Cold:** `performance.now()` before first `renderFn(trace[0])` → after `await requestAnimationFrame()`. For SVG this is the page's first ever render (JIT cold, see Limitations). For Canvas this fires after the SVG runs have already warmed the JIT.
- **Warm:** 5 warm-up runs discarded; 30 measured runs × 50 steps = **1 500 samples** per renderer/workload.
- **Pointer-to-frame latency:** `performance.now()` immediately before each `renderFn()` call → `performance.now()` inside the subsequent `requestAnimationFrame` callback. Proxy for pointer-to-presentation; excludes compositor delay (see Limitations).
- **Frame interval:** consecutive `requestAnimationFrame` timestamps (`ts_i+1 − ts_i`). Missed-60 Hz = intervals > 20 ms. Missed-30 Hz = intervals > 33.4 ms.
- **Statistics:** p50 = 50th percentile, p95 = 95th percentile of sorted sample array.

---

## Results

| Renderer | Workload | Cold (ms) | p50 (ms) | p95 ptr→frame (ms) | Frame p95 (ms) | >20 ms frames | >33 ms frames | Samples |
|---|---|---|---|---|---|---|---|---|
| SVG | 200w 100o | 179 | 16.7 | **17.1** ✓ | **16.9** ✓ | 0 | 0 | 1 500 |
| Canvas | 200w 100o | 14 | 16.7 | **17.0** ✓ | **16.8** ✓ | 0 | 0 | 1 500 |
| SVG | 800w 400o | 13 | 16.7 | **19.4** ✓ | **16.8** ✓ | 1 | 0 | 1 500 |
| Canvas | 800w 400o | 14 | 16.7 | **17.0** ✓ | **16.8** ✓ | 0 | 0 | 1 500 |

Targets from DECISION-BRIEF / PHASE-2-READINESS: **p95 ptr→frame ≤ 50 ms, frame interval ≤ 20 ms.**

All four synthetic replays fell within the numeric thresholds. Physical pointer-to-presentation remains unverified.

---

## Cold start note

SVG ran first. Its first call took 179 ms to the next frame callback; subsequent first calls took 13–14 ms. The timing excludes module loading. Without randomized order or fresh processes we cannot attribute the difference to a renderer.

---

## Limitations and proxy gaps

1. **Headless compositor.** Frame callbacks do not establish when pixels reached a display. The unmeasured overhead could differ between renderers.

2. **No pointer event dispatch.** Scripted calls exclude hit testing, pointer capture and edit validation.

3. **Cold is not isolated per renderer.** See the run-order limitation above.

4. **Synthetic scene.** Walls are deterministic axis-aligned rectangles; real plans include arcs, door swings, text labels, dimension lines and defs (for furnishing patterns). Those add SVG parse overhead per innerHTML swap that is not captured here. The editor's `furnishings()` inlines ≈ 24 kB of SVG defs; a full-scene innerHTML replacement would include those defs every frame unless they are factored into a persistent `<defs>` block.

5. **Display scale 1.** The test did not repeat at a fractional device pixel ratio (e.g. 1.5× common on Windows). Canvas scales by pixel ratio; SVG scales by viewBox. Performance may differ at higher DPR.

6. **No text measurement.** Neither renderer emitted `<text>` or `ctx.fillText` calls. Dimension labels and room names are absent from the scene. Text layout is a known SVG advantage for accessibility and a known Canvas disadvantage (no native hit testing or caret placement). This benchmark measures geometry speed only.

7. **No GPU profiling.** A profiler-based measurement of rasterisation time and GPU memory was not performed. The integrated Iris Xe GPU handles compositing; Canvas 2D draw calls and SVG layer rasterisation both end at the GPU but via different paths not measured here.

---

## Recommendation

**Keep SVG provisionally.** At reference load warm p95 was 17.1 ms (SVG) vs 17.0 ms (Canvas). At 4× stress Canvas led by 2.4 ms p95. Recheck with the actual drawing, gestures and hardware before closing the performance gate.

This matches the DECISION-BRIEF guidance: "If both meet the budgets and match on clarity, keyboard access and maintenance cost, keep SVG to reuse Willow's drawing and input handling." The editor's existing selection, keyboard navigation, dimension lines and handle geometry are built in SVG. Porting to Canvas would require implementing all accessibility equivalents (focus management, `role="slider"`, `aria-valuetext`) and hit testing without retaining any of the existing code.

**Reconsider Canvas if** the production scene regularly exceeds ≈ 500 walls or includes `<text>` nodes at a density that breaks the innerHTML swap budget — specifically if a full-scene replacement including furnishing `<defs>` and labels consistently exceeds 25–30 ms on the target device. A hybrid (SVG for annotation and selection, Canvas for geometry) is a viable middle path at that point.


---

## Raw JSON

Saved at `design/renderer-replay-results.json`.

```json
[
  { "renderer": "svg",    "workload": "200w-100o", "walls": 200, "objects": 100, "cold_ms": 179,  "warm_p50_ms": 16.7, "warm_p95_ms": 17.1, "frame_interval_p95_ms": 16.9, "missed_60hz": 0, "missed_30hz": 0, "sample_count": 1500 },
  { "renderer": "canvas", "workload": "200w-100o", "walls": 200, "objects": 100, "cold_ms": 14.2, "warm_p50_ms": 16.7, "warm_p95_ms": 17.0, "frame_interval_p95_ms": 16.8, "missed_60hz": 0, "missed_30hz": 0, "sample_count": 1500 },
  { "renderer": "svg",    "workload": "800w-400o", "walls": 800, "objects": 400, "cold_ms": 13.2, "warm_p50_ms": 16.7, "warm_p95_ms": 19.4, "frame_interval_p95_ms": 16.8, "missed_60hz": 1, "missed_30hz": 0, "sample_count": 1500 },
  { "renderer": "canvas", "workload": "800w-400o", "walls": 800, "objects": 400, "cold_ms": 14.3, "warm_p50_ms": 16.7, "warm_p95_ms": 17.0, "frame_interval_p95_ms": 16.8, "missed_60hz": 0, "missed_30hz": 0, "sample_count": 1500 }
]
```

---

## Evidence

- Screenshot: `design/renderer-replay-screenshot.png`
- Raw JSON: `design/renderer-replay-results.json`
- Benchmark page: `studio/replay.html` + `studio/replay.ts`
- Runner: `scratchpad/runner.mjs` (temp, not committed)
