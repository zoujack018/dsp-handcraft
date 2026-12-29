// 生产图：配方组（同一配方的一排工厂）+ 物品流。规划器只认这个结构。
import { factory, recipe as recipeOf, item as itemOf, BYPRODUCT, STORE_COPY, realItem, plannable, latReach, latZone, labSide, rowTight } from '../gamedata.js';
import { ASKED, TRIM, groupLetter } from '../model/layout.js';

/** 工厂上下两侧里有槽位的列数少的那一侧（一般 3，对撞机 2） */
const slotCols = (f) => Math.min(Object.keys(f.slots?.bottom ?? {}).length, Object.keys(f.slots?.top ?? {}).length) || 3;
/**
 * 研究站一叠要接的物品（原料 + 产物）比上下两侧的分拣器位多（宇宙矩阵 6 进 1 出，上下各 3 个位）：产物改从左右两侧出
 * （game-rules 第 40 条），返回产物的编号，否则 null。只认一种产物、产物只送成品出口的（宇宙矩阵就是）。这种组每台右边多留一列（间距 6），
 * 两台中间那一列夹一条带（layout/belts.js 的 labGaps），上下两侧只接原料
 */
export function sideItemOf(f, r, u, flows) {
  if (f.kind !== 'lab' || r.outputs.length !== 1) return null;
  const n = Object.keys(f.slots.bottom).length + Object.keys(f.slots.top).length;
  if (r.inputs.length + r.outputs.length <= n) return null;
  const outs = flows.filter((fl) => fl.from === u.id && !fl.byproduct);
  return outs.length && outs.every((fl) => fl.to === 'OUT' && fl.itemId === u.itemId) ? u.itemId : null;
}
const ITEM_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

// unitsOf 在均分点附近试的生产台数范围。单一消费组时，切点两侧各自能供满几台可以直接算。
export const CUT_RADIUS = 4;
/**
 * 几组共用一种料：照 unitsOf 的默认切法（各组排成一列，依次装满每条带）找切点，切点两边凑不出整台、
 * 缺的又比每条带摊到的余量多，就算默认切法供不满
 */
function sharedShort(f, byId) {
  const P = byId.get(f.producer).count;
  const k = f.lanePlan.length;
  const p = f.perFactory;
  const parts = f.consumers.map((c) => ({ rate: c.rate, d: c.rate / byId.get(c.to).count }));
  const gapAt = (edge) => {
    let from = 0;
    for (const c of parts) {
      if (edge > from + 1e-6 && edge < from + c.rate - 1e-6) {
        const n = (edge - from) / c.d;
        return Math.abs(n - Math.round(n)) * c.d;
      }
      from += c.rate;
    }
    return 0;
  };
  const spare = (P * p - f.rate) / k;
  let last = 0;
  for (let j = 1; j < k; j++) {
    const eq = (j * f.rate) / k / p;
    let gap = Infinity;
    let pick = -1;
    const hi = Math.min(P - 1, Math.ceil(eq) + CUT_RADIUS);
    for (let n = Math.max(last + 1, Math.floor(eq) - CUT_RADIUS); n <= hi && (n - last) * p <= f.laneCap + 1e-6; n++) {
      const g = gapAt(n * p);
      if (g < gap - 1e-6) {
        gap = g;
        pick = n;
      }
    }
    if (pick < 0 || gap > spare + 1e-6) return true;
    last = pick;
  }
  return false;
}
/** 要不要从整台方案的切点起排：默认切法在均分附近没有整台切点时要 */
function needsPlan(f, byId) {
  if (f.consumers.length !== 1) return sharedShort(f, byId);
  const P = byId.get(f.producer).count;
  const C = byId.get(f.consumers[0].to).count;
  const d = f.rate / C;
  const k = f.lanePlan.length;
  const fed = (n, belts) => Math.floor((n * f.perFactory + belts * 1e-6) / d);
  for (let j = 1; j < k; j++) {
    const eq = j * (f.rate / k) / f.perFactory;
    const hi = Math.min(P - 1, Math.ceil(eq) + CUT_RADIUS);
    let n = Math.max(1, Math.floor(eq) - CUT_RADIUS);
    while (n <= hi && fed(n, j) + fed(P - n, k - j) < C) n++;
    if (n > hi) return true;
  }
  return false;
}

// 只在均分附近没有整台切点时换起排。共用工厂的物料一起换，避免同一组又被另一套切点打散。
function markPlanCuts(items, byId) {
  const adjacent = new Map();
  const queue = new Set();
  for (const f of items.values()) {
    if (!f.lanePlan || !(f.rate > f.laneCap + 1e-6) || f.lanePlan.length !== Math.ceil(f.rate / f.laneCap - 1e-9)) continue;
    for (const id of [f.producer, ...f.consumers.map(c => c.to)]) {
      if (!adjacent.has(id)) adjacent.set(id, []);
      adjacent.get(id).push(f);
    }
    if (needsPlan(f, byId)) queue.add(f);
  }
  for (const f of queue) {
    f.planCuts = true;
    for (const id of [f.producer, ...f.consumers.map(c => c.to)]) {
      for (const other of adjacent.get(id)) {
        if (other.laneCap === f.laneCap) queue.add(other);
      }
    }
  }
}

/**
 * @param {ReturnType<import('../calc/calculator.js').calculate>} calc
 * @returns {{groups: Group[], items: Map<number, ItemFlow>, target: number}}
 */
export function buildGraph(calc) {
  // 同一种副产物有几组工厂在出（信息矩阵的石墨烯选可燃冰：等离子精炼、石墨烯（高效）都出氢）：生产图里一种物品只记一个生产者，
  // 编号一样的话后一组盖掉前一组、带上只有它那份。第二组起换个编号（gamedata.js 的 STORE_COPY），各走各的带；
  // 出蓝图、接站按真实物品（realItem），进站还是同一格
  const byKeys = new Map();
  const byCount = new Map();
  for (const fl of calc.flows) {
    if (!fl.byproduct || byKeys.has(`${fl.from}:${fl.itemId}`)) continue;
    const k = byCount.get(fl.itemId) ?? 0;
    byCount.set(fl.itemId, k + 1);
    byKeys.set(`${fl.from}:${fl.itemId}`, STORE_COPY * k + BYPRODUCT + fl.itemId);
  }
  const byKey = (from, itemId) => byKeys.get(`${from}:${itemId}`) ?? BYPRODUCT + itemId;
  // 一种料拆成两组各供各的（exact.js 的 u.copy）：拆出来的那组也换个编号，走自己的带
  const copies = new Map(calc.units.filter((u) => u.copy).map((u) => [u.id, STORE_COPY * u.copy]));
  const keyOf = (from, itemId) => (copies.get(from) ?? 0) + itemId;
  const fedBy = new Map(copies.size ? calc.flows.map((fl) => [`${fl.to}:${fl.itemId}`, keyOf(fl.from, fl.itemId)]) : []);
  const groups = calc.units.map((u, i) => {
    const f = factory(u.factoryId, calc.latitude, calc.zone);
    if (!f.supported || !plannable(u.recipeId, u.factoryId)) {
      const e = new Error(`「${u.item}」需要${f.name}（${u.recipe}），目前只能排熔炉、制造台、化工厂、研究站、粒子对撞机和精炼厂的等离子精炼。可以把它设为外部供应。`);
      e.item = u.item;
      e.code = 'UNSUPPORTED_FACTORY';
      throw e;
    }
    const r = recipeOf(u.recipeId);
    // 研究站一叠 levels 台，规划里把一叠当一台：每「台」的产量乘层数
    const levels = f.kind === 'lab' ? u.levels ?? 1 : 1;
    // 喷了增产剂的配方：增产多出产物、加速整体快（见 calculator.js）
    const outMul = u.spray?.outMul ?? 1;
    const speedMul = u.spray?.speedMul ?? 1;
    const rateOf = (o) => (o.count * outMul * 60 * f.speed * speedMul * levels) / r.time; // 个/分钟
    const perFactory = rateOf(r.outputs.find((o) => o.id === u.itemId) ?? r.outputs[0]);
    // 产物：主产物 + 副产物（副产物在生产图里的编号是 BYPRODUCT + 真实编号，单独一条带；别的组也出这种副产物时见上面 byKey）
    // 和主产物一起供产线的（u.shared，同一道配方被几种物品同时选中，calculator.js）也是正经产物
    const outputs = r.outputs.map((o) => ({ itemId: o.id === u.itemId || u.shared?.includes(o.id) ? keyOf(u.id, o.id) : byKey(u.id, o.id), perFactory: rateOf(o) }));
    const sideItem = sideItemOf(f, r, u, calc.flows);
    // 夹带的组每台右边空一列（中心隔 6；按纬度区排时研究站本来就隔 6）；侧面分拣器在窄格的纬度区往外多伸一点，极地夹带挪到中心外 4 格、隔 8（gamedata.js 的 labSide）
    const gap = sideItem == null ? null : labSide(calc.zone);
    const pitch = sideItem == null ? f.pitch : Math.max(f.pitch, 2 * gap.off);
    return {
      id: u.id,
      letter: groupLetter(i),
      itemId: keyOf(u.id, u.itemId),
      item: u.item,
      recipeId: u.recipeId,
      inputs: r.inputs.map((x) => fedBy.get(`${u.id}:${x.id}`) ?? x.id),
      factoryId: f.id,
      factory: f.name,
      kind: f.kind,
      pitch,
      center: f.center,
      trailing: f.trailing,
      bodyWidth: f.bodyWidth,
      bodyHeight: f.bodyHeight,
      bodyBelow: f.bodyBelow,
      bodyAbove: f.bodyAbove,
      edgeBelow: f.edgeBelow,
      edgeAbove: f.edgeAbove,
      edgeShiftBelow: f.edgeShiftBelow,
      slots: f.slots,
      tap: f.tap ?? 0,
      slotPos: f.slotPos ?? null,
      collider: f.collider,
      colliderShift: f.colliderShift,
      ...(f.latitude ? { latitude: f.latitude } : null), // 化工厂、量子化工厂、精炼厂按哪套间距排：high 加宽、equator 赤道压缩
      ...(calc.zone ? { ...latReach(f.id, calc.zone), latEw: latZone(calc.zone).ew } : null), // 按纬度区排：和左右相邻的块之间按游戏建造盒补空列（layout/positions.js），供电设施多让（gamedata.js 的 zonePowerPad）
      levels,
      ...(levels > 1 && u.labs < u.count * levels ? { [TRIM]: u.count * levels - u.labs } : null),
      levelZ: f.levelZ ?? 0,
      // 一侧可用的分拣器列（中心 −1/0/+1）折算成和间距可比的数；对撞机每侧只有 2 列有槽位，就按 2 算；夹带的研究站多出来那列不放分拣器，按 3
      colCap: slotCols(f) < 3 || sideItem != null ? slotCols(f) : Math.min(f.pitch, 4),
      ...(f.slots && !Object.keys(f.slots.top ?? {}).length ? { noTop: true } : null), // 上侧没有口（精炼厂）：只挂下面那条通道
      ...(sideItem != null ? { sideItem, gapOff: gap.off, gapReach: gap.reach } : null), // 产物从左右两侧出、走两台中间的夹带（见 sideItemOf）；夹带那一列离中心 gapOff 格，侧面分拣器带子那头离中心 gapReach 格
      count: u.count,
      width: u.count * pitch + f.trailing,
      perFactory,
      outputs,
      crafts: (60 * f.speed * speedMul * levels) / r.time, // 每台（一叠）每分钟跑几次配方：页面上工厂小窗算原料用量
      outputRate: u.outputRate,
      sprayMode: u.spray?.mode ?? null, // 喷了增产剂时这道配方实际用增产还是加速；出蓝图照它写 acceleratorMode
    };
  });
  // 跨线图的一块：格子够宽的行换紧的间距（gamedata.js 的 rowTight）。夹带的研究站多留的那一列要走带子，不换
  let rowPhases = 0;
  if (calc.rowSide)
    for (const g of groups) {
      const t = g.sideItem == null ? rowTight(g.factoryId, calc.rowSide) : null;
      if (!t) continue;
      const { from, ...geo } = t;
      g.tight = { ...g, ...geo };
      g.tightFrom = from;
      rowPhases = Math.max(rowPhases, from);
    }
  const byId = new Map(groups.map((g) => [g.id, g]));

  const items = new Map();
  let li = 0;
  const flowOf = (itemId, by, from) => {
    const key = by ? byKey(from, itemId) : keyOf(from, itemId);
    if (!items.has(key)) {
      items.set(key, { itemId: key, real: realItem(itemId), byproduct: !!by, name: itemOf(realItem(itemId)).name + (by ? '（副产）' : ''), letter: ITEM_LETTERS[li++] ?? '?', producer: null, consumers: [], rate: 0 });
    }
    return items.get(key);
  };
  for (const fl of calc.flows) {
    const f = flowOf(fl.itemId, fl.byproduct, fl.from);
    f.producer = fl.from; // 组 ID 或 'RAW'
    const rate = fl.rate * (fl.boost ?? 1); // 几家抢着多拿的，按多拿的量分带（supply.js）
    f.consumers.push({ to: fl.to, rate }); // 组 ID 或 'OUT'
    f.rate += rate;
    if (fl.boost > 1) (f[ASKED] ??= []).push([fl.to, 1 / fl.boost]);
  }
  for (const f of items.values()) {
    if (f.producer !== 'RAW' && !byId.has(f.producer)) throw new Error(`物品「${f.name}」的生产组缺失`);
    // 每台生产者往这条带上放多少（主产物、副产物各不相同）
    if (f.producer !== 'RAW') f.perFactory = byId.get(f.producer).outputs.find((o) => o.itemId === f.itemId)?.perFactory ?? byId.get(f.producer).perFactory;
  }
  // 从预检带来的每带台数。跨区拆线会改动组数和流量，只在当前图仍逐路成立时才复用。
  for (const { itemId, cap, rows } of calc.lanePlans ?? []) {
    const f = items.get(itemId);
    if (!f || !rows?.length || f.producer === 'RAW' || f.consumers.some(c => c.to === 'OUT' || c.to === f.producer)) continue;
    const n = f.consumers.map(c => byId.get(c.to).count);
    if (rows.reduce((a, b) => a + b.p, 0) !== byId.get(f.producer).count ||
        n.some((count, i) => rows.reduce((a, b) => a + b.c[i], 0) !== count)) continue;
    const demand = b => b.c.reduce((a, x, i) => a + x * (f.consumers[i].rate / n[i]), 0);
    if (rows.some(b => !(b.p > 0) || b.c.length !== n.length || !b.c.some(Boolean) ||
        b.p * f.perFactory > cap + 1e-6 || demand(b) > b.p * f.perFactory + 1e-6)) continue;
    f.laneCap = cap;
    f.lanePlan = rows.map(b => [b.p, ...b.c]);
  }
  if (calc.lanePlans?.length) markPlanCuts(items, byId);
  return { groups, byId, items, target: calc.targetId, ...(calc.rowSide ? { rowSide: calc.rowSide, rowPhases, ...(calc.rowTower ? { rowTower: true } : null) } : null) };
}

/** 跨线图的一块里，从分割线那头数第 t 行的工厂用哪套间距（不是跨线图时就是组自己） */
export const rowGeo = (graph, g, t) => (g.tight && (graph.rowSide === 'south' ? t >= g.tightFrom : t < g.tightFrom) ? g.tight : g);
/** 第 r 行（自下而上）从分割线那头数是第几行：线北的块底边挨着线，线南的块顶边挨着线 */
export const rowFromLine = (graph, r, R) => (graph.rowSide === 'south' ? R - 1 - r : r);

/** 最长路径分层：原料层为 0，配方组的层 = 其输入生产者的最大层 + 1 */
export function layers(graph) {
  const layer = new Map();
  const visit = (g) => {
    if (layer.has(g.id)) return layer.get(g.id);
    let l = 0;
    for (const inp of g.inputs) {
      const p = graph.items.get(inp)?.producer;
      if (p && p !== 'RAW') l = Math.max(l, visit(graph.byId.get(p)) + 1);
    }
    layer.set(g.id, l);
    return l;
  };
  graph.groups.forEach(visit);
  return layer;
}
