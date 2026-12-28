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
const make = (...args) => run(['scripts/generate_pricing.mjs', '--out-dir', tmp, ...args]);
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const planPath = join(tmp, 'pricing-plan.json');
const p = make('--preset-only');
assert.equal(p.status, 0, p.stderr);
const plan = json(planPath);
test('all four fixed markups match the original preset', () => {
  const template = json('templates/pricing-preset.json');
  assert.equal(plan.stats.pricedSpecs, 66);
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
      id: 488,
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
  assert.match(make('--from-file', f).stderr, /488/);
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
        refs.push(btn('保存'), btn('取消'));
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
