export function prices(row) {
  const cells = row?.cells;
  if (
    !Array.isArray(cells) ||
    cells.length !== 4 ||
    cells.some((c) => !/^\d+(\.\d+)?$/.test(String(c?.price)) || !Number.isFinite(+c.price))
  )
    throw new Error('规格价格缺档或格式错误');
  return cells.map((c) => Number(c.price));
}
export function matrix(raw) {
  const rows = Array.isArray(raw) ? raw : raw?.cells ? [raw] : Object.values(raw || {});
  if (!rows.length) throw new Error('商品缺少价格明细');
  const seen = new Set();
  for (const row of rows) {
    prices(row);
    const name = String(row.spec || '默认规格').trim();
    if (seen.has(name)) throw new Error('同一商品存在重名规格');
    seen.add(name);
  }
  return rows;
}
export async function categoryItems(origin, id, json) {
  const list = [],
    seen = new Set();
  for (let page = 1; page <= 100; page++) {
    const res = await json(
      origin +
        '/user/api/index/commodity?categoryId=' +
        encodeURIComponent(id) +
        '&page=' +
        page +
        '&limit=100'
    );
    if (!Array.isArray(res.data) || Number(res.code) === 0) throw new Error('分类读取失败 ' + id);
    for (const row of res.data) {
      if (!Number.isSafeInteger(+row.id) || +row.id < 1 || seen.has(+row.id))
        throw new Error('商品 ID 无效或分页重复 ' + id);
      seen.add(+row.id);
      list.push(row);
    }
    const total = Number(res.total ?? res.count);
    if (Number.isFinite(total) && total > list.length) {
      if (!res.data.length) throw new Error('分类分页不完整 ' + id);
    } else if (res.data.length < 100 || list.length === total) return list;
  }
  throw new Error('超出分页上限，请核对目录');
}
