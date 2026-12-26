# Evaluation of suggested layouts

`eval/plans` tests `suggest` from `packages/layout` on 100 requests that its author did not see. Run it with

```
node eval/plans/run.ts --json result.json
```

The exit code is 1 when a pass mark is missed. `--json` is optional and writes every case to a file.

## What is in it

| Cases | What is counted | Pass mark |
| --- | --- | --- |
| 60 feasible briefs | with a valid option | 54 |
| | with two distinct valid options | 42 |
| | called `impossible` | 0 allowed |
| | time of an answer, 95th percentile | 2 s |
| 20 contradictions | called `impossible` | none |
| 20 unsupported or unclear requests | refused with the right field | none |

The run also fails on any invalid option, on any case that gets another answer the second time and on any error, and lists them with the rule they break. The integrator added these three marks after the second run, which had none of them. The contradictions and unsupported requests have no pass mark. `none` for a contradiction is honest, but it counts as a miss.

- `feasible.ts` has the briefs. Each comes with a witness, which is a furnished plan that meets it. `build.ts` draws the witnesses from short sketches.
- `contradictions.ts` has a short proof for each request. The four kinds of proof are explained and computed there.
- `unsupported.ts` names the field that is wrong.
- `check.ts` decides if a plan follows the rules in `packages/layout/README.md`. It measures rooms, openings and ways itself.
- `distinct.ts` tells two options apart. They differ if other rooms connect, or if the middle of living, sleeping or bath lies more than a fifth of the home's width or depth elsewhere in every mirroring.

`tests/layout-checker.test.ts` breaks one rule at a time in a witness and shows that the checker names it.

## How exact the checker is

A length may miss its rule by 1 mm and an area by 0.01 m². Walking is checked for a round body of 450 mm in squares of 10 mm. A gap of 450 mm always counts as open and one below 435 mm never does.

Where the rules leave room, these readings apply. Most of them are the ones that reject less.

- All doors stand open, as in the studio's walk, and their leaves are in the way. This is stricter than closing them.
- The front of a wardrobe, sink, hob, fridge, toilet or washbasin is reached if the middle of a person can be within 600 mm of it with nothing between. Any side will do for a bed, sofa, chair, shower or bathtub. The table is reached if its four chairs are.
- The four chairs have to stand within 500 mm of the table. The page of rules does not give a distance.
- The window of a room may be in several parts that add up to 1,200 mm.
- A bedroom or bath may have more doors than the one to the hall or the living room.
- A hall is never narrower than 1,000 mm if a square of that size can be pushed through all of it.

## How it was made

An agent (Claude Opus 5.6) made the briefs, the witnesses, the proofs and the checker in a worktree of its own, from the page of rules and without seeing the search. The set was frozen on 26 December 2026, before its first run on the search. After that, a brief should only change if it is wrong, and the change should be recorded here.

The front of the washbasin was corrected after the first run of the search. An unturned washbasin in the studio has its back in the east, but the checker took it to be in the north like that of the other pieces, so it refused right plans and accepted basins that face a wall. The washbasins of the witnesses were turned to match, and so were their sofas, which had the same mistake and which the checker accepts from any side. No brief, pass mark or tolerance changed.

Do not use these briefs to tune the search.

## What a pass does not prove

- The briefs were made up by an agent. They are no sample of real households, so 54 of 60 is no rate that people can expect.
- The witnesses share about 20 basic arrangements. Unusual homes are missing.
- The checker knows the rules and not whether a home is pleasant. Nobody rated privacy, light, noise or looks.
- The rules are planning values. A valid option can break a building code.
- Checker and search were written from the same page. A mistake in that page is in both.
- Times depend on the computer that ran them.
