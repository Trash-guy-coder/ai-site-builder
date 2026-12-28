# 主流 AI 工具安装与 Cua 接入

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

## 二、安装与检查

在本机使用 Node.js 18.3 或更高版本，以及 [Cua Driver 官方项目](https://github.com/trycua/cua)提供的对应系统安装包。安装前确认本人同意，按官方提示授予必要权限。无需额外配置宿主工具的 MCP 列表。

```sh
node --version
cua-driver --version
node scripts/cua.mjs preflight
```

Windows 默认安装位置通常为 `%LOCALAPPDATA%\Programs\Cua\cua-driver\bin\cua-driver.exe`。终端找不到命令时仍可直接运行 preflight 核对。其他系统请确保驱动在 PATH 中。

通过后按 [Cua 原生执行指南](cua-v2.md)选择精确窗口或独立配置。Windows Edge 已在隔离测试页验证。其他浏览器和系统以实测为准；语义控件无法访问时，使用桌面或内置浏览器逐项核对。
