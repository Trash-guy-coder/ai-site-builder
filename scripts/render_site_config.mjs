#!/usr/bin/env node
/**
 * render_site_config.mjs
 * 零依赖（Node.js 18+）生成 AI 会员分站全套文案配置与Cua 配置。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATE_PATH = path.resolve(__dirname, '..', 'templates', 'site-copy.json');

function printHelp() {
  console.log(`
AI 会员分站配置与Cua 计划生成工具（零依赖 Node.js 18+）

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
2. **标准档全局默认加价示例（实际以本次定价计划为准，默认按加金额 +¥ 填写，遵循 renmindeai.com 游客=普通>高级>合伙人逻辑，不展示拿货价）**（\`/user/business/masterProducts\` → \`默认加价设置\`，填纯数字元）：
   - 游客：\`${config.defaults.defaultMarkup[0]}\`（+¥${config.defaults.defaultMarkup[0]}）
   - ${memberLevels.tiers[0].name}：\`${config.defaults.defaultMarkup[1]}\`（+¥${config.defaults.defaultMarkup[1]}）
   - ${memberLevels.tiers[1].name}：\`${config.defaults.defaultMarkup[2]}\`（+¥${config.defaults.defaultMarkup[2]}）
   - ${memberLevels.tiers[2].name}：\`${config.defaults.defaultMarkup[3]}\`（+¥${config.defaults.defaultMarkup[3]}）

---

## 四、域名规划参考

${domainLine}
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
      noticeHtml: replaceTokens(template.store.noticeHtml, {...tokens,SHOP_NAME:escapeHtml(shopName)}),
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
    };

    fs.writeFileSync(files.configJson, JSON.stringify(config, null, 2) + '\n', 'utf8');
    fs.writeFileSync(files.copyMd, buildCopyMarkdown(config), 'utf8');

    console.log('✅ 分站文案与Cua 配置已生成：');
    console.log(`   - 店铺名称：${shopName}`);
    if (wwwDomain) console.log(`   - 规划主域：${wwwDomain}（裸域 ${apexDomain} 做 301 重定向）`);
    console.log(`   - 官方客服兜底：${opts.keepOfficialSupport ? '开启（推荐）' : '关闭'}`);
    console.log(`   - 配置文件：${files.configJson}`);
    console.log(`   - 成品文案：${files.copyMd}`);
  } catch (err) {
    console.error(`❌ 执行失败: ${err.message}`);
    process.exit(1);
  }
}

main();
