import { performance } from 'node:perf_hooks';
import type { Plan, Wall } from '../packages/plan/model.ts';
import { applyEdit } from '../packages/plan/engine.ts';

const WARMUPS = 5;
const MEASUREMENTS = 30;
const TARGET_MS = 50;
const PARTITION_COUNT = 196;
const PARTITION_SPACING_MM = 3_000;
const WALL_THICKNESS_MM = 100;
const PLAN_HEIGHT_MM = 6_000;

function makePlan(): Plan {
  const width = (PARTITION_COUNT + 1) * PARTITION_SPACING_MM;
  const walls: Wall[] = [
    { id: 'shell-top', start: { x: 0, y: 0 }, end: { x: width, y: 0 }, thickness: WALL_THICKNESS_MM },
    { id: 'shell-right', start: { x: width, y: 0 }, end: { x: width, y: PLAN_HEIGHT_MM }, thickness: WALL_THICKNESS_MM },
    { id: 'shell-bottom', start: { x: width, y: PLAN_HEIGHT_MM }, end: { x: 0, y: PLAN_HEIGHT_MM }, thickness: WALL_THICKNESS_MM },
    { id: 'shell-left', start: { x: 0, y: PLAN_HEIGHT_MM }, end: { x: 0, y: 0 }, thickness: WALL_THICKNESS_MM },
  ];

  for (let index = 1; index <= PARTITION_COUNT; index += 1) {
    const x = index * PARTITION_SPACING_MM;
    walls.push({
      id: `partition-${index}`,
      start: { x, y: 0 },
      end: { x, y: PLAN_HEIGHT_MM },
      thickness: WALL_THICKNESS_MM,
    });
  }

  const rooms = Array.from({length:PARTITION_COUNT+1},(_,index)=>({
    id:`room-${index}`,
    name:`Room ${index+1}`,
    anchor:{x:index*PARTITION_SPACING_MM+PARTITION_SPACING_MM/2,y:PLAN_HEIGHT_MM/2},
  }));

  return {
    revision: 0,
    level: { id: 'level-1', elevation: 0 },
    walls,
    openings: [],
    rooms,
    items: [],
  };
}

function percentile(sorted: readonly number[], fraction: number): number {
  const result = sorted[Math.ceil(fraction * sorted.length) - 1];
  if (result === undefined) throw new Error('No measurements');
  return result;
}

let plan = makePlan();
const durations: number[] = [];
let operationIndex = 0;

for (let index = 0; index < WARMUPS + MEASUREMENTS; index += 1) {
  const partitionIndex = (operationIndex % PARTITION_COUNT) + 1;
  const delta = operationIndex % 2 === 0 ? 100 : -100;
  const startedAt = performance.now();
  plan = applyEdit(
    plan,
    { type: 'moveWall', id: `partition-${partitionIndex}`, delta },
    plan.revision,
  );
  const elapsedMs = performance.now() - startedAt;
  if (index >= WARMUPS) durations.push(elapsedMs);
  operationIndex += 1;
}

const sortedDurations = [...durations].sort((left, right) => left - right);
const p50Ms = percentile(sortedDurations, 0.5);
const p95Ms = percentile(sortedDurations, 0.95);

console.log(JSON.stringify({
  benchmark: 'plan.applyEdit.moveWall.namedRooms',
  node: process.version,
  wallCount: plan.walls.length,
  interiorPartitionCount: PARTITION_COUNT,
  namedRoomCount: plan.rooms.length,
  warmups: WARMUPS,
  measurements: MEASUREMENTS,
  targetMs: TARGET_MS,
  p50Ms: Number(p50Ms.toFixed(3)),
  p95Ms: Number(p95Ms.toFixed(3)),
  targetMet: p95Ms <= TARGET_MS,
}, null, 2));
if (p95Ms > TARGET_MS) process.exitCode = 1;
