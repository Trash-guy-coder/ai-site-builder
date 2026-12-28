---
name: ai-site-builder
description: >-
  AI 会员代理分站建站技能。使用 Cua Driver 原生浏览器控件批量配置店铺、会员、支付、商品定价与域名，支持预览、差异写入和上线检查。适用于 Codex、Antigravity、DeepSeek Harness、WorkBuddy 等可执行本地命令的助手。
---

# AI 会员代理分站 · v2.2.0

## 一、执行边界

- 开工先读[原生执行指南](references/cua-v2.md)，运行 `node scripts/cua.mjs preflight`。使用本地 Cua 长连接操作网页控件，无需 F12。发现未安装时按[安装指南](references/platform-install.md)处理。不能仅因当前会话未配置 MCP 就放弃 Cua。
- 先确认本人已开通分站权限，入口为 https://www.renmindeai.com/user/business/index 。每次只操作指定店铺。登录、验证码、付款交由用户本人完成，不要求用户发送凭据、付款资料或地址。禁止自动购买或更改续费扣款设置。
- 默认先预览。已获得建站或改价指令后按授权范围写入。严禁展示拿货价。遇控件歧义、数据异常或保存失败，报告具体步骤与未完成项，不以点击成功代替持久化核验。

## 二、开局 4 句人话问答（支持「全默认」秒开跑）

开始执行前，用简短通俗的语言一次性向代理确认以下 4 项（若用户已在首条消息提供或直接回复「全默认」，无需重复追问，自动按默认值与**标准推荐档 `balanced`** 立即进入执行）：

| 编号 | 询问内容 | 默认值（不填或回「全默认」即采用） |
| --- | --- | --- |
| 1 | 你想给自己的 AI 营业厅起什么**店铺名称**？ | `<代理昵称>AI营业厅`（未提供则用 `星光AI营业厅`） |
| 2 | 想要什么**域名关键词**（英文/拼音，或直接已有域名）？ | 先按店名拼音生成 3~5 组短词实时查可用 `.com` / `.cc` |
| 3 | **定价利润空间**想选哪一档？（**默认按后台混合规则**，新手直接选 1） | **1. 标准推荐档（`balanced`，默认混合模式）** |
| 4 | 是否保留**官方悬浮客服兜底售后**？要不要在公告里顺手留你的个人微信/QQ？ | 保留官方客服（默认开启），暂不留个人号（后续随时可加） |

### 定价利润空间 4 选 1 速览（默认按后台混合规则，不展示拿货价）

> 标准档使用 `mixed`。保留百分号、固定金额和指定会员档的留空继承。禁止把继承值换成固定金额。

| 利润档位 | 全局默认值（游客 / 普通 / 高级 / 合伙人） | 逐规格处理 |
| --- | --- | --- |
| **标准推荐档 `balanced`** | **10% / 10% / 7% / 5%** | 按后台预置使用固定元、百分比或继承 |
| 薄利走量档 `low` | 8 / 8 / 6 / 5 元 | 按价格带计算 |
| 高毛利档 `high` | 18 / 15 / 10 / 6 元 | 按价格带计算 |
| 自定义 `custom` | 指定目标比例或四档比例 | 另行换算，检查最低档和倒挂 |

---

## 三、标准执行流程

1. 通过 [scripts/render_site_config.mjs](scripts/render_site_config.mjs) 和 [scripts/generate_pricing.mjs](scripts/generate_pricing.mjs) 生成店铺配置和实时定价。先读 [定价规则](references/pricing-rules.md)。标准档匹配[后台预置](templates/pricing-preset.json)。先核对 10% / 10% / 7% / 5% 和逐规格覆盖项。离线仅预览。有冲突时列出影响，用户同意后用 `--reprice-conflicts` 重算并再次核对。
2. 按[原生执行指南](references/cua-v2.md)调用 [scripts/cua.mjs](scripts/cua.mjs) 的 store、members、payment、pricing 阶段。三档名称为普通会员、高级会员、AI合伙人，升级金额 0 / 99 / 299，补差价升级。仅第三档赠送分销权限。检查公告、模板跟随主站、全局开关、测试类隐藏和四档实售价格。优先复用控件和单一会话，不逐格让模型重新判断。
3. 无法精确绑定浏览器时，尝试 Cua 桌面或内置浏览器，依据[控件手册](references/backend-dom-playbook.md)逐项复核。仍无法确认时提供图文引导，不要求粘贴网页代码。
4. 使用 `node scripts/check_domains.mjs xiaoyu yuai --tlds com,cc` 查询候选，按店名替换关键词。可注册性和实际价格以注册商结算页为准。本人登录 [Spaceship](https://www.spaceship.com/zh/) 选域和付款。已有域名跳过购买。
5. 购买完成后核实域名，重新生成含域名的配置。按[域名手册](references/spaceship-free-setup.md)绑定 www、核对目标、设置解析和 301，检查 DNSSEC、隐私、转移锁和证书。严禁删除已有 DNS 记录。
6. 运行 [scripts/audit_site.mjs](scripts/audit_site.mjs)，同时提供目标站、店名、上游和本次定价计划。异常时按[原生执行指南](references/cua-v2.md)处理。交付网址、执行记录、未决项、验收报告和[日常巡检清单](references/daily-ops-checklist.md)。
