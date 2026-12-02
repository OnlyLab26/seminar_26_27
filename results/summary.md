# Results (5 runs; each cell = median [min–max] across runs)

Dataset complete: YES
Expected runs: 5
Expected prompts per run: 30

Models: small=openai/gpt-oss-20b, large=openai/gpt-oss-120b, router=openai/gpt-oss-20b, judge=openai/gpt-oss-120b
Prices read on 2026-11-16 from https://groq.com/pricing/

**Warnings:**
- run-5: 1 invalid router output(s); fallback to Large. Invalid predictions count as incorrect.

Evaluation score = % of responses with quality >= 8/10.

| Policy | Cost/request (USD) | Pass rate (%) | Quality (/10) | Latency mean (ms) | Latency p50 (ms) | Latency p95 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| A_large_only | 0.000649 [0.000617–0.000656] | 96.7 [93.3–100.0] | 9.83 [9.66–9.92] | 2703 [2559–2763] | 2872 [2617–2950] | 4196 [3948–4673] |
| S_small_only | 0.000368 [0.000360–0.000387] | 96.7 [90.0–96.7] | 9.49 [9.46–9.64] | 1827 [1788–2003] | 1828 [1791–2007] | 2866 [2604–3306] |
| B_routing | 0.000573 [0.000546–0.000583] | 93.3 [90.0–96.7] | 9.62 [9.49–9.74] | 2971 [2962–3165] | 2721 [2547–2878] | 4937 [4661–5554] |
| B_medium_to_large | 0.000672 [0.000641–0.000679] | 93.3 [90.0–96.7] | 9.75 [9.56–9.81] | 3319 [3203–3398] | 3512 [3377–3736] | 4937 [4661–5554] |
| Oracle_perfect_router | 0.000507 [0.000491–0.000529] | 93.3 [90.0–96.7] | 9.56 [9.49–9.74] | 2303 [2241–2427] | 1925 [1810–2095] | 4196 [3948–4673] |

## Against A_large_only (per run, then median [min–max])

| Policy | Cost saving (%) | Pass rate delta (pp) | Quality delta | Latency mean delta (ms) | Latency p50 delta (ms) |
|---|---:|---:|---:|---:|---:|
| S_small_only | 43.2 [40.3–43.3] | -3.3 [-10.0–3.3] | -0.32 [-0.42–-0.08] | -872 [-975–-619] | -1076 [-1123–-610] |
| B_routing | 11.2 [10.1–14.0] | -3.3 [-10.0–3.3] | -0.19 [-0.33–0.02] | 314 [200–462] | -72 [-357–105] |
| B_medium_to_large | -4.0 [-4.7–-2.2] | -3.3 [-10.0–3.3] | -0.08 [-0.33–0.08] | 644 [541–695] | 714 [568–803] |
| Oracle_perfect_router | 20.0 [18.5–22.7] | -3.3 [-10.0–3.3] | -0.19 [-0.33–0.02] | -373 [-499–-256] | -1025 [-1062–-536] |

Quality is considered maintained when the median pass-rate delta is no worse than -5 percentage points.
- S_small_only: maintained (median delta -3.3 pp)
- B_routing: maintained (median delta -3.3 pp)
- B_medium_to_large: maintained (median delta -3.3 pp)
- Oracle_perfect_router: maintained (median delta -3.3 pp)

## By complexity level (mean cost USD / mean quality)

| Policy | Simple | Medium | Complex |
|---|---:|---:|---:|
| A_large_only | 0.000297 / 9.50 | 0.000697 / 10.00 | 0.000962 / 10.00 |
| S_small_only | 0.000198 / 9.38 | 0.000393 / 9.70 | 0.000511 / 9.60 |
| B_routing | 0.000235 / 9.38 | 0.000469 / 9.70 | 0.001030 / 10.00 |
| B_medium_to_large | 0.000235 / 9.38 | 0.000756 / 10.00 | 0.001030 / 10.00 |
| Oracle_perfect_router | 0.000198 / 9.38 | 0.000393 / 9.70 | 0.000962 / 10.00 |

Router accuracy vs hand labels: 1.000 [0.933–1.000]

Consistency (mean per-prompt standard deviation of quality across runs; lower = steadier):
- A_large_only: 0.335
- S_small_only: 0.642
- B_routing: 0.504
- B_medium_to_large: 0.399
- Oracle_perfect_router: 0.549

Total spend of recorded runs, all calls: $0.2791 (Judge: $0.1189).
Judge cost is NOT included in any policy cost per request.
