'use strict';
// COST MODEL (not a measurement). Computes expected cost per request of "always large" vs "routing"
// from token counts and prices. Token counts are ASSUMED unless results/ holds real runs
// (--from-results), in which case the measured mean tokens are used instead.
const fs = require('fs');
const path = require('path');
const { config, prompts, cost, readJsonl, mean, ROOT } = require('./lib');

const LEVELS = ['simple', 'medium', 'complex'];

function assumed() {
  const out = { simple: 500, medium: 1300, complex: 2400 };
  const inn = { simple: 250, medium: 280, complex: 320 };
  const tok = {};
  for (const role of ['small', 'large']) { tok[role] = {}; for (const l of LEVELS) tok[role][l] = { in: inn[l], out: out[l] }; }
  return { tok, router: { in: 230, out: 10 }, source: 'ASSUMED token counts (placeholders, not measured)' };
}

function measured(dir) {
  const P = prompts(); const lv = Object.fromEntries(P.map((p) => [p.id, p.level]));
  const acc = {}; const rt = [];
  for (const d of fs.readdirSync(dir).filter((x) => /^run-\d+$/.test(x))) {
    for (const r of readJsonl(path.join(dir, d, 'raw.jsonl'))) {
      if (r.kind === 'gen') { const k = `${r.role}|${lv[r.prompt_id]}`; (acc[k] = acc[k] || []).push(r); }
      if (r.kind === 'route') rt.push(r);
    }
  }
  const base = assumed(); let complete = rt.length > 0;
  for (const role of ['small', 'large']) for (const l of LEVELS) {
    const a = acc[`${role}|${l}`];
    if (!a || !a.length) { complete = false; continue; }
    base.tok[role][l] = { in: mean(a.map((x) => x.input_tokens)), out: mean(a.map((x) => x.output_tokens)) };
  }
  if (rt.length) base.router = { in: mean(rt.map((x) => x.input_tokens)), out: mean(rt.map((x) => x.output_tokens)) };
  base.source = complete ? 'MEASURED mean token counts from results/run-*/raw.jsonl' : 'PARTLY measured (some cells missing, assumed instead)';
  return base;
}

function model(cfg, T, largeModel) {
  const cS = {}, cL = {};
  for (const l of LEVELS) {
    cS[l] = cost(cfg, cfg.models.small, T.tok.small[l].in, T.tok.small[l].out);
    cL[l] = cost(cfg, largeModel, T.tok.large[l].in, T.tok.large[l].out);
  }
  const rc = cost(cfg, cfg.models.router, T.router.in, T.router.out);
  return { cS, cL, rc };
}

// Wrong router predictions are spread evenly over the two other levels.
const pSmall = (level, a) => (level === 'complex' ? 1 - a : a + (1 - a) / 2); // policy: simple+medium -> small

function expected(M, mix, a) {
  let A = 0, B = M.rc;
  for (const l of LEVELS) { A += mix[l] * M.cL[l]; B += mix[l] * (pSmall(l, a) * M.cS[l] + (1 - pSmall(l, a)) * M.cL[l]); }
  return { A, B, saving: 100 * (1 - B / A) };
}

function run({ fromResults = false, out } = {}) {
  const cfg = config();
  const T = fromResults ? measured(path.join(ROOT, 'results')) : assumed();
  out = out || path.join(ROOT, 'results', 'simulation');
  fs.mkdirSync(out, { recursive: true });
  const mixes = { 'balanced (1/3 each, like the test set)': { simple: 1 / 3, medium: 1 / 3, complex: 1 / 3 }, 'mostly simple (60/25/15)': { simple: .6, medium: .25, complex: .15 }, 'mostly complex (15/25/60)': { simple: .15, medium: .25, complex: .6 } };
  const larges = [cfg.models.large, cfg.models.judge];
  const acc = [1, 0.9, 0.8, 0.6];
  const L = [];
  L.push('# Cost model: routing vs always-large', '', '> **This is a model, not a measurement.** It shows what the formulas imply for given prices and token counts. Quality is NOT modelled here; see the required-pass-rate table. Real conclusions come from `npm run measure`.', '');
  L.push(`Token source: **${T.source}**`, `Prices read ${cfg.prices_source.read_on} (${cfg.prices_source.url}).`, '');
  L.push('## Assumed or measured tokens per call (in / out)', '', '| Role | simple | medium | complex |', '|---|---|---|---|');
  for (const role of ['small', 'large']) L.push(`| ${role} | ${LEVELS.map((l) => `${T.tok[role][l].in.toFixed(0)} / ${T.tok[role][l].out.toFixed(0)}`).join(' | ')} |`);
  L.push(`| router | ${T.router.in.toFixed(0)} / ${T.router.out.toFixed(0)} (per request) | | |`, '');
  const rows = [['large_model', 'mix', 'router_accuracy', 'cost_A_usd', 'cost_B_usd', 'saving_pct']];
  for (const lm of larges) {
    const M = model(cfg, T, lm);
    L.push(`## Large model = ${lm}`, '', `Router call costs ${M.rc.toFixed(7)} USD per request. Cost per request for "always large" by level: ${LEVELS.map((l) => `${l} ${M.cL[l].toFixed(5)}`).join(', ')} USD. Small model: ${LEVELS.map((l) => `${l} ${M.cS[l].toFixed(5)}`).join(', ')} USD.`, '');
    L.push('| Traffic mix | Router accuracy | Complex requests sent to small model (quality risk) | A: always large (USD) | B: routing (USD) | Saving (%) |', '|---|---|---|---|---|---|');
    for (const [mn, mix] of Object.entries(mixes)) for (const a of acc) {
      const e = expected(M, mix, a);
      L.push(`| ${mn} | ${(a * 100).toFixed(0)}% | ${((1 - a) * 100).toFixed(0)}% | ${e.A.toFixed(5)} | ${e.B.toFixed(5)} | ${e.saving.toFixed(1)} |`);
      rows.push([lm, mn, a, e.A, e.B, e.saving]);
    }
    L.push('', '**Warning:** the saving rises as router accuracy falls only because mistakes send complex requests to the small model, which is exactly where quality drops. Cost alone cannot rank routers; always read it next to the evaluation score.', '');
  }
  // Required small-model pass rate for quality to be "maintained"
  const margin = cfg.non_inferiority_margin_pp / 100;
  L.push('## What the small model must achieve on routed traffic to keep quality (arithmetic, no data)', '', `Quality is maintained if the overall evaluation score is at most ${cfg.non_inferiority_margin_pp} percentage points below the baseline: share_routed x (p_large - p_small) <= ${margin}. Required p_small on routed traffic, as a function of the large model's pass rate and the share of traffic routed to the small model (assuming a perfect router):`, '');
  L.push('| p_large | routed share 33% | routed share 50% | routed share 67% |', '|---|---|---|---|');
  for (const pl of [1, 0.95, 0.9, 0.8]) L.push(`| ${(pl * 100).toFixed(0)}% | ${[1 / 3, .5, 2 / 3].map((s) => (100 * Math.max(0, pl - margin / s)).toFixed(1) + '%').join(' | ')} |`);
  L.push('', 'Read: if the large model passes 90% of requests and two thirds of traffic goes to the small model, the small model must pass at least 82.5% of that traffic, or routing fails the quality criterion even though it is cheaper.', '');
  fs.writeFileSync(path.join(out, 'simulation.md'), L.join('\n'));
  fs.writeFileSync(path.join(out, 'simulation.csv'), rows.map((r) => r.join(',')).join('\n'));
  console.log(L.join('\n'));
}

if (require.main === module) run({ fromResults: process.argv.includes('--from-results') });
module.exports = { run, expected, model, assumed, pSmall };
