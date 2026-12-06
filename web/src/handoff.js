// 从别的网页跳过来时带的方案：地址里的 #plan=（URI 编码的 JSON），字段都按游戏 ID。
// 用在「戴森球计划量产量化计算器」（DSQ，github.com/122474363/DSQ）的生成蓝图页：那边点「生成蓝图」时把需求、选的配方、设备、
// 排除的物品带过来，这边填好、自动排一次。
//   targets: [{ id: 物品 ID, rate: 每分钟 }]            必填
//   ext: [物品 ID]                                      外部供应
//   recipes: { 物品 ID: 配方 ID }                        指定配方
//   assembler / smelter / chemical / lab: 建筑 ID；belt: 1~3；sorter: 分拣器 ID；pile: 物流站出货叠几层 1~4；labstack: 1~15
//   spray: 喷增产剂，同页面的选项值（'0' 不喷，'1'~'3' 增产，'1|speed'~'3|speed' 加速；这边只喷最终产物那一道）
//   auto: 到了就自动生成一次（默认是；false 时只填好，等用户改好数量自己点）
//   from: 来源网页的名字（页面上显示「从 xx 带过来的方案」）
//   beltless: true 时出无带蓝图（量产计算器「生成无带蓝图」）：这边照常填好目标等，先不出；点「生成蓝图」照这边的设置出无带蓝图
//             （worker.js 照自己的产线计算出 DSQ 无带流生成器的输入，src/beltless 出整张、重新摆放），能看数、拖带子区和物流站、复制，
//             复制了才发 dsphc-done（kind: 'beltless'）
//   tower: true 时按一塔一物填（量产计算器只选了目标以外的东西时「生成一塔一物蓝图」）：先不出，目标的几带 = rate ÷ 1 带每分钟多少（带速 × pile）
//   defs: { items: [{ ID, Name }], recipes: [{ ID, Type, Factories, Name, Items, ItemCounts, Results, ResultCounts, TimeSpend, Proliferator }] }
//         来源网页自己的物品和配方（写法同 data/Vanilla.json）。配方以那边为准：没有的加进来，数不一样的换成那边的；物品只加没有的（src/gamedata.js 的 addGameData）
// 每排好一张，页面发 dsphc-done 事件（detail: { targets: [{ id, rate }] 这一张的目标, ok: 检查都过了没有, kind: 无带蓝图是 'beltless',
//   made: { parts: [{ id, rate, factory, count, recipe, spray, group }] 每组工厂做了什么, supplied: [{ id, rate }] 从外面接的 }（worker.js 的 madeOf，无带蓝图没有） }），
// 嵌在别的网页里时 bridge.js 转给那边

const OPTION_KEYS = ['assembler', 'smelter', 'chemical', 'lab', 'belt', 'sorter', 'pile', 'spray'];

/** 解析地址里的 #plan=，没有或格式不对返回 null */
export function readHandoff(hash) {
  const m = /(?:^#|&)plan=([^&]*)/.exec(hash || '');
  if (!m) return null;
  let p;
  try {
    p = JSON.parse(decodeURIComponent(m[1]));
  } catch {
    return null;
  }
  if (!p || typeof p !== 'object') return null;
  const targets = (Array.isArray(p.targets) ? p.targets : []).map((t) => ({ id: Number(t?.id), rate: Number(t?.rate) })).filter((t) => t.id > 0 && t.rate > 0);
  if (!targets.length) return null;
  const ext = [...new Set((Array.isArray(p.ext) ? p.ext : []).map(Number).filter((x) => x > 0))];
  const recipes = {};
  for (const [k, v] of Object.entries(p.recipes && typeof p.recipes === 'object' ? p.recipes : {})) if (Number(k) > 0 && Number(v) > 0) recipes[Number(k)] = Number(v);
  const options = {};
  for (const k of OPTION_KEYS) if (p[k] != null && p[k] !== '') options[k] = String(p[k]);
  const labstack = Number(p.labstack) > 0 ? Number(p.labstack) : null;
  const beltless = p.beltless === true;
  const tower = !beltless && p.tower === true;
  return { targets, ext, recipes, options, labstack, defs: readDefs(p.defs), auto: p.auto !== false && !beltless && !tower, from: typeof p.from === 'string' ? p.from.slice(0, 40) : null, beltless, tower };
}

/** 带过来的物品和配方（defs）：只留字段齐全、类型对的，按 Vanilla.json 的写法整理；一条都没有返回 null。页面存下的那份读回来时也过一遍 */
export function readDefs(d) {
  if (!d || typeof d !== 'object') return null;
  const id = (x) => Number.isInteger(x) && x > 0;
  const name = (x) => (typeof x === 'string' ? x.trim().slice(0, 40) : '');
  const list = (ids, counts) => Array.isArray(ids) && Array.isArray(counts) && ids.length > 0 && ids.length === counts.length && ids.every(id) && counts.every((n) => Number.isFinite(n) && n > 0);
  const items = (Array.isArray(d.items) ? d.items : [])
    .filter((x) => id(x?.ID) && name(x.Name))
    .map((x) => ({ ID: x.ID, Name: name(x.Name) }));
  const recipes = (Array.isArray(d.recipes) ? d.recipes : [])
    .filter((r) => id(r?.ID) && list(r.Items, r.ItemCounts) && list(r.Results, r.ResultCounts) && Array.isArray(r.Factories) && r.Factories.length > 0 && r.Factories.every(id) && Number.isFinite(r.TimeSpend) && r.TimeSpend > 0)
    .map((r) => ({
      ID: r.ID,
      Type: Number.isInteger(r.Type) ? r.Type : 4,
      Factories: [...r.Factories],
      Name: name(r.Name),
      Items: [...r.Items],
      ItemCounts: [...r.ItemCounts],
      Results: [...r.Results],
      ResultCounts: [...r.ResultCounts],
      TimeSpend: r.TimeSpend,
      Proliferator: [0, 1, 3].includes(r.Proliferator) ? r.Proliferator : 0,
    }));
  return items.length || recipes.length ? { items, recipes } : null;
}

/** 生成 #plan= 地址片段（给别的网页用，也方便测试） */
export function handoffHash(plan) {
  return `#plan=${encodeURIComponent(JSON.stringify(plan))}`;
}
