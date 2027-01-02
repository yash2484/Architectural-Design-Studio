# Architectural Design Studio

Draw a home in your browser, furnish it, edit it in 3D and walk through it at eye level. You work on one plan, and both views show it.

![Banyan Apartment in the 3D view, with a sofa selected](design/pictures/banyan-3d.webp)

**[Open the studio](https://architectural-design-studio-iota.vercel.app)** in a desktop browser. It is an early version. It needs no account, and your projects stay in your browser.

## Run it yourself

You need Node.js 24.22.3 and npm.

```sh
npm ci
npm run dev
```

Open <http://localhost:5173>. Vite prints another port if 5173 is taken.

## A short tour

1. **Open a home.** The first screen offers Willow House, with two bedrooms and 82 m², Banyan Apartment, with five bedrooms and 244 m², a blank plan and suggested layouts.
2. **Ask for layouts.** Choose **New plan** in the menu beside the plan's name, then **Suggest layouts for my rooms**. Enter a size and answer three more questions to get up to three furnished plans. **More layouts** looks for others, and **Open this layout** saves the one you like as a plan you can edit.
3. **Change a wall.** In Plan, drag a wall, or click its blue dimension and type a length. The floor areas follow, and the change is saved at once. The arrows beside the plan name undo and redo it.
4. **Switch to 3D.** Click a sofa, then drag it. Press R to turn it or Ctrl+D to copy it.
5. **Pick finishes.** Choose **Colours**, then click a room for its floor and walls, or an object for its fabric, wood or worktop.
6. **Plan switches and sockets.** Choose **Sockets**, then **Suggest for the whole home**. Click a mark to see its wall and change its height or its switches.
7. **Walk through it.** Choose **Walk** at the top. Click a floor to go there, or choose a room from the list. Drag to look around and press Escape to leave. The small plan in the corner shows where you are, and a click on it takes you there. **Evening** turns the lamps on.
8. **Trace a plan you have.** Open a blank plan, choose **Files**, then **Import floor plan**, and draw the walls over a picture of it.

The [guide](studio/GUIDE.md) covers each tool, keyboard control and file format.

| Plan | Walk |
| --- | --- |
| ![Willow House as a dimensioned floor plan](design/pictures/willow-plan.webp) | ![The Banyan dining room at eye level](design/pictures/banyan-walk.webp) |

### Suggested layouts

![Three suggested layouts for a home of 11 by 8 metres, each with its plan, areas and drawbacks](design/pictures/suggested-layouts.webp)

The studio compares arrangements of rooms, furnishes them and shows only plans that pass its checks for room sizes, windows, doors and walking space. Each card gives the areas and names what you give up. This is a search by fixed [rules](packages/layout/README.md), without an AI model, and it runs in your browser.

It handles rectangular homes with one level, two or three bedrooms and one bathroom. Large homes come out sparsely furnished. The rules hold planning values, not a building code.

### Switches and sockets

![Willow House with its switches and sockets, and the wall of a selected switchboard seen straight on](design/pictures/sockets.webp)

**Sockets** suggests switches and sockets for the furniture in a home. Lines lead from a switchboard to its lamps, and the wall below the plan shows its height. In an evening walk the switches work.

### On paper

![Willow House on an A4 sheet at 1:75, with measurements, a scale bar and a list of rooms](design/pictures/sheet.webp)

**Export** puts the plan on one sheet at the largest standard scale that fits, such as 1:75, or 1/8" = 1' in feet. Print it, save it as PDF or PNG, or give an architect the DXF drawing.

### On a phone

![Willow House on a phone: a wall selected in the plan, the 3D view and the walk](design/pictures/phone.webp)

The studio is made for a desktop first. On a small screen you can still view, edit and walk through a plan by touch.

## What works today

| Area | What you can do |
| --- | --- |
| Suggested layouts | Enter the size of a home with two or three bedrooms, and compare up to three furnished plans with their areas and drawbacks |
| Plan | Start with a room by its size, drag out more rooms, draw and move walls, type a size on the drawing, add doors, windows and passages, and name rooms |
| Trace | Put a PNG or JPEG of a floor plan behind the drawing at its real size, and draw the walls over it |
| Furniture | Place 46 kinds of object with a preview that finds the wall, search them by name, and see a warning when one overlaps a wall, a door swing or another object |
| 3D view | Select, move, turn, copy and delete furniture, and edit walls and openings by number |
| Walk | Start at the best view of a room, go outside through the front door, and explore at eye level with the keyboard, a mouse or touch, with walls and furniture in your way as in a real home, and a small plan to find your way, by day or in the evening with the lamps on |
| Apartment | Say that a home is an apartment. It then stands on the third floor of a building that follows your plan, with a landing at the front door and a street outside the windows, by day and in the evening |
| Finishes | Choose floors, walls, fabrics, woods and worktops for each room and object |
| Switches and sockets | Get them suggested for your furniture or place them yourself, see each wall straight on, choose what every switch turns on, and get told when furniture hides a socket. Plates are the Indian kind |
| Units | Read and type every length in millimetres, or in feet and inches |
| Print | Put a plan on A4, A3, Letter or Tabloid at a true scale, with measurements and a list of rooms, or save it as a picture. Homes with switches and sockets get a numbered page for the electrician |
| Projects | Keep several plans, rename, copy and delete them, undo and redo after a reload, and download or open a JSON backup |
| Compare | See two plans side by side in Plan or in 3D, with their floor areas and a numbered list of what is different |
| Phones and tablets | Swipe and pinch the plan, tap to select, and walk with a stick on the screen |
| CAD | Save a plan as a 1:1 DXF drawing with walls, doors, windows, furniture, rooms, switches and measurements on layers of their own |

## What comes next

You can draw, furnish, edit, walk through, print and save a home today. Next are tests on real phones, in other browsers and with five people who have not seen the studio before. They decide when it stops being an early version.

[PROJECT.md](PROJECT.md#order-of-the-next-features) has the full order after that. It includes [changes asked for in words](design/WORDS.md), houses with a real outside and homes with two levels.

## How it works

```mermaid
flowchart LR
  A[Edit in Plan or 3D] --> B[Plan engine]
  B -->|invalid| D[Message, plan unchanged]
  B -->|valid| C[Both views follow]
  C -->|Saved at once| E[Project history in the browser]
  E --> F[JSON backup]
  E --> G[Sheet, picture and DXF]
```

The [plan engine](packages/plan/README.md) stores walls, openings, rooms and furniture in millimetres. It finds the rooms from the connected walls and checks each edit before the studio saves it. Edits in 3D go through the same engine, so moving a sofa there saves the same plan as moving it in Plan.

- **TypeScript and Vite** for the app, with no interface framework.
- **SVG** for the plan and **Three.js** for the 3D view. Code generates the furniture models and their textures. The street around an apartment is [twelve rendered pictures](design/street/README.md), loaded when a walk needs them.
- **IndexedDB** for projects and their history.

### Speed

We measured the app at 1440 × 900 on a laptop with an i7-1265U and Intel Iris Xe graphics, in Chromium. The values are 95th percentiles for the larger home, Banyan.

| Action | Measured | Limit |
| --- | --- | --- |
| Drag a wall in Plan | 28 to 48 ms | 50 ms |
| Change a wall in 3D | 36 to 41 ms | 50 ms |
| Drag a sofa in 3D | 36 ms | 50 ms |
| Turn the view | 17 ms per frame | 33.4 ms |
| Walk | 17 ms per frame | 33.4 ms |

With the processor slowed to about 45 % of its speed, dragging a wall takes up to 60 ms, which is over the limit. [PROGRESS.md](PROGRESS.md) records each measurement with its conditions, including the reviews that failed.

### How good the suggested layouts are

We test the search on 100 requests that were written without seeing it, and check each plan with separate code.

| Requests | Result | Pass mark |
| --- | --- | --- |
| 60 that have a solution | 57 got a valid plan | 54 |
| The same 60 | 55 got two clearly different plans | 42 |
| 20 that contradict themselves | 15 were called impossible, 5 only got the answer that nothing was found | none |
| 20 that ask for something unsupported | 20 were refused with the right reason | none |

None of the 159 plans broke a rule, and no request with a solution was called impossible. An answer took up to 0.63 seconds on the laptop above (95th percentile). The [evaluation notes](eval/README.md) explain the checks and the one correction made to the checker after the first run.

## Check a change

```sh
npm run check       # lint, types, tests, speed limits and build
npx playwright install chromium   # once
npm run journeys    # drives the built app in Chromium
npm run eval:layouts   # tests the suggested layouts
```

Run `npm run build` before the journeys if you skip the first command. GitHub runs the same checks on each pull request. `npm run journeys -- in-walk` runs one group: `in-plan`, `in-3d` or `in-walk`. Close other heavy programs if a speed limit fails.

## Repository map

| Path | Contents |
| --- | --- |
| [studio/](studio/) | The app: plan, 3D view, furniture, finishes and storage |
| [packages/plan/](packages/plan/) | The plan engine |
| [packages/document/](packages/document/) | Project format and history |
| [packages/layout/](packages/layout/) | The search for suggested layouts and its rules |
| [eval/](eval/) | 100 test requests for suggested layouts, with their own checker |
| [fixtures/](fixtures/) | Willow House, Banyan Apartment and test cases |
| [tests/](tests/) and [benchmarks/](benchmarks/) | Unit tests, browser journeys and measurements |
| [design/](design/) | Decisions, visual studies and experiments |
| [server/](server/), [assets/](assets/) | Reserved for planned features, no working code yet |

Read [PROJECT.md](PROJECT.md) for scope, [PRODUCT.md](PRODUCT.md) for goals, [CONTEXT.md](CONTEXT.md) for terms and the [decision brief](design/DECISION-BRIEF.md) for the reasoning behind the design.

## Limits

- Homes have one level. An apartment gets a building and a street, the same one for every home. A house stands on plain ground without a roof.
- We test in Chromium on Windows and Linux, with touch simulated at phone size. Real phones and tablets, Firefox and Safari have had little testing.
- The DXF drawing opens in LibreCAD. We have not tried AutoCAD. Its measurements are lines and text, so they do not follow when someone stretches the drawing.
- Switches and sockets are positions and wishes. The studio knows no wires, loads or electrical rules, and an electrician has not checked its usual heights.
- The plans are concepts. Ask a qualified professional before you build from one.

## License

[MIT License](LICENSE)
