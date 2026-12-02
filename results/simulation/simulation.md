# Cost model: routing vs always-large

> **This is a model, not a measurement.** It shows what the formulas imply for given prices and token counts. Quality is NOT modelled here; see the required-pass-rate table. Real conclusions come from `npm run measure`.

Token source: **MEASURED mean token counts from results/run-*/raw.jsonl**
Prices read 2026-11-16 (https://groq.com/pricing/).

## Assumed or measured tokens per call (in / out)

| Role | simple | medium | complex |
|---|---|---|---|
| small | 241 / 584 | 253 / 1249 | 278 / 1681 |
| large | 241 / 436 | 253 / 1082 | 278 / 1495 |
| router | 207 / 138 (per request) | | |

## Large model = openai/gpt-oss-120b

Router call costs 0.0000569 USD per request. Cost per request for "always large" by level: simple 0.00030, medium 0.00069, complex 0.00094 USD. Small model: simple 0.00019, medium 0.00039, complex 0.00053 USD.

| Traffic mix | Router accuracy | Complex requests sent to small model (quality risk) | A: always large (USD) | B: routing (USD) | Saving (%) |
|---|---|---|---|---|---|
| balanced (1/3 each, like the test set) | 100% | 0% | 0.00064 | 0.00057 | 11.8 |
| balanced (1/3 each, like the test set) | 90% | 10% | 0.00064 | 0.00056 | 12.9 |
| balanced (1/3 each, like the test set) | 80% | 20% | 0.00064 | 0.00055 | 14.0 |
| balanced (1/3 each, like the test set) | 60% | 40% | 0.00064 | 0.00054 | 16.3 |
| mostly simple (60/25/15) | 100% | 0% | 0.00049 | 0.00041 | 16.1 |
| mostly simple (60/25/15) | 90% | 10% | 0.00049 | 0.00041 | 16.0 |
| mostly simple (60/25/15) | 80% | 20% | 0.00049 | 0.00041 | 15.9 |
| mostly simple (60/25/15) | 60% | 40% | 0.00049 | 0.00041 | 15.6 |
| mostly complex (15/25/60) | 100% | 0% | 0.00078 | 0.00075 | 4.1 |
| mostly complex (15/25/60) | 90% | 10% | 0.00078 | 0.00073 | 6.7 |
| mostly complex (15/25/60) | 80% | 20% | 0.00078 | 0.00071 | 9.3 |
| mostly complex (15/25/60) | 60% | 40% | 0.00078 | 0.00067 | 14.6 |

**Warning:** the saving rises as router accuracy falls only because mistakes send complex requests to the small model, which is exactly where quality drops. Cost alone cannot rank routers; always read it next to the evaluation score.

## What the small model must achieve on routed traffic to keep quality (arithmetic, no data)

Quality is maintained if the overall evaluation score is at most 5 percentage points below the baseline: share_routed x (p_large - p_small) <= 0.05. Required p_small on routed traffic, as a function of the large model's pass rate and the share of traffic routed to the small model (assuming a perfect router):

| p_large | routed share 33% | routed share 50% | routed share 67% |
|---|---|---|---|
| 100% | 85.0% | 90.0% | 92.5% |
| 95% | 80.0% | 85.0% | 87.5% |
| 90% | 75.0% | 80.0% | 82.5% |
| 80% | 65.0% | 70.0% | 72.5% |

Read: if the large model passes 90% of requests and two thirds of traffic goes to the small model, the small model must pass at least 82.5% of that traffic, or routing fails the quality criterion even though it is cheaper.
