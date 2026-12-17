import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawing, preview } from '../studio/study-plan.ts';

test('Willow distinguishes overlap, contact and positive clearance at unchanged net area', () => {
  for (const [offset, gap] of [[300,-50],[250,0],[200,50]] as const) {
    const study = preview(false, offset);
    assert.equal(study.gap, gap);
    assert.equal(study.view.netAreaMm2, 82_200_000);
    assert.equal(study.rooms[0]?.area, 12_920_000 + 3400 * offset);
    assert.equal(study.rooms[1]?.area, 13_940_000 - 3400 * offset);
  }
  assert.equal(preview(false, -200).shortfall, 50);
});

test('restoring the original compares areas and wall position to the applied revision', () => {
  const original = preview(false, 0);
  const applied = preview(false, 200);
  const restored = drawing(original, applied);
  assert.match(restored, /−0\.68 m²/);
  assert.match(restored, /\+0\.68 m²/);
  assert.match(restored, /translate\(4050 0\)" class="ghost"/);
  assert.doesNotMatch(drawing(applied, applied), /class="ghost"|[−+]0\.68 m²/);
});

test('office divider carries its door and leaves twelve desks in the same positions', () => {
  const before = preview(true, 0), after = preview(true, 200);
  assert.deepEqual(after.rooms.map(r => r.area), [15_340_000,42_480_000]);
  assert.equal(after.gap, 250);
  assert.equal(after.plan.items.length, 12);
  assert.deepEqual(after.plan.items, before.plan.items);
  assert.equal(after.view.cuts.get('meeting-door')?.[0], 2650);
});
