// 迷你量化计算器：给规划器生成输入（网页、命令行、测试都用它）。输出结构和 antian369/dsp-calc 的计算结果（produceUnits）对应。
import { item, recipe as recipeOf, factory, RAW_ITEM_IDS, defaultRecipe, SPRAY_LEVELS, latZone } from '../gamedata.js';
import { storeUnits } from '../plan/storage.js';
import { SORTER_SPEED } from '../plan/sorters.js';

const idOrName = (v) => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v);

const EPS = 1e-9;
/** 分拣器的余量，和 plan/route.js 的 DEFAULTS.headroom 一样 */
const LAB_HEADROOM = 1.15;
/**
 * 研究站一叠的料和产物都从最底下那台进出：loads 是一叠每分钟各种料和产物的量，看最底下那台的分拣器摆不摆得下。
 * 照 plan/sorters.js 的算法放宽着算：上下两侧、每侧最多 3 根分拣器（研究站上下各 3 个槽），每侧的通道里每条轨道一种物品、
 * 离得最近的那条伸 1 格、再远 2 格、3 格；一种物品不够快就并排加根（根数同 sorters.js：⌈量 × 余量 ÷ 速度⌉）。
 * 这样都摆不下，排法里一定有「分拣器不够快」
 */
function labFed(loads, speed) {
  const n = loads.length;
  if (n > 6) return false;
  const used = [0, 0];
  const taken = new Uint8Array(6); // 位置 0~2 是一侧的长 1/2/3，3~5 是另一侧
  const go = (i) => {
    if (i === n) return true;
    for (let pos = 0; pos < 6; pos++) {
      if (taken[pos]) continue;
      const k = Math.ceil((loads[i] * LAB_HEADROOM) / speed[(pos % 3) + 1] - EPS);
      const sd = pos < 3 ? 0 : 1;
      if (used[sd] + k > 3) continue;
      taken[pos] = 1;
      used[sd] += k;
      if (go(i + 1)) return true;
      taken[pos] = 0;
      used[sd] -= k;
    }
    return false;
  };
  return go(0);
}

/**
 * @param {object} o
 * @param {string|number} o.target 目标产物（单目标写法）
 * @param {number} o.rate 目标产量，个/分钟
 * @param {{target: string|number, rate: number}[]} [o.targets] 多个最终目标（给了就忽略 target/rate）
 * @param {number} [o.smelter=2302] 熔炉 ID
 * @param {number} [o.assembler=2303] 制造台 ID
 * @param {number} [o.chemical=2309] 化工厂 ID（2317 量子化工厂）
 * @param {number} [o.lab=2901] 研究站 ID（2902 自演化研究站），做矩阵用
 * @param {number} [o.labStack=15] 研究站最多叠几层（垂直建造科技 1~6 级：5/7/9/11/13/15 层，来自 BWIKI）。
 *   研究站的 count 是「叠数」，每叠 levels 层，各叠一样高：需要 n 台、最多叠 m 层时叠数 = ⌈n/m⌉、层数 = ⌈n/叠数⌉
 * @param {number} [o.labSorter] 有带排法用的分拣器 ID：给了就按它多分几叠（labFed），免得叠得太高最底下那台的分拣器喂不过来
 * @param {Record<string,string|number>} [o.recipes] 指定配方 { 物品名或 ID: 配方名或 ID }；可以是有副产物的配方（如石墨烯高效），
 *   副产物单独算一股流（byproduct），从这组工厂送到出口，不抵产线里同种物品的需求
 * @param {string[]} [o.raw] 额外视为外部供应的物品
 * @param {0|1|2|3} [o.spray=0] 喷增产剂（Mk.I~Mk.III）：只喷最终产物的直接原料，只有最终产物那道吃到——
 *   按 o.sprayMode 选增产（产物 +12.5%/20%/25%）或加速（+25%/50%/100%）；不支持的那种配方自动用另一种
 *   （游戏规则：一台工厂的每一种原料都喷到才有效果，
 *   按最低喷涂等级算；工厂产出的东西不带增产，game-rules 第 29 条）。这几种原料要是也供给上游的工厂（比如粒子容器的铜块还要做磁线圈），
 *   喷涂机放在上游都取完之后、最终工厂之前（plan/layout/belts.js），上游吃到的是没喷的，增产剂不白耗。
 *   calc.spray.items 是要喷的物品，calc.spray.to 是吃到增产的配方组；增产剂用量 = 进这几组的原料流量之和 ÷ 每个增产剂的喷涂次数（calc.spray.rate）
 * @param {'extra'|'speed'} [o.sprayMode='extra'] 喷增产剂时工厂用哪种模式：extra 额外产出（默认，只能加速的配方照旧加速）、speed 生产加速（只能增产的配方照旧增产）；
 *   calc.units[].spray.mode 是这道配方实际用的模式，出蓝图时照它写 acceleratorMode（emit/blueprint.js）
 * @param {number[]} [o.sprayFor] 吃到增产的是哪些物品的配方（默认就是目标）：大产线切块时（plan/modules.js）各块的目标是中间产物，
 *   这里传整条线的最终产物，最终产物不在这一块里时这一块不喷
 * @param {'equator'|'high'} [o.latitude='high'] 化工厂、量子化工厂、原油精炼厂的间距：默认 'high' 加宽（任何纬度都能放，gamedata.js 的 GEOMETRY_HIGH_LATITUDE），
 *   'equator' 赤道压缩（化工厂隔 7、量子化工厂隔 8、精炼厂隔 3，只在赤道附近放得下；网页默认这套，左栏「化工厂、精炼厂高纬度间距展开」打开才加宽）。
 *   只影响排布，不影响台数；原样放进返回值，buildGraph 按它取工厂几何
 * @param {'equator'|'mid'|'high'|'polar'} [o.zone] 蓝图要贴的纬度区（gamedata.js 的 LAT_ZONES，网页左栏）：给了就不看 latitude，
 *   工厂间距按那区最窄的格排（gamedata.js 的 ZONE_GEOMETRY），原样放进返回值
 * @param {boolean} [o.zoneCap] false：图高、图宽不封在那区的纬度带里（网页左栏的两档，gamedata.js 的 freeZone），写进返回值给 plan/index.js
 * @param {string} [o.supply] 箱子供货（不接物流站时，plan/storage.js 的 SUPPLY）：原料、成品、副产物换成排进行里的储物仓
 *   （plan/storage.js 的 storeUnits，液体、一条带装不下的原料除外）；storeSorter 左栏的分拣器、storeLayers 最多叠几层、
 *   storeBelt 传送带等级
 */
export function calculate({ target, rate, targets, smelter = 2302, assembler = 2303, chemical = 2309, lab = 2901, labStack = 15, labSorter = null, recipes = {}, raw = [], spray = 0, sprayMode = 'extra', sprayFor = null, latitude = 'high', zone = null, zoneCap = true, supply = null, storeSorter = 2013, storeLayers = 15, storeBelt = 3 }) {
  const goals = (targets?.length ? targets : [{ target, rate }]).map((t) => ({ item: item(t.target), rate: Number(t.rate) }));
  const targetItem = goals[0].item;
  const extIds = new Set(raw.map((n) => item(n).id));
  const overrides = new Map(Object.entries(recipes || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => [item(idOrName(k)).id, recipeOf(idOrName(v))]));

  const chooseRecipe = (itemId) => {
    if (extIds.has(itemId)) return null;
    // 选的配方原料里有它自己（精炼油的重整精炼，计算器带过来的也算）：不用，照默认（见 gamedata.js 的 defaultRecipe）
    const o = overrides.get(itemId);
    // 原矿也能指定配方做（硅石用石矿炼，量产计算器里选了会带过来）；不指定就是开采，从外面来
    if (o && o.inputs.length && !o.inputs.some((x) => x.id === itemId)) return o;
    if (RAW_ITEM_IDS.has(itemId)) return null;
    return defaultRecipe(itemId); // 优先单产物配方；只有带副产物的配方能做时（反物质、精炼油），副产物单独送出
  };
  const chooseFactory = (r) => {
    if (r.factories.includes(smelter)) return factory(smelter);
    if (r.factories.includes(assembler)) return factory(assembler);
    if (r.factories.includes(chemical)) return factory(chemical);
    if (r.factories.includes(lab)) return factory(lab);
    return factory(r.factories[0]);
  };

  // 深度优先得到拓扑序（后序），再逆序传播需求，保证一个物品的需求在展开前已全部累加
  const recipeFor = new Map();
  const post = [];
  const visiting = new Set();
  const visit = (itemId) => {
    if (recipeFor.has(itemId)) return;
    if (visiting.has(itemId)) throw new Error(`配方存在循环：${item(itemId).name}`);
    visiting.add(itemId);
    const r = chooseRecipe(itemId);
    recipeFor.set(itemId, r);
    if (r) for (const inp of r.inputs) visit(inp.id);
    visiting.delete(itemId);
    post.push(itemId);
  };
  // 目标之间也可能有依赖（比如同时要电动机和电磁涡轮），按拓扑序统一展开
  for (const g of goals) visit(g.item.id);

  const demand = new Map();
  for (const g of goals) demand.set(g.item.id, (demand.get(g.item.id) || 0) + g.rate);
  const eff = SPRAY_LEVELS[spray] ?? null;
  // 只喷最终产物的直接原料；最终产物的配方不吃增产剂（proliferator 为 0）就不喷
  const goalIds = new Set(sprayFor ? sprayFor.map(Number) : goals.map((g) => g.item.id));
  const canSpray = (r) => !!r && r.inputs.length > 0 && (r.proliferator & 3) > 0;
  const sprayed = eff ? new Set([...goalIds].flatMap((id) => (canSpray(recipeFor.get(id)) ? recipeFor.get(id).inputs.map((x) => x.id) : []))) : null;
  let sprayFlow = 0; // 进吃到增产的工厂的原料流量之和（每一股都过了喷涂机）
  const units = [];
  const rawSupply = [];
  const byproducts = [];
  const flows = goals.map((g) => ({ itemId: g.item.id, from: null, to: 'OUT', rate: g.rate }));
  // 同一道多产物配方被几种物品同时选中（石墨烯、氢都选了石墨烯（高效）；精炼油当目标、氢也要用时的等离子精炼）：只开一组工厂，
  // 台数按缺得最多的那种算，这几种产物都直接供产线（unit.shared），多出来的跟着自己那条带一起送出（flow.extra）。
  // 轮到其中最后一种时几种的需求都齐了（后序倒过来走，用它们的都在前面），这组在那时开；配方的原料是它们共同的下游，排在更后面
  const sharers = new Map();
  for (const [id, r] of recipeFor) if (r && r.outputs.length > 1) (sharers.get(r) ?? sharers.set(r, []).get(r)).push(id);
  const order = post.slice().reverse();
  const lastOf = new Map();
  for (const id of order) if (sharers.get(recipeFor.get(id))?.length > 1) lastOf.set(recipeFor.get(id), id);
  for (const id0 of order) {
    const r = recipeFor.get(id0);
    const ids = sharers.get(r)?.length > 1 ? sharers.get(r) : null;
    if (ids && lastOf.get(r) !== id0) continue;
    const itemId = ids ? r.outputs.find((o) => ids.includes(o.id)).id : id0;
    let need = demand.get(itemId) || 0;
    if (!ids && need <= EPS) continue;
    if (!r) {
      rawSupply.push({ itemId, item: item(itemId).name, rate: need });
      continue;
    }
    const f = chooseFactory(r);
    // 喷增产剂：最终产物那道吃到——照页面选的 extra/speed；配方不支持那种就自动用另一种（和量产计算器 sprayOf 一致）
    // （数据里 proliferator & 2 能增产、& 1 能加速：反物质质能储存、X 射线裂解这类只能加速）
    const fed = !sprayed || (goalIds.has(itemId) && canSpray(r));
    const canExtra = !!(r.proliferator & 2);
    const canSpeed = !!(r.proliferator & 1);
    const mode = eff && fed && r.inputs.length > 0
      ? (sprayMode === 'speed' ? (canSpeed ? 'speed' : canExtra ? 'extra' : null) : (canExtra ? 'extra' : canSpeed ? 'speed' : null))
      : null;
    const outMul = mode === 'extra' ? 1 + eff.extra : 1;
    const speedMul = mode === 'speed' ? 1 + eff.speed : 1;
    const out = (r.outputs.find((o) => o.id === itemId) ?? r.outputs[0]).count * outMul;
    const countOf = (id) => r.outputs.find((o) => o.id === id).count * outMul;
    if (ids) {
      const crafts = Math.max(...ids.map((id) => (demand.get(id) || 0) / countOf(id)));
      if (crafts <= EPS) continue;
      need = crafts * out; // 主产物实际出多少（可能比要的多）
    }
    const perFactory = (out * 60 * f.speed * speedMul) / r.time;
    const exact = need / perFactory;
    const unit = {
      id: `g${units.length}`,
      itemId,
      item: item(itemId).name,
      recipeId: r.id,
      recipe: r.name,
      factoryId: f.id,
      factory: f.name,
      exact,
      count: Math.ceil(exact - EPS),
      outputRate: need,
      spray: mode ? { mode, outMul, speedMul } : null,
      ...(ids ? { shared: ids.filter((id) => id !== itemId) } : null),
    };
    if (f.kind === 'lab') {
      const max = Math.max(1, Math.floor(Number(labStack) || 1));
      unit.stacks = Math.ceil(unit.count / max);
      // 有带排法（labSorter）：叠得太高最底下那台喂不过来就多分几叠，一叠的量按 plan/sorters.js 那样是总量 ÷ 叠数；
      // 一台一叠也喂不过来的不管（照旧报分拣器不够快）
      const speed = SORTER_SPEED[labSorter];
      if (speed) {
        const totals = [...r.inputs.map((x) => (need / out) * x.count), ...r.outputs.map((x) => (need / out) * x.count * outMul)];
        const fed = (k) => labFed(totals.map((t) => t / k), speed);
        if (fed(unit.count)) while (!fed(unit.stacks)) unit.stacks++;
      }
      unit.levels = Math.ceil(unit.count / unit.stacks);
      unit.labs = unit.stacks * unit.levels;
      unit.count = unit.stacks;
    }
    units.push(unit);
    // 几种产物都供产线的：比要的多出来的跟着那条带送出
    if (ids)
      for (const id of ids) {
        const extra = (need / out) * countOf(id) - (demand.get(id) || 0);
        if (extra > 1e-6) flows.push({ itemId: id, from: null, to: 'OUT', rate: extra, extra: true });
      }
    // 副产物：按主产物的产量折算，单独一股流送到出口
    for (const o of r.outputs) {
      if (o.id === itemId || ids?.includes(o.id)) continue;
      const rate = (need / out) * o.count * outMul;
      byproducts.push({ itemId: o.id, item: item(o.id).name, rate, from: unit.id, of: itemId });
      flows.push({ itemId: o.id, from: unit.id, to: 'OUT', rate, byproduct: true });
    }
    for (const inp of r.inputs) {
      const inRate = (need / out) * inp.count;
      demand.set(inp.id, (demand.get(inp.id) || 0) + inRate);
      if (fed) sprayFlow += inRate;
      flows.push({ itemId: inp.id, from: null, to: unit.id, rate: inRate });
    }
  }
  // 目标都是原矿、设成了外部供应或没有配方（黑雾掉落这类）：一台工厂都没有，排不出东西
  if (!units.length) {
    const id = goals[0].item.id;
    const why = extIds.has(id) ? '设成了外部供应' : RAW_ITEM_IDS.has(id) ? '是原矿，直接开采' : '没有能在产线里做的配方';
    throw new Error(`「${goals.map((g) => g.item.name).join('、')}」${why}，产线里没有要排的工厂。`);
  }
  // 回填每条流的来源：生产该物品的配方组，或 'RAW'
  const producerOf = new Map(units.flatMap((u) => [[u.itemId, u.id], ...(u.shared ?? []).map((id) => [id, u.id])]));
  for (const fl of flows) if (!fl.byproduct) fl.from = producerOf.get(fl.itemId) || 'RAW';
  // 增产剂用量：进吃到增产的工厂的料都喷过，一个增产剂喷 sprays 个
  const sprayInfo = eff ? { ...eff, rate: sprayFlow / eff.sprays } : null;
  if (sprayInfo) {
    sprayInfo.items = [...sprayed];
    sprayInfo.to = units.filter((u) => u.spray).map((u) => u.id);
  }
  // target/targetId/rate 保留给单目标的老代码；多目标时 target 是「A+B」，rate 是第一个目标的产量
  const result = {
    spray: sprayInfo,
    target: goals.map((g) => g.item.name).join('+'),
    targetId: targetItem.id,
    rate: goals[0].rate,
    targets: goals.map((g) => ({ itemId: g.item.id, name: g.item.name, rate: g.rate })),
    label: goals.map((g) => `${g.item.name}${g.rate}`).join('+'),
    units,
    raw: rawSupply,
    byproducts,
    flows,
    latitude: latitude === 'equator' ? 'equator' : 'high',
    ...(zone ? { zone: latZone(zone).key, ...(zoneCap === false ? { zoneCap: false } : null) } : null),
  };
  return supply ? storeUnits(result, { supply, sorter: storeSorter, maxLayers: storeLayers, belt: storeBelt }) : result;
}
