# Domain terminology

- **Plan** means the editable spatial state. A drawing, 3D scene and sheet are views of the same plan.
- **Level** groups geometry at one elevation. The first release has one level.
- **Wall run** preserves a wall's identity across subdivisions. A junction connects segments. A door or window records its host run and offset.
- **Room** has a stable identity and a purpose. Its enclosed shape is derived from the walls.
- **Clear dimension** measures between finished faces. Outside dimensions measure the envelope. Store lengths in millimetres and convert at display boundaries. A length shown in feet and inches is rounded to a sixteenth of an inch, but the stored length stays exact until someone types another one.
- **Proposal** means an uncommitted change against a specific revision. Both direct and assisted edits must respect locks, including indirect effects.
- **Kind** names what a furniture item is, such as a sink counter. It decides the plan symbol, the 3D model and the heights the item occupies. The catalog can offer one kind in several sizes.
- **Overlap** needs both footprints and heights to meet. A wall cabinet above a counter does not overlap it.
- **Stand height** is the height of the top that a table lamp stands on, or 0 on the floor. The plan works it out from what lies under the foot of the lamp and never stores it.
- **Finish** is the look someone chose for a floor, the walls of a room, or the fabric, wood or worktop of an object. The plan stores its name. Without one, a floor follows the room name and everything else keeps the look of its kind.
- **Lowered wall** is an outside wall drawn at 500 mm while the viewer orbits in front of it. The plan does not change.
- **Sheet** is a plan drawn on paper at a true scale, with measurements, a scale bar and a list of rooms. It always shows the saved plan, never an open change.
- **Walk** is the third view beside Plan and 3D: the home at eye level, for someone 450 mm wide with eyes at 1.6 m. A **free spot** is a place where that person fits between walls, windows, open door leaves and furniture. A walk only moves the camera, never the plan, and shows every object in its real material, also one that overlaps another.
- **First view** is what someone sees after a start or a jump in a walk: the direction with the longest and most open look into the room and its furniture, with as little as possible of the picture taken up by an open door or a near wall. Going on foot never chooses one.
- **Front door** is the first door that leads out of the home in the plan, or the first passage if there is no such door.
