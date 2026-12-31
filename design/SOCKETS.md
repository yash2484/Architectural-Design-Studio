# Switches and sockets

**State:** built, 2026-12-31. The [mockup](mockups/switches-and-sockets.html) was made first. [PROGRESS.md](../PROGRESS.md) has the checks.

## How it works

1. **Sockets** is a tool beside Furnish and Colours. Furniture fades while it is open, and the marks stay hidden otherwise.
2. **Suggest** reads the furniture and asks for what the plan cannot show: air conditioners, fans, water heater, TV and router. It fills the whole home at once. Undo takes it back, and anything placed by hand stays.
3. **A mark** sits on a wall and slides along it. Dark marks have switches and white marks have sockets only. A selected switchboard shows lines to its lamps.
4. **The wall** opens below the plan and shows the same place straight on, with furniture, windows and heights.
5. **Warnings:** furniture hides a socket, or a fridge, hob or washing machine has none. Each has one button that fixes it.
6. **Evening walk:** a click on a switch turns its lamps on or off. Lamps start on, as today.
7. **On paper:** one more page in Export, with numbers, contents and heights.

## Starting heights

In millimetres above the finished floor: switchboard 1200, bedside 750, socket 300, fridge 450, kitchen counter 1220, TV 1000, washing machine 1000, water heater 2000, air conditioner 2250.

They follow [one trade guide](https://www.houseyog.com/blog/electrical-switchboard-height-in-india-standard-placement-for-switches-sockets/). It gives no height for the water heater point, the hob, the router or the socket at the washbasin (1200 here). No electrician has confirmed them yet. The studio gives no wire sizes, loads or approval.

## Decided by Yash on 2026-12-31

- The wall opens below the plan (option A of the mockup), because heights and hidden sockets are hard to judge from above.
- Plates are the kind used in India, where each socket has its own switch. Those of other countries come later.
- Air conditioner, ceiling fan, TV and water heater are objects in the plan and in 3D.

## How it is built

- `packages/plan` stores the plates and judges them. A plate stays on its wall when the wall moves. When a door or a corner takes its place, the plate is kept and the studio warns about it.
- `packages/layout/sockets.ts` makes the suggestion from the furniture, without the browser.
- `studio/sockets/` draws the marks, the wall and the panel. `studio/export/wiring.ts` draws the pages for the electrician.
- Which lamps are on during a walk is not part of the plan and is not saved.
