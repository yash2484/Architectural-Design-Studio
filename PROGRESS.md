# Project progress

**Now:** The building and the street around an apartment are in PR 21, which is not live. The stair tower is left out since 2027-01-02, and a third independent review looks at that change. Compare is live since PR 20 was merged on 2027-01-02.
**Next:** Merge PR 21 after Yash's yes. Then changes in words, and walls from a floor plan picture.
**Waiting on you:** A yes to merge PR 21 when its review has passed. Which kind of house the garden home should become, from ten references. Who the studio is for first, a limit for the AI trials, and what the friends reported.

## 2027-01-02 — The apartment and its street in the app

Yash approved the street of the second trial for the app, for any flat, and asked for a speed check first. The speed fixes that were discussed are not built.

**Built:**

- A plan says whether it is a house or an apartment. The choice is under Properties, it is saved and it can be undone. Banyan is an apartment, and so is an older plan with the wall `neighbour`.
- The building follows the plan: its walls and windows, a landing with a railing at the front door, balconies at other outside doors, and stairs. `packages/plan/apartment.ts` works out where they go, and `walk.ts` stops people at the railing.
- In 3D the floors below the home show. In a walk there are two floors above as well, and the street in six pictures for the day and six for the evening. They load when a walk needs them, and a plain sky shows until then or if they fail.
- `design/street` has the scripts and the sources of the pictures.

**Checks by the author,** on this laptop in Chromium 145: `npm run check` passed with 821 unit tests and the 6 speed limits, and so did the journey groups `in-walk`, `in-3d` and `in-plan`, one after another. The new part `apartment` runs at 1280 and 390 px. While it was written it found that the choice did nothing in an open 3D view, which is fixed. `tests/apartment.test.ts` checks the building around Banyan, Willow, two suggested layouts and the homes it generates, for instance that nothing stands in front of a window.

**Speed,** with `npm run bench:street`: Banyan as a house and as an apartment in one build, 1504 × 900 at a pixel ratio of 1.5, Intel Iris Xe, plugged in, Chromium without a window. The processor was 17 to 18% busy before the start. Each range is over four runs, or two where the table says so.

| | House | Apartment |
| --- | --- | --- |
| Between pictures while turning, half of them | 16.6 to 16.7 ms | 16.5 to 16.7 ms |
| Between pictures while turning, 95% | 17.5 to 18.4 ms | 17.6 to 20.2 ms |
| One picture when the script waits for the graphics card, half of them | 7.3 to 16.1 ms | 9.2 to 16.5 ms |
| Longest freeze at the first evening | 62 to 144 ms | 651 to 875 ms |
| Longest freeze at later evenings | 25 to 35 ms | 31 to 47 ms |
| Longest freeze at the start of the first walk, two runs | 1493 to 2432 ms | 1826 to 2304 ms |
| From Walk until the street shows | | 2.1 to 3.8 s |
| The same at 10 Mbit/s, two runs | | 4.4 to 4.7 s |
| Pictures of the street on the graphics card, calculated | 0 MB | 134 MB for the day, 268 MB with the evening |

The freeze at the start of a walk does not come from the street, because a house has it too.

**Independent review of `5670a5b`: FAIL.** A non-author Opus 5.6 reviewer ran the checks and three journeys, 397 homes it generated and 15 odd ones in the app. The choice, houses as before and the looks passed. Its blocking findings, and what was done:

- People walked through the railings of two balconies that touched. Decks that meet are one floor now, without a railing between them.
- With two outside doors close together, the second one opened half onto nothing. Each door gets its whole balcony, and what two doors need is shared.
- The stairs could fill a recess right up to a window, which then showed only bricks. They keep 2.5 m away, as the stair tower did already.
- When a picture of the bricks did not arrive, the walls stayed black until a reload. They have a plain colour until it is there, and the next walk asks again.

The tests had missed this, because every room in them had one size and no opening was near a corner. Both vary now, and seven of the 13 tests fail on the reviewed code. They also passed once on 3,000 homes instead of 300. The journey `apartment` covers the black walls and fails on the reviewed code.

**Second review, of `012ed5c`: PASS,** by the same reviewer, without blocking findings. In 594 homes it generated, no door was half covered, every open side of a deck had a railing and no stairs stood within 2.5 m in front of an opening. Banyan and Willow as apartments gave the same pictures as before the fixes. Its remarks are left as they are: joined balconies in tight recesses can have pieces of 5 to 40 cm (40 of 594 homes), and 10 of 594 homes lost the door to the stairs, because the stairs found no place that is far enough from the windows.

**Yash tried it** on 2027-01-02. The building and the street are all right for now. In Willow the stair tower looked odd in 3D, and from three pictures Yash chose to leave it out. The landing ends in a railing now, and the building is as large as the home. Banyan keeps its stairs, because they fill a free corner. Stairs, lifts, a shared corridor and buildings with several homes come with item 14 of `PROJECT.md`. The freezes at the first walk and the first evening stay for now, and will be looked at again when more has been added.

**Checks without the tower,** by the author on 2027-01-02: `npm run check` passed with 826 unit tests and the 6 speed limits, and so did the journey groups `in-walk`, `in-3d` and `in-plan`. The test for the end of the landing fails on the code with the tower. 33 of the 302 homes in the tests still have a filled corner, and the test for their windows fails when the rule behind it is switched off.

**Third review, of `2046e4b`: PASS,** by an Opus 5.6 reviewer that did not write the change, without blocking findings. In 1,492 homes only the tower and what touched it differed from before. Banyan's building is equal. In the app nobody got past either end of the landing of Willow, with the front door on each of its four sides. All 9 GitHub checks passed on the same revision.

It remarked that Willow's landing had a pillar at one end only, which the tower had hidden. The pillars now stand at both ends and evenly between them, and a test checks it. Two comments and a sentence in the README of the plan package were corrected as well.

**Review of that change, `8b41c30`: FAIL.** The even spacing put a pillar right in front of Willow's front door. The author had looked at the railing and not out of the door. Before, a pillar stood in front of the front door on 127 of the reviewer's 677 landings as well, and with the even spacing on 254. A pillar that would stand in front of a door to the landing now moves beside it, or is left out if there is no place. A new test looks out of every such door, and fails on Willow without the change. Banyan keeps the same pieces in the same places. `npm run check` passed with 827 unit tests and the 6 speed limits, and so did the journey groups `in-walk` and `in-3d`.

GitHub then failed the part `sockets` once. The panel is called Switchboard already while one chooses a place for it, so the journey read the list of lamps before the board stood. With a tap that comes 1.5 seconds late the old step fails at the same line, and the corrected one, which waits for the list, passes. The app did not change for this.

**Left as they are:** The trim of the front door is dark in the evening, like a door frame. Cladding at an inner corner can cover up to 15 cm of a window that is that close to it. If parts of a home connect only over the ground outside, one cannot walk between them in an apartment, but the list of rooms still goes there.

**Not checked:** phones, Safari, Firefox, a weaker laptop, the laptop on battery, and whether the steps in `design/street` work for somebody else. Compare does not show the building in 3D.

## 2027-01-02 — Outside, second trial

Yash found that the flat floated, that the garden house looked bad, and asked for a much better street. This is a trial outside the repository, in `C:\dev\outside-trial`. Nothing in the app changed.

- **The flat's building:** three floors below and two above with the same windows, a landing with a railing and lamps at the front door, and the floors below in 3D. It is made for the Banyan plan only and does not follow edits.
- **The street:** made in Blender 5.2 and shipped as twelve pictures, 2.7 MB for day and evening together. Trees, lamps, shrubs and skies are from Poly Haven (CC0). Haze and glow are added to the finished pictures; it is not true volumetric light.
- **Frame time in a walk,** three runs each at 1440 × 900 on this laptop, evening, living room: half of the frames took at most 6 to 11 ms as now and 6 to 13 ms with the street. The slowest 5% began at 8 to 13 ms as now and at 16 ms with the street.
- **Not checked:** phones, Safari, Firefox, and the memory that the pictures take.
- **Houses:** ten references with their authors and licences were shown. No exterior is built until Yash chooses.

## 2027-01-01 — Two plans side by side

Yash approved the laptop mockup, scene 1 of `design/mockups/two-versions-and-words.html`. On 2027-01-02 he chose the place of its button: **Compare** in the header, and **New plan** in the menu beside the plan's name. After that change `npm run check` (813 unit tests, 6 speed limits) and `npm run journeys` for `in-plan`, `in-3d` and `in-walk` passed on this laptop.

**Built:**

- Two plans of one project in two panes, in Plan and in 3D, with one scale and one camera for both. **Work on this one** opens a plan in the editor.
- Floor area per room with the difference, and a numbered list of what is different. Dashed graphite marks where something was and cobalt where it is. In 3D a chosen line is outlined in both homes instead.
- `packages/compare` works out the differences and knows nothing of the browser. It also decides whether two plans are one home that was changed. For two different homes there is no list, and rooms are only matched by a name or purpose that exists once in both.
- 3D uses one graphics context for both homes, and they share their surfaces. Leaving 3D or Compare gives everything back.

**Checks by the author,** on this laptop in Chromium 145:

- `npm run check` passed: 813 unit tests, the 6 speed limits, lint, types and build.
- All 24 journey parts passed on the final code, one after another. They ran with `node benchmarks/workspace.cjs` against a server on port 5600, because port 5400, which `npm run journeys` uses, was reserved for Yash. `npm run journeys` itself was not run.
- The new parts are `compare` and `compare3d`. With a camera that moves only one pane, both fail. At first `compare3d` passed with that fault, because the walls in the way go down in both homes. It now also turns two equal plans and compares their pictures.
- One unit test, for furniture faces in the scene, took 15 minutes in one full run while the laptop was slow, and 17 seconds alone. The code before this branch also took 17 seconds.

**Run again by the orchestrator** on `be55fe9`: `npm run check` passed with 813 unit tests and the 6 speed limits, and `npm run journeys` passed for `in-plan`, `in-3d` and `in-walk` on port 5400 and up. This is not the independent review.

**3D against the normal view,** at 1440 × 900 on Intel Iris Xe, Willow beside a changed Willow:

| | One home | Two homes |
| --- | --- | --- |
| Time between frames, p50 and p95 | 16.7 and 16.8 ms | 16.7 and 16.7 ms |
| Frame when the script waits for the graphics card, p50 and p95 | 10.2 and 15.6 ms | 16.1 and 23.3 ms |
| Textures and buffers | 31.5 and 2.3 MB | 36.4 and 4.5 MB |

On the same laptop under load, the pair took up to 33.3 ms between frames at p95. If 3D was open in the editor, its memory stays in use beside that of the pair. Opening and closing Compare 40 times left nothing behind on the graphics card.

**Independent review of `0fadb61`: FAIL.** A non-author Opus 5.6 reviewer ran all checks and journeys, 1,943 single edits and about 18,200 combined ones, and drove the build from 360 to 1920 px. Six of seven criteria passed. Its findings, and what was done:

1. *Blocking.* A second click on **Compare** while its code was loading opened two windows on top of each other, and Compare opened over a **New plan** window. Now it opens once, and never over another window.
2. After **Work on this one** in 3D, for somebody who came from Plan, the keyboard focus was on nothing. Now it is on the 3D view.
3. An unused type is gone, and the rule for an earlier Willow is in one place.

The `compare` journey covers the first and `compare3d` the second. On the reviewed build, `compare` fails.

**Third run, on `d0af6f6`: PASS,** by the reviewer of the run below, without blocking findings. The new step passed 34 of 34 times, also slowed down to a twentieth, and failed 4 of 4 times on a build with the fault. One remark is left as it is: a menu that is opened while Compare still loads closes when Compare opens.

**Second review, of `f4084d9`: no verdict.** It ended when the laptop went to sleep. Before that, the reviewer saw the new step in `compare` fail with the page slowed fourfold, and once without that. The step held the code back for half a second and expected another window to be open by then. The code now waits for that window. The step passes at normal speed and slowed fourfold, and it fails on a build without the fix for two windows. The app itself did not change.

**Known limits:** A number can lie over the name or area of a room when a change is in the middle of it. In 3D there are no numbers in the picture. A long list starts without marks. Some furniture of a heavily edited home can be listed as removed and new instead of moved.

**Not checked:** Safari, Firefox, a real phone, a screen reader, and a review by someone who did not write it.

## 2027-01-01 — PR 19 is live

PR 19 was merged as `4c9de91` after Yash's yes. All 8 checks had passed on its last commit. The live site serves the same 14 files as a local build of `main`. The sockets and saving journeys and the walk's chapter for switches passed against the live site in Chromium 145. GitHub's own run on `main` had not finished when this was written. Safari, Firefox, real phones and a screen reader were not tested.

## 2026-12-31 — Switches and sockets

Yash chose the view of the wall below the plan (option A) and plates as in India. The other three decisions of the [design note](design/SOCKETS.md) are taken too.

**Built:**

- Four objects: air conditioner, ceiling fan, TV and water heater, in Plan and in 3D.
- **Sockets** in Plan. It suggests plates for the furniture of a whole home, shows the wall of a plate straight on, and warns when furniture hides a socket or a machine has none.
- Plates on the walls in 3D. In a walk, a click on a switch turns its lamps or fan off and on, and the key L does so for the lamps of the room. The plan does not store this.
- Numbered pages for the electrician in Export, and a layer ELECTRICAL in the DXF.

**Checks by the author,** on this laptop in Chromium 145:

- `npm run check` passed: 770 unit tests, the 6 speed limits, lint, types and build. After that, two messages in the walk were corrected. The unit tests, the speed limits and the two walk journeys they touch passed again.
- Every journey group passed. The new part `sockets` covers the tool at 1280 and 390 px, and the walk has a new chapter for switches. `sockets` fails on a build without the drag on the wall and on one without the warning mark.
- 3,594 homes made from Willow with random changes got 89,680 suggested plates. None was hidden or off its wall. In 430 of those homes, 1,204 wall moves afterwards lost no plate.
- A project saved by the live version opened, and Undo went back through a suggestion after a reload. A second tab was told about a conflict. Plain http and a backup with 66 plates worked.
- Dragging walls in Banyan without plates took the same time as on `main`, measured in turns. The laptop ran at 1.5 of its 2.7 GHz, so wall `hall-east` was over 50 ms at the 95th percentile on both: 70 to 81 ms here and 69 to 70 ms on `main`. With 66 plates it took 73 ms. Dragging a plate took 51 ms on the plan and 67 ms on the wall.

**Known limits:** On A4 in feet, the pages of Banyan are crowded. A lamp plugged into a socket has no switch, so it stays on. While building, one long scripted sweep of the mouse over a walk ended with "Target crashed". The time limit of a script gives the same message when it closes the browser, which is the likely cause but not proven for that run.

**Independent review of `d3b8c16`: FAIL.** A non-author Opus 5.6 reviewer ran the tests, three journeys and 1,066 random homes, and drove the build at two sizes. Its findings, and what was done:

1. *Blocking.* **Suggest again** brought a second plate for one that somebody had changed. With all 28 plates of Willow raised by 50 mm it made 45. Now the suggestion is first worked out as if the user had no plates. Each of theirs then stands for the one it is most like, and only the rest is placed. In random homes with some or all plates changed, 635 of 730 homes got too many before. Now 3 of 596 do, where the script had moved a plate through a wall into the next room, so the old room needs one again.
2. *Blocking.* The key L left lamps off and said they were on, when two switches share a lamp. It now sets the lamps of the room together.
3. The style of the tool changed the checkboxes in Export, and, found while fixing it, the button **More layouts**. All its styles now stay inside its panel. Every element in both dialogs has the same style as on `main` at 1280 and 390 px.
4. A backup with a damaged list of plates was refused with a technical message. It now says what is wrong.
5. In 9 of 770 random homes a switchboard was behind an open door. Now in none of 1,012.

Two more faults turned up while fixing these. A plate on the other side of a thin wall counted for a bed or counter on this side. And where no socket could reach a cooktop, three useless ones were placed. Both have tests or are covered by the random homes.

**Checks after the fixes:** `npm run check` passed with 778 unit tests and the 6 speed limits, and so did every journey group. Two recovery checks timed out while the plan and 3D groups ran at the same time. The plan group passed alone. `sockets` now changes a plate and suggests again, and the walk uses L on two switches that share a lamp. The reviewer saw these fixes in `003e2dd`, below.

**Second look at `003e2dd`: FAIL,** by the same reviewer. The five points above are fixed: no plate was doubled for a changed one in its original steps, and 10,164 random homes had no switchboard behind an open door. One fault was new and blocking. After L, the label beside a resting pointer still said that the lamp was on. It follows now, and the walk journey checks it and fails without the fix. A plate beside a bed that had lost its socket and USB still got a second one beside it. That is fixed for the plates beside beds, over counters and at sofas, desks and basins, with a test. A switchboard that lost a switch still brings one for the lamps that have none. The author's own sweep then found that a changed socket over a counter took the fridge its own one, because its cable reached. Each machine now keeps its own socket. In a new run, 9 of 1,080 random homes gained a plate, and no lamp lost its switch. After that, `npm run check` with 782 unit tests and the 6 speed limits passed, and so did the walk and 3D journeys. The plan group failed twice and then passed: one to three recovery checks ran into their 15 seconds. Recovery alone passed three times, and under the same load it took 31 to 34 s here and 32 to 37 s on `main`. In the run that failed while it was measured, the processor ran at 53 to 60% of its speed, and at up to 78% in the one that passed. So the slow laptop is the likely cause. No limit was changed.

**Third look at `69d7941`: PASS,** by the same reviewer, for the change since `003e2dd`. The label and the message agreed after every press of L. Stripping all bedside plates and suggesting again left 28 plates in Willow and 66 in Banyan. In about 3,480 random cases no machine or fixed lamp went without what an empty plan would have given it. One remark is open: a switch for a bedside lamp that somebody places near the bed by hand counts as the whole bedside plate, so that side gets no socket.

**CI:** all checks passed on `69d7941`. On the next commit, which changed only these notes, GitHub stopped the walk group at its 20 minutes. It had taken 11 minutes on `main` and 12 to 18 on this branch, because the chapter for switches runs beside the other walks. The two halves now have a machine each. No limit was raised.

**Not checked:** the usual heights by an electrician, Safari, Firefox, a real phone, a printer, a screen reader and AutoCAD.

## 2026-12-30 — PR 18 is live

PR 18 was merged as `b677a59` after Yash's yes. GitHub's checks passed on `main`. The live site serves the same files as a local build of that commit. The top bar, saving, tracing, 3D (Willow House) and Walk journeys passed against the live site in Chromium 145. The first 3D and Walk runs stopped because the laptop could not look up the site's address; both passed when run again. The live site was not tested in Safari, Firefox, on a real phone or with a screen reader.

## 2026-12-30 — The top bar

Yash chose option B of the mockup. Plan, 3D and Walk stay in the middle of the window for every plan name. Undo and Redo are arrows that show their name and keys on hover and focus, until they are pressed. **Files** holds Import floor plan, Open Studio backup, Download project and Recover saved copies. Export stays beside it, also on a phone, where the bar now has two rows instead of three. At 900 px and below, Help and the start screen are only in the menu of the plan.

The README had old instructions and four old pictures. Both are renewed, and it links to the live site.

**Checks by the author:** `npm run check` passed. Every journey group passed in Chromium 145 on this laptop. The new `header` journey measures the switch at 16 widths and fails on the old layout, which was 13 px off. The first run found that the label of Undo stayed over the drawing after a click. That is fixed in the app.

**Independent review of b459422: PASS,** no blocking findings. A non-author Opus 5.6 reviewer drove the build at seven widths with and without touch, and ran the header, trace, recovery and phone journeys. Three remarks are fixed since: the label came back only on a second hover after the last Undo by keyboard, and the journey did not check the place of the Files menu or when Help shows. The reviewer has not seen these fixes.

**CI:** the Walk job failed on 47bc566, f055592 and ccb234b at the same step, walking in from outside, and passed on 236853c. A picture covers at most 0.5 s of walking, so the way in takes 8 to 11 pictures. Software drawing took 1.7 s for each on this laptop, 14 s in all, and GitHub is slower than that. On the Intel Iris Xe at 1440 × 900 the way in takes 2.5 s, with a 95th percentile of 17 ms per picture. So the step now waits up to 120 s instead of 30. It still has to end in the Entry. No speed limit changed.

**Not checked:** Safari, Firefox, real phones, a screen reader and browser zoom.

## 2026-12-30 — Easier editing

The second 3D run also failed comparing Banyan plans. Delaying Shift+Arrow by 1100 ms reproduced a one-Undo mismatch locally: the first 10 mm movement remained after the one-second grouping window elapsed. The journey now checks each real key separately and sends a rapid sequence in one browser task to check grouping. The delayed reproduction, `npm run check` and `npm run journeys -- in-3d` passed. No product code or timeout changed.

Independent gate: PASS on `47bc566` against `a9b14ec`. A non-author Astra reviewer ran all Chromium journeys and 103 focused tests. Two adjoining rooms shared a wall and survived reload. Undo and redo worked, Escape kept walls, and a rejected door conflict left history intact. The open finishes sheet left 352 px of drawing at 390 × 844. Import, placement and Walk passed. The reviewer did not rerun timing, lint, types or build. This supersedes the pending gate below.

CI: the first 3D job failed comparing a Banyan plan. Walk timed out waiting for Entry after walking in from outside, although the final diagnostic showed Entry. Both jobs were rerun on the same revision.

Integrated 0d7bfbe and b893461 over a9b14ec with the remaining saving journey and wall history fix. Direct edits save on completion. Escape keeps finished walls. Room draws shared rectangles. Furnish previews placement and snaps to walls. Build and Interiors group the tools, Colours opens finishes, and Undo and Redo sit beside the plan name. Blue dimensions edit in place. Phone properties share space with the drawing. Walk favours views into rooms and keeps furniture materials. No onboarding checklist yet.

Import opens a Studio backup or scales a PNG/JPEG for tracing. References are temporary, local to the open plan and excluded from backups. Drawn walls persist.

Author checks: `npm run check` passed lint, types, 675 tests, six timing checks and the build. `npm run journeys` passed all groups in Chromium 145.0.7632.6. Four recovery probes timed out with nine browsers but all 13 passed alone. Capping concurrent browsers at three let the entire suite pass with the original timeouts. Fixed a missed swatch after invalid input, a clipped phone message, snapping jitter and the view under a ceiling light. Inspected 1280 × 800 and 390 × 844 captures of Colours and checked inline replacement, Escape, Undo and Redo in both sizes. Real devices, Safari, Firefox and screen readers remain unchecked. Independent gate: INCONCLUSIVE pending review.

## 2026-12-29 — Ready for an address of its own

Yash agreed to Vercel for a free beta. Changes in words come later and may become a paid part.

**Changed:** The studio opens at `/`. `/workspace.html` still leads there, and saved projects stay, because the browser keeps them for the whole address. The earlier study moved to `/study.html`. `vercel.json` holds the build settings.

**The four remarks of the review are fixed:** `6699 mm` typed in feet mode moves a door by 1 mm. On a sheet with very many rooms, each number on the plan is in the list. A long Chinese name after a short word fills its line. The sheet sets its own digits, and a room number keeps clear of the walls.

**Loading a first visit** at 20 Mbps and 50 ms, 8 times each, with the built app on this laptop and nothing compressed: the first screen is there after 0.5 s, and after 1.2 s with a processor four times slower. Choosing 3D right away shows it 2.2 s after the start, or 4.8 s at most on the slower one. The limit is 5 s. A real server is farther away.

**Checked:** lint, types, 638 unit tests and all 17 journey parts pass on Yash's laptop. 288 sheets with difficult names are still without a fault.

**Independent review: PASS** for `2d8daf1`, by a reviewer that did not write the code (Opus 5.6, medium). Only this file changed after that commit. A project saved at the old address by the older version was still there with its undo steps. In 10,297 generated sheets with 2 to 130 rooms, no number lacked its line in the list, touched a wall or covered another text. It left two small remarks: on a sheet with very many small rooms, some rooms have neither a name nor a number, and a very long word in Latin letters is split across two lines.

**Not checked:** `vercel.json` on Vercel itself, because nothing has been published.

## 2026-12-29 — Second review of the sheet, feet and DXF: PASS

**Verdict: PASS** for `17bd71a`, by a second reviewer that did not write the code (Opus 5.6, medium). It checked the fixes and what they could have broken. Only this file changed after that commit.

**Evidence:** 638 unit tests, 6 speed limits, and the journeys `units`, `phone` and `1280` passed there. In 1,972 generated sheets with the real letters, no name or measurement left its margin, covered another or lay on a wall. The same script finds the earlier faults in `72c7ed6`. In 2,969 tries over every free length field in feet, no real change was swallowed.

**Small points,** none of which blocked the merge. They were fixed the same day, see above:

- In feet mode, `6699 mm` typed over 6700 mm counts as no change, because both read the same in feet.
- On a sheet with very many rooms, the list is cut and does not explain every number on the plan. This was so in 35 of 296 generated homes on A4.
- A name with one space and then many Chinese letters breaks at the space and can be shortened although there is room.
- The sheet inherits a setting for digits from the page. It has no effect in the built app, but the sheet should set it itself. In four generated sheets a room number touched a wall.

**Not checked:** Safari, Firefox, a Mac, a real phone, a real printer and AutoCAD.

## 2026-12-29 — First review of the sheet, feet and DXF: FAIL by one fault, and what was fixed

**Verdict: FAIL** for `72c7ed6`, by a reviewer that did not write the code (Opus 5.6, medium). The rest held up: 637 unit tests, 6 speed limits, 8 journey parts, 952 generated homes, 158 DXF files read with another program, and 630 fields retyped in feet without a change to the plan.

| Fault | Now |
| --- | --- |
| Names in Chinese or Japanese ran off the sheet, and names in capitals ran into walls. The sheet took every letter for equally wide | The browser measures each text with the letters it prints. A name without spaces goes on in a second line |
| The same length typed with other marks or spaces, such as `21'11 3/4”`, moved a door by 1 mm (not blocking) | It counts as no change |
| Two inexact sentences in the guide and in the plan for changes in words (not blocking) | Corrected |

**GitHub's tests also failed** on that version. Their letters are wider, so the hint below the plan of a tablet stuck out of the window by 1 px. Two lines fit there now.

**Checked after the fixes:** 288 sheets with difficult names, in Latin capitals, Chinese, Japanese, Hindi, Arabic and emoji, on 4 papers in both units. Measured in Chromium, no text leaves its margin, touches a wall or covers another. The new unit test and both new journey steps fail on the old code.

## 2026-12-29 — A printable sheet, feet and inches, and DXF

Yash asked for these three before the first release. The outside and two versions side by side come after it. Changes in words got a [plan with costs](design/WORDS.md) and no code.

**Built:**

- **Export** shows the plan on A4, A3, Letter or Tabloid at the largest standard scale that fits, to print or to save as PDF or PNG.
- **Feet and inches** everywhere a length is shown or typed. The plan keeps millimetres. Looking at a plan in feet, or typing the text that stands there already, changes nothing in it.
- **DXF** at 1:1 in millimetres or inches, with seven layers. A delegate (Opus 5.6) wrote this part.

**Checked by the author:**

| What | Result |
| --- | --- |
| Lint, types, unit tests, speed limits | Pass: 637 tests and 6 limits |
| Journeys in Chromium | All 17 parts pass. The new part `units` was seen failing twice, once without the paper size and once without the exact lengths |
| Printed PDF on all 4 papers, in both units | One page each, right paper size, and the home measures exactly the scale that the sheet names |
| DXF opened in LibreCAD 2.2.0 | Both homes in both units. Willow 8,000 mm deep and its door 900 mm. Banyan 17,000 mm (17,001 in one of the two files, from the resolution of the PDF that was measured) and its front door 1,000 mm |
| Time to show the sheet, Banyan, p95 of 30 | 337 ms, with a limit of 2 s. PNG takes 1.0 s and DXF 0.4 s |

The laptop ran on battery for the times and the speed limits.

**One expectation changed:** the journey `starts` counted all radio buttons on the page. The two for units made five out of three, so it now counts only those of its own question.

**One part failed first:** `suggest` waited 10.8 s and 5.0 s for its layouts while other programs used the processor. Its limit is 4 s. Run again, two times on the old build and two times on the new one, both took 2.1 to 3.4 s and passed.

**Not checked:** AutoCAD, a real printer, Safari and Firefox, and a real phone. The DXF's measurements are lines and text, so they do not follow when someone stretches the drawing.

## 2026-12-28 — Third review of the realism phase: PASS

**Verdict: PASS** for `b3c5bb3`, by the same reviewer, who did not write the code (Opus 5.6, medium). It checked only the changes since `f9844b3`. No blocking faults.

**Evidence:** 96 of 96 cases with arrow keys in the app were right, in Plan and in 3D. In 88,198 generated homes, 30.2 million arrow steps left nothing off its wall. Mirrors showed the same picture after edits, a new walk and a lost graphics context. Lint, types, build, 584 unit tests, 6 speed limits and 7 of the 16 journey parts passed there. All 16 passed in the check before it. No expectation was loosened.

**Small fault left open:** with mirrors on all four walls of a small room, a wall right beside the visitor that is not in the picture can take one of the three drawings. A visible wall then shows plain silver. The reviewer calculated this for 0.2 to 2.8 % of views in such rooms. Neither example home has one. The cause is in `inSight`, which tests a sphere around each mirror.

**Said by the reviewer about the second review:** the fault with the arrow keys was already in `e0d3f33`, and the first review missed it.

**Not checked:** speed was not measured again. A real phone, other browsers, a weaker graphics card, flicker in motion, and mirrors of different depths on one wall are still open. The reviewer did not try a browser without a graphics card, but GitHub's tests run in one.

## 2026-12-28 — Second review of the realism phase: FAIL by one fault, and what was fixed

**Verdict: FAIL** for `f9844b3`, by the same reviewer, who did not write the code (Opus 5.6, medium). The faults of the first review are fixed. GitHub's tests passed on that version.

| Fault | Now |
| --- | --- |
| Shift and an arrow move something 100 mm. That pushed a wall light, or anything narrower than 200 mm, into a doorway or through a wall into the next room | It stays on its stretch of wall, however long the step is |
| Walking past very many mirrors took more and more graphics memory: 5.7 MB with 26 mirrors in one room | It stays level: 1.4 MB in the same test |

**Also changed:** where a stretch of wall is too short for what hangs there, an arrow no longer pushes it off. The app says why it stays.

**Checked after the fixes:** lint, types, 584 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop. The new unit test and the new journey step fail on the old code.

**Speed facing a mirror in the evening,** measured by the reviewer on `f9844b3`: p95 per picture was 25.3 ms in the master bath and 30.2 ms in the shared bath, with a limit of 33.4 ms. The laptop went onto battery at some time in that run. One noisy run on mains power went over the limit, at 44.7 ms, and so did the older version in it.

**Known limit:** in a room with mirrors on three or four walls, one run took 48 to 50 ms per picture at p95 and another 26.9 ms. That is not reliably fast enough. Neither example home has such a room.

**Not checked:** a real phone, other browsers, a weaker graphics card, flicker in motion, and mirrors of different depths on one wall.

## 2026-12-28 — First review of the realism phase: FAIL, and what was fixed

**Verdict: FAIL** for `e0d3f33`, by a reviewer that did not write the code (Opus 5.6, medium). The rest of what it tried held up: 581 unit tests, 6 speed limits, all 16 journeys, about 91,500 generated homes, plans saved on `main`, and graphics memory after many walks.

| Fault | Now |
| --- | --- |
| A cabinet or mirror could hang through a door, window or passage that begins right at a corner | It stops at the opening |
| Something that got too wide for its wall jumped to another wall without a word | It stays and says that it overlaps |
| The third mirror in view was a plain grey panel | Mirrors on one wall share one drawing, and up to three walls with mirrors show the room |
| A mirror 1 mm wide put an error in the browser's log | Fixed |

**GitHub's tests also failed,** and found two faults that do not show on a laptop with a graphics card. Their machines have none.

- Shaders made ahead of time stopped the page there. They now wait until they are needed.
- After the first 3D picture the app drew everything again for each of seven patterns. The first picture of a walk took 18.8 s in a browser without a graphics card, on four processor threads. Now all patterns share one new picture, and it takes 6.8 to 7.5 s. `main` takes 6.1 to 6.7 s. A journey now counts these pictures.

**Checked after the fixes:** lint, types, 583 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop. The two new tests for things on walls fail on the old code.

**Speed facing a mirror** in the apartment, measured by the reviewer on mains power at 1440 by 900 on `e0d3f33`: p95 per picture was 23 to 30 ms by day and 29 to 33.2 ms in the evening. The limit is 33.4 ms, so the shared bath in the evening has almost nothing to spare.

**Not checked:** a real phone, other browsers, a weaker graphics card, and flicker in motion.

## 2026-12-27 — The outside, second vision

**Pictures only. Nothing is built into the studio.** Yash found the first ones too basic. The new ones show a gated house in a real street and an apartment building of the size of the apartment that opens at the home. [The vision](design/OUTSIDE.md) has the pictures, the techniques, the limits and the order.

**Decided by Yash:** the building has the size of the apartment for now, with no other plans in it. Furniture on the floor stays free to place and does not snap to walls.

**Not solved yet:** the pictures are slower to draw and to prepare than the studio allows.

## 2026-12-27 — What hangs goes onto the wall by itself

**Built on `feat/3d-surfaces`, local only.** Yash had to place a mirror with a gap, and it then overlapped the wall. No independent review yet. It joins the one check for the whole phase.

**What is new.** Mirrors, mirror lights, wall lights and wall cabinets attach to the nearest wall of the room and turn to face it, in Plan and in 3D. A click may be on the wall or near it. A mirror or a light finds the middle of what stands below. A drag slides it along or takes it to another wall, arrows slide it along, R hangs it on the next wall, and a new size keeps its back on the wall. It never covers a door or a window. Alt during a drag, or the snap setting turned off, puts it anywhere. A selected mirror is also easier to grab.

**Checked:** lint, types, 581 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop. One test tries spots all over every room of both homes. New journey steps place, slide and drag a mirror in Plan and in 3D.

**Weak point:** furniture that stands on the floor against a wall, such as a wardrobe or toilet, still follows only the 50 mm grid.

**Not checked:** a real phone and other browsers.

## 2026-12-27 — A mirror as an object

**Built on `feat/3d-surfaces`, local only.** Yash asked for it after seeing the evening. No independent review yet. It joins the one check for the whole phase.

**What is new.** The catalog has a mirror with an oak, walnut, white or black frame. It hangs on a wall, 1080 to 1930 mm high, and in the walk it shows the real room, by day and in the evening. Willow's bathroom has one. The apartment has one over each of its five washbasins and one in the foyer. Plans that were saved before keep what they had.

**Checked:** lint, types, 570 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop. A new part of the walk journeys looks into a mirror.

**Speed** in the apartment at 1440 by 900, facing a mirror, against the build before it. The laptop ran on battery, so these numbers are higher than those of the evening below. The limit of 33.4 ms at p95 counts on mains power and was not measured there.

| Room | p50 without | p50 with | p95 without | p95 with |
| --- | --- | --- | --- | --- |
| Master bath, day | 13.3 ms | 18.1 ms | 27.6 ms | 26.7 ms |
| Master bath, evening | 16.0 ms | 29.6 ms | 41.8 ms | 41.8 ms |
| Shared bath, day | 19.9 ms | 32.6 ms | 47.7 ms | 47.9 ms |

**Found on the way:** the first version drew the furniture of the whole home twice. A mirror now draws only the furniture it can show, and only inside its own frame.

**Weak points:**

- The visitor does not appear in the mirror.
- A mirror seen in a mirror is plain silver. So are mirrors more than 7 m away, and those on all but the three nearest walls with mirrors.
- The mirror in the foyer shows the empty outside through an open front door.

**Not checked:** speed on mains power, a real phone, other browsers, and a weaker graphics card.

**Next:** Yash decides about the outside from concept pictures of an apartment and a house. They were drawn outside the project, and nothing of them is in the studio.

## 2026-12-27 — Evening in the walk

**Built on `feat/3d-surfaces`, local only.** Yash approved it together with the seven lights below. This is the last step of the phase. One independent check for surfaces, plants, daylight, evening and lights follows after Yash's feedback.

**What is new.** The walk has an Evening button. It turns all lamps on and shows dusk outside. Lamps light their own room and shine through openings, furniture throws soft shade, shades glow, and windows mirror the lamps. A room without a lamp gets a soft light. The choice lasts until the page is closed and saves nothing in the plan.

**The walk opens faster.** Its shaders are now made while someone looks at 3D, and those of the evening during the walk.

**Checked:** lint, types, 559 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop. The walk journeys, one of them new for the evening, ran again after the last change to the light. Day pictures of four rooms were equal to those before the evening, pixel for pixel, until the example homes got their lights.

**Speed** in the apartment at 1440 by 900 on mains power, as p95 per picture. The limit is 33.4 ms. The laptop's own speed changed by a factor of up to three between runs, so day and evening were measured in turn.

| Room | Day | Evening |
| --- | --- | --- |
| Living room | 22 to 25 ms | 22 to 23 ms |
| Kitchen | 19 to 22 ms | 24 to 25 ms |
| Master bedroom | 23 to 26 ms | 23 to 26 ms |

| What | Before | Now |
| --- | --- | --- |
| Opening the walk from 3D in a new browser | 0.62 to 0.64 s | 0.28 to 0.30 s |
| Switching to the evening | | 0.2 to 0.5 s, up to 2 s within the first second of a walk |
| Dragging the sofa in 3D, p95 of four runs each | 37 to 58 ms | 32 to 53 ms |

**Found on the way:**

- The first version of the evening came to 27 to 33 ms in the kitchen. Lamps that hardly light a place now do less work there.
- Willow's living room has five lamps between pale walls and was overexposed. Brightness now follows what the walls really throw back.

**Weak points:**

- Dragging a sofa in 3D goes over the 50 ms limit when the laptop slows down, before and after this step.
- The six globes of a chandelier shine and mirror as one lamp.
- At most eight lamps light a room.

**Not checked:** a real phone, other browsers, and a weaker graphics card.

**Next:** Yash looks at the evening and says what to change, also about the sunbeams by day. Then the independent check and the merge.

## 2026-12-27 — Seven lights as objects

**Built by a helper and merged into `feat/3d-surfaces`, local only.** No independent review yet.

**What is new.** The catalog has a group Lighting with a ceiling light, pendant lamp, bar pendants, chandelier, wall light, mirror light and table lamp, and the floor lamp moved there. Both example homes use them, so Willow has 52 objects and every room of both homes has a light. The [decisions](design/FURNISHED-3D.md#lights-as-objects) say how they behave.

**Checked:** lint, types and 548 unit tests pass, and so do all 16 journeys.

**Weak points:**

- The name of a room partly covers a ceiling light in the middle of that room in the plan.
- The vanity has no mirror, so a mirror light hangs over a bare wall. Solved by the entry above.
- A chandelier has 928 triangles, a little over the 900 it was meant to have.

**Not checked:** a real phone and other browsers. The entry above has the speed.

## 2026-12-27 — Daylight in the walk

**Built on `feat/3d-surfaces`, local only,** after Yash had seen the surfaces and asked for daylight next. The independent check still comes once, after the evening mode.

**What is new.** Sun falls into rooms brighter and warmer, and reaches about half a metre further. Soft beams stand under windows on the sunny side, with the shadow of the window frame in them. The picture has more contrast, warm light and cool shade.

**Checked:** lint, types, 517 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop. In both homes the beams meet the floor exactly where a separate calculation finds sun.

**Speed** on the same laptop with mains power, in the apartment at 1440 by 900. Times are p95 per picture from two runs, before and after this step. The limit is 33.4 ms.

| Room | Before | After |
| --- | --- | --- |
| Living room | 15 to 16 ms | 17 to 18 ms |
| Kitchen | 10 to 11 ms | 11 to 14 ms |
| Master bedroom | 11 ms | 13 ms |

The first walk in a new browser opens in about 0.65 instead of 0.45 seconds.

**Found on the way:**

- Two layers of soft shade could swap their order after an edit. They now have a fixed one.
- The graphics driver of this laptop changes one pixel in a million by one step after some use, with the same input and without any edit. The journeys demanded equal pictures and failed on it. They now accept up to three such pixels. The floor without its joints from the step before had 921 and still fails.

**Weak points:** beams are subtle, and only rooms on the sunny side have them. The walk opens later again.

**Not checked:** a real phone, other browsers, and a weaker graphics card.

**Next:** Yash looks at the daylight and decides on the lamps for the evening mode.

## 2026-12-27 — Surfaces and plants in 3D and the walk

**Built on `feat/3d-surfaces`, local only.** Yash approved a plan for textures, plants, glow, light beams and color grading, and asked for the surfaces and plants first. The rest waits until Yash has seen them. Nothing is pushed, and no independent reviewer has checked it. That check comes once, after the last step of the phase.

**Surfaces.** Fabric has a weave, rugs a pile, wood a grain that catches light, and tiles have joints. Stone, plaster and metal vary in shine. Everything is drawn in code. In the walk, polished things reflect the windows of their room. The chosen colors are the same as before.

**Plants.** Leaves are cut out of a texture, with gaps in their shadow too. One delegate built them in a worktree of its own, and the integrator merged them.

**Escape** in a field gives the keys back to the drawing. This was a small finding of the last review.

**Found on the way:**

- The last pattern was drawn without a new picture after it, so a tiled floor stayed flat until the next movement. The journey of the walk found it. The unit test had expected the wrong answer and is corrected.
- Shaders of the 3D view were made one after another. They now start together, as in the walk.

**Checked:** lint, types, 509 unit tests, 6 speed limits and all 16 journeys pass on Yash's laptop.

**Speed** in the apartment at 1440 by 900 on the same laptop with mains power, in Chromium with its Intel graphics. Times are p95 per picture with the work of the graphics card, except for opening. Opening is the middle one of three in a new browser.

| | Before | After | Limit |
| --- | --- | --- | --- |
| Orbiting in 3D | 12 to 15 ms | 10 to 12 ms | 33.4 ms |
| Looking around in the walk | 15 to 16 ms | 12 to 17 ms | 33.4 ms |
| Dragging the sofa in 3D | 31 to 35 ms | 35 to 37 ms | 50 ms |
| Opening 3D | 0.95 s | 0.79 s | |
| Opening the walk | 0.30 s | 0.52 s | |

Each number comes from one or two runs, so small differences mean little. On battery at 14 to 28 percent, pictures took 21 to 25 ms.

**Weak points:** the walk opens later than before. The rim of a pot shows its corners from a metre away, because rounder pots went over the limit for triangles. From above, with the whole home in sight, the new surfaces are hardly visible.

**Not checked:** a real phone, other browsers, and a computer with a weaker graphics card.

## 2026-12-26 — Suggested layouts, and the rest of easier to use

**Built on `feat/suggested-layouts`.** Yash asked for both in one pull request with one review. The integrator wrote the rules in [packages/layout/README.md](packages/layout/README.md), the interface and the work for phones. One delegate built the search and another the test set with its checker, each in a worktree of its own and without seeing the other's work.

**Suggested layouts.** Four short questions ask for the size, the rooms, the front door with the neighbours, and wishes. The search runs in a worker and shows up to three furnished plans with their areas, drawbacks and missed wishes. Each one opens as a plan of its own. If a home cannot fit, the numbers say why. If the search finds nothing, it says that this is no proof, and offers the smallest change that it found to work.

**A blank plan** offers a first room by its size. Walls go on from corner to corner and are kept in one step.

**Phones and tablets.** A swipe moves the plan, two fingers zoom, and only what a tap has selected can be dragged. A name that would be too small to read waits until someone zooms in. On a phone the properties are in a sheet at the bottom, and the page no longer scrolls. The journeys that scrolled the page or used the properties on a phone now open the sheet first.

**The walk.** Visitors go around corners instead of stopping at them. A ring marks the floor under the mouse with the name of the next room, and touch screens have a stick. **Help** has the basics and the keys.

**Held-out test, `npm run eval:layouts`.** On 60 feasible briefs that the author of the search never saw, 57 got a valid layout (54 needed) and 55 got two distinct ones (42 needed). None was wrongly called impossible, all 159 layouts were valid, and the 95th percentile of the time was 0.43 to 0.63 s in three runs (2 s allowed). It called 15 of 20 contradictions impossible and answered the other five with "nothing found", which is honest but weaker. All 20 unsupported requests were refused for the right field.

**The first run of that test missed two marks,** with 38 and 22. All 89 refused layouts broke one rule, "nobody gets to the washbasin". The checker had the front of the washbasin on the wrong side, against the drawings that existed before. Its own examples had the same mistake. The author of the test set confirmed and corrected it. No brief, pass mark or tolerance changed. The numbers of the first run cannot be compared with the later ones.

**Checked on the combined code.** Lint and types are clean, 487 unit tests and 6 speed tests pass, and all 16 browser journeys pass, three of them new. In Banyan, a wall drag took 31 to 32 ms at the 95th percentile (25 to 30 ms on `main`), a sofa drag 22 to 24 ms (22 ms) and the walk 17 ms per frame. Measured in visible Chromium at 1440 × 900 on Yash's laptop on battery, 90 moves twice each.

**Second independent review, of `86d07e2`: PASS.** The three blocking faults are fixed, and it found no new one. It checked 236 layouts from 14 requests with two checkers: all are valid and none comes twice. Projects saved by `main` open unchanged. Its smaller findings are fixed after that revision, and the pull request has the check of these changes:

- The journey for the pinch did not test the fix, because it moved the wrong finger. It now fails without the fix.
- "The search has no other layouts" could be wrong: in 7 of 32 requests a later page still had some. The message now says that there may be others. Trying every arrangement instead took up to 16 s for a page on a slowed laptop, so the limit stays.
- In a low window the answer to a change could cover the field in use. The field now moves out from under it.
- Escape in a property field lost the focus of the keyboard. It now goes to the drawing or the 3D picture, so R, Delete and the arrows act on what is selected.

**Independent review of `a86ef83`: FAIL.** Three faults blocked it, and all of them are fixed.

- After a pinch, the zoom jumped to 25 % when one finger left before the other. The zoom now ends with the first finger that leaves.
- "Other layouts" nearly always showed the same ones again. "More layouts" now adds further ones below, never the same one twice, and says when it finds no more.
- On a phone, "Apply change" lay below the edge of the open sheet. The answer to a change now stays in sight there and in low windows.

The smaller findings are fixed too. The ring marks where a click really leads. Escape clears a selection in Plan, as Help says. A second tap that shakes a little moves nothing. A browser that starts no worker gets a message. A blank plan keeps its name when a layout fills it. The reviewer planted 16 faults, and tests now cover the four that nothing had noticed. The reviewer's own checker found all of 507 further layouts valid, none of 420 tight requests was wrongly called impossible, and no saved work was lost.

**Known limits.** Large homes look sparse. Kitchens and bathrooms can have no window, and the layout says so. The table is drawn with six places and gets four chairs on small plots. The briefs were made up by an agent and are no sample of real households.

**Not checked:** real phones, Safari, Firefox and screen readers, and nobody outside the project has tried it.

## 2026-12-26 — Easier to use, first pull request

**Built on `feat/ux-pass`.** The four things Yash chose from the UX review. The integrator built the header, the plan menu and the first screen. One delegate built the small plan and one the messages, each in a worktree of its own.

**The walk.** Plan, 3D and Walk are three views in the header, and a selected room has "Walk from this room". A walk that begins in Plan leads back to Plan. If a change is still open, the app offers to keep it or drop it before the walk. A small plan in the corner shows where the visitor stands and looks, and a click takes them there.

**The plan's name.** The menu beside it renames, copies and deletes a plan. Every deleted plan can be brought back until the page is closed or reloaded, from a notice or from "Deleted plans" in the menu.

**First screen.** New visitors see what the studio does and choose Willow House, Banyan Apartment or a blank plan. Skip, Escape and any choice are remembered in the browser. Whoever has saved plans never sees it unasked. The house in the corner and "Start screen" in the menu show it again. The app no longer opens on a selected wall.

**Messages.** They name the object, what changes and what to do next. The door that blocks a wall is marked in the drawing. Overlaps are one line per object, and furniture that loses its wall is named.

**Checked on the combined code.** Lint and types are clean, 455 unit tests and 6 speed tests pass, and all 13 browser journeys pass, two of them new. Walking stayed at 16.9 ms per frame at the 95th percentile in Banyan when the small plan came in. The pictures were looked at from 390 × 844 to 1440 × 900.

**Found while combining.** Dragging a wall in Banyan took 73 to 81 ms from the pointer to the picture at the 95th percentile, and the new messages made it 90 to 105 ms. The limit is 50 ms. Each step drew all the furniture again, because the dashed old outline of the wall moved it along in the list. Unchanged objects now keep their drawing, and the drag takes 28 to 30 ms. A browser check covers it. While the nearly empty laptop battery was charging and the processor ran slower, the same drag took 43 to 48 ms, against 118 ms before this branch. Dragging the sofa takes at most 35 ms in Plan and 22 ms in 3D. Measured in visible Chromium at 1440 × 900 on Yash's laptop, 90 moves twice each.

**Independent review of `de9edd8`: FAIL.** Four faults blocked it, and all of them are fixed with a check each.

- The first screen could erase a new visitor's plans. Whoever skipped it, changed the example and then chose a home from it before the first reload lost everything saved. Now only the untouched example gives way, and any other choice adds a plan.
- "Bring it back" could return an older plan with the same name, and a second deletion took away the way back for the first.
- A click on the small plan could put the visitor beside a bed where the bed and the open door shut them in. It now chooses the nearest place from where one can walk on. The second review found that this was not enough.

Three smaller findings are fixed as well. The question before a walk stayed although the change had changed, the keyboard lost its place after Rename and Make a copy, and the buttons of a notice were 30 px high on touch screens. The reviewer compared 16,000 random updates of the drawing with one drawn from scratch and found no difference.

**Second independent review, of `51eefcb`: FAIL.** The seven findings of the first review were confirmed as fixed, and no order of steps lost a plan. One fault blocked it. Where furniture cuts a room in two, the walk took the largest part even if only a smaller one leads out of the room, so a visitor could stand in a closed corner again. A walk now stands in the part from which it reaches the most rooms. It stands in a closed place only if the whole room is closed off, or if the open part is smaller than 0.25 m². Among 312 single moves of furniture in Willow House, 10 led to such places before the change and none after it. Two new tests cover the rule.

The smaller findings are fixed too. The status line says "Kept" and no longer claims that a change is saved before it is. A plan that comes back under another name is announced with that name. A 3D view that does not load no longer leaves "Opening the walk…" behind. A walk that began in Plan ends in Plan when the visitor switches to a plan without rooms. Long plan names stay inside their buttons, and they no longer widen the walk on a phone.

**Speed when the laptop is slowed down.** The second reviewer measured with the processor at about 45 % of its speed. There, dragging a wall in Plan took 59 to 60 ms, over the limit of 50 ms, against 95 ms before this branch. The sofa took 36 ms in Plan and 35 ms in 3D, and turning the view and walking stayed at 16.9 ms per frame.

**Third independent review, of `2b2bba0`: PASS.** Dragging a wall took 26 to 27 ms there, against 40 to 42 ms on `main`, without a visible window. Yash approved the merge, and PR #12 is in `main` as `e2c2e4a`. One accepted limit: the strip of floor inside a doorway does not count for the 0.25 m² rule.

**Not checked:** real phones, Safari, Firefox and screen readers, and nobody outside the project has tried it. The remaining points of the phase are marked in [design/UX-REVIEW.md](design/UX-REVIEW.md).

## 2026-12-26 — UX review of the whole app

PR #11 with the walk, the README and the MIT license is merged (`41e38d8`), after a passed independent review, green checks on `a826752` and Yash's yes.

Yash did not notice the Walk button at first, and asked for a better place and a review of the whole interface. Two agents who did not write the interface looked at the app: one as a first-time user (22 of 40 on Nielsen's heuristics, 31 findings) and one with measurements. The author repeated the most important findings in the running app, and all of them held. They are in [design/UX-REVIEW.md](design/UX-REVIEW.md), sorted into five steps of a new phase, "Easier to use", which now comes before suggested layouts.

**Yash decided:** the walk becomes a third view with a second entrance in a selected room, with a small plan during the walk, a first screen that known users can skip, renaming and deleting plans, and clear messages. A joystick for phones comes later. [PROJECT.md](PROJECT.md#easier-to-use) has the order.

## 2026-12-26 — Walk at eye level, new README and license

**Built on `feat/walk-at-eye-level`.** Step 6 of [Furnished 3D](design/FURNISHED-3D.md#how-the-walk-works-in-step-6). Two delegates built the movement and the look from inside, and the integrator combined them. Three independent reviews failed it, and the fourth passed `3477776` after the fixes. GitHub is green on that revision too. Waiting for Yash.

**Walking.** **Walk** in the 3D view starts it, with keys, mouse or touch. The picture fills the window, and a list goes to any room at once. Walls, windows, open doors and furniture stop the walker. The plan never changes. The header no longer overlaps on phones.

**Seen from inside.** Ceilings, daylight that is worked out per room when the plan changes, sun through the windows, a calm horizon, and finer wood and fabric up close. The orbit view changed only in the grain at the ends of wide cabinets and similar pieces, in at most 0.8 % of the pixels, too faint to see.

**Found while combining.** The first view of most rooms was a bare wall, so each room now opens with the view that shows the most of it. After an edit in another room the shade around furniture was wrong until the walk started again. The graphics card did not take over the smaller levels of a 3D texture that was written a second time, so it now gets a new texture. A test covers both.

**Independent review of `592c8e5`: FAIL.** In small homes that someone draws, a walk could start outside the front door. The code looked at the middle of a cell of the floor and then also used its corners, which can lie beyond a doorway. A new test found it in 143 of 648 small homes, and now in none. The four homes the reviewer drew by hand in the app start inside too. Willow and Banyan were never affected. The reviewer passed steps 1 to 5 of the phase and the look from inside.

Two smaller findings are fixed as well. A pinch with two fingers turned the view. The checks did not notice when Q and E were swapped, or when a walk went on after the window had lost the keys. Tests for all three are in place.

**Second independent review, of `3597ac3`: FAIL.** No walk started outside any more, but in 4 of 108 small homes with two rooms the start stood on the threshold and looked along the outer wall. That look slipped exactly between two parts of the wall and counted as wide open. Now it cannot, and the test over small homes checks the view as well as the place. Of 215 places in Willow and Banyan only the dining room's moved by it, by 20 cm. The reviewer's own sample now finds none.

Three smaller findings are fixed with tests too. With a door or window selected, a walk could start in a third room beyond the end of its wall, as with the guest toilet's door in Banyan. A finger that came back during a pinch turned the view. No unit test noticed a pinch that counted as a tap.

**Third independent review, of `1ed81c6`: FAIL.** In 251 of 10,974 homes with a hall and two rooms, the walk started with a blank wall 40 cm ahead. The open door of a room took every good spot near the front door, and the start then looked straight away from the front wall, whatever stood there. It now looks to where the hall is widest.

This was the third fault of the same kind, so the other ways to choose a first view were gone through as well. Two more rules came out of that. One case was missed, see the fourth review. A look ends where it begins to run along a wall or an open door, and a look out of the front door shows nothing of the room. The test over small homes now has 1,126 of them, with halls, and measures the picture: nothing within a metre in the middle, and more than half of it neither blocked nor outside. The version before fails it in 36 places. In the reviewer's own samples no start in 8,299 halls has a wall right ahead, and of 215 places in Willow and Banyan two moved, by 9 and 25 cm. In 4 of 22,062 rooms of small homes most of the picture is still the outside.

A smaller finding is fixed with a test as well. A thumb that rested on the header kept another finger from looking around.

**Fourth independent review, of `3477776`: PASS.** None of 35,674 random homes with a hall starts within 60 cm of a wall or door, against 633 on the version before. The reviewer drew the failed example by hand and planted five faults, which the tests catch. Four smaller findings do not block and come next:

- With Banyan's tall cabinet `banyan-31` selected, the walk starts in front of the fridge that hides it. The start beside a selected object does not check whether one can see it. It was so before too, and it is the only case among 190 selections in Willow and Banyan.
- In entrance lobbies of about 1.0 to 1.5 m, and in rooms less than about 70 cm deep, the first view can still show a near door or wall. Of 46,341 homes with a lobby, 436 start with more than half the picture blocked, against 486 before. Starts with something within 60 cm right ahead rose from 121 to 210.
- In tight homes of up to eight rooms, 19 of 15,713 starts and 22 of 41,475 room places have a poor view.
- After leaving the walk with a finger still on the picture, the next drag does nothing while a thumb rests on the header. The next touch that is alone on the screen works again.

The test over small homes also left out the homes of 2,000 mm that it had before. It passes with them, so they come back with these fixes.

**Local PASS.** Lint, types, build, 429 unit tests, 6 timing tests, and all browser journeys as one command. Each delegate had seen recovery checks time out in that command, also on the version before their work, while both worked on this laptop at once.

**GitHub, six failures.** On `4437be8` the saved text in the phone header was cut off at 360 px, because the Linux fonts are wider. The header now makes room, and its check also runs with wider letters. The other five came from the checks, not from the app.

- On `a67ae10` keys held for fixed times left the walker in the hall, because a walk is slower than real time where software draws. The check now takes a way that does not depend on speed.
- On `3ae71af` and `31b4fe8` two pictures of the same room differed. GitHub now keeps such pictures. They showed the same view. Only 26 pixels at the round corners of the list in the walk bar differed, by 1 of 255. The check now compares the view without what lies over it.
- While looking for that, the drawing turned out to fall behind. On two processor cores of this laptop software takes about 1.7 s for one picture of a walk, and one second of turning left a queue of 32 s. Each frame of the checks now waits for its picture.
- On `592c8e5` nothing failed, but the job reached its limit of 15 minutes. The journeys now run in three groups on machines of their own.
- On `5d0fe64` a new step held Q for a fixed time and depended on speed again. Which way each key goes, lost keys and pinches are now unit tests with a clock of their own. They run at 60 pictures a second and at about two.

**Speed.** i7-1265U, Intel Iris Xe, 1440 × 900, headless Chromium on the graphics card.

| Measure | Result | Limit |
| --- | --- | --- |
| Walking and turning in Willow and Banyan, 636 frames each | 16.7 ms p95 | 33.4 ms, PASS |
| The same in Banyan at pixel ratio 2, 624 frames | 16.8 ms p95, one frame of 66.7 ms | 33.4 ms, PASS |
| Starting a walk, first and later | 183 to 212 ms, then 37 to 101 ms | none set |
| Going to a room, 180 times in Banyan | 23 ms p95, 62 ms at most | none set |
| Walls `hall-east` and `facade-east` in orbit, one run each | 39.3 and 41.1 ms p95 | 50 ms, PASS |
| Sofa drag in orbit, one run | 35.7 ms p95 | 50 ms, PASS |
| Orbit in Banyan from three heights | 16.8 ms p95 | 33.4 ms, PASS |

The reviewer measured the same frame times, and 304 to 581 ms for the first start of a walk on a busy laptop. These times say when the app asked for a frame. At pixel ratio 2 the finished picture came up to 280 ms later.

One room change in an earlier run took 3.2 s. It did not come back in the 180 repeats, where our own code took 60 ms at most. The cause is unknown.

**README and license.** The README shows the app first and says what works and what is planned. The instructions moved to [studio/GUIDE.md](studio/GUIDE.md). Yash chose the MIT license.

**Known gaps.** Not tested on a real phone, in Safari or in Firefox. On a computer that draws without a graphics card, the picture of a walk can lag many seconds behind the keys, because the app does not wait for it. It should skip a frame while the last one is not finished. A room of 40 × 30 m takes 1 to 2.5 s to open. Some buttons are smaller than 44 px on tablets and on phones held sideways. Views from the windows are plain until the outside is designed. From Banyan's kitchen one sees the home's own bare outside walls.

## 2026-12-25 — Ground, editing in 3D and a second home

**Merged.** PR 10 is in `main` as `78fd46d`: steps 4 and 5 of [Furnished 3D](design/FURNISHED-3D.md#steps) and the Banyan Apartment. Yash tried it on 2026-12-26, said that selecting and moving work fine, and asked for the merge. Fine detail is refined later. The eye level walk is next, before the realistic pictures. Its decisions are in [Furnished 3D](design/FURNISHED-3D.md#how-the-walk-works-in-step-6).

**Ground, light and speed.** The home stands on a gridded ground with lines at 1 m and 5 m that fades out with distance and takes the shadow. Wood shows its grain. Walls darken towards corners and furniture towards the floor. All furniture is drawn from shared buffers, which cut the drawing calls per frame from 288 to 29 but did not make the preview faster, because most of its time goes into rebuilding walls. The hob sits in the same place in both views at every width.

**Editing in 3D.** A click selects furniture, walls, doors, windows, passages and rooms, shared with Plan. The selected furniture can be dragged, turned, deleted and duplicated, and new furniture can be placed, with the plan's own preview, snapping, warnings, locks and undo. Dragging anything that is not selected still turns the view. Duplicate and the Delete key are new in Plan too. Pan works in 3D. A home with a different outline is framed when it opens.

**Banyan Apartment.** Five bedrooms, 18 rooms, 103 items, 243.6 m² net. New plan offers a blank plan, Willow House or Banyan Apartment and always adds an alternative.

**Independent review at `176ceae`: FAIL, one blocking finding.** Changing a wall in 3D on Banyan was over 50 ms p95 in 18 of 27 runs, with run p95 between 47 and 81 ms. The author had measured Willow and a generated plan, never Banyan itself. The same review passed editing in 3D, data safety, Banyan as a plan, ground and light, resources and code. 232 drags in 3D saved the same plan as in Plan, and about 1,100 random gestures moved nothing by accident.

**Fixed after the review.** Rooms, walls and openings that an edit does not touch are kept, graphics buffers are reused, and the hidden plan is drawn only when it is shown. The author's 42 picture comparisons between a live edit and a fresh page differ in 0 pixels. The smaller findings are fixed too: the hint after Pan, a right click that ended a drag, and two gaps in the unit tests.

**Speed after the fix.** i7-1265U, Intel Iris Xe, 1440 × 900, mains power, visible Chromium, about 120 changes per run, p95 per run. Repeated by the integrator with the reviewer's script, old and new build taking turns.

| Measure | `176ceae` | Now | Limit |
| --- | --- | --- | --- |
| Wall `hall-east` in Banyan | 50.1 and 56.2 ms | 37.0 to 41.3 ms, 5 runs | 50 ms, PASS |
| Wall `facade-east` in Banyan | 52.1 and 57.6 ms | 38.8 and 38.9 ms | 50 ms, PASS |
| Wall `living-dining` in Banyan | not repeated | 35.6 ms, 2 runs | 50 ms, PASS |
| Partition in Willow | not repeated | 28.0 ms, 1 run | 50 ms, PASS |
| Furniture drag in Banyan | not repeated | 35.9 ms, 1 run | 50 ms, PASS |

The author measured all five walls of the review in 25 runs, with 43.4 ms as the worst run p95, also after 30 seconds of constant load. Orbit stays at most 17.0 ms. The 76 to 81 ms that the reviewer saw after long use did not come back with either build.

**Second independent review at `62cde0a`: PASS, no blocking finding.** Another reviewer compared live edits with a building or page made from scratch in 2,308 random checks and 210 pictures and found nothing stale. The five Banyan walls gave 33.9 to 40.7 ms p95 per run, also after 960 more changes. They also found that replaced buildings stayed in memory, up to about 30 MB. That is fixed: 2 of 300 remain instead of 28, and a test covers it.

**Browser checks on GitHub.** They failed at `176ceae` and `62cde0a` although they passed locally. Nine browsers ran at once on a machine with few cores, one check clicked before 3D had replaced Plan, and one counted graphics objects before the first hover outline was drawn. A log of 40 rounds shows that this count rises once and then stays flat. Fewer browsers run at once now, and all journeys also pass on four cores of this laptop.

**Local PASS.** Lint, types, build, unit tests, timing tests and all browser journeys. The journeys compare each action in 3D with the same action in Plan on both homes.

**Third independent review, of the last changes up to `08f9312`: PASS, no findings.** 350 random edits gave exactly the same building as before the memory fix. Both GitHub checks passed at `08f9312`. The author measured speed again there: four Banyan walls 35.9 to 41.0 ms p95 per run in six runs, a Banyan sofa drag 36.0 ms and the Willow partition 31.5 ms, one run each.

**Known gaps.** Walls that continue another wall in one line cannot move on their own, and the message says what to do instead. Plan labels are small when all of Banyan is in view. Opening 3D for the first time takes about 90 ms longer. Touch screens, other browsers and other graphics hardware have not been tested.

## 2026-12-25 — Furnished 3D merged, next features in order

**Merged.** PR 8 is in `main`. Both GitHub checks passed at `178bb17`.

**Independent PASS at `178bb17`, no blocking finding.** A reviewer who wrote none of it compared every kind of furniture at 275 sizes before and after the last fixes. The new tests fail on the old code. The reviewer did not run the browser journeys; the integrator did, and they passed.

**Left from that review.** A hob counter between 700 and 702 mm wide has its hob in the middle in 3D and to the side in the plan. Fix it with the next 3D step.

**Yash decided.** Moving objects in 3D joins the plan together with selecting them. The home gets a gridded ground. The first outside test is rejected, and the outside is designed again from the kind of building. [PROJECT.md](PROJECT.md#order-of-the-next-features) has the proposed order.

**Realism study, outside the project.** First measurements on the i7-1265U with Intel Iris Xe, too few for a gate. The improved live view at 1440 × 900 took 33.4 ms per frame at p95 from above and 68 ms from a low angle, so it needs tuning to stay within 33.4 ms. Blender drew the living room at 720 × 450 with 32 samples in 24 seconds on the processor. A full-size picture was stopped after several minutes, while other work was running.

## 2026-12-25 — Furnished 3D: look approved, last review findings fixed

**Yash approved the look and the 3D preview speed.** The speed stays over its 50 ms p95 limit, as measured below. This is an exception for this merge, not a PASS. The next step in 3D has to bring it down.

**CodeRabbit reviewed `722750f` and found five minor faults. All five were real and are fixed.** Each has a test that failed before.

- A list of numbers lost one value each time it grew, so a point of shading could turn fully clear.
- A bed between 1250 and 1252 mm wide had two pillows in the plan and one in 3D.
- A sink or hob counter below 560 mm showed its sink or hob in the plan only. Both views leave it out now.
- A sink counter less than 112 mm deep drew a shape with a negative size.
- A bar stool in walnut kept a pale ring in the plan. The ring shows once someone chooses walnut. A stool without a choice looks as before, and one existing test names this exception.

**Local PASS.** Lint, types, build, 314 unit tests and all browser journeys.

**Browser checks on GitHub.** They failed once at `6d73973`, because the 3D view was not visible within 5 seconds, and passed on a second run of the same code. The finishes and workspace journeys now wait up to 15 seconds, as the recovery journey already did. All journeys pass locally with that change.

## 2026-12-24 — Furnished 3D: independent review of rooms, panel and finishes

**Independent PASS at `15faea9`, no blocking finding.** A reviewer who wrote none of the code checked lowered walls, joints, the panel, finish data, finishes on screen, looks, resources and recovery. Their own checker ran 480 generated plans in 3,832 lowered states. No outside wall stayed up and no inside wall came down. The same checker finds 204 faults in 40 plans at `5e4f9c4`, so the fault of the last review is fixed. Old projects differ in 0 pixels. Textures stayed flat over 180 finish changes and 40 view switches. All project checks and journeys passed. Orbit measured 16.8 ms p95 and plan feedback 25.5 ms. Evidence and scripts: `furnished-3d-review-3` in the local temp folder.

**Fixed after the review in `4fb38b8`, by the integrator and not reviewed independently.** Where a facade changes thickness, or a wall runs past a corner, the step outside took the colour of the room. The reviewer's checker found that in 49 of 360 random plans before the fix and in none after it. On 120 further plans it reported only points exactly on a room's edge. `setFinish` also accepted fields that are no finish and now refuses them. The 3D geometry of both Willow homes, plain and styled, is identical before and after. Lint, types, build, 309 unit tests and all journeys pass.

**Known and left.** A bar stool in walnut keeps a pale ring in the plan, because a new symbol would change plans that nobody touched. Clay fabric is stronger in 3D than in the plan. The swatches scroll in a small strip at 1280 × 720 while the catalog is open. Each arrow key on a swatch is its own undo step. Releasing the name of a room discards its finish, and Undo brings it back. A window sill and a door leaf can share a surface where they stand side by side, as before this phase. A garden wall that continues a facade is lowered with it.

**Not checked.** A real screen reader, other browsers and other graphics hardware.

**Open decisions for Yash.** The look, which has to be approved before the merge. The 3D preview speed, which is over its limit (see step 3).

## 2026-12-24 — Furnished 3D, step 3: finishes

**Built.** Six floors and six wall finishes per room, five fabrics, four woods and three worktops per object, as swatches in Properties. One click applies, saves and is one undo step. The choices are stored by name on rooms and items, and a missing choice keeps the earlier look. Each side of a wall takes the finish of the room that looks at it. Locked rooms and items refuse a finish. A swatch is refused while another change is unapplied. An unnamed space has to be named first.

**Compared with the build before finishes.** An unstyled Willow and the earlier project differ in 0 pixels in plan and in 3D at rest, by the author's comparison.

**Local PASS on the merged branch.** Lint, types, build and 308 unit tests. The author ran all journeys and the 4 timing tests on the same code. The entry above has the independent review.

**FAIL: 3D preview speed against 50 ms p95.** Repeated on mains power, in builds that took turns (Willow, wall moved through its number field, 1440 × 900, Intel Iris Xe, 100 changes per run). 10 of 19 runs were over the limit, with run p95 between 30.4 and 56.9 ms. `main` (`b70f4dc`) stayed between 25.3 and 38.2 ms in 11 runs. The laptop itself ran up to 1.5 times slower in some minutes, for both builds. Orbiting is not affected (16.8 to 16.9 ms in the last review). No single part explains the difference: script, drawing calls and graphics work each grew by about a third. Leaving out the hidden plan drawing saves about 1 ms and drawing without waiting for the next frame about 1.5 ms, so neither was kept. Shadows and edge smoothing cost about 3 ms each and belong to the look. The next real saving is to merge furniture meshes that share a material. **Open decision for Yash:** accept this for typed changes, or spend a step on it before the merge.

**Known gaps.** A click in 3D selects nothing, so rooms and objects are chosen from the list there. Dark finishes are paler in the plan so that names stay readable. Headless Chromium with software rendering crashed on the zoomed 3D view at double resolution, also without finishes, and the cause is unknown.

## 2026-12-24 — Furnished 3D, step 2: catalog

**Built.** 34 catalog entries in six groups, each with a plan symbol and a generated 3D model of the same size. Yash asked for the washing machine, the wall cabinet and the tall cabinet. Sink, hob and plain counters are separate objects now. New Willow projects store `furnished: true` and hold 45 real items instead of fixed illustrations. A project saved by the earlier build opens with 0 changed pixels in plan and 3D, by the author's comparison.

**Fit rules.** `packages/plan/furniture.ts` records the heights each kind occupies. Two items clash only when both footprint and height overlap. Rugs never clash. Chairs and stools tuck under tables, desks and islands. Wall cabinets fit over low furniture only.

**Speed.** With the furnished Willow, script and layout time for a wall drag in the plan fell from 28.9 to 7.9 ms at p95 (220 moves, Intel Iris Xe, 1440 × 900, other agents running), because only the changed parts of the drawing are replaced. The author measured a 3D preview at 42.1 and 48.1 ms p95 against the 50 ms limit, so that margin is thin.

**Panel.** "Furnish" in the tool rail opens the catalog in groups with a search. Objects are placed in Plan. Overlap warnings name objects as the element list does.

**Independent review at `5e4f9c4`: FAIL.** Opus 5.6 (high) confirmed the fixes to the step 1 findings, and found one blocking fault: an outside wall stayed at full height in front of the viewer where walls of another thickness met it at one point. It is fixed in `6cc59d0`, which decides for a whole line of wall. The tests now include random homes of aligned rooms with mixed wall thickness, because the earlier random plans rarely lined walls up. The same commit fixes a garden wall that kept a wall up, short posts beside windows, and four small faults in the panel. A recheck is pending.

**Reviewer evidence that still applies.** 500 random plans with 2,682 overlapping pairs gave no disagreement between plan, 3D and warning text. 5,560 random edits ended in the same drawing as a fresh page. No graphics resources grew over 20 view switches and 50 edits. Orbit measured 16.9 ms p95 and plan feedback 15.4 ms p95, both within their limits.

**INCONCLUSIVE: 3D preview speed.** 14 rounds measured 44.0 to 55.4 ms p95 against the 50 ms limit, on battery with other work running. `main` measured 32.2 to 35.9 ms with its simpler scene. Repeat on mains power with a quiet machine.

**Local PASS at `6cc59d0`.** Lint, types, build, 272 unit tests, 13 recovery checks and the journeys at both sizes.

## 2026-12-24 — Furnished 3D, step 1

On `feat/furnished-3d`, which contains the reliability pass. The steps and limits are in the [phase plan](design/FURNISHED-3D.md).

**Built.** All nine furniture kinds have generated models that match the size and direction of their plan symbols. Rooms have oak boards, or tile where the room name suggests a wet room. Windows have frames and glass, doors have linings and handles, and walls have skirting. The light is brighter with soft contact shading. By default the outside walls nearest the viewer drop to 500 mm while orbiting. This changes only the drawing, not the plan.

**Local PASS on the merged branch.** Lint, types, build, 201 unit tests, 4 speed tests, 13 recovery checks and all browser journeys. The author measured the change on Intel Iris Xe in Chromium 145 at 1440 × 900. Orbit p95 stayed at 16.9 ms. A preview update p95 rose from 28.8 to 35.1 ms against a 50 ms limit. The first 3D open rose from 354 to 440 ms (median of 5). Geometry, texture and program counts did not grow over 20 view switches and 50 edits. Independent verification is pending, and formal hardware performance remains INCONCLUSIVE.

**Independent review at `09dd372`: FAIL.** Opus 5.6 found two blocking faults. Lowering the near walls cut a slot 2.2 m high into an inside wall where another wall met it, and renaming the bathroom changed its floor in 3D only. Both are fixed in `7bda740` with tests that failed first. The same commit fixes a flicker on doors hinged in a corner, wall shade that leaked through rooms narrower than 380 mm, and browser errors after editing during a lost graphics context. A plan with 100 walls, 112 openings and 60 items took 67 to 74 ms per preview. Building its geometry is about a third faster since `e5119d1`, but the browser measurement has not been repeated. A recheck is pending.

**Decided by Yash.** Near walls are lowered while orbiting. Yash has not reviewed the look in depth yet.

**Follow-ups:** The recovery check for plain http deletes `randomUUID` on localhost, so it would miss other functions that need https.

## 2026-12-24 — Reliability pass

[PR #7](https://github.com/yash2484/Architectural-Design-Studio/pull/7) closes the follow-ups listed under the merge reviews below, before the furnished 3D phase.

**What changed.** A stored project that cannot be opened is explained, kept, and can be downloaded or set aside. The browser warns before leaving with unsaved work. A failed save stays explained until a save succeeds. A failed 3D download offers a reload, because Chromium 145 remembers the failure until then. Cancel ends a held drag. A backup too large to import leaves out the oldest undo steps and says so. Door swings report the wall below a window, and furniture no longer flickers where it shares a surface with that wall. CI runs every browser check on the production build. The timing limits are unchanged and run on their own after the other tests.

**First independent review at `eadefe1`: FAIL.** Opus 5.6 (high) showed that a tab could overwrite another tab's project when both had the same revision number, after site data was cleared or a project was set aside. CodeRabbit reported the first case separately. This PR introduced it by reconnecting to storage. Every save now carries a unique mark that is checked with the revision. Both cases, a repeated press on the set-aside button and a project saved before marks existed have browser checks. The review also found a race in one browser check and CodeRabbit found a one-byte error in the backup size. Both are fixed.

**Recheck at `a3b2cca`: FAIL on a new defect.** A fresh Opus 5.6 session (medium) could not overwrite another tab's project in 93 random multi-tab histories with 3,827 operations, and backup sizes matched in 174,780 comparisons. It found that the new mark used `crypto.randomUUID`, which browsers provide only on https and localhost. On a plain http address saving stopped at "Saving…" with no explanation. Marks and new element IDs now use `crypto.getRandomValues`, and any error while saving shows the failed-save notice. A browser check without `randomUUID` covers both and failed before the fix. The check for repeated presses missed a removed guard in 2 of 4 full runs, so it now presses the button at the exact moment of the first save.

**Reviewer evidence that still applies.** 44,241 random histories produced valid backups. 5,619 random layouts matched a sampled door swing area. Four deliberate breakages were all caught by the browser checks.

**Still open, none blocking:**

- A tab still running a build from before marks can overwrite a project if site data is cleared during the upgrade and the revisions match. Reloading old tabs avoids it.
- A tab left open after site data is cleared still says "Saved locally" until its next edit. This was already the case.
- Real storage quota failures, a physical graphics card, a real screen reader and browsers other than Chromium are untested.
- The header is cramped at phone width.
- Formal hardware performance remains INCONCLUSIVE.

## 2026-12-24 — Merge reviews for the workspace and furniture editing

**Independent code review: PASS on both PRs.** Opus 5.6 (high) reviewed `7ace66b` for PR #5 and `9d2d478` for PR #6 in separate worktrees and reproduced no blocking defect. PR #5 held through about 50,000 randomised edits and 10,514 altered backups. PR #6 opened a backup made by the PR #5 build, and its fit checks matched an independent calculation on 21,637 placements. Sonnet 5.6 (medium) separately passed the browser journeys on both revisions.

**CodeRabbit raised 13 comments on PR #5.** Fixed in `d5227f9`: a pending 3D view overriding a later choice of Plan or a tool, an old save error staying after a later save succeeded, unnamed L-shaped spaces losing their label, a 28 px drawing in a 390 px window, study page links lost after a caption change, the office door symbol, and three documentation errors. PR #6 already draws furniture from the active plan. No change was made for a window moved after its enclosure is deleted: one step and two separate steps give the same plan. The renderer replay still uses different furniture corners and display sizes, now stated in its notes, because changing it would require new measurements.

**Corrections from the PR #6 review.** Applying or undoing during a press ends the drag. Ctrl, Cmd or Alt with R no longer rotates furniture. Clicking an item with an unfinished size clears the old error, so Apply works again. `updateItem` now has a unit test for its scope, exact undo and locks. Browser checks for each behaviour failed before the fixes.

**Independent recheck: PASS on `d5227f9` and `463af54`.** A separate Opus 5.6 session (medium) tested nine claims about the corrections against the earlier builds, and all held. Undo during a drag ends the drag only when no preview is showing, because undo is disabled during a preview. Lint, types, build, 151 and 163 tests and the browser journeys passed. PR #5 merged on 2026-12-24 and PR #6 now targets `main`.

**Timing limits are sensitive to load.** Three p95 tests with a 50 ms limit failed intermittently while other work ran on this machine. Alternating runs found no slowdown from PR #6: 100-room identity p95 had a median of 1.7 ms on `7ace66b` and 1.8 ms on `9d2d478` over 54 runs each. Lattice p95 has reached 36 ms on CI, so these tests could fail there too. Formal hardware performance remains INCONCLUSIVE.

**Follow-ups, none blocking:**

- Explain when a stored project fails to load. The page shows "Session only", and the stored data is kept.
- Warn before leaving with unsaved work.
- Keep a failed-save explanation visible when the selection changes.
- Let 3D view retry after a failed download without reloading the page.
- End a held drag when Cancel is pressed from the keyboard. Moving the pointer again currently restarts the preview. Nothing is saved, and Escape clears it. CodeRabbit raised this on PR #6 as its only comment.
- Test browser storage in CI. Only the local browser journey covers it.
- Limit backup size on download to match the 16 MB import limit.
- Detect door swings through windows, and fix z-fighting at sills.
- The header is cramped at phone width, which is outside the current desktop scope.

## 2026-12-21 — Fit below window sills

**Independent review of `c51bbc3`: identity and visual PASS, review and functionality FAIL.** Opus 5.5 xhigh confirmed the quarter-turn, combined edits, placement recovery and fixed companion artwork at both desktop sizes. Moving the sofa down 500 mm let it cross the wall under the south window with no warning. Evidence: `%TEMP%\claude\7b6d036723dbbdcd\99f02cf2-9c31-4d5d-88d9-39dbace8ecb4\scratchpad\evidence\window.log`. Formal hardware performance remains INCONCLUSIVE.

**Local and independent PASS on the correction.** The plan warning and 3D material tests failed before the fix. Fit now includes wall below windows and keeps door and passage thresholds open. The sofa can touch the wall at y=6700 mm. At y=6700.5 and 7000 mm the plan reports overlap. At 7000 mm the scene uses the same warning material as for solid wall. `npm run check` passed lint, types, 161 tests and build (`workspace-DtyMAln3.js`). Chromium 145.0.7632.6 passed the workspace, editing and furniture journeys at 1280 × 800 and 1440 × 900, including the preview hint, warning, outline, Apply availability and Escape. Opus 5.5 xhigh independently passed the correction after 14,000 placement probes and mutation checks, confirming 2D/3D agreement and no false alarms on the original plan. Two low-priority assertions (red outline and preview hint) are covered by browser journeys but not CI unit tests. Door swings through windows remain a pre-existing follow-up; overlapping furniture can show cosmetic z-fighting at the sill. CI is green on `aec1277`. PR #6 still needs a recorded GitHub review and PR #5 must merge first; formal hardware performance remains INCONCLUSIVE.

## 2026-12-21 — Furniture review corrections

**Independent review of `c66d551`: identity PASS, functional and visual FAIL.** Opus 5.5 xhigh reproduced double rotation in 3D and discarded position or orientation after editing dimensions at both desktop sizes. The original browser test checked a half turn and missed this. The reviewer also verified locks, backup round trips and contact versus overlap separately. Evidence: `%TEMP%\claude\7b6d036723dbbdcd\f6d5b78c-5a7d-4f76-abbe-2a1956217383\scratchpad\review\evidence\`.

Yash chose fixed companion art. The workspace draws each measured fixture from its plan state and keeps nightstands, chairs, stools and kitchen details in the reference layer. Scene blocks use the rotated bounds once. Dimensions edit the latest preview, and invalid input keeps the last valid drawing visible while disabling Apply and Enter.

**Local PASS.** `npm run check` passed 158 tests, lint, types and build (`workspace-CVl7bVF_.js`). Chromium 145 at 1280 × 800 and 1440 × 900 passed all three journeys, including a changed 3D image at 90°, retyping the rotated width, nudging then resizing, clearing and restoring a placement field, keyboard placement, fixed companion art and coffee-table badge clearance. The scene test measures the rotated bed at x=350–2350 and y=550–2150 mm. Fresh independent verification pending. Formal performance INCONCLUSIVE.

## 2026-12-20 — Furniture editing checkpoint

On `feat/furniture-editing`, based on `7ace66b`, furniture now uses typed local footprints and quarter-turn orientation in the validated plan. The engine validates item metadata and supported bounds, includes items in lock enforcement, and records create, update, move, rotate, resize and delete edits as plan revisions. Willow's ten measured fixtures retain their footprints and have editable kinds; their vector artwork is drawn in the plan from item state. Wall/furniture and furniture/furniture intersections, including rotated bounds, are advisory in 2D and 3D. The inspector and item gestures preview through `previewProposal`; 3D selections use revision-local ownership maps and dispose shared resources once.

**Local PASS at `c66d551`.** `npm run check` passed lint, strict TypeScript, 156 tests and the production build. The existing 3D chunk-size advisory remains. The integrated browser journeys passed in Chromium 145.0.7632.6 at 1280 × 800 and 1440 × 900. Furniture checks covered catalog placement, cancellation, rotation, resize, preview/apply 2D-to-3D agreement, undo/redo, locked items, keyboard movement, rotated collision feedback and reload persistence. Browser captures are `%TEMP%\opencode\furniture-1280.png` and `furniture-1440.png`. Impeccable's detector found only the existing canvas section's zero-inset full-field background. Its first-viewport check passed canvas visibility and 3D click response at both sizes. The independent review is underway. Formal end-to-end performance gates remain INCONCLUSIVE.

## 2026-12-18 — Architectural editing refinement

Yash tested selection, edits, Apply, duplication, new plans, undo and early 3D viewing and approved this direction. The next phase covers existing wall lengths, clear room dimensions, door handing, snap references and feedback on invalid edits.

**Local PASS.** On `feat/architectural-editing` at base `043ebb3`, `npm run check` passed lint, type checking, 150 tests and the production build. The lazy 3D chunk still triggers the size warning. The 59-file SHA-256 using the method below is `534ba8f2d50adffd2b5f4c243bdc231aa5828b055d1b2f49290bec397ecf817f`. The build references `workspace-Vp6t0y09.js`.

The [editing checks](benchmarks/editing.cjs) and [workspace journey](benchmarks/workspace.cjs) passed in Chromium 145.0.7632.6 at 1280 × 800 and 1440 × 900 in isolated local browser contexts. Shortening the partition to 3350 mm with the top fixed moved the hall wall 200 mm. At 3750 mm the preview cleared, Apply stayed disabled and history stayed empty. The checks also covered half-millimetre clear sizes, renaming and reload, locked doors, backup import, swing warnings, 3D preview matching Apply and changing on undo, and drawing through zoom and Space pan.

The initial corner probe stopped 75 mm short because an axis snap outranked a reachable endpoint. The revised checks cover endpoint priority, guide release and Alt without a pointer move. The 650 mm door advisory now fits above Apply. The original entry badge covered the 7800 mm outside measurement. For all 24 Willow selections at both sizes, the browser found no badge overlap with room text, overall measurements, swing arcs or other badges. Temporary captures include `%TEMP%\opencode\entry-*.png`, `room-*.png` and `handing-*.png`.

Impeccable detect returned no findings. The first-viewport check confirmed canvas and 3D control visibility and click response at both sizes. Its figures check flagged the live 100% zoom readout as sample data; rerunning with `--figures-supplied` cleared that detector check. The wheel check observed 111% after zooming. Formal performance acceptance remains open.

**Independent review, first revision:** identity and functional PASS; visual FAIL because Door 2 width 1300 mm at offset 1100 mm put its badge over Entry. Opus independently ran the local journeys and 234 browser assertions, then checked locks, same-operation width and offset, room dimensions, undo/redo and persistence, 3D, warnings and navigation. Performance INCONCLUSIVE. Review artifact: `%TEMP%\claude\7b6d036723dbbdcd\c7b85148-608b-4e0d-8f1d-e7a1657e0ab5\scratchpad\shots\probe\results.json`.

Added that edited-door state to the browser journey. Moving the width badge now tries both sides of the leaf and keeps it clear of the room text. The updated journey and `npm run check` pass. Both local viewports show Entry unobscured in the furniture-warning state. Source digest now `997d1b77a7d017e9bdd527aa9c36dccf6122a96375a64cffdfbb0321f437aa4d`, with `workspace-B48OvPtm.js`.

**Independent verification on the revised build passed identity and the focused visual check.** A fresh Opus 5.5 reviewer checked Door 2 at 1300 mm wide and 1100 mm offset at both viewport sizes, all hinge and swing combinations, narrow width, Apply, undo and clicking the relocated badge. Bounding boxes with 4 px padding found no intersection with room labels or overall dimensions. Entry and its area label remained legible. At 650 mm the minimum measured gap to a label was 31.9 px. The reviewer confirmed the 59-file digest before and after and the matching built JS asset. Evidence is in `%TEMP%\claude\7b6d036723dbbdcd\a7e087d2-8418-4956-9e91-1074de957b9b\scratchpad\results.json`, `entry-paint.json` and `shots\`. The broad independent functional checks covered the previous build. Performance remains INCONCLUSIVE.

Yash tried the revised workspace and approved continuing to furniture editing. Follow up on displaced door badges over furniture, long room names, and clearer wording for locked walls and invalid moves.

## 2026-12-17 — Editable workspace and linked 3D

Approved sequence: general drafting, openings and rooms, early 3D, then history and spatial feedback. The [workspace](studio/workspace.html) runs at `/workspace.html` alongside the approved studies. On `feat/editable-plan-and-scene`, base `043ebb3`, the first verification target has SHA-256 `dfe28ff0ca5b27064c2a599b5ca577ed7ce41730027ee4f9603cc7d4f90a96aa` (sorted tracked and non-ignored untracked paths under studio, packages, tests, fixtures and package-lock.json; each path followed by file bytes).

**Local PASS for the integrated journey.** `npm run check`: 131 passing tests, lint, types and production build. The lazy scene chunk triggered a size warning. [Browser checks](benchmarks/workspace.cjs) passed in isolated Chromium 145.0.7632.6 contexts at 1280 × 800 and 1440 × 900. Verified drag cancellation, two wall moves, window width and offset, undo/redo and reload, a door edit in 3D, independent alternatives, a blank shell with a partition, room naming, creation and deletion, locks, merge, malformed and valid imports, two-tab conflict, interrupted write rollback and unavailable WebGL fallback. One earlier run reloaded mid-test during development. Replays passed after the server settled. Temporary captures: `%TEMP%\opencode\workspace-*.png` and `scene-*.png`.

**Scene author verification.** The scene entry changed after the first review target. Updated hash `4a0c7e3ee8dc7ad54a893647574efde9e2ad3f7ab39f57a7b6f10091d15efe2c`. Repeated `npm run check` (131 passed) and both workspace browser runs after restoring the dev server at `http://127.0.0.1:5199` (the IPv6 localhost listener served a separate scene probe). The author measured orbit frame p95 16.9 ms at both sizes on Willow in Chrome 158, Intel Iris Xe, DPR 1, 60 Hz, 5 warm-ups and 30 measured drags per size. Context loss and restoration worked; GPU unavailability was simulated. Evidence: `.playwright-mcp/scene24/30-fit-1440.png` and `%TEMP%\claude\7b6d036723dbbdcd\a3706b84-2ceb-4feb-be6a-ca8ec5161820\scratchpad\probe\`. Ray tests covered 11 openings, sills, lintels and floors. Fixed heights: 2700 mm walls, 900 mm sills, 2100 mm opening heads.

**Local storage timing.** [Storage replay](benchmarks/storage.cjs) in isolated headless Chromium 145.0.7632.6 at 1440 × 900 on the dev server, Willow partition ±10 mm, 5 warm-ups then 30 samples: p95 Apply to save acknowledgement 78.6 ms, reload to visible offset control 551.6 ms. The history grew by one revision per sample.

**First independent review: functional FAIL, visual PASS, identity INCONCLUSIVE.** The scene changed during review; 3D observations were on `4a0c7e3e`. Opus verified 19 lock checks and 23 history checks, including simulated quota failure. Clicking a wall or opening lost keyboard focus when the drawing repainted. Evidence: `%TEMP%\claude\7b6d036723dbbdcd\bcc75d67-84b7-4140-966f-9cbfa22d7052\scratchpad\dbg1.cjs`. One topology timing test failed under load and passed on two reruns.

**Independent functional, visual and identity PASS** on `1254dd64f66ea8e890d0076ddda28358b24905ad98d3a27abbd548416e4dc077` (`workspace-DAE6WDbh.js`). A fresh Opus 5.5 verifier checked the same 52-file digest before and after serving the production build in isolation. In Chromium 145 at 1280 × 800 and 1440 × 900, clicking then Shift+Right gave +100 mm instead of the previous 0. Drag then Enter stored x=4150; undo restored 3850. Real clicks and keys also passed for windows, room naming, cancellation, splits, merges, locks, rejected edits and persisted alternatives. The applied 3D frame matched preview exactly and undo restored the pre-edit image. Simulated graphics loss returned to Plan. Temporary servers closed with no repository changes. Evidence: `%TEMP%\claude\7b6d036723dbbdcd\347db5f3-fe82-4aaa-834d-72354dfcceca\scratchpad\review\`.

**Local follow-up PASS** on `9184952676027fd658ee4549ad8496c7f781f30c4aab3920bf516e9e920189ff`. Reproduced lost focus after Lock and Delete and enabled 3D during context loss. Focus now follows the replacement lock button or Apply for deletion/name release. 3D is disabled until context restoration. The extended browser journey passed both sizes after failing before the fixes; `npm run check` passed 131 tests, lint, typecheck and build. The independent verdict above predates these two minor fixes.

**Full performance gates INCONCLUSIVE.** [Renderer replay](design/RENDERER-REPLAY.md) supports SVG provisionally. The synthetic frame callback is not physical presentation. Full editor latency and actual storage quota exhaustion still need evidence. Scope: one orthogonal level, fixed-height 3D openings, stationary 2D reference furniture and footprint overlap warnings. No automatic opening remap across junctions. No AI layout generation in this slice.

## 2026-12-17 — Phase 2.1 interactive editor study

[PR #4](https://github.com/yash2484/Architectural-Design-Studio/pull/4) merged at `a1094fe`. The [review journey](design/EDITOR-REVIEW.md) runs at `/editor.html`. The original DXF study remains at `/`. Willow and the office each support one wall, a fixture-specific fit check and in-memory offset history. The library and suggestion are examples. The [drawing conventions](studio/DESIGN.md) describe the prototype.

The initial independent review passed the functional journey but failed design finish. Typing 400 one key at a time left a +40 mm preview, floating panels hid Bedroom 1 and the live detector flagged three button dividers. Invalid typing now restores the pre-edit preview. Tools replace Properties, and history compares with the applied wall. The catalog uses individual symbols. The live detector returned no findings after the divider changes.

Local `npm run check` passed 114 tests, lint, types and both HTML builds. Chromium 145.0.7632.6 at 1280 × 800 and 1440 × 900 passed drag, typed correction, keyboard preview, cancellation, invalid typing from 0 and +200, panel placement, history, suggestion and office checks. The first viewport check confirmed a visible canvas and responsive stepper at both sizes. The initial 1,002 whole-mm samples preserved total area and expected gaps. Temporary captures: `%TEMP%\opencode\editor21-*.png`. Independent recheck and visual approval pending.

**Independent recheck at `043ebb3`: functional PASS, design finish FAIL.** After a rate-limited attempt, a fresh Opus 5.5 reviewer confirmed all eight scenarios at both sizes. At −200 mm, white warning text appeared on a translucent background over the door swing. Evidence: `%TEMP%\claude\7b6d036723dbbdcd\792fce7d-7e8b-4da9-b53b-5e9ea0be34aa\scratchpad\shots\1440-26-shortfall-crop.png`.

The warning now sits above the swing. Only the bed footprint uses translucent fill. Added a Home-key review case and restored tabular numerals. At both sizes `%TEMP%\opencode\check-warning-21.cjs` reproduced the original failure and then confirmed white on solid `#a22e18` for both warnings, with the shortfall label clear of the wall and swing. The browser walkthrough and `npm run check` passed again (114 tests).

**Independent verification: functional PASS, design PASS.** A fresh Opus 5.5 reviewer verified `043ebb3` plus the editor CSS, study drawing and review journey diff `ab5107a09f64c8661cd116471e62075a35c2c3a8`. All nine scenarios passed in Chromium at 1280 × 800 and 1440 × 900. The −200 mm warning measured 7.14:1 contrast in both modes and cleared at −150 mm. Invalid `400` restored the starting offset, history compared against the applied wall, and office net area stayed 57.82 m². Live detector scans returned no findings. No repository or server changes by the verifier. Evidence: `%TEMP%\claude\7b6d036723dbbdcd\65c8e466-038e-4309-b312-ce16ca473f37\scratchpad\` (`results2.json`, `shots\`).

Owner approved the visual starting point and revised sequence: general 2D drafting, editable openings and rooms, linked 3D feasibility, then local history, alternatives and feedback. Non-blocking observations: detached door marker, tight overlap-label spacing near the handle, small warnings at 75% zoom and inconsistent minus glyphs.

## 2026-12-17 — Phase 2.0 architecture readiness

The [readiness study](design/PHASE-2-READINESS.md) proposes keeping geometry per level and coordinating alternatives and multi-level changes in the project document. The first release stays residential. The Phase 2.1 handoff ties precise editing, spatial reasoning and decision feedback to the same Willow wall movement.

On `da30889` plus the local design files, `node design/scratch/readiness.mjs` passed on Node 24.22.3. Willow showed a 50 mm bed overlap at +300 mm and a 50 mm gap at +200 mm. The two-floor experiment rejected inconsistent divider positions and a locked upper room. The office retained two groups of six desks while its main room lost 1.18 m². The experiment uses in-memory coordination and adds no production capabilities. `npm run check` passed 111 tests, lint, types and build. Local Markdown links resolved.

Opus 5.5 xhigh returned **PASS** for both architecture review and experiment verification on the working tree above `da30889`. Reviewed Git blobs were `e52d4564` (project), `8c8bbf0a` (study) and `2f7d698d` (experiment). The reviewer reproduced the script, checked the measurements by hand and passed 22 independent public API checks. The reviewer also confirmed that the plan engine accepts furniture overlaps, so the editor needs a separate fit check. The reviewer ran lint, type checks and 111 tests. The author ran the build.

After review, the document clarifies ID scope, floor coordination alternatives, the single-edge limit of the reserved stair bay and the open question of slab voids. The Phase 2.1 checkpoint uses live Willow geometry with SVG and requires visual approval. The production renderer decision follows the unit 03 comparison.

## 2026-12-16 — Independent Phase 1 review and unit 02 acceptance

Opus 5.5 xhigh returned **PASS** for both non-author review and unit 02 acceptance on `eac3b889f03a030431e0f965f823f42dc34f1f8b` against `6de0750`. [GitHub Actions](https://github.com/yash2484/Architecture-project/actions/runs/49747797601/job/153251547174) passed on the same revision. CodeRabbit skipped. Yash approved [PR #3](https://github.com/yash2484/Architecture-project/pull/3) for merge. The merge commit `da30889` on `main` has the same file contents as the reviewed revision. Phase 2 starts with a visual review of the whole-home editor.

- `npm run check` passed lint, type checks, 111 tests and the build. The reviewer verified 63 hand-calculated cases covering units, winding, offsets, T/X splits, rectangle and L edits, merges, openings and locks. Moving windows could not silently change enclosed sides. All 468 targeted cases matched expectations, including safe edits and explicit remaps.
- The reviewer compared 23.9 million intersection queries with the full-span shortcut disabled and tested 55,703 proposals with each optimization disabled separately. No differences surfaced. An independent overlap calculation found no unintended room or window transfers among 21,768 accepted proposals from 44,611 attempts.
- At 1440×900 and 1280×800, Willow's bedroom areas changed from 12.92/13.94 to 13.60/13.26 m² at +200 mm. Net and gross held at 82.20/92.80 m². The downloaded DXF showed the expected partition faces at 4000/4100 mm, three 900 mm doorways and a byte-identical reset. Desktop CAD interoperability remains **INCONCLUSIVE** because the reviewer used a parser. The Chromium build was unrecorded. The first load returned a favicon 404.
- Seven fresh `npm run bench:plan` runs met the 50 ms p95 limit for 200 walls. Moves took 4.252–7.095 ms, replacements 5.081–7.722 ms and replacements with 197 windows 5.349–8.728 ms. These command timings came from an i7-1265U running Windows 11 build 26300 and Node 24.22.3 on battery in Balanced mode. Earlier local runs lack power data.
- `main` has no comparable benchmark. Across 15 processes per revision, median move p95 rose from 4.20 ms on `b8a5573` to 5.15 ms (+22.6%). The reviewer traced the increase to continuity checks in `ec78381`. The two batches differed (+38% and +4.5%), so the size of the slowdown remains uncertain. Keep the checks and record power mode in future comparisons.

One product question remains open. Should a stationary window require a remap when rebuilding moves the enclosed space to its opposite side? The engine permits this if the original room was unnamed or its name was released. The reviewer found no violation of the moving-window rule.

The reviewer stopped the temporary server and left the existing server running. Four downloaded DXFs remain in the ignored `.playwright-mcp/` directory. Temporary evidence includes `oracle.log`, `diff-api.log`, probe scripts, benchmarks and browser captures under `%TEMP%\claude\7b6d036723dbbdcd\90c61747-4895-443d-9291-132a2a069c17\scratchpad\rev\`.

## 2026-12-16 — Moving windows across enclosure boundaries

Opus 5.5 xhigh independently passed unit 02 acceptance on `ec78381` but returned **FAIL** on review. Reusing a host ID let a moving window gain or lose an enclosed side when its previous room was unnamed or released. The opposite-facade regression failed locally in both axes and host directions. Moving openings now require a remap for a change in enclosure on either side. Tests include swaps, a detached shed, a freestanding wall, explicit remaps, a stationary window gaining a sunroom, and direct and rebuilt wall expansions.

Direct moves now validate every retained room. Full-span partitions gave distinct scanline cache keys for identical cuts. Reusing those cuts for lines strictly within the common span reduced median p95 from 20.085 to 16.675 ms over six interleaved pairs against `ec78381` on the 200-wall workload. With 197 windows, median direct-move p95 was 26.996 and 26.336 ms respectively. The comparison used the benchmark loop with two direct-move cases in fresh Node processes. Power state was unrecorded.

Local verification passed 72 focused tests and `npm run check` with 111 tests, lint, types and build. Seven fresh `npm run bench:plan` processes measured 15.152–18.537 ms p95 for moves, 13.338–20.028 ms for replacements and 21.988–26.225 ms for replacements with 197 windows. Independent recheck pending.

## 2026-12-16 — Continuity across wall edit commands

Opus 5.5 xhigh passed unit 02 acceptance on `09060f4` but returned **FAIL** on review. A delete plus move skipped opening validation, and floor lost to a wall or outdoors could hide a transfer. Local tests reproduced both. Every wall edit now compares the original and final plans. The room and opening checks use full containment to recognize a pure merge or expansion. Partial loss triggers the contribution comparison even if the missing floor no longer belongs to any enclosure.

The regression matrix covers four orientations, existing and newly built closets, label release, command order, remote edits, explicit remapping and half-millimetre floor loss. All 68 focused tests passed. `npm run check` passed 107 tests, lint, types and build. Seven fresh Node 24.22.3 benchmark processes measured 14.845–19.804 ms p95 for moves, 13.773–25.150 ms for replacements and 21.606–26.218 ms for replacements with 197 windows. Direct moves now include the enclosure comparison. Power state was unrecorded. Independent recheck pending.

## 2026-12-16 — Finished floor beside retained openings

Opus 5.5 xhigh passed unit 02 acceptance on `b8a5573` but returned **FAIL** on review. An enclosed closet could preserve the junction beside a window while the room serving it changed. A regression reproduced the transfer. Retained openings now share the room identity overlap check on each enclosed side, including unnamed and released spaces. The tests cover 300 and 600 mm closets, a 600 mm deep strip room, explicit remaps, and separate merge and split revisions.

Local `npm run check` passed 102 tests, lint, types and build. The closet matrix exercises crossings, safe edits and explicit remaps across four orientations, three room-label configurations and three enclosure shapes. Seven fresh Node 24.22.3 processes measured 3.637–6.298 ms p95 for moves, 5.915–11.550 ms for replacements and 7.361–11.348 ms for replacements with 197 windows. All passed the 50 ms threshold. Power state was unrecorded. Independent recheck pending.

## 2026-12-16 — Opening continuity beside dangling walls

Opus 5.5 xhigh independently passed unit 02 acceptance on `a654aee` but returned **FAIL** on review. A 100 mm stub at the former partition position hid a crossing past a retained window. The regression failed locally on that revision. Each enclosed side now uses the same separating edges as room identity. Unfinished sides retain their full junction checks. Regression cases include unnamed rooms, a released name, short and long stubs, a safe same-side edit and explicit remapping.

Local verification passed 58 focused tests and `npm run check` with 97 tests, lint, types and build. Reusing the face locator, enclosure geometry and continuous host spans avoids repeated searches. In five fresh local Node 24.22.3 processes per version, 197-window replacement p95 ranged from 34.357–37.799 ms before to 21.343–25.909 ms after. Direct moves measured 13.620–16.234 ms and replacements without windows 15.869–27.280 ms after the change. All were below 50 ms. Power state was unrecorded. Independent recheck pending.

## 2026-12-15 — Verify both sides of retained openings

Opus 5.5 xhigh review **FAIL** on `be0344d`. Reproduced two silent transfers: a replacement partition jumped an opening on an untouched host, and a renamed divider shifted by 1 mm bypassed the host-slide guard. Rebuilds now check the rooms and junctions beside each retained opening. Regression cases include unnamed rooms, unfinished walls, remapping and a house translated independently of a garden wall.

Local `npm run check` passed (96 tests, lint, types and build). Five Node 24.22.3 benchmark processes measured 4.089–6.579 ms p95 for moves, 6.704–9.733 ms for replacements and 11.563–16.988 ms for replacements with 197 windows. Independent recheck pending.

## 2026-12-15 — Replacement opening continuity

Opus 5.5 xhigh on `ecb57e4`: unit 02 verification **PASS**, review **FAIL**. Direct moves passed 256,100 probes, but rebuilding the north facade moved a window from Living into Bedroom in all 128 crossing cases. Reproduced with an equal-length host sliding 1500 mm past the fixed divider. The replacement check now compares opening travel with surviving perpendicular runs and fixed junction positions, even if a run ID is reused elsewhere. Tests include exact clearance, explicit remapping and a whole-plan translation.

Local checks: 54 focused and 93 full tests passed, lint, types and build passed. Five Node 24.22.3 benchmark runs measured 4.275–5.695 ms p95 for moves and 7.144–10.075 ms for replacements. Independent recheck pending.

## 2026-12-15 — Carried openings and replacement benchmark

Opus 5.5 xhigh independent review **FAIL** on `c2a79a6`: extending the west wall by 1199 or 1500 mm carried a north window through the partition into Bedroom. Identity passed the 6,480-case masking sweep. The verifier also passed 576 raster comparisons, the Willow drag, keyboard cancellation and DXF restore journey at two viewport sizes, and ten direct-move runs (4.08–6.00 ms p95).

The new engine test reproduced the silent transfer. Moves now check junction travel relative to the opening, including when the directed start moves. The regression covers safe clearance, both host directions and explicit remapping. Proposal-local scanline reuse reduces repeated work for named rooms. `npm run check` passed with 92 tests. Seven fresh `npm run bench:plan` processes on Node 24.22.3 measured 4.062–6.009 ms p95 for moves and 6.572–10.800 ms for replacements (200 walls, 197 named rooms, five warm-ups and 30 samples per operation). Both paths enforce the 50 ms target. Independent recheck pending.

## 2026-12-15 — Phase 1 enclosure continuity

Local integration: `npm run check` passed (91 tests, lint, types and build). Seven fresh `npm run bench:plan` processes on Node 24.22.3 measured 3.932–6.262 ms p95 with the existing 200-wall, 197-room workload and 50 ms budget.

Opus 5.5 xhigh reproduced the slowdown by restricting the process to one efficiency core. In ten interleaved runs per version, median p95 went from 61.2 ms (9 misses) to 15.2 ms (0 misses) with the performance patch alone. Default scheduling went from 18.8 to 6.6 ms median p95. The profiler found all-pairs wall scans and repeated optimizing compilation. Wall bands now index perpendicular runs and hosted openings, and face queries share a numeric grid builder. A separate constrained run still reached 64.6 ms. Scheduling on the original review machine was not recorded. These are command timings, not a browser latency guarantee.

Independent Opus 5.5 xhigh review **FAIL** on `c857fc3`. Removing an unrelated partition or adding a stub cancelled a crossing in the wall counts. Both accepted an invalid proposal locally. A third probe showed the reverse: a remote merge blocked a valid local split. The reviewer also measured 55–84 ms p95 across seven 200-wall runs, exceeding the 50 ms budget.

The replacement guard now uses edges separating distinct faces, checks the nearest enclosure boundaries on either side of each anchor and handles a proven common translation separately. The identity matrix includes both axes, explicit reassignment, a stub at the original position, a corner on the scanline and renamed, subdivided translated walls. Local public-interface sweep: 64 combinations of remote additions/deletions × four orientations × two directions of change. All 256 crossings rejected and all 256 same-side replacements accepted. The 52 focused tests passed. Independent recheck pending.

## 2026-12-15 — Replacement and query regression checks

Local verification of the corrections following `e90bb9a`: lint, strict type checking, all 83 tests and the build passed. The separate 200-wall, 197-named-room benchmark measured 8.343 ms p50 and 17.655 ms p95 on Node 24.22.3 (five warm-ups, 30 measured edits). This measures a single partition move, not the cost of replacing the entire plan. Independent verification of this revision is tracked on [PR #3](https://github.com/yash2484/Architecture-project/pull/3).

## 2026-12-15 — Named-room identity review and benchmark

Opus 5.5 returned **PASS** on `fff29a7` for the create-and-move transfer and released-neighbor fixes. That revision's benchmark had no room identities. `bench:plan` now measures 200 walls with 197 named rooms. Single-wall drags and compound proposals both run identity validation when rooms are named. Unchanged boundaries skip overlap comparisons.

Review **FAIL** at `e90bb9a`: rebuilding an unrelated wall could mask a segmented divider crossing, and a shortened replacement host could displace a window. Both reproduced in the identity matrix. The correction compares boundary counts across anchors and requires explicit opening remaps unless both host endpoints translate equally. Large spatial queries now scan actual faces instead of unbounded empty cells.

## 2026-12-15 — Room identity after a turned partition replacement

Independent re-review failed at `5f4c370`. Stepped junctions passed 609 independent probes, but a bent replacement still transferred the Study name into a neighboring space. The new regression reproduced this on the original revision. A replacement that splits and joins rooms now compares finished floor overlap before carrying a name forward. Explicit reassignment remains available. All 66 local tests, lint, strict type checking and production build passed. Independent re-review is pending.

## 2026-12-15 — Phase 1 review corrections

Independent code review **FAIL** at `2405848`. A stepped T double-counted 5,000 mm² and a stepped X omitted 10,000 mm² in the review fixtures. A numerical move or replacement could carry the Study label across its partition. Both defects escaped the earlier acceptance probes.

Wall bands now subtract the occupied width on each side. Anchor checks cover numerical moves and replacement runs. Additional checks cover lock changes by ID reuse, zero moves, fully covered stubs and missing wall endpoints. All 63 local tests, lint, type checking and the production build passed. The 200-wall command measured 11.155 ms p50 and 25.711 ms p95 with five warm-ups and 30 samples on Node 24.22.3. Independent re-review is tracked in PR #3.

## 2026-12-15 — Phase 1, single-level geometry

**Independent local PASS** for unit 02 at `5f379b9` against `6de0750`. A non-author verifier used a clean checkout on Windows, Node 24.22.3 and an i7-1265U. `npm ci` and `npm run check` passed, including 54 tests and the production build. The original branch had no general edit benchmark. `npm run bench:plan` measured 200 walls over five warm-ups and 30 edits at 8.509 ms p50 and 14.151 ms p95, below the 50 ms target.

Independent rectangle and L measurements, split and merge, crossings and 11 invalid or locked edits passed. Chromium 149 at 1440 × 900 and 1280 × 800 showed 82.20 m² net and 92.80 m² gross. A +200 mm move put the DXF partition faces at 4000 and 4100 mm while keeping a 900 mm door. Reset restored a byte-identical export. Local verification artifacts include `a71.mjs`, `a71.py` and `a71-{base,move,reset}.dxf` in the OpenCode temporary directory.

The 9,801-room lattice initially failed at 184 ms p95. A direct calculation for full-span grids brought that 200-wall topology test to 12.51 ms p95 locally. Adding an isolated wall forces the general path and the independent run measured 73.19 ms p95. Track this limit for dense irregular designs. The 200-wall edit result does not predict browser frame time. See the [engine notes](packages/plan/README.md) for constraints. Next is the drawing and gesture comparison for Phase 2.

## 2026-12-15 — Willow House and DXF exchange

**Local PASS** for the bounded study at `776fe63` against `a9336ae`. All ten tests, strict type checks, lint and build passed. An independent verifier used Chromium 149 at 1280 × 800 and 760 × 800 to exercise drag, Escape, keyboard input, clearance thresholds, layer toggles and file exchange. The narrower layout scrolls vertically.

The verifier measured the browser download with ezdxf 1.4.5. Moving the partition +200 mm shifted the faces from 3800/3900 to 4000/4100 mm. The inside span remained 11,200 mm and the bedroom doorway 900 mm. Reimport displayed 150 lines and skipped none. Returning preserved the previous export byte-for-byte. An unscaled file required unit selection and a circle-only file was rejected. Local evidence files in the verification scratch directory include `776fe63-desktop.png`, `776fe63-reference.png` and `776fe63.dxf`.

**INCONCLUSIVE** for desktop CAD interoperability. An independent file reader verified dimensions, but the target drafting application still needs a check. This study brings line exchange forward while the general geometry kernel, editable CAD reconstruction and the production renderer decision remain open.

## 2026-12-14 — Unit 01, interactive bedroom fixture

**Local PASS** at `c441f5b` against scaffold `d9be6c0`. An independent non-author verifier used a clean Windows clone with Node 24.22.3 and npm 11.19.1. Installation took 5.08 s and lint, type checking, three tests and production build took 11.78 s. The scaffold had no runnable baseline.

Chromium 149 at 1440 × 900, 1280 × 800 and 760 × 800 showed the expected 26.86 m² combined usable area. Keyboard and pointer edits, boundary checks at −151/−150 and +250/+251 mm, and reset all passed. The narrow layout requires scrolling to reset. A 1 mm change to the bed position in the disposable clone caused two expected test failures. The verifier stopped the server and left the original checkout intact.

Hosted CI timing and review remain separate gates. Next is unit 02, the shared plan kernel. The current SVG study is a fixed example for testing measurements and tooling.

## 2026-12-14 — Language strategy

[Decision 001](PROJECT.md#001--start-with-strict-typescript-and-specialize-by-workload) records the strict TypeScript foundation and when to evaluate Python for architectural intelligence or Rust via WebAssembly for browser computation. Both remain future options.

## 2026-12-14 — Repository setup

The owner approved the [design direction](design/DECISION-BRIEF.md). The [repository map](README.md#repository-map) defines the initial workspace boundaries.

Local checks confirmed that `npm pkg get name private --workspaces` found all five private packages. `git remote -v` showed the requested GitHub repository for fetch and push. `git ls-remote origin` returned no refs. `git check-ignore` matched local environment files, dependencies, build output and design-tool state.
