# What is still yours to do (nothing below can be done by an assistant)

1. **Register topic B5** in the sheet before Sunday 15 Nov 2026, 22:00 (first team to write in the row has it).
2. Create the public GitHub repo, push this folder, put its URL on line 1 of `REPORT.md` and in the README clone command.
3. Check the three model ID strings in `config.json` on the official model-ids page; fix if wrong; note the date.
4. Run `npm run estimate`, then one live run: `node src/cli.js collect --runs 1`. Read the spend line, look at 3-4 raw answers by eye (does every answer end with a valid JSON block? is the router valid JSON? does the judge output parse?). Fix prompts in `src/prompts.js` BEFORE the real runs; delete `results/run-*` afterwards.
5. Have a second member label the 30 prompts independently (`data/LABELING.md`).
6. Hand-score about 10 answers and compare with the judge; report the gap.
7. Run all 5 live runs (`npm run measure:live`), commit `results/`.
8. Download the deck as PDF from the slides link (https://claude.ai/artifact/8nw9VuCyTL4MPPzj3HEUfk), fill the pending slide 6 from results/summary.md, save as slides.pdf. Fill every TODO in `REPORT.md`, `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md`, `TALK.md`; build `slides.pdf`; record the talk (max 8 min, all members speak).
9. Post in the Facebook group AWAD FIT HCMUS by 29 Nov 22:00, starting with `#AWADSeminar23KTPM1`, with title, question, one headline number and the talk link.
10. Zip the repo including `.git`, named `<ID1>-<ID2>-<ID3>_<total>.zip`, and submit from the student Google account.
11. After the live runs: `npm run simulate:measured`, commit `results/simulation/`, and demo `npm run app` (live) or `npm run app:demo` in the video.
12. Before zipping, run `npm run check` until it passes.
13. Delete this file before the final zip if you like; it is not required.
