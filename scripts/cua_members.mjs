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
import { richText, textField } from './cua_store.mjs';

export async function members(page, cfg, mode) {
  const start = () => page.go('/user/businessMemberLevel/index', (s) => has(s, '保存等级配置'));
  const { tiers, upgradeMode } = cfg.memberLevels;
  check(
    tiers.length === 3 && tiers[1].grantDistribution === false && tiers[2].grantDistribution === true,
    '会员权限配置需核对'
  );
  const names = (s) => tiers.map((t, i) => [textField(s, ['本站第' + (i + 1) + '档等级名称']), t.name]);
  const prices = (s) =>
    tiers.slice(1).map((t) => [
      unique(
        inputs(s).filter((r) => r.name === t.name + '本站升级价格'),
        t.name
      ),
      t.upgradePrice,
      numeric
    ]);
  const select = (s) =>
    unique(
      s.refs.filter((r) => r.role === 'combobox' && r.name?.includes('等级升级收费方式')),
      '升级方式'
    );
  async function grants(s, apply) {
    for (const [i, tier] of tiers.slice(1).entries()) {
      const items = s.refs.filter((r) => r.role === 'checkbox' && r.name?.includes('购买后赠送顶级分销权限'));
      check(
        items.length === 2 && items.every((r) => r.visibility === 'in_viewport'),
        '两档分销权限需同屏可见'
      );
      const named = items.filter((r) => r.name.includes(tier.name));
      const lines = s.outline
        .split('\n')
        .filter((l) => l.includes('checkbox') && l.includes('购买后赠送顶级分销权限'));
      check(
        named.length === 1 || (lines.length === 2 && items[0].name === items[1].name),
        '无法确认分销权限档位'
      );
      const focused = lines.findIndex((l) => l.includes('focused=true'));
      const item = named[0] ?? items[focused === 1 ? 1 - i : i];
      if (checked(item) !== tier.grantDistribution) {
        check(apply, '分销权限不一致');
        await page.click(item);
        s = await page.read();
      }
    }
  }
  async function benefits(apply) {
    for (const [i, t] of tiers.entries()) {
      const s = await page.read();
      const edit = buttons(s).filter((b) => b.name === '编辑权益');
      check(edit.length === 3 && edit.every((r) => r.visibility === 'in_viewport'), '三档编辑权益需同屏可见');
      const lines = s.outline.split('\n').filter((l) => l.includes('button "编辑权益"'));
      const focused = lines.findIndex((l) => l.includes('focused=true'));
      if (focused > 0) edit.splice(focused, 0, edit.shift());
      await page.click(edit[i]);
      const modal = await page.wait((t) => has(t, '保存权益'), '编辑权益');
      const dirty = await richText(page, modal, t.benefitsHtml, apply);
      const next = await page.read();
      const label = dirty ? '保存权益' : ['取消', '关闭', 'Close'].find((n) => has(next, n));
      check(label, '无法安全关闭权益弹窗');
      await page.click(button(next, label));
      await page.wait((t) => !has(t, '保存权益'), '权益弹窗关闭');
    }
  }
  let s = await start();
  if (mode === 'preview') return matches(names(s)) ? 'names-matched' : 'pending';
  if (mode === 'apply') {
    if (select(s).value !== upgradeMode) await page.select(select(s), upgradeMode);
    await fill(page, names(await page.read()));
    s = await page.wait((t) => matches(names(t)), '会员名称');
    await fill(page, prices(s));
    await grants(await page.read(), true);
    await benefits(true);
    s = await page.read();
    check(select(s).value === upgradeMode && matches([...names(s), ...prices(s)]), '会员提交前回读失败');
    await grants(s, false);
    await page.click(button(s, '保存等级配置'));
    await page.wait((t) => /保存成功|设置成功|操作成功/.test(t.outline), '等级保存提示');
    s = await start();
  }
  check(select(s).value === upgradeMode && matches([...names(s), ...prices(s)]), '等级持久化复核失败');
  await grants(s, false);
  await benefits(false);
  return 'verified';
}
