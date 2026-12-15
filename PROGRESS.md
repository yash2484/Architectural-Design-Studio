# Project progress

## 2026-12-15 — Named-room identity review and benchmark

Opus 5.5 at extra-high effort returned **PASS** on `fff29a7`: the create-and-move transfer and unassign-neighbor bypass are blocked. The review also found that the earlier geometry benchmark contained no room identities. `bench:plan` now moves a 200-wall plan with 197 named rooms. Five warm-ups and 30 samples on Node 24.22.3 measured 32.224 ms p50 and 48.799 ms p95 against a 50 ms budget on the latest integration run. This exceeds 23.409 ms p50 and 42.492 ms p95 measured on `fff29a7`. The identity check applies to wall edits in proposals with multiple operations; ordinary one-wall drag proposals do not run the overlap comparisons. Benchmark variance and limited headroom remain follow-up performance work.

The latest review also exercised replacement walls split into collinear pieces, preserved host offsets under same-direction translations, and explicit opening remaps when host direction reverses. Paper-space DXF input remains unsupported; imported LINE entities are treated as model geometry.

## 2026-12-15 — Room identity after a turned partition replacement

Independent re-review failed at `5f4c370`. Stepped junctions passed 609 independent probes, but a bent replacement still transferred the Study name into a neighboring space. The new regression reproduced this on the original revision. A replacement that splits and joins rooms now compares finished floor overlap before carrying a name forward. Explicit reassignment remains available. All 66 local tests, lint, strict type checking and production build passed. Independent re-review is pending.

## 2026-12-15 — Phase 1 review corrections

Independent code review **FAIL** at `2405848`. A stepped T double-counted 5,000 mm² and a stepped X omitted 10,000 mm² in the review fixtures. A numerical move or replacement could carry the Study label across its partition. Both defects escaped the earlier acceptance probes.

Wall bands now subtract the occupied width on each side. Anchor checks cover numerical moves and replacement runs. Additional checks cover lock changes by ID reuse, zero moves, fully covered stubs and missing wall endpoints. All 63 local tests, lint, type checking and the production build passed. The 200-wall command measured 11.155 ms p50 and 25.711 ms p95 with five warm-ups and 30 samples on Node 24.22.3. Independent re-review is tracked in PR #3.

## 2026-12-15 — Phase 1, single-level geometry

**Independent local PASS** for unit 02 at `5f379b9` against `6de0750`. A non-author verifier used a clean checkout on Windows, Node 24.22.3 and an i7-1265U. `npm ci` and `npm run check` passed, including 54 tests and the production build. The original branch had no general edit benchmark. `npm run bench:plan` measured 200 walls over five warm-ups and 30 edits at 8.509 ms p50 and 14.151 ms p95, below the 50 ms target.

Independent rectangle and L measurements, split and merge, crossings and 11 invalid or locked edits passed. Chromium 149 at 1440 × 900 and 1280 × 800 showed 82.20 m² net and 92.80 m² gross. A +200 mm move put the DXF partition faces at 4000 and 4100 mm while keeping a 900 mm door. Reset restored a byte-identical export. Local verification artifacts include `a71.mjs`, `a71.py` and `a71-{base,move,reset}.dxf` in the OpenCode temporary directory.

The 9,801-room lattice initially failed at 184 ms p95. A direct calculation for full-span grids brought that 200-wall topology test to 12.51 ms p95 locally. Adding an isolated wall forces the general path and the independent run measured 73.19 ms p95. Track this limit for dense irregular designs. The 200-wall edit result does not predict browser frame time. See the [engine notes](packages/plan/README.md) for constraints. Next is the drawing and gesture comparison for Phase 2.

## 2026-12-15 — Willow House and DXF exchange

**Local PASS** for the bounded study at `776fe63` against `a9336ae`. All ten tests, strict type checks, lint and build passed. An independent verifier used Chromium 149 at 1280 × 800 and 760 × 800 to exercise drag, Escape, keyboard input, clearance thresholds, layer toggles and file exchange. The narrower layout scrolls vertically.

The verifier measured the browser download with ezdxf 1.4.5. Moving the partition +200 mm shifted the faces from 3800/3900 to 4000/4100 mm. The inside span remained 11,200 mm and the bedroom doorway 900 mm. Reimport displayed 150 lines and skipped none. Returning preserved the previous export byte-for-byte. An unscaled file required unit selection and a circle-only file was rejected. Local evidence files in the verification scratch directory include `776fe63-desktop.png`, `776fe63-reference.png` and `776fe63.dxf`.

**INCONCLUSIVE** for desktop CAD interoperability. An independent file reader verified dimensions, but the target drafting application still needs a check. This study brings line exchange forward while the general geometry kernel, editable CAD reconstruction and the production renderer decision remain open.

## 2026-12-14 — Unit 01, interactive bedroom fixture

**Local PASS** at `c441f5b` against scaffold `d9be6c0`. An independent non-author verifier used a clean Windows clone with Node 24.22.3 and npm 11.19.1. Installation took 5.08 s and lint, type checking, three tests and production build took 11.78 s. The scaffold had no runnable baseline.

Chromium 149 at 1440 × 900, 1280 × 800 and 760 × 800 showed the expected 26.86 m² combined usable area. Keyboard and pointer edits, boundary checks at −151/−150 and +250/+251 mm, and reset all passed. The narrow layout requires scrolling to reset. A 1 mm change to the bed position in the disposable clone caused two expected test failures. The verifier stopped the server and left the original checkout intact.

Hosted CI timing and review remain separate gates. Next is unit 02, the shared plan kernel. The current SVG study is a fixed example for testing measurements and tooling.

## 2026-12-14 — Language strategy

[Decision 001](PROJECT.md#001--start-with-strict-typescript-and-specialize-by-workload) records the strict TypeScript foundation and when to evaluate Python for architectural intelligence or Rust via WebAssembly for browser computation. Both remain future options.

## 2026-12-14 — Repository setup

The owner approved the [design direction](design/DECISION-BRIEF.md). The [repository map](README.md#repository-map) defines the initial workspace boundaries.

Local checks confirmed that `npm pkg get name private --workspaces` found all five private packages. `git remote -v` showed the requested GitHub repository for fetch and push. `git ls-remote origin` returned no refs. `git check-ignore` matched local environment files, dependencies, build output and design-tool state.
