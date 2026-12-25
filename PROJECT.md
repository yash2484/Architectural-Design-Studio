# Architectural Design Studio

The [approved direction](design/DECISION-BRIEF.md) starts with single-level whole-home design on desktop. The first useful journey runs from a household brief through a dimensioned layout, a furniture fit check and 3D inspection to a saved alternative and printable concept sheet.

## First release

Generate rectangular two- and three-bedroom concepts with one shared bathroom. Support manual orthogonal outlines including L shapes. Users can edit openings, lock boundaries, review suggested changes and undo an accepted change in one step. Keep projects local with a portable backup. Label exports as conceptual designs requiring professional review.

Multi-floor plans follow the single-level baseline. Tablet editing, plan recognition and hosted collaboration are future scope.

## Order of the next features

Agreed with Yash on 2026-12-25. Steps 1 and 2 are done. On 2026-12-26 Yash confirmed that step 3 comes next, before the realistic pictures. Numbers in brackets are the units of the [delivery plan](design/DECISION-BRIEF.md#10-pstack-delivery-plan-and-evidence).

1. **Ground, light and speed in 3D (08).** Done. Step 4 of [Furnished 3D](design/FURNISHED-3D.md#steps).
2. **Select and edit in 3D (08).** Done. Step 5.
3. **Walk through at eye level (08).** Step 6, then the independent check of the whole furnished phase.
4. **Suggested layouts (07).** Enter a size and the rooms needed, and get up to three checked layouts to edit.
5. **Assisted design (09).** Ask for a change in words, see it before and after, and accept or reject it. Needs approval for a paid language model.
6. **Compare and hand over (10).** Two versions side by side, a printable sheet, a picture and a DXF drawing for CAD.
7. **First users and release (11).** Five people try it without help. Publishing needs its own approval.
8. **Realistic pictures of the inside.** Still images from the same plan. The first Blender test of the living room was well received.
9. **The outside, designed again.** See below.
10. **Two levels with stairs,** then irregular sites, roofs and terrain.

A second example home comes with steps 1 and 2: an apartment with five bedrooms, a hall and a kitchen (5BHK). It shows how the studio copes with a larger plan and with a home inside a building.

### The outside

Yash rejected the first outside test on 2026-12-25. The roof looked unnatural, the tree and grass were weak, and the home may be an apartment or a holiday rental instead of a house. None of that test is kept.

Start with the kind of building, because it decides what there is to show. An apartment needs a front door on a corridor, neighbours behind some walls, a floor height, perhaps a balcony, and a view through the windows. A house needs a roof, a facade, an entrance and a garden. A holiday rental can be either one, so it describes the use and not the building. The plan stores none of this yet. Yash approves pictures of an apartment and a house before anything is built into the studio.

## CAD import and export

The studio should support a two-way handoff with architectural drafting tools. Plan for this during geometry work. Keep model coordinates separate from screen coordinates, preserve real dimensions and orientation, and retain the transform between drawing origin and local plan origin. Ask for a known measurement when units are missing or ambiguous.

Proposed sequence after the initial editor:

1. Export a 1:1 2D DXF drawing with separate layers for walls, openings, furniture, labels and dimensions. Reopen it in a second CAD application and measure a known span and door width.
2. Import DXF as a scaled, lockable reference. Preview layer selection and report unsupported or omitted entities. Verify alignment against a known point before committing.
3. Let users convert selected linework into editable walls and openings. Preview uncertain matches and require confirmation. Test an import, edit and re-export with drawings from the target application.

Confirm the target CAD software and required file versions before choosing a converter. Evaluate native DWG support if the handoff requires it. Keep the original drawing available because linework alone may omit room identities, locks and opening relationships.

## Dependency boundaries

Use one npm workspace repository so a change to the plan format and its consumers can be reviewed together. Keep the geometry package independent of the browser, network and storage. Both layout search and document loading validate plans through that package. The editor owns user interaction and local persistence. The server returns proposed intent and has no authority to commit a revision.

The [delivery plan](design/DECISION-BRIEF.md#10-pstack-delivery-plan-and-evidence) defines the implementation sequence and acceptance checks. Create feature subdirectories as their first modules land.

## Architecture decisions

### 001 — Start with strict TypeScript and specialize by workload

**Accepted 2026-12-14.** Use strict TypeScript for the initial editor, plan engine, document model, layout search and lightweight server. Sharing the same edit and validation rules across these components speeds up iteration and reduces the risk of conflicting measurements. Future subsystems can use other languages when the workload warrants it.

We expect architectural intelligence to grow beyond interpreting prompts. A hybrid architecture is the likely direction. Introducing multiple toolchains now would add build, debugging and data exchange costs before we know which components benefit.

| Candidate | When to revisit | Evidence to compare |
| --- | --- | --- |
| Python | When layout optimization, blueprint recognition, model training or dataset evaluation needs specialized tools. Start with an offline experiment before deciding whether to deploy a service. | Compare valid layout coverage, human preference, latency and cost on the same briefs. |
| Rust via WebAssembly | When profiling identifies a persistent bottleneck in browser geometry, collision detection or mesh generation after algorithmic improvements. | Replay the same edits on representative hardware. Compare geometry correctness and end-to-end p95 latency, including data transfer and initialization. |

Keep one authoritative plan validator. A future solver or AI subsystem returns proposals against a specific revision. At any language boundary, define units and identifiers in a versioned contract and use shared fixtures to verify that results agree. Record any migration as a follow-up decision with its measurements.

### 002 — Coordinate level plans through a project document

**Proposed for Phase 2.0 review.** Keep the Phase 1 `Plan` as the unit of geometry validation for a single level. Give the document responsibility for scoped references, alternatives and changes that affect several levels. Keep activity groups separate from enclosed rooms. The [readiness study](design/PHASE-2-READINESS.md) exercises these choices on a furnished home, aligned floor reservations and a small office. Residential planning remains the first release.

A single building-wide wall graph would have to distinguish coincident walls on different floors throughout the existing 2D algorithms. Saving each floor independently could leave half a stair move in place when the other floor rejects it. A project document lets us reuse the per-floor checks at the cost of coordinating references, validation and undo across affected levels.
