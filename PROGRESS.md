# Project progress

## 2026-12-17 — Phase 2.1 interactive editor study

[PR #4](https://github.com/yash2484/Architectural-Design-Studio/pull/4) merged at `a1094fe`. The [review journey](design/EDITOR-REVIEW.md) runs at `/editor.html`. The original DXF study remains at `/`. Willow and the office each support one wall, a fixture-specific fit check and in-memory offset history. The library and suggestion are examples. The [drawing conventions](studio/DESIGN.md) describe the prototype.

The initial independent review passed the functional journey but failed design finish. Typing 400 one key at a time left a +40 mm preview, floating panels hid Bedroom 1 and the live detector flagged three button dividers. Invalid typing now restores the pre-edit preview. Tools replace Properties, and history compares with the applied wall. The catalog uses individual symbols. The live detector returned no findings after the divider changes.

Local `npm run check` passed 114 tests, lint, types and both HTML builds. Chromium 145.0.7632.6 at 1280 × 800 and 1440 × 900 passed drag, typed correction, keyboard preview, cancellation, invalid typing from 0 and +200, panel placement, history, suggestion and office checks. The first viewport check confirmed a visible canvas and responsive stepper at both sizes. The initial 1,002 whole-mm samples preserved total area and expected gaps. Temporary captures: `%TEMP%\opencode\editor21-*.png`. Independent recheck and visual approval pending.

## 2026-12-17 — Phase 2.0 architecture readiness

The [readiness study](design/PHASE-2-READINESS.md) proposes keeping geometry per level and coordinating alternatives and multi-level changes in the project document. The first release stays residential. The Phase 2.1 handoff ties precise editing, spatial reasoning and decision feedback to the same Willow wall movement.

On `da30889` plus the local design files, `node design/scratch/readiness.mjs` passed on Node 24.22.3. Willow showed a 50 mm bed overlap at +300 mm and a 50 mm gap at +200 mm. The two-floor experiment rejected inconsistent divider positions and a locked upper room. The office retained two groups of six desks while its main room lost 1.18 m². The experiment uses in-memory coordination and adds no production capabilities. `npm run check` passed 111 tests, lint, types and build. Local Markdown links resolved.

Opus 5.5 xhigh returned **PASS** for both architecture review and experiment verification on the working tree above `da30889`. Reviewed Git blobs were `e52d4564` (project), `8c8bbf0a` (study) and `2f7d698d` (experiment). The reviewer reproduced the script, checked the measurements by hand and passed 22 independent public API checks. The reviewer also confirmed that the plan engine accepts furniture overlaps, so the editor needs a separate fit check. The reviewer ran lint, type checks and 111 tests. The author ran the build.

After review, the document clarifies ID scope, floor coordination alternatives, the single-edge limit of the reserved stair bay and the open question of slab voids. The Phase 2.1 checkpoint uses live Willow geometry with SVG and requires visual approval. The production renderer decision follows the unit 03 comparison.

## 2026-12-16 — Independent Phase 1 review and unit 02 acceptance

Opus 5.5 xhigh returned **PASS** for both non-author review and unit 02 acceptance on `eac3b889f03a030431e0f965f823f42dc34f1f8b` against `6de0750`. [GitHub Actions](https://github.com/yash2484/Architecture-project/actions/runs/49747797601/job/153251547174) passed on the same revision. CodeRabbit skipped. Yash approved [PR #3](https://github.com/yash2484/Architecture-project/pull/3) for merge. The merge commit `da30889` on `main` has the same file contents as the reviewed revision. Phase 2 starts with a visual review of the whole-home editor.

- `npm run check` passed lint, type checks, 111 tests and the build. The reviewer verified 63 hand-calculated cases covering units, winding, offsets, T/X splits, rectangle and L edits, merges, openings and locks. Moving windows could not silently change enclosed sides. All 468 targeted cases matched expectations, including safe edits and explicit remaps.
- The reviewer compared 23.9 million intersection queries with the full-span shortcut disabled and tested 55,703 proposals with each optimization disabled separately. No differences surfaced. An independent overlap calculation found no unintended room or window transfers among 21,768 accepted proposals from 44,611 attempts.
- At 1440×900 and 1280×800, Willow's bedroom areas changed from 12.92/13.94 to 13.60/13.26 m² at +200 mm. Net and gross held at 82.20/92.80 m². The downloaded DXF showed the expected partition faces at 4000/4100 mm, three 900 mm doorways and a byte-identical reset. Desktop CAD interoperability remains **INCONCLUSIVE** because the reviewer used a parser. The Chromium build was unrecorded. The first load returned a favicon 404.
- Seven fresh `npm run bench:plan` runs met the 50 ms p95 limit for 200 walls. Moves took 4.252–7.095 ms, replacements 5.081–7.722 ms and replacements with 197 windows 5.349–8.728 ms. These command timings came from an i7-1265U running Windows 11 build 26300 and Node 24.22.3 on battery in Balanced mode. Earlier local runs lack power data.
- `main` has no comparable benchmark. Across 15 processes per revision, median move p95 rose from 4.20 ms on `b8a5573` to 5.15 ms (+22.6%). The reviewer traced the increase to continuity checks in `ec78381`. The two batches differed (+38% and +4.5%), so the size of the slowdown remains uncertain. Keep the checks and record power mode in future comparisons.

One product question remains open. Should a stationary window require a remap when rebuilding moves the enclosed space to its opposite side? The engine permits this if the original room was unnamed or its name was released. The reviewer found no violation of the moving-window rule.

The reviewer stopped the temporary server and left the existing server running. Four downloaded DXFs remain in the ignored `.playwright-mcp/` directory. Temporary evidence includes `oracle.log`, `diff-api.log`, probe scripts, benchmarks and browser captures under `%TEMP%\claude\7b6d036723dbbdcd\90c61747-4895-443d-9291-132a2a069c17\scratchpad\rev\`.

## 2026-12-16 — Moving windows across enclosure boundaries

Opus 5.5 xhigh independently passed unit 02 acceptance on `ec78381` but returned **FAIL** on review. Reusing a host ID let a moving window gain or lose an enclosed side when its previous room was unnamed or released. The opposite-facade regression failed locally in both axes and host directions. Moving openings now require a remap for a change in enclosure on either side. Tests include swaps, a detached shed, a freestanding wall, explicit remaps, a stationary window gaining a sunroom, and direct and rebuilt wall expansions.

Direct moves now validate every retained room. Full-span partitions gave distinct scanline cache keys for identical cuts. Reusing those cuts for lines strictly within the common span reduced median p95 from 20.085 to 16.675 ms over six interleaved pairs against `ec78381` on the 200-wall workload. With 197 windows, median direct-move p95 was 26.996 and 26.336 ms respectively. The comparison used the benchmark loop with two direct-move cases in fresh Node processes. Power state was unrecorded.

Local verification passed 72 focused tests and `npm run check` with 111 tests, lint, types and build. Seven fresh `npm run bench:plan` processes measured 15.152–18.537 ms p95 for moves, 13.338–20.028 ms for replacements and 21.988–26.225 ms for replacements with 197 windows. Independent recheck pending.

## 2026-12-16 — Continuity across wall edit commands

Opus 5.5 xhigh passed unit 02 acceptance on `09060f4` but returned **FAIL** on review. A delete plus move skipped opening validation, and floor lost to a wall or outdoors could hide a transfer. Local tests reproduced both. Every wall edit now compares the original and final plans. The room and opening checks use full containment to recognize a pure merge or expansion. Partial loss triggers the contribution comparison even if the missing floor no longer belongs to any enclosure.

The regression matrix covers four orientations, existing and newly built closets, label release, command order, remote edits, explicit remapping and half-millimetre floor loss. All 68 focused tests passed. `npm run check` passed 107 tests, lint, types and build. Seven fresh Node 24.22.3 benchmark processes measured 14.845–19.804 ms p95 for moves, 13.773–25.150 ms for replacements and 21.606–26.218 ms for replacements with 197 windows. Direct moves now include the enclosure comparison. Power state was unrecorded. Independent recheck pending.

## 2026-12-16 — Finished floor beside retained openings

Opus 5.5 xhigh passed unit 02 acceptance on `b8a5573` but returned **FAIL** on review. An enclosed closet could preserve the junction beside a window while the room serving it changed. A regression reproduced the transfer. Retained openings now share the room identity overlap check on each enclosed side, including unnamed and released spaces. The tests cover 300 and 600 mm closets, a 600 mm deep strip room, explicit remaps, and separate merge and split revisions.

Local `npm run check` passed 102 tests, lint, types and build. The closet matrix exercises crossings, safe edits and explicit remaps across four orientations, three room-label configurations and three enclosure shapes. Seven fresh Node 24.22.3 processes measured 3.637–6.298 ms p95 for moves, 5.915–11.550 ms for replacements and 7.361–11.348 ms for replacements with 197 windows. All passed the 50 ms threshold. Power state was unrecorded. Independent recheck pending.

## 2026-12-16 — Opening continuity beside dangling walls

Opus 5.5 xhigh independently passed unit 02 acceptance on `a654aee` but returned **FAIL** on review. A 100 mm stub at the former partition position hid a crossing past a retained window. The regression failed locally on that revision. Each enclosed side now uses the same separating edges as room identity. Unfinished sides retain their full junction checks. Regression cases include unnamed rooms, a released name, short and long stubs, a safe same-side edit and explicit remapping.

Local verification passed 58 focused tests and `npm run check` with 97 tests, lint, types and build. Reusing the face locator, enclosure geometry and continuous host spans avoids repeated searches. In five fresh local Node 24.22.3 processes per version, 197-window replacement p95 ranged from 34.357–37.799 ms before to 21.343–25.909 ms after. Direct moves measured 13.620–16.234 ms and replacements without windows 15.869–27.280 ms after the change. All were below 50 ms. Power state was unrecorded. Independent recheck pending.

## 2026-12-15 — Verify both sides of retained openings

Opus 5.5 xhigh review **FAIL** on `be0344d`. Reproduced two silent transfers: a replacement partition jumped an opening on an untouched host, and a renamed divider shifted by 1 mm bypassed the host-slide guard. Rebuilds now check the rooms and junctions beside each retained opening. Regression cases include unnamed rooms, unfinished walls, remapping and a house translated independently of a garden wall.

Local `npm run check` passed (96 tests, lint, types and build). Five Node 24.22.3 benchmark processes measured 4.089–6.579 ms p95 for moves, 6.704–9.733 ms for replacements and 11.563–16.988 ms for replacements with 197 windows. Independent recheck pending.

## 2026-12-15 — Replacement opening continuity

Opus 5.5 xhigh on `ecb57e4`: unit 02 verification **PASS**, review **FAIL**. Direct moves passed 256,100 probes, but rebuilding the north facade moved a window from Living into Bedroom in all 128 crossing cases. Reproduced with an equal-length host sliding 1500 mm past the fixed divider. The replacement check now compares opening travel with surviving perpendicular runs and fixed junction positions, even if a run ID is reused elsewhere. Tests include exact clearance, explicit remapping and a whole-plan translation.

Local checks: 54 focused and 93 full tests passed, lint, types and build passed. Five Node 24.22.3 benchmark runs measured 4.275–5.695 ms p95 for moves and 7.144–10.075 ms for replacements. Independent recheck pending.

## 2026-12-15 — Carried openings and replacement benchmark

Opus 5.5 xhigh independent review **FAIL** on `c2a79a6`: extending the west wall by 1199 or 1500 mm carried a north window through the partition into Bedroom. Identity passed the 6,480-case masking sweep. The verifier also passed 576 raster comparisons, the Willow drag, keyboard cancellation and DXF restore journey at two viewport sizes, and ten direct-move runs (4.08–6.00 ms p95).

The new engine test reproduced the silent transfer. Moves now check junction travel relative to the opening, including when the directed start moves. The regression covers safe clearance, both host directions and explicit remapping. Proposal-local scanline reuse reduces repeated work for named rooms. `npm run check` passed with 92 tests. Seven fresh `npm run bench:plan` processes on Node 24.22.3 measured 4.062–6.009 ms p95 for moves and 6.572–10.800 ms for replacements (200 walls, 197 named rooms, five warm-ups and 30 samples per operation). Both paths enforce the 50 ms target. Independent recheck pending.

## 2026-12-15 — Phase 1 enclosure continuity

Local integration: `npm run check` passed (91 tests, lint, types and build). Seven fresh `npm run bench:plan` processes on Node 24.22.3 measured 3.932–6.262 ms p95 with the existing 200-wall, 197-room workload and 50 ms budget.

Opus 5.5 xhigh reproduced the slowdown by restricting the process to one efficiency core. In ten interleaved runs per version, median p95 went from 61.2 ms (9 misses) to 15.2 ms (0 misses) with the performance patch alone. Default scheduling went from 18.8 to 6.6 ms median p95. The profiler found all-pairs wall scans and repeated optimizing compilation. Wall bands now index perpendicular runs and hosted openings, and face queries share a numeric grid builder. A separate constrained run still reached 64.6 ms. Scheduling on the original review machine was not recorded. These are command timings, not a browser latency guarantee.

Independent Opus 5.5 xhigh review **FAIL** on `c857fc3`. Removing an unrelated partition or adding a stub cancelled a crossing in the wall counts. Both accepted an invalid proposal locally. A third probe showed the reverse: a remote merge blocked a valid local split. The reviewer also measured 55–84 ms p95 across seven 200-wall runs, exceeding the 50 ms budget.

The replacement guard now uses edges separating distinct faces, checks the nearest enclosure boundaries on either side of each anchor and handles a proven common translation separately. The identity matrix includes both axes, explicit reassignment, a stub at the original position, a corner on the scanline and renamed, subdivided translated walls. Local public-interface sweep: 64 combinations of remote additions/deletions × four orientations × two directions of change. All 256 crossings rejected and all 256 same-side replacements accepted. The 52 focused tests passed. Independent recheck pending.

## 2026-12-15 — Replacement and query regression checks

Local verification of the corrections following `e90bb9a`: lint, strict type checking, all 83 tests and the build passed. The separate 200-wall, 197-named-room benchmark measured 8.343 ms p50 and 17.655 ms p95 on Node 24.22.3 (five warm-ups, 30 measured edits). This measures a single partition move, not the cost of replacing the entire plan. Independent verification of this revision is tracked on [PR #3](https://github.com/yash2484/Architecture-project/pull/3).

## 2026-12-15 — Named-room identity review and benchmark

Opus 5.5 returned **PASS** on `fff29a7` for the create-and-move transfer and released-neighbor fixes. That revision's benchmark had no room identities. `bench:plan` now measures 200 walls with 197 named rooms. Single-wall drags and compound proposals both run identity validation when rooms are named. Unchanged boundaries skip overlap comparisons.

Review **FAIL** at `e90bb9a`: rebuilding an unrelated wall could mask a segmented divider crossing, and a shortened replacement host could displace a window. Both reproduced in the identity matrix. The correction compares boundary counts across anchors and requires explicit opening remaps unless both host endpoints translate equally. Large spatial queries now scan actual faces instead of unbounded empty cells.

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
