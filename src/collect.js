
'use strict';

// LIVE collector with resumable JSONL records.

const fs = require('fs');
const path = require('path');

const {
  config,
  prompts,
  cost,
  readJsonl,
  ROOT
} = require('./lib');

const {
  PLANNER_SYSTEM,
  ROUTER_SYSTEM,
  JUDGE_SYSTEM,
  judgeUser
} = require('./prompts');

const {
  providerCall,
  mockCall
} = require('./providers');

const keyOf = (record) =>
  `${record.prompt_id}|${record.kind}|${record.role}|${record.target || ''}`;

function validRecord(record) {
  return (
    record &&
    typeof record.text === 'string' &&
    record.text.trim().length > 0 &&
    typeof record.model === 'string' &&
    record.model.length > 0 &&
    Number.isFinite(record.input_tokens) &&
    record.input_tokens >= 0 &&
    Number.isFinite(record.output_tokens) &&
    record.output_tokens >= 0 &&
    Number.isFinite(record.latency_ms) &&
    record.latency_ms >= 0
  );
}

async function collect({
  out = path.join(ROOT, 'results'),
  mock = false,
  runs,
  promptLimit
} = {}) {
  const cfg = config();
  const allPrompts = prompts();

  // Validate prompt limit.
  if (
    promptLimit !== undefined &&
    (!Number.isInteger(promptLimit) || promptLimit < 1)
  ) {
    throw new Error('promptLimit must be a positive integer');
  }

  // Use only the requested number of prompts.
  const P = promptLimit === undefined
    ? allPrompts
    : allPrompts.slice(0, promptLimit);

  const nRuns = runs ?? cfg.runs;

  if (!Number.isInteger(nRuns) || nRuns < 1) {
    throw new Error('runs must be a positive integer');
  }

  if (P.length === 0) {
    throw new Error('No prompts available for collection.');
  }

  console.log(`Prompts selected: ${P.length}/${allPrompts.length}`);
  console.log(`Runs selected: ${nRuns}`);
  console.log(`Mode: ${mock ? 'MOCK' : 'LIVE'}`);

  const call = mock
    ? mockCall
    : (c, req, meta) => providerCall(c, req, meta);

  fs.mkdirSync(out, { recursive: true });

  let spent = 0;

  // Count all valid historical API calls, including retries.
  for (let n = 1; n <= nRuns; n++) {
    const existingFile = path.join(
      out,
      `run-${n}`,
      'raw.jsonl'
    );

    for (const record of readJsonl(existingFile)) {
      if (!validRecord(record)) {
        throw new Error(
          `Invalid existing record in ${existingFile}. ` +
          'Inspect the JSONL file before resuming.'
        );
      }

      spent += cost(
        cfg,
        record.model,
        record.input_tokens,
        record.output_tokens
      );
    }
  }

  console.log(
    `Already spent: $${spent.toFixed(4)} | ` +
    `Budget cap: $${cfg.budget_usd_cap}`
  );

  if (!mock && spent >= cfg.budget_usd_cap) {
    throw new Error(
      `Budget cap reached. Current spend: $${spent.toFixed(4)}`
    );
  }

  for (let run = 1; run <= nRuns; run++) {
    const dir = path.join(out, `run-${run}`);

    fs.mkdirSync(dir, { recursive: true });

    const file = path.join(dir, 'raw.jsonl');
    const existing = readJsonl(file);

    // Only valid records count as completed.
    const done = new Set(
      existing
        .filter(validRecord)
        .map(keyOf)
    );

    for (const prompt of P) {
      const steps = [
        {
          kind: 'gen',
          role: 'small',
          model: cfg.models.small
        },
        {
          kind: 'gen',
          role: 'large',
          model: cfg.models.large
        },
        {
          kind: 'route',
          role: 'router',
          model: cfg.models.router
        }
      ];

      // Generate Small, Large and Router records.
      for (const stepConfig of steps) {
        const record = {
          run,
          prompt_id: prompt.id,
          kind: stepConfig.kind,
          role: stepConfig.role,
          model: stepConfig.model
        };

        if (done.has(keyOf(record))) continue;

        await executeStep(
          record,
          stepConfig,
          undefined,
          prompt,
          cfg,
          call,
          file,
          done,
          () => spent,
          (value) => { spent = value },
          mock
        );
      }

      // Judge both generations from the same run.
      for (const target of ['small', 'large']) {
        const record = {
          run,
          prompt_id: prompt.id,
          kind: 'judge',
          role: 'judge',
          target,
          model: cfg.models.judge
        };

        if (done.has(keyOf(record))) continue;

        const generation = readJsonl(file).find(
          (item) =>
            item.run === run &&
            item.prompt_id === prompt.id &&
            item.kind === 'gen' &&
            item.role === target &&
            validRecord(item)
        );

        if (!generation) {
          throw new Error(
            `Missing valid generation for ${prompt.id}, ` +
            `run ${run}, target ${target}`
          );
        }

        await executeStep(
          record,
          {
            kind: 'judge',
            role: 'judge',
            model: cfg.models.judge
          },
          generation,
          prompt,
          cfg,
          call,
          file,
          done,
          () => spent,
          (value) => { spent = value },
          mock
        );
      }
    }

    console.log(
      `run-${run} complete. Total estimated spend: $${spent.toFixed(4)}`
    );
  }

  console.log('\nCollection completed successfully.');
  console.log(`Total estimated spend: $${spent.toFixed(4)}`);
  console.log(`Output directory: ${out}`);
}

async function executeStep(
  record,
  stepConfig,
  generation,
  prompt,
  cfg,
  call,
  file,
  done,
  getSpent,
  setSpent,
  mock
) {
  const spent = getSpent();

  if (!mock && spent >= cfg.budget_usd_cap) {
    throw new Error(
      `Budget cap reached: $${spent.toFixed(4)}`
    );
  }

  let request;

  if (stepConfig.kind === 'gen') {
    request = {
      model: stepConfig.model,
      max_tokens: cfg.max_tokens_generation,
      system: PLANNER_SYSTEM,
      user: prompt.text
    };
  } else if (stepConfig.kind === 'route') {
    request = {
      model: stepConfig.model,
      max_tokens: cfg.max_tokens_router,
      system: ROUTER_SYSTEM,
      user: prompt.text
    };
  } else {
    request = {
      model: stepConfig.model,
      max_tokens: cfg.max_tokens_judge,
      system: JUDGE_SYSTEM,
      user: judgeUser(prompt.text, generation.text)
    };
  }

  const response = await call(
    cfg,
    request,
    {
      kind: stepConfig.kind,
      role: stepConfig.role,
      promptId: prompt.id,
      run: record.run,
      level: prompt.level,
      checks: prompt.checks,
      target: record.target
    }
  );

  const full = {
    ...record,
    ...response,
    ts: new Date().toISOString()
  };

  if (!validRecord(full)) {
    throw new Error(
      `Invalid provider response: ${record.kind}/${record.role}, ` +
      `${record.prompt_id}, run-${record.run}. ` +
      'Response was not saved.'
    );
  }

  // Validate that the returned model has a configured price.
  const callCost = cost(
    cfg,
    full.model,
    full.input_tokens,
    full.output_tokens
  );

  // Save immediately after successful validation.
  fs.appendFileSync(
    file,
    JSON.stringify(full) + '\n',
    'utf8'
  );

  done.add(keyOf(full));

  const newSpent = getSpent() + callCost;
  setSpent(newSpent);

  console.log(
    `${full.kind}/${full.role} | ${prompt.id} | ` +
    `run-${record.run} | $${newSpent.toFixed(4)}`
  );

  if (!mock && newSpent > cfg.budget_usd_cap) {
    throw new Error(
      `Budget cap exceeded after saving response: ` +
      `$${newSpent.toFixed(4)}. No further calls will be made.`
    );
  }
}

module.exports = {
  collect,
  validRecord
};
