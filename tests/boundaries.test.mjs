import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { dns, domainName } from '../scripts/cua_domain.mjs';
import { writable } from '../scripts/cua_verify.mjs';
import { Page } from '../scripts/cua_preflight.mjs';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';

test('reject offline, expired, foreign or future pricing files', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'asb-guard-'));
  execFileSync(process.execPath, [
    'scripts/generate_pricing.mjs',
    '--preset-only',
    '--markup-mode',
    'amount',
    '--out-dir',
    tmp
  ]);
  const plan = JSON.parse(readFileSync(join(tmp, 'pricing-plan.json')));
  assert.throws(() => writable(plan));
  plan.meta.offlinePreset = false;
  assert.throws(() => writable(plan));
  plan.meta.source = 'https://www.renmindeai.com';
  const now = Date.parse(plan.meta.generatedAt);
  assert.throws(() => writable(plan, now + 86400000));
  assert.throws(() => writable(plan, now - 1));
  writable(plan, now + 1);
  const legacy = structuredClone(plan);
  delete legacy.meta.referenceDate;
  delete legacy.meta.basisCounts;
  assert.throws(() => writable(legacy, now + 1), /重新生成/);
  delete plan.meta.planVersion;
  assert.throws(() => writable(plan, now + 1), /重新生成/);
});
test('refuse external navigation, incomplete snapshots and verification barriers', async () => {
  let calls = 0;
  const page = new Page(
    {
      call: () => {
        calls++;
        return { page: { url: 'https://example.org' }, refs: [], snapshot: { complete: false } };
      }
    },
    {},
    'https://example.org'
  );
  await assert.rejects(page.navigate('//other.example/'));
  assert.equal(calls, 0);
  await assert.rejects(page.read(), /不完整/);
  page.driver.call = () => ({ page: { url: 'https://example.org' }, refs: [], outline: '安全验证' });
  await assert.rejects(page.read(), /本人/);
});
const cfg = { meta: { apexDomain: 'example.org', wwwDomain: 'www.example.org' } };
test('reject path, credentials or empty label in a hostname', () => {
  for (const value of ['https://example.org', 'example.org/a', 'user@example.org', 'a..b.org'])
    assert.throws(() => domainName(value));
});
for (const action of ['cname', 'redirect', 'dnssec']) {
  test('registrar form ' + action + ' reloads and skips existing settings', async () => {
    const cname = action === 'cname';
    const tab = { cname: 'DNS Records', redirect: 'URL Redirect', dnssec: 'DNSSEC' }[action];
    const item = (role, name, value) => ({ role, name, value });
    const btn = (name) => item('button', name);
    let saved = false,
      writes = 0;
    const form = [
      item('combobox', 'Type', ''),
      item('textbox', 'Host', ''),
      item('textbox', cname ? 'Target' : 'Redirect to', ''),
      btn('Save')
    ];
    const read = () => ({
      outline:
        'Redirect to\n' +
        (saved
          ? '- row\n  - cell "' +
            form[1].value +
            '"\n  - cell "' +
            form[2].value +
            '"\n  - cell "' +
            form[0].value +
            '"'
          : ''),
      refs: [
        btn(tab),
        btn('Add Record'),
        ...form,
        { role: 'switch', name: 'DNSSEC', states: { checked: saved } }
      ]
    });
    const page = {
      origin: 'https://www.spaceship.com',
      go: read,
      read,
      wait: async (f) => {
        const s = read();
        assert(f(s));
        return s;
      },
      click: async (r) => {
        if (r.name === 'Save' || r.role === 'switch') {
          saved = true;
          writes++;
        }
      },
      select: async (r, v) => (r.value = v),
      type: async (r, v) => (r.value = v)
    };
    assert.equal(await dns(page, cfg, 'preview', action, 'node.example.org'), 'pending');
    assert.equal(writes, 0);
    assert.equal(await dns(page, cfg, 'apply', action, 'node.example.org'), 'verified');
    assert.equal(await dns(page, cfg, 'apply', action, 'node.example.org'), 'unchanged');
    assert.equal(writes, 1);
  });
}
test('registrar conflicting CNAME does not open an edit form', async () => {
  const page = {
    origin: 'https://www.spaceship.com',
    go: () => ({ refs: [{ name: 'DNS Records', role: 'tab' }] }),
    click: (r) => assert.equal(r.name, 'DNS Records'),
    wait: () => ({ outline: '- row\n  - cell "www"\n  - cell "unrelated.example.org"' })
  };
  await assert.rejects(dns(page, cfg, 'apply', 'cname', 'node.example.org'), /冲突/);
});

test('mixed writer requires fresh checked rules and zero unresolved conflicts', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'asb-mixed-'));
  execFileSync(process.execPath, ['scripts/generate_pricing.mjs', '--preset-only', '--out-dir', tmp]);
  const data = JSON.parse(readFileSync(join(tmp, 'pricing-plan.json')));
  const now = Date.parse(data.meta.generatedAt) + 1;
  assert.throws(() => writable(data, now));
  Object.assign(data.meta, { offlinePreset: false, source: 'https://www.renmindeai.com' });
  assert.throws(() => writable(data, now));
  data.meta.verifiedRules = true;
  data.meta.conflicts = [{ key: '21::default' }];
  assert.throws(() => writable(data, now));
  data.meta.conflicts = [];
  writable(data, now);
});
