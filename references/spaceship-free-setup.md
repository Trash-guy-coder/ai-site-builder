# Spaceship 中文站零付费买域、合规填址、www 解析与 4 项免费防护实操手册

本手册严格遵循**零额外付费红线**：仅支付裸域名本身注册费，不勾选任何付费插件/邮箱/防护/SSL，全部利用 Spaceship 与分站系统自带的免费能力完成生产级上线。

---

## 一、常用入口地址

- **推荐域名购买入口（Spaceship 中文站，支持支付宝）**：`https://www.spaceship.com/zh/`
- Domain Manager（域名列表）：`https://www.spaceship.com/application/domain-list-application/`
- Advanced DNS（高级解析与 DNSSEC）：`https://www.spaceship.com/application/advanced-dns-application/manage/<你的域名>`

---

## 二、零付费买域避坑指南（代理本人亲自付款）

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

## 三、Spaceship 中文站注册人/账单地址怎么填（最稳不风控）

初次在海外域名商买域名，新手最容易卡在「注册人 / 账单地址（Registrant / Billing Address）」这一步。记住以下 **3 条最稳原则**：

1. **直接填自己真实的国内地址拼音最稳（切勿瞎编或冒填他人/海外地址）**：
   - Spaceship 支持支付宝付款。将国家选为 **`China`** 并如实填写自己真实的国内地址拼音，可以让**注册人国家与支付宝付款地区完全一致**。
   - 这样做既能最大程度避免触发 Spaceship 风控锁号/砍单，也能防止后续遇到 ICANN 注册人信息合规抽查时因信息不实导致域名被暂停（`clientHold`）。
2. **隐私完全无忧，不会对外泄露个人信息**：
   - Spaceship **永久免费开启 WHOIS 隐私保护（`Domain Privacy = Private`）**，填写自己真实国内地址并不会在公开 WHOIS 查询中暴露你的姓名、电话或住址。
3. **让 AI 帮你一键转成规范英文拼音，零脑力负担、100% 合规**：
   - 你只需要把自己的真实中文地址发给 AI，让 AI 按国际标准顺序（**从小到大**：门牌号/小区/街道 → 区/县 → 市 → 省 → 邮编，国家选 `China`）转写成规范的英文拼音字段，逐格复制粘贴进表单即可：
     - **Country / 国家**：`China`
     - **State / Province / 省**：省份拼音（直辖市填市名拼音）
     - **City / 城市**：城市拼音
     - **Address Line 1 / 详细地址**：从小到大写门牌号、楼栋、小区/街道与区县拼音
     - **Postal / ZIP Code / 邮编**：6 位真实国内邮编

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

### 第 2 步：删除全部 `@` 裸域记录（核心避坑！）
- **为什么必须删 `@`？**
  - Spaceship 会把根域 `@` 上的 CNAME 自动展平为 A 记录，这会导致分站后台做字面 CNAME 检测时永久卡死在 `2 / 5 项`；残留的默认 `@` 停放 A 记录也会与 URL Redirect 冲突。
- **操作**：
  - 在 `DNS Records` 列表中找到所有 `Host` 为 `@`（或根域）的 A / AAAA / CNAME / URL Redirect 冲突记录，逐一点击 `Delete` 删除。
  - **控件避坑**：若 `Delete` 按钮被悬停容器遮挡，使用合成 DOM 点击或将鼠标悬停在目标行右侧显露按钮后再点。

### 第 3 步：配置裸域免费 FreeSSL 301 永久重定向
1. 在同一个 Advanced DNS 页面，切换到 **`URL Redirect`** 标签。
2. 填写：
   - **Source / Host**：根域 `@`（默认即裸域 `<你的域名>`）
   - **Redirect to**：`https://www.<你的域名>`
   - **Redirect type**：把默认的 `302 (Temporary)` **务必切换为 `301 (Permanent)`**
3. 点击 **`Save`** 保存。
4. Spaceship 会自动为该重定向免费签发 **FreeSSL** 证书，让 `http://<你的域名>` 与 `https://<你的域名>` 双协议均可无缝 `301` 跳转至 `https://www.<你的域名>`。

---

## 五、核验 4 项免费基础安全防护

全部免费自带，逐项检查确认：

1. **WHOIS 隐私保护（`Privacy`）**
   - 在 Domain Manager 中查看域名状态，确认显示 **`Private`**（免费隐藏注册人信息，防止垃圾骚扰）。
2. **自动续费（`Auto-renew`）**
   - 在域名详情页确认 **`Auto-renew`** 已开启，防止一年后忘记续费掉域被抢注。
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
   - 如果确认 `www.<你的域名>` 的 CNAME 已生效，但 **CNAME 目标本身查不到 A/AAAA 节点 IP**，说明**你的 Spaceship 配置完全正确，是平台 CDN 侧尚未同步完成或节点分配异常**：先等一轮自动重试（5~15 分钟）再点 `立即检测`，若超过 15~30 分钟仍失败，直接点页面右下角 **「在线客服」** 让平台刷新/重新分配 CDN 节点（或删除该域名记录重新添加一次获取新 CNAME）。
5. 5/5 项全绿后，运行 `node scripts/audit_site.mjs --url https://www.<你的域名>` 完成全站红绿灯验收。
