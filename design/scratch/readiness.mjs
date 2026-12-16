// Phase 2.0 experiment. Can one Plan per floor support fit feedback, a shared
// stair reservation and open work zones without changing the enclosure rules?
// Run with node design/scratch/readiness.mjs. All state lives in memory.
import assert from 'node:assert/strict';
import { analyze, applyEdit, previewProposal } from '../../packages/plan/engine.ts';
import { willowPlan } from '../../fixtures/willow.ts';

const move = (id, delta) => ({ type: 'moveWall', id, delta });

// Multiple pointer samples belong to ONE gesture on the committed plan.
const initial = JSON.stringify(willowPlan);
const before = analyze(willowPlan);
const roomArea = (view, id) => view.faces.find(f => f.room?.id === id).areaMm2;
for (const delta of [200, 300, 250]) {
  const { plan, view } = previewProposal(willowPlan, [move('partition', delta)], 0);
  const changes = ['bedroom-1', 'bedroom-2'].map(id =>
    roomArea(view, id) - roomArea(before, id));
  // Willow has a full-height solid divider and a bed beside its east face.
  const [x, , width] = view.solids.get('partition')[0];
  const bed = plan.items.find(item => item.id === 'item-1');
  const gap = bed.footprint[0] - (x + width);
  assert.deepEqual(changes, [3400 * delta, -3400 * delta]);
  assert.equal(view.netAreaMm2, 82_200_000);
  assert.equal(gap, 250 - delta);
  assert.equal(plan.revision, 1);
  // Project a single face and reverse the transform. Deliberately use two cameras.
  for (const scale of [0.05, 0.2]) {
    const screenX = 30 + scale * x;
    assert.equal(Math.round((screenX - 30) / scale), 3800 + delta);
  }
  console.log('Willow', { delta, changesMm2: changes, bedGapMm: gap });
}
assert.equal(JSON.stringify(willowPlan), initial);

function floor(id, elevation) {
  const wall = (id, x, y, u, v) => ({ id, start: { x, y }, end: { x: u, y: v }, thickness: 100 });
  return {
    revision: 0, level: { id, elevation },
    walls: [wall('north', 0, 0, 10000, 0), wall('east', 10000, 0, 10000, 6000),
      wall('south', 10000, 6000, 0, 6000), wall('west', 0, 6000, 0, 0),
      wall('divider', 2500, 0, 2500, 6000)],
    rooms: [{ id: 'bay', name: 'Reserved bay', anchor: { x: 900, y: 3000 } },
      { id: 'main', name: 'Main space', anchor: { x: 6000, y: 3000 } }],
    openings: [], items: [],
  };
}

// Both levels deliberately reuse local IDs. For this aligned pair of identical
// shells the only variable edge of the reserved bay is the divider's west face.
const ground = floor('ground', 0);
const upper = floor('upper', 3000);
const base = { id: 'study-A', revision: 0, levels: [ground, upper] };
function stagePair(study, expected, deltas) {
  if (study.id !== expected.id || study.revision !== expected.revision) throw Error('Stale study');
  const previews = study.levels.map(plan => previewProposal(plan,
    [move('divider', deltas[plan.level.id])], plan.revision));
  const edges = previews.map(p => p.view.solids.get('divider')[0][0]);
  if (edges[0] !== edges[1]) throw Error('Bay misaligned');
  return { ...study, revision: study.revision + 1, levels: previews.map(p => p.plan) };
}
const equal = { ground: 200, upper: 200 };
const locked = { ...base, revision: 1, levels: [ground,
  applyEdit(upper, { type: 'lock', id: 'bay', locked: true }, 0)] };
const original = JSON.stringify(locked);
// A sequential save would already have moved downstairs when upstairs fails.
assert.equal(applyEdit(ground, move('divider', 200), 0).revision, 1);
assert.throws(() => stagePair(locked, locked, equal), /locked/i);
assert.equal(JSON.stringify(locked), original);
assert.throws(() => stagePair(base, base, { ...equal, upper: 100 }), /misaligned/);
const candidate = stagePair(base, base, equal);
assert.throws(() => stagePair(candidate, base, equal), /Stale/);
assert.throws(() => stagePair({ ...base, id: 'study-B' }, base, equal), /Stale/);
const restored = JSON.parse(JSON.stringify(candidate));
assert.deepEqual(restored.levels.map(p => [p.level.id, p.level.elevation,
  analyze(p).solids.get('divider')[0][0]]), [['ground', 0, 2650], ['upper', 3000, 2650]]);
assert.deepEqual(base.levels.map(p => analyze(p).solids.get('divider')[0][0]), [2450, 2450]);
// Undo by publishing a new head, even when the level bodies are reused.
const undone = { ...base, revision: candidate.revision + 1 };
assert.throws(() => stagePair(undone, base, equal), /Stale/);
// Each floor's 2D wall face maps to the same horizontal coordinate in the
// building. A height of 2700 is a fixture parameter, not a Plan property.
const faces = restored.levels.map(p => {
  const [x, y] = analyze(p).solids.get('divider')[0];
  return { x, y: p.level.elevation, z: y, top: p.level.elevation + 2700 };
});
assert.deepEqual(faces.map(f => [f.x, f.y, f.top]), [[2650, 0, 2700], [2650, 3000, 5700]]);
console.log('Two floors: aligned change round-tripped; rejected lock, misalignment, stale and other study.');

// A small office has two desk groups inside one enclosure. The groups live
// outside Plan. Their counts come from desk IDs and never add to floor area.
const office = { ...floor('office', 0), openings: [
  { id: 'meeting-door', kind: 'door', host: 'divider', offset: 2600, width: 900 },
], items: Array.from({ length: 12 }, (_, i) => ({
  id: `desk-${i}`, footprint: [3000 + i % 4 * 1700, 600 + Math.floor(i / 4) * 1800, 1400, 700],
})) };
office.rooms[0].name = 'Meeting';
office.rooms[1].name = 'Studio';
assert.throws(() => applyEdit(office, { type: 'assignRoom', room: {
  id: 'team', name: 'Project team', anchor: { x: 4000, y: 4000 },
} }, 0), /room identity/i);
const teams = [office.items.slice(0, 6), office.items.slice(6)].map(items => items.map(i => i.id));
const expanded = applyEdit(office, move('divider', 200), 0);
assert.deepEqual(teams.flat().sort(), expanded.items.map(i => i.id).sort());
const first = analyze(office), last = analyze(expanded);
assert.equal(last.faces.length, 2);
assert.equal(last.netAreaMm2, first.netAreaMm2);
assert.equal(roomArea(last, 'main') - roomArea(first, 'main'), -1_180_000);
assert.equal(last.cuts.get('meeting-door')[0] - first.cuts.get('meeting-door')[0], 200);
assert.equal(last.netAreaMm2, 57_820_000);
console.log('Office', { rooms: last.faces.length, teamSizes: teams.map(t => t.length),
  netMm2: last.netAreaMm2, studioMm2: roomArea(last, 'main') });
