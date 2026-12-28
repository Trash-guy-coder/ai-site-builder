import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { connect, bind, isolated } from '../scripts/cua_preflight.mjs';
import { store, payment } from '../scripts/cua_store.mjs';
import { members } from '../scripts/cua_members.mjs';
import { domain } from '../scripts/cua_domain.mjs';
const cfg = JSON.parse(readFileSync(new URL('../ai-site-output/site-config.json', import.meta.url)));
cfg.meta.apexDomain = 'example.org';
cfg.meta.wwwDomain = 'www.example.org';
function fixture() {
  const body = document.body;
  const state = JSON.parse(localStorage.getItem('settings') || '{}');
  function save() {
    localStorage.setItem('settings', JSON.stringify(state));
    document.querySelector('output').textContent = '保存成功';
  }
  const add = (tag, text = '', parent = body) => {
    const e = document.createElement(tag);
    parent.appendChild(e);
    e.textContent = text;
    return e;
  };
  function field(label, key = label, tag = 'input', parent = body) {
    const e = add(tag, '', parent);
    e.setAttribute('aria-label', label);
    e.value = state[key] || '';
    e.oninput = () => {
      state[key] = e.value;
    };
    return e;
  }
  function flag(name, key = name, role = 'checkbox') {
    const e = add('input');
    e.type = 'checkbox';
    e.role = role;
    e.setAttribute('aria-label', name);
    e.checked = !!state[key];
    e.onchange = () => {
      state[key] = e.checked;
    };
    return e;
  }
  add('output');
  const path = location.pathname;
  if (path.includes('MemberLevel')) {
    const select = add('select');
    select.setAttribute('aria-label', '本站会员等级升级收费方式');
    for (const name of ['普通', '补差价升级']) add('option', name, select);
    select.value = state.mode || '普通';
    select.onchange = () => (state.mode = select.value);
    const dlg = add('dialog');
    for (let i = 1; i <= 3; i++) {
      add('br');
      const f = field('本站第' + i + '档等级名称');
      if (i > 1) {
        const price = field(f.value + '本站升级价格', 'price' + i);
        price.type = 'number';
        const update = f.oninput;
        f.oninput = () => {
          update();
          price.setAttribute('aria-label', f.value + '本站升级价格');
        };
        flag('购买后赠送顶级分销权限', 'flag' + i);
      }
      add('button', '编辑权益').onclick = () => {
        dlg.replaceChildren();
        field('HTML', 'benefits' + i, 'textarea', dlg);
        add('button', '保存权益', dlg).onclick = () => dlg.close();
        add('button', '取消', dlg).onclick = () => dlg.close();
        dlg.showModal();
      };
    }
    add('button', '保存等级配置').onclick = save;
  } else if (path.endsWith('payment')) {
    const output = add('div');
    const update = () =>
      (output.textContent = '已开启 ' + document.querySelectorAll('input:checked').length + ' / 6 项');
    for (let i = 0; i < 6; i++) {
      const f = flag('支付方式' + i, 'p' + i, 'switch');
      f.onchange = () => {
        state['p' + i] = f.checked;
        save();
        update();
      };
    }
    update();
  } else if (path.endsWith('domainAdd')) {
    add('div', 'CNAME 接入');
    field('绑定域名', 'domain');
    add('button', '提交域名').onclick = () => {
      save();
      location.href = '/user/business/domain';
    };
  } else if (path.endsWith('domain')) {
    add('div', '域名列表 CNAME');
    add('div', state.domain || '');
  } else {
    for (const l of ['店铺名称', '网站标题', 'SEO 关键词', 'SEO 描述', '底部介绍']) field(l);
    field('HTML', 'notice', 'textarea');
    for (const l of ['显示主站商品', '显示会员等级价格', '显示在线客服']) flag(l);
    add('button', '保存设置').onclick = save;
  }
}
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html;charset=utf-8');
  res.end('<!doctype html><title>ASB Forms</title><body><script>(' + fixture.toString() + ')()</script>');
}).listen(0, '127.0.0.1');
let driver;
try {
  driver = await connect();
  const page = await bind(driver, await isolated(driver), 'http://127.0.0.1:' + server.address().port, {
    fresh: true
  });
  for (const [name, run] of Object.entries({ store, members, payment, domain })) {
    const result = await (name === 'payment' ? run(page, 'apply') : run(page, cfg, 'apply'));
    assert.equal(result, name === 'domain' ? 'listed' : 'verified');
    console.log(name, result);
  }
} finally {
  driver?.close();
  server.close();
}
