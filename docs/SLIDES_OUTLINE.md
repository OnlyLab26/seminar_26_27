# slides.pdf and the 8-minute talk: outline

Rubric criterion 4: open with the question, show the measurement running or its log, give the headline number with unit and spread, end with the recommendation. Numbers readable. Every member presents a part. Stay under 8 minutes recorded (10 live).

| Min | Slide | Who | Content |
|---|---|---|---|
| 0:00–0:40 | 1. Question | A | "Does model routing reduce the average API cost per travel-planning request (USD) while maintaining response quality, compared with using a single high-performance model?" One example prompt per level. |
| 0:40–1:30 | 2. Setup and what was held fixed | A | Models and prices with the date read, 30 prompts, A vs B, same recorded answers, N runs. |
| 1:30–2:30 | 3. How quality is scored | B | 4 machine-checked points + 6 judge points, normalised to 10. One scored example. |
| 2:30–3:30 | 4. Live demo of the measurement | B | Terminal: `npm run measure` printing the tables from `results/` (replay, no key). Show one raw line of `raw.jsonl`. |
| 3:30–5:00 | 5. Headline result | C | Cost per request A vs B, quality A vs B, with median [min–max] over N runs. Big readable numbers. |
| 5:00–6:00 | 6. By level and router accuracy | C | Where routing helped and where not; what a misroute cost. |
| 6:00–7:15 | 7. Recommendation, including when not to use it | A or C | Measured break-even; cases against. |
| 7:15–7:50 | 8. Limits | B | Judge bias, 30 prompts, B computed from recorded answers, prices change. |

All numbers on slides must be copied from `results/summary.md`. Slides in English.
