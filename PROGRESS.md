# Project progress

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
