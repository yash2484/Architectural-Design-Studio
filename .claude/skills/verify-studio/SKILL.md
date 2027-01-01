---
name: verify-studio
description: Drives the built Architectural Design Studio in a real browser and returns pass or fail. Use before calling a studio feature finished, before asking for a review, and after merging parallel work.
---

# Verify the studio

## Run it

1. `npm ci` in a new worktree, and once per machine `npx playwright install chromium`.
2. `npm run check`. It must pass first, and it makes the build that the journeys use.
3. `npm run journeys -- <group>` for the area you changed, then all of them before a review. They serve the build on their own port and stop it again.

| Changed | Group |
| --- | --- |
| Plan drawing, saving, first screen, messages, finishes, header | `in-plan` |
| Switches and sockets | `in-plan`, which includes the part `sockets`, and `in-walk` for the evening |
| Units, the printed sheet, picture and DXF | `in-plan`, which includes the part `units` |
| Two plans next to each other | `in-plan`, which includes the part `compare`, and `in-3d` for the part `compare3d` |
| 3D scene, editing in 3D, models | `in-3d` |
| Walk, small plan, touch | `in-walk` |
| A house or an apartment, its building and the street | `in-walk`, which includes the part `apartment`, and `in-3d`. `npm run bench:street` measures the speed on a real graphics card, on a quiet computer |
| Suggested layouts | `in-plan`, and `npm run eval:layouts` if the script exists |
| `packages/plan` or `packages/document` | all three |

`benchmarks/workspace.cjs` lists the parts of each group. One part can run alone, such as `npm run journeys -- recovery`.

A new feature needs a journey of its own in `benchmarks/`, added to a group there. Break the feature once and see the journey fail.

## Run nothing heavy beside it

The checks measure speed, and this laptop is slower when agents work in parallel. A timeout or a missed speed limit under load says nothing. Run the group again alone. If it fails alone, it is a fault. Never raise a limit or a timeout to pass.

## Look for what the journeys miss

Each of these blocked an earlier pull request after its own checks had passed:

- **Odd homes.** Small rooms, L shapes, a hall with two rooms, a door in a corner. Willow and Banyan were fine while 143 of 648 small homes let a walk start outside. If a rule must hold for every plan, generate plans and check the rule.
- **Saved work.** Two tabs with the same revision, cleared site data, a project from an older version, Undo after a reload, skipping the first screen and then choosing a home.
- **Plain http.** On a phone at `http://192.168…` the browser has no `crypto.randomUUID` and no other feature that needs https.
- **An open change.** Start a walk, switch the view or rename while a change waits to be applied.
- **Neighbours of an edit.** After moving a wall, look at the walls, openings and furniture that should not have moved.
- **Phone.** 390 px wide, pinch with one finger leaving first, and the main button in sight in a low window.
- **Speed after merging.** Drag a wall in Banyan with everything combined.

After a failed review, search for the same fault in other rooms, views and sizes before asking for the next one. Most second reviews failed on a neighbour of the first finding.

## Look at it by hand

`npm run dev` prints the address, usually http://localhost:5173. The app is at `/`. Take screenshots at 1280 × 800 and 390 × 844, and look at them.

## Report

Record the revision, the commands and results, what you tried by hand and what you did not check in `PROGRESS.md`. This is the author's evidence. The phase gate needs a reviewer who did not write the change.
