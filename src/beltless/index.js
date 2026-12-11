// 无带流蓝图：照量产计算器带来的 DSQ 生成器输入（calc.js 的 beltlessPlan）出整张（src/vendor/dsq），再重新摆放（repack.js）
import { Blueprint } from '../vendor/dsq/blueprint.js';
import { itemMap } from '../vendor/dsq/data.js';
import { repack, outline, cellSize } from './repack.js';
import { fromStr, toStr } from '../vendor/codec/parser.js';
import { latZone, labSide } from '../gamedata.js';

const LABS = new Set([2901, 2902]);
const LAB_SIDE_SLOTS = new Set([3, 4, 5, 9, 10, 11]); // 研究站左右两侧的口

const MODEL = { 2002: 36, 2012: 42, 2014: 483 }; // 换型号时的模型编号（同 data/Buildings.json）
const BELTS = new Set([2001, 2002, 2003]);
const SORTERS = new Set([2011, 2012, 2013, 2014]);
const SURPLUS = 0.01; // 每秒多出这么多才算（台数在 input.js 里写到小数点后 3 位，照常的中间产物两头差不到这么多）

/**
 * DSQ 出完带子后补的一步：线里用掉一部分、还多出来的东西（造氢的原油精炼厂顺带出的精炼油、多个目标里被另一个目标用掉一部分的那个）
 * DSQ 照中间产物铺，带尾不留出口；用料分拣器接完以后再铺的几条一个用料都没有，最后一节还指到下一列别的东西的带子上
 * （独立检查报「传送带 a→b 不相邻」，接站时 station.js 顺着指向把它并进那条带）。这里把这一下断开，多出来的那种东西
 * 每条带的带尾贴上标签当出口（同终产物：不接站从带尾出去，接站进物流站当供应），标签上的数照这条带的出货减分给它的用料
 * （DSQ 照铺的先后把用料分给各条，这里同样分）。精炼厂、化工厂这类出几种产物的，任何一种堆满整台就停（推断，看 AssemblerComponent），
 * 不留出口时精炼油堆满，氢也停了。made：出货分拣器编号 → 每秒放多少
 */
function exitSurplus(b, made) {
  const by = new Map(b.buildings.map((x) => [x.index, x]));
  const isBelt = (x) => !!x && BELTS.has(x.itemId);
  const belts = b.buildings.filter(isBelt);
  for (const n of belts) {
    const m = by.get(n.outputObjIdx);
    if (!isBelt(m)) continue;
    const [p, q] = [n.localOffset[0], m.localOffset[0]];
    if (Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > 1.001) Object.assign(n, { outputObjIdx: -1, outputToSlot: 0 });
  }
  const left = new Map(); // 多出来的那几种：物品 ID → 还没分到带上的用量（每秒）
  for (const [name, s] of Object.entries(b.itemSummary)) if (s.fromBuildingNum && s.toBuildingNum && s.rate - s.inputRate > SURPLUS) left.set(itemMap[name].iconId, s.inputRate);
  if (!left.size) return;
  const fed = new Set(belts.map((n) => n.outputObjIdx));
  const heads = belts.filter((n) => !fed.has(n.index)).sort((u, v) => u.localOffset[0].x - v.localOffset[0].x); // 一列一条，x 小的先铺
  const sorters = b.buildings.filter((x) => SORTERS.has(x.itemId));
  for (const head of heads) {
    const nodes = [];
    for (let n = head; isBelt(n) && nodes.length <= belts.length; n = by.get(n.outputObjIdx)) nodes.push(n);
    const tail = nodes[nodes.length - 1];
    if (head.parameters?.iconId || tail.parameters?.iconId) continue;
    const on = new Set(nodes.map((n) => n.index));
    const give = sorters.filter((s) => on.has(s.outputObjIdx));
    const item = give[0]?.filterId;
    if (!left.has(item)) continue;
    const prod = give.reduce((a, s) => a + (made.get(s.index) ?? 0), 0);
    const use = Math.min(prod, left.get(item));
    left.set(item, left.get(item) - use);
    if (prod - use > 1e-9) tail.parameters = { iconId: item, count: ((prod - use) * 60).toFixed(0) };
  }
}

/** DSQ 的生成器出整张（建筑、带子、多出来的东西留出口、喷涂机的带子），还没重新摆放 */
function dsqBuild(plan) {
  const b = new Blueprint(plan.title, plan.icons, structuredClone(plan.recipe), structuredClone(plan.config));
  b.init();
  b.generateBuildings();
  const made = new Map(Object.values(b.sorters).flatMap((s) => (s.output ?? []).map((o) => [o.index, o.rate]))); // 出货分拣器每秒放多少（铺带时会被取走，先抄下来）
  b.generateConveyorBelts();
  exitSurplus(b, made);
  b.generateConveyorBeltsForSprayCoater();
  return b;
}
/**
 * plan：{ title, icons, recipe: { proliferator, subRecipes }, config, desc, layout }；opt.zoneAt：带子区放在机器那一圈的哪儿 { side, offset }
 * （画布上拖的，perimeter.js）；opt.station：接物流站 { pile }（不给就不接）；opt.partShift：接了站时各块拖过的格数；
 * opt.sorter、opt.belt：分拣器、带子照设置换型号（DSQ 的配置 onlySorterMk3、onlyConveyorBeltMk3 由 input.js 照同样的设置给）；opt.power、opt.wide、opt.limits：供电、高纬度间距、宽长上限（repack.js）；
 * opt.lat：按「建设纬度」哪一档排（repack.js，给了就不看 opt.wide；出的蓝图码区域还是 1×1，复制前过一下 sizeArea）；
 * opt.aspect：生产设施阵列的目标宽高比（旧版计算器的 x_y_ratio，默认 16/9），传给 repack 挑机器排布宽度。
 * 返回 { text 蓝图码, zone 带子区放在哪（repack.js 的 zone） }
 */
export function beltlessBlueprint(plan, opt = {}) {
  const b = dsqBuild(plan);
  const out = repack(b.buildings, { zoneAt: opt.zoneAt, station: opt.station, partShift: opt.partShift, power: opt.power, wide: opt.wide, lat: opt.lat, aspect: opt.aspect, limits: opt.limits, fold: opt.fold, sides: opt.sides });
  b.blueprintTemplate.buildings = out.buildings;
  b.blueprintTemplate.header.desc = plan.desc ?? '';
  if (plan.layout) b.blueprintTemplate.header.layout = plan.layout;
  let text = b.toStr();
  // 分拣器、带子照设置的型号：DSQ 只分一级、三级（onlySorterMk3 时全用三级），带子一级或三级；集装分拣器（DSQ 的编码不认）、
  // 二级的出好以后用这边的编码换
  const swap = (x) => ((opt.sorter === 2014 && x.itemId === 2013) || (opt.sorter === 2012 && x.itemId === 2011) ? opt.sorter : opt.belt === 2 && x.itemId === 2001 ? 2002 : 0);
  // 按纬度区排时研究站侧面口（左右两侧 3~5、9~11 号）的分拣器：悬空那头挪到离研究站中心 labSide 的 reach 格，
  // 在这区最窄的格上跨够 0.88 格（不然游戏报「太近」、整张贴不下，game-rules 第 64 条）
  const reach = opt.lat ? labSide(zoneOf(opt.lat)).reach : 3;
  const sideFix = reach !== 3;
  if (out.buildings.some(swap) || sideFix) {
    const bp = fromStr(text);
    const at = new Map(bp.buildings.map((x) => [x.index, x]));
    for (const x of bp.buildings) {
      const to = swap(x);
      if (to) Object.assign(x, { itemId: to, modelIndex: MODEL[to] });
      if (!sideFix || !SORTERS.has(x.itemId)) continue;
      const ends = [[at.get(x.inputObjIdx), x.inputFromSlot, 1], [at.get(x.outputObjIdx), x.outputToSlot, 0]];
      for (const [lab, slot, free] of ends) {
        if (!lab || !LABS.has(lab.itemId) || !LAB_SIDE_SLOTS.has(slot)) continue;
        const q = x.localOffset[free];
        if (Math.abs(q.y - x.localOffset[1 - free].y) > 0.01) continue; // 只管横着的
        q.x = lab.localOffset[0].x + Math.sign(q.x - lab.localOffset[0].x) * reach;
      }
    }
    text = toStr(bp);
  }
  return { text, zone: out.zone, picked: out.picked };
}

/**
 * 给无带蓝图写上真的区域大小：DSQ 只写 1×1，游戏判贴的时候跨没跨纬度带分割线（「非法跨越回归线」）、宽够不够一圈，
 * 是照区域的行数、格数算的（BlueprintUtils.GenerateAreaGratBoxByBPData），1×1 的跨过去也不报，过了线的东西向照南边那条带的格排，压得更窄。
 * 有建筑（工厂按框，outline）在第 0 列、第 0 行以下的，整张往上、往右平移整数格到从 0 起，区域和拖框写成到外框最远那格的格数；
 * 光标照旧对着原来的原点（平移以后的 (dx, dy)，DSQ 写的是 0, 0），贴的时候光标和图的相对位置不变。返回 { text, dx, dy 平移的格数, width, height }
 */
export function sizeArea(text) {
  const bp = fromStr(text.trim());
  const c = cellSize(outline(bp.buildings));
  const [dx, dy] = [Math.max(0, -c.x0), Math.max(0, -c.y0)];
  for (const b of bp.buildings)
    for (const p of b.localOffset) {
      p.x += dx;
      p.y += dy;
    }
  const size = { x: c.w, y: c.h };
  bp.dragBoxSize = { ...size };
  bp.areas[0].size = { ...size };
  bp.cursorOffset = { x: bp.cursorOffset.x + dx, y: bp.cursorOffset.y + dy };
  return { text: toStr(bp), dx, dy, width: size.x, height: size.y };
}

/** opt.lat：latZone 的 key，或者给的一条纬度带（形状同 latZone） */
const zoneOf = (lat) => (typeof lat === 'object' ? lat : latZone(lat));
