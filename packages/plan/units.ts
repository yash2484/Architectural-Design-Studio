const tenthsOfMm = { mm: 10n, cm: 100n, m: 10000n, in: 254n, ft: 3048n };

/** Convert decimal input exactly before rounding to the plan's millimetre grid. */
export function millimetres(input: string, unit: keyof typeof tenthsOfMm): number {
  const text = input.trim();
  if (text.length > 32 || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) {
    throw new RangeError("Enter a decimal length");
  }
  const digits = text.replace(/^[+-]/, "");
  const fraction = digits.split(".")[1] ?? "";
  const denominator = 10n ** BigInt(fraction.length + 1);
  const numerator = BigInt(digits.replace(".", "")) * tenthsOfMm[unit];
  const rounded = (numerator + denominator / 2n) / denominator;
  const value = Number(text.startsWith("-") ? -rounded : rounded);
  if (!Number.isSafeInteger(value)) throw new RangeError("Length outside supported range");
  return value;
}

export function metresSquared(areaMm2: number): number {
  return areaMm2 / 1_000_000;
}
