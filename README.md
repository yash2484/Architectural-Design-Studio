# Architectural Design Studio

A desktop browser studio for planning a home. Start with household requirements, compare editable layouts, move walls, check furniture fit and explore the result in 3D.

The design is approved and the workspace is scaffolded. The editor is still to be built. Open the [partition study](design/study.html) locally to try the design concept.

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

Run `npm pkg get name --workspaces` from the repository root. It should list five private workspaces. The manifests currently have no external dependencies. The [decision brief](design/DECISION-BRIEF.md) describes how to reproduce the design experiments.

See [project scope](PROJECT.md), [product goals](PRODUCT.md), [domain terminology](CONTEXT.md) and [current progress](PROGRESS.md).
