#!/usr/bin/env node
/**
 * generate_pricing.mjs
 * 零依赖（Node.js 18+）拉取上游实时商品目录与全规格详情，
 * 支持 4 种代理利润档位（balanced / low / high / custom）与双口径加价输出（加金额 +¥ / 加百分比 +%），
 * 在内存中实时读取当前底价完成防亏钳位（覆盖支付宝 4% 通道费）、0 倒挂与大额 5/0 尾数校验，
 * 输出严禁展示拿货价/成本价的 pricing-plan.json、pricing-table.md 与 F12 控制台脚本 console_apply_pricing.js。
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRESET_TEMPLATE_PATH = path.resolve(__dirname, '..', 'templates', 'pricing-preset.json');

const AGGREGATE_CATEGORY_NAMES = new Set(['今日推荐', '最近新上产品', '热门推荐', '新品推荐']);
const MIN_SAFE_MARGIN_PCT = 5; // 覆盖支付宝 4% 通道费并保留正毛利底线

const MARKUP_MODE_LABELS = {
  amount: '加金额模式（+¥ 固定元，精准锁定大额 5/0 尾数）',
  percent: '加百分比模式（+% 比例浮动，自动随源头行情同步）'
};

const PROFILE_PRESETS = {
  balanced: {
    key: 'balanced',
    shortName: '标准推荐档（推荐）',
    label: '标准推荐档（balanced，推荐）',
    tagline: '兼顾成交率与毛利——沿用已验证的省心防亏默认档',
    scene: '新手首选、稳健成交与利润平衡',
    globalDefaultPct: [10, 10, 7, 5],
    globalDefaultAmount: [10, 10, 7, 5],
    recommendedMarkupDesc:
      '全局兜底加金额 +¥10 / +¥10 / +¥7 / +¥5（遵循 renmindeai.com 游客=普通>高级>合伙人逻辑）；逐品加金额参考：低价小单游客 +¥5~8、中档月卡 +¥3~11、高客单月卡 +¥9~17、超大额旗舰 +¥15~65+（四档凑 5/0 尾数）',
    bandRecommendations: [
      {
        band: '低价小单（试用/短卡）',
        amountRecommend: '游客 +¥5~8｜普通 +¥4~7｜高级 +¥2.5~4｜合伙人 +¥1~2',
        percentRecommend: '优先加固定金额（按比例约 +25%~80%+，保最低正毛利）',
        tip: '推荐填固定金额，避免低价单按百分比赚不到 1 元'
      },
      {
        band: '中档月卡（常规主力）',
        amountRecommend: '游客 +¥3~11｜普通 +¥2.5~9｜高级 +¥2~6.5｜合伙人 +¥1~4.5',
        percentRecommend: '游客 +14%~16%｜普通 +11%~13%｜高级 +8%~10%｜合伙人 +5%~6%',
        tip: '加金额或加百分比均可，按比例可随源头波动自动调价'
      },
      {
        band: '高客单价月卡（高配/成品号）',
        amountRecommend: '游客 +¥9~17｜普通 +¥7.5~14｜高级 +¥6~11｜合伙人 +¥4.5~9',
        percentRecommend: '游客 +9.5%~11%｜普通 +8.5%~9.5%｜高级 +7%~8%｜合伙人 +5%~6%',
        tip: '加金额更利于控制整元观感，加百分比更省心'
      },
      {
        band: '超大额旗舰（年卡/顶配 Pro）',
        amountRecommend: '游客 +¥15~65+｜按阶梯控幅不虚高，四档锁定 5/0 尾数',
        percentRecommend: '游客 +6.5%~8.5%｜普通 +6%~8%｜高级 +5.5%~7%｜合伙人 +5%~6%',
        tip: '推荐填固定金额，避免大额按百分比虚高且确保 5/0 尾数'
      }
    ],
    smallAdds: [5, 6, 8],
    midRates: [0.16, 0.14],
    midCap: 11,
    upperMidRates: [0.11, 0.095],
    largeRates: [0.085, 0.075, 0.065],
    largeBumpMaxRate: 0.105,
    tierRatios: {
      small: [0.18, 0.5],
      mid: [0.45, 0.8],
      upperMid: [0.45, 0.78],
      large: [0.4, 0.75]
    }
  },
  low: {
    key: 'low',
    shortName: '薄利走量抢单档',
    label: '薄利走量抢单档（low）',
    tagline: '主打低价拉新冲首单——各区间加价温和下调一档',
    scene: '新店拉新冲首单、价格竞争激烈渠道',
    globalDefaultPct: [8, 8, 6, 5],
    globalDefaultAmount: [8, 8, 6, 5],
    recommendedMarkupDesc:
      '全局兜底加金额 +¥8 / +¥8 / +¥6 / +¥5；逐品加金额参考：低价小单游客 +¥3~5、中档月卡 +¥2~8、高客单月卡 +¥7~14、超大额旗舰 +¥10~50+（四档凑 5/0 尾数）',
    bandRecommendations: [
      {
        band: '低价小单（试用/短卡）',
        amountRecommend: '游客 +¥3~5｜普通 +¥2~4｜高级 +¥1.5~2.5｜合伙人 +¥1~1.5',
        percentRecommend: '优先加固定金额（按比例约 +18%~60%+，保底覆盖通道费）',
        tip: '推荐填固定金额微利抢量，仍保证扣费后正毛利'
      },
      {
        band: '中档月卡（常规主力）',
        amountRecommend: '游客 +¥2~8｜普通 +¥2~6.5｜高级 +¥1.5~5｜合伙人 +¥1~4.5',
        percentRecommend: '游客 +10%~12%｜普通 +8.5%~10%｜高级 +6.5%~8%｜合伙人 +5%~6%',
        tip: '加金额或加百分比均可，薄利快周转'
      },
      {
        band: '高客单价月卡（高配/成品号）',
        amountRecommend: '游客 +¥7~14｜普通 +¥6~12｜高级 +¥5~10｜合伙人 +¥4.5~9',
        percentRecommend: '游客 +7.5%~8.5%｜普通 +7%~8%｜高级 +6%~7%｜合伙人 +5%~6%',
        tip: '温和压低溢价提升转化率'
      },
      {
        band: '超大额旗舰（年卡/顶配 Pro）',
        amountRecommend: '游客 +¥10~50+｜低溢价引流，四档锁定 5/0 尾数',
        percentRecommend: '游客 +5.5%~7%｜普通 +5.5%~6.5%｜高级 +5%~6%｜合伙人 +5%~6%',
        tip: '推荐填固定金额锁定 5/0 尾数，低价优势明显'
      }
    ],
    smallAdds: [3, 4, 5],
    midRates: [0.12, 0.1],
    midCap: 8,
    upperMidRates: [0.085, 0.075],
    largeRates: [0.07, 0.06, 0.055],
    largeBumpMaxRate: 0.085,
    tierRatios: {
      small: [0.18, 0.5],
      mid: [0.45, 0.8],
      upperMid: [0.45, 0.78],
      large: [0.4, 0.75]
    }
  },
  high: {
    key: 'high',
    shortName: '高毛利稳赚档',
    label: '高毛利稳赚档（high）',
    tagline: '适合私域高信任客户、客单不敏感——各区间毛利适度上浮',
    scene: '私域/朋友圈熟客、客单不敏感高毛利',
    globalDefaultPct: [18, 15, 10, 6],
    globalDefaultAmount: [18, 15, 10, 6],
    recommendedMarkupDesc:
      '全局兜底加金额 +¥18 / +¥15 / +¥10 / +¥6；逐品加金额参考：低价小单游客 +¥8~12、中档月卡 +¥4~18、高客单月卡 +¥14~28、超大额旗舰 +¥25~100+（四档凑 5/0 尾数）',
    bandRecommendations: [
      {
        band: '低价小单（试用/短卡）',
        amountRecommend: '游客 +¥8~12｜普通 +¥7~11｜高级 +¥4.5~6.5｜合伙人 +¥2~3',
        percentRecommend: '优先加固定金额（按比例约 +45%~120%+，单笔利润更厚）',
        tip: '私域熟客对几元小单不敏感，固定金额增利明显'
      },
      {
        band: '中档月卡（常规主力）',
        amountRecommend: '游客 +¥4~18｜普通 +¥3.5~15｜高级 +¥2.5~11｜合伙人 +¥1.5~5.5',
        percentRecommend: '游客 +20%~24%｜普通 +17%~20%｜高级 +12%~15%｜合伙人 +6%~8%',
        tip: '可按百分比一键配置，单单利润厚实'
      },
      {
        band: '高客单价月卡（高配/成品号）',
        amountRecommend: '游客 +¥14~28｜普通 +¥12~24｜高级 +¥9~18｜合伙人 +¥5~11',
        percentRecommend: '游客 +15%~17%｜普通 +13%~15%｜高级 +10%~12%｜合伙人 +6%~7%',
        tip: '兼顾私域利润与会员升级吸引力'
      },
      {
        band: '超大额旗舰（年卡/顶配 Pro）',
        amountRecommend: '游客 +¥25~100+｜高毛利阶梯，四档锁定 5/0 尾数',
        percentRecommend: '游客 +10%~14%｜普通 +9%~12%｜高级 +7.5%~10%｜合伙人 +6%~7%',
        tip: '推荐填固定金额锁定 5/0 尾数，高端质感更强'
      }
    ],
    smallAdds: [8, 10, 12],
    midRates: [0.24, 0.2],
    midCap: 18,
    upperMidRates: [0.17, 0.15],
    largeRates: [0.14, 0.12, 0.1],
    largeBumpMaxRate: 0.16,
    tierRatios: {
      small: [0.22, 0.55],
      mid: [0.48, 0.82],
      upperMid: [0.48, 0.8],
      large: [0.45, 0.78]
    }
  }
};

function printHelp() {
  console.log(`
AI 会员分站双口径加价幅度推荐与批量改价工具（零依赖 Node.js 18+）
原则：不展示易过时的拿货价，仅展示「加金额 (+¥)」与「加百分比 (+%)」双口径推荐！

用法:
  node scripts/generate_pricing.mjs [选项]

选项:
  --upstream <URL>                   上游公开接口基址（默认：https://www.renmindeai.com）
  --preset-only                      极速离线模式：直接加载 1:1 预置加价模板 templates/pricing-preset.json（<0.1秒，免网络请求）
  --from-file <路径>                 从本地 JSON 快照离线生成（可选，默认实时拉取）
  --out-dir <目录>                   输出目录（默认：./ai-site-output）
  --margin-profile <档位>            利润档位：balanced（推荐默认）| low | high | custom
  --markup-mode <口径>               控制台脚本默认写入方式：amount（默认，填固定元 +¥）| percent（填百分比 +%）
  --retail-margin <数字>             custom 快捷模式：期望游客整体加价百分比，如 15（自动推算4档阶梯）
  --custom-margins <g,t1,t2,t3>      custom 精确四档模式：如 20,16,10,6（自动防亏钳位与防倒挂校验）
  --tier1-name <名称>                第1档等级名称（默认：普通会员）
  --tier2-name <名称>                第2档等级名称（默认：高级会员）
  --tier3-name <名称>                第3档等级名称（默认：AI合伙人）
  --help, -h                         显示帮助信息

4 种利润档位说明（默认按加金额 +¥ 推荐与写入，遵循 renmindeai.com 游客=普通>高级>合伙人逻辑；全档位强制覆盖 4% 支付宝通道费 >= +5%、0 倒挂、大额 5/0 尾数保护）：
  1. balanced（推荐默认）  全局兜底 +¥10 / +¥10 / +¥7 / +¥5   兼顾成交率与毛利
  2. low（薄利走量抢单）   全局兜底  +¥8 /  +¥8 / +¥6 / +¥5   低价拉新冲首单
  3. high（高毛利稳赚）    全局兜底 +¥18 / +¥15 / +¥10 / +¥6  私域高信任客户多赚
  4. custom（自定义利润）  通过 --retail-margin 15 或 --custom-margins 20,16,10,6 自定义

双口径加价写入说明（预览表与 JSON 始终同时给出 +¥ 与 +% 两种推荐）：
  - amount（默认）：向后台写入固定元加价（如 15.00），精准锁定大额 5/0 尾数、避免大额按百分比虚高
  - percent      ：向后台写入百分比加价（如 8.5%），源头调价时售价自动按比例浮动、更省心

示例:
  node scripts/generate_pricing.mjs --margin-profile balanced --out-dir ./ai-site-output
  node scripts/generate_pricing.mjs --margin-profile balanced --markup-mode percent --out-dir ./ai-site-output
  node scripts/generate_pricing.mjs --margin-profile low --out-dir ./ai-site-output
  node scripts/generate_pricing.mjs --margin-profile high --out-dir ./ai-site-output
  node scripts/generate_pricing.mjs --margin-profile custom --retail-margin 15 --out-dir ./ai-site-output
  node scripts/generate_pricing.mjs --margin-profile custom --custom-margins 20,16,10,6 --out-dir ./ai-site-output
`.trim());
}

function parseArgs(argv) {
  const opts = {
    upstream: 'https://www.renmindeai.com',
    presetOnly: false,
    fromFile: '',
    outDir: './ai-site-output',
    marginProfile: 'balanced',
    marginProfileExplicit: false,
    markupMode: 'amount',
    retailMargin: null,
    customMargins: '',
    tier1Name: '普通会员',
    tier2Name: '高级会员',
    tier3Name: 'AI合伙人',
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--preset-only') {
      opts.presetOnly = true;
    } else if (arg === '--upstream') {
      opts.upstream = argv[++i] ?? opts.upstream;
    } else if (arg.startsWith('--upstream=')) {
      opts.upstream = arg.slice('--upstream='.length);
    } else if (arg === '--from-file') {
      opts.fromFile = argv[++i] ?? '';
    } else if (arg.startsWith('--from-file=')) {
      opts.fromFile = arg.slice('--from-file='.length);
    } else if (arg === '--out-dir') {
      opts.outDir = argv[++i] ?? opts.outDir;
    } else if (arg.startsWith('--out-dir=')) {
      opts.outDir = arg.slice('--out-dir='.length);
    } else if (arg === '--margin-profile') {
      opts.marginProfile = String(argv[++i] ?? '').trim().toLowerCase();
      opts.marginProfileExplicit = true;
    } else if (arg.startsWith('--margin-profile=')) {
      opts.marginProfile = arg.slice('--margin-profile='.length).trim().toLowerCase();
      opts.marginProfileExplicit = true;
    } else if (arg === '--markup-mode') {
      opts.markupMode = String(argv[++i] ?? '').trim().toLowerCase();
    } else if (arg.startsWith('--markup-mode=')) {
      opts.markupMode = arg.slice('--markup-mode='.length).trim().toLowerCase();
    } else if (arg === '--retail-margin') {
      opts.retailMargin = argv[++i] ?? '';
    } else if (arg.startsWith('--retail-margin=')) {
      opts.retailMargin = arg.slice('--retail-margin='.length);
    } else if (arg === '--custom-margins') {
      opts.customMargins = argv[++i] ?? '';
    } else if (arg.startsWith('--custom-margins=')) {
      opts.customMargins = arg.slice('--custom-margins='.length);
    } else if (arg === '--tier1-name') {
      opts.tier1Name = argv[++i] ?? opts.tier1Name;
    } else if (arg.startsWith('--tier1-name=')) {
      opts.tier1Name = arg.slice('--tier1-name='.length);
    } else if (arg === '--tier2-name') {
      opts.tier2Name = argv[++i] ?? opts.tier2Name;
    } else if (arg.startsWith('--tier2-name=')) {
      opts.tier2Name = arg.slice('--tier2-name='.length);
    } else if (arg === '--tier3-name') {
      opts.tier3Name = argv[++i] ?? opts.tier3Name;
    } else if (arg.startsWith('--tier3-name=')) {
      opts.tier3Name = arg.slice('--tier3-name='.length);
    } else {
      throw new Error(`未知参数: ${arg}（使用 --help 查看用法）`);
    }
  }

  if (!['amount', 'percent'].includes(opts.markupMode)) {
    throw new Error(`不支持的 --markup-mode: ${opts.markupMode}（可选：amount | percent）`);
  }
  opts.upstream = opts.upstream.replace(/\/+$/, '');
  return opts;
}

/* ==================== 利润档位解析与防亏钳位 ==================== */

function round1(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

function ceil1(n) {
  return Math.ceil((Number(n) - 1e-9) * 10) / 10;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function formatPctNum(n) {
  const r = round1(n);
  return Number.isInteger(r) ? String(r) : String(r);
}

function formatAmountLabel(n) {
  return `+¥${round2(n).toFixed(2)}`;
}

function formatPercentLabel(n) {
  return `+${formatPctNum(n)}%`;
}

function parsePercentNumber(raw, label) {
  const cleaned = String(raw ?? '').trim().replace(/%$/, '');
  if (!cleaned) throw new Error(`${label} 不能为空`);
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`${label} 必须为非负数字，收到: ${raw}`);
  }
  return num;
}

function buildCustomBandRecommendations(effectivePct) {
  const pctStr = effectivePct.map((v) => `+${formatPctNum(v)}%`).join(' / ');
  return [
    {
      band: '低价小单（试用/短卡）',
      amountRecommend: '按自定义比例实时换算固定元（保最低正毛利）',
      percentRecommend: `按 ${pctStr} 起，低价单自动抬升至覆盖通道费与最低正毛利`,
      tip: '小单自动守住保本底线，绝不倒贴'
    },
    {
      band: '中档月卡（常规主力）',
      amountRecommend: '按实时底价 × 自定义比例换算为半元步进固定元',
      percentRecommend: `四档 ${pctStr}`,
      tip: '支持固定元或百分比任选写入'
    },
    {
      band: '高客单价月卡（高配/成品号）',
      amountRecommend: '按实时底价 × 自定义比例换算为整元步进固定元',
      percentRecommend: `四档 ${pctStr}`,
      tip: '严格防倒挂、整元美观'
    },
    {
      band: '超大额旗舰（年卡/顶配 Pro）',
      amountRecommend: '按实时底价 × 自定义比例凑整 5/0 尾数固定元',
      percentRecommend: `四档 ${pctStr}（固定元模式自动凑 5/0 尾数）`,
      tip: '大额四档 100% 锁定 5/0 尾数'
    }
  ];
}

function resolveMarginProfile(opts) {
  const hasRetail = opts.retailMargin !== null && String(opts.retailMargin).trim() !== '';
  const hasCustom4 = String(opts.customMargins || '').trim() !== '';

  if (hasRetail && hasCustom4) {
    throw new Error('--retail-margin 与 --custom-margins 不能同时指定，请二选一。');
  }

  let profileKey = opts.marginProfile || 'balanced';
  if (!opts.marginProfileExplicit && (hasRetail || hasCustom4)) {
    profileKey = 'custom';
  }

  const validProfiles = new Set(['balanced', 'low', 'high', 'custom']);
  if (!validProfiles.has(profileKey)) {
    throw new Error(`不支持的 --margin-profile: ${profileKey}（可选：balanced | low | high | custom）`);
  }

  if (profileKey !== 'custom' && (hasRetail || hasCustom4)) {
    throw new Error(`--retail-margin / --custom-margins 仅可与 --margin-profile custom 配合使用（当前为 ${profileKey}）。`);
  }

  if (profileKey !== 'custom') {
    const preset = PROFILE_PRESETS[profileKey];
    return {
      mode: 'preset',
      key: preset.key,
      label: preset.label,
      tagline: preset.tagline,
      recommendedMarkupDesc: preset.recommendedMarkupDesc,
      bandRecommendations: preset.bandRecommendations.map((b) => ({ ...b })),
      globalDefaultPct: [...preset.globalDefaultPct],
      globalDefaultAmount: [...preset.globalDefaultAmount],
      globalDefaultMarkup:
        opts.markupMode === 'percent'
          ? preset.globalDefaultPct.map((v) => `${formatPctNum(v)}%`)
          : preset.globalDefaultAmount.map((v) => `${formatPctNum(v)}`),
      customInput: null,
      warnings: [],
      algorithmParams: {
        mode: 'preset',
        globalDefaultPct: [...preset.globalDefaultPct],
        smallAdds: [...preset.smallAdds],
        midRates: [...preset.midRates],
        midCap: preset.midCap,
        upperMidRates: [...preset.upperMidRates],
        largeRates: [...preset.largeRates],
        largeBumpMaxRate: preset.largeBumpMaxRate,
        tierRatios: {
          small: [...preset.tierRatios.small],
          mid: [...preset.tierRatios.mid],
          upperMid: [...preset.tierRatios.upperMid],
          large: [...preset.tierRatios.large]
        }
      }
    };
  }

  // custom 模式
  if (!hasRetail && !hasCustom4) {
    throw new Error(
      '使用 --margin-profile custom 时，必须提供 --retail-margin <数字>（如 15）或 --custom-margins <g,t1,t2,t3>（如 20,16,10,6）。'
    );
  }

  const warnings = [];
  let effectivePct;
  let customInput;
  let label;
  let recommendedMarkupDesc;

  if (hasRetail) {
    const rawRetail = parsePercentNumber(opts.retailMargin, '--retail-margin');
    if (rawRetail < MIN_SAFE_MARGIN_PCT) {
      warnings.push(
        `⚠️ 防亏保护警告：您指定的期望加价 ${formatPctNum(rawRetail)}% 低于保本底线 ${MIN_SAFE_MARGIN_PCT}%（需覆盖支付宝 4% 通道费），已自动钳位至 ${MIN_SAFE_MARGIN_PCT}% 保本底线上方！`
      );
    }
    const g = round1(Math.max(MIN_SAFE_MARGIN_PCT, rawRetail));
    const isWhole = Number.isInteger(g);
    const snap = (v) => (isWhole ? Math.round(v) : round1(v));

    const t3 = Math.max(MIN_SAFE_MARGIN_PCT, Math.min(g, snap(MIN_SAFE_MARGIN_PCT + Math.max(0, g - 10) * 0.2)));
    const t2 = Math.max(t3, Math.min(g, snap(t3 + (g - t3) * 0.45)));
    const t1 = Math.max(t2, Math.min(g, snap(t3 + (g - t3) * 0.8)));

    effectivePct = [g, t1, t2, t3];
    customInput = { subMode: 'retail-margin', rawRetailMargin: rawRetail };
    label = `自定义利润档（custom｜期望加价 +${formatPctNum(g)}%）`;
    recommendedMarkupDesc = `按期望加价 +${formatPctNum(g)}% 自动推算四档加百分比（${effectivePct.map((v) => `+${formatPctNum(v)}%`).join(' / ')}）并同步换算逐品固定金额（+¥），小单保最低正毛利、大单四档凑 5/0 尾数`;
  } else {
    const parts = String(opts.customMargins)
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (parts.length !== 4) {
      throw new Error(`--custom-margins 必须提供 4 档逗号分隔百分比（游客,第1档,第2档,第3档），例如 20,16,10,6，收到: ${opts.customMargins}`);
    }
    const rawVals = parts.map((p, idx) => parsePercentNumber(p, `--custom-margins 第${idx + 1}档`));
    const belowFloor = rawVals.some((v) => v < MIN_SAFE_MARGIN_PCT);
    const clamped = rawVals.map((v) => round1(Math.max(MIN_SAFE_MARGIN_PCT, v)));

    const wasInverted =
      clamped[0] < clamped[1] || clamped[1] < clamped[2] || clamped[2] < clamped[3];
    const normalized = [...clamped];
    // 从低档向高档修正，确保满足 g >= t1 >= t2 >= t3 >= 5%，且绝不低于保本线
    for (let i = 2; i >= 0; i--) {
      if (normalized[i] < normalized[i + 1]) {
        normalized[i] = normalized[i + 1];
      }
    }

    if (belowFloor) {
      warnings.push(
        `⚠️ 防亏保护警告：自定义四档加价 [${rawVals.map((v) => `${formatPctNum(v)}%`).join(' / ')}] 中包含低于 ${MIN_SAFE_MARGIN_PCT}% 保本底线（覆盖支付宝 4% 通道费）的档位，已自动钳位至 [${normalized.map((v) => `${formatPctNum(v)}%`).join(' / ')}]，且所有规格严格受保本底线保护（绝不亏损）！`
      );
    }
    if (wasInverted) {
      warnings.push(
        `⚠️ 防倒挂修正提示：自定义四档加价存在会员档高于游客/高阶档高于低阶档，已自动单调修正为 [${normalized.map((v) => `${formatPctNum(v)}%`).join(' / ')}]，确保严格 0 倒挂！`
      );
    }

    effectivePct = normalized;
    customInput = { subMode: 'custom-margins', rawCustomMargins: rawVals };
    label = `自定义利润档（custom｜${effectivePct.map((v) => `+${formatPctNum(v)}%`).join(' / ')}）`;
    recommendedMarkupDesc = `按自定义四档加百分比（${effectivePct.map((v) => `+${formatPctNum(v)}%`).join(' / ')}）同步生成双口径推荐（+¥ 与 +%），强制受保本底线保护、大单四档凑 5/0 尾数`;
  }

  return {
    mode: 'custom',
    key: 'custom',
    label,
    tagline: '按代理自定义期望利润/四档百分比计算（强制防亏钳位与防倒挂）',
    recommendedMarkupDesc,
    bandRecommendations: buildCustomBandRecommendations(effectivePct),
    globalDefaultPct: effectivePct,
    globalDefaultAmount: effectivePct,
    globalDefaultMarkup:
      opts.markupMode === 'percent'
        ? effectivePct.map((v) => `${formatPctNum(v)}%`)
        : effectivePct.map((v) => `${formatPctNum(v)}`),
    customInput,
    warnings,
    algorithmParams: {
      mode: 'custom',
      globalDefaultPct: effectivePct
    }
  };
}

/* ==================== 防亏防倒挂双口径核心算法（与控制台脚本同源） ==================== */

function roundHalf(n) {
  return Math.round(n * 2) / 2;
}

function ceilHalf(n) {
  return Math.ceil((n - 1e-9) * 2) / 2;
}

function round5(n) {
  return Math.round(n / 5) * 5;
}

function ceil5(n) {
  return Math.ceil((n - 1e-9) / 5) * 5;
}

function isMultipleOf5(n) {
  const r = Math.round(n);
  return Math.abs(n - r) < 1e-6 && r % 5 === 0;
}

function computeFloorPrice(basePrice) {
  const pctFloor = basePrice * 1.05;
  const absFloor = basePrice + (basePrice < 10 ? 1.0 : 0.5);
  return round2(Math.max(pctFloor, absFloor));
}

function deriveSafeMarkupPercents(basePrice, floor, markupAmounts) {
  const minPctForFloor = Math.max(MIN_SAFE_MARGIN_PCT, ceil1(((floor - basePrice) / basePrice) * 100));
  const pct3 = Math.max(minPctForFloor, ceil1((markupAmounts[3] / basePrice) * 100));
  const pct2 = Math.max(pct3, round1((markupAmounts[2] / basePrice) * 100));
  const pct1 = Math.max(pct2, round1((markupAmounts[1] / basePrice) * 100));
  const pct0 = Math.max(pct1, round1((markupAmounts[0] / basePrice) * 100));
  return [pct0, pct1, pct2, pct3];
}

function computeSpecPricing(rawBasePrice, algorithmParams) {
  const basePrice = round2(Number(rawBasePrice));
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    throw new Error(`非法基准价格: ${rawBasePrice}`);
  }
  if (basePrice >= 9999) {
    return { skipped: true, reason: '占位指引规格(自动跳过)' };
  }

  const floor = computeFloorPrice(basePrice);
  let band = '';
  let p0;
  let p1;
  let p2;
  let p3;

  if (algorithmParams.mode === 'custom') {
    const [r0, r1, r2, r3] = algorithmParams.globalDefaultPct.map((v) => v / 100);
    if (basePrice < 80) {
      band = basePrice < 15 ? '自定义-低价小单' : '自定义-中档月卡';
      p3 = round2(Math.max(floor, ceilHalf(Math.max(floor, basePrice * (1 + r3)))));
      p0 = round2(Math.max(p3, roundHalf(basePrice * (1 + r0))));
      p2 = round2(Math.max(p3, Math.min(p0, roundHalf(basePrice * (1 + r2)))));
      p1 = round2(Math.max(p2, Math.min(p0, roundHalf(basePrice * (1 + r1)))));
    } else if (basePrice < 180) {
      band = '自定义-高客单价月卡';
      p3 = round2(Math.max(floor, Math.ceil(Math.max(floor, basePrice * (1 + r3)))));
      p0 = round2(Math.max(p3, Math.round(basePrice * (1 + r0))));
      p2 = round2(Math.max(p3, Math.min(p0, Math.round(basePrice * (1 + r2)))));
      p1 = round2(Math.max(p2, Math.min(p0, Math.round(basePrice * (1 + r1)))));
    } else {
      band = '自定义-超大额旗舰';
      p0 = 190;
    }

    const isLargeOrder = basePrice >= 180 || p0 >= 190;
    if (isLargeOrder) {
      band = basePrice >= 180 ? '自定义-超大额旗舰(5/0尾数)' : '自定义-准旗舰大单(5/0尾数)';
      const floor5 = ceil5(floor);
      p3 = Math.max(floor5, round5(basePrice * (1 + r3)));
      p0 = Math.max(p3, round5(basePrice * (1 + r0)));
      p2 = Math.max(p3, Math.min(p0, round5(basePrice * (1 + r2))));
      p1 = Math.max(p2, Math.min(p0, round5(basePrice * (1 + r1))));
    }

    const markupAmounts = [
      round2(p0 - basePrice),
      round2(p1 - basePrice),
      round2(p2 - basePrice),
      round2(p3 - basePrice)
    ];
    const internalPrices = markupAmounts.map((m) => round2(basePrice + m));
    const markupPercents = deriveSafeMarkupPercents(basePrice, floor, markupAmounts);

    const checkResult = {
      skipped: false,
      band,
      isLargeOrder,
      markupAmounts,
      markupPercents,
      _internalPrices: internalPrices,
      _internalFloor: floor,
      _internalBase: basePrice
    };
    assertPricingValid(basePrice, checkResult);
    return checkResult;
  }

  // 预设档位：balanced / low / high
  const p3MinRate = algorithmParams.globalDefaultPct[3] / 100;
  const effectiveFloor = round2(Math.max(floor, basePrice * (1 + p3MinRate)));

  if (basePrice < 15) {
    band = '低价小单';
    const guestAdd =
      basePrice < 5
        ? algorithmParams.smallAdds[0]
        : basePrice < 10
          ? algorithmParams.smallAdds[1]
          : algorithmParams.smallAdds[2];
    p0 = Math.max(Math.ceil(basePrice + guestAdd), Math.ceil(effectiveFloor));
    p3 = round2(
      Math.min(p0, Math.max(effectiveFloor, ceilHalf(basePrice + (p0 - basePrice) * algorithmParams.tierRatios.small[0])))
    );
    p2 = round2(
      Math.max(p3, Math.min(p0, roundHalf(basePrice + (p0 - basePrice) * algorithmParams.tierRatios.small[1])))
    );
    p1 = round2(Math.max(p2, Math.min(p0, roundHalf(p0 - 1))));
  } else if (basePrice < 80) {
    band = '中档月卡';
    const rate = basePrice < 40 ? algorithmParams.midRates[0] : algorithmParams.midRates[1];
    const rawAdd = Math.min(basePrice * rate, algorithmParams.midCap);
    p3 = round2(Math.max(effectiveFloor, ceilHalf(effectiveFloor)));
    p0 = round2(Math.max(p3, roundHalf(basePrice + rawAdd)));
    p2 = round2(Math.max(p3, Math.min(p0, roundHalf(p3 + (p0 - p3) * algorithmParams.tierRatios.mid[0]))));
    p1 = round2(Math.max(p2, Math.min(p0, roundHalf(p3 + (p0 - p3) * algorithmParams.tierRatios.mid[1]))));
  } else if (basePrice < 180) {
    band = '高客单价月卡';
    const rate = basePrice < 130 ? algorithmParams.upperMidRates[0] : algorithmParams.upperMidRates[1];
    p3 = round2(Math.max(effectiveFloor, Math.ceil(effectiveFloor)));
    p0 = round2(Math.max(p3, Math.round(basePrice * (1 + rate))));
    p2 = round2(Math.max(p3, Math.min(p0, Math.round(p3 + (p0 - p3) * algorithmParams.tierRatios.upperMid[0]))));
    p1 = round2(Math.max(p2, Math.min(p0, Math.round(p3 + (p0 - p3) * algorithmParams.tierRatios.upperMid[1]))));
  } else {
    band = '超大额旗舰';
    p0 = 190; // 进入下方大额 5/0 统一凑整逻辑
  }

  // 大额统一规则：大额单或游客售价 >= 190 时，四档 100% 凑整为 5 或 0 尾数
  const isLargeOrder = basePrice >= 180 || p0 >= 190;
  if (isLargeOrder) {
    band = basePrice >= 180 ? '超大额旗舰(5/0尾数)' : '准旗舰大单(5/0尾数)';
    const floor5 = ceil5(effectiveFloor);
    const rate =
      basePrice < 300
        ? algorithmParams.largeRates[0]
        : basePrice < 700
          ? algorithmParams.largeRates[1]
          : algorithmParams.largeRates[2];
    p3 = floor5;
    p0 = Math.max(floor5, round5(basePrice * (1 + rate)));
    if (p0 === p3 && (p3 + 5 - basePrice) / basePrice <= algorithmParams.largeBumpMaxRate) {
      p0 = p3 + 5;
    }
    p2 = Math.max(p3, Math.min(p0, round5(p3 + (p0 - p3) * algorithmParams.tierRatios.large[0])));
    p1 = Math.max(p2, Math.min(p0, round5(p3 + (p0 - p3) * algorithmParams.tierRatios.large[1])));
  }

  const markupAmounts = [
    round2(p0 - basePrice),
    round2(p1 - basePrice),
    round2(p2 - basePrice),
    round2(p3 - basePrice)
  ];
  const internalPrices = markupAmounts.map((m) => round2(basePrice + m));
  const markupPercents = deriveSafeMarkupPercents(basePrice, floor, markupAmounts);

  const result = {
    skipped: false,
    band,
    isLargeOrder,
    markupAmounts,
    markupPercents,
    _internalPrices: internalPrices,
    _internalFloor: floor,
    _internalBase: basePrice
  };

  assertPricingValid(basePrice, result);
  return result;
}

function assertPricingValid(basePrice, result) {
  if (result.skipped) return;
  const [p0, p1, p2, p3] = result._internalPrices;
  const [m0, m1, m2, m3] = result.markupAmounts;
  const [pct0, pct1, pct2, pct3] = result.markupPercents;
  const floor = computeFloorPrice(basePrice);

  if (!(p0 + 1e-6 >= p1 && p1 + 1e-6 >= p2 && p2 + 1e-6 >= p3)) {
    throw new Error(`定价倒挂断言失败: markups=${JSON.stringify(result.markupAmounts)}`);
  }
  if (!(m0 + 1e-6 >= m1 && m1 + 1e-6 >= m2 && m2 + 1e-6 >= m3 && m3 >= -1e-6)) {
    throw new Error(`加金额倒挂断言失败: markups=${JSON.stringify(result.markupAmounts)}`);
  }
  if (!(pct0 + 1e-6 >= pct1 && pct1 + 1e-6 >= pct2 && pct2 + 1e-6 >= pct3 && pct3 + 1e-6 >= MIN_SAFE_MARGIN_PCT)) {
    throw new Error(`加百分比倒挂或低于保本线断言失败: percents=${JSON.stringify(result.markupPercents)}`);
  }
  if (p3 + 1e-6 < floor) {
    throw new Error(`加金额保本底线断言失败: markup3=${m3}`);
  }
  if (basePrice * (1 + pct3 / 100) + 1e-6 < floor) {
    throw new Error(`加百分比保本底线断言失败: pct3=${pct3}%`);
  }
  if (basePrice >= 180 || p0 >= 190) {
    for (const p of result._internalPrices) {
      if (!isMultipleOf5(p)) {
        throw new Error(`大额 5/0 尾数断言失败: markups=${JSON.stringify(result.markupAmounts)}`);
      }
    }
  }
}

/* ==================== 上游数据拉取与归一化（自动兼容直连与本机代理） ==================== */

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

function requestViaHttpProxy(targetUrl, proxyUrl, headers, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const target = new URL(targetUrl);
    const proxy = new URL(proxyUrl);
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
            method: 'GET',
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
          method: 'GET',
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

async function fetchJson(url, timeoutMs = 15000) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'ai-site-builder/1.2'
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { signal: controller.signal, headers });
  } catch (err) {
    const proxyUrl = detectHttpProxyUrl();
    if (proxyUrl) {
      res = await requestViaHttpProxy(url, proxyUrl, headers, timeoutMs);
    } else {
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${url})`);
  }
  return await res.json();
}

function flattenCategories(nodes, parentName = '', out = []) {
  if (!Array.isArray(nodes)) return out;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    out.push({
      id: Number(node.id),
      name: String(node.name || '').trim(),
      pid: node.pid ? Number(node.pid) : null,
      parentName: parentName || null
    });
    if (Array.isArray(node.children) && node.children.length > 0) {
      flattenCategories(node.children, String(node.name || '').trim(), out);
    }
  }
  return out;
}

function normalizeMatrix(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    if (Array.isArray(raw.cells)) return [raw];
    return Object.values(raw).filter((x) => x && typeof x === 'object' && Array.isArray(x.cells));
  }
  return [];
}

function cleanSpecName(rawSpec) {
  const text = String(rawSpec || '默认规格')
    .replace(/^类型[:：]\s*/, '')
    .trim();
  return text || '默认规格';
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

async function loadFromUpstream(upstream) {
  const catResp = await fetchJson(`${upstream}/user/api/index/data`);
  const allCategories = flattenCategories(catResp.data || []);
  const categoryById = new Map(allCategories.map((c) => [c.id, c]));

  const filteredCategories = allCategories.filter((c) => !c.name.includes('测试'));
  const excludedTestCategories = allCategories.filter((c) => c.name.includes('测试')).length;

  // 先扫描非聚合分类，再扫描聚合分类，确保商品优先归属真实分类
  const orderedCats = [
    ...filteredCategories.filter((c) => !AGGREGATE_CATEGORY_NAMES.has(c.name)),
    ...filteredCategories.filter((c) => AGGREGATE_CATEGORY_NAMES.has(c.name))
  ];

  const uniqueItems = new Map();
  for (const cat of orderedCats) {
    const listResp = await fetchJson(
      `${upstream}/user/api/index/commodity?categoryId=${encodeURIComponent(cat.id)}&page=1&limit=100`
    );
    const rows = Array.isArray(listResp.data) ? listResp.data : [];
    for (const row of rows) {
      const id = Number(row.id);
      if (!Number.isFinite(id)) continue;
      if (!uniqueItems.has(id)) {
        uniqueItems.set(id, {
          id,
          name: String(row.name || '').trim(),
          categoryId: cat.id,
          categoryName: cat.name,
          parentCategoryName: cat.parentName
        });
      }
    }
  }

  const baseItems = Array.from(uniqueItems.values());
  const details = await runPool(baseItems, 5, async (item) => {
    const detailResp = await fetchJson(
      `${upstream}/user/api/index/commodityDetail?commodityId=${encodeURIComponent(item.id)}`
    );
    if (!detailResp || detailResp.code === 0 || !detailResp.data) {
      return { ...item, offline: true, specsRaw: [] };
    }
    const d = detailResp.data;
    const realCat = categoryById.get(Number(d.category_id));
    const categoryName =
      realCat && !AGGREGATE_CATEGORY_NAMES.has(realCat.name) ? realCat.name : item.categoryName;
    const parentCategoryName =
      realCat && !AGGREGATE_CATEGORY_NAMES.has(realCat.name) ? realCat.parentName : item.parentCategoryName;

    return {
      id: item.id,
      name: String(d.name || item.name).trim(),
      categoryId: Number(d.category_id || item.categoryId),
      categoryName,
      parentCategoryName,
      offline: false,
      specsRaw: normalizeMatrix(d.level_price_compare_matrix)
    };
  });

  return {
    source: upstream,
    excludedTestCategories,
    products: details.filter((x) => !x.offline)
  };
}

function loadFromFile(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const products = (raw.products || []).map((p) => ({
    id: Number(p.id),
    name: String(p.name || '').trim(),
    categoryId: Number(p.categoryId || 0),
    categoryName: String(p.categoryName || '默认分类'),
    parentCategoryName: p.parentCategoryName || null,
    offline: false,
    specsRaw: normalizeMatrix(p.specsRaw || p.level_price_compare_matrix || [])
  }));
  return {
    source: `file:${filePath}`,
    excludedTestCategories: 0,
    products
  };
}

/* ==================== 输出 Markdown 与控制台批处理脚本 ==================== */

function formatGlobalMarkupItem(val) {
  const s = String(val).trim();
  return s.endsWith('%') ? `+${s}` : `+¥${s}`;
}

function buildPresetComparison(markupMode = 'amount') {
  return ['balanced', 'low', 'high'].map((k) => {
    const p = PROFILE_PRESETS[k];
    return {
      profile: p.key,
      shortName: p.shortName,
      scene: p.scene,
      globalDefaultMarkup:
        markupMode === 'percent'
          ? p.globalDefaultPct.map((v) => `${formatPctNum(v)}%`)
          : p.globalDefaultAmount.map((v) => `${formatPctNum(v)}`),
      recommendedMarkupDesc: p.recommendedMarkupDesc
    };
  });
}

function buildPricingMarkdown(plan) {
  const { meta, stats, tierNames, products } = plan;
  const globalMarkupStr = meta.globalDefaultMarkup.map(formatGlobalMarkupItem).join(' / ');
  const globalModeTag = meta.markupMode === 'percent' ? '加百分比' : '默认加金额 +¥';
  const lines = [
    `# AI 会员分站双口径加价幅度推荐表`,
    '',
    `> **说明**：由于源头实时价格会随市场动态变动，本表**不展示拿货价**，仅提供可直接填入分站后台的双口径加价幅度推荐——**默认推荐：加金额（+¥，纯数字元）**，附带 **备选参考：加百分比（+%，带 \`%\` 随行就市浮动）**。脚本运行期已在内存中按实时底价完成防亏、0 倒挂与大额 \`5/0\` 尾数校验。`,
    '',
    `- 生成时间：${meta.generatedAt}`,
    `- 实时数据源：${meta.source}`,
    `- **当前所选利润档位**：**${meta.marginProfileLabel}**（${meta.marginProfileTagline}）`,
    `- **默认写入方式**：\`${meta.markupMode}\` — ${meta.markupModeLabel}`,
    `- **后台全局兜底（${globalModeTag}，遵循 renmindeai.com 游客=普通>高级>合伙人逻辑）**：\`${globalMarkupStr}\`（游客 / ${tierNames[0]} / ${tierNames[1]} / ${tierNames[2]}）`,
    `- **双口径幅度概览**：${meta.recommendedMarkupDesc}`,
    `- 覆盖在售商品：**${stats.totalProducts}** 个｜总规格：**${stats.totalSpecs}** 个｜已精配：**${stats.pricedSpecs}** 个｜跳过 ¥9999 占位：**${stats.skippedPlaceholderSpecs}** 个`,
    `- 质量断言：价格倒挂 **${stats.inversionCount}**｜百分比倒挂 **${stats.percentInversionCount}**｜大额 5/0 尾数违例 **${stats.largeOrderRoundingViolations}**｜低于保本底线（金额/百分比） **${stats.belowFloorCount} / ${stats.percentBelowFloorCount}**`
  ];

  if (Array.isArray(meta.warnings) && meta.warnings.length > 0) {
    lines.push('');
    for (const w of meta.warnings) {
      lines.push(`> ${w}`);
    }
  }

  lines.push(
    '',
    '## 一、三大推荐利润档位速览对比（默认按加金额 +¥）',
    '',
    `| 利润档位 | 命令行参数 | 适合场景 | 全局兜底（${globalModeTag}） | 加价幅度参考（+¥ / +%） |`,
    '| --- | --- | --- | --- | --- |'
  );

  for (const preset of meta.presetComparison) {
    const mark = preset.profile === meta.marginProfile ? ' ✅当前' : '';
    lines.push(
      `| **${preset.shortName}**${mark} | \`--margin-profile ${preset.profile}\` | ${preset.scene} | \`${preset.globalDefaultMarkup.map(formatGlobalMarkupItem).join(' / ')}\` | ${preset.recommendedMarkupDesc} |`
    );
  }

  lines.push(
    '',
    '> 也可使用自定义利润档：`--margin-profile custom --retail-margin 15`（快捷期望加价）或 `--margin-profile custom --custom-margins 20,16,10,6`（精确四档）；切换写入方式可加 `--markup-mode amount`（默认固定元）或 `--markup-mode percent`（百分比浮动）。所有档位均强制覆盖支付宝 4% 通道费底线（最低档加价 `>= +5%`）、0 倒挂、大额 `5/0` 尾数。',
    '',
    '## 二、四档价格带双口径加价幅度推荐（当前档位）',
    '',
    '| 价格带 | 方式一：加金额推荐（+¥，后台填纯数字） | 方式二：加百分比推荐（+%，后台填带 `%`） | 选用建议 |',
    '| --- | --- | --- | --- |'
  );

  for (const b of meta.bandRecommendations) {
    lines.push(`| **${b.band}** | ${b.amountRecommend} | ${b.percentRecommend} | ${b.tip} |`);
  }

  lines.push(
    '',
    '## 三、全站逐品/多规格双口径加价幅度推荐明细表',
    '',
    `> 列顺序均为：**游客 / ${tierNames[0]} / ${tierNames[1]} / ${tierNames[2]}**；发卡后台「规格定价」输入框同时支持填纯数字（加金额，单位元）或带 \`%\`（加百分比），请务必显式填满全部 4 档防倒挂。`,
    '',
    `| ID | 分类 | 商品名称 | 规格 | 加金额推荐 (+¥：游/普/高/合) | 加百分比推荐 (+%：游/普/高/合) | 策略档位 |`,
    '| --- | --- | --- | --- | --- | --- | --- |'
  );

  for (const p of products) {
    const catDisp = p.parentCategoryName ? `${p.parentCategoryName} / ${p.categoryName}` : p.categoryName;
    for (const s of p.specs) {
      if (s.skipped) {
        lines.push(
          `| ${p.id} | ${catDisp} | ${p.name.replace(/\|/g, '｜')} | ${s.specName.replace(/\|/g, '｜')} | 跳过 | 跳过 | ${s.reason} |`
        );
      } else {
        const amtStr = s.markupAmountLabels.join(' / ');
        const pctStr = s.markupPercentLabels.join(' / ');
        lines.push(
          `| ${p.id} | ${catDisp} | ${p.name.replace(/\|/g, '｜')} | ${s.specName.replace(/\|/g, '｜')} | ${amtStr} | ${pctStr} | ${s.band} |`
        );
      }
    }
  }
  return lines.join('\n') + '\n';
}

function buildConsoleApplyPricingJs(plan, algorithmParams) {
  const compactPlan = plan.products.map((p) => ({
    id: p.id,
    name: p.name,
    categoryName: p.categoryName,
    parentCategoryName: p.parentCategoryName,
    specs: p.specs.map((s) => ({
      specName: s.specName,
      skipped: s.skipped,
      markupAmounts: s.markupAmounts || null,
      markupPercents: s.markupPercents || null
    }))
  }));

  const readableConfig = {
    marginProfile: plan.meta.marginProfile,
    marginProfileLabel: plan.meta.marginProfileLabel,
    marginProfileTagline: plan.meta.marginProfileTagline,
    markupMode: plan.meta.markupMode,
    markupModeLabel: plan.meta.markupModeLabel,
    recommendedMarkupDesc: plan.meta.recommendedMarkupDesc,
    globalDefaultMarkup: plan.meta.globalDefaultMarkup,
    tierNames: plan.tierNames,
    warnings: plan.meta.warnings,
    algorithmParams
  };

  const configJson = JSON.stringify(readableConfig, null, 2);
  const productsJson = JSON.stringify(compactPlan, null, 2);

  return `/**
 * AI 会员分站｜全局兜底加价 + 隐藏测试类 + 双口径逐品防倒挂精配一键批处理脚本（Mode B）
 * 适用页面：https://www.renmindeai.com/user/business/masterProducts
 * 当前利润档位：${plan.meta.marginProfileLabel}
 * 默认写入方式：${plan.meta.markupMode}（${plan.meta.markupModeLabel}）
 * 后台全局兜底：${plan.meta.globalDefaultMarkup.map(formatGlobalMarkupItem).join(' / ')}
 * 核心保障：
 *   1. 内置与 generate_pricing.mjs 完全一致的双口径防亏防倒挂动态算法（运行期仅在内存中读取实时底价算价，绝不打印或存储拿货价）
 *   2. 同时支持「加金额（amount，填固定元如 15.00）」与「加百分比（percent，填比例如 8.5%）」一键切换写入
 *   3. 严格匹配后台精确命名："<specName>游客加价"（无空格）与 "<specName> <档位名>加价"（1 个空格）
 *   4. 4 档全显式填满防继承倒挂；自动跳过 ¥9999 占位规格；大额 100% 5/0 尾数
 * 安全声明：仅读写当前页面表单，不碰密码与 Cookie，不向任何外部地址发送请求。
 */
(() => {
  /* ---------- 当前定价档位与写入方式配置 ---------- */
  const PRICING_CONFIG = ${configJson};

  const MIN_SAFE_MARGIN_PCT = ${MIN_SAFE_MARGIN_PCT};
  const TIER_NAMES = PRICING_CONFIG.tierNames;
  const DEFAULT_GLOBAL_MARKUP = PRICING_CONFIG.globalDefaultMarkup;
  const DEFAULT_MARKUP_MODE = PRICING_CONFIG.markupMode || 'amount';
  const ALGORITHM_PARAMS = PRICING_CONFIG.algorithmParams;
  const PROGRESS_KEY = 'ai_site_builder_pricing_progress_v2';
  const PRICING_PLAN = ${productsJson};

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- 与 generate_pricing.mjs 同源的双口径防亏防倒挂动态算法 ---------- */
  function round1(n) {
    return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
  }
  function ceil1(n) {
    return Math.ceil((Number(n) - 1e-9) * 10) / 10;
  }
  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }
  function formatPctNum(n) {
    const r = round1(n);
    return Number.isInteger(r) ? String(r) : String(r);
  }
  function roundHalf(n) {
    return Math.round(n * 2) / 2;
  }
  function ceilHalf(n) {
    return Math.ceil((n - 1e-9) * 2) / 2;
  }
  function round5(n) {
    return Math.round(n / 5) * 5;
  }
  function ceil5(n) {
    return Math.ceil((n - 1e-9) / 5) * 5;
  }
  function isMultipleOf5(n) {
    const r = Math.round(n);
    return Math.abs(n - r) < 1e-6 && r % 5 === 0;
  }
  function computeFloorPrice(basePrice) {
    return round2(Math.max(basePrice * 1.05, basePrice + (basePrice < 10 ? 1.0 : 0.5)));
  }
  function deriveSafeMarkupPercents(basePrice, floor, markupAmounts) {
    const minPctForFloor = Math.max(MIN_SAFE_MARGIN_PCT, ceil1(((floor - basePrice) / basePrice) * 100));
    const pct3 = Math.max(minPctForFloor, ceil1((markupAmounts[3] / basePrice) * 100));
    const pct2 = Math.max(pct3, round1((markupAmounts[2] / basePrice) * 100));
    const pct1 = Math.max(pct2, round1((markupAmounts[1] / basePrice) * 100));
    const pct0 = Math.max(pct1, round1((markupAmounts[0] / basePrice) * 100));
    return [pct0, pct1, pct2, pct3];
  }

  function computeSpecPricing(rawBasePrice) {
    const basePrice = round2(Number(rawBasePrice));
    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      throw new Error('非法实时基准价');
    }
    if (basePrice >= 9999) {
      return { skipped: true };
    }
    const floor = computeFloorPrice(basePrice);
    let p0;
    let p1;
    let p2;
    let p3;

    if (ALGORITHM_PARAMS.mode === 'custom') {
      const [r0, r1, r2, r3] = ALGORITHM_PARAMS.globalDefaultPct.map((v) => v / 100);
      if (basePrice < 80) {
        p3 = round2(Math.max(floor, ceilHalf(Math.max(floor, basePrice * (1 + r3)))));
        p0 = round2(Math.max(p3, roundHalf(basePrice * (1 + r0))));
        p2 = round2(Math.max(p3, Math.min(p0, roundHalf(basePrice * (1 + r2)))));
        p1 = round2(Math.max(p2, Math.min(p0, roundHalf(basePrice * (1 + r1)))));
      } else if (basePrice < 180) {
        p3 = round2(Math.max(floor, Math.ceil(Math.max(floor, basePrice * (1 + r3)))));
        p0 = round2(Math.max(p3, Math.round(basePrice * (1 + r0))));
        p2 = round2(Math.max(p3, Math.min(p0, Math.round(basePrice * (1 + r2)))));
        p1 = round2(Math.max(p2, Math.min(p0, Math.round(basePrice * (1 + r1)))));
      } else {
        p0 = 190;
      }

      if (basePrice >= 180 || p0 >= 190) {
        const floor5 = ceil5(floor);
        p3 = Math.max(floor5, round5(basePrice * (1 + r3)));
        p0 = Math.max(p3, round5(basePrice * (1 + r0)));
        p2 = Math.max(p3, Math.min(p0, round5(basePrice * (1 + r2))));
        p1 = Math.max(p2, Math.min(p0, round5(basePrice * (1 + r1))));
      }
    } else {
      const p3MinRate = ALGORITHM_PARAMS.globalDefaultPct[3] / 100;
      const effectiveFloor = round2(Math.max(floor, basePrice * (1 + p3MinRate)));

      if (basePrice < 15) {
        const guestAdd =
          basePrice < 5
            ? ALGORITHM_PARAMS.smallAdds[0]
            : basePrice < 10
              ? ALGORITHM_PARAMS.smallAdds[1]
              : ALGORITHM_PARAMS.smallAdds[2];
        p0 = Math.max(Math.ceil(basePrice + guestAdd), Math.ceil(effectiveFloor));
        p3 = round2(
          Math.min(p0, Math.max(effectiveFloor, ceilHalf(basePrice + (p0 - basePrice) * ALGORITHM_PARAMS.tierRatios.small[0])))
        );
        p2 = round2(
          Math.max(p3, Math.min(p0, roundHalf(basePrice + (p0 - basePrice) * ALGORITHM_PARAMS.tierRatios.small[1])))
        );
        p1 = round2(Math.max(p2, Math.min(p0, roundHalf(p0 - 1))));
      } else if (basePrice < 80) {
        const rate = basePrice < 40 ? ALGORITHM_PARAMS.midRates[0] : ALGORITHM_PARAMS.midRates[1];
        const rawAdd = Math.min(basePrice * rate, ALGORITHM_PARAMS.midCap);
        p3 = round2(Math.max(effectiveFloor, ceilHalf(effectiveFloor)));
        p0 = round2(Math.max(p3, roundHalf(basePrice + rawAdd)));
        p2 = round2(Math.max(p3, Math.min(p0, roundHalf(p3 + (p0 - p3) * ALGORITHM_PARAMS.tierRatios.mid[0]))));
        p1 = round2(Math.max(p2, Math.min(p0, roundHalf(p3 + (p0 - p3) * ALGORITHM_PARAMS.tierRatios.mid[1]))));
      } else if (basePrice < 180) {
        const rate = basePrice < 130 ? ALGORITHM_PARAMS.upperMidRates[0] : ALGORITHM_PARAMS.upperMidRates[1];
        p3 = round2(Math.max(effectiveFloor, Math.ceil(effectiveFloor)));
        p0 = round2(Math.max(p3, Math.round(basePrice * (1 + rate))));
        p2 = round2(
          Math.max(p3, Math.min(p0, Math.round(p3 + (p0 - p3) * ALGORITHM_PARAMS.tierRatios.upperMid[0])))
        );
        p1 = round2(
          Math.max(p2, Math.min(p0, Math.round(p3 + (p0 - p3) * ALGORITHM_PARAMS.tierRatios.upperMid[1])))
        );
      } else {
        p0 = 190;
      }

      if (basePrice >= 180 || p0 >= 190) {
        const floor5 = ceil5(effectiveFloor);
        const rate =
          basePrice < 300
            ? ALGORITHM_PARAMS.largeRates[0]
            : basePrice < 700
              ? ALGORITHM_PARAMS.largeRates[1]
              : ALGORITHM_PARAMS.largeRates[2];
        p3 = floor5;
        p0 = Math.max(floor5, round5(basePrice * (1 + rate)));
        if (p0 === p3 && (p3 + 5 - basePrice) / basePrice <= ALGORITHM_PARAMS.largeBumpMaxRate) p0 = p3 + 5;
        p2 = Math.max(p3, Math.min(p0, round5(p3 + (p0 - p3) * ALGORITHM_PARAMS.tierRatios.large[0])));
        p1 = Math.max(p2, Math.min(p0, round5(p3 + (p0 - p3) * ALGORITHM_PARAMS.tierRatios.large[1])));
      }
    }

    const markupAmounts = [
      round2(p0 - basePrice),
      round2(p1 - basePrice),
      round2(p2 - basePrice),
      round2(p3 - basePrice)
    ];
    const prices = markupAmounts.map((m) => round2(basePrice + m));
    const markupPercents = deriveSafeMarkupPercents(basePrice, floor, markupAmounts);

    if (!(prices[0] + 1e-6 >= prices[1] && prices[1] + 1e-6 >= prices[2] && prices[2] + 1e-6 >= prices[3])) {
      throw new Error('防倒挂断言失败');
    }
    if (prices[3] + 1e-6 < floor || basePrice * (1 + markupPercents[3] / 100) + 1e-6 < floor) {
      throw new Error('保本底线断言失败');
    }
    if (basePrice >= 180 || prices[0] >= 190) {
      for (const p of prices) {
        if (!isMultipleOf5(p)) {
          throw new Error('大额5/0尾数断言失败');
        }
      }
    }
    return { skipped: false, markupAmounts, markupPercents };
  }

  /* ---------- DOM 工具函数（极速轮询 + 分类去重） ---------- */
  async function waitFor(predicate, timeoutMs = 2500, stepMs = 30) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const res = predicate();
        if (res) return res;
      } catch {
        // ignore transient DOM error
      }
      await sleep(stepMs);
    }
    return null;
  }

  function setNativeValue(el, value) {
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(el, String(value));
    else el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function isVisible(el) {
    return Boolean(el && (el.offsetParent !== null || el.getClientRects().length > 0));
  }

  function findVisibleByText(selector, matcher) {
    const els = Array.from(document.querySelectorAll(selector)).filter(isVisible);
    return els.find((el) => {
      const txt = (el.textContent || el.value || '').trim();
      return typeof matcher === 'function' ? matcher(txt, el) : txt === matcher;
    });
  }

  function getCategoryButtons() {
    const nav =
      document.querySelector('nav[aria-label*="商品分类"], [role="navigation"][aria-label*="商品分类"]') ||
      document;
    return Array.from(nav.querySelectorAll('button, a')).filter(isVisible);
  }

  function getVisibleModal() {
    return Array.from(document.querySelectorAll('.layui-layer, .modal.show, [role="dialog"]')).find(isVisible) || null;
  }

  let currentCategoryKey = '';
  async function selectCategory(categoryName, parentCategoryName, delayMs = 180) {
    const key = \`\${parentCategoryName || ''}::\${categoryName}\`;
    if (currentCategoryKey === key) return true;
    if (parentCategoryName) {
      const expandBtn = getCategoryButtons().find((el) => {
        const label = (el.getAttribute('aria-label') || el.textContent || '').trim();
        return label.includes(\`展开\${parentCategoryName}\`);
      });
      if (expandBtn) {
        expandBtn.click();
        await sleep(120);
      }
    }

    const btn = getCategoryButtons().find((el) => {
      const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      return txt === categoryName || txt.startsWith(\`\${categoryName} \`);
    });
    if (!btn) return false;
    btn.click();
    currentCategoryKey = key;
    await sleep(delayMs);
    await waitFor(() => document.querySelectorAll('tbody tr').length > 0, 1800, 30);
    return true;
  }

  function findSpecInput(modal, exactLabel) {
    const inputs = Array.from(modal.querySelectorAll('input')).filter(
      (el) => el.type !== 'hidden' && el.type !== 'checkbox' && el.type !== 'radio'
    );
    const direct = inputs.find((el) => {
      const a = (el.getAttribute('aria-label') || '').trim();
      const t = (el.getAttribute('title') || '').trim();
      const p = (el.getAttribute('placeholder') || '').trim();
      return a === exactLabel || t === exactLabel || p === exactLabel;
    });
    if (direct) return direct;
    return (
      inputs.find((el) => {
        const lbl =
          (el.id && modal.querySelector(\`label[for="\${CSS.escape(el.id)}"]\`)?.textContent) ||
          el.closest('label, td, .layui-form-item')?.textContent ||
          '';
        return lbl.replace(/\\s+/g, ' ').trim().includes(exactLabel);
      }) || null
    );
  }

  // 仅在内存中读取当前弹窗行的实时基准价用于动态算价，绝不对外展示或记录
  function tryReadLiveBasePriceInMemory(inputEl) {
    const row = inputEl?.closest('tr, .spec-item, .layui-form-item');
    if (!row) return null;
    const text = (row.textContent || '').replace(/\\s+/g, ' ');
    const m = text.match(/(?:进价|拿货价|成本|主站价|原价)[：:\\s¥￥]*(\\d+(?:\\.\\d+)?)/);
    if (m) return Number(m[1]);
    return null;
  }

  function formatInputValues(markupAmounts, markupPercents, markupMode) {
    if (markupMode === 'percent') {
      return markupPercents.map((p) => \`\${formatPctNum(p)}%\`);
    }
    return markupAmounts.map((m) => round2(m).toFixed(2));
  }

  /* ---------- 1. 一键设置全局默认加价（按当前所选利润档位，加百分比兜底） ---------- */
  async function setGlobalDefaultMarkup() {
    const trigger = findVisibleByText('button, a', (t) => t.includes('默认加价设置'));
    if (!trigger) {
      console.error('[ai-site-builder] 未找到【默认加价设置】按钮，请确认位于 /user/business/masterProducts');
      return false;
    }
    trigger.click();
    await sleep(450);

    const inputs = Array.from(document.querySelectorAll('input')).filter(
      (el) => isVisible(el) && (el.getAttribute('placeholder') || '').includes('例如 10% 或 2')
    );
    if (inputs.length < 4) {
      console.error(\`[ai-site-builder] 预期找到 4 个默认加价输入框，实际找到 \${inputs.length} 个。\`);
      return false;
    }
    for (let i = 0; i < 4; i++) {
      setNativeValue(inputs[i], DEFAULT_GLOBAL_MARKUP[i]);
    }
    await sleep(200);

    const saveLink = findVisibleByText('a, button', '保存');
    if (!saveLink) {
      console.error('[ai-site-builder] 未找到弹窗【保存】链接按钮，请手动点击保存。');
      return false;
    }
    saveLink.click();
    await sleep(400);
    console.log(
      \`%c[ai-site-builder] 全局默认加价已设为 \${DEFAULT_GLOBAL_MARKUP.map((x) => \`+\${x}\`).join(' / ')}（\${PRICING_CONFIG.marginProfileLabel}）！\`,
      'color:#16a34a;font-weight:bold;'
    );
    return true;
  }

  /* ---------- 2. 一键隐藏「测试」分类全部商品 ---------- */
  async function hideTestCategory() {
    const ok = await selectCategory('测试', null, 500);
    if (!ok) {
      console.warn('[ai-site-builder] 左侧未找到【测试】分类（可能已无测试商品）。');
      return { foundCategory: false, closedCount: 0 };
    }
    let closedCount = 0;
    const switches = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter((cb) => {
      const tr = cb.closest('tr');
      return Boolean(tr && isVisible(tr));
    });
    for (const cb of switches) {
      if (cb.checked) {
        const layuiSwitch = cb.nextElementSibling?.classList?.contains('layui-form-switch')
          ? cb.nextElementSibling
          : cb.closest('td')?.querySelector('.layui-form-switch');
        if (layuiSwitch) layuiSwitch.click();
        else cb.click();
        closedCount++;
        await sleep(300);
      }
    }
    console.log(
      \`%c[ai-site-builder] 已关闭「测试」分类下 \${closedCount} 个商品开关，请刷新页面核验全部为关闭状态。\`,
      'color:#16a34a;font-weight:bold;'
    );
    return { foundCategory: true, closedCount };
  }

  /* ---------- 3. 极速批量精配改价（按分类免重复搜索 + DOM 就绪轮询 + 自动跳过已一致项） ---------- */
  async function applyPricingBatch({
    dryRun = true,
    startIndex = 0,
    limit = PRICING_PLAN.length,
    useLiveBase = true,
    markupMode = DEFAULT_MARKUP_MODE,
    skipIfUnchanged = true,
    delayMs = 150
  } = {}) {
    const mode = markupMode === 'percent' ? 'percent' : 'amount';
    const endIndex = Math.min(PRICING_PLAN.length, startIndex + limit);
    const summary = [];
    const t0 = Date.now();
    currentCategoryKey = '';

    console.log(
      \`[ai-site-builder] 极速模式启动｜档位：\${PRICING_CONFIG.marginProfileLabel}｜写入方式：\${mode === 'percent' ? '加百分比 (+%)' : '加金额 (+¥)'}｜第 \${startIndex} ~ \${endIndex - 1} 个商品（共 \${PRICING_PLAN.length} 个），dryRun=\${dryRun}\`
    );

    for (let i = startIndex; i < endIndex; i++) {
      const product = PRICING_PLAN[i];
      const activeSpecs = product.specs.filter((s) => !s.skipped);
      if (activeSpecs.length === 0) {
        summary.push({
          id: product.id,
          name: product.name,
          mode,
          markupAmount: '-',
          markupPercent: '-',
          status: 'skip(全部为占位规格)'
        });
        continue;
      }

      const catOk = await selectCategory(product.categoryName, product.parentCategoryName, delayMs);
      if (!catOk) {
        summary.push({
          id: product.id,
          name: product.name,
          mode,
          markupAmount: '-',
          markupPercent: '-',
          status: \`warn(未找到分类:\${product.categoryName})\`
        });
        continue;
      }

      const idRegex = new RegExp(\`ID\\\\s*\${product.id}\\\\b\`);
      // 优先直接在当前分类已展示表格行中命中，免去每次重复搜索的漫长等待
      let targetRow = Array.from(document.querySelectorAll('tr')).find(
        (tr) => isVisible(tr) && idRegex.test(tr.textContent || '')
      );

      if (!targetRow) {
        const searchBox = Array.from(document.querySelectorAll('input[type="search"], input[type="text"]')).find(
          (el) =>
            isVisible(el) &&
            ((el.getAttribute('placeholder') || '').includes('搜索商品名称或ID') ||
              (el.getAttribute('aria-label') || '').includes('搜索商品名称或ID'))
        );
        const searchBtn = findVisibleByText('button, a', '搜索商品');
        if (searchBox && searchBtn) {
          setNativeValue(searchBox, String(product.id));
          searchBtn.click();
          targetRow = await waitFor(
            () => Array.from(document.querySelectorAll('tr')).find((tr) => isVisible(tr) && idRegex.test(tr.textContent || '')),
            1800,
            30
          );
          currentCategoryKey = ''; // 搜索后列表已被筛选，下个商品需重切分类恢复全列表
        }
      }

      if (!targetRow) {
        summary.push({
          id: product.id,
          name: product.name,
          mode,
          markupAmount: '-',
          markupPercent: '-',
          status: 'skip(当前分类未匹配到精确ID)'
        });
        continue;
      }

      const priceBtn = Array.from(targetRow.querySelectorAll('button, a')).find(
        (el) => (el.textContent || '').trim() === '规格定价'
      );
      if (!priceBtn) {
        summary.push({
          id: product.id,
          name: product.name,
          mode,
          markupAmount: '-',
          markupPercent: '-',
          status: 'warn(行内无规格定价按钮)'
        });
        continue;
      }
      priceBtn.click();
      const modal =
        (await waitFor(() => {
          const m = getVisibleModal();
          return m && m.querySelectorAll('input').length >= 4 ? m : null;
        }, 2200, 30)) || document;

      let filledSpecs = 0;
      let changedAny = false;
      let previewAmounts = null;
      let previewPercents = null;

      for (const spec of activeSpecs) {
        const labels = [
          \`\${spec.specName}游客加价\`,
          \`\${spec.specName} \${TIER_NAMES[0]}加价\`,
          \`\${spec.specName} \${TIER_NAMES[1]}加价\`,
          \`\${spec.specName} \${TIER_NAMES[2]}加价\`
        ];
        const inputs = labels.map((lbl) => findSpecInput(modal, lbl));
        if (inputs.some((x) => !x)) {
          console.warn(\`[ai-site-builder] ID \${product.id} 规格「\${spec.specName}」未找齐 4 个输入框:\`, labels);
          continue;
        }

        let chosenAmounts = spec.markupAmounts;
        let chosenPercents = spec.markupPercents;
        if (useLiveBase) {
          const liveBase = tryReadLiveBasePriceInMemory(inputs[0]);
          if (liveBase && liveBase < 9999) {
            const liveRes = computeSpecPricing(liveBase);
            if (!liveRes.skipped) {
              chosenAmounts = liveRes.markupAmounts;
              chosenPercents = liveRes.markupPercents;
            }
          }
        }

        if (!previewAmounts) {
          previewAmounts = chosenAmounts.map((m) => \`+¥\${round2(m).toFixed(2)}\`).join('/');
          previewPercents = chosenPercents.map((p) => \`+\${formatPctNum(p)}%\`).join('/');
        }

        const valuesToWrite = formatInputValues(chosenAmounts, chosenPercents, mode);
        const alreadySame = inputs.every((inp, idx) => {
          const cur = String(inp.value || '').trim();
          const tgt = String(valuesToWrite[idx]).trim();
          if (cur === tgt) return true;
          return !cur.endsWith('%') && !tgt.endsWith('%') && Number.isFinite(Number(cur)) && Math.abs(Number(cur) - Number(tgt)) < 1e-4;
        });
        if (!alreadySame) changedAny = true;

        if (!dryRun && (!skipIfUnchanged || !alreadySame)) {
          for (let k = 0; k < 4; k++) {
            setNativeValue(inputs[k], valuesToWrite[k]);
          }
        }
        filledSpecs++;
      }

      if (dryRun || (skipIfUnchanged && !changedAny && filledSpecs > 0)) {
        const closeBtn = modal.querySelector('.layui-layer-close, button[aria-label="Close"], .close') || findVisibleByText('a, button', '取消');
        if (closeBtn) closeBtn.click();
        await waitFor(() => !getVisibleModal(), 1200, 25);
        summary.push({
          id: product.id,
          name: product.name,
          mode,
          markupAmount: previewAmounts || '-',
          markupPercent: previewPercents || '-',
          status: dryRun ? \`dryRun(就绪 \${filledSpecs}/\${activeSpecs.length})\` : 'skip(已一致免重复保存)'
        });
        if (!dryRun) {
          localStorage.setItem(PROGRESS_KEY, JSON.stringify({ nextIndex: i + 1, updatedAt: new Date().toISOString() }));
        }
      } else {
        const saveLink = findVisibleByText('a, button', '保存');
        if (saveLink && filledSpecs > 0) {
          saveLink.click();
          await waitFor(() => !getVisibleModal(), 2500, 30);
          localStorage.setItem(PROGRESS_KEY, JSON.stringify({ nextIndex: i + 1, updatedAt: new Date().toISOString() }));
          summary.push({
            id: product.id,
            name: product.name,
            mode,
            markupAmount: previewAmounts || '-',
            markupPercent: previewPercents || '-',
            status: \`saved(\${filledSpecs}/\${activeSpecs.length})\`
          });
        } else {
          const closeBtn = modal.querySelector('.layui-layer-close, button[aria-label="Close"], .close') || findVisibleByText('a, button', '取消');
          if (closeBtn) closeBtn.click();
          await waitFor(() => !getVisibleModal(), 1200, 25);
          summary.push({
            id: product.id,
            name: product.name,
            mode,
            markupAmount: previewAmounts || '-',
            markupPercent: previewPercents || '-',
            status: 'warn(未保存)'
          });
        }
      }
    }

    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    console.table(summary);
    if (!dryRun && endIndex < PRICING_PLAN.length) {
      console.log(
        \`%c[ai-site-builder] 本批耗时 \${sec}s！继续下一批请执行：await window.__AI_SITE_PRICING__.resume({ limit: \${limit}, markupMode: '\${mode}' })\`,
        'color:#2563eb;font-weight:bold;'
      );
    } else if (!dryRun) {
      console.log(\`%c[ai-site-builder] 全部商品已极速处理完毕（总耗时 \${sec}s）！请运行 audit_site.mjs 进行上线验收。\`, 'color:#16a34a;font-weight:bold;');
    }
    return summary;
  }

  /* ---------- 4. 一键极速跑完全流程（全局兜底 + 隐藏测试 + 全站精配） ---------- */
  async function applyAllFast({ markupMode = DEFAULT_MARKUP_MODE, useLiveBase = true, skipIfUnchanged = true } = {}) {
    await setGlobalDefaultMarkup();
    await hideTestCategory();
    return applyPricingBatch({
      dryRun: false,
      startIndex: 0,
      limit: PRICING_PLAN.length,
      useLiveBase,
      markupMode,
      skipIfUnchanged
    });
  }

  async function resume({ dryRun = false, limit = PRICING_PLAN.length, useLiveBase = true, markupMode = DEFAULT_MARKUP_MODE } = {}) {
    let nextIndex = 0;
    try {
      const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
      if (Number.isInteger(saved.nextIndex)) nextIndex = saved.nextIndex;
    } catch {
      nextIndex = 0;
    }
    return applyPricingBatch({ dryRun, startIndex: nextIndex, limit, useLiveBase, markupMode });
  }

  function resetProgress() {
    localStorage.removeItem(PROGRESS_KEY);
    console.log('[ai-site-builder] 已重置断点续跑进度。');
  }

  window.__AI_SITE_PRICING__ = {
    config: PRICING_CONFIG,
    plan: PRICING_PLAN,
    computeSpecPricing,
    setGlobalDefaultMarkup,
    hideTestCategory,
    applyPricingBatch,
    applyAllFast,
    resume,
    resetProgress
  };

  console.log(
    \`%c[ai-site-builder] 极速批量改价助手已就绪（档位：\${PRICING_CONFIG.marginProfileLabel}｜默认写入：\${DEFAULT_MARKUP_MODE === 'percent' ? '加百分比 (+%)' : '加金额 (+¥)'}｜全局兜底：\${DEFAULT_GLOBAL_MARKUP.map((x) => String(x).endsWith('%') ? \`+\${x}\` : \`+¥\${x}\`).join(' / ')}｜共 \${PRICING_PLAN.length} 个商品）！\\n\` +
      '🚀 一键全自动极速完成（推荐，约 15~25 秒跑完）：await window.__AI_SITE_PRICING__.applyAllFast()\\n' +
      '或分步执行：\\n' +
      '1) 全局兜底：await window.__AI_SITE_PRICING__.setGlobalDefaultMarkup()\\n' +
      '2) 隐藏测试：await window.__AI_SITE_PRICING__.hideTestCategory()\\n' +
      '3) 预览前5个：await window.__AI_SITE_PRICING__.applyPricingBatch({ dryRun: true, limit: 5 })\\n' +
      '4) 全量极速写入：await window.__AI_SITE_PRICING__.applyPricingBatch({ dryRun: false })',
    'color:#16a34a;font-weight:bold;'
  );
})();
`;
}

function printDualPreviewToConsole(plan) {
  const flatSpecs = [];
  for (const p of plan.products) {
    for (const s of p.specs) {
      if (!s.skipped) {
        flatSpecs.push({
          id: p.id,
          name: p.name,
          specName: s.specName,
          band: s.band,
          amountStr: s.markupAmountLabels.join(' / '),
          percentStr: s.markupPercentLabels.join(' / ')
        });
      }
    }
  }
  if (flatSpecs.length === 0) return;

  // 尽量覆盖不同策略档位抽样展示，最多 8 条（绝不打印拿货价）
  const seenBands = new Set();
  const sample = [];
  for (const row of flatSpecs) {
    if (!seenBands.has(row.band) && sample.length < 8) {
      seenBands.add(row.band);
      sample.push(row);
    }
  }
  for (const row of flatSpecs) {
    if (sample.length >= 8) break;
    if (!sample.includes(row)) sample.push(row);
  }

  console.log('\n📊 双口径加价幅度抽样预览（游客 / 普通 / 高级 / 合伙人，不展示拿货价）：');
  for (const row of sample) {
    const label = `${row.name}${row.specName === '默认规格' ? '' : ` [${row.specName}]`}`;
    console.log(`   • #${row.id} ${label}（${row.band}）`);
    console.log(`     加金额：${row.amountStr}  ｜  加百分比：${row.percentStr}`);
  }
}

async function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      printHelp();
      process.exit(0);
    }

    const profile = resolveMarginProfile(opts);
    for (const w of profile.warnings) {
      console.warn(w);
    }

    const tierNames = [opts.tier1Name, opts.tier2Name, opts.tier3Name];
    let sourceLabel = '';
    const stats = {
      totalProducts: 0,
      totalSpecs: 0,
      pricedSpecs: 0,
      skippedPlaceholderSpecs: 0,
      excludedTestCategories: 0,
      inversionCount: 0,
      percentInversionCount: 0,
      largeOrderRoundingViolations: 0,
      belowFloorCount: 0,
      percentBelowFloorCount: 0
    };

    const pricedProducts = [];
    if (opts.presetOnly) {
      if (!fs.existsSync(PRESET_TEMPLATE_PATH)) {
        throw new Error(`未找到 1:1 预置模板: ${PRESET_TEMPLATE_PATH}`);
      }
      const preset = JSON.parse(fs.readFileSync(PRESET_TEMPLATE_PATH, 'utf8'));
      sourceLabel = `1:1 预置模板 (${path.basename(PRESET_TEMPLATE_PATH)})`;
      if (Array.isArray(preset.globalDefaultMarkup) && preset.globalDefaultMarkup.length === 4 && opts.markupMode !== 'percent') {
        profile.globalDefaultMarkup = preset.globalDefaultMarkup.map((x) => String(x).replace(/\.00$/, ''));
      }
      for (const p of preset.products || []) {
        const specs = [];
        for (const s of p.specs || []) {
          stats.totalSpecs++;
          if (s.skipped) {
            stats.skippedPlaceholderSpecs++;
            specs.push({
              specName: s.specName,
              rawSpec: s.specName,
              skipped: true,
              reason: '占位指引规格(>=9999)'
            });
            continue;
          }
          const markupAmounts = s.markupAmounts;
          const markupPercents = s.markupPercents || [10, 10, 7, 5];
          const markupAmountLabels = markupAmounts.map(formatAmountLabel);
          const markupPercentLabels = markupPercents.map(formatPercentLabel);
          const applyValues =
            opts.markupMode === 'percent'
              ? markupPercents.map((v) => `${formatPctNum(v)}%`)
              : markupAmounts.map((m) => round2(m).toFixed(2));
          stats.pricedSpecs++;
          specs.push({
            specName: s.specName,
            rawSpec: s.specName,
            skipped: false,
            band: s.band || '预置1:1',
            isLargeOrder: Boolean(s.isLargeOrder),
            markupAmounts,
            markupPercents,
            markupAmountLabels,
            markupPercentLabels,
            applyValues
          });
        }
        if (specs.length > 0) {
          stats.totalProducts++;
          pricedProducts.push({
            id: p.id,
            name: p.name,
            categoryId: null,
            categoryName: p.categoryName,
            parentCategoryName: p.parentCategoryName || null,
            specs
          });
        }
      }
    } else {
      const catalog = opts.fromFile
        ? loadFromFile(opts.fromFile)
        : await loadFromUpstream(opts.upstream);
      sourceLabel = catalog.source;
      stats.excludedTestCategories = catalog.excludedTestCategories;

      for (const product of catalog.products) {
        const specs = [];
        for (const row of product.specsRaw) {
          const specName = cleanSpecName(row.spec);
          const cells = Array.isArray(row.cells) ? row.cells : [];
          const upstreamPrices = cells.map((c) => Number(c?.price)).filter((n) => Number.isFinite(n));
          if (upstreamPrices.length === 0) continue;

          // 仅在内存中读取上游最低有效档位作为实时基准价参与防亏算价，绝不写入任何输出报表
          const internalBasePrice =
            upstreamPrices.length >= 4 ? upstreamPrices[3] : Math.min(...upstreamPrices);

          stats.totalSpecs++;
          const computed = computeSpecPricing(internalBasePrice, profile.algorithmParams);
          if (computed.skipped) {
            stats.skippedPlaceholderSpecs++;
            specs.push({
              specName,
              rawSpec: row.spec || '默认规格',
              skipped: true,
              reason: computed.reason
            });
            continue;
          }

          const [p0, p1, p2, p3] = computed._internalPrices;
          const [pct0, pct1, pct2, pct3] = computed.markupPercents;
          if (!(p0 >= p1 && p1 >= p2 && p2 >= p3)) stats.inversionCount++;
          if (!(pct0 >= pct1 && pct1 >= pct2 && pct2 >= pct3 && pct3 >= MIN_SAFE_MARGIN_PCT)) {
            stats.percentInversionCount++;
          }
          if (p3 + 1e-6 < computed._internalFloor) stats.belowFloorCount++;
          if (computed._internalBase * (1 + pct3 / 100) + 1e-6 < computed._internalFloor) {
            stats.percentBelowFloorCount++;
          }
          if (computed._internalBase >= 180 || p0 >= 190) {
            if (!computed._internalPrices.every(isMultipleOf5)) stats.largeOrderRoundingViolations++;
          }

          const markupAmountLabels = computed.markupAmounts.map(formatAmountLabel);
          const markupPercentLabels = computed.markupPercents.map(formatPercentLabel);
          const applyValues =
            opts.markupMode === 'percent'
              ? computed.markupPercents.map((p) => `${formatPctNum(p)}%`)
              : computed.markupAmounts.map((m) => round2(m).toFixed(2));

          stats.pricedSpecs++;
          specs.push({
            specName,
            rawSpec: row.spec || '默认规格',
            skipped: false,
            band: computed.band,
            isLargeOrder: computed.isLargeOrder,
            markupAmounts: computed.markupAmounts,
            markupPercents: computed.markupPercents,
            markupAmountLabels,
            markupPercentLabels,
            applyValues
          });
        }

        if (specs.length > 0) {
          stats.totalProducts++;
          pricedProducts.push({
            id: product.id,
            name: product.name,
            categoryId: product.categoryId,
            categoryName: product.categoryName,
            parentCategoryName: product.parentCategoryName,
            specs
          });
        }
      }
    }

    if (
      stats.inversionCount > 0 ||
      stats.percentInversionCount > 0 ||
      stats.largeOrderRoundingViolations > 0 ||
      stats.belowFloorCount > 0 ||
      stats.percentBelowFloorCount > 0
    ) {
      throw new Error(`定价质量门禁未通过: ${JSON.stringify(stats)}`);
    }

    const plan = {
      meta: {
        generatedAt: new Date().toISOString(),
        source: sourceLabel,
        marginProfile: profile.key,
        marginProfileLabel: profile.label,
        marginProfileTagline: profile.tagline,
        markupMode: opts.markupMode,
        markupModeLabel: MARKUP_MODE_LABELS[opts.markupMode],
        recommendedMarkupDesc: profile.recommendedMarkupDesc,
        customInput: profile.customInput,
        warnings: profile.warnings,
        globalDefaultMarkup: profile.globalDefaultMarkup,
        bandRecommendations: profile.bandRecommendations,
        presetComparison: buildPresetComparison(opts.markupMode)
      },
      tierNames,
      stats,
      products: pricedProducts
    };

    const outDir = path.resolve(process.cwd(), opts.outDir);
    fs.mkdirSync(outDir, { recursive: true });

    const files = {
      json: path.join(outDir, 'pricing-plan.json'),
      md: path.join(outDir, 'pricing-table.md'),
      js: path.join(outDir, 'console_apply_pricing.js')
    };

    fs.writeFileSync(files.json, JSON.stringify(plan, null, 2) + '\n', 'utf8');
    fs.writeFileSync(files.md, buildPricingMarkdown(plan), 'utf8');
    fs.writeFileSync(files.js, buildConsoleApplyPricingJs(plan, profile.algorithmParams), 'utf8');

    console.log('✅ 全站双口径加价幅度推荐方案已生成并通过全部断言（不展示拿货价）：');
    console.log(`   - 利润档位：${profile.label}`);
    console.log(`   - 默认写入方式：${opts.markupMode}（${MARKUP_MODE_LABELS[opts.markupMode]}）`);
    console.log(`   - 方式一｜全局兜底加价（${opts.markupMode === 'percent' ? '加百分比' : '默认加金额 +¥'}）：${profile.globalDefaultMarkup.map(formatGlobalMarkupItem).join(' / ')}`);
    console.log(`   - 方式二｜价格带参考：${profile.recommendedMarkupDesc}`);
    if (profile.warnings.length > 0) {
      console.log(`   - 防亏/修正提示：已触发 ${profile.warnings.length} 条自动保护（详见上方警告与输出报告）`);
    }
    console.log(`   - 数据来源：${sourceLabel}`);
    console.log(`   - 在售去重商品：${stats.totalProducts} 个（已排除测试类：${stats.excludedTestCategories} 个）`);
    console.log(
      `   - 规格统计：总计 ${stats.totalSpecs}｜已精配 ${stats.pricedSpecs}｜跳过 ¥9999 占位 ${stats.skippedPlaceholderSpecs}`
    );
    console.log(
      `   - 质量核验：价格倒挂 ${stats.inversionCount}｜百分比倒挂 ${stats.percentInversionCount}｜大额 5/0 尾数违例 ${stats.largeOrderRoundingViolations}｜低于保本底线 ${stats.belowFloorCount}/${stats.percentBelowFloorCount}`
    );
    printDualPreviewToConsole(plan);
    console.log(`\n📁 输出文件：`);
    console.log(`   - 双口径加价 JSON：${files.json}`);
    console.log(`   - 双口径推荐总表：${files.md}`);
    console.log(`   - 控制台批处理脚本：${files.js}`);
  } catch (err) {
    console.error(`❌ 执行失败: ${err.message}`);
    process.exit(1);
  }
}

main();
