# Cua 原生执行指南 · v2.1.0

面向调用本技能的 AI。命令在技能目录执行，使用 Node.js 18.3+ 和 Cua Driver 的 stdio MCP。无需 npm 安装依赖，无需把代码粘贴进网页。每条命令保持一个驱动进程，多阶段可合并在一条命令中。

## 1. 探测与绑定

```sh
node scripts/cua.mjs preflight
node scripts/cua.mjs preflight --app msedge
node scripts/cua.mjs --help
```

- 已打开并授权的窗口优先。只展示进程和窗口编号，不打印标题、网址或登录资料。把下文的 `--profile shop01` 整段换成 `--pid 进程号 --window 窗口号`。每次启动重新获取编号。指定窗口仅保留一个目标站标签，先由本人登录并打开后台。
- 已授权的驱动服务可以加 `--socket 本机端点`。只有本人明确同意将该窗口接入 Cua 后，才使用 `--prepare` 请求连接现有配置。驱动拒绝时不自行提高权限或改动浏览器安全设置。
- 独立窗口可用 `--profile shop01` 启动。每店一个专用名称，浏览器配置可能保留登录态，不要在共享电脑使用。本人完成登录后回到目标页，最长等五分钟。命令结束时窗口可能随会话关闭。
- 仅在驱动能精确绑定目标标签时运行批量流程。对 Safari、360、QQ、夸克等浏览器，按实际能力尝试 Cua 桌面无障碍控件或工具内置浏览器。未经实测不得承诺兼容。若只能视觉操作，按[控件手册](backend-dom-playbook.md)逐项核实并保存，无法确认的项标记未完成。
- 登录、验证码、付款必须由本人操作。不收集密码、Cookie、恢复码或支付信息。旧版控制台文件不再生成，升级时不要执行旧文件。
- 如果驱动要求授权、页面被遮挡、控件改名、弹窗无法关闭、出现非预期跳转或快照不完整，先核实现场。不要盲点、强制注入网页脚本或绕过站点限制。

## 2. 准备店铺和价格

每家店单独使用工作目录。示例采用默认输出目录 `ai-site-output`，自定义时生成器用 `--out-dir`，执行器用 `--dir` 指向同一目录。

```sh
node scripts/render_site_config.mjs --shop-name "示例营业厅" --domain example.org
node scripts/generate_pricing.mjs
node scripts/cua.mjs store members pricing --profile shop01
node scripts/cua.mjs store members pricing --profile shop01 --apply
node scripts/cua.mjs payment --profile shop01 --apply
```

- 按用户实际店名、联系方式和已购域名替换参数。未购买时省略域名，购买后用相同店铺参数补生成。先确认登录账号、店名、会员权益及定价范围。开通六项支付单独执行，只在符合用户意愿时操作。
- 默认预览只打开页面、切换分类、输入搜索词、查看并关闭弹窗，不提交业务表单。店铺预览仅比文本，会员预览仅比名称。加入 `--apply` 才会保存，`--verify` 只读复核。某一阶段失败时后续阶段不会开始。
- 标准档按商品 ID 和规格名匹配人民的 AI 四档价差与预置。新品以最低加价为起点保留各档差价。按[定价规则](pricing-rules.md)区分推算和调整金额，升级后重新生成计划。已有金额变化时停止并列出规格。获得用户同意后才运行 `node scripts/generate_pricing.mjs --reprice-conflicts`，只重新计算冲突项。明确选择 low、high、custom 或百分比时按选定规则实时计算。
- `--preset-only` 是离线预览和测试模式，仅支持标准档固定金额。未经实时核验的计划、快照计划、超过 24 小时的计划或上次生成失败的目录均不可用于自动写入。计划为本地可信输入，不接收他人改写的计划。
- 店铺公告和权益需要可识别的 HTML 源码输入区。数字框拒绝替换时，不追加数字。用 Cua 桌面精确赋值或人工复核，确保价格为 99 和 299，第二档不送分销权、第三档赠送。已存在的备案号和模板样式不覆盖。
- 进度在 `ai-site-output/cua-阶段-模式.json`。中断后核实当前页保存情况，再运行相同阶段。定价每次重新读取，不依赖旧索引；一致项免写。已提交但结果不明时只重试回读。整批结束重新加载后台复核，商品标记 `persisted` 表示刷新后四档匹配。进度文件只记录状态和商品编号，不能替代前台检查。

## 3. 绑定与解析

本人选域付款，明确完成后，核实配置中的域名。不同站点分开执行。注册商命令示例使用英文界面，现有窗口需打开对应域名的 Advanced DNS 页。

```sh
node scripts/cua.mjs domain --profile shop01 --apply
node scripts/cua.mjs cname --profile registrar01 --target target.example.org --apply
node scripts/cua.mjs redirect --profile registrar01 --apply
node scripts/cua.mjs dnssec --profile registrar01 --apply
node scripts/cua.mjs domain --profile shop01 --verify
```

将示例目标替换为后台域名详情页明确分配的 CNAME。候选字符串不作为授权依据。已绑定时只查列表，不重复提交。仅对新域名、核实没有冲突记录后添加 www CNAME 与裸域 301。不要删除或替换已有记录。若控件不匹配，按[Spaceship 手册](spaceship-free-setup.md)使用 Cua 逐项核实。隐私保护、防转移锁、自动续费和 HTTPS 证书到期日需另行核对，任何付费选项由本人决定。域名列表存在不代表已上线。

## 4. 验收

```sh
node scripts/audit_site.mjs --url https://www.example.org --shop-name "示例营业厅" --upstream https://www.renmindeai.com --plan ./ai-site-output/pricing-plan.json --report ./ai-site-output/audit-report.md
```

把网址和店名换成真实目标。上游须与目标站不同。退出码 0 表示本轮所检项目通过，1 表示失败，2 表示告警或证据不全。缺少完整上游和计划比对时不发全绿。核实 DNS、证书、后台持久化和前台价格后再对外推广。不承诺固定时长或盈利。
