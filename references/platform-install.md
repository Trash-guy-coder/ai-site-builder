# 主流 AI 工具安装配置与 Cua Driver 通用接入指南

本技能包采用标准 `SKILL.md` 规范 + 零依赖 Node.js 18+ `.mjs` 脚本（**无需 `npm install`**），**以开源通用驱动 [`trycua/cua`（Cua Driver）](https://github.com/trycua/cua) 与工具内置浏览器操控为主导**，兼容 Windows / macOS / Linux 下任意常用浏览器（Edge、360、QQ 浏览器、夸克、Safari、Chrome），彻底告别让小白手动按 F12 粘贴代码。

---

## 一、主流工具安装路径一览

将整个 `ai-site-builder/` 文件夹（内含 `SKILL.md`、`小白使用说明.md`、`templates/`、`references/`、`scripts/`）复制到对应位置（也可直接把文件夹拖进聊天框发送激活 Prompt）：

| AI 工具 | 全局安装目录（推荐） | 项目级目录（备选） | 推荐全自动方案（Mode A） |
| --- | --- | --- | --- |
| **Codex** | `~/.codex/skills/ai-site-builder` | `<项目>/.agents/skills/ai-site-builder` | 安装 **`cua-driver`** 并执行 `cua-driver connect` → **Mode A** |
| **Antigravity（含 Orca）** | `~/.agents/skills/ai-site-builder` | `<项目>/.agents/skills/ai-site-builder` | 原生内置浏览器 / `orca computer`（也兼容 `cua-driver`）→ **Mode A** |
| **DeepSeek Harness** | `~/.skills/ai-site-builder`（或 Harness 配置的 `skills/` 目录） | `<项目>/.skills/ai-site-builder` | 安装 **`cua-driver`** 并执行 `cua-driver mcp-config --client deepseek-harness` → **Mode A** |
| **WorkBuddy** | WorkBuddy 技能中心导入 `ai-site-builder` 文件夹 | `<工作区>/skills/ai-site-builder` | 启用 WorkBuddy 内置浏览器（或接入 `cua-driver` MCP）→ **Mode A** |
| **Claude Code** | `~/.claude/skills/ai-site-builder` | `<项目>/.claude/skills/ai-site-builder` | 安装 **`cua-driver`** 并执行 `cua-driver connect` → **Mode A** |
| **Cursor** | `~/.cursor/skills/ai-site-builder` | `<项目>/.cursor/skills/ai-site-builder` | 安装 **`cua-driver`** 并执行 `cua-driver connect` → **Mode A** |
| **OpenClaw** | `~/.openclaw/skills/ai-site-builder` | `<工作区>/skills/ai-site-builder` | OpenClaw Browser 或 `cua-driver mcp-config --client openclaw` → **Mode A** |

> Windows 用户中 `~` 代表 `C:\Users\<你的用户名>`；macOS / Linux 用户中 `~` 代表 `$HOME`。

---

## 二、首选通用全自动引擎：一键安装 Cua Driver（`trycua/cua`）

如果你的工具本身没有内置浏览器操控（例如刚装好的 **Codex / DeepSeek Harness / Claude Code / Cursor**），强烈推荐花 **1 分钟**安装开源项目 **[`trycua/cua`（Cua Driver）](https://github.com/trycua/cua)**：
- **不挑用户浏览器**：不管小白平时用 Windows 自带 **Edge、360、QQ 浏览器、夸克、Chrome 还是 macOS Safari**，都直接支持，无需另装 Chrome，也无需虚拟机；
- **后台无干扰操作**：通过系统无障碍树 / 协议直接对照填写网页，彻底免去按 F12 粘贴代码；
- **跨工具全通用**：提供标准 MCP（`cua-driver mcp`）与命令行调用（`cua-driver call`），主流 Agent 工具一键对接。

### 第 1 步：安装 Cua Driver（独立版，免 VM）

- **Windows（PowerShell）**：
  ```powershell
  irm https://cua.ai/driver/install.ps1 | iex
  ```
- **macOS / Linux**：
  ```bash
  /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"
  ```
  *(macOS 首次使用需授予辅助功能与录屏权限，运行 `cua-driver permissions grant` 按引导打开即可。)*

### 第 2 步：一键接入你的 AI 工具

- **Codex / Claude Code / Cursor（自动检测并全部一键配好）**：
  ```bash
  cua-driver connect
  ```
- **DeepSeek Harness / Antigravity / OpenClaw（输出专属 MCP 配置并安装技能包）**：
  ```bash
  cua-driver mcp-config --client deepseek-harness
  # 或：--client antigravity / --client codex / --client openclaw
  ```
- **环境体检确认可用**：
  ```bash
  cua-driver doctor
  ```
- **无 MCP 的纯命令行 Agent 也能直接用**：直接通过 Shell 调用 `cua-driver call` 操控桌面与浏览器窗口。

*(备选开源浏览器驱动：如仅需独立浏览器隔离窗口且不方便装桌面驱动，也兼容 `@playwright/mcp`、`agent-browser` 或 `chrome-devtools-mcp`。)*

---

## 三、AI 开局自动环境探测流程

AI 收到建站指令后，在 10 秒内按以下顺序自检当前能力，并透明告知代理将使用哪种模式：

1. **优先探测 Mode A（Cua Driver / 内置浏览器操控）**
   - 检查当前会话是否具备以下任意一种操控能力：
     - **Cua Driver（首选通用）**：已挂载 `cua-driver` MCP 工具，或本机命令行存在 `cua-driver`（可运行 `cua-driver status` / `cua-driver call`）；
     - **工具内置能力**：Antigravity / Orca（`orca computer` / 内置浏览器）、WorkBuddy Browser、OpenClaw Browser；
     - **备选浏览器 MCP / CLI**：`@playwright/mcp`、`chrome-devtools-mcp`、`agent-browser`。
   - 若可用 → 直接进入 **Mode A**（Node 脚本算价验收 + Cua / 浏览器全自动对照填写分站后台与 Spaceship）。
   - **若以上均未检测到、但本机具备终端执行能力**：优先提示代理可花 1 分钟按上方「第二节」一键安装 **`cua-driver`** 立即升级至 Mode A 全自动操作（彻底告别 F12）；若代理暂不方便安装，再自动降级进入 Mode B。

2. **备用降级 Mode B（零依赖 Node.js 18+ 脚本 + F12 批处理）**
   - 检查 `node -v` 是否 `>= v18.0.0`；
   - 自动生成成品文案、查域名、算全站防倒挂价格，并产出 F12 控制台批处理脚本（`console_fill_store.js`、`console_fill_levels.js`、`console_apply_pricing.js`）。

3. **最后兜底 Mode C（纯图文保姆引导）**
   - 若既无 Cua/浏览器操控，又无命令执行权限或未安装 Node.js → 自动降级为 **Mode C**：
     - 直接读取 `templates/site-copy.json` 输出成品文案；
     - 按 `references/pricing-rules.md` 给出双口径加价幅度推荐（绝不展示拿货价）；
     - 输出按钮级保姆点击清单，绝不因缺环境而报错中断。

---

## 四、备用 Mode B（F12 控制台）小贴士

仅当未安装 Cua Driver、走备用 F12 控制台方案时参考：
- 现代浏览器首次在开发者工具 Console 粘贴代码时，可能提示 `Warning: Don't paste code into the DevTools Console...`，先手动输入英文 **`allow pasting`** 回车即可粘贴运行。
- 所有控制台脚本均**只读写当前分站后台页面的表单元素，绝不读取密码、Cookie 或把数据发往任何外部服务器**。
