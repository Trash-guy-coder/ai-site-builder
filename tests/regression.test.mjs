import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { pricing, validatePlan } from '../scripts/cua_pricing.mjs';
import { categoryItems } from '../scripts/catalog.mjs';
import { Page, bind } from '../scripts/cua_preflight.mjs';
const tmp = mkdtempSync(join(tmpdir(), 'asb-test-'));
const run = (args, fault = '') =>
  spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ASB_FAULT: fault } });
const generate = (...args) => run(['scripts/generate_pricing.mjs', '--out-dir', tmp, ...args]);
const make = (...args) => generate('--markup-mode', 'amount', ...args);
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const planPath = join(tmp, 'pricing-plan.json');
const p = make('--preset-only');
assert.equal(p.status, 0, p.stderr);
const plan = json(planPath);
test('all four fixed markups match the reference preset', () => {
  const template = json('templates/pricing-preset.json');
  assert.equal(plan.stats.pricedSpecs, 73);
  for (const [i, p] of template.products.entries())
    for (const [j, s] of p.specs.entries()) {
      if (!s.skipped) assert.deepEqual(plan.products[i].specs[j].applyValues.map(Number), s.markupAmounts);
    }
  assert.deepEqual(plan.meta.globalDefaultMarkup.map(Number), [10, 10, 7, 5]);
  assert.notEqual(make('--preset-only', '--margin-profile', 'high').status, 0);
});
test('reject inverted, incomplete, duplicate and mixed-unit records', () => {
  for (const change of [
    (t) => (t.products[0].specs[0].markupAmounts[0] = 1),
    (t) => t.products[0].specs.pop(),
    (t) => t.products.push(t.products[0]),
    (t) => (t.meta.globalDefaultMarkup[0] = '10%')
  ]) {
    const t = structuredClone(plan);
    change(t);
    assert.throws(() => validatePlan(t));
  }
});
test('conflicting known SKU stops by default, newly listed SKU uses live algorithm', () => {
  const f = join(tmp, 'catalog.json');
  const input = [
    {
      id: plan.products[0].id,
      name: 'known',
      categoryName: 'A',
      specsRaw: [
        { spec: plan.products[0].specs[0].specName, cells: [800, 800, 800, 800].map((price) => ({ price })) }
      ]
    },
    {
      id: 999,
      name: 'new',
      categoryName: 'B',
      specsRaw: [{ spec: 'new', cells: [50, 50, 50, 50].map((price) => ({ price })) }]
    }
  ];
  writeFileSync(f, JSON.stringify({ products: input }));
  assert.match(make('--from-file', f).stderr, /513/);
  assert.equal(make('--from-file', f, '--reprice-conflicts').status, 0);
  assert.equal(json(planPath).meta.repriced.length, 1);
  assert.equal(json(planPath).stats.pricedSpecs, 2);
  for (const profile of ['high', 'low'])
    assert.equal(make('--from-file', f, '--margin-profile', profile).status, 0);
});
test('reject ambiguity and login redirects before any action', async () => {
  await assert.rejects(
    bind(
      {
        call: async () => ({
          binding_quality: 'exact',
          target_id: 't',
          tabs: [1, 2].map((tab_id) => ({ url: 'https://example.org', tab_id }))
        })
      },
      {},
      'https://example.org'
    ),
    /唯一/
  );
  const page = new Page(
    { call: async () => ({ page: { url: 'https://accounts.example.org' }, refs: [] }) },
    {},
    'https://example.org'
  );
  await assert.rejects(page.read(), /登录/);
});
test('detect partial pagination and repeated page', async () => {
  const data = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
  assert.equal(
    (
      await categoryItems('https://example.org', 1, async (url) => ({
        data: url.includes('page=1') ? data : [{ id: 101 }]
      }))
    ).length,
    101
  );
  await assert.rejects(
    categoryItems('', 1, async () => ({ data })),
    /重复/
  );
  await assert.rejects(
    categoryItems('', 1, async () => ({ data: [], total: 2 })),
    /不完整/
  );
});
const simple = {
  meta: { markupMode: 'amount', globalDefaultMarkup: ['10', '10', '7', '5'] },
  stats: { totalProducts: 1, pricedSpecs: 1, totalSpecs: 1 },
  tierNames: ['A', 'B', 'C'],
  products: [
    {
      id: 21,
      categoryName: 'group',
      specs: [
        {
          specName: 'default',
          skipped: false,
          applyValues: ['10', '10', '7', '5'],
          markupAmounts: [10, 10, 7, 5],
          markupPercents: [20, 20, 14, 10]
        }
      ]
    }
  ]
};
const target = join(tmp, 'audit-plan.json');
writeFileSync(target, JSON.stringify(simple));
for (const fault of ['', 'category', 'detail', 'missing', 'empty', 'wrong', 'inverted']) {
  test('audit ' + (fault || 'complete'), () => {
    const r = run(
      [
        '-r',
        './tests/fake-fetch.cjs',
        'scripts/audit_site.mjs',
        '--json',
        'https://www.demo.invalid',
        '--shop-name',
        'demo',
        '--upstream',
        'https://www.source.invalid',
        '--plan',
        target
      ],
      fault
    );
    assert.equal(r.status, fault ? 1 : 0, r.stderr + r.stdout);
    assert.equal(JSON.parse(r.stdout).overall, fault ? 'FAIL' : 'PASS');
  });
}
for (const fault of ['missing', 'timeout', 'discard', 'extra', 'already', 'changed']) {
  test('UI ' + fault, async () => {
    let modal = '',
      saves = 0,
      data = [],
      committed = [],
      count = 0;
    const btn = (name) => ({ name, role: 'button' }),
      box = (name, value) => ({ name, value, role: 'textbox', visibility: 'in_viewport' });
    const read = () => {
      const refs = ['默认加价设置', 'group', '规格定价'].map(btn);
      let outline = 'ID 21';
      if (modal) {
        if (modal === 'global') refs.push(btn('\uf0c7 \uf0c7\uf0c7 保存'), btn('\uf00d \uf00d\uf00d 取消'));
        else refs.push(btn('保存'), btn('取消'));
        if (modal === 'global') {
          for (const n of simple.meta.globalDefaultMarkup) {
            refs.push(box('例如 10% 或 2', n));
            outline += '\n- textbox "例如 10% 或 2": ' + n;
          }
        } else {
          const labels = ['游客', ' A', ' B', ' C'].map((x) => 'default' + x + '加价');
          if (fault === 'missing') labels.pop();
          if (fault === 'extra') labels.push('new游客加价');
          labels.forEach((l, i) => refs.push({ ...box(l, data[i]), i }));
        }
      }
      return { refs, outline };
    };
    const page = {
      go: read,
      read,
      wait: async (pred) => {
        const s = read();
        if (!pred(s)) throw new Error('timeout');
        return s;
      },
      click: (r) => {
        if (r.name === '默认加价设置') modal = 'global';
        if (r.name === '规格定价') {
          modal = 'product';
          data = fault === 'already' ? [...simple.meta.globalDefaultMarkup] : [...committed];
        }
        if (r.name === '取消') modal = '';
        if (r.name === '保存') {
          saves++;
          if (fault !== 'discard') committed = data.slice();
          if (fault !== 'timeout') modal = '';
        }
      },
      type: (r, v) => {
        data[r.i] = v;
        count++;
      }
    };
    const done = [];
    const action = pricing(page, simple, 'apply', (id, status) => {
      if (id === 21) done.push(status);
    });
    if (['already', 'changed'].includes(fault)) {
      await action;
      assert.deepEqual(done, [fault === 'already' ? 'unchanged' : 'verified']);
    } else {
      await assert.rejects(action);
      assert.deepEqual(done, []);
    }
    if (['missing', 'already', 'extra'].includes(fault)) {
      assert.equal(count, 0);
      assert.equal(saves, 0);
    } else assert.equal(saves, 1);
  });
}

test('balanced snapshot distinguishes inferred, adjusted and estimated tiers', () => {
  assert.deepEqual(plan.meta.basisCounts, { matched: 13, adjusted: 46, ladder: 14, live: 0, new: 0 });
  assert.equal(plan.meta.equalFirstTiers, 68);
  assert.equal(plan.stats.skippedPlaceholderSpecs, 5);
  assert.equal(plan.products.length, 50);
  assert.deepEqual(plan.products.find((p) => p.id === 513).specs[0].markupAmounts, [9, 9, 6.5, 5]);
  assert.ok(
    plan.products
      .find((p) => p.id === 127)
      .specs.some((s) => JSON.stringify(s.markupAmounts) === '[70,70,60,50]')
  );
  assert.doesNotMatch(JSON.stringify(plan), /_internalBase|_internalPrices|upstreamPrices|specsRaw/);
});
function generateFromTiers(...tiers) {
  const f = join(tmp, 'reference.json');
  const specsRaw = tiers.map((values, i) => ({
    spec: 'variant-' + i,
    cells: values.map((price) => ({ price }))
  }));
  writeFileSync(
    f,
    JSON.stringify({ products: [{ id: 90001, name: 'new', categoryName: 'test', specsRaw }] })
  );
  return make('--from-file', f);
}
test('new variants retain ties and exceptions with safe partner markups and large order rounding', () => {
  const r = generateFromTiers(
    [12, 12, 9, 8],
    [109, 107, 105, 100],
    [233, 233, 216, 202],
    [202, 202, 202, 202],
    [211, 210, 209, 208],
    [9999, 9999, 9999, 9999]
  );
  assert.equal(r.status, 0, r.stderr);
  const result = json(planPath);
  assert.equal(result.meta.basisCounts.new, 5);
  const specs = result.products[0].specs;
  assert.deepEqual(
    specs.filter((s) => !s.skipped).map((s) => s.markupAmounts),
    [
      [5, 5, 2, 1],
      [14, 12, 10, 5],
      [43, 43, 28, 13],
      [13, 13, 13, 13],
      [27, 22, 17, 12]
    ]
  );
  assert.ok(specs[5].skipped && specs[5].reason);
});
test('bad reference tiers cannot become executable prices', () => {
  for (const tiers of [
    [50, 51, 45, 44],
    [50, 45, 44],
    [50, 45, 44, 0],
    [9999, 100, 90, 80]
  ]) {
    assert.notEqual(generateFromTiers(tiers).status, 0);
  }
});

test('changed discount with unchanged partner tier requires explicit repricing', () => {
  const item = plan.products.find((p) => p.id === 513);
  const f = join(tmp, 'discount-change.json');
  const specsRaw = [{ spec: item.specs[0].specName, cells: [44, 43, 41.5, 40].map((price) => ({ price })) }];
  writeFileSync(
    f,
    JSON.stringify({ products: [{ id: item.id, name: 'known', categoryName: 'A', specsRaw }] })
  );
  assert.match(make('--from-file', f).stderr, /--reprice-conflicts/);
  assert.equal(make('--from-file', f, '--reprice-conflicts').status, 0);
  const changed = json(planPath);
  assert.equal(changed.meta.basisCounts.live, 1);
  assert.deepEqual(changed.products[0].specs[0].markupAmounts, [9, 8, 6.5, 5]);
});
test('fractional cents are rejected and 5 percent minimum rounds up to a cent', () => {
  assert.notEqual(generateFromTiers([15.009, 15, 14, 13]).status, 0);
  const result = generateFromTiers([15.01, 15, 14, 13.01]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(json(planPath).products[0].specs[0].markupAmounts, [2.66, 2.65, 1.65, 0.66]);
});

// Default mode retains the distinction between explicit values and inherited tiers.
const mixedRun = generate('--preset-only');
assert.equal(mixedRun.status, 0, mixedRun.stderr);
const mixed = json(planPath);
const pick = (p, id) => p.products.find((item) => item.id === id).specs[0];
test('default snapshot uses verified inputs for all 73 available variants', () => {
  assert.equal(mixed.meta.markupMode, 'mixed');
  assert.deepEqual(mixed.meta.globalDefaultMarkup, ['10%', '10%', '7%', '5%']);
  assert.deepEqual(json('templates/site-copy.json').defaults.defaultMarkup, mixed.meta.globalDefaultMarkup);
  assert.deepEqual(
    [mixed.stats.fixed, mixed.stats.hybrid, mixed.stats.defaults, mixed.stats.skippedPlaceholderSpecs],
    [39, 7, 27, 5]
  );
  const template = json('templates/pricing-preset.json');
  for (const p of template.products)
    for (const [i, s] of p.specs.entries()) {
      const out = mixed.products.find((item) => item.id === p.id).specs[i];
      assert.equal(out.specName, s.specName);
      if (s.skipped) assert.equal(out.applyValues, undefined);
      else assert.deepEqual(out.rules, s.rules);
    }
  assert.deepEqual(pick(mixed, 515).rules, ['13.90', '13.90', '3.00', '1.80']);
  assert.deepEqual(pick(mixed, 546).rules, ['0.90', null, null, null]);
  assert.deepEqual(pick(mixed, 546).applyValues, ['0.90', '10%', '7%', '5%']);
  for (const id of [1069, 1071, 1072, 1073, 1076, 1077, 1078, 1079, 1080, 1081, 1082, 1083]) {
    assert.deepEqual(pick(mixed, id).rules, ['10%', null, null, null]);
    assert.deepEqual(pick(mixed, id).applyValues, mixed.meta.globalDefaultMarkup);
  }
  assert.doesNotMatch(JSON.stringify(mixed), /internalBase|internalPrices|upstreamPrices|specsRaw/);
});
test('mixed plan rejects missing rules, missing guest, altered units and unresolved values', () => {
  for (const change of [
    (p) => delete pick(p, 546).rules[1],
    (p) => (pick(p, 546).rules[0] = null),
    (p) => (pick(p, 546).applyValues[1] = '10'),
    (p) => (p.meta.globalDefaultMarkup[1] = '10'),
    (p) => (pick(p, 515).rules[3] = 'wrong'),
    (p) => pick(p, 515).rules.pop()
  ]) {
    const copy = structuredClone(mixed);
    change(copy);
    assert.throws(() => validatePlan(copy));
  }
});
function mixedFixture(rows, ...args) {
  const file = join(tmp, 'mixed-input.json');
  writeFileSync(
    file,
    JSON.stringify({
      products: rows.map(([id, value]) => ({
        id,
        name: 'sample',
        categoryName: 'smoke',
        specsRaw: [{ spec: '默认规格', cells: Array.from({ length: 4 }, () => ({ price: value })) }]
      }))
    })
  );
  return generate('--from-file', file, ...args);
}
test('mixed mode retains original rules, blocks conflicts, and limits repair to affected fields', () => {
  const rows = [
    [515, 50],
    [546, 10],
    [1071, 33.37],
    [90001, 8]
  ];
  const blocked = mixedFixture(rows);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /--reprice-conflicts/);
  const before = json(planPath);
  assert.equal(before.meta.conflicts.length, 2);
  assert.equal(before.meta.verifiedRules, false);
  assert.notEqual(readFileSync(join(tmp, 'pricing-plan.status'), 'utf8'), before.meta.generatedAt);
  assert.deepEqual(pick(before, 546).rules, pick(mixed, 546).rules);
  const ok = mixedFixture(rows, '--reprice-conflicts');
  assert.equal(ok.status, 0, ok.stderr);
  const after = json(planPath);
  assert.equal(after.meta.repriced.length, 2);
  assert.deepEqual(pick(after, 546).rules, ['1.00', null, null, null]);
  assert.deepEqual(pick(after, 515).rules, ['13.90', '13.90', '3.00', '2.50']);
  assert.deepEqual(pick(after, 515).originalRules, pick(mixed, 515).rules);
  assert.deepEqual(pick(before, 1071), pick(after, 1071));
  assert.deepEqual(pick(after, 90001).applyValues, mixed.meta.globalDefaultMarkup);
  assert.equal(after.stats.newSpecs, 1);
});
test('mixed mode handles cent rounding and preserves same-tier equality', () => {
  const ok = mixedFixture([
    [546, 9],
    [1069, 1],
    [515, 10]
  ]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(json(planPath).meta.conflicts.length, 0);
  assert.notEqual(mixedFixture([[546, 9.05]]).status, 0);
  assert.notEqual(mixedFixture([[546, 9.009]]).status, 0);
});
test('explicit profile options keep their own pricing modes', () => {
  for (const [args, mode] of [
    [['--margin-profile', 'low'], 'amount'],
    [['--margin-profile', 'high'], 'amount'],
    [['--retail-margin', '15'], 'amount'],
    [['--markup-mode', 'percent'], 'percent']
  ]) {
    const result = mixedFixture([[515, 10]], ...args);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(json(planPath).meta.markupMode, mode);
  }
  assert.notEqual(mixedFixture([[515, 10]], '--margin-profile', 'low', '--markup-mode', 'mixed').status, 0);
});

test('audit checks actual mixed tiers without imposing the optional rounding policy', () => {
  const file = join(tmp, 'mixed-audit.json');
  const input = structuredClone(simple);
  Object.assign(input.meta, {
    marginProfile: 'balanced',
    markupMode: 'mixed',
    globalDefaultMarkup: ['10%', '10%', '7%', '5%'],
    verifiedRules: true,
    conflicts: []
  });
  const spec = input.products[0].specs[0];
  spec.rules = ['21.00', null, null, null];
  spec.applyValues = ['21.00', '10%', '7%', '5%'];
  const audit = () => {
    writeFileSync(file, JSON.stringify(input));
    const result = run(
      [
        '-r',
        './tests/fake-fetch.cjs',
        'scripts/audit_site.mjs',
        '--json',
        'https://www.demo.invalid',
        '--shop-name',
        'demo',
        '--upstream',
        'https://www.source.invalid',
        '--plan',
        file
      ],
      'mixed'
    );
    return JSON.parse(result.stdout).overall;
  };
  assert.equal(audit(), 'PASS');
  spec.rules[0] = spec.applyValues[0] = '21.01';
  assert.equal(audit(), 'FAIL');
  spec.rules[0] = spec.applyValues[0] = '21.00';
  input.meta.conflicts = [{ key: '21::default' }];
  assert.equal(audit(), 'FAIL');
});
