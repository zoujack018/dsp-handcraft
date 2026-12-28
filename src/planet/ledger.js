// 全球：总账。几块合在一起，要从外星运来什么、能运走什么、电够不够。
// 从外面运来不算缺：各个星球互相供货，这里只列数，不报错（用户 12/27）。

/** 一条产线（calculateLine 的结果）做出来的：目标、副产物（by）、几种产物一起出时比要的多出来的。自己又用掉的，ledgerOf 里和原料抵掉 */
export const makesOf = (calc) => [
  ...calc.targets.map((t) => ({ item: t.itemId, rate: t.rate })),
  ...[...calc.byproducts, ...calc.flows.filter((f) => f.extra)].map((x) => ({ item: x.itemId, rate: x.rate, by: true })),
];

/**
 * plots：每块一份 { makes: [{ item, rate }], needs: [{ item, rate }], use 用电 W, gen 发电 W }，一样的两块就给两份。
 * 返回 { bring: 要运来的, send: 能运走的（must 是没有哪块当目标做、顺带出来的，不运走会堵）, use, gen }，每分钟多少，多的在前。同一样东西一块做、另一块用的先在星球里抵掉
 */
export function ledgerOf(plots) {
  const net = new Map();
  let use = 0, gen = 0;
  const add = (list, sign) => { for (const { item, rate } of list ?? []) if (rate > 0) net.set(item, (net.get(item) ?? 0) + sign * rate); };
  for (const p of plots) {
    add(p.makes, 1);
    add(p.needs, -1);
    use += p.use ?? 0;
    gen += p.gen ?? 0;
  }
  // 差得很小的是取整的零头，不写
  const total = new Map();
  for (const p of plots) for (const { item, rate } of [...(p.makes ?? []), ...(p.needs ?? [])]) total.set(item, Math.max(total.get(item) ?? 0, rate));
  const rows = [...net].filter(([item, r]) => Math.abs(r) > Math.max(1e-6, total.get(item) * 0.002)).map(([item, r]) => ({ item, rate: r }));
  const most = (a, b) => b.rate - a.rate, goals = new Set(plots.flatMap((p) => (p.makes ?? []).filter((x) => !x.by).map((x) => x.item)));
  return {
    bring: rows.filter((x) => x.rate < 0).map((x) => ({ item: x.item, rate: -x.rate })).sort(most),
    send: rows.filter((x) => x.rate > 0).map((x) => (goals.has(x.item) ? x : { ...x, must: true })).sort(most),
    use, gen,
  };
}
