#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { connect, isolated, bind, requireOk as check, poll } from './cua_preflight.mjs';
import { store, payment } from './cua_store.mjs';
import { members } from './cua_members.mjs';
import { pricing, validatePlan } from './cua_pricing.mjs';
import { writable, verifyPrices } from './cua_verify.mjs';
import { domain, dns } from './cua_domain.mjs';

const admin = 'https://www.renmindeai.com';
const registrar = 'https://www.spaceship.com';
const actions = ['store', 'members', 'payment', 'pricing', 'domain', 'cname', 'redirect', 'dnssec'];
async function main() {
  const options = Object.fromEntries(
    ['pid', 'window', 'dir', 'socket', 'app', 'target', 'profile'].map((k) => [k, { type: 'string' }])
  );
  for (const k of ['apply', 'verify', 'prepare', 'help']) options[k] = { type: 'boolean' };
  const { values: v, positionals: tasks } = parseArgs({ allowPositionals: true, options });
  if (v.help || !tasks.length) {
    console.log(
      'node scripts/cua.mjs preflight [--app msedge]\nnode scripts/cua.mjs ' +
        actions.join('|') +
        ' [更多阶段] (--pid N --window N | --profile NAME) [--dir ai-site-output] [--apply | --verify] [--socket ENDPOINT] [--prepare] [--target CNAME]\n默认预览。--prepare 只用于用户已同意接入的指定现有窗口。登录、验证和购买由本人操作。'
    );
    return;
  }
  check(!(v.apply && v.verify), '不可同时写入和只读复核');
  const mode = v.apply ? 'apply' : v.verify ? 'verify' : 'preview';
  const dir = v.dir || 'ai-site-output';
  const load = (file) => JSON.parse(readFileSync(join(dir, file + '.json'), 'utf8'));
  const driver = await connect(v);
  try {
    if (tasks.length === 1 && tasks[0] === 'preflight') {
      console.log('Cua Driver', driver.version, 'MCP 就绪');
      if (v.app) {
        const list = await driver.call('list_windows', { app: v.app });
        console.table(list.windows.map(({ pid, window_id, app_name }) => ({ pid, window_id, app_name })));
      }
      return;
    }
    const dnsTask = (t) => ['cname', 'redirect', 'dnssec'].includes(t);
    check(
      tasks.every((t) => actions.includes(t) && dnsTask(t) === dnsTask(tasks[0])) &&
        new Set(tasks).size === tasks.length,
      '阶段未知、重复或跨站，请单独运行注册商阶段'
    );
    const origin = dnsTask(tasks[0]) ? registrar : admin;
    const cfg = tasks.some((t) => !['payment', 'pricing'].includes(t)) ? load('site-config') : null;
    const plan = tasks.includes('pricing') ? load('pricing-plan') : null;
    if (plan) {
      validatePlan(plan);
      if (mode === 'apply') {
        writable(plan);
        check(
          readFileSync(join(dir, 'pricing-plan.status'), 'utf8') === plan.meta.generatedAt,
          '定价生成未完成，禁止沿用上轮计划'
        );
      }
    }
    let page;
    if (v.profile) {
      check(
        !v.pid && !v.window && !v.prepare && /^[A-Za-z0-9_-]{1,64}$/.test(v.profile),
        '请单独指定专用配置名称'
      );
      const w = await isolated(driver, v.profile);
      page = await bind(driver, w, origin, { fresh: true });
      const start = dnsTask(tasks[0])
        ? '/application/advanced-dns-application/manage/' + cfg.meta.apexDomain
        : '/user/business/index';
      console.log('请在独立窗口自行登录，检测到目标页面后继续。请勿在聊天中发送凭据。');
      await page.navigate(start);
      await poll(
        async () => {
          // Login may involve a redirect or a challenge. Never type into these pages.
          const s = await page.call('get_browser_state', { snapshot_format: 'semantic_v2' });
          return (
            s.page?.url === origin + start && (dnsTask(tasks[0]) ? /DNS Records/ : /保存设置/).test(s.outline)
          );
        },
        Boolean,
        '本人登录',
        300000
      );
    } else {
      check(
        [v.pid, v.window].every((n) => /^[1-9]\d*$/.test(n)),
        '请指定精确窗口或 --profile'
      );
      page = await bind(driver, { pid: +v.pid, window_id: +v.window }, origin, { prepare: v.prepare });
      const s = await page.read();
      check(
        origin === registrar
          ? s.path.endsWith('/manage/' + cfg.meta.apexDomain)
          : /^\/user\/business(MemberLevel)?\//.test(s.path),
        '请本人登录并打开目标后台'
      );
    }
    mkdirSync(dir, { recursive: true });
    const report = { mode, started: new Date().toISOString(), stages: {}, products: {}, complete: false };
    const save = () =>
      writeFileSync(
        join(dir, 'cua-' + tasks.join('-') + '-' + mode + '.json'),
        JSON.stringify(report, null, 2) + '\n'
      );
    const record = (id, status) => {
      report.products[id] = status;
      save();
      console.log(id, status);
    };
    for (const t of tasks) {
      report.stages[t] = 'pending';
      save();
      if (t === 'pricing') {
        await pricing(page, plan, mode, record);
        if (mode === 'apply') {
          // Full reload proves persistence independently of the editing modal/cache.
          await verifyPrices(page, plan, record);
        }
        report.stages[t] = mode === 'preview' ? 'preview' : 'verified';
      } else if (t === 'payment') report.stages[t] = await payment(page, mode);
      else if (dnsTask(t)) report.stages[t] = await dns(page, cfg, mode, t, v.target);
      else report.stages[t] = await { store, members, domain }[t](page, cfg, mode);
      save();
      console.log(t, report.stages[t]);
    }
    report.complete = true;
    save();
    console.log('本轮结束。上线状态需另跑 audit_site.mjs 确认。');
  } finally {
    driver.close();
  }
}
main().catch((e) => {
  console.error('已停止：' + (e instanceof SyntaxError ? '配置或响应格式错误' : e.message));
  process.exitCode = 1;
});
