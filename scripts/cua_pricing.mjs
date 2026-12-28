import {
  requireOk as check,
  inputs,
  buttons,
  button,
  has,
  unique,
  checked,
  numeric,
  fill,
  matches
} from './cua_preflight.mjs';

export const productsPath = '/user/business/masterProducts';
export const key = (id, name) =>
  id +
  '::' +
  String(name || '默认规格')
    .replace(/^类型[：:]\s*/, '')
    .trim();
export function validateFour(values, mode) {
  check(Array.isArray(values) && values.length === 4, '四档必须全部填写');
  const nums = values.map((v) => {
    const str = String(v);
    check(/^\d+(?:\.\d{1,2})?%?$/.test(str) && str.endsWith('%') === (mode === 'percent'), '加价格式不符');
    return parseFloat(str);
  });
  check(
    nums.every((n, i) => Number.isFinite(n) && n > 0 && (!i || n <= nums[i - 1])),
    '加价必须为正数且不得倒挂'
  );
  if (mode === 'percent') check(nums[3] >= 5, '百分比低于底线');
}
// Null is an intentional inheritance marker, never a missing price.
export function effectiveRules(rules, defaults) {
  check(Array.isArray(rules) && rules.length === 4, '后台规则需四个档位');
  return Array.from({ length: 4 }, (_, i) => {
    const v = rules[i];
    if (i > 0 && v === null) return defaults[i];
    check(
      typeof v === 'string' &&
        /^\d+(?:\.\d{1,2})?%?$/.test(v) &&
        parseFloat(v) > 0 &&
        parseFloat(v) < 9999 &&
        (!v.endsWith('%') || parseFloat(v) >= 5),
      '后台加价格式异常'
    );
    return v;
  });
}

function validateMixed(s, defaults) {
  const expected = effectiveRules(s.rules, defaults);
  check(
    Array.isArray(s.applyValues) &&
      s.applyValues.length === 4 &&
      expected.every((v, i) => v === s.applyValues[i]),
    '继承或加价与计划不一致'
  );
  const byUnit = [true, false];
  for (const pct of byUnit) {
    const values = expected.filter((v) => v.endsWith('%') === pct).map(parseFloat);
    check(
      values.every((v, i) => !i || values[i - 1] >= v),
      '同单位加价倒挂'
    );
  }
}
export function validatePlan(plan) {
  const mode = plan.meta.markupMode;
  check(['amount', 'percent', 'mixed'].includes(mode), '无效加价方式');
  validateFour(plan.meta.globalDefaultMarkup, mode === 'mixed' ? 'percent' : mode);
  if (mode === 'mixed')
    check(
      plan.meta.marginProfile === 'balanced' && plan.meta.globalDefaultMarkup.join('/') === '10%/10%/7%/5%',
      '全局规则与标准档不一致'
    );
  check(
    plan.tierNames.length === 3 &&
      new Set(plan.tierNames).size === 3 &&
      plan.tierNames.every((n) => n.trim()),
    '会员档位无效'
  );
  const ids = new Set(),
    specs = new Set();
  let count = 0;
  for (const p of plan.products) {
    check(
      Number.isSafeInteger(p.id) && p.id > 0 && !ids.has(p.id) && p.categoryName?.trim() && p.specs.length,
      '商品缺失或 ID 重复'
    );
    ids.add(p.id);
    for (const s of p.specs) {
      const k = key(p.id, s.specName);
      check(
        s.specName?.trim() && !specs.has(k) && typeof s.skipped === 'boolean',
        '规格名称重复或状态缺失 ' + p.id
      );
      specs.add(k);
      if (s.skipped) continue;
      if (mode === 'mixed') {
        validateMixed(s, plan.meta.globalDefaultMarkup);
        count++;
        continue;
      }
      validateFour(s.applyValues, mode);
      validateFour(s.markupAmounts, 'amount');
      validateFour(
        s.markupPercents.map((n) => n + '%'),
        'percent'
      );
      const values = mode === 'amount' ? s.markupAmounts : s.markupPercents.map((n) => n + '%');
      check(
        values.every((v, i) => numeric(v, s.applyValues[i])),
        '计划与加价不一致 ' + p.id
      );
      count++;
    }
  }
  check(
    count &&
      plan.stats.pricedSpecs === count &&
      plan.stats.totalProducts === ids.size &&
      plan.stats.totalSpecs === specs.size,
    '计划统计与商品明细不一致'
  );
}
function category(s, name) {
  const list = buttons(s).filter(
    (r) =>
      r.name === name || (r.name?.startsWith(name + ' ') && /^\d+$/.test(r.name.slice(name.length).trim()))
  );
  check(list.length < 2, '存在同名分类 ' + name);
  return list[0];
}
async function switchTo(page, p) {
  let s = await page.read();
  if (!category(s, p.categoryName) && p.parentCategoryName) {
    await page.click(button(s, '展开' + p.parentCategoryName));
    s = await page.wait((t) => category(t, p.categoryName), '展开分类');
  }
  const cat = category(s, p.categoryName);
  check(cat, '未找到分类 ' + p.categoryName);
  await page.click(cat);
}
function ids(s) {
  return Array.from(s.outline.matchAll(/\bID\s*[:：]?\s*(\d+)\b/gi), (m) => Number(m[1]));
}
async function openProduct(page, p) {
  let s = await page.read();
  const find = (st) => ids(st).includes(p.id) && has(st, '规格定价');
  if (!find(s)) {
    const search = inputs(s).filter((r) => r.name?.includes('搜索商品名称或ID'));
    if (search.length === 1 && has(s, '搜索商品')) {
      await page.type(search[0], p.id);
      await page.click(button(s, '搜索商品'));
    }
    s = await page.wait(find, '等待商品 ' + p.id);
  }
  // Scope the click to a proven row. A visible ID elsewhere never authorizes the first button.
  if (ids(s).length !== 1 || buttons(s).filter((r) => r.name === '规格定价').length !== 1) {
    const rows = s.content_refs.filter((r) => ['row', 'layouttablerow'].includes(r.role));
    const groups = s.outline.split(/^\s*- (?:row|layouttablerow)\b/m).slice(1);
    const candidates = groups.flatMap((outline, i) => (ids({ outline }).includes(p.id) ? [i] : []));
    check(groups.length === rows.length && candidates.length === 1, '无法确定唯一商品行 ' + p.id);
    s = await page.read(rows[candidates[0]].ref);
  }
  check(ids(s).length === 1 && ids(s)[0] === p.id, '商品 ID 不匹配 ' + p.id);
  await page.click(button(s, '规格定价'));
  return page.wait(
    (t) => has(t, '保存') && inputs(t).some((r) => r.name?.endsWith('游客加价')),
    '规格定价 ' + p.id
  );
}
function specFields(s, p, tiers, mixed) {
  const fields = [],
    allowed = new Set();
  for (const spec of p.specs) {
    const name = spec.specName.replace(/^类型[：:]\s*/, '');
    const labels = [name + '游客加价', ...tiers.map((t) => name + ' ' + t + '加价')];
    for (const [i, label] of labels.entries()) {
      allowed.add(label);
      if (!spec.skipped)
        fields.push([
          unique(
            inputs(s).filter((r) => r.name === label),
            label
          ),
          mixed && spec.rules[i] === null ? '' : spec.applyValues[i],
          mixed && spec.rules[i] === null ? (v) => v == null || v === '' : numeric
        ]);
    }
  }
  check(
    !inputs(s).some((r) => r.name?.endsWith('加价') && !allowed.has(r.name)),
    '存在计划外规格，请更新目录 ' + p.id
  );
  return fields;
}
const globalLabel = '例如 10% 或 2';
// Some global price dialogs expose the icon font before the accessible name.
function normalizeDialog(s) {
  if (!inputs(s).some((r) => r.name === globalLabel)) return s;
  return {
    ...s,
    refs: s.refs.map((r) => {
      if (!['link', 'button'].includes(r.role)) return r;
      const name = r.name?.replace(/^[\uf0c7\s]+(?=保存$)|^[\uf00d\s]+(?=取消$)/u, '');
      return name === r.name ? r : { ...r, name };
    })
  };
}
function globalFields(s, values) {
  const refs = inputs(s).filter((r) => r.name === globalLabel);
  check(refs.length === 4 && refs.every((r) => r.visibility === 'in_viewport'), '全局四档需同屏可见');
  // semantic_v2 ranks the focused control first; its outline retains display order.
  const lines = s.outline.split('\n').filter((l) => l.includes('textbox "' + globalLabel + '"'));
  check(lines.length === 4, '无法确认全局四档顺序');
  const rest = refs.filter((r) => !r.states?.focused);
  return lines.map((l, i) => {
    const r = l.includes('focused=true') ? refs.find((x) => x.states?.focused) : rest.shift();
    const shown = l.match(/":\s*([0-9.]+%?)/)?.[1] ?? '';
    check(r && String(r.value ?? '') === shown, '无法核对全局四档位置');
    return [r, values[i], numeric];
  });
}
async function close(page, s, save) {
  s = normalizeDialog(s);
  const name = save ? '保存' : ['取消', '关闭', 'Close'].find((n) => has(s, n));
  check(name, '请关闭弹窗后重试');
  await page.click(button(s, name));
  await page.wait(
    (t) => !has(t, '保存') && !inputs(t).some((r) => r.name === globalLabel || r.name?.endsWith('游客加价')),
    '弹窗关闭'
  );
}
async function dialog(page, open, fields, mode) {
  let s = await open(),
    pairs = fields(s);
  const changes = pairs.filter(([r, v, eq]) => !eq(r.value, v));
  if (!changes.length || mode !== 'apply') {
    await close(page, s, false);
    check(mode !== 'verify' || !changes.length, '回读不一致');
    return changes.length ? 'pending' : 'unchanged';
  }
  await fill(page, pairs);
  s = await page.read();
  check(matches(fields(s)), '提交前四档核对失败，未保存');
  await close(page, s, true);
  // Reopen independently, including when the backend silently rejected the save.
  for (let n = 0; n < 2; n++) {
    s = await open();
    const ok = matches(fields(s));
    await close(page, s, false);
    if (ok) return 'verified';
  }
  throw new Error('保存后回读不一致，请核对后重跑');
}
async function hideTests(page, mode) {
  const cat = category(await page.read(), '测试');
  if (!cat) return 'not-listed';
  const n = Number(cat.name.split(' ').at(-1));
  if (n === 0) return 'empty';
  check(Number.isInteger(n) && n > 0, '测试分类数量不明');
  await page.click(cat);
  const switches = (s) => s.refs.filter((r) => r.role === 'switch');
  const ready = (s) =>
    switches(s).length === n && ids(s).length === n && /测试商品|测试专拍|测试分类/.test(s.outline);
  let s = await page.wait(ready, '测试列表');
  // Require each row to identify itself, never toggle a previous category while it is loading.
  const rows = s.outline
    .split(/^\s*- (?:row|layouttablerow)\b/m)
    .filter((outline) => ids({ outline }).length);
  check(
    rows.length === n && rows.every((l) => /测试/.test(l) && l.includes('switch')),
    '无法确认每一行均为测试商品'
  );
  let remaining = switches(s).filter(checked).length;
  if (remaining && mode !== 'apply') {
    check(mode !== 'verify', '仍有测试商品');
    return 'pending';
  }
  while (remaining) {
    await page.click(switches(s).find(checked));
    s = await page.wait((t) => ready(t) && switches(t).filter(checked).length === remaining - 1, '关闭测试');
    remaining--;
  }
  return 'off';
}

export async function pricing(page, plan, mode, record = () => {}) {
  validatePlan(plan);
  const start = () => page.go(productsPath, (s) => has(s, '默认加价设置'));
  await start();
  const openGlobal = async () => {
    const visible = (t) =>
      has(normalizeDialog(t), '保存') && inputs(t).filter((r) => r.name === globalLabel).length === 4;
    for (let attempt = 0; attempt < 2; attempt++) {
      const state = await page.read();
      if (attempt && visible(state)) return state;
      check(
        !has(normalizeDialog(state), '保存') && !inputs(state).some((r) => r.name === globalLabel),
        '已有弹窗，停止操作'
      );
      await page.click(button(state, '默认加价设置'));
      try {
        return await page.wait(visible, '全局加价', attempt ? 7000 : 2500);
      } catch (e) {
        if (attempt || !e.message.startsWith('等待超时')) throw e;
        // A newly created window can accept a click before the page is interactive.
        // Re-check the same tab before retrying this read-only opener, never a save.
      }
    }
  };
  record(
    'global',
    await dialog(page, openGlobal, (s) => globalFields(s, plan.meta.globalDefaultMarkup), mode)
  );
  record('test', await hideTests(page, mode));
  const groups = new Map();
  for (const p of plan.products) {
    if (!p.specs.some((s) => !s.skipped)) continue;
    const k = JSON.stringify([p.parentCategoryName, p.categoryName]);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  for (const group of groups.values()) {
    await switchTo(page, group[0]);
    for (const p of group) {
      try {
        const result = await dialog(
          page,
          () => openProduct(page, p),
          (s) => specFields(s, p, plan.tierNames, plan.meta.markupMode === 'mixed'),
          mode
        );
        record(p.id, result);
      } catch (e) {
        throw new Error('商品 ' + p.id + ' 未完成：' + e.message);
      }
    }
  }
}
