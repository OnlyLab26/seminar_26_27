
'use strict';

// Pipeline self-test with the FAKE provider.
// Never writes into results/.

process.env.NODE_ENV = 'test';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { collect } = require('../src/collect');
const { analyze } = require('../src/analyze');
const { codeScore, judgeScore, quality } = require('../src/lib');
const { rulesLevel } = require('../src/router');
const { createServer, DEMO, stats } = require('../app/server');

(async () => {
  // 1. Bilingual demo-router checks

  assert.strictEqual(
    rulesLevel('Suggest five free attractions in Hanoi.'),
    'simple'
  );

  assert.strictEqual(
    rulesLevel('Plan a 5-day trip to Da Lat with a budget of $500.'),
    'medium'
  );

  assert.strictEqual(
    rulesLevel('Plan a 5-day trip to Da Lat.'),
    'medium'
  );

  assert.strictEqual(
    rulesLevel(
      'Plan a 14-day trip across Vietnam for a family of four with alternative plans for bad weather.'
    ),
    'complex'
  );

  assert.strictEqual(
    rulesLevel('Lên lịch trình Đà Lạt 3 ngày 2 đêm với ngân sách 3 triệu.'),
    'medium'
  );

  assert.strictEqual(
    rulesLevel('Gợi ý 5 địa điểm tham quan ở Hà Nội.'),
    'simple'
  );

  // The demo heuristic should agree with
  // the project's 30 hand-labelled examples.

  const labelledPrompts = require('../data/prompts.json');

  for (const prompt of labelledPrompts) {
    assert.strictEqual(
      rulesLevel(prompt.text),
      prompt.level,
      `router mismatch for ${prompt.id}`
    );
  }

  // 2. Scoring unit checks

  const good =
    'x\n```json\n{"days":3,"total_cost_vnd":2800000,"places":["a","b"]}\n```';

  const over =
    'x\n```json\n{"days":3,"total_cost_vnd":3500000,"places":["a"]}\n```';

  assert.deepStrictEqual(
    codeScore(good, {
      days: 3,
      budget_vnd: 3000000,
      min_places: null
    }),
    { earned: 4, max: 4 }
  );

  assert.deepStrictEqual(
    codeScore(over, {
      days: 3,
      budget_vnd: 3000000,
      min_places: null
    }),
    { earned: 2, max: 4 }
  );

  assert.deepStrictEqual(
    codeScore('no json', {
      days: null,
      budget_vnd: null,
      min_places: 5
    }),
    { earned: 0, max: 2 }
  );

  assert.strictEqual(
    judgeScore({
      constraints: 2,
      feasibility: 1,
      completeness: 2
    }),
    5
  );

  assert.strictEqual(
    judgeScore({
      constraints: 3,
      feasibility: 1,
      completeness: 2
    }),
    null
  );

  assert.strictEqual(
    quality({ earned: 4, max: 4 }, 6),
    10
  );

  // 3. HTTP smoke tests for the demo app.
  // No external API calls.

  assert.strictEqual(
    DEMO,
    true,
    'tests should run in demo mode without an API key'
  );

  const server = createServer();

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Homepage

    const home = await fetch(base + '/');

    assert.strictEqual(home.status, 200);

    assert.match(
      await home.text(),
      /AI Travel Planner/
    );

    // Invalid JSON

    const invalid = await fetch(base + '/api/plan', {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: '{bad json'
    });

    assert.strictEqual(invalid.status, 400);

    // Routing request

    const routed = await fetch(base + '/api/plan', {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        text:
          'Plan a 14-day trip across Vietnam for a family of four with a budget of $3,000 and alternative plans for bad weather.'
      })
    });

    assert.strictEqual(routed.status, 200);

    const result = await routed.json();

    assert.strictEqual(result.level, 'complex');
    assert.strictEqual(result.role, 'large');
    assert.strictEqual(result.demo, true);
    assert.strictEqual(result.cost_usd, 0);

    // Empty request

    const empty = await fetch(base + '/api/plan', {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        text: '   '
      })
    });

    assert.strictEqual(empty.status, 400);

    // Usage statistics

    const statResponse = await fetch(base + '/api/stats');

    assert.strictEqual(statResponse.status, 200);

    const statData = await statResponse.json();

    assert.strictEqual(
      statData.by_mode.routing.large,
      stats.by_mode.routing.large
    );

  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  // 4. Mock collector and analysis tests

  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'b5-mock-')
  );

  await collect({
    out: dir,
    mock: true,
    runs: 5
  });

  const s1 = analyze({ dir });

  const before = fs.readFileSync(
    path.join(dir, 'summary.json'),
    'utf8'
  );

  // Replay must be deterministic.

  analyze({ dir });

  const after = fs.readFileSync(
    path.join(dir, 'summary.json'),
    'utf8'
  );

  assert.strictEqual(before, after);

  assert.strictEqual(s1.runs, 5);

  assert.ok(
    s1.policies.B_routing.cost_usd_per_request.median <
    s1.policies.A_large_only.cost_usd_per_request.median,
    'Mock routing cost should be lower than Always Large'
  );

  // 5. Resume test:
  // A second collect must not append duplicate records.

  const lines = () => {
    return fs.readFileSync(
      path.join(dir, 'run-1', 'raw.jsonl'),
      'utf8'
    )
      .split('\n')
      .filter(Boolean)
      .length;
  };

  const n = lines();

  await collect({
    out: dir,
    mock: true,
    runs: 5
  });

  assert.strictEqual(lines(), n);

  assert.strictEqual(n, 30 * 5);

  console.log(
    '\nALL TESTS PASSED (fake provider; these numbers mean nothing about real models).'
  );

})().catch((e) => {
  console.error(e);
  process.exit(1);
});
