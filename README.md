# Architectural Design Studio

A desktop browser studio for planning a home. Start with household requirements, compare editable layouts, move walls, check furniture fit and explore the result in 3D.

Open **[Workspace](studio/workspace.html)** at `/workspace.html` on the dev server. Start with Willow House. **New plan** adds an alternative beside it: a blank single-level plan, another Willow House or the five-bedroom Banyan Apartment. The older single-wall and DXF studies remain available separately.

The [plan engine](packages/plan/README.md) derives room outlines and net and gross areas from connected walls. Run `npm run bench:plan` to measure a 200-wall edit locally.

## Run Willow House

Use Node.js 24.22.3 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the local URL printed by the dev server. Use the slider or arrow keys. At +300 mm the wall overlaps the second bed by 50 mm. At −200 mm the door falls 50 mm short of the study's side clearance. Restore original returns the rooms to 12.92 and 13.94 m². Changes are temporary.

## Edit a plan

Open `/workspace.html` and duplicate Willow House to try an alternative. Select an element on the plan or in Properties. Click a blue measurement to edit its value. Use **Apply change** or press Enter in a text field to keep the preview. Escape cancels it.

- **Walls.** Select the partition between the bedrooms. Keep the top fixed and change its length from 3550 to 3350 mm. Check the dashed outlines and floor areas before applying. The length runs between centerline endpoints. To move a wall or opening, drag it or use the arrow keys on the drawing for 10 mm steps (Shift for 100 mm).
- **Rooms.** Select a named rectangular room to edit its name, clear width or depth. Choose which side stays fixed. Clear sizes run between finished faces and may include a half millimetre. Walls move in whole millimetres. For irregular rooms, edit the walls directly.
- **Openings.** Choose Window, Door or Passage and click a solid section of wall. Measure the offset from the end shown in Properties to the first jamb. For doors, choose the hinge and opening direction. Inspect the same preview in **3D view**. Drag to orbit and scroll to zoom. Heights are fixed. Check door swings against walls and modeled furniture footprints. The narrow-door warning below 700 mm is a design advisory. Concept designs require professional review.
- **Drawing.** Choose Wall and click two points. Watch the guide for endpoints, wall axes, alignments and the 50 mm grid. Hold Alt to release snapping. Scroll to zoom around the pointer or hold Space over the drawing and drag to pan. Use Room to name an enclosed space. Release a name before merging named rooms. Remove hosted openings before deleting their wall.
- **Furniture.** Choose **Furnish** in the tool rail to open the furniture panel in the place of Properties. It offers 34 objects in six groups: Sleeping, Living, Dining, Kitchen, Bath and Work. Search by name, group or another common word, such as couch. Choose an object, click inside an enclosed room and apply it. Its dimensions and warnings appear below the list, so you can choose the next object straight away. In the 3D view, choosing an object returns you to Plan to place it. Drag the selected item, use the arrow keys for 10 mm steps (Shift for 100 mm), press R or choose Rotate 90°, and edit its dimensions in the sidebar. Overlap with walls, other furniture or door swings is shown as feedback and remains editable; it is not a plan-validation failure. Apply, Escape, undo/redo and JSON backup include furniture changes.

For keyboard placement, type in the search field and press Enter to pick the object named below it, or press the down arrow and move through the list with the arrow keys. Then use the arrows to choose a room and press Enter to preview. Nudge the preview with the arrows and press Enter to apply it. Press F on the drawing to return to the search field, and Escape to cancel a preview or close the panel. Width and depth follow the drawing axes. A quarter turn or resize keeps the centre fixed. The 3D view shows a simple model of each object at the size in the plan. In new Willow projects every piece of furniture is a real object. Older projects keep their nightstands, chairs, stools and kitchen details as fixed illustrations, which stay in place when you move furniture and do not count toward fit warnings. **Furniture reference** hides them.

- **Editing in 3D.** With Select, click a wall, opening, room or object to select it. Drag the selected furniture to move it, or drag anywhere else to orbit. The arrows move selected furniture, R rotates it and Delete removes it. **Duplicate**, or Ctrl+D (Cmd+D on a Mac), places a copy beside the original in either view. Apply or cancel the preview as in Plan. Walls and openings are dragged in Plan; in 3D, edit their numbers in Properties.

- **Finishes.** Select a room to choose its floor and walls, or an object to choose its fabric, wood or worktop. The swatches are in Properties, in Plan and in 3D. A click saves at once and is one step for Undo. With the keyboard, press Tab to reach a group and use the arrows to choose. Apply or cancel a changed dimension first. In 3D, click the room or object, or choose it from the list in Properties. A space needs a name before it can keep a finish.

The browser saves each alternative and its undo/redo history at this origin. Use **Files** to download a JSON backup or import alternatives as copies. If another tab saves first, download your work before reloading. If a save fails or the stored project cannot be opened, a notice above Properties explains what happened and what you can do. A backup too large to import again leaves out the oldest undo steps and tells you.

For browser checks, install Chromium once with `npx playwright install chromium`, then run `npm run build` and `npm run journeys`. CI runs the same checks on the production build. To check a running dev server instead, use `node benchmarks/workspace.cjs http://127.0.0.1:5199` with your dev URL. Both commands run the [editing checks](benchmarks/editing.cjs), [furniture journey](benchmarks/furniture.cjs), [finishes journey](benchmarks/finishes.cjs), [workspace journey](benchmarks/workspace.cjs) and [recovery checks](benchmarks/recovery.cjs) in separate browsers. The first three run at 1280 × 800 and 1440 × 900. Set `SHOTS` to an existing directory for screenshots. See [renderer replay](design/RENDERER-REPLAY.md) for the synthetic comparison.

## Try the Phase 2.1 prototype

Click **Open editor prototype** below the drawing or open `/editor.html`. In Willow House, drag the blue wall to +300 mm, type `200` in the offset field and press Escape. The preview should go from a 50 mm bed overlap to a 50 mm gap and back to the starting plan. Click **Select wall (V)** to focus the wall, then use the arrow keys (10 mm), Shift + arrow (1 mm), Home or End. Apply records an offset for this session. History lets you preview it again. Reloading clears the session.

Switch to Studio Office from the project menu to try the same divider control with two desk groups. The catalog and design suggestion are examples. The prototype edits one wall per example, uses the plan engine for geometry and performs fixture-specific clearance checks. It does not save project files. The separate DXF study uses its own original plan and offsets.

## Exchange 2D drawings

**Export DXF** downloads the current plan at 1:1 in millimetres. All four layers are included even when hidden in the preview. Walls are outlines, openings show glazing and door leaves, furniture uses bounding rectangles, and dimensions are guide lines. Labels, native CAD dimension objects, materials and edit history are omitted. Some R12 readers may ignore unit metadata. Verify the 11,200 mm inside span and a 900 mm bedroom door before using the drawing.

**Import DXF** opens a separate read-only reference in the browser. Choose an ASCII DXF up to 4 MiB with at most 128 visible line layers. Only LINE entities appear, projected onto the XY plane. The preview reports skipped entities, including blocks, polylines, arcs and text. Choose units explicitly if the file has no usable scale. Return to Willow House to resume the original edit. DWG and conversion into editable walls are future work.

## Repository map

| Path | Responsibility |
| --- | --- |
| [studio/](studio/) | Browser tools, 2D and 3D views, project storage and export |
| [server/](server/) | Optional natural-language interpretation service |
| [packages/plan/](packages/plan/) | Spatial model and validated edits |
| [packages/document/](packages/document/) | Project format, history and migrations |
| [packages/layout/](packages/layout/) | Candidate generation and ranking |
| [assets/](assets/) | Catalog files and licensing records |
| [fixtures/](fixtures/) | Shared example plans and geometry cases |
| [eval/](eval/) | Evaluation cases for generation and language interpretation |
| [tests/](tests/) | Cross-package and browser journeys |
| [design/](design/) | Decision brief, visual studies and disposable experiments |

## Check the workspace

Run `npm run check` for lint, strict type checking, tests and a production build. Use `npm test` for just the tests. The speed limits run last and on their own (`npm run test:timing`), so close other heavy programs if one fails. The [decision brief](design/DECISION-BRIEF.md) describes how to reproduce the earlier design experiments.

See [project scope](PROJECT.md), [product goals](PRODUCT.md), [domain terminology](CONTEXT.md) and [current progress](PROGRESS.md).
