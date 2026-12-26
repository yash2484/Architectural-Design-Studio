import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { Answer } from "../../packages/layout/brief.ts";
import { verify } from "./check.ts";
import { contradictions } from "./contradictions.ts";
import { distinct } from "./distinct.ts";
import { feasible } from "./feasible.ts";
import { unsupported } from "./unsupported.ts";

/** Runs the search on every case: `node eval/plans/run.ts [--json <file>]`. Exit code 1 means that a pass mark is missed. */
const MARKS = { valid: 54, two: 42, falseImpossible: 0, p95: 2000 } as const;
const SEED = 1;

type Suggest = (request: unknown, options: { readonly seed: number }) => Answer | Promise<Answer>;
const { values: { json } } = parseArgs({ options: { json: { type: "string" } } });

async function load(): Promise<Suggest> {
  // The address is worked out here because the search is written elsewhere and may be missing.
  const address = new URL("../../packages/layout/index.ts", import.meta.url).href;
  let found: { suggest?: unknown };
  try { found = await import(address); }
  catch (error) { throw new Error(`The evaluation needs suggest() from packages/layout/index.ts, which could not be loaded: ${error instanceof Error ? error.message : error}`); }
  if (typeof found.suggest !== "function") throw new Error("packages/layout/index.ts exports no function suggest()");
  return found.suggest as Suggest;
}

type Reply = Answer | { readonly kind: "threw"; readonly message: string };
async function ask(suggest: Suggest, request: unknown) {
  const once = async (): Promise<readonly [Reply, number]> => {
    const from = performance.now();
    try { return [await suggest(structuredClone(request), { seed: SEED }), performance.now() - from]; }
    catch (error) { return [{ kind: "threw", message: error instanceof Error ? error.message : String(error) }, performance.now() - from]; }
  };
  const [answer, ms] = await once(), [again] = await once();
  return { answer, ms, same: JSON.stringify(answer) === JSON.stringify(again) };
}
/** The value that a share of all values does not exceed. */
const share = (values: readonly number[], part: number) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * part) - 1)] ?? 0;
const list = (names: readonly string[]) => names.length ? `, but for ${names.join(", ")}` : "";

async function main() {
  const suggest = await load();
  const homes = [], proofs = [], refusals = [];
  for (const { id, brief } of feasible) {
    const { answer, ms, same } = await ask(suggest, brief), options = answer.kind === "options" ? answer.options : [];
    const checked = options.map(({ plan, family }) => {
      // A plan that the checker cannot even read is an invalid option and no end of the run.
      try { return { family, plan, broken: verify(brief, plan) }; } catch (error) { return { family, plan, broken: [`unreadable: ${error}`] }; }
    });
    const valid = checked.filter(({ broken }) => !broken.length).map(({ plan }) => plan);
    homes.push({
      id, kind: answer.kind, ms, same, valid: valid.length, two: valid.some((a, i) => valid.slice(i + 1).some(b => distinct(brief, a, b))),
      options: checked.map(({ family, broken }) => ({ family, broken })),
      ...answer.kind === "impossible" ? { because: answer.because } : answer.kind === "threw" ? { message: answer.message } : {},
    });
  }
  for (const { id, brief } of contradictions) {
    const { answer, ms, same } = await ask(suggest, brief);
    proofs.push({ id, kind: answer.kind, ms, same, right: answer.kind === "impossible", ...answer.kind === "impossible" ? { because: answer.because } : answer.kind === "threw" ? { message: answer.message } : {} });
  }
  for (const { id, request, fields } of unsupported) {
    const { answer, ms, same } = await ask(suggest, request);
    // `areas.living.min` still names the key `areas`.
    const named = answer.kind === "unsupported" ? [...new Set(answer.problems.map(({ field }) => field.split(/[.[]/)[0] ?? ""))] : [];
    refusals.push({ id, kind: answer.kind, ms, same, right: answer.kind === "unsupported" && fields.every(field => named.includes(field)), expected: fields, named, ...answer.kind === "threw" ? { message: answer.message } : {} });
  }

  const all = [...homes, ...proofs, ...refusals], ids = (cases: readonly { readonly id: string }[]) => list(cases.map(({ id }) => id));
  const valid = homes.filter(home => home.valid), two = homes.filter(home => home.two), wrong = homes.filter(home => home.kind === "impossible"), times = homes.map(({ ms }) => ms), p95 = share(times, 0.95);
  const options = homes.flatMap(home => home.options.map(option => ({ id: home.id, ...option }))), broken = options.filter(option => option.broken.length);
  const changed = all.filter(({ same }) => !same), threw = all.filter(({ kind }) => kind === "threw");
  const passed = [valid.length >= MARKS.valid, two.length >= MARKS.two, wrong.length <= MARKS.falseImpossible, p95 <= MARKS.p95, !broken.length, !changed.length, !threw.length] as const, word = (ok: boolean) => ok ? "pass" : "MISSED";
  console.log(`Feasible briefs (${homes.length})
  with a valid option        ${valid.length}, needs ${MARKS.valid}: ${word(passed[0])}${ids(homes.filter(home => !home.valid))}
  with two distinct options  ${two.length}, needs ${MARKS.two}: ${word(passed[1])}
  called impossible          ${wrong.length}, allows ${MARKS.falseImpossible}: ${word(passed[2])}${wrong.map(({ id }) => ` ${id}`).join("")}
  time                       p50 ${share(times, 0.5).toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, allows ${MARKS.p95}: ${word(passed[3])}
  invalid options            ${broken.length} of ${options.length}, allows 0: ${word(passed[4])}${broken.map(({ id, family, broken: rules }) => `\n    ${id} (${family}): ${rules.join("; ")}`).join("")}
Contradictions (${proofs.length})
  called impossible          ${proofs.filter(({ right }) => right).length}, no pass mark${list(proofs.filter(({ right }) => !right).map(({ id, kind }) => `${id} ${kind}`))}
Unsupported requests (${refusals.length})
  refused for the right field ${refusals.filter(({ right }) => right).length}, no pass mark${list(refusals.filter(({ right }) => !right).map(({ id, kind, named }) => `${id} ${kind}${named.length ? ` (${named.join("+")})` : ""}`))}
All cases (${all.length})
  other answer the second time ${changed.length}, allows 0: ${word(passed[5])}${changed.map(({ id }) => ` ${id}`).join("")}
  failed with an error         ${threw.length}, allows 0: ${word(passed[6])}${threw.map(({ id }) => ` ${id}`).join("")}`);
  if (json) writeFileSync(json, `${JSON.stringify({ marks: MARKS, passed: passed.every(Boolean), homes, contradictions: proofs, unsupported: refusals }, undefined, 2)}\n`);
  return passed.every(Boolean);
}

try { process.exitCode = await main() ? 0 : 1; }
catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
