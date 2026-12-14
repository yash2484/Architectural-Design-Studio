# Architectural Design Studio

A desktop browser studio for planning a home. Start with household requirements, compare editable layouts, move walls, check furniture fit and explore the result in 3D.

The first runnable example covers two furnished bedrooms. Move the shared partition to see how clear areas change and where the bed or door needs more space. Full drawing tools and 3D are planned.

## Run the bedroom study

Use Node.js 24.22.3 and npm from the repository root.

```sh
npm ci
npm run dev
```

Open the local URL printed by the dev server. Use the slider or arrow keys. At +300 mm the wall overlaps the second bed by 50 mm. At −200 mm the door falls 50 mm short of the study's side clearance. Restore original returns the rooms to 12.92 and 13.94 m². Changes are temporary.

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
