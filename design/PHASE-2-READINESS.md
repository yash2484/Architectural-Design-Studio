# Phase 2.0 | Architecture review

**Recommendation for the editor.** Keep one geometry model per level. Let the project document coordinate changes across levels and alternatives. Build the first complete workflow around one furnished home. Use a two-storey house and a small office to check design decisions before they become file formats or UI assumptions.

The three product priorities meet in one edit. Imagine moving a bedroom wall to fit a larger wardrobe. The editor should let you place it precisely, calculate what changes in both rooms, and show whether the other bed still fits. An assisted edit should give you the same evidence before you accept it.

## What the experiments established

Run `node design/scratch/readiness.mjs` from the repository root with Node 24.22.3. The [disposable experiment](scratch/readiness.mjs) calls the existing public plan API. Its extra coordination logic lives in memory. It exercises design choices ahead of the production implementation.

| Case | Observation | Consequence |
| --- | --- | --- |
| Furnished Willow | At +200, +300 and +250 mm, the opposing bedroom area changes have magnitudes 0.68, 1.02 and 0.85 m². Bed gaps are +50, −50 and 0 mm. Net area stays 82.20 m². Each sample starts at revision 0 and yields a candidate at 1. | Show the gap and both area changes from one preview. Zero gap means contact. A usable clearance needs a separate target. |
| Reserved stair bay at 0 and 3,000 mm | Both floors accept different divider movements in isolation. The experiment rejects unequal divider positions and an upstairs lock without publishing a partial change. A shared +200 mm move survives a JSON round trip with both inside faces at 2,650 mm. | A building rule can fail after valid floor edits. Publish the whole change once. Scope IDs by level, since both floors can contain a wall called `divider`. |
| Small office | A second room identity inside the open studio fails. Two groups of six desks coexist in that studio. Expanding the meeting room 200 mm moves its door and costs the studio 1.18 m². The two enclosed rooms still total 57.82 m². | Keep activity groups distinct from enclosed rooms. Count desks by ID and measure floor area from physical boundaries. |

These checks cover one straight divider per synthetic level and rectangular footprints. The reserved stair bay experiment compares one variable edge. A mismatch on the opposite edge would escape this check. Desk groups test membership only. The experiment measures neither seating capacity nor rendering speed. The camera calculation only reverses a coordinate transform. In the browser, replay the same edit at two zoom levels and verify identical model coordinates, area changes and exported dimensions.

## Where the data lives

| Owner | Responsibility | First use |
| --- | --- | --- |
| `packages/plan` | Validate a single `Plan` in integer millimetres. Derive faces, cuts and wall solids. Preserve room identity, directed wall hosts, locks and exact face offsets. | Use the Phase 1 API as it stands. Keep its orthogonal and single-level limits explicit. |
| `packages/document` | Own the schema version, project identity, alternatives, revision ancestry, units, references and coordinated edits. Each alternative points to a revision containing buildings, each with level plans. | Start with one building and one level. Use the same reference shape in selection, dimensions and commands. Add cross-level rules with the first connector. |
| `studio` | Map input to commands, publish previews, draw, inspect and save. Keep camera, selection, active tool, pointer capture and open panels outside design history. | Replace the fixture-specific slider path with one shared editing session. |
| `packages/layout` and `server` | Separate requirements, candidate search and language interpretation. Return proposed edits against a specific project revision. | Use manual requirements first. Add a browser worker for search and a small Node service for text interpretation when needed. |

**References.** Resolve an entity by building ID, level ID and local ID within a project revision. Check that the target has the expected kind. Within a `Plan`, the level itself shares the ID namespace with walls, openings, rooms and items. Use a wall run and a named feature such as its start or finished face when attaching a dimension. Derived segment indexes can change after a split. A missing target needs an explicit repair or rejection. Never attach to the nearest replacement by position alone.

**Document evolution.** Keep file schema version, immutable revision identity and the per-level edit counter separate. On load, check the schema, migrate supported older versions on a copy, validate references, then run the plan validator on each level before replacing the open document. Preserve the original if migration fails. Serialize design inputs and asset versions. Rebuild derived faces, drawing paths and meshes. A single-level import can become a one-building, one-level document without rewriting its local IDs.

**Building geometry.** Use one local XY origin for aligned levels. Map a plan point to a Y-up scene as `(x, elevation + heightAboveFloor, y)` in millimetres before converting scene units. Plan Y increases down the drawing. CAD and screen transforms belong at their respective boundaries. Add clear height, sill, opening height and slab information explicitly when 3D needs them. A 3D edit must identify the same domain entity and pass the same checks as a 2D edit.

**Open question for multiple floors.** How should an upper-floor slab opening affect net area, walkable surfaces and the 3D mesh? The current engine rejects nested wall loops inside a room. A stair connector should belong to the building and reference both levels. Before supporting stairs, check the entire reserved outline on both floors, subtract the actual opening once from the upper floor, verify the landing, headroom and route upstairs, and undo both floors together.

**Uses and assets.** Keep purpose, area targets, adjacency preferences and activity zones separate from the walls. Give a requirement a target, unit, source and severity. A broken lock rejects an edit. A preferred clearance can yield a warning with a measured shortfall. When rotated assets arrive, retain a catalog version, pivot, transform, footprint and clearance shape shared by the plan and scene. An enclosing rectangle alone cannot certify a fit. Introduce site transforms, repeated units and commercial rules only when a real project needs them.

## One edit from input to history

1. Capture the project, alternative, immutable base revision, affected level and stable selection at gesture start. Convert pointer movement and typed dimensions to the same absolute intent against that base.
2. Preview each affected level with `previewProposal`. Evaluate building constraints and user requirements on the resulting candidates together. Display the measurements, conflicts and old position from that preview. Keep the stored document untouched on cancellation, lost pointer capture or rejection.
3. Verify the active alternative and expected revision again at publication. Discard late responses, including any superseded preview from the same gesture. Atomically publish one project revision for the accepted edit. On failure publish none. Route lock toggles through the direct edit path only.
4. Give undo, redo and restore fresh revision identities even when they reuse prior geometry. Fork a named alternative from a chosen snapshot without mutating its source. A delayed proposal must fail after undo or switching alternatives even when floor counters match. The experiment uses a study ID and increasing counter to illustrate this rule. Durable history and concurrent saves still need unit 05 verification.

## Stack choices for the next two checkpoints

- **Keep strict TypeScript, Vite and native HTML controls for the prototype.** Willow already couples slider, pointer and text updates in one render function. Separate the editing session first. A native inspector has little setup but takes explicit work to synchronize focus, subscriptions and drafts. React is a viable shell for linked panels, with [immutable snapshots](https://react.dev/reference/react/useSyncExternalStore) and a separate drawing loop. Revisit the shell before production if the inspector, library and history duplicate state or lose focus. Compare the same keyboard edit, cancellation, selection changes and panel switching. There is no measured framework winner yet.
- **Choose the 2D renderer with a replay.** Define drawing order, paper line weights, label placement, hit targets and selection once. Compare SVG and Canvas 2D using the same camera, fonts, scene and gesture trace. Keep editable text and keyboard controls available for each path. Try a hybrid if annotation quality and geometry speed favor different approaches. If both meet the budgets and match on clarity, keyboard access and maintenance cost, keep SVG to reuse Willow's drawing and input handling.
- **Keep the 3D view replaceable.** Start with the planned Three.js feasibility exercise on the same wall solids and opening spans. Check sightlines through a window and blocked rays at sill and lintel. Preserve 2D editing if 3D is unavailable.
- **Specialize after measurement.** Compare a Python solver on missed feasible briefs if local search falls short. Profile a Rust/WASM implementation only for a persistent geometry bottleneck. Count conversion and initialization costs. Use versioned IDs, units and shared examples at each boundary. The plan engine remains authoritative for floor edits.

## Phase 2.1 handoff

Use the existing Willow SVG view and the real `previewProposal` calculation for the wall interaction. This keeps the review focused on the drawing and editing experience while the production renderer choice stays open. Yash reviews the interactive prototype at 1440 × 900 and 1280 × 800. The checkpoint passes when Yash approves the visual direction and the following actions work at both sizes.

1. Select the shared bedroom wall and drag to +300 mm. The dashed starting position stays visible. Bedroom 1 gains 1.02 m² and Bedroom 2 loses 1.02 m². Mark the 50 mm bed overlap on the drawing and in text.
2. Type +200 mm against the original position. Show +0.68 and −0.68 m² and a 50 mm gap. Keep the measurements legible without relying on color or obscuring the wall with the inspector.
3. Cancel to restore the original 12.92 and 13.94 m² bedrooms. Repeat the edit with the keyboard alone. Net area stays 82.20 m² throughout.

Use [Rayon's linked dimensions](https://docs.rayon.design/core-concepts/design/associative-dimensions) and its [history workflow](https://docs.rayon.design/core-concepts/design/setup#access-your-model-history) as quality references. Include a library with physical sizes, a reviewable suggestion and a named alternative as illustrative states. Reuse the same inspector for the small office, with a meeting room, the two desk groups and a measurable area change. When a user tries to add a second room name inside the studio, explain that they can group desks within the room or draw a partition to create another room. The office example should expose hardcoded household assumptions without adding a second release workflow.

After the visual review, run the [unit 03 comparison](DECISION-BRIEF.md#10-pstack-delivery-plan-and-evidence) with 200 walls and 100 objects, then stress both counts at 4×. Record cold and warm results, device, browser, power mode, display scale, text clarity and keyboard access. Target p95 pointer-to-presentation ≤50 ms and frame intervals ≤20 ms at 60 Hz for the reference workload. The existing 200-wall command benchmark excludes browser paint and furniture. Keep its results separate.
