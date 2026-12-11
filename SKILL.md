---
name: ai-site-builder
description: >-
  面向下级代理小白的一键搭建 AI 会员自助发卡分站全流程技能包。当用户想要新建或配置 AI 会员分站、装修店铺信息与会员等级、批量防倒挂精配商品价格、在 Spaceship 零付费选域买域、绑定 www 域名与免费 HTTPS/DNSSEC 防护、或执行分站上线验收体检时触发。以开源通用桌面驱动 Cua Driver（trycua/cua）与内置浏览器操控为主导（Mode A，不挑 Edge/360/QQ/Safari/Chrome，告别手动 F12），并保留零依赖 Node 脚本 + F12 批处理（Mode B 备用）与纯图文保姆引导（Mode C 兜底），兼容 Codex、Antigravity（含 Orca）、DeepSeek Harness、WorkBuddy、Claude Code、Cursor、OpenClaw。
---

# AI 会员代理分站一键建站技能（ai-site-builder）

本技能帮助零基础下级代理从 0 到 1 独立上线自己的 AI 会员自助发卡分站，涵盖**店铺装修 → 3 档会员与分销设置 → 支付全开 → 防亏防倒挂精配改价 → 零付费选域买域 → 绑定 `www` 域名与免费安全防护 → 上线全自动体检**。

- **本技能由 [`www.renmindeai.com`](https://www.renmindeai.com) 提供支持**（官方入口与分站后台：`https://www.renmindeai.com/user/business/index`）
- 面向新手的图文入门指南：[小白使用说明.md](小白使用说明.md)

---

## 一、绝对红线（全流程 100% 遵守）

1. **零额外付费红线**
   - 严禁推荐、引导或开启任何付费网站服务、付费防护、付费 CDN、付费企业邮箱、付费 SSL 或付费增值插件。
   - 仅使用 **Spaceship 免费自带能力**（免费 WHOIS 隐私保护、域名转移锁、DNSSEC、自动续费、免费 FreeSSL 301 重定向）与**发卡分站自带的免费 CDN + 免费自动续期 HTTPS**。
2. **账号与资金安全红线**
   - 严禁索要代理的登录密码、支付密码、验证码或银行卡信息。
   - 涉及**后台登录**与 **Spaceship 域名付款**时，必须明确停顿，交由代理本人在浏览器中亲自完成，完成后再继续。
3. **只绑 `www` 不绑裸域 `@` 红线**
   - 分站后台仅绑定 `www.<你的域名>`，严禁绑定裸域 `@`；裸域通过 Spaceship 免费 `URL Redirect` 做 `301 (Permanent)` 跳转至 `https://www.<你的域名>`，并删除全部 `@` 记录防止 CNAME 展平卡死检测。
4. **不展示拿货价 + 双口径加价幅度推荐与防亏防倒挂红线**
   - **严禁展示拿货价/进货价/成本价**：由于上游实时价格会随市场动态变动，所有面向代理的说明、预览表、JSON 报表与控制台日志**均不展示任何静态或动态拿货价**，统一只展示**加价幅度推荐**，且**全局兜底与逐品精配默认均按「加金额（+¥ 固定元）」推荐与写入**（遵循 `renmindeai.com` 游客=普通>高级>合伙人阶梯逻辑），同时附带「加百分比（+%）」作为备选参考。
   - 定价利润空间支持代理自选 **4 档**（`balanced` 标准推荐 / `low` 薄利走量 / `high` 高毛利稳赚 / `custom` 自定义），回复「全默认」自动采用标准推荐档（全局兜底固定金额 **`+¥10 / +¥10 / +¥7 / +¥5`**）。
   - **全档位强制生效的安全铁律**（含自定义）：脚本运行期仅在内存中读取实时底价参与计算，覆盖支付宝 4% 通道费底线，最低档（AI合伙人）加价幅度强制 `>= +5%`（小单保留最低正毛利）；若自定义填入低于 `5%` 的比例必须明确给出防亏警告并自动钳位到保本底线上方；逐品规格定价**必须显式填满全部 4 档**（支持固定元或百分比，严禁留空普通会员档导致继承倒挂）；自动跳过 `¥9999` 占位指引规格；严格保证 `游客价 >= 普通会员价 >= 高级会员价 >= AI合伙人价 >= 保本底线`；大额旗舰规格（大额单或零售价 `>= ¥190`）在固定金额模式下四档最终售价 **100% 凑整为 `5` 或 `0` 尾数**。
5. **默认官方售后兜底红线**
   - 店铺底部 3 个全局开关默认全开：`显示主站商品[全局]`、`显示会员等级价格`、`显示在线客服`，让小白实现零售后压力；若代理提供个人微信/QQ/TG，则追加写入店铺公告。

---

## 二、开局 4 句人话问答（支持「全默认」秒开跑）

开始执行前，用简短通俗的语言一次性向代理确认以下 4 项（若用户已在首条消息提供或直接回复「全默认」，无需重复追问，自动按默认值与**标准推荐档 `balanced`** 立即进入执行）：

| 编号 | 询问内容 | 默认值（不填或回「全默认」即采用） |
| --- | --- | --- |
| 1 | 你想给自己的 AI 营业厅起什么**店铺名称**？ | `<代理昵称>AI营业厅`（未提供则用 `星光AI营业厅`） |
| 2 | 想要什么**域名关键词**（英文/拼音，或直接已有域名）？ | 先按店名拼音生成 3~5 组短词实时查可用 `.com` / `.cc` |
| 3 | **定价利润空间**想选哪一档？（**默认按加金额 `+¥` 推荐**，新手直接选 1） | **1. 标准推荐档（`balanced`，默认加金额 `+¥`）** |
| 4 | 是否保留**官方悬浮客服兜底售后**？要不要在公告里顺手留你的个人微信/QQ？ | 保留官方客服（默认开启），暂不留个人号（后续随时可加） |

### 定价利润空间 4 选 1 速览（默认按加金额 `+¥` 推荐，不展示拿货价）

> **默认加金额说明**：后台「默认加价设置」与「规格定价」输入框均默认按**加金额（纯数字元，遵循 `renmindeai.com` 游客=普通>高级>合伙人逻辑）**填写——低价单保毛利、大额旗舰精准锁 `5/0` 尾数不虚高；如需切换加百分比可额外声明 `--markup-mode percent`！

| 利润档位 | 默认推荐：加金额（+¥｜全局兜底与游客价格带参考） | 备选参考：加百分比（+%｜游/普/高/合） |
| --- | --- | --- |
| **1. 标准推荐档（`balanced`，默认推荐）** | 全局兜底 `+¥10 / +¥10 / +¥7 / +¥5`；逐品：低价小单 `+¥5~8`｜中档月卡 `+¥3~11`｜高客单月卡 `+¥9~17`｜超大额旗舰 `+¥15~65+`（四档锁 `5/0` 尾数） | `+10% / +10% / +7% / +5%`（中档 `+14%~16%`，高客单 `+9.5%~11%`，超大额 `+6.5%~8.5%`） |
| **2. 薄利走量抢单档（`low`）** | 全局兜底 `+¥8 / +¥8 / +¥6 / +¥5`；逐品：低价小单 `+¥3~5`｜中档月卡 `+¥2~8`｜高客单月卡 `+¥7~14`｜超大额旗舰 `+¥10~50+`（四档锁 `5/0` 尾数） | `+8% / +8% / +6% / +5%`（中档 `+10%~12%`，高客单 `+7.5%~8.5%`，超大额 `+5.5%~7%`） |
| **3. 高毛利稳赚档（`high`）** | 全局兜底 `+¥18 / +¥15 / +¥10 / +¥6`；逐品：低价小单 `+¥8~12`｜中档月卡 `+¥4~18`｜高客单月卡 `+¥14~28`｜超大额旗舰 `+¥25~100+`（四档锁 `5/0` 尾数） | `+18% / +15% / +10% / +6%`（中档 `+20%~24%`，高客单 `+15%~17%`，超大额 `+10%~14%`） |
| **4. 自定义利润档（`custom`）** | 默认按自定义换算全局与逐品固定元（`+¥`）并强制 `>= +5%` 防亏钳位、0 倒挂与大额 `5/0` 尾数 | 可直接说目标比例（如「整体加 15%」或 `20%,16%,10%,6%`），同步附带 `+%` 口径对照 |

---

## 三、运行环境探测与 Cua 主导的硬性门禁（严禁私自降级 F12！）

开工前**必须先执行命令行主动探测**，绝不允许只看“当前会话有没有内置浏览器连接器”就私自降级到 Mode B（F12）：

1. **硬性探测命令（开工第 1 步必跑）**：
   - 检查是否已有内置浏览器/Computer Use（如 Antigravity / Orca / WorkBuddy Browser）；
   - **同时必须在终端执行** `cua-driver --version`（Windows 若不在 PATH，额外检查 `%LOCALAPPDATA%\Programs\Cua\cua-driver\bin\cua-driver.exe`）。
2. **硬性路由铁律**：
   - **只要检测到本机已安装 `cua-driver`** → **严禁降级到 Mode B / F12！** 即使当前工具（如 WorkBuddy、Codex CLI、DeepSeek Harness）未挂载 Cua MCP，也**直接通过命令行调用 `cua-driver call <tool> '<json>'`**（如 `cua-driver call list_windows`、`cua-driver call get_window_state`、`cua-driver call click`、`cua-driver call set_value`、`cua-driver call browser_prepare`）进入 **Mode A 全自动操控**！
   - **如果本机未检测到 `cua-driver` 且无内置浏览器** → **严禁直接跳过进入 F12！** 必须先主动提示并在用户同意后帮其执行 1 分钟安装命令（Windows：`irm https://cua.ai/driver/install.ps1 | iex`；macOS/Linux：`/bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"`）升级为 Mode A；**只有用户明确回复「不装 Cua，改用 F12」时，才允许降级至 Mode B**！

| 模式 | 触发条件 | 执行策略 | 适用典型平台 |
| --- | --- | --- | --- |
| **Mode A（首选全自动｜Cua 主导）** | 本机已装 **`cua-driver`**（MCP 或命令行 `cua-driver call` 均可）、或工具内置浏览器/Computer Use（Antigravity/Orca、WorkBuddy、OpenClaw），或 Playwright/Chrome MCP | 先用 Node 脚本生成标准配置与精确价格方案（内置脚本已自动兼容无代理直连与本机代理）；随后直接通过 **Cua Driver / 内置浏览器**操控代理平时打开的任意浏览器（Edge / 360 / QQ 浏览器 / 夸克 / Safari / Chrome），严格按 [references/backend-dom-playbook.md](references/backend-dom-playbook.md) 与 [references/spaceship-free-setup.md](references/spaceship-free-setup.md) 全自动完成填表、改价、绑域、防护与验收。 | **WorkBuddy + `cua-driver call`**、**Codex + Cua**、**DeepSeek Harness（原生支持 Cua）**、**Antigravity（含 Orca）**、Claude Code / Cursor + Cua、OpenClaw |
| **Mode B（仅用户明确拒绝装 Cua 时的备用）** | 用户明确回复不装 `cua-driver` 且无任何浏览器工具，但本机可执行 `node`（Node.js 18+） | 调用 `scripts/*.mjs` 生成成品文案、域名查询表、定价方案、以及控制台一键批处理 JS，最后用 `audit_site.mjs` 远程体检。 | 明确拒绝装驱动的纯 CLI 环境 |
| **Mode C（最后兜底｜纯图文保姆引导）** | 无 Cua / 浏览器控制工具，且本机未安装 Node.js 或无命令行权限 | 读取 [templates/site-copy.json](templates/site-copy.json) 直接渲染成品文案与会员权益，按 [references/pricing-rules.md](references/pricing-rules.md) 给出定价规则，并输出保姆级点击清单。 | 纯聊天窗口、受限环境 |

各工具安装目录、**Cua Driver（`trycua/cua`）一键安装与 `cua-driver call` 命令行直调用法**详见：[references/platform-install.md](references/platform-install.md)。

---

## 四、阶段 0 → 阶段 6 标准建站流水线

### 阶段 0：账号与入口自检（停顿门 1）
1. 确认代理已在 `https://www.renmindeai.com` 注册并开通「AI合伙人」权限，且能打开分站后台：`https://www.renmindeai.com/user/business/index`。
2. **停顿门**：若浏览器尚未登录，提示代理亲自完成登录（不询问账号密码），登录后回复「已登录」继续。

### 阶段 1：店铺装修、3 档会员体系与支付全开
1. **生成配置与文案**
   - Mode A / B 执行：
     ```bash
     node scripts/render_site_config.mjs --shop-name "<店铺名称>" [--domain "<域名>"] [--contact "<个人联系方式>"] [--out-dir ./ai-site-output]
     ```
   - 产出：`site-config.json`、`site-copy.md`、`console_fill_store.js`、`console_fill_levels.js`。
   - Mode C 直接按 [templates/site-copy.json](templates/site-copy.json) 替换占位符输出完整文案。
2. **配置店铺基础信息**（`/user/business/index`）
   - 填写店铺名称、网站标题（<=255 字）、保持模板为 `跟随主站模板`、填写 SEO 关键词（<=500 字）、SEO 描述（<=1000 字）、富文本店铺公告、底部介绍；确认底部 3 开关（`显示主站商品[全局]`、`显示会员等级价格`、`显示在线客服`）全开。
   - 点击 `保存设置` 后**必须刷新页面核验持久化**。
   - 精确 DOM 与富文本操作见 [references/backend-dom-playbook.md](references/backend-dom-playbook.md)。
3. **配置 3 档会员与分销权限**（`/user/businessMemberLevel/index`）
   - 升级收费方式：`补差价升级`。
   - 3 档默认配置：
     - 第 1 档：`普通会员`，升级价 `0.00`，不赠分销权
     - 第 2 档：`高级会员`，升级价 `99.00`，**不勾选** `购买后赠送顶级分销权限`
     - 第 3 档：`AI合伙人`，升级价 `299.00`，**勾选** `购买后赠送顶级分销权限`
   - **数字框避坑**：升级价输入框严禁简单追加输入（易出现 `0.0068000000...` 浮点尾数），必须原生 value 赋精确值并派发 `input`/`change` 事件，回读确认后再保存。
   - 依次点 3 个 `编辑权益` 写入富文本权益，弹窗确认按钮是 **`link "保存权益"`**（不是 `button`）。最后点底部 **`button "保存等级配置"`** 并刷新核验。
4. **开启全部支付通道**（`/user/business/payment`）
   - 逐一开启所有支付开关，刷新确认 `已开启 6 / 6 项`。

### 阶段 2：隐藏测试类与按所选利润档位全站防亏改价
1. **按代理所选利润档位生成双口径加价幅度推荐方案**（Mode A / B）
   ```bash
   # 极速 1:1 预置模式（<0.1秒秒出，直接按 renmindeai.com 实配 1:1 固定金额表 templates/pricing-preset.json 生成）
   node scripts/generate_pricing.mjs --preset-only --out-dir ./ai-site-output
   # 实时拉取模式（自动涵盖源头新增商品，默认 --margin-profile balanced --markup-mode amount）
   # 薄利走量档：--margin-profile low ｜ 高毛利稳赚档：--margin-profile high
   # 自定义期望加价：--margin-profile custom --retail-margin 15 ｜ 精确四档：--custom-margins 20,16,10,6
   node scripts/generate_pricing.mjs --upstream https://www.renmindeai.com --margin-profile balanced --markup-mode amount --out-dir ./ai-site-output
   ```
   - 自动拉取实时在售商品（按商品 ID 去重、含子分类、排除测试类）、自动跳过 `¥9999` 占位规格；运行期仅在内存中以实时底价完成断言，强制保证 **0 价格倒挂 + 覆盖 4% 支付宝通道费（最低档加价 `>= +5%`，自定义低于 5% 时明确警告并自动钳位）+ 大额旗舰四档尾数 100% 为 `5` 或 `0`**。
   - **彻底去拿货价展示**：产出的 `pricing-plan.json`、`pricing-table.md`、终端预览与 `console_apply_pricing.js` **严禁展示任何拿货价列或具体拿货金额**，统一只呈现 **加金额推荐（+¥，游/普/高/合）** 与 **加百分比推荐（+%，游/普/高/合）** 双口径视图。
2. **后台商品区三步执行**（`/user/business/masterProducts`）
   - **第一步（全局兜底加价｜默认加金额 `+¥`，遵循 `renmindeai.com` 逻辑）**：点 `默认加价设置` → 按当前所选利润档位依次填入对应四档固定金额纯数字（默认 `balanced` 填 `10 / 10 / 7 / 5`，即 `+¥10 / +¥10 / +¥7 / +¥5`；`low` 填 `8 / 8 / 6 / 5`；`high` 填 `18 / 15 / 10 / 6`；如显式选用 `--markup-mode percent` 再填带 `%`）→ 点 `link "保存"`。
   - **第二步（隐藏测试类）**：点左侧 `测试` 分类 → 关闭全部测试商品状态开关（遇 Layui 遮挡用合成点击）→ 刷新确认全部关闭。
   - **第三步（极速逐品/规格精准加价｜告别慢速逐个搜 ID）**：
     - **极速优先（15~25 秒跑完全站 33 个商品）**：将生成的 `console_apply_pricing.js` 在 `/user/business/masterProducts` 页面执行（Mode A 可直接用浏览器脚本执行能力或单次粘贴调用 `await window.__AI_SITE_PRICING__.applyAllFast()`），内置**按分类聚合（每分类只点一次）+ 当前页直配行（免重复搜索）+ 30ms DOM 就绪轮询 + 已一致自动跳过**，一次跑完全局兜底 + 隐藏测试 + 全站精配。
     - **纯 UI 点击极速避坑（若当前工具仅支持纯界面点击、无法执行页面脚本）**：按分类一次性遍历当前页可见商品行（**不要每改一个商品就重新点分类或搜索 ID**），优先精配大额旗舰（`>= ¥190` 锁 `5/0` 尾数）与多规格主力品，其余常规小单先吃全局兜底 `+¥10 / +¥10 / +¥7 / +¥5`，把耗时压缩 70% 以上；精确控件命名（`<specName>游客加价` 无空格 vs `<specName> <档位名>加价` 1 个空格）见 [references/backend-dom-playbook.md](references/backend-dom-playbook.md)。
   - 双口径加价幅度明细与 4 档对比见 [references/pricing-rules.md](references/pricing-rules.md)。

### 阶段 3：零付费选域与 Spaceship 中文站买域（停顿门 2）
1. **实时批量查可用域名**（Mode A / B）
   ```bash
   node scripts/check_domains.mjs <关键词1> <关键词2> --tlds com,cc,xyz,org,ai
   ```
   - 优先推荐干净易记的 `.com` 或低成本 `.cc`；提示代理 `.ai` 通常 2 年起注且价格偏高，避开溢价域名。
2. **停顿门（代理亲自在 Spaceship 中文站付款）**
   - 推荐购域入口统一使用 Spaceship 中文站：**`https://www.spaceship.com/zh/`**（支持支付宝付款）。代理在首页搜索选定域名，将**裸域名**加入购物车。
   - **强制核查购物车**：不勾选任何付费隐私、付费邮箱、付费防护、付费 SSL 或建站增值服务，确认仅含域名注册费后，由代理本人登录 Spaceship 并完成付款。
3. **Spaceship 中文站注册人/账单地址怎么填（最稳不风控，100% 合规）**
   - **直接填自己真实的国内地址拼音最稳**：Spaceship 支持支付宝付款，国家选 **`China`** 并填真实国内地址拼音可与付款地区一致，避免触发 Spaceship 风控锁号或 ICANN 信息抽查导致域名被暂停（`clientHold`）。严禁伪造虚假信息或冒填他人/海外地址。
   - **隐私完全无忧**：Spaceship 永久免费开启 **WHOIS 隐私保护（`Domain Privacy = Private`）**，填真实地址也不会在公开 WHOIS 中暴露个人信息。
   - **AI 帮你一键转拼音**：提示代理只需把自己的真实中文地址发给 AI，AI 按国际标准顺序（从小到大：门牌号/街道 → 区/县 → 市 → 省 → 邮编，国家选 `China`）转写成规范英文拼音字段，代理直接复制粘贴即可。

### 阶段 4：绑定 `www` 域名与 Spaceship 4 项免费防护
严格按 [references/spaceship-free-setup.md](references/spaceship-free-setup.md) 与 [references/backend-dom-playbook.md](references/backend-dom-playbook.md) 执行：
1. **分站后台申请 CNAME**（`/user/business/domain` → `＋ 添加域名`）
   - 保持默认 `CNAME 接入`，`绑定域名` **务必填写 `www.<你的域名>`**，点击 `提交域名`。
   - 进入域名详情页，若 CNAME 目标显示 `待生成` 则点击 `获取`，复制 `<code>` 中的真实 CNAME 目标地址。
2. **Spaceship 配置解析与免费 301 重定向**（`https://www.spaceship.com/application/advanced-dns-application/manage/<你的域名>`）
   - 在 `DNS Records` 添加 `CNAME` 记录：`Host = www`，指向刚刚复制的 CNAME 目标。
   - **核心避坑**：**删除全部 `@` 裸域记录**（防止根域 CNAME 展平导致检测卡在 `2 / 5 项`）。
   - 切换至 `URL Redirect` 标签：`Redirect to` 填写 `https://www.<你的域名>`，将默认的 `302 (Temporary)` 改为 **`301 (Permanent)`** 并点击 `Save`（自带免费 FreeSSL，双协议自动跳转）。
3. **核验 4 项免费基础防护**
   - `Privacy`：`Private`（免费 WHOIS 隐私）
   - `Auto-renew`：开启（防到期掉域）
   - `Transfer Lock`：已锁定（看到 `Unlock domain` 即已锁定，**切勿误点解锁**）
   - `DNSSEC`：在 Advanced DNS → `DNSSEC` 标签下免费开启
4. **分站后台一键检测至 `5 / 5 项`**
   - 回到分站后台域名详情页点 `立即检测`（DNS 生效通常 1~5 分钟），确认进度达到 `已完成 5 / 5 项`，列表页显示 `CNAME 正确`、HTTPS 证书已签发且自动续期开启。

### 阶段 5：上线全自动红绿灯体检验收
执行零登录远程体检脚本：
```bash
node scripts/audit_site.mjs --url https://www.<你的域名> --shop-name "<店铺名称>" --upstream https://www.renmindeai.com --report ./ai-site-output/audit-report.md
```
验收通过标准（全绿灯）：
- [ ] `https://www.<你的域名>` 返回 HTTP 200，标题包含店铺名
- [ ] `http://<你的域名>` 与 `https://<你的域名>` 均返回 `301`/`308` 跳转至 `https://www.<你的域名>`
- [ ] DoH 验证 `www.<你的域名>` 存在 CNAME 记录，`<你的域名>` 存在 DS（DNSSEC）记录
- [ ] 前台分类与商品列表 **0 测试商品露出**
- [ ] 全站去重在售商品：`is_substation = 1`、`show_member_level_prices = 1`、**0 价格倒挂**、大额规格（零售价 `>= 190`）四档尾数 **100% 为 `5` 或 `0`**、全规格严格高于保本防亏底线（覆盖 4% 支付通道费）

### 阶段 6：交付宣传包与日常运维交接
1. 向代理输出：
   - 专属网址：`https://www.<你的域名>`（以及更短的口头分享网址 `https://<你的域名>`，已自动 301 跳 `www`）
   - 2 条可直接发朋友圈/微信群的短文案
   - 上线体检红绿灯摘要
2. 引导代理收藏 [references/daily-ops-checklist.md](references/daily-ops-checklist.md)，每周只需花 3 分钟巡检新品价格与站点状态。

---

## 五、内置资源索引

### 参考手册（按需读取）
- [references/backend-dom-playbook.md](references/backend-dom-playbook.md)：分站后台精确页面控件、防浮点误差、Layui 遮挡点击、精确搜索与规格命名避坑手册
- [references/spaceship-free-setup.md](references/spaceship-free-setup.md)：Spaceship 中文站零付费买域、合规填址、`www` CNAME、删 `@` 防展平、FreeSSL 301 重定向与 4 项免费基础防护手册
- [references/pricing-rules.md](references/pricing-rules.md)：双口径加价幅度推荐（加金额 +¥ 与加百分比 +%）、4 档利润空间自选、不展示拿货价规范、4% 支付宝防亏钳位与大额 5/0 尾数铁律
- [references/platform-install.md](references/platform-install.md)：主流 AI 工具（Codex / Antigravity / DeepSeek Harness / WorkBuddy / Claude Code / Cursor / OpenClaw）安装与 **Cua Driver（`trycua/cua`）一键接入指南**
- [references/daily-ops-checklist.md](references/daily-ops-checklist.md)：上线后每周 3 分钟巡检与招收下级代理指南

### 模板与零依赖脚本（Node.js 18+，无需 `npm install`）
- [templates/site-copy.json](templates/site-copy.json)：店铺标题、SEO、富文本公告与 3 档会员权益标准模板
- [templates/pricing-preset.json](templates/pricing-preset.json)：1:1 对齐 `renmindeai.com` 实配方案的固定金额加价预置模板（全局 `+¥10/+¥10/+¥7/+¥5` + 全站 33 品 66 规格，不含拿货价）
- [scripts/render_site_config.mjs](scripts/render_site_config.mjs)：生成店铺配置、成品文案与后台 F12 一键填表脚本
- [scripts/check_domains.mjs](scripts/check_domains.mjs)：通过公共 RDAP 实时批量查询域名注册状态与价格区间参考
- [scripts/generate_pricing.mjs](scripts/generate_pricing.mjs)：实时拉取上游目录生成防亏防倒挂全站定价表与 F12 批量改价脚本
- [scripts/audit_site.mjs](scripts/audit_site.mjs)：零登录全站上线体检与红绿灯验收报告生成脚本
