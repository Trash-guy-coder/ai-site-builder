import { requireOk as check, inputs, button, has, unique, checked, fill, matches } from './cua_preflight.mjs';

export const storePath = '/user/business/index';
export function textField(s, labels) {
  return unique(
    inputs(s).filter((r) => labels.some((l) => r.name?.includes(l))),
    labels[0]
  );
}
export async function switches(page, s, list, apply) {
  for (const [label, wanted] of list) {
    const get = (t) =>
      unique(
        t.refs.filter((r) => ['switch', 'checkbox'].includes(r.role) && r.name?.includes(label)),
        label
      );
    if (checked(get(s)) !== wanted) {
      check(apply, '开关状态不一致 ' + label);
      await page.click(get(s));
      s = await page.wait((t) => checked(get(t)) === wanted, label);
    }
  }
  return s;
}
export async function richText(page, s, html, apply) {
  check(
    !/<(?:script|iframe|object|embed|svg|form)\b|\bon\w+\s*=|javascript:/i.test(html),
    '公告或权益含不支持的内容'
  );
  const editors = (t) => inputs(t).filter((r) => /HTML|源码|源代码/i.test(r.name || ''));
  let toggled = false;
  if (!editors(s).length) {
    await page.click(button(s, 'HTML'));
    toggled = true;
    s = await page.wait((t) => editors(t).length === 1, 'HTML 源码输入区');
  }
  const normalized = (v) =>
    String(v ?? '')
      .replace(/<br\s*\/?>/gi, '<br>')
      .trim();
  const same = (t) => normalized(unique(editors(t), 'HTML').value) === normalized(html);
  const dirty = !same(s);
  if (dirty) {
    check(apply, '富文本与配置不一致');
    await page.type(unique(editors(s), 'HTML'), html);
    s = await page.wait(same, '富文本回读');
  }
  if (toggled) await page.click(button(s, 'HTML'));
  return dirty;
}
export async function store(page, cfg, mode) {
  const start = () => page.go(storePath, (s) => has(s, '保存设置'));
  const c = cfg.store;
  const fields = (s) => [
    [textField(s, ['店铺名称']), c.shopName],
    [textField(s, ['网站标题', '用于显示浏览器标题']), c.siteTitle],
    [textField(s, ['SEO 关键词', 'SEO关键词']), c.seoKeywords],
    [textField(s, ['SEO 描述', 'SEO描述', '分站首页的内容简介']), c.seoDescription],
    [textField(s, ['底部介绍']), c.footerIntro]
  ];
  const flags = [
    ['显示主站商品', c.switches.showMasterProducts],
    ['显示会员等级价格', c.switches.showMemberLevelPrices],
    ['显示在线客服', c.switches.showOnlineSupport]
  ];
  let s = await start();
  if (mode === 'preview') return matches(fields(s)) ? 'text-matched' : 'pending';
  if (mode === 'apply') {
    await fill(page, fields(s));
    s = await switches(page, await page.read(), flags, true);
    await richText(page, s, c.noticeHtml, true);
    s = await page.read();
    check(matches(fields(s)), '店铺文本未正确填入');
    await page.click(button(s, '保存设置'));
    await page.wait((t) => /保存成功|设置成功|操作成功/.test(t.outline), '店铺保存提示');
    s = await start();
  }
  check(matches(fields(s)), '刷新后店铺文本不一致');
  await switches(page, s, flags, false);
  await richText(page, s, c.noticeHtml, false);
  return 'verified';
}

export async function payment(page, mode) {
  const start = () => page.go('/user/business/payment', (s) => /已开启\s*\d+\s*\/\s*6/.test(s.outline));
  let s = await start();
  const items = (t) => t.refs.filter((r) => r.role === 'switch');
  check(
    items(s).length === 6 && items(s).every((r) => r.name) && new Set(items(s).map((r) => r.name)).size === 6,
    '无法确认六个支付开关'
  );
  if (mode === 'preview') return items(s).every(checked) ? 'unchanged' : 'pending';
  if (mode === 'apply') {
    await switches(
      page,
      s,
      items(s).map((r) => [r.name, true]),
      true
    );
    s = await start();
  }
  check(
    items(s).length === 6 && items(s).every(checked) && /已开启\s*6\s*\/\s*6/.test(s.outline),
    '支付开关回读不完整'
  );
  return 'verified';
}
