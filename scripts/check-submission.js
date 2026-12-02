'use strict';
// Pre-submission checklist. Exits 1 if anything is missing. Run: npm run check
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => (fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : null);
const problems = []; const ok = [];
const check = (cond, good, bad) => (cond ? ok.push(good) : problems.push(bad));

const report = read('REPORT.md');
check(report && /^Repository:\s*https:\/\/github\.com\/\S+/.test(report.split('\n')[0]), 'REPORT.md line 1 has the repository link', 'REPORT.md line 1 must be "Repository: https://github.com/..."');
if (report) {
  const words = report.split(/\s+/).filter(Boolean).length;
  check(words <= 1800, `REPORT.md length ${words} words (about 3 pages or less)`, `REPORT.md is ${words} words: likely over 3 pages, shorten it`);
}
for (const f of ['REPORT.md', 'AI-LOG.md', 'SELF_ASSESSMENT_REPORT.md', 'TALK.md']) {
  const t = read(f);
  const n = t ? (t.match(/TODO/g) || []).length : -1;
  check(n === 0, `${f}: no TODO left`, t === null ? `${f} is missing` : `${f}: ${n} TODO left`);
}
check(fs.existsSync(path.join(ROOT, 'slides.pdf')), 'slides.pdf present', 'slides.pdf is missing (download the deck as PDF)');
const runs = fs.existsSync(path.join(ROOT, 'results')) ? fs.readdirSync(path.join(ROOT, 'results')).filter((d) => /^run-\d+$/.test(d) && fs.existsSync(path.join(ROOT, 'results', d, 'raw.jsonl'))) : [];
check(runs.length >= 5, `${runs.length} runs in results/`, `only ${runs.length} run(s) in results/ (need at least 5, or explain why in REPORT.md)`);
check(fs.existsSync(path.join(ROOT, 'results', 'summary.md')), 'results/summary.md present', 'results/summary.md missing: run npm run measure and commit it');
const log = read('.gitignore') || '';
check(!fs.existsSync(path.join(ROOT, '.env')), 'no .env file in the folder', '.env exists: make sure the API key is not in the zip or the repo');
console.log(ok.map((x) => 'OK    ' + x).concat(problems.map((x) => 'TODO  ' + x)).join('\n'));
console.log(problems.length ? `\n${problems.length} thing(s) to fix before submitting.` : '\nAll checks passed.');
process.exit(problems.length ? 1 : 0);
