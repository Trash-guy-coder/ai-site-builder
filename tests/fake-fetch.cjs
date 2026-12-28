globalThis.fetch = async (url) => {
  const { hostname: h, pathname: p, searchParams: q } = new URL(url);
  const problem = process.env.ASB_FAULT;
  const json = (data) => Response.json({ code: 1, data });
  if (q.has('type'))
    return Response.json({
      Status: 0,
      Answer: [{ type: { CNAME: 5, A: 1, AAAA: 28, DS: 43 }[q.get('type')], data: 'node.example.org' }]
    });
  if (h === 'demo.invalid') return Response.redirect('https://www.demo.invalid/', 301);
  if (p === '/') return new Response('<title>demo</title>');
  if (p.endsWith('/data'))
    return json([
      { id: 1, name: 'A' },
      { id: 2, name: 'B' }
    ]);
  if (p.endsWith('/commodity')) {
    if (q.get('categoryId') === '2')
      return problem === 'category' ? new Response('', { status: 503 }) : json([]);
    return json([{ id: 21, name: 'item' }]);
  }
  if (p.endsWith('/commodityDetail')) {
    if (problem === 'detail') return new Response('', { status: 503 });
    const values =
      problem === 'mixed'
        ? h === 'www.demo.invalid'
          ? [222, 221.1, 215.07, 211.05]
          : [240, 230, 220, 201]
        : h === 'www.demo.invalid'
          ? { missing: [60], empty: [], wrong: [61, 60, 57, 55], inverted: [60, 61, 57, 55] }[problem] || [
              60, 60, 57, 55
            ]
          : [60, 55, 51, 50];
    return json({
      is_substation: 1,
      show_member_level_prices: 1,
      level_price_compare_matrix: [{ spec: 'default', cells: values.map((price) => ({ price })) }]
    });
  }
  return new Response('', { status: 404 });
};
