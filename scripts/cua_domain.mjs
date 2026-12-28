import { requireOk as check, inputs, button, has, unique, fill, matches, checked } from './cua_preflight.mjs';
import { textField } from './cua_store.mjs';
export function domainName(host) {
  check(
    typeof host === 'string' &&
      host.length <= 253 &&
      /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/.test(host),
    '域名格式无效'
  );
  return host;
}
export async function domain(page, cfg, mode) {
  const host = domainName(cfg.meta.wwwDomain);
  check(host === 'www.' + domainName(cfg.meta.apexDomain), '只允许绑定 www 子域');
  const list = () => page.go('/user/business/domain', (t) => /添加域名|域名列表/.test(t.outline));
  let s = await list();
  const exists = (t) => t.outline.split(/[^a-zA-Z0-9.-]+/).includes(host);
  if (exists(s)) {
    if (mode === 'verify') {
      const rows = s.outline.split(/^\s*- (?:row|layouttablerow)\b/m).filter((l) => exists({ outline: l }));
      check(
        rows.length === 1 &&
          /CNAME 正确/.test(rows[0]) &&
          /自动续期/.test(rows[0]) &&
          /正常/.test(rows[0]) &&
          !/不正常|异常|已关闭|未开启/.test(rows[0]),
        '请打开域名详情核对 CNAME、证书和续期'
      );
    }
    return 'listed';
  }
  if (mode === 'preview') return 'pending';
  check(mode === 'apply', '未找到已绑定域名');
  s = await page.go('/user/business/domainAdd', (s) => has(s, '提交域名'));
  check(/CNAME\s*接入/.test(s.outline), '未确认 CNAME 接入');
  const box = textField(s, ['绑定域名']);
  check(!box.value || box.value === host, '已有其他域名，停止');
  await page.type(box, host);
  s = await page.read();
  check(textField(s, ['绑定域名']).value === host, '域名回读不一致');
  page.path = null;
  await page.click(button(s, '提交域名'));
  s = await page.wait((t) => exists(t) && /CNAME/.test(t.outline), '绑定回读');
  if (has(s, '获取') && s.outline.includes('待生成')) {
    await page.click(button(s, '获取'));
    s = await page.wait((t) => exists(t) && !t.outline.includes('待生成'), '生成 CNAME');
  }
  const candidates = [
    ...new Set(
      (s.outline.match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}\b/gi) || []).filter(
        (n) => n !== host && n !== new URL(page.origin).hostname
      )
    )
  ];
  if (candidates.length === 1) console.log('请核对详情页 CNAME 候选目标', candidates[0]);
  check(exists(await list()), '绑定未出现在列表，勿重复提交');
  return 'listed';
}

// Only submit a new record on the exact registrar page. Never delete or overwrite records.
export async function dns(page, cfg, mode, action, target) {
  const apex = domainName(cfg.meta.apexDomain);
  const path = '/application/advanced-dns-application/manage/' + apex;
  check(
    page.origin === 'https://www.spaceship.com' && cfg.meta.wwwDomain === 'www.' + apex,
    '注册商或域名不匹配'
  );
  const tab = { cname: 'DNS Records', redirect: 'URL Redirect', dnssec: 'DNSSEC' }[action];
  check(tab, '请选择 cname、redirect 或 dnssec');
  const start = async () => {
    const s = await page.go(path, (t) => t.refs.some((r) => r.name === tab));
    await page.click(
      unique(
        s.refs.filter((r) => r.name === tab && ['button', 'link', 'tab'].includes(r.role)),
        tab
      )
    );
    return page.wait(
      (t) =>
        action === 'dnssec'
          ? t.refs.some((r) => r.role === 'switch' && r.name?.includes(tab))
          : action === 'cname'
            ? has(t, 'Add Record') || has(t, 'Add record')
            : /Redirect to|301|302/.test(t.outline),
      tab
    );
  };
  let s = await start();
  if (action === 'dnssec') {
    const toggle = (t) =>
      unique(
        t.refs.filter((r) => r.role === 'switch' && r.name?.includes(tab)),
        tab
      );
    if (checked(toggle(s))) return 'unchanged';
    if (mode === 'preview') return 'pending';
    check(mode === 'apply', 'DNSSEC 未开启');
    await page.click(toggle(s));
    await page.wait((t) => checked(toggle(t)), tab);
    check(checked(toggle(await start())), 'DNSSEC 回读不一致');
    return 'verified';
  }
  const cname = action === 'cname';
  const dest = cname ? domainName(target) : 'https://www.' + apex;
  const rows = (t) => t.outline.split(/^\s*- (?:row|layouttablerow)\b/m).slice(1);
  const sources = (t) =>
    rows(t).filter((l) => (cname ? /"www"/.test(l) : l.includes('"@"') || l.includes('"' + apex + '"')));
  const correct = (t) =>
    sources(t).some((l) => l.includes('"' + dest + '"') && (cname ? /\bCNAME\b/ : /\b301\b/).test(l));
  if (correct(s)) return 'unchanged';
  if (mode === 'preview') return 'pending';
  check(mode === 'apply' && !sources(s).length, '记录缺失或冲突，请在注册商页面复核');
  if (cname) {
    await page.click(button(s, has(s, 'Add Record') ? 'Add Record' : 'Add record'));
    s = await page.wait((t) => has(t, 'Save') && inputs(t).length >= 2, '新增解析记录');
  }
  const combo = (t) =>
    unique(
      t.refs.filter((r) => r.role === 'combobox' && /type/i.test(r.name)),
      tab
    );
  const desired = cname ? 'CNAME' : '301 (Permanent)';
  if (combo(s).value !== desired) await page.select(combo(s), desired);
  const pairs = (t) => [
    [textField(t, ['Host', 'Source']), cname ? 'www' : '@'],
    [textField(t, cname ? ['Value', 'Target'] : ['Redirect to']), dest]
  ];
  s = await page.read();
  check(
    pairs(s).every(([r, v]) => !r.value || r.value === v),
    '表单存在其他记录，停止'
  );
  await fill(page, pairs(s));
  s = await page.read();
  check(matches(pairs(s)) && combo(s).value === desired, '域名记录提交前核对失败');
  await page.click(button(s, 'Save'));
  await page.wait(correct, 'DNS 保存确认');
  check(correct(await start()), 'DNS 记录回读不一致');
  return 'verified';
}
