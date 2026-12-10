# ai-site-builder

> **用 Codex / Antigravity / DeepSeek Harness / WorkBuddy，小白式一键部署属于自己的 AI 会员代理分站！**
> 全程由 AI 自动完成店铺装修、会员等级、防亏定价、解析绑定、免费防护与上线体检——**你只需要登录账号，并在购买域名时选好自己喜欢的域名完成付款即可。**
>
> 🤝 本项目与分站系统由 **[www.renmindeai.com](https://www.renmindeai.com)** 提供支持。

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18%20(%E9%9B%B6%E4%BE%9D%E8%B5%96)-blue.svg)](#五目录结构)
[![Agent Skill](https://img.shields.io/badge/Agent%20Skill-SKILL.md-purple.svg)](SKILL.md)
[![Powered by renmindeai.com](https://img.shields.io/badge/Powered%20by-www.renmindeai.com-orange.svg)](https://www.renmindeai.com)

---

## 一、成品案例展示

### 1. 代理分站前台效果案例（24 小时自动发货 + 官方客服兜底）

拥有自己的独立域名、清晰商品分类、阶梯会员价格、24 小时全自动发卡与右下角在线客服兜底售后：

![代理分站前台案例效果](docs/images/case-storefront.png)

### 2. 代理分站后台管理界面（AI 自动对照填写配置）

开通「AI 合伙人」后自带独立分站后台（店铺设置、支付方式、域名绑定、商品调价、分站会员等级、资金提现一站式管理），AI 可按流程自动对照填写各项配置：

![代理分站后台配置界面](docs/images/case-dashboard.png)

---

## 二、为什么零基础小白也能 20 分钟上线？

本项目采用标准 Agent Skill（`SKILL.md`）+ 零依赖 Node.js 18+ 脚本设计（无需 `npm install`），支持 **Codex / Antigravity / DeepSeek Harness / WorkBuddy**（同时兼容 Claude Code / Cursor / OpenClaw），并根据你的工具环境自动选择最优模式，绝不因缺环境卡壳：

| 运行模式 | 怎么工作 | 适用工具 |
| --- | --- | --- |
| **Mode A：浏览器 / Computer Use 全自动操作** | AI 直接控制浏览器或桌面界面，**自动对照填写分站后台表单、改价、申请 CNAME、登录 Spaceship 配置 DNS/301/DNSSEC 并点检测直到 `5/5` 全绿**。 | **Antigravity（含 Orca）**、**WorkBuddy**、开启浏览器插件/`cua-driver` 的 **DeepSeek Harness**、挂载 Playwright/Chrome DevTools MCP 的 **Codex** / Claude Code / Cursor / OpenClaw |
| **Mode B：零依赖脚本 + F12 一键填表** | 自动生成成品文案、双口径防亏加价方案与可直接粘贴进浏览器 F12 控制台的批处理脚本，回车即批量填完网页表单；买完域名后按 AI 给出的精确 CNAME 复制粘贴即可。 | 纯命令行版 **Codex CLI**、默认 CLI 版 **DeepSeek Harness**、无浏览器插件的 Cursor / Claude Code |
| **Mode C：纯图文保姆引导兜底** | 即使电脑未装 Node.js、也没有浏览器插件，AI 也会自动输出可直接复制的成品文案与按钮级点击清单。 | 任意纯聊天窗口 / 受限环境 |

### 全程你只需自己动手 2 个关键停顿点（资金与账号 100% 安全）

1. **亲自登录分站后台**：打开 [`https://www.renmindeai.com/user/business/index`](https://www.renmindeai.com/user/business/index) 登录你的账号（AI 绝不索要账号密码）。
2. **选好域名亲自付款**：AI 先帮你用 RDAP 实时筛出未被注册的好域名，你只需打开 **Spaceship 中文站**（[`https://www.spaceship.com/zh/`](https://www.spaceship.com/zh/)，支持支付宝）选好裸域名完成付款；**买完域名后告诉 AI「已付款」**，支持浏览器/Computer Use 的工具会继续自动完成分站绑定 `www`、配置解析、删除 `@` 冲突记录、开启免费 301 重定向、开启 DNSSEC 并跑完上线红绿灯体检！

---

## 三、3 步极速开始（小白照做就行）

### 第 1 步：开通分站权限（3 分钟）

1. 打开 [`https://www.renmindeai.com`](https://www.renmindeai.com) 注册账号并开通 **「AI合伙人」**。
2. 确认能正常打开分站后台 [`https://www.renmindeai.com/user/business/index`](https://www.renmindeai.com/user/business/index)（如上方案例图 2 所示）。

### 第 2 步：加载本技能到你的 AI 工具（两种方式任选）

- **方式 A（小白最省事｜免安装）**：在 [Releases](https://github.com/Trash-guy-coder/ai-site-builder/releases) 下载 `ai-site-builder.zip` 解压后，**直接把整个 `ai-site-builder` 文件夹（或里面的 `SKILL.md`）拖进 Codex / Antigravity / DeepSeek Harness / WorkBuddy 聊天框**，然后粘贴下方第 3 步的**激活 Prompt** 发送即可直接执行！
- **方式 B（永久安装｜适合长期复用）**：直接 `git clone` 到对应工具技能目录：
  - **Codex**：`git clone https://github.com/Trash-guy-coder/ai-site-builder.git ~/.codex/skills/ai-site-builder`
  - **Antigravity（含 Orca）**：`git clone https://github.com/Trash-guy-coder/ai-site-builder.git ~/.agents/skills/ai-site-builder`
  - **DeepSeek Harness**：`git clone https://github.com/Trash-guy-coder/ai-site-builder.git ~/.skills/ai-site-builder`
  - **WorkBuddy**：在 WorkBuddy 技能管理中直接导入 `ai-site-builder` 文件夹（或放入工作区 `skills/ai-site-builder`）
  - **Claude Code / Cursor / OpenClaw**：分别放入 `~/.claude/skills/ai-site-builder`、`~/.cursor/skills/ai-site-builder` 或 `~/.openclaw/skills/ai-site-builder`

> 更多安装路径与自动模式探测说明，详见 [references/platform-install.md](references/platform-install.md) 与 [小白使用说明.md](小白使用说明.md)。

### 第 3 步：复制「激活 Prompt」发给 AI，立刻开始建站

拖入技能文件夹（或已安装技能）后，直接复制下面激活 Prompt 改一下店名发送即可开工：

```text
请严格阅读并执行我拖入的 ai-site-builder 技能（SKILL.md 及其同目录 scripts/、references/、templates/），按标准流程帮我从 0 到 1 搭建我的 AI 会员代理分站：
1. 店铺名称：星辰AI营业厅（请替换成你想起的名字）
2. 域名与定价：帮我按店名生成关键词查可用域名；定价采用标准推荐档（balanced），其余设置全部走默认省心方案
3. 执行方式：自动探测当前环境（优先用浏览器/Computer Use 全自动对照填写网页，否则自动走零依赖 Node 脚本 + F12 批处理）
4. 安全停顿：涉及登录分站后台和购买域名付款时，请明确停下来由我本人操作；我买完域名回复「已完成」后，请你继续自动完成域名绑定、DNS/301/免费防护配置与上线红绿灯体检！
```

> 如需自选利润档位（高毛利稳赚档 / 薄利走量档 / 自定义百分比）或指定域名关键词、个人微信号，完整自定义版激活 Prompt 见 [小白使用说明.md](小白使用说明.md)。

---

## 四、核心能力与安全铁律

- **零额外付费**：除买一个裸域名本身注册费外，**0 隐形费用**——免费分站托管与自动发货、免费 CDN、免费自动续期 HTTPS、Spaceship 免费 WHOIS 隐私保护、防盗转移锁、DNSSEC 与免费 FreeSSL 301 重定向。
- **双口径智能定价，绝不卖亏、绝不倒挂**：
  - 支持 **标准推荐档（`balanced`）/ 薄利走量档（`low`）/ 高毛利稳赚档（`high`）/ 自定义利润档（`custom`）** 4 选 1；
  - 输出 **加金额（`+¥`）** 与 **加百分比（`+%`）** 双口径加价推荐（不展示易过时的静态拿货价）；
  - 实时内存核验覆盖支付宝 4% 通道费（最低档强制 `>= +5%`，填低自动警告钳位）、全规格显式填满 4 档杜绝倒挂、自动跳过 `¥9999` 占位指引、大额旗舰（`>= ¥190`）四档售价 100% 凑整为 `5` 或 `0` 尾数。
- **3 档补差价会员裂变**：预置 `普通会员（¥0）` / `高级会员（¥68）` / `AI合伙人（¥199，勾选赠送顶级分销权）`，自用回本、招下级代理持续赚差价。
- **零登录上线红绿灯体检**：一键验收 HTTPS 200、店铺标题、裸域 HTTP/HTTPS 双协议 301、DoH 验证 `www` CNAME 与 DNSSEC(DS)、0 测试商品露出、全站 0 价格倒挂与大额 `5/0` 尾数。

---

## 五、目录结构

```text
ai-site-builder/
├── README.md                          # 项目主页与快速开始
├── LICENSE                            # MIT 开源协议
├── SKILL.md                           # Agent Skill 主入口（标准 YAML frontmatter）
├── 小白使用说明.md                      # 面向零基础代理的保姆级入门指南
├── docs/
│   └── images/
│       ├── case-storefront.png        # 案例 1：代理分站成品前台
│       └── case-dashboard.png         # 案例 2：代理分站后台界面
├── templates/
│   └── site-copy.json                 # 店铺文案、富文本公告与 3 档会员标准模板
├── references/
│   ├── backend-dom-playbook.md        # 分站后台 DOM 控件与避坑实操手册
│   ├── spaceship-free-setup.md        # Spaceship 中文站零付费买域、合规填址与 4 项免费防护
│   ├── pricing-rules.md               # 4 档利润空间与双口径加价防亏规则
│   ├── platform-install.md            # Codex / Antigravity / DeepSeek Harness / WorkBuddy 等安装指南
│   └── daily-ops-checklist.md         # 上线后每周 3 分钟巡检与招代理指南
└── scripts/                           # 纯 Node.js 18+ 内置模块，零依赖免 npm install
    ├── render_site_config.mjs         # 生成店铺文案与后台 F12 一键填表脚本
    ├── check_domains.mjs              # 公共 RDAP 实时批量查询域名可用性
    ├── generate_pricing.mjs           # 实时拉取目录生成双口径防亏加价方案与批量改价脚本
    └── audit_site.mjs                 # 零登录全站红绿灯上线体检脚本
```

---

## 六、安全与隐私声明

- 本项目全部脚本均使用 Node.js 18+ 原生模块实现，**不采集、不上传任何账号密码、Cookie、支付信息或个人数据**。
- F12 控制台批处理脚本仅操作当前已登录分站后台的表单元素，绝不向任何第三方地址发起请求。
- 登录与域名支付环节强制由用户本人在浏览器亲自完成。

---

## License & 支持

- 分站系统与货源售后由 **[www.renmindeai.com](https://www.renmindeai.com)** 提供支持。
- 本项目代码与技能文档采用 [MIT License](LICENSE) 开源，欢迎 Star、Fork 与反馈优化建议！
