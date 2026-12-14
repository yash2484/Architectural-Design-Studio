# Architectural Design Studio | Decision brief

14 December 2026 · Direction approved · See [current progress](../PROGRESS.md) for implementation status

**Build a whole-home editor whose most useful feature is seeing what an edit costs in space.** Give a household a few plausible ways to arrange a home, then let them ask precise questions of each one. Can we enlarge the bedroom, keep the study where it is and still use our bed? The answer should be visible under the pointer, in the dimensions and in the 3D view.

**Decided with Yash** — Desktop creation first. One level first. Bounded AI with full direct editing. Prioritize the effect on both sides of a wall. Add multi-floor planning on that foundation. Tablet later. Phone authoring has no current priority.

**Proposed for approval** — A browser studio, local projects with portable backup, generation for rectangular two- and three-bedroom homes, manual right-angle plans including L shapes, a furnished cutaway and eye-level inspection. Concept sheets carry a clear statement that the design needs professional review. No deployment, paid calls or product implementation took place.

**Reading guide** — Observations have links or reproducible fixtures. The system, budgets and gates below are recommendations. No release gate has passed. [Interactive partition study](study.html) · [Scope and stair study](choices.html) · [Product context](../PRODUCT.md)

## 1. What success looks like

The primary user is someone deciding how a household could live in a space before paying for detailed design. They know the approximate envelope, household routines and furniture they care about. They may have no idea how to start a drawing. A partner or designer is the recipient of their short list. Later, a remodeler starts with a measured plan and a set of things that must stay put.

The long-term studio connects site, envelope, circulation, rooms, interiors and views. A sketch, survey outline or prompt eventually leads to the same kind of editable home. A family can compare a courtyard version with an upstairs version, walk both and explain why they picked one. Edits remain understandable after reopening months later.

**North-star task.** Without a tutorial, create a home, change one shared boundary, spot a fit problem, recover, walk into the affected space and send someone a legible explanation. Measure unaided completion, time to first meaningful edit, recovery and return to a saved plan. A generation count alone says little about usefulness.

### Three journeys to design around

1. **I have a rough idea.** Enter outside dimensions or start from a worked example. Mark the entry side and optionally north. Type “Two bedrooms together, a kitchen near the entrance, keep space for a 1.6 × 2 m bed.” Review a short form showing required items, preferences and assumptions. Choose a plan by its consequences, such as shorter hall versus more room for dining. If only one passes, show one. A blank footprint and a furnished example work without an account or AI.
2. **I want to try something.** Name Plan A, duplicate B, lock the bathroom boundary, select the bedroom wall and type +300 mm. The previous line stays dashed. Both area labels update. A bed overlaps by 50 mm. Choose a smaller move, move the bed explicitly, or cancel. Inspect from the doorway and switch back with the same wall selected. Ask for “more bedroom space without moving the bathroom.” Accept one reviewed change or discard it. Undo once restores the entire change.
3. **I want to decide with someone.** Compare A and B at equal scale, alternate between them without camera jumps, inspect net area and changed openings. Save both locally. Download a project file and a concept sheet with dimensions, orientation if provided, version, caveats and unresolved warnings. Reopen the file in a fresh browser profile. Live sharing follows later.

## 2. What the references establish

| Evidence and scope | What to carry forward | Limit of the evidence |
|---|---|---|
| [Drafted](https://www.drafted.ai/), [YC profile](https://www.ycombinator.com/companies/drafted), [FAQ](https://www.drafted.ai/learn/faq) and [use cases](https://www.drafted.ai/learn/use-cases) describe lot, file and idea entry, room and shape requirements, edits, alternatives and concept handoff. | Capture adjacency and what must stay before generating. Let people annotate the part they mean. | Company claims. The FAQ calls the Shape Builder preview massing. Neither an uploaded plan nor a convincing render establishes that wall identities survive edits. Existing-plan fidelity and architectural validity remain unverified. |
| [Planner 5D walkthrough](https://planner5d.com/use/free-floor-plan-creator) describes measured starts, templates, plan upload, openings, furniture, finishes and 3D. | Give novices a populated starting point, visible dimensions and drag or click placement. Filter the catalog by fit. | Published workflow. Recognition accuracy, drag latency and novice success were not measured. |
| [Sweet Home 3D guide](https://www.sweethome3d.com/users-guide/) documents creating rooms inside closed walls, magnetism, doors, editing properties, plan and 3D views. The [wall source mirror](https://github.com/lrq3000/sweethome3d/blob/master/SweetHome3D/src/com/eteks/sweethome3d/model/Wall.java) clears neighboring wall caches. | A junction edit affects its neighbors. Draw openings in both views and define how thresholds count. | Source observation for that version. The mirror is GPL-licensed. Use the concepts independently. |
| [RoomSketcher measurements](https://www.roomsketcher.com/features/measurements/) separates inside, outside and single-wall measures. [Live 3D](https://www.roomsketcher.com/features/live-3d-floor-plans/) advertises walkthrough links. | A furniture decision needs clear width. An envelope decision needs exterior dimensions. A review should identify a specific revision. | Published features. No private account or project organization test. |
| [Floorplanner public demo](https://floorplanner.com/demo) opened at 1280 × 800. The populated example showed room and wall tools, materials, units, separate locks and recenter. Switching to 3D exposed Dollhouse, First Person, height, field of view and camera navigation. | Keep one obvious mode switch. Replace irrelevant controls with camera tools. Preserve selection and provide a home view. | Direct UI observation. No project mutations, timing claims or assumptions about internal state. |
| [Blueprint3D floorplan source](https://github.com/furnishup/blueprint3d/blob/master/src/model/floorplan.ts) rebuilds rooms from corners. [Figma on editing ordered sequences](https://www.figma.com/blog/realtime-editing-of-ordered-sequences/) explains concurrent ordering. | Recover regions from structure, carry identity separately. Borrow the direct manipulation and single-gesture undo convention. | Ordering concurrent objects alone cannot resolve a door whose host disappeared. Defer live co-editing. |

The prior selection notes emphasize a common model and first-session value. I would change three priorities. Put generation quality under test early because the blank page is a real obstacle. Delay tracing and hosted sharing because each introduces a different trust problem. Treat a convincing furnishing check as part of architectural planning. An area-only generator missed this in the experiments below.

**Why this starting point.** Generation-first minimizes effort until a user needs a specific change. A conventional blank editor gives control but asks beginners to design circulation immediately. A template catalog alone is fast but stops adapting when measurements change. Use a guided start and an editor as the permanent workspace. Test that recommendation against an example-first start with actual novices before expanding AI.

## 3. The working surface

Working identity **House Studies**. A study is an editable alternative with a short reason to keep it. Keep the name provisional. Use a warm drawing surface, deep ink for cut walls, fine gray fixtures, legible tabular dimensions and restrained green and clay fills for space gained and lost. Pair every color with signed numbers, line styles or words. Reserve saturated outlines for selection. A dashed prior position is the distinctive gesture. Avoid making every room a colored panel. Preserve this hierarchy in grayscale print.

```text
Project / Garden house    A ▾   Compare    Undo Redo    Saved here    Plan | 3D   Export
┌─────────────────────────────────────────────────────────┬───────────────────────────┐
│ Select   Wall   Door   Window   Furnish   Measure       │ Shared partition          │
│                                                         │ Move          +300 mm     │
│          Bedroom 1      ┊  ┃       Bedroom 2            │ Bedroom 1    +1.02 m²     │
│           13.94 m²      ┊  ┃        12.92 m²            │ Bedroom 2    −1.02 m²     │
│                         ┊  ┃                            │ Bed overlaps by 50 mm     │
│           Plan fills the remaining workspace            │ Try +250 mm · Cancel      │
│                                                         │ Ask about this wall       │
└─────────────────────────────────────────────────────────┴───────────────────────────┘
Snap to inside face    Hold Alt to release    Esc cancels       Fit home    1 m ├────┤
```

At 1280 px keep one inspector around 280 px wide. The catalog takes its place. At smaller desktop widths collapse it into a focused property strip and provide a searchable object list. At high zoom reveal fixtures and offsets. At low zoom prioritize room names and the active dimension, suppressing overlapping labels. Plan and 3D share a selection but remember their own cameras. Offer side-by-side view only where both remain useful. Start 3D in a roofless model with floor finish, soft contact shadows and recognizable human-scale objects. Select a room to stand at eye height, click a destination or use keys, escape to orbit. Reduce motion on request. Avoid forced camera flights.

**Interaction contract.** Pointer down identifies a target. Crossing a small screen-space threshold starts a draft. A click opens numeric editing. Derive every preview from the original coordinates so rounding cannot accumulate. Rank visible handles, openings, wall faces and room interiors in that order, with a cycle action for ambiguity. Show the chosen reference. Try an 8 px catch and 12 px release radius to prevent oscillation. Prefer endpoints, alignment, then grid. Typed input overrides snapping. Space pans, wheel or pinch zooms around the pointer, arrows nudge, Escape cancels. Lost capture cancels safely. Never delete an attached opening as a side effect.

Provide single-click placement, two-click wall creation and editable coordinates alongside drag gestures, consistent with [WCAG dragging movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html). Offer equivalent structured controls, visible focus, named rooms, keyboard selection, text error summaries and live announcements at commit. Test without color, mouse and 3D. A failed save keeps an explicit unsaved state and download action. A canceled, slow or failed suggestion leaves an editable plan. A stale proposal offers rerun. Empty projects show the example beside the footprint form.

## 4. Release contract

| Area | First public baseline | Subsequent work |
|---|---|---|
| Shape | One level, editable rectangular or simple orthogonal outline, including L shapes. Manual walls, shared partitions, room labels, exterior entry, doors, passages and windows. Generator accepts rectangles only. | Fixed stair bay and two levels, then movable stairs, irregular sites, courtyard holes, angled and curved walls, roofs, columns and terrain. |
| Precision | Metric and feet/inches, explicit inside/outside data, numeric dimensions, snap, move, duplicate furniture, rotate, resize, lock, undo and redo. | Groups, constraints spanning many rooms, reusable assemblies, annotated sections. |
| Assistance | Two or three bedrooms, one bath, kitchen, living/dining, circulation, entry side, size and adjacency preferences. Structured form, optional plain language, localized wall suggestions, compare up to three qualified alternatives. | Additional room types, procedural furnishing, calibrated tracing, then vision-assisted proposal with user review. |
| Experience | Plan, cutaway, eye-level navigation, simple finishes, clearance feedback, at least 20 licensed or original objects covering sleeping, seating, dining, kitchen and bath. | Tablet creation, larger catalog, lighting studies, detailed exterior, physically based stills and optional separately labeled imaginary renders. |
| Continuity | Local autosave, named copies, recovery, project file, dimensioned printable vector sheet and PNG. PDF via print. | Opt-in accounts and backup, revocable links, comments, selected architectural exchange formats, galleries and eventually simultaneous edits. |

Manual plans can be unfinished. Make missing enclosures and unreachable rooms visible. Generated suggestions must meet the published checks. Neither a pass nor a precise dimension certifies structure, regulations, fire safety, access, boundaries or constructability. Include “Concept only · verify dimensions and consult a qualified professional” on output. No declared print scale unless verified for the selected paper and print settings. Include a scale bar.

## 5. Architecture and choices

```mermaid
flowchart TD
  UI[Desktop browser tools and inspector] --> Draft[Transient gesture or proposal]
  Form[Confirmed household brief] --> Search[Bounded search in worker]
  Text[Optional text] --> API[Small server with schema and spend limits]
  API --> Review[Review extracted requirements or edit intent]
  Review --> Form
  Review --> Draft
  Search --> Draft
  Draft --> Kernel[Pure geometry and command validator]
  Kernel -->|valid plus user commit| Doc[Immutable project revision]
  Kernel -->|reason and affected IDs| UI
  Doc --> Views[Derived faces, solids, portals and measurements]
  Views --> Plan[Canvas plan and accessible controls]
  Views --> Scene[Three.js cutaway and walk]
  Views --> Sheet[Printable vector sheet]
  Doc --> Store[Local atomic save and portable file]
  Doc --> Draft
```

**Recommendation.** Use strict TypeScript for the browser, worker, shared domain and small Node server. Browser delivery lowers installation friction. One implementation of the command rules keeps identical checks on manual, generated and imported changes. Use standard HTML controls and isolated custom elements for the shell, with a typed state store and explicit subscriptions. Keep continuous drawing outside the UI update cycle. A component framework becomes worth its cost if complex menus, forms and focus management outgrow this boundary. Avoid a second language until an optimizer or recognition workload justifies it. Use a pinned development toolchain, locked dependencies and CI from the first slice.

| Choice | Engineering reason and failure mode | Alternative and trigger to revisit |
|---|---|---|
| Browser with Canvas 2D and DOM controls, SVG sheet output | Frequent transient guides and zoom-dependent labels benefit from explicit paint order. Canvas makes us own picking and accessible equivalents. [MDN guidance](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas) supports layering by update frequency. | Retained SVG simplifies selection for small plans. Benchmark the same gesture before locking in Canvas. Prefer SVG if it meets budgets and materially simplifies text and accessibility. Native or desktop wrappers become relevant for large offline files or device integration. |
| Three.js WebGL2 and GLB assets | Own the plan-to-mesh conversion, cameras and quality tiers while reusing rendering and [asset loading](https://threejs.org/docs/pages/GLTFLoader.html). [Renderer](https://threejs.org/docs/pages/WebGLRenderer.html) requires WebGL2. Retain useful plan and sheet modes if unavailable. | A game engine offers broader scene tooling with a second object model. Custom GPU rendering or WebGPU adds compatibility and debugging work. Reconsider after measured bottlenecks. |
| Local IndexedDB revisions and portable file | Interactive edits work offline once loaded. A browser profile can be cleared or [evicted](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Surface “Saved on this device” and backup reminders. | Cloud-first makes recovery and links easier but introduces identity, retention and conflicts before first value. Add a relational project/revision store and object storage when cross-device demand is established. |
| Local bounded search plus server text adapter | Geometry remains available without network latency. A [worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) isolates search. Cap candidates and time, cancel superseded work and tag results by revision. | A generic solver can search a larger combinatorial space. [CP-SAT](https://developers.google.com/optimization/cp/cp_solver) is a future comparator if specialized search misses known feasible plans. More compute alone cannot define an appealing home. |

**Deployment shape.** A static application, versioned asset files and a same-origin endpoint for text. Send only user-approved text and minimum structured context. Keep project names, precise addresses and plan files local by default. Return validated intents, never executable instructions. Rate-limit requests and tokens, cap concurrency, time out and fail closed on budget exhaustion. Separate optional usage counters from plan content. No always-on GPU, queue, project database or required sign-in for the baseline. A later server stores owner, role, project, immutable revision, parent and asset references. Check permissions on reads and writes, require the expected head on save, branch on conflict, and scope revocable review links to snapshots. Long renders or vision jobs then warrant idempotent jobs, cancellation, progress and expiry.

## 6. The spatial model

**Decide what owns geometry.** Independent room rectangles give a simple start but duplicate a shared boundary. A mesh loses the intent of a wall and its attached door. Store wall centerlines and their connections once. A room's name, use and lock live independently from the enclosed region computed for a particular revision. A room-drawing tool creates walls and reuses existing edges.

| Persistent record | Key information |
|---|---|
| Project and revision | Schema version, project ID, revision ID, parent, named alternatives, unit preference, optional site orientation, brief and catalog version. |
| Level and junction | Level ID, elevation, clear height and local XY junctions. Use integer millimetres, round once on explicit input, retain exact doubled coordinates for odd-thickness face offsets. Bound coordinate ranges before arithmetic. Display converted units without writing them back. |
| Wall run and segments | Stable run ID and orientation, ordered junctions, thickness, height, finishes on each side. Shared junctions reference one coordinate. Atomic segment IDs may change on subdivision. |
| Opening | Host run, reference end and offset to jamb, width, sill, height, swing or passage type. Preserve host direction independently of traversal order. |
| Room intent | ID, interior anchor, type, label, target sizes, preferences, boundary locks. Keep open-plan activity labels separate from enclosed rooms. |
| Object and constraint | Asset version, real dimensions, pivot, transform, oriented footprint, clearance polygons. A constraint carries target IDs, hardness, value, unit and origin. |

### From a drag to a new home

1. Translate the selected run perpendicular to itself. Adjust incident endpoints and T intersections, leaving unrelated parallel segments alone. Detect collinear overlaps, split perpendicular crossings, remove zero-length results only when intent is unambiguous. Reject unsupported overlap, inverted spans or a broken locked element. Exact topology uses equality on quantized coordinates. Snap radius exists only in the interaction layer.
2. At each junction order outgoing edges by compass direction. Give each segment two directed halves. Follow the adjacent turn at the next vertex while keeping the same side until the loop closes. This [planar face walk](https://cp-algorithms.com/geometry/planar.html) visits each directed half once after sorting. Exclude the exterior using winding and containment. Handle dangling edges separately from enclosure discovery. Detect nested disconnected loops and reject unsupported holes explicitly. The linear walk excludes intersection detection, which can be quadratic on unsplit input.
3. Build wall bands at half thickness and join corners consistently. For orthogonal shapes, use rectilinear interval union and subtraction to obtain interior finishes and occupied wall area. Compute net area inside finished faces with thresholds excluded, gross from outside perimeter. Report wall area separately. A centerline loop alone overstates usable area. Keep doors on the wall graph and connect spaces through separate passable portals. A window supplies no walking edge. Test room reachability from an exterior door, then separately check physical obstructions.
4. Match a new face to its prior room via a surviving interior anchor and overlap. On a split, retain identity on the anchored part and ask for the other label. On a merge, ask which conflicting properties survive. Block ambiguous locked-room edits. A run split remaps an opening by its physical span. Reject it if it straddles a junction or loses the required margin. Never silently slide it into another room.
5. Compare all locked geometry and requested invariants against the base revision, including indirect changes. A wall lock protects its endpoints and profile. A room boundary lock protects its finished outline. An opening lock protects its world pose and dimensions. Invalid topology or a lock violation blocks commit. Existing furniture conflicts need an explicit resolve or keep-warning action. Generated proposals must clear blocking conflicts. Comfort clearances remain labeled heuristics.
6. Commit one atomic revision per gesture or accepted suggestion. Keep bounded before/after states with structural sharing and persist snapshots with parent IDs. Undo and redo restore values directly. Save the new snapshot and head together, compare the expected parent across tabs, retain the last valid backup and validate migrations on a copy. File imports get size, schema, ID, reference, range and geometry checks before replacing anything. Never mark a failed write saved.

Own edit semantics, integer predicates, constraints and identity reconciliation. Start with a full affected-level rebuild on commit and cheap local previews. Use mature polygon clipping and triangulation routines behind a narrow interface when supporting holes or arbitrary angles. Check licenses, units, winding and degeneracies against golden cases first. A full boundary-representation CAD engine is hard to justify for straight extrusions.

### Rendering and performance

Use one world-to-screen transform and its inverse. Separate static plan, live overlay and DOM input. Coalesce pointer moves to display frames. Start with analytic point-to-segment, point-in-polygon and oriented rectangle tests. Broad-phase bounding boxes discard distant candidates. For rotated furniture test separating axes on both rectangles, then door sweeps and clearance zones. For actual walking, expand obstacles by a clearance radius and flood-fill a fine occupancy map as a secondary approximation. Label narrow marginal passages uncertain.

Generate wall meshes from the same spans used in plan view. Split along jambs and vertical sill/head heights and emit only solid strips, including reveals. A door has an overhead lintel and a window also has a solid section below. This avoids repeated mesh Boolean operations. Build floor faces once per changed region, resolve T-junction surfaces with the same wall bands, and map mesh IDs back to domain IDs. Use metres in 3D with an explicit up-axis mapping. Tag both views with a revision, discard stale meshes and mark previews as updating. Validate actual cutouts with ray probes. Compare known coordinates in both directions.

Render on demand. Batch repeated assets, limit shadow resolution, cap pixel ratio, cull invisible objects, release replaced resources and offer a low-detail mode. Test integrated graphics, device scaling, context loss and cold asset loads. Avoid an always-running second viewport. Use profiler evidence before incremental topology or a compiled kernel. The design experiments do not establish frame rate.

## 7. Generation and refinement

**Let a language model interpret the household's request. Give a deterministic program responsibility for every coordinate.** “Near” might mean sharing a wall, a door or a short walking route. Expose that choice. A schema can require an adjacency field but cannot tell if its value matches the household's intention.

1. Parse into a versioned brief with envelope, room counts, required clear sizes, entry side, adjacency type, weights, locked IDs, unknowns and source phrases. Offer the same fields manually. Confirm assumptions such as grouping dining with living. Reject unsupported requests explicitly. Start with [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) through a replaceable [structured output adapter](https://developers.openai.com/api/docs/guides/structured-outputs). Validate at the server and again at use. Handle refusal, truncation and unknown IDs. Allow one bounded repair for malformed responses. Never retry a refusal automatically.
2. Subtract exterior thickness before testing room fit. Reject a provable excess of required area with the arithmetic. Enumerate authored families such as a central hall, a shorter hall serving a bedroom wing and an open living area distributing traffic. Try mirrored and rotated variants consistent with the entry. Assign the tightest rooms first. Prune branches when required spans exceed remaining space. A coarse grid generates candidates, then refine dimensions in mm. Store the seed, budget, algorithm version and resulting plan for repeatability.
3. Convert shared spans to the normal wall graph. Choose doors from usable intervals after jamb and corner margins. Place windows on eligible exterior spans. Check overlap, inside sizes, entry access, room connectivity, required furniture footprints, door swings and locks. Distinguish a shared edge from a navigable path. A connection graph can still conceal a blocked route through furniture. Run a second clearance check. Some privacy rules, such as avoiding access to a shared bathroom through a bedroom, need explicit path tests.
4. Filter hard failures first. Rank survivors by normalized target area error, unnecessary circulation, walking distances, usability of furniture walls and preference satisfaction. For changes, penalize displacement outside the selection. Keep alternatives with distinct access graphs or materially different zoning. Do not count a mirror as a new idea without a meaningful site difference. Display concrete tradeoffs and unmet preferences. Calibrate weights with blind human comparisons.
5. For edits such as “give this room space for the bed,” bind “this” to the selected room ID and base revision. Enumerate local changes along unlocked edges. Present a before/after diff listing every affected room, item and opening. Require explicit acceptance. A pending request cannot overwrite intervening work. Preserve decisions in the brief and locks instead of relying on conversation history.
6. Distinguish three outcomes. “These minima exceed the envelope by 8 m²” requires proof. “No layout found in the tested arrangements” means search ran out. “This shape currently needs manual editing” means unsupported. Probe relaxing one preference at a time, show only a change that actually produces an option, and let the user decide.

**Learning strategy.** [Graph2Plan](https://arxiv.org/abs/2004.13204) and its [implementation](https://github.com/HanHan55/Graph2plan) motivate separating adjacency graphs and building boundaries. Their retrieval and graph-to-box approach suggests future candidate ranking. [HouseDiffusion](https://arxiv.org/abs/2211.13287) shows a path to vector room and door geometry. Vector output still needs shared walls, identity, locks and edit validation. [CubiCasa5K](https://github.com/CubiCasa/CubiCasa5k) provides 5,000 annotated examples for plan image analysis, a closer match to later recognition than to household preference. No commercial dataset or weight rights are assumed. Start with original synthetic plans and permissioned human briefs. Reconsider learned proposals only if held-out failures persist across multiple families and solver baselines, rights are clear, and blind preference improves at the same validity and cost. Fine-tuning text extraction makes sense only after measuring systematic parsing errors. For later vision work, require scale calibration, confidence overlays and correction before converting uncertain walls into editable objects.

**Evaluation contract.** Freeze fixtures by household and footprint before tuning. Include 60 known-feasible briefs with independent hand-built witnesses, 20 contradictions with arithmetic or logical proofs, 20 unsupported or ambiguous cases and 30 separate locked edits. Keep a development set separate. Measure any-valid coverage, two-distinct-option coverage, failure classification, exact required-field recall, unchanged locked geometry, candidate rejection reasons, p50/p95 latency, billable tokens and spend per accepted alternative. Audit a random sample against hand measurements and an independent reachability check. Compare example-only, form search and free text on the same briefs. Human raters compare anonymized outcomes for privacy, circulation, furnishing and willingness to keep a plan. Record disagreements. Automated ratings are advisory. These samples are proposed gates, with no claim of population-level accuracy.

## 8. Experimental evidence and remaining uncertainty

The local folder started empty. The named GitHub remote advertised no refs. There was no existing engine or project test suite to measure. These are disposable design instruments. Run each with `node design/scratch/<filename>.mjs` from the project root. The HTML studies are illustrative and independent of these scripts.

| Probe | Observed result | Decision and limitation |
|---|---|---|
| [Room bands](scratch/probe.mjs) and [second arrangement](scratch/fork.mjs) | Crossed interior widths 8–14 m with depths 7–12 m at 1 m intervals. For three bedrooms, 41/42 passed the room-area sum, 20 fit the first orientation, 26 fit either orientation and 29 fit after allowing the bath on the other side. For two bedrooms the combined result was 34/42. | Width and circulation dominate some failures. Moving the bath recovered three cases and did nothing for two bedrooms. Invest in different circulation patterns before finer search. These are preliminary packing counts. Neither room quality nor actual buildability follows. |
| [T-junction sweep](scratch/probe.mjs) | A 900 mm door from 2,200 to 3,100 mm on a 6 m run, 100 mm reservation each side. Of 101 positions, 47 left the door on the left segment, 33 on the right, 21 conflicted. All accepted offsets reconstructed the original jamb. | Preserve run anchors. This samples static end states, so a drag cannot jump across a blocked interval without explicit topology review. |
| [Directed edge walk](scratch/fork.mjs) | A 9 × 6 m centerline graph produced 24, 15 and 15 m². Moving a divider 300 mm produced 25.8, 14.1 and 14.1. Restoring its coordinate recovered the original areas. The outer face had signed area −54 each time. | One shared edge updates multiple faces. This was a pre-split graph. Wall offsets, ambiguous room identity and actual undo remain untested. |
| [Furnished home](scratch/home.mjs) | An 11 × 8 m clear interior with 100 mm partitions, a 1.1 m hall and five rooms. Moving the partition +300 mm changed bedroom areas from 12.92 and 13.94 to 13.94 and 12.92 m². All five retained hall access but a bed intersected by 50 mm. At −200 mm the first door missed the 150 mm margin by 50 mm. | A useful warning names the object and the distance. The example checks one rectangular object per room and a conservative square at each door. The hall entry was assumed. No full movement simulation. |

The packing probe reserves a 1.1 m hall and two 100 mm partitions. It assumes minimum bedroom width 2.8 m and area 10 m², bath 1.8 m and 4.5 m², living 3.6 m and 20 m², kitchen 2.4 m and 8 m². Row depths start at 2.8 m and 3.1 m. These are illustrative planning inputs. They carry no code authority. The two margin values above deliberately belong to different fixtures.

### Does picking require an index from day one?

One Windows run on an i7-1265U, Node v24.22.3, seeded axis-aligned segments, 30 m origin field, 150 mm query radius, 2 m grid buckets. Identical capped nearest squared distances for each set of 500 probes. Five warm-up rounds then 30 alternating rounds. Values are p50 / p95 milliseconds per **batch**, rounded. Index build is measured separately.

| Segments | Linear scan, 500 queries | Grid, 500 queries | Rebuild grid once |
|---:|---:|---:|---:|
| 128 | 2.859 / 3.268 | 0.189 / 0.421 | 0.084 / 0.158 |
| 1,024 | 22.075 / 32.108 | 1.064 / 1.501 | 0.541 / 0.885 |
| 4,096 | 86.334 / 95.195 | 3.840 / 5.237 | 2.058 / 2.771 |

At 1,024 segments the median batch saves about 21 ms, roughly 0.042 ms per query. A median rebuild costs roughly 13 queries' savings. Start with linear picking in ordinary plans. Reuse a grid across many queries for dense static geometry, and test moved objects separately. Rebuilding on every pointer sample can waste more than the lookup saves. Random geometry, a single runtime and batch timings cannot predict browser frame time, dense coincidences or GPU behavior.

**Still unproven.** No real model calls, blind quality ratings, user sessions, browser frame benchmark, complex floor clipping or multi-floor solver were tested. A critical early experiment will replay the same zoom and drag trace with identical text, wall and opening counts in Canvas and SVG. Use 200 walls plus 100 objects and a stress case at four times those counts. Compare frame intervals, presentation delay, legibility and keyboard access. Lock the renderer only after observing both. The proposed 3D path still needs a real integrated-GPU test of openings and navigation.

## 9. Assets, privacy and operating costs

Start with simple original objects whose plan outlines match their meshes. Record origin, author, retrieval date, rights, modification record, attribution, physical dimensions, pivot, footprint, mesh budget and version per asset. Check texture and redistribution terms separately. [Poly Haven](https://polyhaven.com/license) lists its assets as CC0. [Sweet Home 3D's library](https://www.sweethome3d.com/free-3d-models/) includes Free Art and CC Attribution obligations. Exclude ambiguous files. Review dependency licenses and notices at each release. Normalize dimensions and orientation offline, check bounds, bake preview images, generate lightweight GLB variants and load on demand. Preserve an accurately sized placeholder if the network fails. No scraping or reuse of competitor catalogs.

**Monthly planning estimate in USD.** Use [published model rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini) observed during design, $0.75 per million input and $4.50 per million output tokens. Assume 1,500 input and 350 billed output tokens per attempt, 10% extra attempts and no image generation. That is $0.00270 per attempt and $0.00297 per requested interpretation. A single interpretation can yield multiple local alternatives. Verify actual billed usage, regional terms and model availability before enabling a provider.

| Scenario | Usage assumptions | Text | Hosting, transfer and operations allowance | Estimated total |
|---|---|---:|---:|---:|
| Local design and development | Local files and fixture responses | $0 | $0 incremental | $0 |
| Small pilot | 200 active users × 5 sessions × 3 requests. 20 MB fresh files per session | $8.91 | $10–30 service and logs + $0–2 for 20 GB | $19–41 |
| Early public use | 2,000 active users at same activity, 200 GB | $89.10 | $25–80 service and logs + $0–20 transfer | $114–190 |

Hosting ranges are budget assumptions using $0–0.10/GB, not vendor quotes. They exclude taxes, domain, labor, purchased assets and cloud backups. If only one in four requests yields an accepted change, text cost per acceptance is about $0.012. Output length, repeated revisions, asset downloads and abuse can dominate. Start with local fixtures, request approval before spending or deploying, then enforce an agreed monthly limit, daily quotas, usage alerts and a manual fallback. A hosted gallery or render queue needs a separate cost model.

## 10. PStack delivery plan and evidence

The identifiers below are proposed landing units. No PRs exist. Each branches from integrated trunk after its dependencies land. Parallel work is possible on disjoint paths. The main owner controls document semantics and integration. Each unit includes its own tests and evidence. Review changes to the interaction on the working surface before merge. Keep technical reviews separate from the user's design cutoff and escalate material product changes.

```text
01 → 02 → 03 → 04 → 05 → 08 → 09 → 10 → 11
      └→ 06 ────────────↗     ↑
                └→ 07 ────────┘
```

The table is authoritative for dependencies. Proposed file ownership is relative to the future repository. Every checkbox requires unit evidence, a live probe and a performance result. Targets are proposed failure thresholds. Measure trunk first on the same device, browser, display scale and fixture. For new metrics record the absence of a baseline. Investigate a repeatable p95 regression over 15% even within budget. Record warm and cold runs separately, 5 warm-ups and 30 measured replays where applicable. Use actual integrated graphics at 1440 × 900 and repeat the core journey at 1280 × 800. Log exact CPU, GPU, OS, power mode and browser build.

| Unit and paths | Depends on | Unit and live acceptance | Performance gate |
|---|---|---|---|
| [ ] 01 Reproducible environment, root tooling, `.github/`, `fixtures/`, project notes | Empty trunk | Clean setup runs CI, type checks, tests, build and local fixture viewer. Independently verify that a broken fixture fails. | Time clean CI on the same runner class, target under 10 min. |
| [ ] 02 Shared plan kernel, `packages/plan/` | 01 | Exact unit conversion, crossing/T splits, winding and offset fixtures. Drive public commands on a rectangle and L, split and merge, reject a broken lock. Compare against hand-calculated dimensions. | p95 full commit under 50 ms for 200 walls. |
| [ ] 03 Drawing and gestures, `studio/plan/`, `studio/tools/` | 02 | Replay the renderer comparison. Draw a shell and partition, edit by keyboard and pointer, cancel a lost drag. Verify signed area changes, zoom and snap release. | p95 pointer to presented change ≤50 ms and p95 frame interval ≤20 ms on 60 Hz reference display. |
| [ ] 04 Openings and identity, `packages/plan/openings/`, `studio/inspect/` | 03 | Sweep a T through each invalid position, lock a room, test marginal widths and split/merge names. Invalid operations preserve the original revision. | p95 live feedback ≤50 ms on the same trace. |
| [ ] 05 History and storage, `studio/projects/`, `packages/document/` | 04 | Undo and redo 100 edits. Reload after interrupted save, conflict two tabs, exhaust quota and import a malformed copy. Named alternatives remain independent. | p95 local save acknowledgement ≤500 ms, reopen ≤2 s for fixture. |
| [ ] 06 Scene feasibility, `studio/scene/` | 02 | Open a fixed plan with door and window spans. Verify a ray through each opening and a blocked ray through sill or lintel. Test orbit and unavailable GPU recovery. | p95 orbit frame interval ≤33.4 ms. Record asset and GPU use. |
| [ ] 07 Layout search, `packages/layout/`, `eval/plans/` | 04 | Run held-out briefs through a public runner with independent geometric checks. Require at least 54/60 feasible briefs with a valid candidate, 42/60 with two distinct options, no false proof of impossibility. Repeat with furniture constraints at 09. | p95 local search ≤2 s, including validation, on reference device. |
| [ ] 08 Furnished editor, `studio/catalog/`, `studio/scene/`, `assets/` | 04, 05, 06 | Verify asset manifest, rotated collisions, one-click placement, the bed fixture, both views and eye-height door passage. Change a wall, undo and verify identical geometry and selection. | p95 orbit ≤33.4 ms, plan feedback ≤50 ms, no sustained resource growth after 20 switches. |
| [ ] 09 Assisted design, `studio/brief/`, `server/intent/`, `eval/intent/` | 07, 08 | Compare form and text. Verify 30 locked edits, stale response, refusal, budget cap and offline recovery. Zero invalid or lock-breaking accepted proposals. At least 95% required-field recall on unambiguous prompts and explicit review of ambiguities. | p95 live interpretation ≤6 s, average text spend ≤$0.01/request. Provider evidence required. |
| [ ] 10 Decision and handoff, `studio/compare/`, `studio/export/` | 05, 08, 09 | Compare two versions at matched scale. Check PDF print and PNG for clipped labels, caveat, dimensions and orientation. Import portable copy on clean profile and compare IDs and measurements. | p95 sheet generation ≤2 s before print dialog. |
| [ ] 11 Pilot and release gate, `tests/journeys/`, `docs/`, delivery configuration | 10 | Independent browser and accessibility runs plus five first-time participants. Aim for four of five to complete the north-star task unaided in 15 minutes. Review at least 20 anonymized pairs with two human reviewers. Record reasons and disagreements. No unresolved data loss or critical access failures. | Recheck all interaction budgets, cold usable example ≤5 s at 20 Mbps and 50 ms RTT. |

**Milestones.** Feasibility requires 01–04, 06 and 07. The saved architectural editor requires 01–05. The furnished studio requires 08. The complete assisted baseline requires 09–10. Release readiness requires 11. UI review applies to 03–06 and 08–11 wherever the interaction changes. A low search score triggers an analysis of missed witness plans and a comparison with an integer solver before expanding supported shapes. A missed frame budget triggers profiling before reducing visible quality.

**Independent verification.** Give a non-author verifier each milestone revision, requirements, startup instructions and safe fixtures. They choose additional cases and operate the real UI, runner, files and endpoints. Preserve screenshots, traces, exported files, console findings, saved revisions and expected versus observed outcomes in the phase record. Record PASS only for independently demonstrated criteria, FAIL for mismatch and INCONCLUSIVE for absent evidence, blocked calls or missing independence. Recheck affected criteria after fixes. Require green CI on the current revision, explicit independent review and resolved blockers before merge. Maintain PROJECT.md, CONTEXT.md, PROGRESS.md and decision records after approval. No task should quietly weaken a gate.

## 11. Beyond the baseline

**Next whole-home milestone.** Add two levels with a protected stair bay, aligned openings, a landing and a cross-level portal. Reuse the per-level graph. Model the stair as one connector with two level references. Before accepting it, independently check that a path from outside reaches every upstairs room, the upper floor has a real hole, both views agree and save/undo restores both floors together. Retain the same camera budget with hidden floors culled. A pair of unrelated floor drawings would leave these questions unanswered.

**Then allow stair movement.** Changing the rise or position affects run, clear headroom, landing and both levels. Validate the complete change atomically and reject a move into a locked room. Reserve compatible vertical space before solving each level. Ten independent proposals per level could otherwise require comparing 100 pairs. That is an illustration of the coupling, not a measured schedule. Test alternative access routes, section views, floor removal and cross-level rollback before widening generation.

**Other branches.** Calibrated tracing precedes recognition. Known dimensions must survive import within the stated rounding tolerance. Irregular-site generation needs explicit setbacks supplied by users and an independent containment test. Cloud backup precedes review links and shared editing. Test access revocation and competing saves on separate profiles. Tablet creation needs a full no-hover journey. Photoreal rendering needs asset provenance, cost gates and a clear distinction between geometry-faithful views and imagined finishes.

## 12. Decision requested

**Approve the one-level studio and the staged plan above.** The most consequential remaining assumptions are local-only projects with portable backup for the first pilot, a single shared bath in generated two- and three-bedroom homes, and optional external processing of explicitly submitted text. Manual editing can add more rooms and bathrooms. If the first households require two bathrooms, bring that into the search fixtures before tuning. Spending and public deployment require a separate decision when real usage and provider terms are known.

Confidence is high in the single-source document and reversible edit direction, moderate in the proposed rendering and storage choices, and lower in whether generated plans will feel convincing across household types. The reason to proceed is that the furnished editor has independent value while those uncertainties are measured. The reason to keep generation in the first release is that it helps a novice make the first decision. The release should earn that claim through the pilot.
