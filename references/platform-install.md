# 主流 AI 工具安装配置与运行模式探测指南

本技能包采用标准 `SKILL.md` 规范 + 零依赖 Node.js 18+ `.mjs` 脚本，**无需 `npm install`**，在 Codex、Antigravity、DeepSeek Harness、WorkBuddy 等主流 AI 编程与 Agent 工具中均可即装即用，并根据工具能力自动匹配 Mode A / Mode B / Mode C。

---

## 一、主流工具安装路径一览

将整个 `ai-site-builder/` 文件夹（内含 `SKILL.md`、`小白使用说明.md`、`templates/`、`references/`、`scripts/`）复制到对应位置：

| AI 工具 | 全局安装目录（推荐） | 项目级目录（备选） | 典型运行模式 |
| --- | --- | --- | --- |
| **Codex** | `~/.codex/skills/ai-site-builder` | `<项目>/.agents/skills/ai-site-builder` | 装 Playwright/Chrome MCP → **Mode A**；默认 CLI → **Mode B** |
| **Antigravity（含 Orca）** | `~/.agents/skills/ai-site-builder` | `<项目>/.agents/skills/ai-site-builder` | 内置浏览器 / Orca Browser → **Mode A**；终端 → **Mode B** |
| **DeepSeek Harness** | `~/.skills/ai-site-builder`（或 Harness 配置的 `skills/` 目录） | `<项目>/.skills/ai-site-builder` | 绑定浏览器工具 → **Mode A**；默认 CLI → **Mode B** |
| **WorkBuddy** | WorkBuddy 技能中心导入 `ai-site-builder` 文件夹 | `<工作区>/skills/ai-site-builder` | 启用 WorkBuddy Browser → **Mode A**；仅脚本 → **Mode B** |
| **Claude Code** | `~/.claude/skills/ai-site-builder` | `<项目>/.claude/skills/ai-site-builder` | 装 Playwright/Chrome MCP → **Mode A**；纯 CLI → **Mode B** |
| **Cursor** | `~/.cursor/skills/ai-site-builder` | `<项目>/.cursor/skills/ai-site-builder` | 装浏览器 MCP → **Mode A**；默认终端 → **Mode B** |
| **OpenClaw** | `~/.openclaw/skills/ai-site-builder` | `<工作区>/skills/ai-site-builder` | 启用 OpenClaw Browser → **Mode A**；仅 Shell → **Mode B** |

> Windows 用户中 `~` 代表 `C:\Users\<你的用户名>`；macOS / Linux 用户中 `~` 代表 `$HOME`。

---

## 二、AI 开局自动环境探测流程

AI 收到建站指令后，在 10 秒内按以下顺序自检当前能力，并透明告知代理将使用哪种模式：

1. **探测浏览器控制能力（判定是否进入 Mode A）**
   - 检查当前会话工具列表是否包含任意浏览器自动化工具：
     - Playwright MCP（如 `browser_navigate`、`browser_click`、`browser_fill`）
     - Chrome DevTools MCP（如 `navigate_page`、`evaluate_script`）
     - Antigravity / Orca Browser（`orca browser` 或内置浏览器工具）
     - `cua-driver` / OpenClaw Browser / WorkBuddy Browser 等
   - 若可用 → 进入 **Mode A**（浏览器直连操控 + Node 脚本算价验收）。

2. **探测 Node.js 18+ 环境（判定是否进入 Mode B）**
   - 若无浏览器控制能力，检查是否具备命令行工具并运行：
     ```bash
     node -v
     ```
   - 若版本为 `v18.0.0` 及以上 → 进入 **Mode B**（零依赖 Node 脚本生成文案、查域名、算全站防倒挂价格，并自动产出可直接粘贴进浏览器 F12 控制台的一键批处理 JS）。

3. **纯图文保姆引导兜底（Mode C）**
   - 若既无浏览器工具，又无命令执行权限或未安装 Node.js → 自动降级为 **Mode C**：
     - 直接读取 `templates/site-copy.json` 替换店名与联系方式输出成品文案；
     - 按 `references/pricing-rules.md` 给出双口径加价幅度推荐（方式一：加百分比全局兜底 `+10% / +10% / +7% / +5%`；方式二：四档价格带加金额 `+¥` 与大额 `5/0` 尾数原则，绝不展示拿货价）；
     - 输出分阶段保姆级点击操作步骤，绝不因缺环境而报错中断。

---

## 三、Mode B 浏览器 F12 控制台粘贴小贴士（防新手卡住）

现代浏览器（Chrome / Edge）首次在开发者工具 Console 粘贴代码时，可能出现安全提示 `Warning: Don't paste code into the DevTools Console...`：
- 只需在控制台先手动输入英文 **`allow pasting`** 并按回车，即可正常粘贴运行 `console_fill_store.js`、`console_fill_levels.js` 和 `console_apply_pricing.js`。
- 所有控制台脚本均**只读写当前分站后台页面的表单元素，绝不读取密码、Cookie 或把数据发往任何外部服务器**。
