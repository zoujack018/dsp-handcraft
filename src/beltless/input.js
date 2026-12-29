// 无带流生成器（src/vendor/dsq）的输入照生成器自己的产线计算出（src/calc/calculator.js 的 calculate，设置同排有带的蓝图）：
// 每组工厂一条（设备、台数、配方每台每秒的原料和产物、增产剂用法、游戏配方 ID），原料和外部供应各一条（每秒要多少），
// 顺序从目标往下一路展开（同 DSQ 老页面的表）。每组照自己的喷法（calc.units[].spray，默认每道都喷），增产剂从外面供，在原料里列一条。
// 一种东西既要运进来、又有配方顺带产出时（氢、精炼油这类）：产出的那份当另一种东西（氢是 DSQ 的 hydrogenOutput，别的照样加一个 …Output）
// 单独送走，运进来的按全部用量算（同计算器 calc.js）。DSQ 只拆了氢；同一种东西两头都有时它的 generateConveyorBelts 凑不够量、停不下来
import { itemMap, buildingMap, CATEGORY } from '../vendor/dsq/data.js';
import { BELT_SPEED, SPRAY_LEVELS, recipe as recipeOf } from '../gamedata.js';
import { SORTER_SPEED } from '../rules/sorter.js';

const H2 = 1120;
const amount = (v) => Number(v.toFixed(3)); // DSQ 老页面表里写到小数点后 3 位，生成器读的是写出来的数
const itemName = new Map();
for (const [k, v] of Object.entries(itemMap)) if (v.iconId && !itemName.has(v.iconId)) itemName.set(v.iconId, k);
const buildingName = new Map(Object.entries(buildingMap).filter(([, v]) => v.category != null).map(([k, v]) => [v.itemId, k]));

/**
 * calc：calculate 的结果；opt：{ belt 1~3, sorter 分拣器 ID, labStack 研究站最多叠几层 }。
 * 返回 src/vendor/dsq/blueprint.js 的 Blueprint 要的 { title, icons, recipe: { proliferator, subRecipes }, config, desc, layout }；有认不出的物品、设备时抛错
 */
export function dsqInput(calc, opt = {}) {
  const unknown = [];
  const nameOf = (id, name) => {
    const n = itemName.get(id);
    if (!n && !unknown.includes(name)) unknown.push(name);
    return n ?? String(id);
  };
  const names = new Map();
  for (const u of calc.units) names.set(u.itemId, u.item);
  for (const r of calc.raw) names.set(r.itemId, r.item);
  const producer = new Map();
  for (const u of calc.units) for (const o of recipeOf(u.recipeId).outputs) if (!producer.has(o.id) || o.id === u.itemId) producer.set(o.id, u);
  const raw = new Map(calc.raw.map((r) => [r.itemId, r]));
  // 顺序：从目标往下一路展开，原料按第一次用到的先后
  const order = [];
  const seen = new Set();
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const u = raw.has(id) ? null : producer.get(id);
    if (!u) {
      if (raw.has(id)) order.push({ raw: raw.get(id) });
      return;
    }
    if (!order.some((o) => o.unit === u)) order.push({ unit: u });
    if (u.spray && calc.spray && !order.some((o) => o.spray)) order.push({ spray: true }); // 喷了增产剂的那组先列增产剂，再展开自己的原料
    for (const q of recipeOf(u.recipeId).inputs) visit(q.id);
  };
  for (const t of calc.targets) visit(t.itemId);
  for (const r of calc.raw) visit(r.itemId);
  // 既运进来又有产出的：产出的那份另算一种，运进来的按全部用量
  const split = new Set([...raw.keys()].filter((id) => calc.units.some((u) => recipeOf(u.recipeId).outputs.some((o) => o.id === id))));
  const need = (id) => calc.flows.filter((f) => f.itemId === id && f.to !== 'OUT').reduce((a, f) => a + f.rate, 0);
  const outName = (id) => {
    if (id === H2) return 'hydrogenOutput';
    const n = `${nameOf(id, names.get(id) ?? String(id))}Output`;
    itemMap[n] ??= { name: n, iconId: id, remark: names.get(id) }; // 分拣器的筛选、带尾的标签照 iconId 写，还是这种东西
    return n;
  };
  const subRecipes = [];
  let proliferator = calc.spray ? `proliferatorMk${calc.spray.level}` : null;
  // 喷涂用的增产剂这条线自己也产（目标是增产剂 Mk.III 喷 Mk.III、喷 Mk.II 时 Mk.II 是中间产物）：从外面供的那份另起名字（同一种东西，
  // 标签、增产效果照抄），不然 DSQ 把两份并成一种、当成全是机器产的，分拣器接不满那么多，generateConveyorBelts 一直铺空带停不下来、内存爆
  // （用户 12/06：「无带的代码现在在线上的那个还是在崩溃啊,生成不出来, 增产剂 mk3」）
  if (proliferator && calc.units.some((u) => recipeOf(u.recipeId).outputs.some((o) => o.id === itemMap[proliferator].iconId))) {
    const n = `${proliferator}Spray`;
    itemMap[n] ??= { ...itemMap[proliferator], name: n };
    proliferator = n;
  }
  for (const o of order) {
    if (o.spray) {
      subRecipes.push({ building: null, output: [{ name: proliferator, rate: amount(calc.spray.rate) / 60 }], input: null, acceleratorMode: -1, recipeID: 0 });
      continue;
    }
    if (o.raw) {
      const rate = split.has(o.raw.itemId) ? need(o.raw.itemId) : o.raw.rate;
      subRecipes.push({ building: null, output: [{ name: nameOf(o.raw.itemId, o.raw.item), rate: amount(rate) / 60 }], input: null, acceleratorMode: -1, recipeID: 0 });
      continue;
    }
    const u = o.unit;
    const r = recipeOf(u.recipeId);
    const building = buildingName.get(u.factoryId);
    if (!building) throw new Error(`无带流生成器不认识「${u.factory}」，换一种设备再试`);
    const rate = (x, out) => ({ name: out && split.has(x.id) ? outName(x.id) : nameOf(x.id, names.get(x.id) ?? String(x.id)), rate: x.count / r.time });
    const mode = u.spray?.mode === 'speed' ? 1 : u.spray?.mode === 'extra' ? 0 : -1;
    const num = amount(u.labs ?? u.exact ?? u.count);
    // 三位小数会把最后一台抹掉时，保留它实际要做的量。
    subRecipes.push({ building: { name: building, num: Math.ceil(num) < u.count ? u.exact : num, exact: u.exact }, output: r.outputs.map((x) => rate(x, true)), input: r.inputs.map((x) => rate(x, false)), acceleratorMode: mode, recipeID: u.recipeId });
  }
  if (unknown.length) throw new Error(`无带流生成器认不出这些物品：${unknown.join('、')}`);
  const first = calc.targets[0];
  const targets = calc.targets.map((t) => t.itemId);
  const icons = targets.slice(0, 5);
  // 外送量包括副产物和共用配方多出的那份，不含线内用掉的和外供的。
  const outgoing = {};
  for (const f of calc.flows) if (f.to === 'OUT' && f.from !== 'RAW') outgoing[f.itemId] = (outgoing[f.itemId] ?? 0) + f.rate;
  return {
    outgoing,
    targets,
    title: `${first.name}-${first.rate.toFixed(3)}/min`,
    icons: icons.concat(Array(5).fill(0)).slice(0, 5),
    recipe: { proliferator, subRecipes },
    config: {
      belt: Number(opt.belt),
      sorter: Number(opt.sorter),
      maxSorterNumOneBelt: 8,
      conveyorBeltStackLayer: 4,
      x_y_ratio: 2,
      compactLayout: false,
      upgradeConveyorBelt: false,
      onlyConveyorBeltMk3: Number(opt.belt) === 3,
      onlySorterMk3: Number(opt.sorter) >= 2013,
      maxLabLayers: Number(opt.labStack) || 15,
      selfSpray: false,
      generateTeslaTower: true,
      teslaTowerInterval: 10,
      teslaTowerLineInterval: 1,
      onlyConveyorBeltMk3Downgrade: false,
    },
    desc: calc.targets.map((t) => `${t.name}-${t.rate.toFixed(3)} /min`).join('\n'),
    layout: { 1: 10, 2: 20, 3: 30, 4: 40 }[icons.length] ?? 51,
  };
}

const EPS = 1e-9;
// DSQ 的 addSorters 从 slotMaxIndex 倒着排，对撞机跳过西侧三个口。
const SLOTS = { [CATEGORY.smelter]: 5, [CATEGORY.assembling]: 6, [CATEGORY.plant]: 7, [CATEGORY.refinery]: 6, [CATEGORY.collider]: 6, [CATEGORY.lab]: 9 };

export function beltError(rate) {
  if (rate <= BELT_SPEED[2] + EPS) throw new Error('传送带不够快，换高速传送带');
  if (rate <= BELT_SPEED[3] + EPS) throw new Error('传送带不够快，换极速传送带');
  throw new Error('增产剂超过一条极速传送带的运量，降低产量或提高出站叠层');
}

export function sorterError(sorter) {
  if (sorter === 2011) throw new Error('分拣器不够快，换高速分拣器');
  if (sorter === 2012) throw new Error('分拣器不够快，换极速分拣器');
  throw new Error('分拣器不够快，换集装分拣器');
}

/** 每种料先按去向分带，喷和不喷分开。生产和用料两头分别沿同一组带子分配，不靠补分拣器时临时找空槽。 */
export function fitBelts({ recipe, config }, { belt, sorter, station }) {
  if (!(belt < 3 || sorter < 2013)) return null;
  const spray = itemMap[recipe.proliferator];
  const rows = [];
  const supply = new Map();
  const perMachine = new Map();
  let sprayed = 0;
  const original = new Map(); // 旧图用三位小数的台数判升档，分带用未取整的量，免得上下游对不上
  let change = (belt < 3 && config.onlyConveyorBeltMk3) || (sorter < 2013 && config.onlySorterMk3);
  const record = (name, rate) => {
    original.set(name, (original.get(name) ?? 0) + rate);
    if (belt < 3 && original.get(name) > BELT_SPEED[1]) change = true;
  };
  for (const sub of recipe.subRecipes) {
    if (!sub.building) {
      // 外供的增产剂可能还做配方原料，DSQ 合起来判档位。
      for (const item of sub.output) record(item.name, item.rate);
      continue;
    }
    const { name, num, exact = num } = sub.building;
    const def = buildingMap[name];
    const max = def.category === CATEGORY.lab ? config.maxLabLayers : 1;
    const speed = sub.acceleratorMode === 1 ? 1 + spray.accelerate : 1;
    const extra = sub.acceleratorMode === 0 ? 1 + spray.extra_rate : speed;
    const flows = [];
    for (const side of ['output', 'input']) for (const item of sub[side]) {
      const rate = item.rate * def.productionSpeed;
      const mul = side === 'output' ? extra : speed;
      if (sorter < 2013 && rate * Math.min(max, num) * mul > buildingMap.sorterMk1.sortingSpeed) change = true;
      if (side === 'output') {
        record(item.name, rate * num * mul);
        perMachine.set(item.name, supply.has(item.name) ? 0 : rate * mul);
        supply.set(item.name, (supply.get(item.name) ?? 0) + rate * exact * mul);
      } else if (sub.acceleratorMode !== -1) sprayed += rate * exact * mul;
      flows.push({ name: item.name, side, rate: rate * mul });
    }
    rows.push({ sub, max, exact, flows, slots: SLOTS[def.category] });
  }
  if (!change) return null;

  const cap = BELT_SPEED[belt];
  const pile = Math.min(4, Math.max(1, Math.round(station?.pile ?? 1)));
  // 喷涂机共用一条供剂带，接站时由一个站口送出。
  const pro = sprayed && sprayed / SPRAY_LEVELS[spray.iconId - 1140].sprays;
  if (pro > cap * pile + EPS) beltError(pro / pile);
  // DSQ 看到研究站一根超过 6 个/秒会自行再加一根，分好的槽不能再拆。
  const arm = Math.min(SORTER_SPEED[sorter][1] / 60, buildingMap.sorterMk3.sortingSpeed);
  const lanes = new Map();
  const add = (name, amount, raw, coat, unit) => {
    const list = [];
    if (!lanes.has(name)) lanes.set(name, []);
    const capacity = cap * (raw ? pile : 1);
    // 分拣器不会按比例分货，带子尽量在两台机器之间断开。
    const whole = raw ? unit : perMachine.get(name);
    const limit = amount > capacity + EPS && whole && whole <= capacity ? Math.floor((capacity + EPS) / whole) * whole : capacity;
    for (let left = amount; left > EPS; left -= limit) {
      const lane = { raw, coat, rate: Math.min(limit, left), input: [], output: [] };
      lanes.get(name).push(lane);
      list.push(lane);
    }
    return { list, at: 0, used: 0 };
  };
  for (const { sub, exact, flows } of rows) for (const f of flows) {
    if (f.side !== 'input') continue;
    const need = f.rate * exact;
    const coat = sub.acceleratorMode !== -1;
    const raw = !supply.has(f.name);
    f.port = add(f.name, need, raw, coat, f.rate);
    if (!raw) supply.set(f.name, supply.get(f.name) - need);
  }
  for (const [name, surplus] of supply) add(name, surplus, false, false);

  const subRecipes = [];
  const outputs = new Map();
  for (const { sub, max, exact, flows, slots } of rows) {
    for (const f of flows) {
      // 同一种副产物可能从几种配方出来（质能储存和精炼都出氢），接着上一组用过的位置放。
      if (f.side !== 'output') continue;
      if (!outputs.has(f.name)) outputs.set(f.name, { list: lanes.get(f.name), at: 0, used: 0 });
      f.port = outputs.get(f.name);
    }
    // 每个槽给当前最缺运力的物品。能跑几台的量由最先搬不动的那种料决定，剩下的另开机器或另一叠研究站。
    for (let rest = exact; rest > EPS; ) {
      let limit = Math.min(rest, max);
      for (const f of flows) {
        f.ends = [];
        f.done = 0;
        f.next = f.port.at;
        f.room = f.port.list[f.next].rate - f.port.used;
        // 给不同配方的料分开做，避免一台机器的几个出货口互相抢料。
        if (f.side === 'output' && f.rate <= cap) limit = Math.min(limit, f.room / f.rate);
      }
      for (let i = 0; i < slots; i++) {
        const f = flows.reduce((a, b) => a.done <= b.done ? a : b);
        if (f.done >= limit - EPS) break;
        const lane = f.port.list[f.next];
        const amount = Math.min(arm, f.room, (limit - f.done) * f.rate);
        f.done += amount / f.rate;
        f.room -= amount;
        f.ends.push({ lane, done: f.done });
        if (f.room < EPS && f.done < limit - EPS) f.room = f.port.list[++f.next].rate;
      }
      const load = Math.min(limit, ...flows.map(f => f.done));
      if (load < EPS) sorterError(sorter);
      const num = Math.ceil(load - EPS);
      const part = { ...sub, building: { name: sub.building.name, num }, input: [], output: [] };
      for (const f of flows) {
        let start = 0;
        for (const { lane, done } of f.ends) {
          const end = Math.min(load, done);
          const rate = Math.min(arm, (end - start) * f.rate);
          part[f.side].push({ name: f.name, rate, lane });
          f.port.used += rate;
          if (f.port.used >= lane.rate - EPS) {
            f.port.at++;
            f.port.used = 0;
          }
          start = end;
          if (end >= load - EPS) break;
        }
      }
      subRecipes.push(part);
      rest -= load;
    }
  }
  return { subRecipes, lanes, pro };
}

/** 网页预告和出图共用。把分过的工厂台数、研究站叠数带回用电和信标。 */
export function beltlessPlan(calc, p) {
  const belt = Number(p.belt) || 3, sorter = Number(p.sorter) || 2014;
  const plan = dsqInput(calc, { belt, sorter, labStack: p.labstack });
  const fit = fitBelts(plan, { belt, sorter, station: p.station && { pile: p.pile } });
  if (!fit) return { plan, fit };
  for (const u of calc.units) {
    const parts = fit.subRecipes.filter(s => s.recipeID === u.recipeId);
    if (!parts.length) continue;
    u.count = parts.length;
    if (u.labs) {
      u.stacks = u.count;
      u.labs = parts.reduce((n, s) => n + s.building.num, 0);
      u.levels = parts.reduce((n, s) => Math.max(n, s.building.num), 0);
    }
  }
  return { plan, fit };
}
