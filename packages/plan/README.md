# Single-level plan engine

The engine supports orthogonal runs and unfinished walls. It rejects diagonal runs, unsupported holes and collapsed faces. Coordinates are limited to ±1,000,000 mm and the compressed grid is capped at 4,194,304 cells. A closed courtyard counts as an enclosed room until the model gains explicit outdoor spaces.

For a rectangular grid with every run spanning the envelope, adjacent rows and columns give the finished faces directly. Other shapes use directed edge walks and subtract wall bodies on a grid of exact boundary coordinates. A test adds an isolated wall to the same house and compares both algorithms.

`Plan` is the input document. Store dimensions in integer millimetres. The origin is arbitrary, X increases to the right, and Y increases downwards. The DXF adapter reverses Y only at the drawing boundary. Each wall has a directed centerline. Its direction fixes the endpoint from which opening offsets are measured.

Call `analyze(plan)` when loading a document. It returns junctions, atomic segments, enclosed faces, cutouts and visible wall rectangles. Derived measurements can include half millimetres for odd wall thicknesses. A window or door removes a section of visible wall but leaves its centerline connected for room detection. Net area excludes wall bands and thresholds. Gross area follows the exterior faces.

Call `applyEdit(plan, edit, expectedRevision)` to get a new revision. A positive move pushes a vertical wall right or a horizontal wall down. Perpendicular wall ends follow their host. Opening offsets stay relative to the directed start. Explicit locks protect wall geometry, opening positions or room outlines. Validation failures throw and leave the previous document intact.

Use `applyProposal(plan, edits, expectedRevision)` for an atomic group of edits. Only a direct edit can toggle a lock. A split keeps the name on the side containing the anchor. Other faces can stay unnamed. To merge two named rooms, unassign one identity and remove the partition in the same proposal. Moving a boundary onto an anchor requires resolving that anchor first.

When replacing walls divides a named space and joins part of it to a neighbor, the anchor alone can be misleading. The old room must contribute more floor area to the anchor's new enclosure than any single neighbor. Ties require an explicit choice. To make that choice, unassign the room before replacing the walls and assign it again with the intended anchor in the same proposal.

The [Willow House example](../../fixtures/willow.ts) demonstrates the conversion from measured geometry to a furnished plan and CAD linework. Run `npm run bench:plan` from the repository root to time edits to a synthetic floor with 196 internal partitions, four exterior walls and 197 named rooms. Its 50 ms p95 budget includes room-identity validation for the editing command. Rendering and pointer-to-presentation latency require separate browser traces.
