# Architectural Design Studio

The [approved direction](design/DECISION-BRIEF.md) starts with single-level whole-home design on desktop. The first useful journey runs from a household brief through a dimensioned layout, a furniture fit check and 3D inspection to a saved alternative and printable concept sheet.

## First release

Generate rectangular two- and three-bedroom concepts with one shared bathroom. Support manual orthogonal outlines including L shapes. Users can edit openings, lock boundaries, review suggested changes and undo an accepted change in one step. Keep projects local with a portable backup. Label exports as conceptual designs requiring professional review.

Multi-floor plans follow the single-level baseline. Tablet editing, plan recognition and hosted collaboration are future scope.

## Order of the next features

Agreed with Yash on 2026-12-25. Steps 1 to 3 are done. On 2026-12-26 Yash asked for step 4 to follow the walk, after a review of the whole interface. Numbers in brackets are the units of the [delivery plan](design/DECISION-BRIEF.md#10-pstack-delivery-plan-and-evidence).

1. **Ground, light and speed in 3D (08).** Done. Step 4 of [Furnished 3D](design/FURNISHED-3D.md#steps).
2. **Select and edit in 3D (08).** Done. Step 5.
3. **Walk through at eye level (08).** Done. Step 6, with the independent check of the whole furnished phase.
4. **Easier to use.** Done. See below.
5. **Suggested layouts (07).** Done, with the rest of step 4. Enter a size and the rooms needed, and get up to three checked layouts to edit.
6. **More realistic 3D and walk.** On 2026-12-27 Yash put this first and approved surfaces and plants to begin with. Daylight, an evening mode, seven lights and a mirror followed. Done and merged on 2026-12-28. Steps 8 to 10 of [Furnished 3D](design/FURNISHED-3D.md#steps).
7. **Switches and sockets.** Built, and waits for its review. [Design](design/SOCKETS.md). On 2026-12-31 Yash chose the view of the wall below the plan and plates as in India, with those of other countries later.
8. **Assisted design (09).** Ask for a change in words, see it before and after, and accept or reject it. [Planned](design/WORDS.md) with its cost, not built. Needs approval for a paid language model.
9. **Hand over (10).** A printable sheet, a picture and a DXF drawing for CAD, in millimetres or in feet and inches.
10. **First users and release (11).** Five people try it without help. Publishing needs its own approval.
11. **Two versions side by side (10).**
12. **Realistic pictures of the inside.** Still images from the same plan. The first Blender test of the living room was well received.
13. **The outside, designed again.** An apartment has its building and a street since 2027-01-02. The house is open, until Yash picks one of the references. See below.
14. **Two levels with stairs,** then irregular sites, roofs and terrain. Yash moved stairs, lifts, shared corridors and buildings with several homes to this step on 2027-01-02. The order proposed for it, with the requirements still to be worked out: (a) two levels with a fixed stair bay kept clear on both floors, a real opening in the upper floor and walking up in 3D; (b) movable stairs, straight, L and U; (c) an optional home lift that uses the same kind of bay, with the shaft size entered by the person because it depends on the maker; (d) whole buildings, with several homes on a floor and a shared corridor, stairs and lift, to be specified before they are built. A [plan](packages/plan/model.ts) holds exactly one level today, so step (a) touches drawing, saving, undo, areas, 3D and walking.

On 2026-12-29 Yash put steps 9 and 10 first. Everything else on the list comes after the first release. Changes in words may later become a paid part. That would need accounts and payments, which are not planned yet.

### The first release

1. The printable sheet, feet and inches, and DXF. Done and merged on 2026-12-29.
2. Test on real phones, Safari, Firefox and a weaker laptop.
3. Check accessibility with a real screen reader.
4. Five people try it without help. Four of them should finish a home in 15 minutes.
5. Prepare the site. The bare address opens the studio, and a first visit loads within 5 seconds at 20 Mbps.
6. Publish as a free beta, after Yash approves it.

**Where to publish:** Vercel, agreed with Yash on 2026-12-29. He sets it up himself or asks for it. `vercel.json` holds the build settings, so an import needs no others. Importing the repository publishes it at once. The studio is 1.2 MB of files, and Vercel builds a preview for each pull request and can later run the one small function that [changes in words](design/WORDS.md) need. Its free plan allows [personal, non-commercial use](https://vercel.com/docs/limits/fair-use-guidelines) and [100 GB of traffic per month](https://vercel.com/pricing). As soon as the studio earns money it needs the plan for $20 per month. Cloudflare is the alternative then: it [does not charge for or limit requests for files](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). Moving between the two is easy while the studio is only files.

A second example home comes with steps 1 and 2: an apartment with five bedrooms, a hall and a kitchen (5BHK). It shows how the studio copes with a larger plan and with a home inside a building.

### Easier to use

The [UX review](design/UX-REVIEW.md) lists each finding and the change for it. On 2026-12-26 Yash chose what comes first.

**Now, in one pull request:**

1. **The walk.** Walk becomes the third view beside Plan and 3D, and a selected room gets its own button. A small plan in the corner shows where the visitor stands and looks.
2. **The plan's name.** A menu beside it renames, copies and deletes the plan.
3. **A clear first screen.** Someone new sees what the studio does and how to begin. Someone who has used it before can skip it, and does not see it again.
4. **Clear messages.** They name the object, the change and the next step.

**After that:**

5. **An easier start from a blank plan.** A rectangular first room, and walls that continue from corner to corner.
6. **Phones and tablets.** Looking comes first, so a swipe never moves a wall. Pinching works in Plan. Yash asked for a joystick to walk with on a phone.
7. **Small points in the walk,** then an independent check of the phase.

The first four are merged with PR #12. On 2026-12-26 Yash asked for points 5 to 7 to come in one pull request with the suggested layouts, so that there is one review for both.

### The outside

Yash rejected the first outside test on 2026-12-25. The roof looked unnatural, the tree and grass were weak, and the home may be an apartment or a holiday rental instead of a house. None of that test is kept.

Start with the kind of building, because it decides what there is to show. An apartment needs a front door on a corridor, neighbours behind some walls, a floor height, perhaps a balcony, and a view through the windows. A house needs a roof, a facade, an entrance and a garden. A holiday rental can be either one, so it describes the use and not the building. The plan stores none of this yet. Yash approves pictures of an apartment and a house before anything is built into the studio.

On 2026-12-27 Yash described what it should be. An apartment looks out on a city or housing complex from its floor. A house stands alone with a plain backyard. Both should look real, with textures, cut-out leaves, color grading and soft light, and without the earlier jungle. He found the first pictures too basic. The [second vision](design/OUTSIDE.md) waits for his yes.

## CAD import and export

The studio should support a two-way handoff with architectural drafting tools. Plan for this during geometry work. Keep model coordinates separate from screen coordinates, preserve real dimensions and orientation, and retain the transform between drawing origin and local plan origin. Ask for a known measurement when units are missing or ambiguous.

Proposed sequence after the initial editor:

1. Export a 1:1 2D DXF drawing with separate layers for walls, openings, furniture, labels and dimensions. Reopen it in a second CAD application and measure a known span and door width. Done on 2026-12-29 with LibreCAD 2.2.0. AutoCAD is not tested.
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
