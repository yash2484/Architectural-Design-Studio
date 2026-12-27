# Architectural Design Studio

- Start: `npm ci`, then `npm run dev`. Tell Yash the exact address it prints. To let a phone on the same network open it, use `npm run dev -- --host`.
- Check: `npm run check` (lint, types, tests, speed limits, build), then `npm run journeys` (the built app in Chromium). Run one journey group with `npm run journeys -- in-plan`, `in-3d` or `in-walk`.
- Before you call a feature finished or ask for a review, follow [verify-studio](.claude/skills/verify-studio/SKILL.md).
- Lengths are millimetres everywhere. Convert only for display. [CONTEXT.md](CONTEXT.md) defines the terms.
- `packages/plan` is the only judge of a valid plan and knows nothing of the browser, network or storage. The drawing, the 3D scene and exports are views of one plan.
- The speed limits are part of the check. They fail when other heavy programs run, so do not run them beside other agents' tests, and never raise a limit to pass.
- Record results in `PROGRESS.md`, including failed reviews and what was not checked.
