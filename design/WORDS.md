# Changes asked for in words

A plan, dated 2026-12-29. Nothing of it is built, and nothing has been spent. On 2026-12-29 Yash accepted the costs. The first release is a free beta. If the studio becomes a product, this feature may go behind a subscription.

## What it does

You select nothing and type "Make bedroom 2 half a metre wider and put a desk under the window". The studio shows the change on the plan with its usual dashed outlines and new floor areas. You apply it or drop it, and Undo takes it back in one step.

The language model never writes coordinates. It turns the sentence into a short list of wishes, such as *resize Bedroom 2, width +500, west side stays* or *put a desk in Bedroom 2 at window 3*. Our own code works out the positions, and the plan engine checks the result as it checks every other edit. A wish that breaks a lock or a rule is refused with the reason, and the plan stays as it is.

| It can | It cannot |
| --- | --- |
| Resize a room, move or remove a wall, add, widen or remove a door or window | Design a new home from a sentence. The suggested layouts do that |
| Add, move, turn, swap or remove furniture, in a named room or beside something | Judge building rules or structure |
| Rename rooms, choose finishes, lock and unlock | Unlock something by itself to make a wish fit |
| Ask one question back when a wish has two meanings | Hold a long conversation |

## How it works

1. The browser sends the sentence and a short list of rooms, walls, openings and furniture. It leaves out the plan's name and its history. A notice says so before the first request.
2. A small function on a server adds the key, checks the limits and asks the model. The key never reaches the browser.
3. The browser checks that the plan has not changed since, turns the wishes into edits and shows them as a preview.
4. Without a network, or after the monthly limit, the field says so. Everything else keeps working.

## How much work it is

It is a medium-sized feature, and the first one that needs a server.

| Step | Contents | Needs a paid model |
| --- | --- | --- |
| 1 | The list of about 12 wishes, and the code that turns each into edits, with tests | No |
| 2 | 100 written test requests with the right answers. 30 of them must respect locks, others are unclear, impossible or off topic | No |
| 3 | The server function with key, limits and errors, and the comparison of models on the test requests | Yes, about $10 to $20 in total |
| 4 | The field in the studio, on desktop and phone, a browser journey, and the independent review | A few cents |

Steps 1 and 2 hold most of the work and cost nothing to run. They can be built first, and we can stop there if the result is not worth more.

## What it costs to run

Prices per million tokens on 2026-12-29, from [Anthropic's price list](https://platform.claude.com/docs/en/about-claude/pricing). A token is about three to four letters of a sentence, and fewer letters of data.

| Model | Input | Output | One request, Willow | One request, Banyan | 1,000 requests |
| --- | --- | --- | --- | --- | --- |
| Haiku 5.5 | $0.10 | $0.50 | $0.001 | $0.002 | $1 to $2 |
| Sonnet 5.6 | $2 | $10 | $0.02 | $0.03 | $21 to $33 |
| Opus 5.6 | $4 | $20 | $0.04 | $0.07 | $42 to $66 |

**These are estimates.** Willow is 6,141 characters as JSON and Banyan 21,134. I counted 2.5 characters per token, 3,000 tokens for the instructions, and 1,000 tokens for the answer including the model's thinking. Real counts need an account. There is no free tier, and the smallest credit is $5.

The [decision brief](DECISION-BRIEF.md) sets a limit of $0.01 per request on average. By this estimate only Haiku 5.5 stays under it. Whether Haiku understands the requests well enough is open, and step 3 answers it. If it does not, the unclear requests alone could go to Sonnet 5.6. With one in five sent on, 1,000 requests would cost about $5 to $8.

**Limits I would set:** 20 requests per visitor and day, and $10 per month for everyone together, after which the field switches itself off. With Haiku that is roughly 6,000 to 9,500 requests.

## Checks before it goes live

- No accepted change breaks a lock or a rule, in all 100 requests.
- At least 95 % of the needed details are understood in requests that are clear.
- 95 % of answers arrive within 6 seconds.
- An outdated answer, a refusal by the model, a used-up budget and a lost connection each leave the plan as it was, with a message.

## Risks

- **Cost through abuse.** A public page with a paid model behind it attracts scripts. The limits above cap the damage at the monthly amount.
- **Wrong but valid changes.** The model can misread a wish, and the engine cannot notice. That is why nothing is applied without a preview.
- **Privacy.** Room names and the sentence leave the browser. Today nothing does.

## Recommendation

Publish the first release without it. The studio is then only files, with no key, no running cost and nothing to abuse. Build steps 1 and 2 after the five test visitors, because what they try to do shows which wishes matter. Decide about the paid part with the results of step 2 in hand.

## Still open

1. The paid account and its limit, $10 per month in this plan, before step 3 begins.
2. A subscription needs accounts, payments and a paid hosting plan. It gets a plan of its own when we come to it.
