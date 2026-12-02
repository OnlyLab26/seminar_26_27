# AI-LOG

**Tool:** Claude (claude.ai chat), used by 2 members (Nguyễn Trần Minh Thư, Hoàng Trí Luật).

## What the assistant was used for

| Part | What it did |
|---|---|
| Direction | Proposed the question, the 30-prompt design and the A/B structure |
| Repository | Wrote the first version of the harness (`src/`), replay mode, prompts, scoring and report templates |
| Prices | Looked up prices; the team checked them on the official Groq pricing page |
| Report, slides, talk | Drafted the report, the slides and the speaking script from `results/summary.md`; reviewed the repository against the rubric |
| Number checks | Re-ran `npm run measure` and `npm run simulate:measured` on the repository and compared the output with the report and slides |

## Changed

- **Provider and prices:** the scaffold's cost model assumed Claude models and prices read on 2026-11-14. We switched to Groq `openai/gpt-oss-20b` and `openai/gpt-oss-120b`, with prices from https://groq.com/pricing/ read on 2026-11-16 (`config.json`).
- **Quality criterion:** the pass threshold (8/10) and the −5 pp margin were fixed in `config.json` before the live runs.
- **Latency figures in the report:** the draft gave +268 ms (mean) and −151 ms (p50), which were differences between two medians. We replaced them with the per-run median differences printed in `results/summary.md`: +314 ms [200–462] and −72 ms [−357–105].
- **Stale text removed:** the draft still said live collection was "not yet completed" after the five runs existed; we rewrote the results sections from `summary.md`.
- **Cost model:** `results/simulation/` still held the placeholder run (assumed tokens, Claude prices). We regenerated it with `npm run simulate:measured` so it uses measured tokens and Groq prices.

## Rejected

- Price figures from blog posts and news articles that appeared in the assistant's web search: not used. Only the Groq pricing page is cited.
- A slide claim from the assistant that "routing costs more when most requests are complex": rejected, see below.
- A break-even figure of about 68% complex requests, computed by the assistant from per-level mean costs: rejected because no log or measured model backs it; replaced by the measured simulation figures (11.8%, 16.1%, 4.1%).

## What the assistant got wrong, and how we caught it

1. **A cost claim the data contradicts.** The assistant's first slide said routing costs more when most requests are complex and gave a 68% break-even computed by hand. After running `npm run simulate:measured` on our own `results/`, the model showed routing still saves 4.1% at a 60% complex mix. The claim and the figure were removed and replaced by the simulation output.
2. **Numbers that no log contained.** The assistant copied the report's +268 ms / p95 +741 ms latency differences onto a slide. Checking them against `results/summary.md` showed that the log prints +314 ms [200–462] for the mean and −72 ms [−357–105] for p50, so the report and slide were corrected.
3. **A benchmark that measured the wrong thing.** The scaffold's simulation used assumed token counts and Claude prices, which do not describe our Groq experiment. We noticed the "ASSUMED token counts" header and the Claude pricing URL in `simulation.md`, then regenerated it from `raw.jsonl`.
