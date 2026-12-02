
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const loadJson = (file) =>
  JSON.parse(fs.readFileSync(file, 'utf8'));

const config = () =>
  loadJson(path.join(ROOT, 'config.json'));

const prompts = () =>
  loadJson(path.join(ROOT, 'data', 'prompts.json'));

function cost(cfg, model, inTok, outTok) {
  const price = cfg.prices_usd_per_mtok?.[model];

  if (!price) {
    throw new Error(`No price configured for model ${model}`);
  }

  if (
    !Number.isFinite(inTok) ||
    !Number.isFinite(outTok) ||
    inTok < 0 ||
    outTok < 0
  ) {
    throw new Error(`Invalid token usage for model ${model}`);
  }

  return (
    (inTok * price.in + outTok * price.out) / 1e6
  );
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];

  return fs.readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(
          `Invalid JSON in ${file}, line ${index + 1}`
        );
      }
    });
}

const mean = (values) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : NaN;

const median = (values) => {
  if (!values.length) return NaN;

  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;

  return n % 2
    ? sorted[(n - 1) / 2]
    : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
};

const stdev = (values) => {
  if (values.length < 2) return 0;

  const m = mean(values);

  return Math.sqrt(
    values.reduce(
      (sum, value) => sum + (value - m) ** 2,
      0
    ) / (values.length - 1)
  );
};

function percentile(values, p) {
  if (!values.length) return NaN;

  if (p < 0 || p > 1) {
    throw new Error('Percentile must be between 0 and 1');
  }

  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * p;
  const low = Math.floor(index);
  const high = Math.ceil(index);

  return (
    sorted[low] +
    (sorted[high] - sorted[low]) * (index - low)
  );
}

// Extract the first complete JSON object.
// Handles nested objects, quoted braces and escaped characters.
function parseJsonLoose(text) {
  const source = String(text ?? '');

  for (let start = 0; start < source.length; start++) {
    if (source[start] !== '{') continue;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < source.length; i++) {
      const ch = source[i];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }

        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;

        if (depth === 0) {
          try {
            return JSON.parse(source.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }

  return null;
}

function extractPlanJson(text) {
  const source = String(text ?? '');

  const blocks = [
    ...source.matchAll(
      /```(?:json)?\s*([\s\S]*?)```/gi
    )
  ];

  for (const block of blocks) {
    try {
      const parsed = JSON.parse(block[1].trim());

      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed)
      ) {
        return parsed;
      }
    } catch {
      // Try the next block or the plain JSON parser.
    }
  }

  return parseJsonLoose(source);
}

// Code-checked part. Returns { earned, max }.
function codeScore(text, checks = {}) {
  const plan = extractPlanJson(text);

  const validFormat =
    !!plan &&
    Number.isInteger(plan.days) &&
    plan.days >= 1 &&
    Number.isInteger(plan.total_cost_vnd) &&
    plan.total_cost_vnd >= 0 &&
    Array.isArray(plan.places) &&
    plan.places.every(
      (place) => typeof place === 'string'
    );

  let earned = validFormat ? 1 : 0;
  let max = 1;

  if (
    checks.days != null ||
    checks.min_places != null
  ) {
    max += 1;

    let passed = validFormat;

    if (passed && checks.days != null) {
      passed = plan.days === checks.days;
    }

    if (passed && checks.min_places != null) {
      passed = plan.places.length >= checks.min_places;
    }

    if (passed) earned++;
  }

  if (checks.budget_vnd != null) {
    max += 2;

    if (
      validFormat &&
      plan.total_cost_vnd <= checks.budget_vnd
    ) {
      earned += 2;
    }
  }

  return { earned, max };
}

// Judge: 3 criteria x 0..2 = 0..6.
function judgeScore(judge) {
  let score = 0;

  for (const key of [
    'constraints',
    'feasibility',
    'completeness'
  ]) {
    const value = judge?.[key];

    if (
      !Number.isInteger(value) ||
      value < 0 ||
      value > 2
    ) {
      return null;
    }

    score += value;
  }

  return score;
}

// Normalize quality to a 0..10 scale.
const quality = (code, judge) => {
  if (
    !code ||
    !Number.isFinite(code.earned) ||
    !Number.isFinite(code.max) ||
    !Number.isFinite(judge) ||
    code.max <= 0
  ) {
    return NaN;
  }

  return (
    10 * (code.earned + judge) / (code.max + 6)
  );
};

module.exports = {
  ROOT,
  config,
  prompts,
  cost,
  readJsonl,
  mean,
  median,
  stdev,
  percentile,
  parseJsonLoose,
  extractPlanJson,
  codeScore,
  judgeScore,
  quality
};
