# Self-assessment

Team: Nguyễn Trần Minh Thư (22127403), Hoàng Trí Luật (22127253). Marks are claimed only where a file, a log or a time in the recording shows the work.

| # | Criterion | Max | Marks claimed | Evidence |
|---|---|---:|---:|---|
| 1 | The question and the baseline | 15 | 14 | `REPORT.md` section 1 (question with metric and unit, Always Large baseline, "Held fixed" paragraph) and section 3 (same prompts, same recorded answers, only the selection rule differs). Not 15: B is computed from recorded calls, not run as a separate live pipeline (section 3 and 7). |
| 2 | The measurement re-runs | 30 | 26 | `README.md`; `npm run measure` replays `results/run-1` to `run-5/raw.jsonl` without an API key and prints `results/summary.md` (median and [min–max] over 5 runs). Every number in `REPORT.md` comes from `summary.md` or `results/simulation/simulation.md`. Not 30: live collection needs a paid key and was not re-run by a third party; machine and network were not recorded. |
| 3 | Findings and recommendation | 20 | 17 | `REPORT.md` section 5 (changes with spread, cost by level), section 6 (when to use, when not to use, what would change the result) and section 7 (limits). Not 20: only 30 prompts and 5 runs, and answers were not fact-checked. |
| 4 | The talk | 15 | 12 | `TALK.md` link. Provisional: score on the recording and add the mm:ss of the question, the measurement shown, the headline number with spread, the recommendation, and each member's part. |
| 5 | Sources and facts | 10 | 9 | `REPORT.md` References; `config.json` `prices_source` (https://groq.com/pricing/, read 2026-11-16); model IDs in `config.json` and section 2. Not 10: model IDs and pricing were read from the vendor pages only on the dates given. |
| 6 | AI-LOG.md | 10 | 9 | `AI-LOG.md`: Changed, Rejected, and three entries under "What the assistant got wrong" with how each was caught. |
| | **Total** | 100 | **87** | The number in the zip file name: `<ID1>-<ID2>_87.zip` (IDs ascending). |

## What we did not manage

- We did not fact-check the places, prices or opening hours in the travel plans; the judge scores constraints, feasibility and completeness only.
- Only 30 prompts and 5 runs, and one provider (Groq) with one model family.
- Machine specification and network conditions were not recorded, so latency is hard to reproduce.
- Policy B was computed from recorded answers rather than run live as its own pipeline.
- The cost simulation is a model and does not estimate quality.
