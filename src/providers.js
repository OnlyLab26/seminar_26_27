
'use strict';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --------------------------------------------------
// RETRY DELAY HELPER
// --------------------------------------------------

function getRetryDelayMs(res, errorText, attempt) {
  // 1. Retry-After header
  const retryAfter = res.headers.get('retry-after');

  if (retryAfter) {
    const seconds = Number(retryAfter);

    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.ceil(seconds * 1000) + 250;
    }

    const dateMs = Date.parse(retryAfter);

    if (Number.isFinite(dateMs)) {
      return Math.max(1000, dateMs - Date.now() + 250);
    }
  }

  // 2. Rate-limit reset headers
  const resetHeaders = [
    'x-ratelimit-reset-tokens',
    'x-ratelimit-reset-requests'
  ];

  for (const name of resetHeaders) {
    const value = res.headers.get(name);

    if (!value) continue;

    const match = value.match(
      /^(\d+(?:\.\d+)?)\s*(ms|s|m)$/i
    );

    if (match) {
      const amount = Number(match[1]);
      const unit = match[2].toLowerCase();

      const multiplier =
        unit === 'ms' ? 1 :
        unit === 'm' ? 60000 : 1000;

      return Math.ceil(amount * multiplier) + 250;
    }
  }

  // 3. Parse Groq error message
  const match = errorText.match(
    /try again in\s+(\d+(?:\.\d+)?)\s*(ms|s|m)/i
  );

  if (match) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();

    const multiplier =
      unit === 'ms' ? 1 :
      unit === 'm' ? 60000 : 1000;

    return Math.ceil(amount * multiplier) + 250;
  }

  // 4. Fallback exponential backoff
  return Math.min(30000, 2000 * (2 ** attempt));
}

// --------------------------------------------------
// GROQ PROVIDER
// Uses the OpenAI-compatible Groq Chat Completions API.
// --------------------------------------------------

async function groqCall(cfg, req) {
  const key = process.env.GROQ_API_KEY;

  if (!key) {
    throw new Error(
      'GROQ_API_KEY is not set. Add it to .env before running LIVE collection.'
    );
  }

  const body = {
    model: req.model,
    messages: [
      { role: 'system', content: req.system },
      { role: 'user', content: req.user }
    ],
    max_completion_tokens: req.max_tokens
  };

  if (cfg.temperature != null) {
    body.temperature = cfg.temperature;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const t0 = performance.now();

    let res;

    try {
      res = await fetch(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${key}`
          },
          body: JSON.stringify(body)
        }
      );
    } catch (err) {
      if (attempt < 4) {
        const waitMs = Math.min(
          30000,
          2000 * (2 ** attempt)
        );

        console.log(
          `Groq network error: waiting ${(waitMs / 1000).toFixed(2)}s before retry ${attempt + 1}/4`
        );

        await sleep(waitMs);
        continue;
      }

      throw new Error(
        `Groq network error: ${err.message}`
      );
    }

    if (!res.ok) {
      const errorText = await res.text();

      if (res.status === 429 || res.status >= 500) {
        if (attempt < 4) {
          const waitMs = res.status === 429
            ? getRetryDelayMs(res, errorText, attempt)
            : Math.min(30000, 2000 * (2 ** attempt));

          console.log(
            `Groq ${res.status}: waiting ${(waitMs / 1000).toFixed(2)}s before retry ${attempt + 1}/4`
          );

          await sleep(waitMs);
          continue;
        }
      }

      throw new Error(
        `Groq API ${res.status}: ${errorText}`
      );
    }

    let data;

    try {
      data = await res.json();
    } catch (err) {
      throw new Error(
        `Groq returned invalid JSON: ${err.message}`
      );
    }

    // Measure complete response time, including reading the body.
    const latency = performance.now() - t0;

    const choice = data.choices?.[0];

    if (!choice) {
      throw new Error(
        'Groq returned no completion choice.'
      );
    }

    const text = choice.message?.content;

    if (typeof text !== 'string' || !text.trim()) {
      throw new Error(
        'Groq returned an empty or invalid completion.'
      );
    }

    const inputTokens = data.usage?.prompt_tokens;
    const outputTokens = data.usage?.completion_tokens;

    if (
      !Number.isFinite(inputTokens) ||
      inputTokens < 0 ||
      !Number.isFinite(outputTokens) ||
      outputTokens < 0
    ) {
      throw new Error(
        'Groq response is missing valid token usage. ' +
        'The response was not accepted.'
      );
    }

    return {
      text,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      latency_ms: Math.round(latency),
      stop_reason: choice.finish_reason || null
    };
  }

  throw new Error('Groq API retries exhausted.');
}

// --------------------------------------------------
// ANTHROPIC PROVIDER
// Kept for compatibility if config switches provider.
// --------------------------------------------------

async function anthropicCall(cfg, req) {
  const key = process.env.ANTHROPIC_API_KEY;

  if (!key) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set.'
    );
  }

  const body = {
    model: req.model,
    max_tokens: req.max_tokens,
    system: req.system,
    messages: [
      { role: 'user', content: req.user }
    ]
  };

  if (cfg.temperature != null) {
    body.temperature = cfg.temperature;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const t0 = performance.now();

    let res;

    try {
      res = await fetch(
        'https://api.anthropic.com/v1/messages',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': key,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify(body)
        }
      );
    } catch (err) {
      if (attempt < 4) {
        await sleep(
          Math.min(30000, 2000 * (2 ** attempt))
        );
        continue;
      }

      throw new Error(
        `Anthropic network error: ${err.message}`
      );
    }

    if (!res.ok) {
      const errorText = await res.text();

      if (res.status === 429 || res.status >= 500) {
        if (attempt < 4) {
          await sleep(
            Math.min(30000, 2000 * (2 ** attempt))
          );
          continue;
        }
      }

      throw new Error(
        `Anthropic API ${res.status}: ${errorText}`
      );
    }

    let data;

    try {
      data = await res.json();
    } catch (err) {
      throw new Error(
        `Anthropic returned invalid JSON: ${err.message}`
      );
    }

    const latency = performance.now() - t0;

    const text = (data.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');

    if (!text.trim()) {
      throw new Error(
        'Anthropic returned an empty completion.'
      );
    }

    const inputTokens = data.usage?.input_tokens;
    const outputTokens = data.usage?.output_tokens;

    if (
      !Number.isFinite(inputTokens) ||
      inputTokens < 0 ||
      !Number.isFinite(outputTokens) ||
      outputTokens < 0
    ) {
      throw new Error(
        'Anthropic response is missing valid token usage.'
      );
    }

    return {
      text,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      latency_ms: Math.round(latency),
      stop_reason: data.stop_reason || null
    };
  }

  throw new Error('Anthropic API retries exhausted.');
}

// --------------------------------------------------
// PROVIDER ROUTER
// --------------------------------------------------

async function providerCall(cfg, req, meta = {}) {
  if (cfg.provider === 'groq') {
    return groqCall(cfg, req, meta);
  }

  if (cfg.provider === 'anthropic') {
    return anthropicCall(cfg, req, meta);
  }

  throw new Error(
    `Unsupported provider: ${cfg.provider}`
  );
}

// --------------------------------------------------
// DETERMINISTIC MOCK PROVIDER
// Used ONLY for npm test and --mock.
// No real API calls are made.
// --------------------------------------------------

function hash(s) {
  let h = 2166136261;

  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  return h >>> 0;
}

function rng(seed) {
  let a = seed;

  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;

    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function mockCall(cfg, req, meta) {
  const r = rng(
    hash(
      JSON.stringify([
        req.model,
        meta.kind,
        meta.role,
        meta.promptId,
        meta.run,
        meta.target || ''
      ])
    )
  );

  const inTok = Math.round(req.user.length / 3) + 150;

  if (meta.kind === 'route') {
    const levels = ['simple', 'medium', 'complex'];

    let i = levels.indexOf(meta.level);

    if (r() > 0.85) {
      i = Math.max(
        0,
        Math.min(2, i + (r() < 0.5 ? -1 : 1))
      );
    }

    return {
      text: JSON.stringify({ level: levels[i] }),
      input_tokens: inTok,
      output_tokens: 10,
      latency_ms: Math.round(400 + r() * 200),
      stop_reason: 'end_turn'
    };
  }

  const skill = (role, level) =>
    role === 'large'
      ? 0.93
      : {
          simple: 0.92,
          medium: 0.72,
          complex: 0.42
        }[level];

  if (meta.kind === 'gen') {
    const good = r() < skill(meta.role, meta.level);
    const checks = meta.checks;

    const days =
      checks.days != null
        ? (good ? checks.days : checks.days - 1)
        : 1;

    const total =
      checks.budget_vnd != null
        ? Math.round(
            checks.budget_vnd * (good ? 0.9 : 1.25)
          )
        : 0;

    const n =
      checks.min_places != null
        ? (good ? checks.min_places : checks.min_places - 1)
        : 4;

    const places = Array.from(
      { length: n },
      (_, i) => 'Địa điểm ' + (i + 1)
    );

    const text =
      'Kế hoạch (dữ liệu giả lập).\n```json\n' +
      JSON.stringify({
        days,
        total_cost_vnd: total,
        places
      }) +
      '\n```';

    const out =
      meta.role === 'large'
        ? 900 + r() * 300
        : 700 + r() * 300;

    const lat =
      meta.role === 'large'
        ? 4000 + r() * 1500
        : 1300 + r() * 500;

    return {
      text,
      input_tokens: inTok,
      output_tokens: Math.round(out),
      latency_ms: Math.round(lat),
      stop_reason: 'end_turn'
    };
  }

  // Judge
  const good =
    r() < skill(meta.target, meta.level) + 0.05;

  const score = () =>
    good
      ? (r() < 0.8 ? 2 : 1)
      : (r() < 0.5 ? 1 : 0);

  return {
    text: JSON.stringify({
      constraints: score(),
      feasibility: score(),
      completeness: score()
    }),
    input_tokens: inTok + 800,
    output_tokens: 20,
    latency_ms: Math.round(900 + r() * 300),
    stop_reason: 'end_turn'
  };
}

module.exports = {
  groqCall,
  anthropicCall,
  providerCall,
  mockCall
};
