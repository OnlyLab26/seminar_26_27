# Complexity labels

The labels in `prompts.json` were assigned **by hand, before any router call**, and are never changed after seeing router output.

| Label | Definition |
|---|---|
| simple | Asks only for suggestions of places. No itinerary, no budget, no constraint. |
| medium | Multi-day itinerary for one person with exactly one explicit constraint: the budget. |
| complex | Multi-day itinerary with several interacting constraints: group composition, health or mobility, diet, weather, budget, transport. |

TODO(team): have a second member label all 30 independently and report the agreement in REPORT.md. Disagreements go to a third member.

## Defined before the first run (do not change after seeing results)
- Router: input is the request only; output is one of simple / medium / complex (`src/prompts.js`, `ROUTER_SYSTEM`). Policy: simple and medium go to the small model, complex to the large model (`config.json`, `policy`).
- Quality: 4 machine-checked points plus 6 judge points, normalised to /10 (`REPORT.md` section 4). Evaluation score = % of responses with quality >= `pass_threshold` (8).
- Quality is "maintained" if the evaluation score is no more than `non_inferiority_margin_pp` (5) percentage points below the baseline.
