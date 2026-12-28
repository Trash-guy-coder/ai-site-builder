# V2 验证方法

从仓库根目录运行。离线测试使用 Node.js 内置测试框架，HTTP 响应在进程内模拟，不需要真实账号。

```sh
node --test tests/regression.test.mjs tests/boundaries.test.mjs
```

## 浏览器集成测试

需要 Cua Driver 和支持独立浏览器的系统。使用干净的测试副本，以下命令会生成或替换测试副本中的 ai-site-output。不要在生产计划目录下运行。

```sh
node scripts/cua.mjs preflight
node scripts/render_site_config.mjs --shop-name "示例营业厅" --domain example.org
node scripts/generate_pricing.mjs --preset-only
node tests/cua-forms.mjs
node tests/cua-live.mjs --full
```

- 测试页只监听 127.0.0.1 随机端口。每个测试单独启动临时浏览器，使用真实 Cua MCP 的语义快照、输入和点击工具。页面内的测试代码模拟商家后台和存储，不在其他网站执行。
- 表单测试覆盖店铺、会员、支付、域名绑定。测试页提供带标签的 HTML 源码输入区和初始为空的升级价格框。注册商记录、301 与 DNSSEC 使用模拟控件测试。
- 定价测试读取刚生成的计划驱动隔离页面。默认预置覆盖固定金额、默认百分比和留空继承。测试会给普通会员框预置旧值，检查重填或清空后的回读。实时报价存在冲突时请单独核对，避免用冲突预览作为生产计划。它会分别计时首次写入并重新打开核对、重复运行和刷新后独立核验。生产 CLI 写入后还会执行独立核验。省略 --full 可只跑前两件商品。
- 真实网站的登录、权限、外部服务、动态加载、非空数字框、非标准编辑器及证书签发都需现场确认。模拟页通过不能证明真实网站写入成功。
