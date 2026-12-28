# ai-site-builder · v2.2.0

> **用 Codex / Antigravity / DeepSeek Harness / WorkBuddy，小白式一键部署属于自己的 AI 会员代理分站！**
> Cua 直接操作浏览器控件。你负责登录、验证和付款，AI 按计划填写、保存、重新打开核对。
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

## 二、Cua 原生自动化

[下载 V2 技能包](https://github.com/Trash-guy-coder/ai-site-builder/releases/download/v2.2.0/ai-site-builder.zip) · [执行指南](references/cua-v2.md) · [测试说明](tests/README.md)

一条命令复用同一个 Cua Driver 会话，支持店铺装修、三档会员、支付方式、批量改价和域名配置。网页端无需执行控制台代码。默认预览，可分阶段写入与复核。

| 使用情形 | 处理方式 |
| --- | --- |
| 首次配置 | 在授权窗口或专用浏览器中操作，登录、验证码和付款由本人接手 |
| 已有店铺 | 按分类查找商品，核对 ID 和每个规格的四档金额，只写差异 |
| 页面异常 | 保存超时、控件缺失、规格不全立即停止，修复后重跑，自动跳过一致项 |
| 价格变化 | 标准档保留后台固定元、百分比和留空继承规则，出现冲突时暂停，新品按全局比例计算 |
| 网站验收 | 将前台每个规格的四档价格与上游及本次计划核对，数据缺失不报全绿 |

需要 Node.js 18.3+ 和支持对应浏览器的 Cua Driver。已在 Windows 独立 Edge 的本地模拟后台测试，真实店铺、注册商及不同浏览器的控件可能有差异。不能精确绑定时由 AI 用桌面工具逐项核对。

## 三、3 步极速开始（小白照做就行）

### 第 1 步：开通分站权限（3 分钟）

1. 打开 [`https://www.renmindeai.com`](https://www.renmindeai.com) 注册账号并开通 **「AI合伙人」**。
2. 确认能正常打开分站后台 [`https://www.renmindeai.com/user/business/index`](https://www.renmindeai.com/user/business/index)（如上方案例图 2 所示）。

### 第 2 步：加载本技能到你的 AI 工具（两种方式任选）

- **方式 A（小白最省事｜免安装）**：在 [Releases](https://github.com/Trash-guy-coder/ai-site-builder/releases) 下载 `ai-site-builder.zip` 解压后，**直接把整个 `ai-site-builder` 文件夹拖进 Codex / Antigravity / DeepSeek Harness / WorkBuddy 聊天框**，然后粘贴下方第 3 步的**激活 Prompt** 发送即可直接执行！
- **方式 B（永久安装｜适合长期复用）**：直接 `git clone` 到对应工具技能目录：
  - **Codex**：`git clone https://github.com/Trash-guy-coder/ai-site-builder.git ~/.codex/skills/ai-site-builder`
  - **Antigravity（含 Orca）**：`git clone https://github.com/Trash-guy-coder/ai-site-builder.git ~/.agents/skills/ai-site-builder`
  - **DeepSeek Harness**：`git clone https://github.com/Trash-guy-coder/ai-site-builder.git ~/.skills/ai-site-builder`
  - **WorkBuddy**：在 WorkBuddy 技能管理中直接导入 `ai-site-builder` 文件夹（或放入工作区 `skills/ai-site-builder`）
  - **Claude Code / Cursor / OpenClaw**：分别放入 `~/.claude/skills/ai-site-builder`、`~/.cursor/skills/ai-site-builder` 或 `~/.openclaw/skills/ai-site-builder`

> 更多安装路径与自动模式探测说明，详见 [references/platform-install.md](references/platform-install.md) 与 [小白使用说明.md](小白使用说明.md)。

### 第 3 步：复制「激活 Prompt」发给 AI，立刻开始建站

拖入技能文件夹（或已安装技能）后，直接复制下面任一激活 Prompt，把 `XX` 替换成你自己的信息发送即可开工：

#### 激活 Prompt 1：省心全默认版（新手直接复制）

```text
请严格阅读并执行我拖入的 ai-site-builder 技能（SKILL.md 及其同目录 scripts/、references/、templates/），按标准流程帮我从 0 到 1 搭建我的 AI 会员代理分站：
1. 店铺名称：XX（请把XX替换成你想起的店铺名字）
2. 域名与定价：帮我按店名生成关键词查可用域名；定价采用标准推荐档（balanced，默认使用后台混合规则），其余设置全部走默认省心方案
3. 执行方式：先运行 Cua 原生预检，在已授权的窗口或独立浏览器中通过页面控件操作，缺少驱动时请按 references/platform-install.md 帮我安装。无需我按 F12。
4. 安全停顿：涉及登录分站后台和购买域名付款时，请明确停下来由我本人操作；我买完域名回复「已完成」后，请你继续自动完成域名绑定、DNS/301/免费防护配置与上线红绿灯体检！
```

#### 激活 Prompt 2：自定义版（自选利润档位 / 域名词 / 留个人微信）

```text
请严格阅读并执行我拖入的 ai-site-builder 技能（SKILL.md 及其同目录 scripts/、references/、templates/），帮我搭建 AI 会员代理分站：
1. 店铺名称：XX（请把XX替换成你想起的店铺名字）
2. 域名关键词：xiaoyu / yuai（优先便宜好记的 .com 或 .cc）
3. 定价利润档位：高毛利档（可按需改为：标准推荐档 / 薄利走量档 / 自定义整体加 15%）
4. 售后与联系：保留官方在线客服兜底，同时在店铺公告里补充我的个人QQ/WX：XX（请把XX替换成你自己的联系方式）
请优先用 Cua Driver（cua-driver）或内置浏览器全自动操作网页（若未安装请先帮我一步装好 cua-driver）；需要登录后台或付款买域名时请停顿交给我操作，我完成后继续全自动完成绑域、免费防护与上线体检。
```

---

## 四、命令行快速检查

```sh
node scripts/cua.mjs preflight
node scripts/render_site_config.mjs --shop-name "示例营业厅"
node scripts/generate_pricing.mjs --preset-only
node scripts/cua.mjs --help
```

离线生成仅供预览。正式写入前按[执行指南](references/cua-v2.md)生成实时计划，并核对冲突。全局兜底按游客、普通会员、高级会员和 AI 合伙人分别加 10% / 10% / 7% / 5%。

**标准档按后台实际设置生成。** 50 个商品的 73 个可购规格中，39 个四档固定，7 个仅游客固定，27 个使用默认比例。继承的会员档会清空旧值。新分站的计价基准可能不同，遇到倒挂或低于 5% 的规格先预览，确认后才重算。详见[定价规则](references/pricing-rules.md)。

请从旧版切换到新的完整文件夹，不再运行旧的 console_*.js 文件。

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
│   ├── site-copy.json                 # 店铺文案、富文本公告与 3 档会员标准模板
│   └── pricing-preset.json            # 后台四档规则（50 个商品，73 个可购规格）
├── references/
│   ├── backend-dom-playbook.md        # 分站后台 DOM 控件与避坑实操手册
│   ├── spaceship-free-setup.md        # Spaceship 中文站零付费买域、合规填址与 4 项免费防护
│   ├── pricing-rules.md               # 4 档利润空间与双口径加价防亏规则
│   ├── platform-install.md            # Codex / Antigravity / DeepSeek Harness / WorkBuddy 等安装指南
│   └── daily-ops-checklist.md         # 上线后每周 3 分钟巡检与招代理指南
└── scripts/                           # 纯 Node.js 18+ 内置模块，零依赖免 npm install
    ├── render_site_config.mjs         # 生成店铺文案与配置
    ├── cua.mjs                       # Cua 原生执行入口，分阶段预览、写入与复核
    ├── check_domains.mjs              # 公共 RDAP 实时批量查询域名可用性
    ├── generate_pricing.mjs           # 实时拉取目录生成双口径防亏定价计划
    └── audit_site.mjs                 # 零登录全站红绿灯上线体检脚本
```

---

## 六、安全与隐私声明

- 使用 Node.js 内置模块。Cua 在本机读取目标页控件，公开目录、RDAP 与 DNS 体检按需访问网络。
- 输出目录可能包含店铺文案和联系方式，勿提交或公开。使用专用浏览器配置时注意本地登录态。
- 登录与域名支付环节强制由用户本人在浏览器亲自完成。

---

## License & 支持

- 分站系统与货源售后由 **[www.renmindeai.com](https://www.renmindeai.com)** 提供支持。
- 本项目代码与技能文档采用 [MIT License](LICENSE) 开源，欢迎 Star、Fork 与反馈优化建议！
