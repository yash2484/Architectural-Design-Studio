# Domain terminology

- **Plan** means the editable spatial state. A drawing, 3D scene and sheet are views of the same plan.
- **Level** groups geometry at one elevation. The first release has one level.
- **Wall run** preserves a wall's identity across subdivisions. A junction connects segments. A door or window records its host run and offset.
- **Room** has a stable identity and a purpose. Its enclosed shape is derived from the walls.
- **Clear dimension** measures between finished faces. Outside dimensions measure the envelope. Store lengths in millimetres and convert at display boundaries.
- **Proposal** means an uncommitted change against a specific revision. Both direct and assisted edits must respect locks, including indirect effects.
