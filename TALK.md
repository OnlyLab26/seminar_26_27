# Recorded talk

**Link:** <paste the unlisted YouTube or shared Drive link here>

Title: Model Routing for Travel Planning: Cost per Request vs. Quality
Speakers: Nguyễn Trần Minh Thư (22127403), Hoàng Trí Luật (22127253)
Language: English script below (the recording may be in Vietnamese; slides in English, see `slides.pdf`)
Length: <mm:ss, at most 8:00>

Before submitting: open the link in a private window to confirm it plays without signing in.

## Who presents what

Thư presents the question, the setup, how quality is scored, and the limits. Luật presents the measurement, the results and the recommendation.

| Slide | Content | Speaker | Planned time | Time in recording |
|---:|---|---|---:|---|
| 1 | The question (opens the talk) | Thư | 0:40 | <mm:ss> |
| 2 | Why we chose the topic | Thư | 0:40 | <mm:ss> |
| 3 | Setup: models, prices, policies A and B | Thư | 0:35 | <mm:ss> |
| 4 | How quality is scored | Thư | 1:00 | <mm:ss> |
| 5 | The measurement running (`npm run measure`) | Luật | 0:45 | <mm:ss> |
| 6 | Headline number with unit and spread | Luật | 1:30 | <mm:ss> |
| 7 | Results by complexity, router accuracy | Luật | 1:00 | <mm:ss> |
| 8 | Limits | Thư | 0:35 | <mm:ss> |
| 9 | Recommendation, including when not to use it (closes the talk) | Luật | 1:15 | <mm:ss> |

Planned total: 7:40 (Thư 3:30, Luật 4:30).

## Speaking script

Text in [square brackets] is an action, not spoken.

### Slide 1: The question (Thư, 0:40)

Hello everyone. I'm Thư, and this is Luật. We worked on topic B5, cutting the cost of using AI models.

Our question is this: if an AI travel planner does not send every request to the biggest model, but uses a router that picks a small or a large model, does the cost per request go down, and does the quality hold up?

Our test set has 30 Vietnamese requests at three levels. [point to the three cards] Simple, like asking for five places to visit in Da Lat. Medium, like a three-day plan with a budget of three million dong. And complex, like a family with a four-year-old and a seventy-year-old, with a limit of twelve million.

### Slide 2: Why this topic (Thư, 0:40)

Why this topic? Because solo travel is growing. In TravelBoom's 2026 survey, 59% of US leisure travellers had taken a solo trip in the past five years, up from 46% in 2025.

A solo traveller has nobody to share the research with, so a tool that turns one sentence into a full itinerary in seconds is very convenient. Phocuswright reports that 56% of US travellers used AI for travel in the past twelve months, up from 43%.

But TravelBoom also found that trust in AI fell from 67% to 56%. So our problem is: how do we serve many people at low cost without losing quality? One note: these are US surveys, not specific to Vietnam.

### Slide 3: Setup (Thư, 0:35)

We used Groq. The small model is gpt-oss-20b and the large model is gpt-oss-120b. The router is also the small model, and the judge is the large model. The large model costs twice as much as the small one.

We compare two policies. A always uses the large model; this is our baseline. B is routing: simple and medium requests go to the small model, complex ones go to the large model. Both run on the same 30 requests, five times, one call after another so latency is not distorted.

### Slide 4: How quality is scored (Thư, 1:00)

Each answer is scored out of ten. [point to the three cards] Four points come from machine checks: the structure, the number of days, the minimum number of places, and the budget. Six points come from the judge, the large model, on three criteria: constraints, feasibility and completeness, each from 0 to 2.

A score of 8 out of 10 or more is a pass. For example, prompt C01 must have three days and stay within twelve million dong.

We fixed one criterion before running anything: quality counts as maintained if routing's pass rate is no more than 5 percentage points below the baseline's. Now Luật will show you the measurement running.

### Slide 5: The measurement running (Luật, 0:45)

[Open the terminal and type `npm run measure`]

This command needs no API key, because it only replays the five recorded runs in the results folder. [point to one line of `raw.jsonl`] Each line is one real model call, with the model name and the token counts, and that is how cost is computed. This is measured data, not an estimate.

When the table prints, every number on the next slides is copied from it.

*(Backup: if the terminal fails, open `results/summary.md` and say the same.)*

### Slide 6: Headline result (Luật, 1:30)

This is the headline result. Every number is the median of five runs, with the minimum and maximum in brackets.

Cost per request fell from 0.000649 dollars to 0.000573 dollars, which is **11.2%** lower. Across the runs, the saving ranged from about 10 to 14%.

The pass rate dropped by 3.3 percentage points, from 96.7% to 93.3%. That is inside the 5-point limit we set. The quality score is 9.62 against 9.83.

But routing does not win on latency. Mean latency rose by a median of 314 milliseconds, and p95 latency went from about 4.2 seconds to 4.9 seconds, because of the extra router call. So the saving is real but modest, and there is a latency trade-off.

### Slide 7: Results by complexity (Luật, 1:00)

Splitting by level shows where the saving comes from. Medium requests get the biggest saving, from 0.000697 down to 0.000469. Simple requests are cheaper too.

For complex requests, routing costs slightly more, 0.001030 against 0.000962, because the large model is still called and we also pay for the router.

The router classified almost perfectly: median accuracy 1.000. In run 5 there was one invalid output, and the system fell back to the large model. A perfect router with no cost would save 20%; our real router saves 11.2%, and the difference is the router's own cost.

So what are the limits of this result? Over to Thư.

### Slide 8: Limits (Thư, 0:35)

There are several limits. We have only 30 prompts and five runs, and each prompt is worth 3.3 percentage points, so small differences may just be noise.

The judge is an AI model, so it may be biased, and importantly it **does not check** whether places, prices or opening hours are real. Costs are estimates from token counts and published prices, not an invoice. We did not record the machine or the network, so latency is hard to reproduce.

Next steps are more prompts, more runs, independent fact-checking, and a cheaper router. With those limits in mind, Luật will close with our recommendation.

### Slide 9: Recommendation (Luật, 1:15)

Our recommendation: use routing when most requests are simple or medium, and you can accept a little more latency.

We also used a cost model with measured token counts, assuming a perfect router. With a balanced mix like our test set, it saves 11.8%. When most requests are simple, 16.1%. And when 60% are complex, only 4.1%. This is a model, not a measurement, and it does not include quality.

Do not use it where p95 latency matters, or where facts must be verified, because the judge does not check facts. And always keep a fallback to the large model when the router returns a badly formed answer.

Thank you. We are happy to take questions.

## Where the numbers on the slides come from

- Slides 3 to 7: `results/summary.md` (produced by `npm run measure`) and `config.json`.
- Slide 9: `results/simulation/simulation.md` (produced by `npm run simulate:measured`; a cost model, not a measurement).
- Slide 2 is motivation only and its figures come from published surveys, not from our logs (read on 23 November 2026):
  - 59% of US leisure travellers took a solo trip in the past five years, up from 46% in 2025: TravelBoom 2026 Leisure Travel Study, as reported at https://gcn.com/?p=21075 (24 August 2026).
  - 56% of travellers used AI for travel in the past 12 months, up from 43%: Phocuswright, *The AI Surge*, https://www.phocuswire.com/news/online/shift-travel-behavior-ai-surge-phocuswright-research
  - 67% use AI to plan trips and trust fell from 67% to 56%: TravelBoom 2027 Leisure Travel Study, https://www.prnewswire.com/news-releases/travelers-are-using-ai-more-and-trusting-it-less-travelbooms-2027-leisure-travel-study-finds-302941655.html (17 November 2026).
  - These are US surveys and are not specific to Vietnam.
