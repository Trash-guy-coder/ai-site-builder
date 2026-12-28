/** Real Cua transport + isolated local site only. No account or external writes. */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { bind, connect, isolated } from '../scripts/cua_preflight.mjs';
import { verifyPrices } from '../scripts/cua_verify.mjs';
import { pricing } from '../scripts/cua_pricing.mjs';
const plan = JSON.parse(readFileSync(new URL('../ai-site-output/pricing-plan.json', import.meta.url)));
if (!process.argv.includes('--full')) {
  plan.products = plan.products.slice(0, 2);
  const specs = plan.products.flatMap((p) => p.specs);
  Object.assign(plan.stats, {
    totalProducts: 2,
    totalSpecs: specs.length,
    pricedSpecs: specs.filter((s) => !s.skipped).length
  });
}
const payload = JSON.stringify(plan).replaceAll('<', '\\u003c');
const html =
  '<!doctype html><meta charset=utf-8><title>ASB local</title><style>body{margin:6px}input{width:80px}dialog{position:fixed;top:10px}</style>' +
  '<button onclick="openPrice()">默认加价设置</button><nav></nav><table><thead><tr><th>ID</th><th>操作</th></tr></thead><tbody></tbody></table><dialog></dialog>' +
  '<script>const plan=' +
  payload +
  ';' +
  String.raw`
let saves=0;
const store=JSON.parse(localStorage.getItem('prices')||'{}');
const dialog=document.querySelector('dialog');
function add(parent,tag,name,click){
  const el=parent.appendChild(document.createElement(tag));el.textContent=name;el.onclick=click;return el
}
function openPrice(p){
  dialog.replaceChildren();
  const data=store[p?.id||0]||{};
  const fields=[];
  function field(key,label){
    const i=add(dialog,'input','');
    i.placeholder=label;i.value=data[key]??(plan.meta.markupMode==='mixed' && p && String(label).endsWith(' 普通会员加价') ? '99.90' : '');
    fields.push([key,i])
  }
  if(p){
    for(const spec of p.specs){
      for(const suffix of ['游客',...plan.tierNames.map(n=>' '+n)]){
        const label=spec.specName+suffix+'加价';
        field(label,label)
      }
      add(dialog,'br','')
    }
  }else for(let i=0;i<4;i++)field(i,'例如 10% 或 2');
  const save=add(dialog,'a','保存',e=>{
    e.preventDefault();
    store[p?.id||0]=Object.fromEntries(fields.map(([k,i])=>[k,i.value]));
    localStorage.setItem('prices',JSON.stringify(store));
    saves++;
    dialog.close();dialog.replaceChildren();
  });
  save.href='#';
  add(dialog,'button','取消',()=>{dialog.close();dialog.replaceChildren()});
  dialog.showModal()
}
for(const cat of new Set(plan.products.map(p=>p.categoryName))){
  add(document.querySelector('nav'),'button',cat,()=>{
    const tbody=document.querySelector('tbody');tbody.replaceChildren();
    for(const p of plan.products.filter(p=>p.categoryName===cat)){
      const tr=add(tbody,'tr','');add(tr,'td','ID '+p.id);
      add(add(tr,'td',''),'button','规格定价',()=>openPrice(p))
    }
  })
}
</script>`;
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html;charset=utf-8');
  res.end(html);
}).listen(0, '127.0.0.1');
let d;
try {
  d = await connect();
  const page = await bind(d, await isolated(d), 'http://127.0.0.1:' + server.address().port, { fresh: true });
  for (const mode of ['apply', 'apply', 'verify']) {
    const result = [],
      t = Date.now();
    const record = (id, status) => {
      if (typeof id === 'number') result.push(status);
      if (result.length && result.length % 10 === 0) console.log(mode, result.length, Date.now() - t);
    };
    if (mode === 'verify') await verifyPrices(page, plan, record);
    else await pricing(page, plan, mode, record);
    assert.equal(result.length, plan.products.filter((p) => p.specs.some((s) => !s.skipped)).length);
    assert(
      result.every((s) => s === (mode === 'verify' ? 'persisted' : globalThis.ran ? 'unchanged' : 'verified'))
    );
    globalThis.ran = true;
    console.log(mode, result.length, Date.now() - t, 'ms', result[0]);
  }
} finally {
  d?.close();
  server.close();
}
