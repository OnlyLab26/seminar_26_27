# Model Routing for Travel Planning: Cost per Request vs. Quality

CSC13114 Seminar, class 23KTPM1, topic B5 (cutting model cost).

**Question:** Does model routing reduce the average API cost per travel-planning request (USD) while maintaining response quality, compared with always using one high-performance model?

**Headline result (median of 5 runs):** routing cost $0.000573 per request against $0.000649 for Always Large, an 11.2% saving, with a pass rate 3.3 percentage points lower (93.3% vs 96.7%). Full numbers, spread and limits are in [`REPORT.md`](REPORT.md).

## Re-run the measurement (no API key, no cost)

The measurement replays the raw model responses recorded in `results/run-1` to `results/run-5`. It makes no network calls.

Requirements: Node.js 18 or newer (the study used v24.11.1) and Git.

```bash
git clone https://github.com/ntmthu22/seminar_26_27.git
cd seminar_26_27
npm run measure
```

`npm run measure` recomputes cost, pass rate, quality and latency for every policy from the recorded runs and prints the tables. It also rewrites `results/summary.md` and `results/summary.json`. It needs no `npm install` and no `.env` file.

**What to expect:** the printed table should match `results/summary.md` exactly, because the replay is deterministic. The two policies in the research question are `A_large_only` and `B_routing`. For example, `B_routing` shows cost 0.000573 [0.000546–0.000583] and pass rate 93.3 [90.0–96.7]. Each cell is the median across five runs with [min–max]. The same output also shows the reference policies Always Small, Medium-to-Large and an Oracle router.

## Optional commands

Run `npm install` once for the commands below that use the SDKs.

| Command | What it does | Needs API key |
|---|---|---|
| `npm test` | Runs the tests with a fake provider. The values are not research results. | No |
| `npm run estimate` | Prints the planned number of calls and the budget. | No |
| `npm run simulate:measured` | Cost model for different request mixes, using token counts measured in `results/run-*/raw.jsonl`. Writes `results/simulation/`. It is a model, not a measurement. | No |
| `npm run simulate` | The same cost model with assumed token counts. | No |
| `npm run app:demo` | Starts the routed travel-planner demo with canned responses. | No |
| `npm run measure:live` | Collects new live data from Groq, then analyses it. | Yes |
| `npm run check` | Pre-submission checklist for the repository. | No |

## Collect new live data (optional, costs money)

The recorded study used five runs of 750 API calls in total, with an estimated spend of $0.2791 (judge calls: $0.1189).

1. `npm install`
2. Create a file named `.env` in the project root with `GROQ_API_KEY=<your key>`. Do not commit it; `.gitignore` already excludes it.
3. `npm run estimate`, then `npm run measure:live`.

Live collection writes new files under `results/run-N/` and the cap in `config.json` (`budget_usd_cap`, USD 8) stops it before spending more. New runs will give different numbers from the recorded ones because model outputs and latency vary.

## Repository layout

| Path | Contents |
|---|---|
| `config.json` | Model IDs, prices (Groq pricing page, read 2026-11-16), pass threshold, −5 pp margin, number of runs, budget cap, routing policy |
| `data/prompts.json` | The 30 Vietnamese prompts (10 simple, 10 medium, 10 complex) with their checks; `data/LABELING.md` explains the labels |
| `src/` | `collect.js` (live collection), `analyze.js` (replay and statistics), `router.js`, `providers.js`, `prompts.js`, `simulate.js`, `cli.js` |
| `results/run-1` to `run-5` | Raw output of every reported run (`raw.jsonl`: one model call per line) |
| `results/summary.md`, `results/summary.json` | Output of `npm run measure` |
| `results/simulation/` | Output of `npm run simulate:measured` |
| `app/server.js` | Small routed travel-planner demo |
| `REPORT.md` | The study: setup, baseline, numbers with spread, recommendation, limits, sources |
| `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md`, `TALK.md` | Assistant log, self-assessment, link to the recorded talk |

## Setup used for the recorded runs

Groq API; small model and router `openai/gpt-oss-20b`; large model and judge `openai/gpt-oss-120b`; Node.js v24.11.1 on Windows; calls executed one after another. Machine model and network conditions were not recorded.
