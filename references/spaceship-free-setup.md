# Spaceship 中文站选域与购买、合规填址、www 解析与 4 项免费防护实操手册

本手册严格遵循**零额外付费红线**：仅支付裸域名本身注册费，不勾选任何付费插件/邮箱/防护/SSL，全部利用 Spaceship 与分站系统自带的免费能力完成生产级上线。

---

## 一、常用入口地址

- **推荐域名购买入口（Spaceship 中文站，支持支付宝）**：`https://www.spaceship.com/zh/`
- Domain Manager（域名列表）：`https://www.spaceship.com/application/domain-list-application/`
- Advanced DNS（高级解析与 DNSSEC）：`https://www.spaceship.com/application/advanced-dns-application/manage/<你的域名>`

---

## 二、选域与购买避坑指南（代理本人亲自付款）

1. 先用内置脚本实时查询可用域名：
   ```bash
   node scripts/check_domains.mjs <关键词1> <关键词2> --tlds com,cc,xyz,org,ai
   ```
2. **选后缀建议**：
   - 首选简短易记、无连字符的 `.com`（通用信任度最高）或低价 `.cc` / `.xyz`。
   - 提醒代理：`.ai` 通常要求 **2 年起注**且单价较高，新手非必需不建议首单选购；同时避开标有 `Premium` 的溢价域名。
3. **打开中文站核价并核查购物车**：
   - 直接打开 Spaceship 中文站 **`https://www.spaceship.com/zh/`**，在首页搜索框输入你挑好的域名，只把目标**裸域名**加入购物车。
   - **一律不勾**任何付费增值服务（如付费邮箱、付费 SSL、付费网站托管、付费 CDN、付费高级安全等）。
   - **停顿门**：AI 严禁索要 Spaceship 账号密码、验证码与支付信息，由代理亲自完成登录与付款（支持支付宝）。

---

## 三、注册人和账单信息

请本人在注册商页面按表单要求填写真实资料。不要把家庭地址、证件、验证码或支付资料发送到聊天中。使用拼音时可参考 Country、State / Province、City、Address Line 1、Postal Code 对应国家、省份、城市、街道门牌和邮编。向注册商确认所选后缀的隐私保护状态及收费条款。

---

## 四、配置 `www` CNAME + 删裸域 `@` + 免费 FreeSSL 301 重定向

在分站后台 `/user/business/domainAdd` 绑定 `www.<你的域名>` 并拿到 `<code>` 里的 `<CNAME目标>` 后，打开：
`https://www.spaceship.com/application/advanced-dns-application/manage/<你的域名>`

### 第 1 步：添加 `www` 的 CNAME 记录
1. 进入 **`DNS Records`** 标签（若首次进入弹出引导气泡/弹窗，先关闭弹窗）。
2. 点击新增记录按钮，选择记录类型为 `CNAME`（**注意**：展开类型下拉时要排除表格已有行里的 `CNAME` 按钮，避免误点）。
3. 填写字段：
   - **Type**：`CNAME`
   - **Host**：`www`
   - **Value / Target**：粘贴分站后台提供的 `<CNAME目标>`
   - **TTL**：默认即可（如 30 min / Automatic）
4. 保存记录。

### 第 2 步：核对根域已有记录
确认已有网站、邮件、验证和跳转服务的用途。遇冲突暂停，禁止自动清空或覆盖记录。

### 第 3 步：配置裸域免费 FreeSSL 301 永久重定向
1. 在同一个 Advanced DNS 页面，切换到 **`URL Redirect`** 标签。
2. 填写：
   - **Source / Host**：根域 `@`（默认即裸域 `<你的域名>`）
   - **Redirect to**：`https://www.<你的域名>`
   - **Redirect type**：把默认的 `302 (Temporary)` **务必切换为 `301 (Permanent)`**
3. 点击 **`Save`** 保存。
4. Spaceship 会自动为该重定向免费签发 **FreeSSL** 证书，让 `http://<你的域名>` 与 `https://<你的域名>` 双协议均可无缝 `301` 跳转至 `https://www.<你的域名>`。

---

## 五、核验 4 项域名设置

逐项核对是否可用及是否收费。

1. **WHOIS 隐私保护（`Privacy`）**
   - 在 Domain Manager 中查看域名状态，确认显示 **`Private`**（免费隐藏注册人信息，防止垃圾骚扰）。
2. **自动续费（`Auto-renew`）**
   - 说明自动续费状态及费用，由域名持有人决定是否开通。
3. **域名防盗转移锁（`Transfer Lock`）**
   - 在 Domain Manager 点击域名 → `Transfer` → `Transfer domain`。
   - **防手滑提醒**：页面只要显示按钮 **`Unlock domain`**，即表示**已经处于锁定状态**！**切勿误点解锁**！只有显示 `Lock domain` 时才需要点击锁定。
4. **DNSSEC 防劫持加密**
   - 在 Advanced DNS 页面切换到 **`DNSSEC`** 标签。
   - 打开开关启用 DNSSEC（Spaceship 免费自动完成 DS 记录配置，无需手动填密钥）。

---

## 六、回到分站后台验收 `5 / 5 项`（含卡 3/5 项排错）

1. DNS 生效通常需要 1~5 分钟。
2. 返回 `https://www.renmindeai.com/user/business/domain` 打开刚绑定的 `www.<你的域名>` 详情页，点击 **`立即检测`**。
3. 确认 5 步检测全部通过（`已完成 5 / 5 项`），免费 HTTPS 证书签发成功且自动续期开启。
4. **若卡在 `3 / 5 项`（检测 CNAME 已通过，但「申请 HTTPS 证书」提示 `CA 无法解析域名的有效地址，请检查 CNAME 目标及其 A/AAAA 记录`）**：
   - 运行 `node scripts/audit_site.mjs --url https://www.<你的域名>`，脚本会自动检测 CDN 目标本身是否已下发节点 IP；
   - 先比对后台分配的目标。若记录一致但目标无地址，等待后重试，并联系平台核实 CDN 状态。不要删除或重新绑定已有域名。
5. 完成后按 [Cua 原生执行指南](cua-v2.md)执行含计划和上游对照的验收。
