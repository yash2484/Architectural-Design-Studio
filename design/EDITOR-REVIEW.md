# Phase 2.1 | Editor review

Open `/editor.html` on the local studio server. Use a fresh page for each viewport (1440 × 900 and 1280 × 800). Compare the workspace against the [approved interaction](PHASE-2-READINESS.md#phase-21-handoff).

| Action | Expected on the plan and in Properties |
| --- | --- |
| Drag the blue bedroom wall fully right | +300 mm, original position dashed, 13.94 and 12.92 m², 50 mm overlap at the second bed |
| Replace the offset with `+200` | 13.60 and 13.26 m², signed changes ±0.68 m², 50 mm gap |
| Cancel | 12.92 and 13.94 m², 250 mm gap, no area changes |
| Press V, then End. Use Tab to reach the offset, type `200`, then Escape | Same three states with no pointer. Net area stays 82.20 m². |
| Click **Select wall (V)**, then press Home | At −200 mm, “50 mm short” appears in white on solid dark red above the Bedroom 1 door swing, clear of the selected wall. |
| Type `400` one character at a time from 0, then from +200 | Apply stays unavailable on the error. The drawing returns to the offset before typing, with a 250 or 50 mm gap respectively. No +40 mm residue. |
| Open Layers, the library, history and the example suggestion in turn | Each replaces Properties. The drawing and both room labels stay in place. Escape closes the tool. |
| Preview the suggestion, apply, open history and preview Original | Current marks the applied revision. Original shows a dashed +200 mm reference, −0.68 and +0.68 m². Cancel returns to +200 mm. |
| Switch to Studio Office and enter `200` | The meeting room gains 1.18 m². The studio loses the same amount. Net area stays 57.82 m². |

For visual review, check whether the affected spaces read before the controls, whether room names and numbers stay clear of door swings, and whether the overlap is obvious without reading the inspector. Compare linework and furnished views. Record Yash's verdict before selecting a production renderer.
