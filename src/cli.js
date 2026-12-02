
'use strict';

const fs = require('fs');
const path = require('path');

const { collect } = require('./collect');
const { analyze } = require('./analyze');

const {
  config,
  prompts,
  ROOT
} = require('./lib');

// Load .env from the project root.
// Existing environment variables take precedence.
function loadEnv() {
  const envPath = path.join(ROOT, '.env');

  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = trimmed.match(
      /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/
    );

    if (!match) continue;

    const key = match[1];
    let value = match[2].trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnv();

const args = process.argv.slice(2);
const cmd = args[0];

const opt = (name) => {
  const index = args.indexOf('--' + name);

  if (index < 0) return undefined;

  return args[index + 1];
};

const flag = (name) => args.includes('--' + name);

function usage() {
  let provider = 'configured provider';

  try {
    provider = config().provider || provider;
  } catch {
    // Keep the generic description if config cannot be loaded.
  }

  console.log(`
Usage:

  node src/cli.js estimate
      Estimate the experiment's configured workload and budget.

  node src/cli.js collect --mock [--runs N] [--prompts N] [--out DIR]
      Run with deterministic fake data. No API calls.

  node src/cli.js collect [--runs N] [--prompts N] [--out DIR]
      Run LIVE using the provider configured in config.json (${provider}).

  node src/cli.js analyze [--dir DIR]
      Analyze previously collected raw JSONL records.

Examples:

  node src/cli.js collect --mock --runs 1 --prompts 1 --out results-mock

  node src/cli.js analyze --dir results-mock

  node src/cli.js collect --runs 1 --prompts 1 --out results-live-test

  node src/cli.js analyze --dir results-live-test
`);
}

(async () => {
  if (cmd === 'collect') {
    const runsValue = opt('runs');

    const runs = runsValue === undefined
      ? undefined
      : Number(runsValue);

    if (
      runs !== undefined &&
      (!Number.isInteger(runs) || runs < 1)
    ) {
      throw new Error('--runs must be a positive integer.');
    }

    const promptsValue = opt('prompts');

    const promptLimit = promptsValue === undefined
      ? undefined
      : Number(promptsValue);

    if (
      promptLimit !== undefined &&
      (!Number.isInteger(promptLimit) || promptLimit < 1)
    ) {
      throw new Error('--prompts must be a positive integer.');
    }

    const outputDir = path.resolve(
      opt('out') || path.join(ROOT, 'results')
    );

    await collect({
      out: outputDir,
      mock: flag('mock'),
      runs,
      promptLimit
    });

  } else if (cmd === 'analyze') {
    const inputDir = path.resolve(
      opt('dir') || path.join(ROOT, 'results')
    );

    analyze({
      dir: inputDir
    });

  } else if (cmd === 'estimate') {
    const cfg = config();
    const P = prompts();

    const chars = P.reduce(
      (sum, prompt) => sum + prompt.text.length,
      0
    );

    console.log(`Provider: ${cfg.provider}`);
    console.log(`Prompts: ${P.length}`);
    console.log(`Runs: ${cfg.runs}`);
    console.log(`Spend cap: $${cfg.budget_usd_cap}`);

    console.log(
      `Prompt text: approximately ${Math.round(chars / 3)} input tokens per full prompt set.`
    );

    console.log(
      '\nThe collector currently generates Small, Large, Router, ' +
      'Judge-Small and Judge-Large records for each prompt and run.'
    );

    console.log(
      `Expected API calls: ${P.length * cfg.runs * 5}`
    );

    console.log(
      '\nRun a one-run test with a limited number of prompts ' +
      'in a separate output directory before starting the full experiment.'
    );

  } else {
    usage();
    process.exitCode = cmd ? 1 : 0;
  }
})().catch((error) => {
  console.error('\nERROR:', error.message);
  process.exitCode = 1;
});
