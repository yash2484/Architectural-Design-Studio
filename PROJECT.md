# Architectural Design Studio

The [approved direction](design/DECISION-BRIEF.md) starts with single-level whole-home design on desktop. The first useful journey runs from a household brief through a dimensioned layout, a furniture fit check and 3D inspection to a saved alternative and printable concept sheet.

## First release

Generate rectangular two- and three-bedroom concepts with one shared bathroom. Support manual orthogonal outlines including L shapes. Users can edit openings, lock boundaries, review suggested changes and undo an accepted change in one step. Keep projects local with a portable backup. Label exports as conceptual designs requiring professional review.

Multi-floor plans follow the single-level baseline. Tablet editing, plan recognition and hosted collaboration are future scope.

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
