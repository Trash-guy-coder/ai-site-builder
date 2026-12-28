#!/usr/bin/env node
/**
 * audit_site.mjs
 * 零依赖（Node.js 18+）、零登录全自动分站上线体检脚本。
 * 核验项：
 *   1. HTTPS 200 状态、响应耗时与 <title> 店铺名核验
 *   2. 裸域 http://<apex> 与 https://<apex> 双协议 301/308 重定向到 https://www.<apex>
 *   3. DoH（Cloudflare / Google 双源兜底）核验 www.<apex> CNAME 与 <apex> DS（DNSSEC）记录
 *   4. 前台公开接口核验 0 测试分类 / 0 测试商品露出
 *   5. 全站去重在售商品核验 is_substation=1、show_member_level_prices=1、
 *      0 价格倒挂、大额(>=190)四档 100% 5/0 尾数、可选上游实时防亏底线对照（仅内存核验，不展示拿货价）
 */

import {categoryItems,matrix} from './catalog.mjs';
import {key,validatePlan} from './cua_pricing.mjs';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';

function printHelp() {
  console.log(`
AI 会员分站零登录全自动上线体检工具（零依赖 Node.js 18+）

用法:
  node scripts/audit_site.mjs <分站URL> [选项]
  node scripts/audit_site.mjs --url https://www.<分站域名> [选项]

选项:
  --plan <文件>         配合 --upstream 逐规格比对计划与实际四档售价
  --url <URL>          待体检分站地址（支持位置参数，如 https://www.example.com）
  --shop-name <名称>   期望网页标题包含的店铺名称（可选）
  --upstream <URL>     上游对照站点（可选，如 https://www.renmindeai.com，仅在内存中实时核验防亏底线）
  --report <路径>      同时输出 Markdown 红绿灯验收报告到指定文件（可选）
  --json               以 JSON 格式输出完整体检结果
  --help, -h           显示帮助信息

示例:
  node scripts/audit_site.mjs https://www.renmindeai.com --shop-name "人民的Ai营业厅"
  node scripts/audit_site.mjs --url https://www.example.com --shop-name "星辰AI营业厅" --upstream https://www.renmindeai.com --report ./audit-report.md
`.trim());
}

function parseArgs(argv) {
  const opts = {
    url: '',
    shopName: '',
    upstream: '',
    report: '',
    json: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if(arg==='--plan'){opts.plan=argv[++i];if(!opts.plan)throw new Error('缺少计划路径')}
    else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--url') {
      opts.url = argv[++i] ?? '';
    } else if (arg.startsWith('--url=')) {
      opts.url = arg.slice('--url='.length);
    } else if (arg === '--shop-name') {
      opts.shopName = argv[++i] ?? '';
    } else if (arg.startsWith('--shop-name=')) {
      opts.shopName = arg.slice('--shop-name='.length);
    } else if (arg === '--upstream') {
      opts.upstream = argv[++i] ?? '';
    } else if (arg.startsWith('--upstream=')) {
      opts.upstream = arg.slice('--upstream='.length);
    } else if (arg === '--report') {
      opts.report = argv[++i] ?? '';
    } else if (arg.startsWith('--report=')) {
      opts.report = arg.slice('--report='.length);
    } else if (arg.startsWith('-')) {
      throw new Error(`未知参数: ${arg}（使用 --help 查看用法）`);
    } else if (!opts.url) {
      opts.url = arg;
    } else {
      throw new Error(`多余的位置参数: ${arg}`);
    }
  }
  return opts;
}

function normalizeSiteUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new Error('请提供分站 URL（例如 https://www.example.com）');
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  const host = u.hostname.toLowerCase();
  const apex = host.replace(/^www\./, '');
  const wwwHost = `www.${apex}`;
  return {
    origin: `${u.protocol}//${host}`,
    host,
    apex,
    wwwHost,
    wwwOrigin: `https://${wwwHost}`
  };
}

let cachedProxyUrl;
function detectHttpProxyUrl() {
  if (cachedProxyUrl !== undefined) return cachedProxyUrl;
  const envVal =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    process.env.ALL_PROXY ||
    process.env.all_proxy ||
    '';
  let raw = String(envVal).trim();
  if (!raw && process.platform === 'win32') {
    try {
      const out = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      if (/ProxyEnable\s+REG_DWORD\s+0x1/i.test(out)) {
        const m = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i);
        if (m) raw = m[1].trim();
      }
    } catch {
      // ignore
    }
  }
  if (!raw) {
    cachedProxyUrl = null;
    return null;
  }
  if (raw.includes('=') && raw.includes(';')) {
    const parts = Object.fromEntries(
      raw.split(';').map((s) => s.split('=').map((x) => x.trim())).filter((p) => p.length === 2)
    );
    raw = parts.https || parts.http || '';
  }
  if (raw && !/^https?:\/\//i.test(raw)) {
    if (/^socks/i.test(raw)) {
      cachedProxyUrl = null;
      return null;
    }
    raw = `http://${raw}`;
  }
  cachedProxyUrl = raw || null;
  return cachedProxyUrl;
}

function requestViaHttpProxy(targetUrl, proxyUrl, options = {}, timeoutMs = 15000, redirectLeft = 5) {
  return new Promise((resolve, reject) => {
    const target = new URL(targetUrl);
    const proxy = new URL(proxyUrl);
    const headers = { ...(options.headers || {}) };
    const auth = proxy.username
      ? `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}`
      : null;

    const handleResp = (resp) => {
      const loc = resp.headers.location;
      if (
        options.redirect !== 'manual' &&
        loc &&
        resp.statusCode >= 300 &&
        resp.statusCode < 400 &&
        redirectLeft > 0
      ) {
        resp.resume();
        const nextUrl = new URL(loc, targetUrl).toString();
        requestViaHttpProxy(nextUrl, proxyUrl, options, timeoutMs, redirectLeft - 1).then(resolve, reject);
        return;
      }
      const chunks = [];
      resp.on('data', (c) => chunks.push(c));
      resp.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve({
          ok: resp.statusCode >= 200 && resp.statusCode < 300,
          status: resp.statusCode,
          headers: { get: (k) => resp.headers[String(k).toLowerCase()] ?? null },
          text: async () => body,
          json: async () => JSON.parse(body)
        });
      });
    };

    if (target.protocol === 'https:') {
      const connectReq = http.request({
        host: proxy.hostname,
        port: Number(proxy.port) || 80,
        method: 'CONNECT',
        path: `${target.hostname}:${Number(target.port) || 443}`,
        headers: auth ? { 'Proxy-Authorization': auth } : {}
      });
      connectReq.setTimeout(timeoutMs, () => connectReq.destroy(new Error('proxy connect timeout')));
      connectReq.on('error', reject);
      connectReq.on('connect', (res, socket) => {
        if (res.statusCode !== 200) {
          socket.destroy();
          reject(new Error(`proxy CONNECT HTTP ${res.statusCode}`));
          return;
        }
        const tlsSocket = tls.connect({ socket, servername: target.hostname });
        const req = https.request(
          {
            hostname: target.hostname,
            port: Number(target.port) || 443,
            path: `${target.pathname}${target.search}`,
            method: options.method || 'GET',
            headers,
            createConnection: () => tlsSocket
          },
          handleResp
        );
        req.setTimeout(timeoutMs, () => req.destroy(new Error('request timeout')));
        req.on('error', reject);
        req.end();
      });
      connectReq.end();
    } else {
      const req = http.request(
        {
          host: proxy.hostname,
          port: Number(proxy.port) || 80,
          method: options.method || 'GET',
          path: targetUrl,
          headers: { ...headers, Host: target.host, ...(auth ? { 'Proxy-Authorization': auth } : {}) }
        },
        handleResp
      );
      req.setTimeout(timeoutMs, () => req.destroy(new Error('request timeout')));
      req.on('error', reject);
      req.end();
    }
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const mergedHeaders = {
    'User-Agent': 'ai-site-builder-audit/1.0',
    ...(options.headers || {})
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: mergedHeaders
    });
  } catch (err) {
    const proxyUrl = detectHttpProxyUrl();
    if (proxyUrl) {
      return await requestViaHttpProxy(url, proxyUrl, { ...options, headers: mergedHeaders }, timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function queryDoH(name, type) {
  const providers = [
    {
      name: 'Cloudflare DoH',
      url: `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`
    },
    {
      name: 'Google DoH',
      url: `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`
    }
  ];

  let lastErr = '';
  for (const p of providers) {
    try {
      const res = await fetchWithTimeout(p.url, { headers: { Accept: 'application/dns-json' } }, 8000);
      if (!res.ok) {
        lastErr = `${p.name} HTTP ${res.status}`;
        continue;
      }
      const data = await res.json();
      if(data.Status!==0){lastErr=p.name+' DNS status '+data.Status;continue}
      return { ok: true, provider: p.name, status: data.Status, answers: Array.isArray(data.Answer) ? data.Answer : [] };
    } catch (err) {
      lastErr = `${p.name}: ${err.message}`;
    }
  }
  return { ok: false, error: lastErr, answers: [] };
}

function flattenCategories(nodes, out = []) {
  if (!Array.isArray(nodes)) return out;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    out.push({ id: Number(n.id), name: String(n.name || '').trim() });
    if (Array.isArray(n.children) && n.children.length > 0) {
      flattenCategories(n.children, out);
    }
  }
  return out;
}


function isMultipleOf5(n) {
  const r = Math.round(n);
  return Math.abs(n - r) < 1e-6 && r % 5 === 0;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current], current);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

async function fetchCatalogDetails(baseOrigin) {
  const catRes = await fetchWithTimeout(`${baseOrigin}/user/api/index/data`, {
    headers: { Accept: 'application/json' }
  });
  if (!catRes.ok) throw new Error(`获取分类接口失败: HTTP ${catRes.status}`);
  const catJson = await catRes.json();
  const categories = flattenCategories(catJson.data || []);
  if(Number(catJson.code)===0||!categories.length)throw new Error('分类列表不完整');

  const itemMap = new Map();
  for (const cat of categories) {
    const rows = await categoryItems(baseOrigin,cat.id,async url=>{
      const r=await fetchWithTimeout(url,{headers:{Accept:'application/json'}});
      if(!r.ok)throw new Error('分类 '+cat.id+' HTTP '+r.status);
      return r.json();
    });
    for (const r of rows) {
      const id = Number(r.id);
      if (!Number.isFinite(id)) continue;
      if (!itemMap.has(id)) {
        itemMap.set(id, { id, name: String(r.name || '').trim(), categoryName: cat.name });
      }
    }
  }

  const uniqueItems = Array.from(itemMap.values());
  const details = await runPool(uniqueItems, 5, async (item) => {
    const dRes = await fetchWithTimeout(
      `${baseOrigin}/user/api/index/commodityDetail?commodityId=${encodeURIComponent(item.id)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!dRes.ok) throw new Error('商品 '+item.id+' HTTP '+dRes.status);
    const dJson = await dRes.json();
    if (!dJson || Number(dJson.code) === 0 || !dJson.data) {
      throw new Error('商品明细不可用 '+item.id);
    }
    matrix(dJson.data.level_price_compare_matrix);
    return { ...item, offline: false, data: dJson.data };
  });

  return {
    categories,
    uniqueItems,
    activeDetails: details.filter((d) => !d.offline)
  };
}

function buildMarkdownReport(summary) {
  const icon = (s) => (s === 'PASS' ? '🟢 PASS' : s === 'WARN' ? '🟡 WARN' : '🔴 FAIL');
  const lines = [
    `# 分站上线全自动体检验收报告`,
    '',
    `- 检查站点：\`${summary.target.origin}\``,
    `- 验收时间：${summary.checkedAt}`,
    `- 总结论：**${summary.overall === 'PASS' ? '🟢 本轮检查通过' : summary.overall === 'WARN' ? '🟡 仍有未核实项目' : '🔴 存在阻断项，请先修复再上线'}**`,
    '',
    '## 检查项明细',
    '',
    '| 检查项目 | 状态 | 详情说明 |',
    '| --- | --- | --- |',
    ...summary.checks.map((c) => `| ${c.name} | ${icon(c.status)} | ${c.detail.replace(/\|/g, '｜')} |`)
  ];

  if (summary.issues.length > 0) {
    lines.push('', '## 发现的问题明细', '');
    for (const issue of summary.issues) {
      lines.push(`- ${issue}`);
    }
  }
  return lines.join('\n') + '\n';
}

async function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help || !opts.url) {
      printHelp();
      process.exit(opts.help ? 0 : 1);
    }

    const target = normalizeSiteUrl(opts.url);
    const checks = [];
    const issues = [];

    // 1. HTTPS 200 与 <title> 核验
    const startMs = Date.now();
    try {
      const homeRes = await fetchWithTimeout(`${target.origin}/`, { redirect: 'follow' });
      const elapsedMs = Date.now() - startMs;
      const html = await homeRes.text();
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

      if (homeRes.status !== 200) {
        checks.push({ name: 'HTTPS 首页访问', status: 'FAIL', detail: `返回 HTTP ${homeRes.status}（耗时 ${elapsedMs}ms）` });
        issues.push(`首页返回非 200 状态码：${homeRes.status}`);
      } else {
        checks.push({ name: 'HTTPS 首页访问', status: 'PASS', detail: `HTTP 200，耗时 ${elapsedMs}ms，标题「${title || '(空)'}」` });
      }

      if (opts.shopName) {
        if (title.toLowerCase().includes(opts.shopName.toLowerCase())) {
          checks.push({ name: '店铺标题校验', status: 'PASS', detail: `标题包含「${opts.shopName}」` });
        } else {
          checks.push({ name: '店铺标题校验', status: 'FAIL', detail: `未包含期望店名「${opts.shopName}」，实际标题：「${title}」` });
          issues.push(`网站标题未包含期望店名「${opts.shopName}」`);
        }
      }
    } catch (err) {
      checks.push({ name: 'HTTPS 首页访问', status: 'FAIL', detail: `访问失败：${err.message}` });
      issues.push(`首页不可访问：${err.message}`);
    }

    // 2. 裸域 http & https 双协议 301/308 重定向核验
    for (const scheme of ['http', 'https']) {
      const apexUrl = `${scheme}://${target.apex}/`;
      try {
        const res = await fetchWithTimeout(apexUrl, { redirect: 'manual' }, 10000);
        const loc = (res.headers.get('location') || '').trim();
        const isRedirectCode = res.status === 301 || res.status === 308;
        const normalizedLoc = loc.replace(/\/+$/, '').toLowerCase();
        const expectedLoc = target.wwwOrigin.toLowerCase();
        if (isRedirectCode && normalizedLoc === expectedLoc) {
          checks.push({ name: `裸域 ${scheme.toUpperCase()} 301 重定向`, status: 'PASS', detail: `${apexUrl} → ${res.status} ${loc}` });
        } else if (res.status >= 300 && res.status < 400) {
          checks.push({
            name: `裸域 ${scheme.toUpperCase()} 301 重定向`,
            status: 'WARN',
            detail: `返回 ${res.status} → ${loc || '(空)'}（建议为 301 指向 ${target.wwwOrigin}）`
          });
          issues.push(`裸域 ${apexUrl} 跳转状态为 ${res.status} -> ${loc}，建议在 Spaceship 设为 301 (Permanent)`);
        } else {
          checks.push({ name: `裸域 ${scheme.toUpperCase()} 301 重定向`, status: 'FAIL', detail: `返回 HTTP ${res.status}（未配置 301 重定向到 ${target.wwwOrigin}）` });
          issues.push(`裸域 ${apexUrl} 未正确 301 重定向到 ${target.wwwOrigin}`);
        }
      } catch (err) {
        checks.push({ name: `裸域 ${scheme.toUpperCase()} 301 重定向`, status: 'FAIL', detail: `请求失败：${err.message}` });
        issues.push(`裸域 ${apexUrl} 请求异常：${err.message}`);
      }
    }

    // 3. DoH 核验 www CNAME 与 根域 DS（DNSSEC）
    const cnameRes = await queryDoH(target.wwwHost, 'CNAME');
    if (!cnameRes.ok) {
      checks.push({ name: 'DNS www CNAME 解析', status: 'WARN', detail: `DoH 查询失败（${cnameRes.error}）` });
    } else {
      const cnames = cnameRes.answers.filter((a) => a.type === 5).map((a) => String(a.data || '').replace(/\.$/, ''));
      if (cnames.length > 0) {
        const cnameTarget = cnames[0];
        const targetARes = await queryDoH(cnameTarget, 'A');
        const targetAAAARes = await queryDoH(cnameTarget, 'AAAA');
        const hasTargetIp =
          (targetARes.ok && targetARes.answers.some((a) => a.type === 1)) ||
          (targetAAAARes.ok && targetAAAARes.answers.some((a) => a.type === 28));
        if (!hasTargetIp && (!targetARes.ok || !targetAAAARes.ok)){
          checks.push({name:'DNS www CNAME 解析',status:'WARN',detail:'节点查询异常，无法确定 CNAME 目标是否生效'});
        } else if (hasTargetIp) {
          checks.push({
            name: 'DNS www CNAME 解析',
            status: 'PASS',
            detail: `${target.wwwHost} 已配置 CNAME 且 CDN 目标已下发节点 IP（通过 ${cnameRes.provider} 验证）`
          });
        } else {
          checks.push({
            name: 'DNS www CNAME 解析',
            status: 'FAIL',
            detail: `${target.wwwHost} CNAME 已生效，但 CDN 目标暂未解析出 A/AAAA 节点 IP（请核对记录目标及 CDN 下发情况）`
          });
          issues.push(
            `${target.wwwHost} 的 CNAME 已生效，但平台分配的 CDN 目标暂未下发 A/AAAA IP，会导致「申请 HTTPS 证书」失败；请等待 5~15 分钟重试，或联系右下角在线客服刷新/重新分配 CDN 节点`
          );
        }
      } else {
        checks.push({ name: 'DNS www CNAME 解析', status: 'FAIL', detail: `${target.wwwHost} 未查到 CNAME 记录` });
        issues.push(`${target.wwwHost} 缺少 CNAME 记录`);
      }
    }

    const dsRes = await queryDoH(target.apex, 'DS');
    if (!dsRes.ok) {
      checks.push({ name: 'DNSSEC 防劫持 (DS)', status: 'WARN', detail: `DoH 查询失败（${dsRes.error}）` });
    } else {
      const dsRecords = dsRes.answers.filter((a) => a.type === 43);
      if (dsRecords.length > 0) {
        checks.push({
          name: 'DNSSEC 防劫持 (DS)',
          status: 'PASS',
          detail: `${target.apex} 已启用 DNSSEC（查到 ${dsRecords.length} 条 DS 记录，${dsRes.provider}）`
        });
      } else {
        checks.push({
          name: 'DNSSEC 防劫持 (DS)',
          status: 'WARN',
          detail: `${target.apex} 暂未查到 DS 记录，建议在 Spaceship Advanced DNS → DNSSEC 免费开启`
        });
      }
    }

    // 4 & 5. 前台公开接口全量体检
    let catalogStats = null;
    try {
      const catalog = await fetchCatalogDetails(target.origin);

      // 4. 测试类/测试商品露出检查
      const exposedTestCats = catalog.categories.filter((c) => c.name.includes('测试'));
      const exposedTestItems = catalog.uniqueItems.filter(
        (it) => it.categoryName.includes('测试') || /^测试|测试商品|测试专拍/.test(it.name)
      );
      if (exposedTestCats.length === 0 && exposedTestItems.length === 0) {
        checks.push({
          name: '测试商品 0 露出校验',
          status: 'PASS',
          detail: `共巡检 ${catalog.categories.length} 个分类、${catalog.uniqueItems.length} 个去重商品，无测试类/测试商品露出`
        });
      } else {
        checks.push({
          name: '测试商品 0 露出校验',
          status: 'FAIL',
          detail: `发现露出测试分类 ${exposedTestCats.length} 个、测试商品 ${exposedTestItems.length} 个`
        });
        issues.push(
          `发现测试内容露出：分类[${exposedTestCats.map((x) => x.name).join(',')}] 商品[${exposedTestItems.map((x) => `${x.id}:${x.name}`).join(',')}]`
        );
      }

      // 若提供上游对照，加载上游 AI合伙人成本映射
      const expected=new Map();
      let mixed=false;
      if(opts.plan){
        const plan=JSON.parse(fs.readFileSync(opts.plan,'utf8'));
        validatePlan(plan);
        mixed=plan.meta.markupMode==='mixed';
        if(mixed && (!plan.meta.verifiedRules || plan.meta.conflicts?.length!==0))throw new Error('不能用离线或冲突计划验收');
        for(const p of plan.products)for(const spec of p.specs)if(!spec.skipped)expected.set(key(p.id,spec.specName),spec.applyValues);
      }
      const upstreamCostMap = new Map();
      if (opts.upstream) {
        const up = normalizeSiteUrl(opts.upstream);
        if(up.origin===target.origin)throw new Error('上游和待验收站点不能相同');
        if (up.origin !== target.origin) {
          const upCat = await fetchCatalogDetails(up.origin);
          for (const d of upCat.activeDetails) {
            const mat = matrix(d.data.level_price_compare_matrix);
            for (const row of mat) {

              const prices = (row.cells || []).map((c) => Number(c?.price)).filter((n) => Number.isFinite(n));
              if (prices.length > 0) {
                const cost = prices.length >= 4 ? prices[3] : Math.min(...prices);
                const k=key(d.id,row.spec);
                if(upstreamCostMap.has(k))throw new Error('上游规格重复');
                if(cost<9999)upstreamCostMap.set(k,cost);
              }
            }
          }
        }
      }

      // 5. 全站分站标识、会员价展示、防倒挂、大额 5/0 尾数与防亏核验
      const seen=new Set();
      if(opts.upstream&&!upstreamCostMap.size)throw new Error('无有效上游规格');
      if(opts.plan&&!opts.upstream)throw new Error('--plan 需要独立的 --upstream');
      let substationOk = 0;
      let memberPriceShown = 0;
      let totalSpecs = 0;
      let skippedPlaceholder = 0;
      let inversionViolations = [];
      let largeOrderViolations = [];
      let lossRiskViolations = [];

      for (const item of catalog.activeDetails) {
        const d = item.data;
        if (Number(d.is_substation) === 1) substationOk++;
        if (Number(d.show_member_level_prices) === 1) memberPriceShown++;

        const mat = matrix(d.level_price_compare_matrix);
        for (const row of mat) {
          const specLabel = String(row.spec || '默认规格').trim();
          const prices = (row.cells || []).map((c) => Number(c?.price)).filter((n) => Number.isFinite(n));
          if (prices.length === 0) continue;

          if (prices[0] >= 9999) {
            skippedPlaceholder++;
            continue;
          }
          totalSpecs++;

          // 倒挂检测：要求 p[0] >= p[1] >= p[2] >= p[3]
          for (let k = 0; k < prices.length - 1; k++) {
            if (prices[k] + 1e-6 < prices[k + 1]) {
              inversionViolations.push(`ID ${item.id}「${item.name}」[${specLabel}] 价格倒挂: ${prices.join(' / ')}`);
              break;
            }
          }

          // 大额 5/0 尾数检测：零售价 >= 190 时，四档全部为 5 或 0 尾数
          if (!mixed && prices[0] >= 190) {
            if (!prices.every(isMultipleOf5)) {
              largeOrderViolations.push(
                `ID ${item.id}「${item.name}」[${specLabel}] 大额未凑整5/0: ${prices.join(' / ')}`
              );
            }
          }

          // 上游防亏检测（如指定不同主机上游）
          const specKey = key(item.id,specLabel);
          if(seen.has(specKey))throw new Error('规格重复 '+specKey);
          seen.add(specKey);
          if(opts.upstream&&!upstreamCostMap.has(specKey))throw new Error('无法对照上游 '+specKey);
          if(opts.plan){
            const base=upstreamCostMap.get(specKey);
            const values=expected.get(specKey);
            if(!values || values.some((v,i)=>{
              const amount=String(v).endsWith('%')?base*parseFloat(v)/100:Number(v);
              return Math.round(prices[i]*100)!==Math.round((base+amount+1e-9)*100);
            }))throw new Error('实售四档与计划不符 '+specKey);
          }
          if (upstreamCostMap.has(specKey)) {
            const upCost = upstreamCostMap.get(specKey);
            const lowestPrice = Math.min(...prices);
            if (upCost < 9999 && lowestPrice + 1e-6 < Math.round((upCost * 1.05 + Number.EPSILON)*100)/100) {
              lossRiskViolations.push(
                `ID ${item.id}「${item.name}」[${specLabel}] 最低档售价 ¥${lowestPrice} 低于实时保本底线（未达到 5% 加价标准）`
              );
            }
          }
        }
      }

      if(!seen.size)throw new Error('没有可核验的有效规格');
      for(const k of [...expected.keys(),...upstreamCostMap.keys()])if(!seen.has(k))throw new Error('缺少在售规格 '+k);
      if(!opts.plan || !opts.upstream) checks.push({name:'计划一致性',status:'WARN',detail:'未提供 --plan 与 --upstream，仅完成单站检查'});
      else checks.push({name:'计划一致性',status:'PASS',detail:'已匹配 '+seen.size+' 个规格的完整四档'});
      const activeCount = catalog.activeDetails.length;
      catalogStats = {
        activeProducts: activeCount,
        totalSpecs,
        skippedPlaceholder,
        substationOk,
        memberPriceShown,
        inversions: inversionViolations.length,
        largeOrderViolations: largeOrderViolations.length,
        lossRisks: lossRiskViolations.length
      };

      checks.push({
        name: '分站属性与会员价开关',
        status: activeCount > 0 && substationOk === activeCount && memberPriceShown === activeCount ? 'PASS' : 'FAIL',
        detail: `在售商品 ${activeCount} 个：is_substation=1 (${substationOk}/${activeCount})，show_member_level_prices=1 (${memberPriceShown}/${activeCount})`
      });
      if (!(activeCount > 0 && substationOk === activeCount && memberPriceShown === activeCount)) {
        issues.push(`分站标识或会员等级价展示未全量生效（${substationOk}/${activeCount}, ${memberPriceShown}/${activeCount}）`);
      }

      checks.push({
        name: '全站价格防倒挂校验',
        status: inversionViolations.length === 0 ? 'PASS' : 'FAIL',
        detail: `共校验 ${totalSpecs} 个可购规格（跳过 ${skippedPlaceholder} 个 ≥9999 占位），价格倒挂 ${inversionViolations.length} 处`
      });
      issues.push(...inversionViolations);

      checks.push({
        name: mixed ? '大额商品按计划核对四档' : '大额商品(≥190) 5/0 尾数校验',
        status: largeOrderViolations.length === 0 ? 'PASS' : 'FAIL',
        detail: mixed ? '混合模式按实售与计划逐档比对，不额外限定尾数' : `大额规格四档 5/0 尾数违例 ${largeOrderViolations.length} 处`
      });
      issues.push(...largeOrderViolations);

      if (upstreamCostMap.size > 0) {
        checks.push({
          name: '实时保本防亏底线对照',
          status: lossRiskViolations.length === 0 ? 'PASS' : 'FAIL',
          detail: `对照 ${upstreamCostMap.size} 个上游规格（含 4% 支付宝底线，仅内存校验），亏损风险 ${lossRiskViolations.length} 处`
        });
        issues.push(...lossRiskViolations);
      }
    } catch (err) {
      checks.push({ name: '前台商品与价格全量体检', status: 'FAIL', detail: `接口拉取失败：${err.message}` });
      issues.push(`前台接口异常：${err.message}`);
    }

    const hasFail = checks.some((c) => c.status === 'FAIL');
    const hasWarn = checks.some((c) => c.status === 'WARN');
    const overall = hasFail ? 'FAIL' : hasWarn ? 'WARN' : 'PASS';

    const summary = {
      checkedAt: new Date().toISOString(),
      target,
      overall,
      catalogStats,
      checks,
      issues
    };

    if (opts.report) {
      const reportPath = path.resolve(process.cwd(), opts.report);
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      fs.writeFileSync(reportPath, buildMarkdownReport(summary), 'utf8');
    }

    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`\n========== 分站上线全自动红绿灯体检报告 ==========`);
      console.log(`站点：${target.origin}`);
      console.log(`时间：${summary.checkedAt}\n`);
      for (const c of checks) {
        const badge = c.status === 'PASS' ? '🟢 PASS' : c.status === 'WARN' ? '🟡 WARN' : '🔴 FAIL';
        console.log(`${badge} | ${c.name} — ${c.detail}`);
      }
      if (issues.length > 0) {
        console.log('\n发现的问题：');
        for (const msg of issues) console.log(`  - ${msg}`);
      }
      const overallText =
        overall === 'PASS'
          ? '🟢 本次检查项均通过。'
          : overall === 'WARN'
            ? '🟡 仍有未核实项目，请复核后再上线。'
            : '🔴 存在未通过项，请按上方提示修复后复测。';
      console.log(`\n最终结论：${overallText}`);
      if (opts.report) console.log(`报告已写入：${path.resolve(process.cwd(), opts.report)}`);
    }

    process.exit(hasFail ? 1 : hasWarn ? 2 : 0);
  } catch (err) {
    console.error(`❌ 体检执行失败: ${err.message}`);
    process.exit(1);
  }
}

main();
