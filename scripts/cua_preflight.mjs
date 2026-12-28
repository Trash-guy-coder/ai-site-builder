import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export function requireOk(ok, message) {
  if (!ok) throw new Error(message);
}
export async function poll(read, ready, label, timeout = 7000) {
  const until = Date.now() + timeout;
  let delay = 80;
  do {
    const state = await read();
    if (ready(state)) return state;
    await sleep(delay);
    delay = Math.min(450, delay * 1.5);
  } while (Date.now() < until);
  throw new Error('等待超时，请核对后重跑：' + label);
}

// A single stdio MCP process owns every target, tab and short-lived ref in this run.
export async function connect({ socket } = {}) {
  const local = join(
    process.env.LOCALAPPDATA || '',
    'Programs',
    'Cua',
    'cua-driver',
    'bin',
    'cua-driver.exe'
  );
  const bin =
    process.platform === 'win32' && process.env.LOCALAPPDATA && existsSync(local) ? local : 'cua-driver';
  const child = spawn(bin, ['mcp', '--text-only', ...(socket ? ['--socket', socket] : [])], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore']
  });
  const session = 'site-' + randomUUID().slice(0, 10);
  const pending = new Map();
  let id = 0,
    dead = false;
  function stop() {
    dead = true;
    for (const p of pending.values()) p.reject(new Error('Cua 连接中断，请检查安装、版本和授权'));
    pending.clear();
  }
  child.on('error', stop).on('exit', stop);
  child.stdin.on('error', stop);
  createInterface({ input: child.stdout }).on('line', (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error('Cua RPC 失败：' + p.name));
    else p.resolve(msg.result);
  });
  function write(method, params, id) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  }
  async function rpc(method, params) {
    requireOk(!dead, 'Cua 不可用');
    const seq = ++id;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Cua 请求超时，停止写入：' + (params.name || method))),
          30000
        );
        pending.set(seq, { resolve, reject, name: params.name || method });
        write(method, params, seq);
      });
    } finally {
      clearTimeout(timer);
      pending.delete(seq);
    }
  }
  function close() {
    child.stdin.end();
    if (!dead)
      setTimeout(() => {
        if (!dead) child.kill();
      }, 5000).unref();
  }
  async function call(name, args = {}) {
    const r = await rpc('tools/call', { name, arguments: { ...args, session } });
    let v = r.structuredContent;
    if (!v)
      try {
        v = JSON.parse(r.content[0].text);
      } catch {}
    const reason = v?.error?.code || v?.code || v?.reason || '';
    requireOk(
      !r.isError && v && !v.error && !['error', 'failed', 'refused', 'denied'].includes(v.status),
      'Cua ' +
        name +
        ' 未完成 ' +
        (/^[a-z_]{1,60}$/.test(reason) ? reason : '') +
        '，请检查权限、控件或页面状态'
    );
    return v;
  }
  try {
    const init = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'ai-site-builder', version: '2.2.0' }
    });
    write('notifications/initialized', {});
    const tools = (await rpc('tools/list', {})).tools.map((t) => t.name);
    for (const name of [
      'list_windows',
      'get_browser_state',
      'browser_prepare',
      'browser_type',
      'browser_click',
      'browser_navigate',
      'browser_select'
    ])
      requireOk(tools.includes(name), 'Cua 缺少 ' + name);
    return { call, close, version: init.serverInfo.version };
  } catch (e) {
    close();
    throw e;
  }
}

export async function isolated(driver, profile) {
  const a = await driver.call('browser_prepare', {
    allow_launch: true,
    profile: profile ? { mode: 'isolated_named', name: profile } : { mode: 'isolated_new' }
  });
  requireOk(a.prepared && a.prepared_pid, '独立窗口启动失败');
  const list = await poll(
    async () =>
      (await driver.call('list_windows', { pid: a.prepared_pid })).windows.filter(
        (w) => w.pid === a.prepared_pid
      ),
    (ws) => ws.length > 0,
    '独立窗口'
  );
  requireOk(list.length === 1, '独立窗口不唯一');
  return { pid: a.prepared_pid, window_id: list[0].window_id };
}

export async function bind(driver, window, origin, { fresh = false, prepare = false } = {}) {
  let b;
  try {
    b = await driver.call('get_browser_state', window);
  } catch (e) {
    if (!prepare) throw e;
    await driver.call('browser_prepare', { ...window, strategy: { kind: 'existing_profile' } });
    b = await driver.call('get_browser_state', window);
  }
  requireOk(
    b.binding_quality === 'exact' && b.mutation_allowed !== false && b.target_id,
    '无法精确绑定可操作窗口'
  );
  const tabs = b.tabs.filter((t) => (fresh ? t.url === 'about:blank' : new URL(t.url).origin === origin));
  requireOk(tabs.length === 1 && tabs[0].tab_id, '需要唯一的目标标签页，请打开对应后台并关闭重复页');
  return new Page(driver, { target_id: b.target_id, tab_id: tabs[0].tab_id }, origin);
}

export class Page {
  constructor(driver, ids, origin) {
    Object.assign(this, { driver, ids, origin });
  }
  call(tool, args = {}) {
    return this.driver.call(tool, { ...this.ids, ...args });
  }
  async navigate(path) {
    const u = new URL(path, this.origin);
    requireOk(u.origin === this.origin && !u.username && !u.password, '拒绝跨站导航');
    await this.call('browser_navigate', { url: u.href });
  }
  async read(scope) {
    const s = await this.call('get_browser_state', {
      snapshot_format: 'semantic_v2',
      ...(scope ? { scope_ref: scope } : {})
    });
    const u = new URL(s.page.url);
    requireOk(u.origin === this.origin, '页面来源已变化，请本人完成登录再继续');
    requireOk(
      s.snapshot?.complete !== false && !s.continuation && !s.truncated && Array.isArray(s.refs),
      '页面快照不完整，请缩小列表或人工核对'
    );
    requireOk(!/验证码|安全验证|人机验证|确认付款|支付密码/.test(s.outline), '请本人完成验证或付款后再继续');
    if (this.path) requireOk(u.pathname === this.path, '页面发生跳转，请检查登录状态');
    return {
      ...s,
      path: u.pathname,
      refs: s.refs.filter(
        (r) => (!r.frame || r.frame === 'main') && !['hidden', 'retained'].includes(r.visibility)
      )
    };
  }
  async go(path, ready) {
    // A same-URL reload can expose the old controls until the new document commits.
    // Cross a known empty document before reading the same path for persistence.
    if (this.path === path) {
      await this.call('browser_navigate', { url: 'about:blank' });
      await poll(
        () => this.call('get_browser_state', { snapshot_format: 'semantic_v2' }),
        (t) => t.page?.url === 'about:blank',
        '重新加载前清空旧控件'
      );
    }
    this.path = null;
    await this.navigate(path);
    const s = await poll(
      () => this.read(),
      (s) => s.path === path && ready(s),
      path
    );
    this.path = path;
    return s;
  }
  wait(ready, label, ms) {
    return poll(() => this.read(), ready, label, ms);
  }
  click(r) {
    return this.call('browser_click', { ref: r.ref });
  }
  async type(r, value) {
    const emptyNumber = r.role === 'spinbutton' && (r.value == null || r.value === '');
    try {
      return await this.call('browser_type', { ref: r.ref, text: String(value), replace: !emptyNumber });
    } catch (e) {
      if (r.role === 'spinbutton')
        throw new Error('无法安全替换数字框 ' + r.name + '，请由 Cua 桌面工具精确设置并回读后续跑');
      throw e;
    }
  }
  select(r, label) {
    return this.call('browser_select', { ref: r.ref, label });
  }
}

export const inputs = (s) => s.refs.filter((r) => ['textbox', 'spinbutton', 'searchbox'].includes(r.role));
export const buttons = (s) => s.refs.filter((r) => ['button', 'link'].includes(r.role));
export function unique(list, label) {
  requireOk(list.length === 1, '控件缺失或不唯一：' + label);
  return list[0];
}
export const button = (s, name) =>
  unique(
    buttons(s).filter((r) => r.name === name),
    name
  );
export const has = (s, name) => buttons(s).some((r) => r.name === name);
export const checked = (r) => {
  const val = String(r.states?.checked);
  requireOk(['true', 'false'].includes(val), '开关状态不可读');
  return val === 'true';
};
export const same = (a, b) => String(a ?? '').trim() === String(b).trim();
export const numeric = (a, b) =>
  /^\d+(\.\d+)?%?$/.test(String(a)) &&
  String(a).endsWith('%') === String(b).endsWith('%') &&
  parseFloat(a) === parseFloat(b);
export async function fill(page, fields) {
  const changes = fields.filter(([r, v, eq = same]) => !eq(r.value, v));
  for (const [r, v] of changes) await page.type(r, v);
  return changes.length;
}
export function matches(fields) {
  return fields.every(([r, v, eq = same]) => eq(r.value, v));
}
