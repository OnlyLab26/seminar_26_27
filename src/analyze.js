
'use strict';

// REPLAY mode: no API calls.
// Recomputes all metrics from saved JSONL records.

const fs = require('fs');
const path = require('path');

const {
  config,
  prompts,
  cost,
  readJsonl,
  mean,
  median,
  stdev,
  percentile,
  codeScore,
  parseJsonLoose,
  judgeScore,
  quality,
  ROOT
} = require('./lib');

const LEVELS = ['simple', 'medium', 'complex'];

const keyOf = (record) =>
  `${record.prompt_id}|${record.kind}|${record.role}|${record.target || ''}`;

function validRecord(record) {
  return (
    record &&
    typeof record.text === 'string' &&
    record.text.trim().length > 0 &&
    typeof record.model === 'string' &&
    Number.isFinite(record.input_tokens) &&
    record.input_tokens >= 0 &&
    Number.isFinite(record.output_tokens) &&
    record.output_tokens >= 0 &&
    Number.isFinite(record.latency_ms) &&
    record.latency_ms >= 0
  );
}

function listRuns(dir, maxRuns) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => {
      if (!entry.isDirectory()) return false;

      const match = entry.name.match(/^run-(\d+)$/);

      return match &&
        Number(match[1]) >= 1 &&
        Number(match[1]) <= maxRuns;
    })
    .map((entry) => entry.name)
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
}

function analyzeRun(cfg, P, recs) {
  const idx = new Map();

  let spendAll = 0;
  let spendJudge = 0;
  let invalidRecords = 0;

  for (const record of recs) {
    if (!validRecord(record)) {
      invalidRecords++;
      continue;
    }

    const recordCost = cost(
      cfg,
      record.model,
      record.input_tokens,
      record.output_tokens
    );

    spendAll += recordCost;

    if (record.kind === 'judge') {
      spendJudge += recordCost;
    }

    // Last valid record wins if a retry produced duplicates.
    idx.set(keyOf(record), record);
  }

  const rows = [];
  let skipped = 0;
  let routerInvalid = 0;

  for (const prompt of P) {
    const route = idx.get(
      `${prompt.id}|route|router|`
    );

    const side = {};
    let ok = !!route;

    for (const role of ['small', 'large']) {
      if (!ok) break;

      const generation = idx.get(
        `${prompt.id}|gen|${role}|`
      );

      const judge = idx.get(
        `${prompt.id}|judge|judge|${role}`
      );

      if (!generation || !judge) {
        ok = false;
        break;
      }

      const judgeResult = judgeScore(
        parseJsonLoose(judge.text)
      );

      if (judgeResult === null) {
        ok = false;
        break;
      }

      const code = codeScore(
        generation.text,
        prompt.checks
      );

      const q = quality(code, judgeResult);

      if (!Number.isFinite(q)) {
        ok = false;
        break;
      }

      side[role] = {
        cost: cost(
          cfg,
          generation.model,
          generation.input_tokens,
          generation.output_tokens
        ),
        lat: generation.latency_ms,
        q
      };
    }

    if (!ok) {
      skipped++;
      continue;
    }

    const parsedRoute = parseJsonLoose(route.text);
    const rawPrediction = parsedRoute?.level;

    const routerValid = LEVELS.includes(rawPrediction);

    if (!routerValid) {
      routerInvalid++;
    }

    // Safe fallback: invalid router output goes to Large.
    const prediction = routerValid
      ? rawPrediction
      : 'complex';

    rows.push({
      id: prompt.id,
      level: prompt.level,
      pred: prediction,
      routerValid,
      route: {
        cost: cost(
          cfg,
          route.model,
          route.input_tokens,
          route.output_tokens
        ),
        lat: route.latency_ms
      },
      ...side
    });
  }

  return {
    rows,
    skipped,
    routerInvalid,
    invalidRecords,
    spendAll,
    spendJudge
  };
}

function policies(cfg, rows) {
  const routed = (policy) =>
    rows.map((row) => {
      const selected = row[policy[row.pred]];

      return {
        id: row.id,
        level: row.level,
        cost: row.route.cost + selected.cost,
        lat: row.route.lat + selected.lat,
        q: selected.q
      };
    });

  const fixed = (role) =>
    rows.map((row) => ({
      id: row.id,
      level: row.level,
      cost: row[role].cost,
      lat: row[role].lat,
      q: row[role].q
    }));

  return {
    A_large_only: fixed('large'),
    S_small_only: fixed('small'),
    B_routing: routed(cfg.policy),

    B_medium_to_large: routed({
      ...cfg.policy,
      medium: 'large'
    }),

    Oracle_perfect_router: rows.map((row) => {
      const selected = row[cfg.policy[row.level]];

      return {
        id: row.id,
        level: row.level,
        cost: selected.cost,
        lat: selected.lat,
        q: selected.q
      };
    })
  };
}

function metrics(list, cfg) {
  const result = {
    n: list.length,

    cost_usd_per_request: mean(
      list.map((item) => item.cost)
    ),

    eval_score_pass_rate_pct:
      100 * mean(
        list.map((item) =>
          item.q >= cfg.pass_threshold ? 1 : 0
        )
      ),

    quality_out_of_10: mean(
      list.map((item) => item.q)
    ),

    latency_mean_ms: mean(
      list.map((item) => item.lat)
    ),

    latency_p50_ms: percentile(
      list.map((item) => item.lat),
      0.5
    ),

    latency_p95_ms: percentile(
      list.map((item) => item.lat),
      0.95
    )
  };

  for (const level of LEVELS) {
    const subset = list.filter(
      (item) => item.level === level
    );

    result[`cost_${level}`] = subset.length
      ? mean(subset.map((item) => item.cost))
      : NaN;

    result[`quality_${level}`] = subset.length
      ? mean(subset.map((item) => item.q))
      : NaN;
  }

  return result;
}

const spread = (values) => ({
  median: median(values),
  min: values.length ? Math.min(...values) : NaN,
  max: values.length ? Math.max(...values) : NaN,
  n: values.length
});

function analyze({
  dir = path.join(ROOT, 'results'),
  out
} = {}) {
  out = out || dir;

  const cfg = config();
  const P = prompts();

  if (!fs.existsSync(dir)) {
    throw new Error('No results directory: ' + dir);
  }

  const runs = listRuns(dir, cfg.runs);

  if (!runs.length) {
    throw new Error(
      'No valid run folders found in ' + dir
    );
  }

  const warnings = [];
  const perRun = [];

  if (runs.length !== cfg.runs) {
    warnings.push(
      `Found ${runs.length} run(s), but config.json specifies ${cfg.runs}.`
    );
  }

  for (const runName of runs) {
    const rawFile = path.join(
      dir,
      runName,
      'raw.jsonl'
    );

    if (!fs.existsSync(rawFile)) {
      warnings.push(`${runName}: raw.jsonl is missing.`);
      continue;
    }

    const result = analyzeRun(
      cfg,
      P,
      readJsonl(rawFile)
    );

    if (result.skipped) {
      warnings.push(
        `${runName}: ${result.skipped} prompt(s) skipped ` +
        'because required records or valid Judge scores are missing.'
      );
    }

    if (result.routerInvalid) {
      warnings.push(
        `${runName}: ${result.routerInvalid} invalid router output(s); ` +
        'fallback to Large. Invalid predictions count as incorrect.'
      );
    }

    if (result.invalidRecords) {
      warnings.push(
        `${runName}: ${result.invalidRecords} invalid raw record(s).`
      );
    }

    if (result.rows.length !== P.length) {
      warnings.push(
        `${runName}: only ${result.rows.length}/${P.length} ` +
        'prompts have complete valid evaluation data.'
      );
    }

    const policyResults = policies(cfg, result.rows);
    const M = {};

    for (const [name, list] of Object.entries(policyResults)) {
      M[name] = metrics(list, cfg);
    }

    const routerAccuracy = mean(
      result.rows.map((row) =>
        row.routerValid && row.pred === row.level ? 1 : 0
      )
    );

    perRun.push({
      run: runName,
      n_prompts: result.rows.length,
      skipped_prompts: result.skipped,
      invalid_router_outputs: result.routerInvalid,
      invalid_raw_records: result.invalidRecords,
      router_accuracy: routerAccuracy,
      spend_usd_all_calls: result.spendAll,
      spend_usd_judge: result.spendJudge,
      policies: M,
      _pol: policyResults
    });
  }

  if (!perRun.length) {
    throw new Error('No analyzable runs found.');
  }

  const complete =
    perRun.length === cfg.runs &&
    perRun.every((run) =>
      run.n_prompts === P.length &&
      run.skipped_prompts === 0 &&
      run.invalid_raw_records === 0
    );

  if (!complete) {
    warnings.push(
      'DATASET INCOMPLETE: do not treat these results as the final ' +
      'complete experiment. Resolve missing or invalid records first.'
    );
  }

  const policyNames = Object.keys(
    perRun[0].policies
  );

  const summary = {
    config: cfg,
    expected_runs: cfg.runs,
    runs: perRun.length,
    expected_prompts_per_run: P.length,
    complete,
    warnings,
    policies: {},
    comparisons: {},

    router_accuracy: spread(
      perRun.map((run) => run.router_accuracy)
    ),

    total_spend_usd_all_calls: perRun.reduce(
      (sum, run) => sum + run.spend_usd_all_calls,
      0
    ),

    total_spend_usd_judge: perRun.reduce(
      (sum, run) => sum + run.spend_usd_judge,
      0
    )
  };

  for (const policy of policyNames) {
    summary.policies[policy] = {};

    const metricNames = Object.keys(
      perRun[0].policies[policy]
    );

    for (const metricName of metricNames) {
      summary.policies[policy][metricName] = spread(
        perRun.map(
          (run) => run.policies[policy][metricName]
        )
      );
    }
  }

  for (
    const policy of policyNames.filter(
      (name) => name !== 'A_large_only'
    )
  ) {
    summary.comparisons[`${policy}_vs_A`] = {
      cost_saving_pct: spread(
        perRun.map((run) =>
          100 * (
            1 -
            run.policies[policy].cost_usd_per_request /
            run.policies.A_large_only.cost_usd_per_request
          )
        )
      ),

      pass_rate_delta_pp: spread(
        perRun.map((run) =>
          run.policies[policy].eval_score_pass_rate_pct -
          run.policies.A_large_only.eval_score_pass_rate_pct
        )
      ),

      latency_mean_delta_ms: spread(
        perRun.map((run) =>
          run.policies[policy].latency_mean_ms -
          run.policies.A_large_only.latency_mean_ms
        )
      ),

      quality_delta_points: spread(
        perRun.map((run) =>
          run.policies[policy].quality_out_of_10 -
          run.policies.A_large_only.quality_out_of_10
        )
      ),

      latency_p50_delta_ms: spread(
        perRun.map((run) =>
          run.policies[policy].latency_p50_ms -
          run.policies.A_large_only.latency_p50_ms
        )
      )
    };
  }

  // Mean per-prompt sample standard deviation across runs.
  summary.consistency_mean_per_prompt_stdev_of_quality = {};

  for (const policy of policyNames) {
    const byId = new Map();

    for (const run of perRun) {
      for (const item of run._pol[policy]) {
        if (!byId.has(item.id)) {
          byId.set(item.id, []);
        }

        byId.get(item.id).push(item.q);
      }
    }

    summary.consistency_mean_per_prompt_stdev_of_quality[policy] =
      mean(
        [...byId.values()].map(stdev)
      );
  }

  summary.per_run = perRun.map(
    ({ _pol, ...rest }) => rest
  );

  fs.mkdirSync(out, { recursive: true });

  fs.writeFileSync(
    path.join(out, 'summary.json'),
    JSON.stringify(summary, null, 2),
    'utf8'
  );

  const markdown = render(summary);

  fs.writeFileSync(
    path.join(out, 'summary.md'),
    markdown,
    'utf8'
  );

  console.log(markdown);

  return summary;
}

const f = (value, digits) =>
  Number.isFinite(value)
    ? value.toFixed(digits)
    : 'n/a';

const cell = (stat, digits, scale = 1) =>
  `${f(stat.median * scale, digits)} ` +
  `[${f(stat.min * scale, digits)}–${f(stat.max * scale, digits)}]`;

function render(summary) {
  const lines = [];

  lines.push(
    `# Results (${summary.runs} runs; each cell = median [min–max] across runs)`,
    ''
  );

  lines.push(
    `Dataset complete: ${summary.complete ? 'YES' : 'NO'}`,
    `Expected runs: ${summary.expected_runs}`,
    `Expected prompts per run: ${summary.expected_prompts_per_run}`,
    ''
  );

  lines.push(
    `Models: small=${summary.config.models.small}, ` +
    `large=${summary.config.models.large}, ` +
    `router=${summary.config.models.router}, ` +
    `judge=${summary.config.models.judge}`
  );

  lines.push(
    `Prices read on ${summary.config.prices_source.read_on} ` +
    `from ${summary.config.prices_source.url}`,
    ''
  );

  if (summary.warnings.length) {
    lines.push(
      '**Warnings:**',
      ...summary.warnings.map((warning) => '- ' + warning),
      ''
    );
  }

  lines.push(
    `Evaluation score = % of responses with quality >= ` +
    `${summary.config.pass_threshold}/10.`,
    ''
  );

  lines.push(
    '| Policy | Cost/request (USD) | Pass rate (%) | Quality (/10) | Latency mean (ms) | Latency p50 (ms) | Latency p95 (ms) |',
    '|---|---:|---:|---:|---:|---:|---:|'
  );

  for (const [policy, metrics] of Object.entries(summary.policies)) {
    lines.push(
      `| ${policy} | ` +
      `${cell(metrics.cost_usd_per_request, 6)} | ` +
      `${cell(metrics.eval_score_pass_rate_pct, 1)} | ` +
      `${cell(metrics.quality_out_of_10, 2)} | ` +
      `${cell(metrics.latency_mean_ms, 0)} | ` +
      `${cell(metrics.latency_p50_ms, 0)} | ` +
      `${cell(metrics.latency_p95_ms, 0)} |`
    );
  }

  lines.push(
    '',
    '## Against A_large_only (per run, then median [min–max])',
    '',
    '| Policy | Cost saving (%) | Pass rate delta (pp) | Quality delta | Latency mean delta (ms) | Latency p50 delta (ms) |',
    '|---|---:|---:|---:|---:|---:|'
  );

  for (const [policy, comparison] of Object.entries(summary.comparisons)) {
    lines.push(
      `| ${policy.replace('_vs_A', '')} | ` +
      `${cell(comparison.cost_saving_pct, 1)} | ` +
      `${cell(comparison.pass_rate_delta_pp, 1)} | ` +
      `${cell(comparison.quality_delta_points, 2)} | ` +
      `${cell(comparison.latency_mean_delta_ms, 0)} | ` +
      `${cell(comparison.latency_p50_delta_ms, 0)} |`
    );
  }

  lines.push(
    '',
    `Quality is considered maintained when the median pass-rate ` +
    `delta is no worse than -${summary.config.non_inferiority_margin_pp} ` +
    'percentage points.'
  );

  for (const [policy, comparison] of Object.entries(summary.comparisons)) {
    const delta = comparison.pass_rate_delta_pp.median;

    lines.push(
      `- ${policy.replace('_vs_A', '')}: ` +
      `${
        Number.isFinite(delta) &&
        delta >= -summary.config.non_inferiority_margin_pp
          ? 'maintained'
          : 'NOT maintained'
      } (median delta ${f(delta, 1)} pp)`
    );
  }

  lines.push(
    '',
    '## By complexity level (mean cost USD / mean quality)',
    '',
    '| Policy | Simple | Medium | Complex |',
    '|---|---:|---:|---:|'
  );

  for (const [policy, metrics] of Object.entries(summary.policies)) {
    lines.push(
      `| ${policy} | ` +
      LEVELS.map((level) =>
        `${f(metrics[`cost_${level}`].median, 6)} / ` +
        `${f(metrics[`quality_${level}`].median, 2)}`
      ).join(' | ') +
      ' |'
    );
  }

  lines.push(
    '',
    `Router accuracy vs hand labels: ` +
    `${cell(summary.router_accuracy, 3)}`,
    '',
    'Consistency (mean per-prompt standard deviation of quality across runs; lower = steadier):'
  );

  for (
    const [policy, value] of Object.entries(
      summary.consistency_mean_per_prompt_stdev_of_quality
    )
  ) {
    lines.push(`- ${policy}: ${f(value, 3)}`);
  }

  lines.push(
    '',
    `Total spend of recorded runs, all calls: ` +
    `$${f(summary.total_spend_usd_all_calls, 4)} ` +
    `(Judge: $${f(summary.total_spend_usd_judge, 4)}).`,
    'Judge cost is NOT included in any policy cost per request.',
    ''
  );

  if (!summary.complete) {
    lines.push(
      '**IMPORTANT: This is an incomplete dataset. Do not use it as the final experimental result.**'
    );
  }

  return lines.join('\n');
}

module.exports = {
  analyze,
  analyzeRun,
  policies,
  metrics
};
