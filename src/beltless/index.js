// 无带流蓝图：照量产计算器带来的 DSQ 生成器输入（calc.js 的 beltlessPlan）出整张（src/vendor/dsq），再重新摆放（repack.js）
import { Blueprint } from '../vendor/dsq/blueprint.js';
import { itemMap } from '../vendor/dsq/data.js';
import { repack, repackShape, outline, cellSize } from './repack.js';
import { fromStr, toStr } from '../vendor/codec/parser.js';
import { latZone, crossBands, LAT_ZONE_KEYS } from '../gamedata.js';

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
/** 只要大小（repack.js 的 repackShape）：DSQ 出整张以后，机器各块的面积和、最宽最高的一块、带子区的宽高；opt 同 beltlessBlueprint */
export function beltlessShape(plan, opt = {}) {
  return repackShape(dsqBuild(plan).buildings, { station: opt.station, wide: opt.wide, lat: opt.lat, fold: opt.fold });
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
  if (out.buildings.some(swap)) {
    const bp = fromStr(text);
    for (const x of bp.buildings) {
      const to = swap(x);
      if (to) Object.assign(x, { itemId: to, modelIndex: MODEL[to] });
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

/** 出好的比估的高（宽）时，同一份数压低上限重出几次 */
const RETRIES = 2;
/** 找份数时照试排找、真排的次数（之后照高出的比例多分） */
const FULLS = 4;
/** 「建设纬度」那一档的纬度带（北半球的南北半球各一条；赤道那条连着南北两边）：[{ rows, cells, count 几条 }] */
function bandsOf(z) {
  return z.bands.map((b) => ({ rows: b.hi - b.lo + 1, cells: b.cells, count: b.lo < 0 ? 1 : 2 }));
}
/** 一颗星球「建设纬度」那一片放得下几份 W×H 的蓝图（每条带上下叠几层、一圈排几张，南北半球都算） */
export function copiesPerPlanet(lat, W, H) {
  return bandsOf(latZone(lat)).reduce((n, b) => n + Math.floor(b.rows / H) * Math.floor(b.cells / W) * b.count, 0);
}
/** opt.lat：latZone 的 key，或者 crossBands 给的一条带（形状同 latZone） */
const zoneOf = (lat) => (typeof lat === 'object' ? lat : latZone(lat));
/**
 * 一块（DSQ 的输入 plan）照纬度带 z（zoneOf 的形状）排一张：东西向按 z 的格宽，图高、宽封在 z 的行数、一圈格数；
 * 挑宽度时的外框是放供电之前估的，出好以后高（宽）出几格的：上限压低这么多再出，最多 RETRIES 次。返回 { out, sized, fits }
 */
function layIn(plan, opt, z) {
  const limits = { ...opt.limits, maxWidth: z.cells, maxHeight: z.rows };
  const once = (lim, sides) => {
    const out = beltlessBlueprint(plan, { ...opt, lat: z, limits: lim, ...(sides ? { sides } : {}) });
    const sized = sizeArea(out.text);
    return { out, sized, fits: sized.height <= z.rows && sized.width <= z.cells };
  };
  const first = once(limits);
  let [t, lim] = [first, limits];
  // 上限至少压掉超出的格数；挑宽度时估的外框（zone.est）比放好供电以后的矮（窄）多少也知道，压到估的加上这个差正好放得下
  // （估的常比实际矮三四行，只压超出的那一两行，估的那张照样守得住，排出来一模一样）
  const cut = (got, cells, now, est) => Math.min(now - Math.max(0, got - cells), est != null && got > cells ? Math.floor(cells - (got - est)) + 1 : Infinity);
  for (let i = 0; i < RETRIES && !t.fits && !t.out.zone?.limitMiss; i++) {
    const [was, est] = [t.sized, t.out.zone?.est];
    lim = { ...lim, maxWidth: cut(was.width, z.cells, lim.maxWidth, est?.w), maxHeight: cut(was.height, z.rows, lim.maxHeight, est?.h) };
    t = once(lim);
    if (t.sized.width === was.width && t.sized.height === was.height) break; // 排出来一样大：再压也多半一样
  }
  // 带子区和机器并排的只高一两行没放下：再照摞在上头的排一次（原来的排法；高得多的摞上头只会更高；带子区（连站）加上一行机器就比那档高的不试）
  const block = first.out.zone?.zone;
  if (!t.fits && first.out.zone?.side === 'beside' && first.sized.height <= z.rows + 2 && first.sized.width <= z.cells && block && block.y1 - block.y0 + 4 <= z.rows) {
    const top = once(limits, ['top']);
    if (top.fits) return top;
  }
  return t.fits ? t : first;
}
/**
 * 试排：不放供电（快好几倍），看这一块在纬度带 z 里大概放不放得下：默认高多出 1 行也算（放供电时会试行里留空位、行间留供电道这些排法，
 * 有时比不放供电的还矮一行，用户 12/05 量的白矩阵满配极地 8 份：试排 16 行、真排 15 行），放不放得下最后照真排的算；
 * room：{ h, w } 照这么高、宽排、查（找份数时真排比试排高出的，收紧了再试）。返回 { sized, fits }
 */
function probeIn(plan, opt, z, room = { h: z.rows + 1, w: z.cells }) {
  const out = beltlessBlueprint(plan, { ...opt, power: '', lat: z, limits: { ...opt.limits, maxWidth: room.w, maxHeight: room.h } });
  const sized = sizeArea(out.text);
  return { sized, fits: sized.height <= room.h && sized.width <= room.w };
}
/**
 * 估这一块在纬度带 z 里的大小（beltlessShape，几毫秒）。tooBig：一定放不下（最宽的一块、带子区比一圈宽，或者带子区（连站）摞在机器上头、
 * 和机器并排两种放法机器各块的面积按剩下的宽铺满也比 z 高）；natural：照常排（机器照 16:9 摆、带子区摞在上头）估的图高，
 * 没被纬度带压着时和真排出来的差不到一成（12/05 量的几条：0.94–1.03 倍）
 */
function shapeIn(plan, opt, z) {
  const s = beltlessShape(plan, { station: opt.station, wide: opt.wide, lat: z, fold: opt.fold });
  const natural = Math.sqrt(s.total / (opt.aspect ?? 16 / 9)) + (s.hasZone ? 1 + s.zh : 0);
  if (s.zw > z.cells - 1 || s.widest > z.cells - 1) return { tooBig: true, natural };
  if (!s.hasZone) return { tooBig: s.total / (z.cells - 1) > z.rows - 1, natural };
  const top = s.total / (z.cells - 1) + 1 + s.zh;
  const room = z.cells - 2 - s.zw;
  const beside = room > s.widest ? Math.max(s.zh, s.total / room) + 1 : Infinity;
  return { tooBig: Math.min(top, beside) > z.rows - 1, natural };
}
const tooBigIn = (plan, opt, z) => shapeIn(plan, opt, z).tooBig;
/**
 * 按「建设纬度」出无带蓝图，一张放不下那档的纬度带（图高超过那档最矮的带、图宽超过一圈）就把产量平分成几份、每份一样（同一塔一物、阵列）。
 * planOf(k)：k 份里一份的输入 { plan（DSQ 的输入）, …随便带的 }；opt 同 beltlessBlueprint（opt.lat 必给，limits 的宽长照那档封顶，长宽比照给的）；
 * copies：照这个份数出、不找（页面复制时照出图时的份数重出）。
 * 找份数先不排：机器各块的面积按那档一圈的宽铺满、带子区压在上面也比那档高的份数一定放不下（beltlessShape，几毫秒），
 * 从放得下的最少份数开始真排；排出来还高就照高出的比例多分，放下了再在中间二分回最少的。份数最多分到每种机器只剩一台（再分也不会更小），
 * 那样还放不下就给那一小份（fits 为假，独立检查报图高）。挑宽度时的外框是放供电之前估的，出好以后高（宽）出几格的：同一份数把上限压低这么多再出，最多 RETRIES 次。
 * 返回 { k 份数, fits, out（beltlessBlueprint 的结果）, sized（sizeArea 的结果）, …planOf 带的 }
 */
export function beltlessZoned(planOf, opt, { copies = 0 } = {}) {
  const z = zoneOf(opt.lat);
  const plans = new Map();
  const got = (k) => plans.get(k) ?? plans.set(k, planOf(k)).get(k);
  const make = (k) => ({ ...got(k), k, ...layIn(got(k).plan, opt, z) });
  if (copies >= 1) return make(Math.floor(copies));
  // 分到每种机器只剩一台为止（台数最多的那种的台数）
  const most = Math.max(1, Math.ceil(Math.max(0, ...got(1).plan.recipe.subRecipes.map((x) => x.building?.num ?? 0)) - 1e-9));
  const shapes = new Map();
  const shape = (k) => shapes.get(k) ?? shapes.set(k, shapeIn(got(k).plan, opt, z)).get(k);
  const lower = (k) => shape(k).tooBig;
  // 份数翻倍找到估得下的，再二分回估得下的最少份数（比它少的一定放不下）
  let [lo, hi] = [0, 1];
  while (hi < most && lower(hi)) [lo, hi] = [hi, Math.min(most, hi * 2)];
  if (!lower(hi))
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (lower(m)) lo = m;
      else hi = m;
    }
  // 试排（不放供电）：图高不过 room.h 行、宽不过一圈算放得下（起先高可以比那档多 1 行，见 probeIn）。
  // 从 k 往上找：还高就照高出的比例多分，放下了再在中间二分回最少的（fail：已知放不下的最多份数）
  const probes = new Map();
  const room = { h: z.rows + 1, w: z.cells };
  const probe = (k) => {
    const key = `${k}:${room.h}`;
    if (!probes.has(key)) {
      const { width, height } = probeIn(got(k).plan, opt, z, { ...room }).sized; // 只留宽高（蓝图码不留着占内存）
      probes.set(key, { width, height });
    }
    return probes.get(key);
  };
  const ok = (k) => probe(k).height <= room.h && probe(k).width <= room.w;
  const search = (k, fail, cap = most) => {
    while (!ok(k) && k < cap) {
      fail = k;
      k = Math.min(cap, Math.max(k + 1, Math.ceil(k * Math.max(probe(k).height / room.h, probe(k).width / room.w))));
    }
    if (ok(k))
      for (let top = k; top - fail > 1; ) {
        const m = (fail + top) >> 1;
        if (ok(m)) k = top = m;
        else fail = m;
      }
    return k;
  };
  // 真排（放供电）：放不下就照高出（宽出）的比例多分；高了的再照真排比试排高出的行数（供电占的）收紧试排的标准（最多收到那档的一半），
  // 用试排往上找到比例那份为止，找得到更少的就真排那份（真排贵好几倍：极地的一份试排 15 行、真排常是 17 行，以前只高一两行的一份份加，
  // 真排几十次）；真排 FULLS 次以后只照比例
  // 估得下的最少份数照常排估的图高留一成还在那档以内（赤道多半一份就放得下）：不试排，直接真排
  let t = make(shape(hi).natural * 1.1 <= z.rows ? hi : search(hi, hi - 1));
  for (let n = 1; !t.fits && t.k < most; n++) {
    const p = probe(t.k); // 照这次真排时的标准试排的那张
    if (t.sized.height > z.rows) room.h = Math.max(Math.ceil(z.rows / 2), Math.min(room.h, z.rows - Math.max(0, t.sized.height - p.height)));
    const over = Math.max(t.sized.height / z.rows, t.sized.width / z.cells);
    const next = Math.min(most, Math.max(t.k + 1, Math.ceil(t.k * over)));
    t = make(n < FULLS ? search(t.k + 1, t.k, next) : next);
  }
  return t;
}

/**
 * 拼跨线蓝图：几块单区蓝图（sizeArea 写好区域大小的）从南往北拼成一张多区域蓝图，parts[i].band 是那块所在的纬度带（crossBands）。
 * 照游戏的写法（game-rules 第 52 条，推断）：主区是最南那块（parentIndex −1），往北每块的父区是南边那块、anchorLocalOffset.y 是父区的高，
 * areaSegments 是那条带一圈格数 ÷ 5，区里的坐标照旧从区的左下角算；拖框宽取主区、高是各区高之和，光标在主区正中（同 tools/cross-area-test.mjs）。
 * 建筑编号接着排，上下游跟着改（两块之间不连）
 */
export function mergeAreas(parts) {
  const bps = parts.map((p) => fromStr(p.text.trim()));
  const buildings = [];
  const areas = [];
  bps.forEach((bp, a) => {
    const off = buildings.length;
    const at = new Map(bp.buildings.map((b, i) => [b.index, off + i]));
    bp.buildings.forEach((b, i) => {
      const c = { ...b, index: off + i, areaIndex: a };
      for (const k of ['inputObjIdx', 'outputObjIdx']) if (c[k] >= 0) c[k] = at.get(c[k]) ?? -1;
      buildings.push(c);
    });
    const size = { ...bp.areas[0].size };
    areas.push({ index: a, parentIndex: a - 1, tropicAnchor: 0, areaSegments: parts[a].band.cells / 5, anchorLocalOffset: { x: 0, y: a ? bps[a - 1].areas[0].size.y : 0 }, size });
  });
  const main = areas[0].size;
  return toStr({ ...bps[0], cursorOffset: { x: Math.floor(main.x / 2), y: Math.floor(main.y / 2) }, cursorTargetArea: 0, dragBoxSize: { x: main.x, y: areas.reduce((h, a) => h + a.size.y, 0) }, primaryAreaIdx: 0, areas, buildings });
}

/**
 * 跨线蓝图（连着选相邻的两档）：线南、线北各排一条完整的无带线（各自的带子区、物流站、供电，两块之间不连），产量照两边放得下的比例分，拼成一张两区蓝图。
 * planOf(f)：整条线的 f 那么多（0 < f ≤ 1）那一块的输入 { plan, … }；cross：crossBands 的结果。
 * 每条带最多放得下整条线的几分之几（most）：先用估的二分出一定放不下的界，再试排（不放供电，probeIn）、还高就照高出的比例往下收，
 * 最后两块各真排一次（放供电），没放下再收；一张跨线图装不下整条线就分几份（每份一样）。
 * 返回 { K 份数, parts: [南, 北]（{ f, band, out, sized, fits, …planOf 带的 }）}；有一边连一点都放不下时返回 null
 */
export function beltlessCross(planOf, opt, cross) {
  const plans = new Map();
  const got = (f) => plans.get(f) ?? plans.set(f, planOf(f)).get(f);
  const built = new Map();
  const lay = (f, z) => {
    const k = `${z.key}:${f}`;
    if (!built.has(k)) built.set(k, { ...got(f), f, band: z, ...layIn(got(f).plan, opt, z) });
    return built.get(k);
  };
  const probes = new Map();
  const probe = (f, z) => {
    const k = `${z.key}:${f}`;
    if (!probes.has(k)) probes.set(k, probeIn(got(f).plan, opt, z));
    return probes.get(k);
  };
  const most = (z) => {
    let f = 1;
    if (tooBigIn(got(1).plan, opt, z)) {
      let [lo, hi] = [0, 1];
      for (let i = 0; i < 10; i++) {
        const m = (lo + hi) / 2;
        if (tooBigIn(got(m).plan, opt, z)) hi = m;
        else lo = m;
      }
      f = lo;
    }
    // 试排（不放供电）：还高就照高出的比例往下收；放下了在放下的和最近没放下的中间再试两次，往上找
    let bad = 0;
    for (let i = 0; i < 8 && f > 1e-4 && !probe(f, z).fits; i++) {
      bad = f;
      const p = probe(f, z).sized;
      f *= Math.min(0.95, (z.rows + 1) / p.height, z.cells / p.width);
    }
    if (!probe(f, z).fits) return 0;
    for (let i = 0; i < 2 && bad && bad - f > 0.05 * bad; i++) {
      const m = (f + bad) / 2;
      if (probe(m, z).fits) f = m;
      else bad = m;
    }
    return f;
  };
  const cap = { s: most(cross.south), n: most(cross.north) };
  if (!cap.s || !cap.n) return null;
  for (let tries = 0; tries < 4; tries++) {
    const K = Math.max(1, Math.ceil(1 / (cap.s + cap.n) - 1e-9));
    // 线南那块尽量放满（排过、放得下的那张直接用），剩下的给线北；线南一块就装得下一份时两边照放得下的比例分（线北也要有东西，贴的时候才吸在线上）
    const fn = cap.s < 1 / K ? 1 / K - cap.s : cap.n / (cap.s + cap.n) / K;
    const s = lay(cap.s < 1 / K ? cap.s : 1 / K - fn, cross.south);
    const n = lay(fn, cross.north);
    if (s.fits && n.fits) return { K, parts: [s, n] };
    // 放了供电以后没放下：那边的上限照高出的比例收，再分
    const shrink = (t, z) => t.f * Math.min(0.95, z.rows / t.sized.height, z.cells / t.sized.width);
    if (!s.fits) cap.s = Math.min(cap.s, shrink(s, cross.south));
    if (!n.fits) cap.n = Math.min(cap.n, shrink(n, cross.north));
  }
  return null;
}

/**
 * 跨线蓝图一颗星球放得下几份：沿分割线一圈排几份（两块各占那条带一圈的几分之几，取大的），南北半球各一条线；
 * 赤道那条带连着南北，线南那块高过半条带（81 行以上）时南北两条线的会叠在一起，只算一条
 */
export function crossPerPlanet(cross, south, north) {
  const along = Math.floor(1 / Math.max(south.width / cross.south.cells, north.width / cross.north.cells) + 1e-9);
  const twin = cross.south.bands[0].lo < 0 && south.height > (cross.south.rows - 1) / 2 ? 1 : 2;
  return along * twin;
}

/**
 * 「建设纬度」选了几档时出无带蓝图：连着选相邻的两档 → 整条线一张放得下南边那档就出单张（贴在南边那片），放不下出跨线蓝图（beltlessCross），
 * 跨线也排不了（有一边一点都放不下）就照南边那档分几份；只选一档或连着三档以上照旧按最北那档（beltlessZoned）。
 * planOf(f) 同 beltlessCross。返回 { kind: 'zone', lat 按哪档, …beltlessZoned 的结果 } 或 { kind: 'cross', cross, K, parts }
 */
export function beltlessMulti(planOf, opt, keys) {
  const byK = (k) => planOf(1 / k);
  const cross = crossBands(keys);
  if (!cross) {
    const lat = keys.slice().sort((a, b) => LAT_ZONE_KEYS.indexOf(a) - LAT_ZONE_KEYS.indexOf(b)).at(-1);
    return { kind: 'zone', lat, ...beltlessZoned(byK, { ...opt, lat }) };
  }
  const south = latZone(cross.southKey);
  const whole = planOf(1);
  if (!tooBigIn(whole.plan, opt, south) && probeIn(whole.plan, opt, south).fits) {
    const t = layIn(whole.plan, opt, south);
    if (t.fits) return { kind: 'zone', lat: cross.southKey, k: 1, ...whole, ...t };
  }
  const c = beltlessCross(planOf, opt, cross);
  if (c) return { kind: 'cross', cross, ...c };
  return { kind: 'zone', lat: cross.southKey, ...beltlessZoned(byK, { ...opt, lat: cross.southKey }) };
}
