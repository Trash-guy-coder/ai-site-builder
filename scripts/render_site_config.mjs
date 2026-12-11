#!/usr/bin/env node
/**
 * render_site_config.mjs
 * 零依赖（Node.js 18+）生成 AI 会员分站全套文案配置与后台 F12 控制台一键填表脚本。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATE_PATH = path.resolve(__dirname, '..', 'templates', 'site-copy.json');

function printHelp() {
  console.log(`
AI 会员分站配置与控制台脚本生成工具（零依赖 Node.js 18+）

用法:
  node scripts/render_site_config.mjs [选项]

选项:
  --shop-name <名称>              店铺名称（默认：星光AI营业厅）
  --domain <域名>                 分站域名，可选（如 example-ai.com 或 www.example-ai.com）
  --contact <联系方式>            站长个人微信/QQ/TG，可选（自动追加进店铺公告）
  --keep-official-support <bool>  是否开启官方悬浮客服兜底（默认：true）
  --out-dir <目录>                输出目录（默认：./ai-site-output）
  --help, -h                      显示帮助信息

示例:
  node scripts/render_site_config.mjs --shop-name "星辰AI营业厅" --domain "xingchenai.com" --out-dir "./ai-site-output"
`.trim());
}

function parseArgs(argv) {
  const opts = {
    shopName: '',
    domain: '',
    contact: '',
    keepOfficialSupport: true,
    outDir: './ai-site-output',
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--shop-name') {
      opts.shopName = argv[++i] ?? '';
    } else if (arg.startsWith('--shop-name=')) {
      opts.shopName = arg.slice('--shop-name='.length);
    } else if (arg === '--domain') {
      opts.domain = argv[++i] ?? '';
    } else if (arg.startsWith('--domain=')) {
      opts.domain = arg.slice('--domain='.length);
    } else if (arg === '--contact') {
      opts.contact = argv[++i] ?? '';
    } else if (arg.startsWith('--contact=')) {
      opts.contact = arg.slice('--contact='.length);
    } else if (arg === '--keep-official-support') {
      const val = String(argv[++i] ?? 'true').toLowerCase();
      opts.keepOfficialSupport = !(val === 'false' || val === '0' || val === 'no');
    } else if (arg.startsWith('--keep-official-support=')) {
      const val = arg.slice('--keep-official-support='.length).toLowerCase();
      opts.keepOfficialSupport = !(val === 'false' || val === '0' || val === 'no');
    } else if (arg === '--no-official-support') {
      opts.keepOfficialSupport = false;
    } else if (arg === '--out-dir') {
      opts.outDir = argv[++i] ?? './ai-site-output';
    } else if (arg.startsWith('--out-dir=')) {
      opts.outDir = arg.slice('--out-dir='.length);
    } else {
      throw new Error(`未知参数: ${arg}（使用 --help 查看用法）`);
    }
  }
  return opts;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeDomain(raw) {
  if (!raw) return '';
  let d = String(raw).trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return d;
}

function replaceTokens(str, tokens) {
  let out = String(str);
  for (const [k, v] of Object.entries(tokens)) {
    out = out.split(`{{${k}}}`).join(v);
  }
  return out;
}

function buildCopyMarkdown(config) {
  const { store, memberLevels, meta } = config;
  const domainLine = meta.wwwDomain
    ? `- 绑定主域（仅绑 www）：\`${meta.wwwDomain}\`\n- 裸域 301 重定向：\`https://${meta.apexDomain}\` → \`https://${meta.wwwDomain}\``
    : '- 绑定主域：待买域后填写 `www.<你的域名>`';

  return `# ${store.shopName}｜分站开店成品文案与配置清单

> 生成时间：${meta.generatedAt}
> 后台入口：https://www.renmindeai.com/user/business/index

---

## 一、店铺基础设置（\`/user/business/index\`）

- **店铺名称**：\`${store.shopName}\`
- **网站标题**（${store.siteTitle.length}/255 字）：\`${store.siteTitle}\`
- **分站模板样式**：\`${store.templateStyle}\`（保持默认）
- **SEO 关键词**（${store.seoKeywords.length}/500 字）：\`${store.seoKeywords}\`
- **SEO 描述**（${store.seoDescription.length}/1000 字）：\`${store.seoDescription}\`
- **底部介绍**：\`${store.footerIntro}\`
- **底部备案号**：留空即可
- **底部 3 开关**：
  - 显示主站商品[全局]：${store.switches.showMasterProducts ? '✅ 开启' : '❌ 关闭'}
  - 显示会员等级价格：${store.switches.showMemberLevelPrices ? '✅ 开启' : '❌ 关闭'}
  - 显示在线客服：${store.switches.showOnlineSupport ? '✅ 开启（官方/上级客服兜底售后）' : '❌ 关闭'}

### 店铺公告（点击编辑器工具栏 \`HTML\` 按钮后粘贴）

\`\`\`html
${store.noticeHtml}
\`\`\`

---

## 二、分站会员等级配置（\`/user/businessMemberLevel/index\`）

- **升级收费方式**：\`${memberLevels.upgradeMode}\`

| 档位 | 等级名称 | 本站升级价格 | 购买后赠送顶级分销权限 |
| --- | --- | --- | --- |
${memberLevels.tiers
  .map(
    (t) =>
      `| 第 ${t.index + 1} 档 | ${t.name} | ¥${t.upgradePrice} | ${t.grantDistribution ? '✅ 勾选' : '❌ 不勾选'} |`
  )
  .join('\n')}

${memberLevels.tiers
  .map(
    (t) => `### 第 ${t.index + 1} 档「${t.name}」权益 HTML（弹窗保存按钮为 \`保存权益\`）

\`\`\`html
${t.benefitsHtml}
\`\`\`
`
  )
  .join('\n')}

---

## 三、支付方式与全局默认加价

1. **支付方式**（\`/user/business/payment\`）：确认全部开关打开（\`已开启 6 / 6 项\`）。
2. **全局默认加价兜底（默认按加金额 +¥ 填写，遵循 renmindeai.com 游客=普通>高级>合伙人逻辑，不展示拿货价）**（\`/user/business/masterProducts\` → \`默认加价设置\`，填纯数字元）：
   - 游客：\`${config.defaults.defaultMarkup[0]}\`（+¥${config.defaults.defaultMarkup[0]}）
   - ${memberLevels.tiers[0].name}：\`${config.defaults.defaultMarkup[1]}\`（+¥${config.defaults.defaultMarkup[1]}）
   - ${memberLevels.tiers[1].name}：\`${config.defaults.defaultMarkup[2]}\`（+¥${config.defaults.defaultMarkup[2]}）
   - ${memberLevels.tiers[2].name}：\`${config.defaults.defaultMarkup[3]}\`（+¥${config.defaults.defaultMarkup[3]}）

---

## 四、域名规划参考

${domainLine}
`;
}

function buildConsoleFillStoreJs(config) {
  const payload = JSON.stringify(config.store, null, 2);
  return `/**
 * AI 会员分站｜店铺设置一键填表脚本（Mode B 控制台批处理）
 * 适用页面：https://www.renmindeai.com/user/business/index
 * 安全声明：仅操作当前页面表单元素，不读取密码/Cookie，不向任何外部地址发送请求。
 */
(() => {
  const STORE_CONFIG = ${payload};

  function setNativeValue(el, value) {
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function findInputByHints(hints) {
    const candidates = Array.from(document.querySelectorAll('input, textarea'));
    for (const el of candidates) {
      if (el.type === 'hidden' || el.type === 'checkbox' || el.type === 'radio') continue;
      const meta = [
        el.getAttribute('placeholder'),
        el.getAttribute('aria-label'),
        el.getAttribute('name'),
        el.id,
        el.closest('.layui-form-item, .form-group, tr, div')?.querySelector('label, .layui-form-label')?.textContent
      ]
        .filter(Boolean)
        .join(' ');
      if (hints.some((h) => meta.includes(h))) return el;
    }
    return null;
  }

  function setSelectByText(labelHint, optionText) {
    const selects = Array.from(document.querySelectorAll('select'));
    for (const sel of selects) {
      const container = sel.closest('.layui-form-item, .form-group, div');
      const labelText = container?.querySelector('label, .layui-form-label')?.textContent || '';
      const aria = sel.getAttribute('aria-label') || '';
      if (!labelText.includes(labelHint) && !aria.includes(labelHint)) continue;
      const opt = Array.from(sel.options).find((o) => o.textContent.trim().includes(optionText));
      if (!opt) continue;
      sel.value = opt.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const dd = container?.querySelector(\`.layui-form-select dd[lay-value="\${opt.value}"]\`);
      if (dd) dd.click();
      return true;
    }
    return false;
  }

  function setRichTextNotice(html) {
    const editable =
      document.querySelector('[contenteditable="true"]') ||
      document.querySelector('[editable="richtext"]') ||
      document.querySelector('.w-e-text, .ql-editor, .note-editable');
    let ok = false;
    if (editable) {
      editable.innerHTML = html;
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      editable.dispatchEvent(new Event('change', { bubbles: true }));
      editable.dispatchEvent(new Event('blur', { bubbles: true }));
      ok = true;
    }
    const hiddenTextarea = Array.from(document.querySelectorAll('textarea')).find((ta) => {
      const meta = [
        ta.name,
        ta.id,
        ta.getAttribute('placeholder'),
        ta.closest('.layui-form-item, .form-group, div')?.querySelector('label, .layui-form-label')?.textContent
      ]
        .filter(Boolean)
        .join(' ');
      return meta.includes('公告') || meta.includes('notice');
    });
    if (hiddenTextarea) {
      setNativeValue(hiddenTextarea, html);
      ok = true;
    }
    return ok;
  }

  function setSwitchByLabel(labelText, desired) {
    const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    for (const cb of checkboxes) {
      const item = cb.closest('.layui-form-item, .form-group, label, tr, div');
      const text = (item?.textContent || '') + ' ' + (cb.getAttribute('aria-label') || '') + ' ' + (cb.title || '');
      if (!text.includes(labelText)) continue;
      if (Boolean(cb.checked) !== Boolean(desired)) {
        const layuiSwitch = cb.nextElementSibling?.classList?.contains('layui-form-switch')
          ? cb.nextElementSibling
          : item?.querySelector('.layui-form-switch');
        if (layuiSwitch) {
          layuiSwitch.click();
        } else {
          cb.click();
        }
      }
      return { found: true, checked: cb.checked };
    }
    return { found: false, checked: null };
  }

  function fill() {
    if (!location.pathname.includes('/user/business/index')) {
      console.warn('[ai-site-builder] 当前页面似乎不是 /user/business/index，请确认后再保存。');
    }
    const results = {};
    const fields = [
      ['shopName', ['请输入店铺名称', '店铺名称'], STORE_CONFIG.shopName],
      ['siteTitle', ['用于显示浏览器标题', '网站标题'], STORE_CONFIG.siteTitle.slice(0, 255)],
      ['seoKeywords', ['SEO关键词', 'SEO 关键词', '关键词'], STORE_CONFIG.seoKeywords.slice(0, 500)],
      ['seoDescription', ['填写分站首页的内容简介', 'SEO描述', 'SEO 描述'], STORE_CONFIG.seoDescription.slice(0, 1000)],
      ['footerIntro', ['底部介绍'], STORE_CONFIG.footerIntro],
      ['icpBeian', ['底部备案号', '备案号'], (STORE_CONFIG.icpBeian || '').slice(0, 2000)]
    ];

    for (const [key, hints, value] of fields) {
      const el = findInputByHints(hints);
      results[key] = el ? setNativeValue(el, value) : false;
    }

    results.templateStyle = setSelectByText('模板', STORE_CONFIG.templateStyle);
    results.noticeHtml = setRichTextNotice(STORE_CONFIG.noticeHtml);
    results.switchMasterProducts = setSwitchByLabel('显示主站商品', STORE_CONFIG.switches.showMasterProducts);
    results.switchMemberPrices = setSwitchByLabel('显示会员等级价格', STORE_CONFIG.switches.showMemberLevelPrices);
    results.switchOnlineSupport = setSwitchByLabel('显示在线客服', STORE_CONFIG.switches.showOnlineSupport);

    console.table(results);
    console.log(
      '%c[ai-site-builder] 店铺设置已自动填入！请快速扫一眼页面确认无误，然后点击【保存设置】或运行 window.__AI_SITE_STORE__.save()，保存后务必刷新页面核验持久化。',
      'color:#16a34a;font-weight:bold;'
    );
    return results;
  }

  function save() {
    const btn = Array.from(document.querySelectorAll('button, a, input[type="submit"]')).find((el) =>
      (el.textContent || el.value || '').trim().includes('保存设置')
    );
    if (!btn) {
      console.error('[ai-site-builder] 未找到【保存设置】按钮，请手动点击。');
      return false;
    }
    btn.click();
    console.log('[ai-site-builder] 已触发【保存设置】，请等待提示成功后刷新页面复核。');
    return true;
  }

  window.__AI_SITE_STORE__ = { config: STORE_CONFIG, fill, save };
  fill();
})();
`;
}

function buildConsoleFillLevelsJs(config) {
  const payload = JSON.stringify(config.memberLevels, null, 2);
  return `/**
 * AI 会员分站｜3 档会员等级与权益一键配置脚本（Mode B 控制台批处理）
 * 适用页面：https://www.renmindeai.com/user/businessMemberLevel/index
 * 避坑内置：原生 value setter 防 0.0068 浮点尾数误差 + 精准识别 link "保存权益"。
 * 安全声明：仅操作当前页面表单元素，不读取密码/Cookie，不外发任何数据。
 */
(() => {
  const LEVELS_CONFIG = ${payload};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function setExactInputValue(el, exactStr) {
    if (!el) return { ok: false, readback: null };
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(el, exactStr);
    } else {
      el.value = exactStr;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    const readback = el.value;
    const ok = Number(readback) === Number(exactStr) && !String(readback).includes('00000');
    return { ok, readback };
  }

  function setUpgradeMode(modeText) {
    const selects = Array.from(document.querySelectorAll('select'));
    for (const sel of selects) {
      const container = sel.closest('.layui-form-item, .form-group, div');
      const label = container?.textContent || '';
      const aria = sel.getAttribute('aria-label') || '';
      if (!label.includes('升级收费方式') && !aria.includes('升级收费方式')) continue;
      const opt = Array.from(sel.options).find((o) => o.textContent.trim().includes(modeText));
      if (!opt) continue;
      sel.value = opt.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const dd = container?.querySelector(\`.layui-form-select dd[lay-value="\${opt.value}"]\`);
      if (dd) dd.click();
      return true;
    }
    return false;
  }

  function findTierNameInput(tierNumber) {
    const target = \`本站第\${tierNumber}档等级名称\`;
    const inputs = Array.from(document.querySelectorAll('input[type="text"], input:not([type])'));
    return (
      inputs.find((el) => {
        const meta = [
          el.getAttribute('aria-label'),
          el.getAttribute('placeholder'),
          el.title,
          el.closest('td, .layui-form-item, div')?.textContent
        ]
          .filter(Boolean)
          .join(' ');
        return meta.includes(target);
      }) || null
    );
  }

  function findUpgradePriceInputs() {
    const inputs = Array.from(document.querySelectorAll('input[type="number"], input'));
    return inputs.filter((el) => {
      const meta = [
        el.getAttribute('aria-label'),
        el.getAttribute('placeholder'),
        el.title,
        el.name,
        el.closest('td, .layui-form-item, div')?.textContent
      ]
        .filter(Boolean)
        .join(' ');
      return meta.includes('本站升级价格') || (el.type === 'number' && meta.includes('升级'));
    });
  }

  function setCheckboxState(cb, desired) {
    if (!cb) return false;
    if (Boolean(cb.checked) !== Boolean(desired)) {
      const next = cb.nextElementSibling;
      if (next && (next.classList.contains('layui-form-checkbox') || next.classList.contains('layui-form-switch'))) {
        next.click();
      } else {
        cb.click();
      }
    }
    return Boolean(cb.checked) === Boolean(desired);
  }

  function fillBasic() {
    if (!location.pathname.includes('/user/businessMemberLevel/index')) {
      console.warn('[ai-site-builder] 当前页面似乎不是 /user/businessMemberLevel/index，请确认后再保存。');
    }
    const report = {
      upgradeMode: setUpgradeMode(LEVELS_CONFIG.upgradeMode),
      names: {},
      prices: {},
      distribution: {}
    };

    // 1. 填写三档名称
    for (const tier of LEVELS_CONFIG.tiers) {
      const el = findTierNameInput(tier.index + 1);
      if (el) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) setter.call(el, tier.name);
        else el.value = tier.name;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        report.names[tier.name] = el.value === tier.name;
      } else {
        report.names[tier.name] = false;
      }
    }

    // 2. 精确填写第 2、3 档升级价格（防 0.0068 浮点污染）
    const priceInputs = findUpgradePriceInputs();
    const paidTiers = LEVELS_CONFIG.tiers.slice(1);
    paidTiers.forEach((tier, idx) => {
      const byName = priceInputs.find((el) =>
        ((el.getAttribute('aria-label') || '') + ' ' + (el.name || '')).includes(tier.name)
      );
      const target = byName || priceInputs[idx] || null;
      report.prices[tier.name] = setExactInputValue(target, tier.upgradePrice);
    });

    // 3. 勾选分销权限（第 2 档不勾，第 3 档勾选）
    const distBoxes = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter((cb) => {
      const meta = [
        cb.getAttribute('aria-label'),
        cb.title,
        cb.closest('label, td, .layui-form-item, div')?.textContent
      ]
        .filter(Boolean)
        .join(' ');
      return meta.includes('购买后赠送顶级分销权限') || meta.includes('顶级分销');
    });
    paidTiers.forEach((tier, idx) => {
      report.distribution[tier.name] = setCheckboxState(distBoxes[idx], tier.grantDistribution);
    });

    console.log('[ai-site-builder] 会员基础配置填表结果:', report);
    return report;
  }

  async function fillAllBenefits() {
    const editButtons = Array.from(document.querySelectorAll('button, a')).filter(
      (el) => (el.textContent || '').trim() === '编辑权益'
    );
    if (editButtons.length < 3) {
      console.error(\`[ai-site-builder] 预期找到 3 个【编辑权益】按钮，实际仅找到 \${editButtons.length} 个。\`);
      return false;
    }

    for (const tier of LEVELS_CONFIG.tiers) {
      console.log(\`[ai-site-builder] 正在写入第 \${tier.index + 1} 档「\${tier.name}」权益...\`);
      editButtons[tier.index].click();
      await sleep(500);

      const modal =
        document.querySelector('.layui-layer-content, .modal.show, .el-dialog') || document;
      const editable =
        modal.querySelector('[contenteditable="true"]') ||
        modal.querySelector('[editable="richtext"]') ||
        document.querySelector('.layui-layer [contenteditable="true"]');
      if (!editable) {
        console.error(\`[ai-site-builder] 未找到第 \${tier.index + 1} 档权益富文本编辑区，已中止。\`);
        return false;
      }
      editable.innerHTML = tier.benefitsHtml;
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      editable.dispatchEvent(new Event('change', { bubbles: true }));
      editable.dispatchEvent(new Event('blur', { bubbles: true }));
      await sleep(250);

      // 注意：弹窗确认按钮角色是 link "保存权益"（<a> 标签）
      const saveLink = Array.from(document.querySelectorAll('a, button')).find((el) => {
        const text = (el.textContent || '').trim();
        return text === '保存权益' && el.offsetParent !== null;
      });
      if (!saveLink) {
        console.error(\`[ai-site-builder] 未找到【保存权益】链接按钮，请手动点击保存。\`);
        return false;
      }
      saveLink.click();
      await sleep(550);
    }

    console.log(
      '%c[ai-site-builder] 3 档权益已全部写入！请点击底部【保存等级配置】或运行 window.__AI_SITE_LEVELS__.saveAll()，随后刷新页面复核。',
      'color:#16a34a;font-weight:bold;'
    );
    return true;
  }

  function saveAll() {
    const btn = Array.from(document.querySelectorAll('button, a, input[type="submit"]')).find((el) =>
      (el.textContent || el.value || '').trim().includes('保存等级配置')
    );
    if (!btn) {
      console.error('[ai-site-builder] 未找到【保存等级配置】按钮，请手动点击。');
      return false;
    }
    btn.click();
    console.log('[ai-site-builder] 已触发【保存等级配置】，请等待保存成功后刷新页面核验！');
    return true;
  }

  window.__AI_SITE_LEVELS__ = {
    config: LEVELS_CONFIG,
    fillBasic,
    fillAllBenefits,
    saveAll
  };

  fillBasic();
  console.log(
    '%c[ai-site-builder] 基础档位、升级价（精确防浮点误差）与分销权已填好！\\n下一步请输入：await window.__AI_SITE_LEVELS__.fillAllBenefits()\\n完成后再输入：window.__AI_SITE_LEVELS__.saveAll()',
    'color:#2563eb;font-weight:bold;'
  );
})();
`;
}

function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      printHelp();
      process.exit(0);
    }

    const template = JSON.parse(fs.readFileSync(TEMPLATE_PATH, 'utf8'));
    const shopName = (opts.shopName || template.defaults.shopName).trim();
    const rawDomain = normalizeDomain(opts.domain);
    const apexDomain = rawDomain ? rawDomain.replace(/^www\./, '') : '';
    const wwwDomain = apexDomain ? `www.${apexDomain}` : '';

    const officialSupportTip = opts.keepOfficialSupport
      ? template.supportSnippets.officialEnabled
      : template.supportSnippets.officialDisabled;
    const customContactBlock = opts.contact.trim()
      ? `${template.supportSnippets.customContactPrefix}${escapeHtml(opts.contact.trim())}`
      : '';

    const tokens = {
      SHOP_NAME: shopName,
      DOMAIN_DISPLAY: wwwDomain || '本营业厅',
      OFFICIAL_SUPPORT_TIP: officialSupportTip,
      CUSTOM_CONTACT_BLOCK: customContactBlock
    };

    const renderedStore = {
      shopName: replaceTokens(template.store.shopName, tokens),
      siteTitle: replaceTokens(template.store.siteTitle, tokens).slice(0, 255),
      templateStyle: template.store.templateStyle,
      seoKeywords: replaceTokens(template.store.seoKeywords, tokens).slice(0, 500),
      seoDescription: replaceTokens(template.store.seoDescription, tokens).slice(0, 1000),
      noticeHtml: replaceTokens(template.store.noticeHtml, tokens),
      footerIntro: replaceTokens(template.store.footerIntro, tokens),
      icpBeian: template.store.icpBeian || '',
      switches: {
        showMasterProducts: true,
        showMemberLevelPrices: true,
        showOnlineSupport: Boolean(opts.keepOfficialSupport)
      }
    };

    const config = {
      meta: {
        generatedAt: new Date().toISOString(),
        backendUrl: 'https://www.renmindeai.com/user/business/index',
        apexDomain,
        wwwDomain
      },
      defaults: template.defaults,
      store: renderedStore,
      memberLevels: template.memberLevels
    };

    const outDir = path.resolve(process.cwd(), opts.outDir);
    fs.mkdirSync(outDir, { recursive: true });

    const files = {
      configJson: path.join(outDir, 'site-config.json'),
      copyMd: path.join(outDir, 'site-copy.md'),
      fillStoreJs: path.join(outDir, 'console_fill_store.js'),
      fillLevelsJs: path.join(outDir, 'console_fill_levels.js')
    };

    fs.writeFileSync(files.configJson, JSON.stringify(config, null, 2) + '\n', 'utf8');
    fs.writeFileSync(files.copyMd, buildCopyMarkdown(config), 'utf8');
    fs.writeFileSync(files.fillStoreJs, buildConsoleFillStoreJs(config), 'utf8');
    fs.writeFileSync(files.fillLevelsJs, buildConsoleFillLevelsJs(config), 'utf8');

    console.log('✅ 分站文案与控制台填表脚本已生成：');
    console.log(`   - 店铺名称：${shopName}`);
    if (wwwDomain) console.log(`   - 规划主域：${wwwDomain}（裸域 ${apexDomain} 做 301 重定向）`);
    console.log(`   - 官方客服兜底：${opts.keepOfficialSupport ? '开启（推荐）' : '关闭'}`);
    console.log(`   - 配置文件：${files.configJson}`);
    console.log(`   - 成品文案：${files.copyMd}`);
    console.log(`   - 店铺填表脚本：${files.fillStoreJs}`);
    console.log(`   - 会员等级脚本：${files.fillLevelsJs}`);
  } catch (err) {
    console.error(`❌ 执行失败: ${err.message}`);
    process.exit(1);
  }
}

main();
