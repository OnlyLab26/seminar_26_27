
'use strict';

// Travel planner with two experimental modes:
// 1. routing: Router -> Small or Large -> Planner
// 2. always_large: Large -> Planner
//
// npm run app       LIVE: needs GROQ_API_KEY
// npm run app:demo  DEMO: no API calls
//
// The API key stays on the server.
// The server binds to localhost only.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

const { config, parseJsonLoose } = require('../src/lib');
const { PLANNER_SYSTEM, ROUTER_SYSTEM } = require('../src/prompts');
const { rulesLevel } = require('../src/router');
const Groq = require('groq-sdk');

// --------------------------------------------------
// 1. LOAD ENVIRONMENT VARIABLES
// --------------------------------------------------

function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');

  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) continue;

    const index = trimmed.indexOf('=');
    if (index === -1) continue;

    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnv();

// --------------------------------------------------
// 2. CONFIGURATION
// --------------------------------------------------

const cfg = config();

const API_KEY = process.env.GROQ_API_KEY;

const DEMO =
  process.argv.includes('--demo') ||
  process.env.NODE_ENV === 'test' ||
  !API_KEY;

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_TEXT_LENGTH = 2000;

const MODELS = {
  router: process.env.GROQ_ROUTER_MODEL || 'openai/gpt-oss-20b',
  small: process.env.GROQ_SMALL_MODEL || 'openai/gpt-oss-20b',
  large: process.env.GROQ_LARGE_MODEL || 'openai/gpt-oss-120b',
};

// Published Groq Developer Plan prices.
// Used for comparable research cost estimation.
// Free Plan usage within applicable limits may cost $0.

const GROQ_PRICES = {
  'openai/gpt-oss-20b': {
    in: 0.075,
    out: 0.30,
  },
  'openai/gpt-oss-120b': {
    in: 0.15,
    out: 0.60,
  },
};

// Only initialize the SDK in LIVE mode.
const groq = !DEMO && API_KEY
  ? new Groq({ apiKey: API_KEY })
  : null;

const VALID_MODES = ['routing', 'always_large'];

// --------------------------------------------------
// 3. STATISTICS
// --------------------------------------------------

const stats = {
  requests: 0,
  failed_requests: 0,

  by_mode: {
    routing: {
      requests: 0,
      failed_requests: 0,
      spent_usd: 0,
      router_spent_usd: 0,
      small: 0,
      large: 0,
      input_tokens: 0,
      output_tokens: 0,
      latency_total_ms: 0,
    },

    always_large: {
      requests: 0,
      failed_requests: 0,
      spent_usd: 0,
      router_spent_usd: 0,
      small: 0,
      large: 0,
      input_tokens: 0,
      output_tokens: 0,
      latency_total_ms: 0,
    },
  },
};

// --------------------------------------------------
// 4. COST CALCULATION
// --------------------------------------------------

function modelCost(model, inputTokens, outputTokens) {
  const price = GROQ_PRICES[model];

  if (!price) {
    throw new Error(`No Groq price configured for model: ${model}`);
  }

  return (
    (inputTokens * price.in + outputTokens * price.out) /
    1_000_000
  );
}

// --------------------------------------------------
// 5. TOKEN USAGE
// --------------------------------------------------

function getUsage(response) {
  const usage = response.usage || {};

  return {
    input_tokens: Number(usage.prompt_tokens || 0),
    output_tokens: Number(usage.completion_tokens || 0),
  };
}

// --------------------------------------------------
// 6. GROQ API CALL
// --------------------------------------------------

async function groqCall({ model, maxTokens, system, user }) {
  if (!groq) {
    throw new Error('Missing GROQ_API_KEY or LIVE mode is disabled');
  }

  const requestedTokens = Number(maxTokens) || 0;

  // GPT-OSS models need completion tokens for reasoning
  // as well as the final answer.
  const completionLimit = Math.max(
    requestedTokens,
    model === MODELS.large ? 4096 : 2048
  );

  let response;

  try {
    response = await groq.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_completion_tokens: completionLimit,
      reasoning_effort: 'low',
      include_reasoning: false,
      stream: false,
    });
  } catch (error) {
    const detail =
      error?.error?.message ||
      error?.message ||
      String(error);

    throw new Error(`Groq API error: ${detail}`);
  }

  const message = response.choices?.[0]?.message;

  let answer = '';

  if (typeof message?.content === 'string') {
    answer = message.content.trim();
  } else if (Array.isArray(message?.content)) {
    answer = message.content
      .filter(item => item && item.type === 'text')
      .map(item => item.text || '')
      .join('\n')
      .trim();
  }

  const usage = getUsage(response);

  if (!answer) {
    const finishReason =
      response.choices?.[0]?.finish_reason || 'unknown';

    throw new Error(
      `Groq returned empty content. Model: ${model}; ` +
      `finish reason: ${finishReason}; ` +
      `completion tokens: ${response.usage?.completion_tokens ?? 'unknown'}`
    );
  }

  return {
    text: answer,
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
  };
}

// --------------------------------------------------
// 7. DEMO RESPONSE
// --------------------------------------------------

function demoPlan(text, mode) {
  const level = rulesLevel(text);

  const role = mode === 'always_large'
    ? 'large'
    : cfg.policy[level];

  return {
    demo: true,
    mode,
    level,
    role,
    model: MODELS[role],
    router_model: mode === 'routing' ? MODELS.router : null,

    answer:
      '[DEMO] Không gọi API. Hãy thêm GROQ_API_KEY vào file .env và chạy npm run app để tạo kế hoạch thật.',

    usage: {
      input_tokens: 0,
      output_tokens: 0,
    },

    generation_usage: {
      input_tokens: 0,
      output_tokens: 0,
    },

    router_usage: {
      input_tokens: 0,
      output_tokens: 0,
    },

    cost_usd: 0,
    router_cost_usd: 0,
    generation_cost_usd: 0,
    latency_ms: 0,
  };
}

// --------------------------------------------------
// 8. MAIN TRAVEL PLANNING FUNCTION
// --------------------------------------------------

async function plan(text, requestedMode = 'routing') {
  const t0 = performance.now();

  const mode = VALID_MODES.includes(requestedMode)
    ? requestedMode
    : 'routing';

  if (DEMO) {
    return demoPlan(text, mode);
  }

  let level = 'complex';
  let role = 'large';
  let routerResult = null;
  let routerCost = 0;

  // MODE A: ROUTING
  if (mode === 'routing') {
    routerResult = await groqCall({
      model: MODELS.router,
      maxTokens: cfg.max_tokens_router,
      system: ROUTER_SYSTEM,
      user: text,
    });

    const parsed = parseJsonLoose(routerResult.text);
    const routedLevel = parsed?.level;

    level = ['simple', 'medium', 'complex'].includes(routedLevel)
      ? routedLevel
      : 'complex';

    role = cfg.policy[level];

    if (!['small', 'large'].includes(role)) {
      throw new Error(`Unsupported routing role: ${role}`);
    }

    routerCost = modelCost(
      MODELS.router,
      routerResult.input_tokens,
      routerResult.output_tokens
    );
  }

  // MODE B: ALWAYS LARGE
  // No router call. Always uses the Large model.
  if (mode === 'always_large') {
    role = 'large';
    level = 'not_routed';
  }

  const model = MODELS[role];

  if (!model) {
    throw new Error(`No model configured for role: ${role}`);
  }

  // GENERATION
  const generation = await groqCall({
    model,
    maxTokens: cfg.max_tokens_generation,
    system: PLANNER_SYSTEM,
    user: text,
  });

  const generationCost = modelCost(
    model,
    generation.input_tokens,
    generation.output_tokens
  );

  const totalCost = routerCost + generationCost;

  const routerInput = routerResult?.input_tokens || 0;
  const routerOutput = routerResult?.output_tokens || 0;

  const totalInput = routerInput + generation.input_tokens;
  const totalOutput = routerOutput + generation.output_tokens;

  const latency = Math.round(performance.now() - t0);

  return {
    demo: false,
    mode,
    level,
    role,
    model,
    router_model: routerResult ? MODELS.router : null,

    answer: generation.text,

    usage: {
      input_tokens: totalInput,
      output_tokens: totalOutput,
    },

    generation_usage: {
      input_tokens: generation.input_tokens,
      output_tokens: generation.output_tokens,
    },

    router_usage: {
      input_tokens: routerInput,
      output_tokens: routerOutput,
    },

    cost_usd: totalCost,
    router_cost_usd: routerCost,
    generation_cost_usd: generationCost,

    latency_ms: latency,
  };
}

// --------------------------------------------------
// 9. WEB INTERFACE
// --------------------------------------------------

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI Travel Planner – Model Routing Experiment</title>

<style>
:root {
  font-family: Arial, sans-serif;
  color: #17202a;
  background: #f5f7fa;
}

body {
  max-width: 900px;
  margin: 32px auto;
  padding: 0 16px;
}

main {
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  padding: 24px;
  box-shadow: 0 4px 18px #1020300a;
}

h1 {
  font-size: 25px;
  margin: 0 0 8px;
}

h2 {
  font-size: 17px;
  margin: 22px 0 10px;
}

p {
  line-height: 1.5;
}

.muted {
  color: #64748b;
  font-size: 14px;
}

.mode-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin: 14px 0 20px;
}

.mode-option {
  display: block;
  border: 1px solid #cbd5e1;
  border-radius: 9px;
  padding: 13px;
  cursor: pointer;
}

.mode-option:has(input:checked) {
  border: 2px solid #176b55;
  background: #f0fdf4;
  padding: 12px;
}

.mode-option strong {
  display: block;
  margin-bottom: 6px;
}

.mode-option span {
  font-size: 13px;
  color: #64748b;
  line-height: 1.4;
}

textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 130px;
  padding: 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font: 15px/1.5 Arial;
}

button {
  margin-top: 12px;
  padding: 11px 18px;
  border: 0;
  border-radius: 8px;
  background: #176b55;
  color: white;
  font-weight: 700;
  cursor: pointer;
}

button:disabled {
  opacity: .6;
  cursor: wait;
}

pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: #f1f5f9;
  border-radius: 8px;
  padding: 14px;
  min-height: 44px;
}

#meta {
  font-weight: 600;
}

.stats-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 12px;
}

.stat-card {
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  padding: 12px;
}

.stat-card strong {
  display: block;
  margin-bottom: 8px;
}

.stat-card p {
  margin: 5px 0;
  font-size: 13px;
  color: #475569;
}

#stats {
  border-top: 1px solid #e2e8f0;
  padding-top: 14px;
}

@media (max-width: 600px) {
  .mode-options,
  .stats-grid {
    grid-template-columns: 1fr;
  }

  main {
    padding: 18px;
  }
}
</style>
</head>

<body>
<main>

<h1>AI Travel Planner</h1>
<p class="muted">Comparing Routing and Always Large</p>
<p class="muted" id="environment">Checking mode…</p>

<h2>1. Select experiment mode</h2>

<div class="mode-options">
  <label class="mode-option">
    <input type="radio" name="mode" value="routing" checked>
    <strong>Mode A – Routing</strong>
    <span>Router classifies the request, then selects Small or Large.</span>
  </label>

  <label class="mode-option">
    <input type="radio" name="mode" value="always_large">
    <strong>Mode B – Always Large</strong>
    <span>Every request goes directly to the Large model. No Router call.</span>
  </label>
</div>

<h2>2. Describe your travel request</h2>

<textarea id="q" maxlength="2000">Plan a 14-day trip across Vietnam for a family of four with a budget of $3,000. Include transportation, accommodation, daily activities, travel time and alternative plans for bad weather.</textarea>

<button id="go" type="button">Create travel plan</button>

<p id="meta" class="muted" aria-live="polite"></p>
<pre id="out" aria-live="polite">Your result will appear here.</pre>

<h2>3. Usage statistics</h2>

<div class="stats-grid">
  <div class="stat-card">
    <strong>Mode A – Routing</strong>
    <p id="routing-requests">Requests: 0</p>
    <p id="routing-cost">Estimated cost: $0</p>
    <p id="routing-router">Router cost: $0</p>
    <p id="routing-latency">Average latency: 0 ms</p>
    <p id="routing-tokens">Tokens: 0</p>
    <p id="routing-models">Small: 0 | Large: 0</p>
  </div>

  <div class="stat-card">
    <strong>Mode B – Always Large</strong>
    <p id="large-requests">Requests: 0</p>
    <p id="large-cost">Estimated cost: $0</p>
    <p id="large-router">Router cost: $0</p>
    <p id="large-latency">Average latency: 0 ms</p>
    <p id="large-tokens">Tokens: 0</p>
    <p id="large-models">Small: 0 | Large: 0</p>
  </div>
</div>

<p id="stats" class="muted"></p>

</main>

<script>
const $ = id => document.getElementById(id);

function selectedMode() {
  return document.querySelector('input[name="mode"]:checked').value;
}

function money(value) {
  return '$' + Number(value || 0).toFixed(6);
}

async function refreshStats() {
  try {
    const response = await fetch('/api/stats', {
      cache: 'no-store'
    });

    const s = await response.json();

    $('environment').textContent = s.demo
      ? 'DEMO mode: no API calls; cost = $0'
      : 'LIVE mode: Groq API calls; cost estimated using published Developer Plan prices';

    const a = s.by_mode.routing;
    const b = s.by_mode.always_large;

    $('routing-requests').textContent =
      'Successful requests: ' + a.requests +
      ' | Failed: ' + a.failed_requests;

    $('routing-cost').textContent =
      'Estimated total cost: ' + money(a.spent_usd);

    $('routing-router').textContent =
      'Router cost: ' + money(a.router_spent_usd);

    $('routing-latency').textContent =
      'Average latency: ' +
      (a.requests ? Math.round(a.latency_total_ms / a.requests) : 0) +
      ' ms';

    $('routing-tokens').textContent =
      'Input tokens: ' + a.input_tokens +
      ' | Output tokens: ' + a.output_tokens;

    $('routing-models').textContent =
      'Small: ' + a.small + ' | Large: ' + a.large;

    $('large-requests').textContent =
      'Successful requests: ' + b.requests +
      ' | Failed: ' + b.failed_requests;

    $('large-cost').textContent =
      'Estimated total cost: ' + money(b.spent_usd);

    $('large-router').textContent =
      'Router cost: ' + money(b.router_spent_usd);

    $('large-latency').textContent =
      'Average latency: ' +
      (b.requests ? Math.round(b.latency_total_ms / b.requests) : 0) +
      ' ms';

    $('large-tokens').textContent =
      'Input tokens: ' + b.input_tokens +
      ' | Output tokens: ' + b.output_tokens;

    $('large-models').textContent =
      'Small: ' + b.small + ' | Large: ' + b.large;

    $('stats').textContent =
      'All successful requests: ' + s.requests +
      ' | All failed requests: ' + s.failed_requests;

  } catch (error) {
    $('stats').textContent = 'Could not load usage statistics.';
  }
}

$('go').addEventListener('click', async () => {
  const text = $('q').value.trim();
  const mode = selectedMode();

  if (!text) {
    $('out').textContent = 'Please enter a travel request.';
    return;
  }

  $('go').disabled = true;
  $('meta').textContent = 'Planning…';
  $('out').textContent = 'Please wait…';

  try {
    const response = await fetch('/api/plan', {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify({ text, mode })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    const modeLabel = data.mode === 'always_large'
      ? 'Always Large'
      : 'Routing';

    $('meta').textContent =
      'Mode: ' + modeLabel +
      ' | Level: ' + data.level +
      ' | Role: ' + data.role +
      ' | Model: ' + data.model +
      ' | Total cost: ' + money(data.cost_usd) +
      ' | Router cost: ' + money(data.router_cost_usd) +
      ' | Generation cost: ' + money(data.generation_cost_usd) +
      ' | Latency: ' + data.latency_ms + ' ms';

    $('out').textContent = data.answer;

  } catch (error) {
    $('meta').textContent = '';
    $('out').textContent = 'Error: ' + error.message;

  } finally {
    $('go').disabled = false;
    await refreshStats();
  }
});

refreshStats();
</script>

</body>
</html>`;

// --------------------------------------------------
// 10. HTTP RESPONSE
// --------------------------------------------------

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, {
    'content-type': `${type}; charset=utf-8`,
    'cache-control': 'no-store',
  });

  res.end(
    type === 'application/json'
      ? JSON.stringify(body)
      : body
  );
}

// --------------------------------------------------
// 11. READ REQUEST BODY
// --------------------------------------------------

async function readRequestBody(req) {
  let body = '';

  for await (const chunk of req) {
    body += chunk;

    if (body.length > 10000) {
      const error = new Error('Request body too large');
      error.statusCode = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body || '{}');
  } catch {
    const error = new Error('Request body must be valid JSON');
    error.statusCode = 400;
    throw error;
  }
}

// --------------------------------------------------
// 12. STATISTICS HELPERS
// --------------------------------------------------

function recordSuccess(result) {
  // DEMO requests must not enter LIVE statistics.
  if (result.demo) return;

  stats.requests++;

  const bucket = stats.by_mode[result.mode];

  if (!bucket) return;

  bucket.requests++;
  bucket.spent_usd += result.cost_usd;
  bucket.router_spent_usd += result.router_cost_usd;
  bucket.input_tokens += result.usage.input_tokens;
  bucket.output_tokens += result.usage.output_tokens;
  bucket.latency_total_ms += result.latency_ms;

  if (bucket[result.role] !== undefined) {
    bucket[result.role]++;
  }
}

function recordFailure(mode) {
  // DEMO errors must not enter LIVE statistics.
  if (DEMO) return;

  stats.failed_requests++;

  const bucket = stats.by_mode[mode];

  if (bucket) {
    bucket.failed_requests++;
  }
}

// --------------------------------------------------
// 13. CREATE HTTP SERVER
// --------------------------------------------------

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(
        req.url,
        `http://${req.headers.host || 'localhost'}`
      );

      if (req.method === 'GET' && url.pathname === '/') {
        return send(res, 200, PAGE, 'text/html');
      }

      if (
        req.method === 'GET' &&
        url.pathname === '/api/stats'
      ) {
        return send(res, 200, {
          demo: DEMO,
          requests: stats.requests,
          failed_requests: stats.failed_requests,
          by_mode: {
            routing: { ...stats.by_mode.routing },
            always_large: { ...stats.by_mode.always_large },
          },
        });
      }

      if (
        req.method === 'POST' &&
        url.pathname === '/api/plan'
      ) {
        const body = await readRequestBody(req);

        const text =
          body &&
          typeof body === 'object' &&
          typeof body.text === 'string'
            ? body.text.trim()
            : '';

        const mode = VALID_MODES.includes(body?.mode)
          ? body.mode
          : 'routing';

        if (!text || text.length > MAX_TEXT_LENGTH) {
          return send(res, 400, {
            error: `text must be 1-${MAX_TEXT_LENGTH} characters`,
          });
        }

        try {
          const result = await plan(text, mode);
          recordSuccess(result);

          return send(res, 200, result);

        } catch (error) {
          recordFailure(mode);
          console.error('Planning error:', error);

          return send(res, 502, {
            error: `Planning failed: ${error.message}`,
          });
        }
      }

      return send(res, 404, { error: 'not found' });

    } catch (error) {
      return send(res, error.statusCode || 500, {
        error: error.message || 'Internal server error',
      });
    }
  });
}

// --------------------------------------------------
// 14. START SERVER
// --------------------------------------------------

if (require.main === module) {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  createServer().listen(PORT, HOST, () => {
    console.log(
      `${DEMO ? 'DEMO' : 'LIVE'} server on http://${HOST}:${PORT}`
    );
  });
}

// --------------------------------------------------
// 15. EXPORTS
// --------------------------------------------------

module.exports = {
  createServer,
  plan,
  rulesLevel,
  stats,
  DEMO,
  PAGE,
  modelCost,
  GROQ_PRICES,
  MODELS,
};
