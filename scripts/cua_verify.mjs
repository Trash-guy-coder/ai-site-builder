import { requireOk as check } from './cua_preflight.mjs';
import { pricing, validatePlan } from './cua_pricing.mjs';

export function writable(plan, now = Date.now()) {
  validatePlan(plan);
  if (plan.meta.marginProfile === 'balanced' && plan.meta.markupMode === 'amount') {
    check(plan.meta.referenceDate && plan.meta.basisCounts, '请使用 V2.1 重新生成人民的 AI 参考计划');
  }
  const age = now - Date.parse(plan.meta.generatedAt);
  check(
    plan.meta.offlinePreset === false &&
      plan.meta.source === 'https://www.renmindeai.com' &&
      age >= 0 &&
      age < 86400000,
    '请在 24 小时内从默认公开目录生成实时计划再写入'
  );
}

// Reopen the backend after the batch. No blind submission retries after an ambiguous save.
export async function verifyPrices(page, plan, record) {
  const pending = new Set(plan.products.filter((p) => p.specs.some((s) => !s.skipped)).map((p) => p.id));
  await pricing(page, plan, 'verify', (id, status) => {
    if (typeof id !== 'number') return;
    check(pending.delete(id) && status === 'unchanged', '复核遇到重复或不一致的商品 ' + id);
    record(id, 'persisted');
  });
  check(pending.size === 0, '复核缺少商品 ' + [...pending].join(','));
}
