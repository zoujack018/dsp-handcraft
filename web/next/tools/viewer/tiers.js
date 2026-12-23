// 能换等级的几类（src/codec/retier.js 的 TIERS）在页面上怎么叫、每档右边的小字；「调整」里的四档科技。
// 照旧版 web/src/viewer-app.js 的 FAMILY、TUNES（用户 2026/12/09 定的四档）。供电设施大小不一样，换不了
export const FAMILY = {
  station: { name: '物流站', label: { 2103: '行星内物流站', 2104: '星际物流站' }, note: { 2103: '4 格', 2104: '5 格' } },
  belt: { name: '传送带', label: { 2001: '普通传送带', 2002: '高速传送带', 2003: '极速传送带' }, note: { 2001: '360/分', 2002: '720/分', 2003: '1800/分' } },
  sorter: { name: '分拣器', label: { 2011: '普通分拣器', 2012: '高速分拣器', 2013: '极速分拣器', 2014: '集装分拣器' }, note: { 2011: '90/分', 2012: '180/分', 2013: '360/分', 2014: '600/分' } },
  smelter: { name: '熔炉', label: { 2302: '电弧熔炉', 2315: '位面熔炉', 2319: '负熵熔炉' }, note: { 2302: '速度 ×1', 2315: '速度 ×2', 2319: '速度 ×3' } },
  assembler: { name: '制造台', label: { 2303: '制造台 Mk.I', 2304: '制造台 Mk.II', 2305: '制造台 Mk.III', 2318: '重组式制造台' }, note: { 2303: '速度 ×0.75', 2304: '速度 ×1', 2305: '速度 ×1.5', 2318: '速度 ×3' } },
  chemical: { name: '化工厂', label: { 2309: '化工厂', 2317: '量子化工厂' }, note: { 2309: '速度 ×1', 2317: '速度 ×2' } },
  lab: { name: '研究站', label: { 2901: '矩阵研究站', 2902: '自演化研究站' }, note: { 2901: '速度 ×1', 2902: '速度 ×3' } },
};

/** 物品编号 → 它属于哪一类 */
export const FAMILY_OF = new Map(Object.entries(FAMILY).flatMap(([k, f]) => Object.keys(f.label).map((id) => [Number(id), k])));

const LOW = { belt: 2001, sorter: 2012, smelter: 2302, assembler: 2303, chemical: 2309, lab: 2901 };
const HIGH = { pile: 4, station: 2104, belt: 2003, sorter: 2014, smelter: 2315, assembler: 2305, chemical: 2317, lab: 2901 };
/** 「调整」里的四档：[键, 名字, 右边的小字, 换成什么] */
export const TUNES = [
  ['low', '低科技', '普通传送带、Mk.I 制造台', LOW],
  ['mid', '中科技', '高速传送带、Mk.II 制造台', { ...LOW, pile: 1, station: 2103, belt: 2002, sorter: 2013, assembler: 2304 }],
  ['high', '高科技', '极速传送带、Mk.III 制造台', HIGH],
  ['darkfog', '高科技（黑雾）', '负熵熔炉、重组式制造台', { ...HIGH, smelter: 2319, assembler: 2318, lab: 2902 }],
];

/**
 * 「调整」选了一档：蓝图里有的几类换成这档（物流站这档不换、或者换不了的回到原样）。counts 原样每类各档几座，piles 原样出货叠层，
 * blocks 物流站换不了的原因（src/codec/retier.js 的 stationBlocks）。同旧版 techPick
 */
export function tunePick(kind, pick, orig) {
  const { counts, piles, blocks } = orig;
  const p = TUNES.find((t) => t[0] === kind)?.[3] ?? {};
  const out = { ...pick };
  for (const k of Object.keys(FAMILY)) {
    if (!counts[k]) continue;
    if (k === 'station' && (!p[k] || (blocks[p[k]] && !Object.keys(counts.station).every((id) => Number(id) === p[k])))) delete out[k];
    else if (p[k]) out[k] = p[k];
  }
  if (Object.keys(piles).length) {
    if (p.pile) out.pile = p.pile;
    else delete out.pile;
  }
  return tidy(out, orig);
}

/** 增产剂：几级、增产还是加速（同旧版 SPRAY_TEXT、SPRAY_NOTE） */
export const sprayText = (x) => (x ? `Mk.${'I'.repeat(x.level)} ${x.mode === 'speed' ? '加速' : '增产'}` : '原样');
export const SPRAY_NOTE = { extra: ['', '多 12.5%', '多 20%', '多 25%'], speed: ['', '快 25%', '快 50%', '快 100%'] };
/** 原样的增产剂是哪级、增产还是加速；看不出（没写等级、几种混着）是 null。sprays 是 retier 的 sprayCounts */
export function sprayOf(sprays) {
  if (!sprays) return null;
  const levels = Object.keys(sprays.levels).map(Number);
  const mode = sprays.modes.speed && !sprays.modes.extra ? 'speed' : sprays.modes.extra && !sprays.modes.speed ? 'extra' : null;
  return levels.length === 1 && mode ? { level: levels[0], mode } : null;
}
/** 出货叠层原样写几层（几种混着是 null；0 是照科技上限） */
export const pileOf = (piles) => { const ks = Object.keys(piles).map(Number); return ks.length === 1 ? ks[0] : null; };

/** 选的和原样一样的不记（一个都没换时「还原」不出来）；物流站改回原来那个数的也不记（同旧版） */
export function tidy(pick, { counts, piles, sprays = null, stations = [] }) {
  const out = { ...pick };
  for (const k of Object.keys(FAMILY)) {
    const ids = Object.keys(counts[k] ?? {}).map(Number);
    if (out[k] && ids.length === 1 && ids[0] === out[k]) delete out[k];
  }
  if (out.pile && pileOf(piles) === out.pile) delete out.pile;
  const sp = sprayOf(sprays);
  if (out.spray && sp && sp.level === out.spray.level && sp.mode === out.spray.mode) delete out.spray;
  const rest = (x, was) => Object.entries(x ?? {}).filter(([k, v]) => v !== was?.[k]);
  const edited = Object.entries(out.stations ?? {}).flatMap(([k, e]) => {
    const was = stations[k] ?? {};
    const storage = Object.entries(e.storage ?? {}).map(([i, x]) => [i, rest(x, was.storage?.[i])]).filter(([, x]) => x.length);
    const set = rest(e.set, was);
    return storage.length || set.length ? [[k, { storage: Object.fromEntries(storage.map(([i, x]) => [i, Object.fromEntries(x)])), set: Object.fromEntries(set) }]] : [];
  });
  if (edited.length) out.stations = Object.fromEntries(edited);
  else delete out.stations;
  return out;
}

