#!/usr/bin/env node
/**
 * check_domains.mjs
 * 零依赖（Node.js 18+）通过 IANA 公共 RDAP 实时批量查询域名注册状态，
 * 输出可用性表格、常见价格区间参考、Spaceship 中文站（https://www.spaceship.com/zh/）购域入口与零付费避坑提醒。
 */

import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';

const SPACESHIP_ZH_URL = 'https://www.spaceship.com/zh/';

const FALLBACK_RDAP_BASES = {
  com: 'https://rdap.verisign.com/com/v1/',
  net: 'https://rdap.verisign.com/net/v1/',
  cc: 'https://tld-rdap.verisign.com/cc/v1/',
  xyz: 'https://rdap.centralnic.com/xyz/',
  org: 'https://rdap.publicinterestregistry.org/rdap/',
  ai: 'https://rdap.identitydigital.services/rdap/',
  io: 'https://rdap.identitydigital.services/rdap/',
  me: 'https://rdap.identitydigital.services/rdap/',
  co: 'https://rdap.registry.co/rdap/',
  top: 'https://rdap.zdnsgtld.com/top/',
  site: 'https://rdap.centralnic.com/site/',
  shop: 'https://rdap.gmoregistry.net/rdap/',
  store: 'https://rdap.centralnic.com/store/'
};

const TLD_PRICE_HINTS = {
  com: { firstYear: '约 $9~$11', renew: '约 $10~$12/年', note: '首选，通用信任度最高' },
  cc: { firstYear: '约 $5~$9', renew: '约 $8~$11/年', note: '简短性价比高，常用备选' },
  xyz: { firstYear: '约 $2~$3', renew: '约 $12~$14/年', note: '首年极便宜，留意次年续费价' },
  org: { firstYear: '约 $7~$11', renew: '约 $10~$12/年', note: '稳重通用，续费平稳' },
  ai: { firstYear: '约 $130~$160（2年起注）', renew: '约 $140+/2年', note: '⚠️ 2年起注且偏贵，新手慎选' },
  net: { firstYear: '约 $10~$12', renew: '约 $11~$13/年', note: '传统后缀，稳健备选' }
};

function printHelp() {
  console.log(`
AI 会员分站域名 RDAP 实时查选工具（零依赖 Node.js 18+）

用法:
  node scripts/check_domains.mjs <关键词1> [关键词2 ...] [选项]

选项:
  --tlds <后缀列表>   逗号分隔后缀（默认：com,cc,xyz,org,ai）
  --json              以 JSON 格式输出结果
  --help, -h          显示帮助信息

示例:
  node scripts/check_domains.mjs xingchen myai
  node scripts/check_domains.mjs xingchenai --tlds com,cc,org
`.trim());
}

function parseArgs(argv) {
  const opts = {
    keywords: [],
    tlds: ['com', 'cc', 'xyz', 'org', 'ai'],
    json: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--tlds') {
      const val = argv[++i] ?? '';
      opts.tlds = val
        .split(',')
        .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean);
    } else if (arg.startsWith('--tlds=')) {
      const val = arg.slice('--tlds='.length);
      opts.tlds = val
        .split(',')
        .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean);
    } else if (arg.startsWith('-')) {
      throw new Error(`未知参数: ${arg}（使用 --help 查看用法）`);
    } else {
      opts.keywords.push(arg);
    }
  }
  return opts;
}

function sanitizeLabel(raw) {
  let s = String(raw).trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  return s;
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

function requestViaHttpProxy(targetUrl, proxyUrl, options = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const target = new URL(targetUrl);
    const proxy = new URL(proxyUrl);
    const headers = { ...(options.headers || {}) };
    const auth = proxy.username
      ? `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}`
      : null;

    if (target.protocol === 'https:') {
      const connectReq = http.request({
        host: proxy.hostname,
        port: Number(proxy.port) || 80,
        method: 'CONNECT',
        path: `${target.hostname}:${Number(target.port) || 443}`,
        headers: auth ? { 'Proxy-Authorization': auth } : {}
      });
      connectReq.setTimeout(timeoutMs, () => {
        connectReq.destroy(new Error('proxy connect timeout'));
      });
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
          (resp) => {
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
          }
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
        (resp) => {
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
        }
      );
      req.setTimeout(timeoutMs, () => req.destroy(new Error('request timeout')));
      req.on('error', reject);
      req.end();
    }
  });
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const headers = {
    Accept: 'application/rdap+json, application/json',
    'User-Agent': 'ai-site-builder/1.0'
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, headers });
  } catch (err) {
    const proxyUrl = detectHttpProxyUrl();
    if (proxyUrl) {
      return await requestViaHttpProxy(url, proxyUrl, { headers }, timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function loadRdapMap() {
  const map = { ...FALLBACK_RDAP_BASES };
  try {
    const res = await fetchJsonWithTimeout('https://data.iana.org/rdap/dns.json', 6000);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.services)) {
        for (const [tlds, urls] of data.services) {
          if (!Array.isArray(tlds) || !Array.isArray(urls) || !urls[0]) continue;
          for (const t of tlds) {
            map[String(t).toLowerCase()] = urls[0];
          }
        }
      }
    }
  } catch {
    // 离线或超时时静默使用内置 FALLBACK_RDAP_BASES
  }
  return map;
}

async function checkSingleDomain(domain, rdapMap) {
  const tld = domain.split('.').pop().toLowerCase();
  const base = rdapMap[tld];
  const candidates = [];
  if (base) {
    candidates.push(`${base.replace(/\/+$/, '')}/domain/${encodeURIComponent(domain)}`);
  }
  candidates.push(`https://rdap.org/domain/${encodeURIComponent(domain)}`);

  let lastErr = '';
  for (const url of candidates) {
    try {
      const res = await fetchJsonWithTimeout(url, 8000);
      if (res.status === 404) {
        return {
          domain,
          tld,
          status: 'available',
          statusLabel: '🟢 可能未注册',
          httpStatus: 404,
          spaceshipUrl: SPACESHIP_ZH_URL,
          priceHint: TLD_PRICE_HINTS[tld] || { firstYear: '以 Spaceship 实时为准', renew: '-', note: '-' }
        };
      }
      if (res.status === 200) {
        return {
          domain,
          tld,
          status: 'registered',
          statusLabel: '🔴 已被注册',
          httpStatus: 200,
          spaceshipUrl: SPACESHIP_ZH_URL,
          priceHint: TLD_PRICE_HINTS[tld] || { firstYear: '以 Spaceship 实时为准', renew: '-', note: '-' }
        };
      }
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err.name === 'AbortError' ? '查询超时' : err.message;
    }
  }

  return {
    domain,
    tld,
    status: 'unknown',
    statusLabel: `🟡 待确认(${lastErr || '限流'})`,
    httpStatus: null,
    spaceshipUrl: SPACESHIP_ZH_URL,
    priceHint: TLD_PRICE_HINTS[tld] || { firstYear: '以 Spaceship 实时为准', renew: '-', note: '-' }
  };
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

async function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help || opts.keywords.length === 0) {
      printHelp();
      process.exit(opts.help ? 0 : 1);
    }

    const domainSet = new Set();
    for (const raw of opts.keywords) {
      const cleaned = sanitizeLabel(raw);
      if (!cleaned) continue;
      if (cleaned.includes('.')) {
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(cleaned)) {
          domainSet.add(cleaned);
        }
      } else {
        const label = cleaned.replace(/[^a-z0-9-]/g, '');
        if (!label) continue;
        for (const tld of opts.tlds) {
          domainSet.add(`${label}.${tld}`);
        }
      }
    }

    const domains = Array.from(domainSet);
    if (domains.length === 0) {
      throw new Error('未解析出合法的英文/数字域名关键词，请输入字母或拼音（如 xingchenai）');
    }

    const rdapMap = await loadRdapMap();
    const results = await runPool(domains, 5, (d) => checkSingleDomain(d, rdapMap));

    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            checkedAt: new Date().toISOString(),
            recommendedRegistrarUrl: SPACESHIP_ZH_URL,
            count: results.length,
            results
          },
          null,
          2
        )
      );
      return;
    }

    console.log('\n域名 RDAP 实时查询结果：\n');
    console.log('| 域名 | 状态 | 常见首年参考 | 续费参考 | 建议说明 |');
    console.log('| --- | --- | --- | --- | --- |');
    for (const r of results) {
      console.log(
        `| ${r.domain} | ${r.statusLabel} | ${r.priceHint.firstYear} | ${r.priceHint.renew} | ${r.priceHint.note} |`
      );
    }

    const available = results.filter((r) => r.status === 'available');
    console.log(`\n推荐购域入口（Spaceship 中文站，支持支付宝）：${SPACESHIP_ZH_URL}`);
    console.log('打开上方中文站首页，在搜索框输入以下可用域名核价下单（仅加裸域名，不勾任何付费增值项）：');
    if (available.length > 0) {
      for (const r of available.slice(0, 8)) {
        console.log(`- ${r.domain} → 前往 ${r.spaceshipUrl} 搜索购买`);
      }
    } else {
      console.log('- 当前关键词对应后缀已被注册完，请换一组短词或加上 ai / hub / shop / pro 后重试。');
    }

    console.log(`
零付费买域与合规填表避坑提醒：
1. 优先选 .com 或 .cc；.ai 通常需 2 年起注且单价较高，新手非必需慎选。
2. RDAP 显示「可能未注册」不代表一定不是溢价域名（Premium），最终以 Spaceship 中文站（${SPACESHIP_ZH_URL}）实时价格为准。
3. 结账时只买裸域名本身！严禁勾选任何付费邮箱、付费防护、付费 SSL 或付费建站套餐。
4. 注册人/账单地址怎么填最稳：国家选 China 并填写自己真实的国内地址拼音（与支付宝付款地区一致，防风控锁号且防 ICANN 抽查停域）；Spaceship 永久免费开启 WHOIS 隐私保护（Private），不会公开泄露个人信息；可直接把中文地址发给 AI 帮你转成规范英文拼音格式复制粘贴。
5. 买完后分站后台仅绑定 www.<你的域名>，裸域通过 Spaceship 免费 FreeSSL 做 301 跳转。`);
  } catch (err) {
    console.error(`❌ 执行失败: ${err.message}`);
    process.exit(1);
  }
}

main();
