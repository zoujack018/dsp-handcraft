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
// 下面几项是 4.0.1 的「复制分享链接」加的（蓝图生成器、量产计算器），现在不再生成，但发出去的老链接照旧读；别的网页不带也照旧；值不在列出的范围里的当没写（照页面现在的设置）：
//   targets 里每项还可以有 recipe: 目标自己的配方 ID（同 recipes 里那一条）、belts: 一塔一物几带（> 0，tower 时照它填，不再用 rate 折）、
//     stations: 满载模式几座（≥ 1 的整数）
//   power: 供电 '' 不放 / 'tesla' 电力感应塔 / 'substation' 卫星配电站
//   station: 物流站 '' 不接 / 'pls' 行星内 / 'ils' 星际；supply: 箱子 '' 不用 / 'side-s' 小型储物仓 / 'side-l' 大型储物仓（两个都空是只用传送带）
//   lat: 建设纬度 'equator' 赤道 / 'high' 高纬度
//   effort: 搜索力度 'normal' 标准 / 'fine' 美观
//   full: 一塔一物的满载模式 true 开 / false 关
//   rare: 珍奇矿默认用上 true / false；rareOff: [物品 ID] 关掉的（rare 写了才认，没写是 []）。不写 rare 的照旧（只把氢、重氢当外部供应）
//   sprayMode: 量产计算器的喷法 'extra' / 'speed' / 'machines' / 'power'（只有计算器读；spray 照旧是生成器的写法）
//   from: 'share' 是分享链接：只填好、不自动生成（不看 auto），页面上写「分享来的方案，点「生成蓝图」」，不当来源网页的名字
//   排列方案不另加字段：无带生成写 beltless: true，一塔一物写 tower: true，都不写是直接生成。
//   地址的 ?from=share 只给访问统计看来源，页面不看它
// 分享短码（量产计算器右上角「分享」，share-code.js）：https://dspbp.com/…/?s=<短码>，只用字母、数字和 . ~ -（地址里不会被转义）。
//   第 1 个字是版本号（现在是 1），后面一段一段接着写：每段一个小写字母打头，后面是数字和 . ~ -，所以下一个字母就是下一段；每种字母最多一段。
//     t 目标（必有）：物品 ID-每分钟（最多三位小数），几个目标用 ~ 隔开                   1t6001-60（蓝矩阵每分钟 60）
//     e 外部供应：物品 ID，用 ~ 隔开                                                     e1114~1106
//     r 换过的配方：物品 ID-配方 ID，用 ~ 隔开                                           r1112-61
//     m 设备：冶炼、制作台、化工、研究站四位数字，各是默认值表里的第几个（0 是默认）      m1201
//     b 传送带 1~3                                                                         b2
//     p 增产剂：等级 0~3 一位 + 喷法一位（0 全增产、1 全加速、2 设备最少、3 用电最少）       p31
//   只写和默认不一样的：设备、传送带、增产剂和默认值表一样的不写；配方、外部供应只写和计算器新页面默认不同的（计算器分享前去掉）。
//   默认值表在 share-code.js 的 SHARE_TABLES，按版本冻结：页面默认变了，老链接照老表读。读出来是同 #plan= 的方案（from: 'share'），
//   解不出来、字段不合法、版本不认识的当没有
// 每排好一张，页面发 dsphc-done 事件（detail: { targets: [{ id, rate }] 这一张的目标, ok: 检查都过了没有, kind: 无带蓝图是 'beltless',
//   made: { parts: [{ id, rate, factory, count, recipe, spray, group }] 每组工厂做了什么, supplied: [{ id, rate }] 从外面接的 }（worker.js 的 madeOf，无带蓝图没有） }），
// 嵌在别的网页里时 bridge.js 转给那边

export const OPTION_KEYS = ['assembler', 'smelter', 'chemical', 'lab', 'belt', 'sorter', 'pile', 'spray'];
/** 分享链接加的几项页面设置：名字 → 认的值（同页面单选的 value） */
export const SETTING_VALUES = { power: ['', 'tesla', 'substation'], station: ['', 'pls', 'ils'], supply: ['', 'side-s', 'side-l'], lat: ['equator', 'high'], effort: ['normal', 'fine'] };
export const SHARE = 'share';
const ids = (a) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];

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
  const targets = (Array.isArray(p.targets) ? p.targets : [])
    .map((t) => {
      const out = { id: Number(t?.id), rate: Number(t?.rate) };
      if (Number.isFinite(t?.belts) && t.belts > 0) out.belts = t.belts;
      if (Number.isInteger(t?.stations) && t.stations >= 1) out.stations = t.stations;
      return out;
    })
    .filter((t) => t.id > 0 && t.rate > 0);
  if (!targets.length) return null;
  const ext = [...new Set((Array.isArray(p.ext) ? p.ext : []).map(Number).filter((x) => x > 0))];
  const recipes = {};
  for (const [k, v] of Object.entries(p.recipes && typeof p.recipes === 'object' ? p.recipes : {})) if (Number(k) > 0 && Number(v) > 0) recipes[Number(k)] = Number(v);
  const options = {};
  for (const k of OPTION_KEYS) if (p[k] != null && p[k] !== '') options[k] = String(p[k]);
  const labstack = Number(p.labstack) > 0 ? Number(p.labstack) : null;
  const beltless = p.beltless === true;
  const tower = !beltless && p.tower === true;
  const settings = {};
  for (const [k, vs] of Object.entries(SETTING_VALUES)) if (typeof p[k] === 'string' && vs.includes(p[k])) settings[k] = p[k];
  if (typeof p.full === 'boolean') settings.full = p.full ? '1' : '0';
  const rare = typeof p.rare === 'boolean' ? p.rare : null;
  const share = p.from === SHARE;
  return { targets, ext, recipes, options, labstack, defs: readDefs(p.defs), auto: p.auto !== false && !beltless && !tower && !share, from: typeof p.from === 'string' ? p.from.slice(0, 40) : null, beltless, tower, settings, rare, rareOff: rare == null ? null : ids(p.rareOff), share };
}

/**
 * 显示「复制分享链接」吗：只在公开网站（dspbp.com）和本机开发（localhost 这类）的网页上、自己是最外面一层时。
 * 本地文件（file://）、嵌在别的网页里（DSQ、计算器的弹层）、别的网站上的副本复制出来的地址别人打不开或者不是我们的站，不显示
 */
export function shareAllowed(loc, framed) {
  if (framed || !/^https?:$/.test(loc?.protocol ?? '')) return false;
  return /^(?:(?:www\.)?dspbp\.com|localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(loc?.hostname ?? '');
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
