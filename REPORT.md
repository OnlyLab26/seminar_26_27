Repository: https://github.com/ntmthu22/seminar_26_27

# Model Routing for Travel Planning: Cost per Request vs. Quality

**Authors:** Nguyễn Trần Minh Thư; Hoàng Trí Luật\
**Course / class:** CSC13114 Seminar, class 23KTPM1\
**Date:** 21 November 2026

## Abstract

This study tests whether model routing reduces the estimated API cost of Vietnamese travel-planning requests while keeping quality close to an always-large-model baseline. We evaluated 30 prompts (10 simple, 10 medium, 10 complex) over five runs on Groq. The baseline sent every request to `openai/gpt-oss-120b`. The routing policy used `openai/gpt-oss-20b` for simple and medium prompts and `openai/gpt-oss-120b` for complex prompts, with the small model also acting as router. Routing reduced median estimated cost per request by **11.2%** (per-run range 10.1–14.0%), from $0.000649 to $0.000573. Its median pass rate was 93.3%, **3.3 percentage points below** the baseline's 96.7%, inside the pre-defined 5-point margin. Latency was worse: mean latency rose by a median of 314 ms (range 200–462 ms) and p95 latency from 4,196 to 4,937 ms. The result is a modest saving that depends on the mix of requests.

## 1. Question, Baseline and Hypothesis

**Question:** Does model routing reduce the average API cost per travel-planning request (USD) while maintaining response quality, compared with always using one high-performance model?

- **A, Always Large (baseline):** every prompt is answered by the large model.
- **B, Model Routing (change):** a router classifies each prompt; simple and medium go to the small model, complex to the large model.

**Hypothesis:** routing lowers cost by reserving the large model for complex requests. Quality counts as maintained if the median pass-rate difference (B − A) is no worse than **−5 percentage points** (`config.json`, fixed before the runs).

**Held fixed:** the same 30 prompts, the same prompts and settings for each model, the same recorded answers, the same judge, the same prices, and sequential calls. Only the model-selection rule differs between A and B.

## 2. Models, Provider and Pricing

All live calls used the Groq API. Node.js v24.11.1 on Windows. Exact machine model, Windows build and network conditions were not recorded.

| Role | Model ID |
|---|---|
| Small generation and router | `openai/gpt-oss-20b` |
| Large generation and judge | `openai/gpt-oss-120b` |

| Model | Input / 1M tokens | Output / 1M tokens |
|---|---:|---:|
| GPT-OSS 20B | $0.075 | $0.30 |
| GPT-OSS 120B | $0.15 | $0.60 |

Prices were read from https://groq.com/pricing/ on 16 November 2026 (Developer Plan rates, recorded in `config.json`). They give comparable cost estimates, not necessarily the amount billed to this account. Total estimated spend for all recorded calls was $0.2791, of which $0.1189 was judging. Judge calls are excluded from policy cost because judging is evaluation, not part of the deployed policy.

## 3. Data and Design

The 30 Vietnamese prompts are S01–S10 (simple), M01–M10 (medium) and C01–C10 (complex), each with a hand-assigned level and machine-checkable constraints. Each run records, for every prompt, one small-model answer, one large-model answer and one router decision, then judges both answers. A and B are computed from these recorded calls: B takes the router call plus the answer of the model it selects. This gives a paired comparison but means B was not run as a separate live pipeline.

Routing policy: simple → small, medium → small, complex → large. An invalid router output falls back to the large model and counts as a wrong prediction for router accuracy. One invalid output occurred, in run 5.

## 4. Evaluation Method

Programmatic checks cover response structure and, where applicable, trip length, minimum number of places and budget. A separate large-model judge scores constraints, feasibility and completeness, each 0–2. The total is normalised to 0–10; a response **passes at 8/10 or more**. We report cost per request, pass rate, quality, and latency (mean, p50, p95). B latency includes the router call and the selected generation call. Every figure is the median over five runs with [min–max]. All numbers come from `results/summary.md`, reproduced by `npm run measure` (replay, no API key).

## 5. Results

### 5.1 Headline comparison

| Metric | A: Always Large | B: Routing |
|---|---:|---:|
| Cost / request (USD) | 0.000649 [0.000617–0.000656] | 0.000573 [0.000546–0.000583] |
| Pass rate | 96.7% [93.3–100.0] | 93.3% [90.0–96.7] |
| Quality (/10) | 9.83 [9.66–9.92] | 9.62 [9.49–9.74] |
| Mean latency (ms) | 2,703 [2,559–2,763] | 2,971 [2,962–3,165] |
| p50 latency (ms) | 2,872 [2,617–2,950] | 2,721 [2,547–2,878] |
| p95 latency (ms) | 4,196 [3,948–4,673] | 4,937 [4,661–5,554] |

Per run, against A: cost saving **11.2%** [10.1–14.0]; pass-rate difference **−3.3 pp** [−10.0 to +3.3], meeting the −5 pp criterion on the median; quality difference −0.19 [−0.33 to +0.02]; mean latency +314 ms [+200 to +462]; p50 latency −72 ms [−357 to +105]. With 30 prompts, one prompt equals 3.3 pp, so the pass-rate gap is within one-prompt noise.

### 5.2 By complexity and reference policies

Mean cost per request, A versus B: simple $0.000297 vs $0.000235; medium $0.000697 vs $0.000469; complex $0.000962 vs $0.001030. The saving comes from simple and medium prompts; complex prompts cost about 7% more under routing because the router call is added to a large-model call. Router accuracy against hand labels was 1.000 [0.933–1.000]. A perfect router (Oracle, no router cost) would save 20.0% [18.5–22.7], so about 9 points of the possible saving are lost to router overhead.

Always Small saved 43.2% [40.3–43.3] with the same median pass-rate difference (−3.3 pp [−10.0 to +3.3]) and quality 9.49. In this dataset, therefore, Always Small also meets the quality criterion; routing's advantage is a higher quality score on complex prompts (10.00 vs 9.60), not a larger saving. Sending medium prompts to the large model as well cost 4.0% more than A. Mean per-prompt quality standard deviation across runs was 0.335 for A and 0.504 for B.

## 6. Discussion and Recommendation

**What changed and by how much.** Routing cut cost by about one-ninth at a pass-rate loss within the pre-defined margin, but added latency (+314 ms mean, higher p95) because of the extra router call.

**When routing is worth using.** When most traffic is simple or medium, cost matters more than the last few hundred milliseconds, and a fallback to the large model is kept. A cost model using measured token counts (`results/simulation/simulation.md`, a model, not a measurement) gives savings of 11.8% for a balanced mix like the test set and 16.1% for a mostly simple mix (60/25/15), assuming a perfect router.

**When not to use it.** (1) Mostly complex traffic: the same model gives only 4.1% saving at 60% complex, and observed complex prompts cost more under routing. (2) Latency-critical paths, where p95 rose from 4,196 to 4,937 ms. (3) Tasks where factual correctness must be verified, since the judge does not check facts. (4) If a small model alone is acceptable, Always Small is cheaper still in this dataset; routing is justified only where complex requests need the large model.

**What would change the result.** A different price gap between models (here the large model costs 2×), a harder or easier request mix, a cheaper or more accurate router, a larger prompt set, or an independent fact-check of answers.

## 7. Limitations

Only 30 prompts and five runs: findings may not generalise to other tasks, languages or users, and five runs are not enough for strong statistical claims. The LLM judge may be inconsistent or biased and **does not verify** places, opening hours, prices or travel times, so high scores do not guarantee correct recommendations. Router outputs can be invalid (once in run 5); fallback reduces but does not remove the risk. Costs are estimates from recorded tokens and published rates, not an invoice. B is computed from recorded answers. Hardware and network conditions were not recorded, which limits latency reproducibility. The cost simulation is a model and does not model quality.

## 8. Conclusion

For this 30-prompt dataset, model routing reduced median estimated cost per request by 11.2% with a 3.3 pp lower pass rate, inside the 5 pp margin, but with higher mean and p95 latency. Savings come from simple and medium prompts and shrink as the share of complex requests grows. The benefit is modest and workload-dependent; larger prompt sets, more runs and independent fact-checking are needed before deployment-level conclusions.

## References

1. Groq, **Pricing**, https://groq.com/pricing/ (read 16 November 2026): token prices used in `config.json`.
2. Groq, **Supported Models**, https://console.groq.com/docs/models (accessed 16 November 2026): model identifiers.
3. Groq, **API Reference**, https://console.groq.com/docs/api-reference (accessed 21 November 2026).
