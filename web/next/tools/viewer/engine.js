// 预览器贴了蓝图才下的这一块（main.js 用 import() 取）：解开、换等级、算产出和原料、画图、检查、点开建筑写什么。
// 都在页面里算，蓝图不发到哪里
import { fromStr } from '../../../../src/vendor/codec/parser.js';
import { retierBlueprint, tierCounts, pileCounts, sprayCounts, stationBlocks } from '../../../../src/codec/retier.js';
import { stationSettings } from '../../../../src/rules/station.js';
import { stationFeed, summarize } from '../../../../src/view/summary.js';
import { lenientCheck } from '../../../../src/view/lenient.js';
import { fmtWatts } from '../../../../src/metrics/energy.js';
import { ITEMS } from '../../../../src/gamedata.js';
import { BEACON_ID } from '../../../../src/codec/beacon.js';
import vanilla from '../../../../data/Vanilla.json' with { type: 'json' };
import { lookOf, shortVersion } from '../../lib/blueprint.js';
import { sheetModel, sheetSvg, floorSvg, sheetDefs, portGaps } from '../../ui/sheet.js';
import { pic } from '../../ui/icon.js';
import { BIG_SHEET, MID_SHEET, bigSheet, mountSheet } from '../../ui/big.js';
import { num } from '../../lib/format.js';

export { floorSvg, mountSheet, MID_SHEET };

const GRID = new Map(vanilla.items.map((x) => [x.ID, x.GridIndex]));
export const nameOf = (id) => ITEMS.get(Number(id))?.name ?? (Number(id) === BEACON_ID ? '全息信标' : `未知 ${id}`);
/** 物品给图标用：名字和在游戏物品面板里的格子（ui/icon.js 照格子找图集里那一格） */
export const ref = (id) => ({ name: nameOf(id), grid: GRID.get(Number(id)) ?? 0 });

const ERRORS = {
  'Invalid start': ['这不是蓝图字符串', '从游戏里复制蓝图字符串，再贴进来'],
  'Checksum not found': ['蓝图不完整', '复制整段再贴'],
  'Checksum mismatch': ['蓝图不完整', '复制整段再贴'],
  'Header too short': ['蓝图不完整', '复制整段再贴'],
};
/** 解不开时给页面的两行字 */
export const errorOf = (e) => ERRORS[e?.message] ?? ['解不开这段蓝图', '复制整段再贴'];

/** 刚贴进来：原样里每类各档几座、出货叠层、物流站换不了的原因（换等级、「调整」要用） */
export function originals(text) {
  const bp = fromStr(text);
  const stations = bp.buildings.filter((b) => b.itemId === 2103 || b.itemId === 2104).map((b) => ({ ...b.parameters, ...stationSettings(b.parameters, b.itemId) }));
  return { counts: tierCounts(bp.buildings), piles: pileCounts(bp.buildings), blocks: stationBlocks(bp.buildings), sprays: sprayCounts(bp.buildings), stations };
}

/** 照现在选的等级重出蓝图字符串，算出页面要的一切 */
export function analyze(text, pick = {}) {
  const cur = Object.keys(pick).length ? retierBlueprint(text, pick) : text;
  const bp = fromStr(cur);
  const look = lookOf(bp);
  // 阵列的带头常没图标，按物流站出货口绑定的货格认。
  if (!look.some((b) => b.product)) look.forEach((b, i) => {
    if (b.in >= 0 && b.itemId >= 2001 && b.itemId <= 2003) b.label = stationFeed(bp.buildings, bp.buildings[i]) || b.label;
  });
  const model = sheetModel(look, { icon: look.length >= BIG_SHEET ? null : (id) => ({ name: nameOf(id), href: pic(ref(id)) }) }); // icon：进出口旁边的物品图标（两万个建筑以上的大图不画）
  const sum = summarize(bp.buildings, model);
  // 两万个建筑以上的大图（拼图、游戏里的大蓝图）：整张看时笔画并在一起，放大才逐块补点击区域（big.js）
  const tiled = look.length >= BIG_SHEET ? bigSheet(model) : null;
  const { w, h } = model.bounds;
  const size = bp.areas.length === 1 ? bp.areas[0].size : bp.dragBoxSize;
  const main = sum.flow.outputs[0] ?? null;
  const [pv, pu] = sum.power.work ? fmtWatts(sum.power.work).split(' ') : ['0', 'kW'];
  // 线路表（同生成器右栏）：第几号线运什么、哪几组工厂做（字母）、哪几组用、每分钟多少（工厂满速）；从物流站来、回物流站的写 T 几
  const recipes = new Map(sum.groups.map((g) => [`${g.recipeId}:${g.factoryId}`, g]));
  const sources = new Map(), uses = new Map();
  for (const m of model.machines) {
    const g = recipes.get(`${m.b.recipeId}:${m.itemId}`);
    if (!g) continue;
    for (const x of g.outputs) (sources.get(x.id) ?? sources.set(x.id, new Set()).get(x.id)).add(m.g.letter);
    for (const x of g.inputs) (uses.get(x.id) ?? uses.set(x.id, new Set()).get(x.id)).add(m.g.letter);
  }
  const made = new Map(), counts = new Map();
  for (const g of sum.groups) for (const o of g.outputs) {
    made.set(o.id, (made.get(o.id) ?? 0) + o.rate);
    counts.set(o.id, (counts.get(o.id) ?? 0) + g.n);
  }
  const inputs = new Map(sum.flow.inputs.map((x) => [x.id, x])), outs = new Set(sum.flow.outputs.map((x) => x.id));
  const byIdx = new Map(look.filter((b) => b.itemId === 2103 || b.itemId === 2104).map((b) => [b.index, b])), demand = new Map(), supply = new Map();
  for (const st of model.stations) for (const x of byIdx.get(st.index)?.parameters?.storage ?? []) {
    if (!(x.itemId > 0)) continue;
    const role = x.localRole === 1 || x.remoteRole === 1 ? supply : x.localRole === 2 || x.remoteRole === 2 ? demand : null;
    if (role && !role.has(x.itemId)) role.set(x.itemId, `T${st.no}`);
  }
  const letters = (set) => set ? [...set].sort().join(' ') : '';
  const amount = (x, format = false) => {
    if (x?.rate == null) return format ? '' : '—';
    if (x.rate < 0.05 && sum.spray?.kinds.has(x.id)) return num(x.rate, 3);
    return format ? num(x.rate) : x.rate;
  };
  const fraction = !sum.groups.length && sum.list.some((x) => x.id === 2314);
  const lines = model.items.map((item, i) => {
    const from = fraction && item === 1121 && !demand.has(item) ? nameOf(2314) : letters(sources.get(item));
    const to = [letters(uses.get(item)), outs.has(item) && supply.get(item), sum.spray?.kinds.has(item) && '喷涂机'].filter(Boolean).join(' ');
    const input = inputs.get(item);
    return {
      n: i + 1, item: nameOf(item), from: from || demand.get(item) || '外面',
      to: to || input?.to || supply.get(item) || (outs.has(item) || (fraction && item === 1121 && from) ? '成品' : sum.groups.length ? '外面' : '算不出'),
      source: made.has(item) ? 'made' : input ? 'input' : 'unknown',
      rate: made.get(item) ?? amount(input), last: outs.has(item) && !uses.has(item),
    };
  });
  return {
    cur, bp, look, sum, model, lines, gaps: look.length >= BIG_SHEET ? null : portGaps(model),
    legend: model.machines.map((m) => [m.g.letter, nameOf(m.g.product)]),
    outs: sum.flow.outputs.map((x) => [ref(x.id), num(x.rate)]),
    total: sum.list.reduce((n, x) => n + x.n, 0),
    svg: tiled ? tiled.svg : sheetSvg(model), defs: sheetDefs(),
    tiled, lens: tiled?.far, // 放大镜里拷的那份：大图只拷整张看那一档
    size: size?.x > 0 && size.y > 0 && (size.x > 1 || size.y > 1) ? [size.x, size.y] : [Math.round(w), Math.round(h)],
    unknown: !sum.groups.length && (model.stats.belts > 0 || sum.flow.inputs.length > 0 || look.some((b) => b.recipeId > 0 || (!GRID.has(b.itemId) && b.itemId !== BEACON_ID))),
    main: main && { ...ref(main.id), id: main.id, rate: main.rate, full: made.get(main.id), count: counts.get(main.id) },
    others: sum.flow.outputs.slice(1).map((x) => `${x.name} ${num(x.rate)}`),
    info: [['名字', bp.header.shortDesc?.trim() || '没起名'], ['游戏版本', shortVersion(bp.header.gameVersion) || '看不出'], ['长度', `${num(cur.length)} 字符`]],
    power: { value: pv, unit: pu, rows: sum.power.byType.map((e) => [e.n, ref(e.id), fmtWatts(e.watts)]), charge: sum.power.stations ? fmtWatts(sum.power.stationCharge) : '' },
    inputs: sum.flow.inputs.map((x) => [x.id ? ref(x.id) : x.name, amount(x, true)]),
    list: sum.list.map((x) => ({ id: x.id, item: ref(x.id), n: x.n })),
    // 各座物流站的设置（点站在右栏看、改；同生成器的 stationCfg），顺序同图上 T1、T2…，也同 retier 的 pick.stations
    stationCfg: model.stations.map((s) => {
      const p = byIdx.get(s.index)?.parameters ?? {};
      return { type: s.itemId, storage: (p.storage ?? []).map((x) => ({ itemId: x.itemId, localRole: x.localRole, remoteRole: x.remoteRole, max: x.max })), slots: (p.slots ?? []).map((x) => ({ dir: x.dir, storageIdx: x.storageIdx })), pilerCount: p.pilerCount, set: stationSettings(p, s.itemId) };
    }),
  };
}

/** 宽松检查（大图要一秒多，页面画完再调）：[{ name, bad, count }]；跨好几条纬度带的不查，返回 null */
export const check = (text) => lenientCheck(text);

/** 点开的建筑写什么：标题、一行说明、进出料几行、最下面一行；sel 是 { machine: 建筑编号 } 或 { station: 第几座 } */
export function describe(data, sel) {
  const { look, model, sum } = data;
  const byIdx = new Map(look.map((b) => [b.index, b]));
  if (sel.station != null) {
    const st = model.stations[sel.station];
    const b = st && byIdx.get(st.index);
    if (!b) return null;
    const slots = (b.parameters?.storage ?? []).filter((x) => x.itemId > 0);
    const role = (x) => (x.localRole === 2 || x.remoteRole === 2 ? '需' : x.localRole === 1 || x.remoteRole === 1 ? '供' : '存');
    return { title: `T${st.no} ${nameOf(b.itemId)}`, sub: slots.length ? `存 ${slots.length} 样` : '没设存储', rows: slots.slice(0, 5).map((x) => [role(x), ref(x.itemId), x.max ? num(x.max) : '']), foot: slots.length > 5 ? `另有 ${slots.length - 5} 样` : '', at: [st.x, st.y] };
  }
  const b = byIdx.get(sel.machine);
  if (!b) return null;
  const mm = model.machines.find((x) => x.index === b.index);
  const other = model.others.find((x) => x.index === b.index);
  const at = mm ? [mm.cx, mm.cy] : other ? [other.cx, other.cy] : [b.at[0][0], -b.at[0][1]];
  const name = nameOf(b.itemId);
  if (!mm) return { title: name, sub: '', rows: [], foot: '', at };
  if (!(b.recipeId > 0)) return { title: `${mm.tag} ${name}`, sub: '没设配方', rows: [], foot: '', at };
  const sprayed = !!sum.spray?.sprayed.has(b.index);
  const g = sum.groups.find((x) => x.recipeId === b.recipeId && x.factoryId === b.itemId && (x.spray != null) === sprayed);
  if (!g) return { title: `${mm.tag} ${name}`, sub: '不认识这个配方', rows: [], foot: '', at };
  const main = g.outputs.reduce((a, x) => (x.count > a.count ? x : a), g.outputs[0]);
  const rows = [...g.inputs.map((x) => ['进', ref(x.id), num(x.count, 2)]), ...g.outputs.map((x) => ['出', ref(x.id), num(x.count, 2)])];
  const stack = mm.levels > 1 ? `，叠 ${mm.levels} 层` : '';
  return { title: `${mm.tag} ${main.name}`, sub: `${g.factory}${stack}`, lensSub: `${g.factory}${stack}，局部放大 2 : 1`, rows, foot: `每次 ${num(g.time, 2)} 秒，每分钟出 ${num(main.rate / g.n)} 个`, at };
}
