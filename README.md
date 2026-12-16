# Architectural Design Studio

A desktop browser studio for planning a home. Start with household requirements, compare editable layouts, move walls, check furniture fit and explore the result in 3D.

Willow House is a furnished single-level example with one editable bedroom partition. Drag the green wall or enter a signed offset. Switch to the CAD drawing to inspect the same geometry as linework. Full drawing tools and 3D are planned.

The [plan engine](packages/plan/README.md) derives room outlines and net and gross areas from connected walls. Run `npm run bench:plan` to measure a 200-wall edit locally.

## Run Willow House

Use Node.js 24.22.3 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the local URL printed by the dev server. Use the slider or arrow keys. At +300 mm the wall overlaps the second bed by 50 mm. At −200 mm the door falls 50 mm short of the study's side clearance. Restore original returns the rooms to 12.92 and 13.94 m². Changes are temporary.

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

Run `npm run check` for lint, strict type checking, tests and a production build. Use `npm test` for just the tests. The [decision brief](design/DECISION-BRIEF.md) describes how to reproduce the earlier design experiments.

See [project scope](PROJECT.md), [product goals](PRODUCT.md), [domain terminology](CONTEXT.md) and [current progress](PROGRESS.md).
