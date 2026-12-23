// 计算器表下面的原理图（用户 12/19：表短的时候下面一大片空白，不好看）：把这次算出来的清单拼成生产图，交给 ui/scheme.js 摆、
// ui/schematic.js 画，样子和生成器生成前画布里那张一样（原料在左、成品在右，直角细线；每样东西在用它的那组紧左边）。
// 一组工厂一个方块（同一组出几样的算一个），不写字母（计算器没有布局图）；外部供应的和原料一样画成矿卡。
// 纯函数：给 compute() 的结果，出 scheme() 要的生产图
const KIND = { 冶炼设备: 'smelter', 化工设备: 'chemical', 研究站: 'lab' };

/** res：compute() 的结果；shown(名字) 页面上的叫法。返回 { groups, items }（同引擎预告的 graph），没有要做的返回 null */
export function chainGraph(res, shown = (n) => n) {
  if (!res?.rows?.length) return null;
  const groups = [], gid = new Map();
  for (const row of res.rows) {
    const u = row.u;
    if (!u || gid.has(u) || !(u.count > 1e-6)) continue;
    const id = `u${groups.length}`;
    gid.set(u, id);
    groups.push({ id, letter: '', itemId: u.leader ?? row.name, item: shown(u.leader ?? row.name), kind: KIND[u.r.kind] ?? 'assembler', count: Math.ceil(u.count - 1e-6) });
  }
  if (!groups.length) return null;
  const producer = new Map();
  for (const row of res.rows) if (row.u && gid.has(row.u)) producer.set(row.name, gid.get(row.u));
  const at = new Map([...res.rows.map((r) => r.name), ...res.raw.map((r) => r.name)].map((n, i) => [n, i]));
  const items = new Map();
  const itemOf = (name) => {
    if (!items.has(name)) items.set(name, { itemId: name, real: at.get(name) ?? 1e6, name: shown(name), byproduct: false, from: producer.get(name) ?? 'RAW', to: [], rate: 0 });
    return items.get(name);
  };
  for (const [u, id] of gid) {
    const k = u.r.kind === '射线接收塔' ? 1 / u.a : 1; // 同 engine.js 的 flows
    for (const q of u.r.in) {
      const rate = q.n * u.x * k;
      if (!(rate > 1e-9) || producer.get(q.name) === id) continue;
      const f = itemOf(q.name);
      f.to.push({ to: id, rate });
      f.rate += rate;
    }
  }
  for (const g of res.goals) {
    if (!producer.has(g.name)) continue;
    const f = itemOf(g.name);
    f.to.push({ to: 'OUT', rate: g.rate });
    f.rate += g.rate;
  }
  return { groups, items: [...items.values()] };
}
