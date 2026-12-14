export interface PartitionStudy {
  readonly spanMm: number;
  readonly depthMm: number;
  readonly leftWidthMm: number;
  readonly thicknessMm: number;
  readonly leftDoorEndMm: number;
  readonly doorReserveMm: number;
  readonly rightBedStartMm: number;
}

// Two rectangular rooms. Positive movement grows the left room.
export function measurePartition(plan: PartitionStudy, moveMm: number) {
  const { spanMm, depthMm, leftWidthMm, thicknessMm, leftDoorEndMm, doorReserveMm, rightBedStartMm } = plan;
  const dimensions = [spanMm, depthMm, leftWidthMm, thicknessMm, leftDoorEndMm, doorReserveMm, rightBedStartMm];
  if (
    dimensions.some((n) => !Number.isSafeInteger(n) || n <= 0) ||
    !Number.isSafeInteger(spanMm * depthMm) ||
    leftDoorEndMm + doorReserveMm > leftWidthMm ||
    leftWidthMm + thicknessMm > rightBedStartMm || rightBedStartMm >= spanMm
  ) {
    throw new RangeError("Invalid initial bedroom dimensions or clearance references");
  }

  const leftMm = leftWidthMm + moveMm;
  const rightStartMm = leftMm + thicknessMm;
  if (!Number.isSafeInteger(moveMm) || leftMm <= 0 || rightStartMm >= spanMm) {
    throw new RangeError("Use a whole millimetre offset that leaves both rooms open");
  }
  return {
    leftMm,
    rightStartMm,
    areasMm2: [leftMm * depthMm, (spanMm - rightStartMm) * depthMm] as const,
    bedOverlapMm: Math.max(0, rightStartMm - rightBedStartMm),
    doorShortfallMm: Math.max(0, leftDoorEndMm + doorReserveMm - leftMm),
  };
}
