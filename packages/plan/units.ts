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

export function squareFeet(areaMm2: number): number {
  return areaMm2 / 92_903.04;
}

/** Millimetres in feet and inches to the nearest 1/16 inch, such as 11' 5 13/16" or 4 1/2". */
export function feetAndInches(mm: number): string {
  const sixteenths = Math.round(Math.abs(mm) / 25.4 * 16), feet = Math.floor(sixteenths / 192), whole = Math.floor(sixteenths % 192 / 16);
  let top = sixteenths % 16, bottom = 16;
  while (top && top % 2 === 0) { top /= 2; bottom /= 2; }
  const inches = top ? `${whole || !feet ? `${whole || ""} ` : "0 "}${top}/${bottom}`.trim() : String(whole);
  return `${mm < 0 && sixteenths ? "-" : ""}${feet ? `${feet}' ` : ""}${inches}"`;
}

const FRACTIONS: Readonly<Record<string, string>> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };
const LENGTH = /^([+-])?\s*(?:(\d+(?:\.\d+)?)\s*')?\s*(?:(\d+(?:\.\d+)?)?\s*(?:(?<=^|[\s'+-])(\d{1,3})\/(\d{1,3}))?\s*("?))$/;
/**
 * Feet and inches as people type them, in whole millimetres: 11' 6", 11'6, 4 1/2", 11 ft 6 in. A length without any
 * unit is undefined, because 12 could mean either one. Millimetres, centimetres and metres work with their unit.
 */
export function typedLength(input: string): number | undefined {
  const text = input.trim().toLowerCase().replaceAll("−", "-").replace(/[½¼¾⅛⅜⅝⅞]/g, one => ` ${FRACTIONS[one]}`)
    .replace(/\s*(?:feet|foot|ft\.?|′|’)/g, "'").replace(/\s*(?:inches|inch|in\.?|″|”|'')/g, '"');
  if (text.length > 40) return undefined;
  const metric = /^([+-]?[\d.]+)\s*(mm|cm|m)$/.exec(text);
  if (metric) {
    try { return millimetres(metric[1] as string, metric[2] as "mm" | "cm" | "m"); } catch { return undefined; }
  }
  const found = LENGTH.exec(text);
  if (!found) return undefined;
  const [, sign, feet, inches, top, bottom, mark] = found, some = inches !== undefined || top !== undefined;
  if (feet === undefined && !mark || mark && !some || top !== undefined && !Number(bottom)) return /^[+-]?0+$/.test(text) ? 0 : undefined;
  const mm = Math.round((Number(feet ?? 0) * 12 + Number(inches ?? 0) + (top ? Number(top) / Number(bottom) : 0)) * 25.4);
  return Number.isSafeInteger(mm) ? sign === "-" ? 0 - mm : mm : undefined;
}
