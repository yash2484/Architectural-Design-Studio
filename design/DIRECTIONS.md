# Directions after the first release

Research and recommendation, 30 December 2026. Nothing here is built, approved or paid for. Yash decides on the audience and the trials.

**Yash's order:** switches and sockets, two versions side by side, walls from a floor plan picture. Then AI: a layout from a video, generating, rearranging and other changes. Running costs are acceptable.

## Recommendation

Build for **people who have bought a flat and must plan it before the interior work starts**. Keep Yash's order, and test the two risky AI parts on real plans and videos while the first two features are built.

The original brief asked for a studio that starts from an idea, a sketch, an existing plan or a description and always ends in one editable plan. A picture and a video are two more ways in. The AI proposes, the plan engine checks, the person accepts.

## What the references do now

| Product | Offers | Price seen | Meaning for us |
| --- | --- | --- | --- |
| [Drafted](https://www.drafted.ai/) | Generates house plans and exteriors from an idea, plan, photo, sketch or lot. Claims 186,231 users | [Free, then $7.49 to $187.49 a month](https://www.drafted.ai/pricing) | Strong at new houses, with [a reported $16M round](https://www.thesaasnews.com/news/drafted-raises-16m-seed/). Do not compete on generating houses |
| [Planner 5D](https://planner5d.com/pricing) | Editor, catalog, plan picture to 3D | $19.99 or $49.99 a month | Reading a plan picture is already a paid feature |
| [RoomSketcher](https://www.roomsketcher.com/pricing/) | Measured plans for professionals, AI Convert | $24 a month, AI Convert $20 per floor in its table | People pay per plan for accurate conversion |
| [CubiCasa](https://www.cubi.casa/) | Phone scan to plan, in 6 to 24 hours. States 95 to 97 % average accuracy | Not shown | Sells to estate agents and appraisers, not to residents |
| [Polycam](https://poly.cam/blog/how-we-turn-raw-spatial-data-into-a-floor-plan-you-can-build-from-inside-polycams-floor-plan-pipeline) | Plans from phones with a depth sensor | Not checked | In July 2026, plans without that sensor were still "coming soon" |

Sweet Home 3D and Floorplanner were studied in the [decision brief](DECISION-BRIEF.md) and not checked again.

## Who it could be for

| Group | What they need | Evidence | Fit now |
| --- | --- | --- | --- |
| **Buyers of a new flat, first in India** | Turn the builder's plan into rooms, test furniture, fix sockets and lamps before the walls are closed, agree as a family, brief the contractor | [399,035 homes sold in seven cities in 2026](https://freepressjournal.in/business/housing-sales-hit-399-lakh-units-in-2026-luxury-demand-drives-613-lakh-crore-market). Interior firms HomeLane ([Rs 738 crore](https://entrackr.com/fintrackr/homelanes-fy26-revenue-stays-flat-at-rs-738-cr-losses-up-23-12802926)) and Livspace ([Rs 1,460 crore](https://www.business-standard.com/companies/news/livspace-revenue-rises-23-to-1-460-cr-in-fy25-losses-come-down-125101300850_1.html)) show that people spend here | Best. One level, and a plan picture exists |
| **Renters and movers** | See whether their furniture fits | [67 % of renters want a plan of the exact unit](https://apartments.com/grow/learning-center/top-amenities-renters-need) | Good, and needs the same features. Probably pays little |
| **Renovators** | Record the home as it is, compare before and after | [54 % of US homeowners renovated in 2025, median $20,000](https://st.hzcdn.com/static/econ/2026_U.S._Houzz_and_Home_Study_RenovationTrends.pdf) | Later. Often no plan, two floors, odd angles. Video matters most here |
| **People building a house** | Plot, floors, stairs, roof, exterior | [About 300,000 of a million new US homes a year are custom](https://techcrunch.com/2025/12/23/this-founder-just-landed-backing-for-a-second-go-at-the-same-problem-affordable-custom-home-design) | Weak until two levels and the outside exist. Drafted's ground |
| **Interior designers, small contractors, agents** | Fast client plans, their own logo, links, reliable files | RoomSketcher and CubiCasa live from professionals | Later. Needs accounts, sharing and support |

Judgment, not evidence: buyers of a flat meet this problem once, so they may pay once per home rather than monthly. Contractors would be the repeat customers. No buyer has been interviewed yet.

**What this group still misses:** two or more bathrooms in the suggested layouts, balconies, a utility area and a prayer room, carpet area, and room names such as 3BHK. Vastu could be an optional wish. The only support found for its importance comes from a company that sells it, so ask people first.

## The features

### 1. Switches and sockets. No AI needed

- Switchboards, sockets and outlets for AC, water heater, TV and network as objects on the wall, with a height.
- **Suggest** proposes them from the room and its furniture: beside the bed, behind the TV, at the desk, above the counter, for the fridge and washing machine. A switchboard goes on the handle side of the door.
- Warnings in plain words: "The wardrobe hides this socket", "The fridge has no socket".
- Each lamp belongs to a switch. In the evening walk, a tap on the switch turns it on.
- The printed sheet and the DXF get an electrical page.

Limits: no wire sizes, loads or approval. An electrician decides those. Usual heights found on [a trade site](https://www.houseyog.com/blog/electrical-switchboard-height-in-india-standard-placement-for-switches-sockets/) still need checking against the Indian guide IS 4648, which is under revision. Its text could not be opened.

A [2026 paper](https://ijrpr.com/uploads/V7ISSUE10/IJRPR71838.pdf) describes a similar tool for Indian homes and says electrical work is mostly decided on site without a drawing. One search found no finished consumer product that does this. That is a weak check.

### 2. Two versions side by side. No AI needed

A project already holds several plans with their own history. Missing: two plans at the same scale, moved and zoomed together in Plan and 3D, differences marked, and a short list such as "Bedroom 2 +1.4 m², one door moved". It is also where people will judge what the AI proposes, so it comes before the AI.

### 3. Walls from a floor plan picture. First AI feature

1. The person gives the picture and one known length.
2. A vision model names rooms and marks walls, doors and windows.
3. Our code straightens them, snaps them to the dark lines and closes the rooms.
4. The result lies over the picture. Doubtful parts are marked, and the person corrects them before accepting.

Step 4 is the product. On a public test set a recent specialist model scored [88.7 for rooms and 77.8 for doors and windows](https://arxiv.org/html/2602.09016) out of 100 (F1), so expect to correct openings on many plans. General models were not compared in the papers read. Anthropic calls its model's positions [approximate](https://platform.claude.com/docs/en/build-with-claude/vision).

Training a model of our own on the best-known public set is out for a product: [CubiCasa5K is licensed for non-commercial use](https://github.com/CubiCasa/CubiCasa5k/blob/master/LICENSE).

### 4. Rearrange, generate and ask in words

- **Rearrange this room:** three furniture arrangements, compared side by side. Our own search does the placing, as it already does for suggested layouts, so it costs nothing to run. It must learn to work in any room and to respect locks.
- **Ask in words:** "Make bedroom 2 half a metre wider." [Planned](WORDS.md) with its tests and limits.
- **Generate:** a description fills in the existing request form. More bathrooms and other shapes need work on the search, not on the AI.
- **Check my home:** the AI explains in plain words what our own checks found, for example a blocked window.

### 5. A layout from a video. An experiment first

Taken to mean: film a home, get a plan. This is the least certain feature.

- Normal video has no scale. The person must give at least one measured length.
- Filming misses corners behind furniture, and errors add up from room to room.
- Phones with a depth sensor do better, but that needs an iPhone app. A website cannot use Apple's scanner as far as I know. Apple's page could not be read to confirm it.
- The open model [SpatialLM](https://github.com/manycore-research/SpatialLM) needs a 3D point cloud first, and its current weights are for non-commercial use.

A realistic first version returns a **rough draft**: rooms, how they connect, doors, windows and large furniture. The person then types the measurements of each room. If the trial fails, import a scan made in another app instead.

## What one use costs

Estimates from list prices on 30 December 2026. Claude prices are $4 / $20 (Opus 5.6), $2 / $10 (Sonnet 5.6) and $0.10 / $0.50 (Haiku 5.5) per million tokens in / out. [Gemini 3.8 Flash](https://aistudio.google.com/docs/pricing) costs $1.50 / $7.50 from 1 January 2027.

| Use | Assumption | Cost |
| --- | --- | --- |
| Read a plan picture | 2,000 × 2,000 px, 5,200 tokens in, 4,000 out | Haiku $0.003, Sonnet $0.05, Opus $0.10 |
| Change in words | See [WORDS.md](WORDS.md) | $0.001 to $0.07 |
| Rearrange a room | Our own search | $0 |
| Video of 3 minutes | 300 tokens a second, 5,000 out, Gemini 3.8 Flash | About $0.12 |
| Same video as 60 still pictures | 1,296 tokens each, 5,000 out | Sonnet $0.21, Opus $0.41 |

Real use will cost more because people try again. At $0.10 a try, 1,000 tries cost $100.

**Needed once for all of them:** one small server function that holds the key, limits per visitor, a monthly cap that switches the AI off, and consent before a picture or video leaves the device. Vercel's free plan is [for non-commercial use](https://vercel.com/docs/limits/fair-use-guidelines), so charging money means the $20 plan, accounts and payments.

## Trials before building the AI

| Trial | Material | Go on if |
| --- | --- | --- |
| Plan picture | 20 real plans: builder brochures, scans and phone photos. Three models compared | On 15 of 20, correcting the result is at least twice as fast as tracing by hand |
| Video | 5 homes filmed by phone, with measured rooms | Every room and its connections are right in 4 of 5 homes, and typing sizes finishes the plan within 10 minutes |

Suggested limit for both: $20. The numbers are proposals, set before the trials so that the result decides.

## Not checked

No buyers, contractors or electricians were interviewed. No paid model was run. Prices and user numbers are the companies' own. Sales figures cover seven Indian cities and no rural or self-built homes.
