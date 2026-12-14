import type { PartitionStudy } from "../packages/plan/partition.ts";

// Bedroom pair from the furnished home study, measured from the left inside face.
export const bedrooms = {
  spanMm: 8000,
  depthMm: 3400,
  leftWidthMm: 3800,
  thicknessMm: 100,
  leftDoorEndMm: 3500,
  doorReserveMm: 150,
  rightBedStartMm: 4150,
} as const satisfies PartitionStudy;
