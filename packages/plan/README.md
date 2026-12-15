# Single-level plan engine

The engine supports orthogonal runs and unfinished walls. It rejects diagonal runs, unsupported holes and collapsed faces. Coordinates are limited to ±1,000,000 mm and the compressed grid is capped at 4,194,304 cells. A closed courtyard counts as an enclosed room until the model gains explicit outdoor spaces.

For a rectangular grid with every run spanning the envelope, adjacent rows and columns give the finished faces directly. Other shapes use directed edge walks and subtract wall bodies on a grid of exact boundary coordinates. A test adds an isolated wall to the same house and compares both algorithms.

`Plan` is the input document. Store dimensions in integer millimetres. The origin is arbitrary, X increases to the right, and Y increases downwards. The DXF adapter reverses Y only at the drawing boundary. Each wall has a directed centerline. When replacing a host, both endpoints must move by the same vector to carry an untouched opening. For a reversal, resize or rotation, delete the opening and explicitly recreate it on the intended host with the new offset.

Call `analyze(plan)` when loading a document. It returns junctions, atomic segments, enclosed faces, cutouts and visible wall rectangles. Derived measurements can include half millimetres for odd wall thicknesses. A window or door removes a section of visible wall but leaves its centerline connected for room detection. Net area excludes wall bands and thresholds. Gross area follows the exterior faces.

Call `applyEdit(plan, edit, expectedRevision)` to get a new revision. A positive move pushes a vertical wall right or a horizontal wall down. Perpendicular wall ends follow their host. Opening offsets stay relative to the directed start. Explicit locks protect wall geometry, opening positions or room outlines. Validation failures throw and leave the previous document intact.

Use `applyProposal(plan, edits, expectedRevision)` for an atomic group of edits. Only a direct edit can toggle a lock. A split keeps the name on the side containing the anchor. Other faces can stay unnamed. To merge two named rooms, unassign one identity and remove the partition in the same proposal. Moving a boundary onto an anchor requires resolving that anchor first.

When an edit divides a retained room's floor between enclosures, the old room must contribute more finished floor to its anchored enclosure than any single other prior space. Released rooms still count as sources. A pure merge keeps the remaining name. Separate accepted edits form separate revisions and are validated independently.

For a delete-and-create proposal the engine compares the enclosing centerlines before and after the edit. It looks outward from each retained anchor in four directions, checking both sides of a vertex. Only edges separating distinct faces count. If the nearest boundary disappears and a new nearest boundary appears on the opposite side, the replacement is ambiguous. A distant edit cannot cancel the change. A split and merge that produce the same geometry as a crossing also require explicit reassignment: unassign the room and assign its intended anchor in the proposal.

If every enclosing centerline translates by the same vector, the engine checks the path of those boundaries past the stationary anchors instead. Renaming, reversing or subdividing runs does not change that geometry. Opening remaps still depend on the directed host.

When a perpendicular edit moves a host's directed start, its openings travel with that start. The engine rejects a move that carries an opening through a stationary junction, even if its final position is clear. Rebuilding a host with equal endpoint displacements also requires a remap if the opening slides past a surviving perpendicular run or a junction rebuilt at the same position. A rigid translation of all directed walls preserves their relative positions. To keep an opening at its world position, delete it, move the wall and recreate the opening with the corrected offset in one proposal.

The [Willow House example](../../fixtures/willow.ts) demonstrates the conversion from measured geometry to a furnished plan and CAD linework. Run `npm run bench:plan` from the repository root to time edits to a synthetic floor with 196 internal partitions, four exterior walls and 197 named rooms. Both direct moves and delete-and-create replacements must meet the 50 ms p95 budget including room-identity validation. Rendering and pointer-to-presentation latency require separate browser traces.
