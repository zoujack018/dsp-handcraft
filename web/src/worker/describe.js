// 网页后台（web/src/worker.js）的一段：出蓝图、独立检查，整理成页面要的结果。
import { beltCount } from '../../../src/emit/belt-label.js';
import { relabelBlueprint } from '../../../src/codec/relabel.js';
import { emitBlueprint } from '../../../src/emit/blueprint.js';
import { checkAreas, checkBlueprint } from '../../../src/emit/check.js';
import { economyParts } from '../../../src/emit/economy.js';
import { MOST_ROWS, equatorEW, tooTall } from '../../../src/emit/tall.js';
import { BELT_IDS, ITEMS, baseItem, crossBands, freeZone, recipeChoices } from '../../../src/gamedata.js';
import { productOf } from '../product.js';
import { blueprintSize, blueprintText } from '../../../src/metrics/space.js';
import { TRIM, askedRate, chainTiles, labRates, roundPorts } from '../../../src/model/layout.js';
import { takeCarveCheck } from '../../../src/plan/carve.js';
import { joined } from '../../../src/plan/exact.js';
import { LOOSE } from '../../../src/plan/gather.js';
import { beltStats } from '../../../src/plan/reroute.js';
import { DEFAULTS as ROUTE_DEFAULTS } from '../../../src/plan/route.js';
import { fasterSorter } from '../../../src/plan/sorter-advice.js';
import { validate } from '../../../src/plan/validate.js';
import { fromStr, toStr } from '../../../src/vendor/codec/parser.js';
import { lineOfCalc } from '../beacon.js';
import { economyOf } from '../line-tech.js';
import { groupItem, groupLabels, renderModel } from '../model.js';
import { askedCalc, extraOf } from './goals.js';
import { earlyGame, edgePortsOf, shareWarpers, zoneInfo } from './params.js';
import { energyOf, sharedWarperInfo, stationCfg, unlit, watchOf, withBeacon, withMonitors } from './station.js';

/** 这种成品多排了几倍：p.spare（见 judge.js 的 moreFor），p.only 只有那几种多排 */
export const spareOf = (p, itemId) => (p.spare > 1 && (!p.only || p.only.includes(itemId)) ? p.spare : 1);

// 补排以后，按带尾在蓝图里的先后把不等高研究站的几路一起折回目标，免得逐口取整多一个或少一个。
function scaleLabs(calc, p, ports) {
  for (const u of calc.units ?? []) {
    if (!u.labs || u.labs % u.count === 0 || spareOf(p, u.itemId) === 1) continue;
    const list = ports.filter((x) => x.itemId === u.itemId);
    if (list.length > 1) roundPorts(list, calc.targets.reduce((n, t) => n + (t.itemId === u.itemId ? t.rate : 0), 0));
  }
}

/** 按多排的量（p.spare，见 yieldGuard）出的蓝图：成品带尾的标签改回玩家要的数，原料的照备料写 */
export function askedLabels(str, calc, p) {
  if (!(p.spare > 1)) return str;
  const bp = fromStr(str);
  const isBelt = (b) => b?.itemId >= 2001 && b.itemId <= 2003;
  const byIndex = new Map(bp.buildings.map((b) => [b.index, b]));
  const goals = new Set(calc.targets.map((t) => t.itemId));
  // 同名副产物编码后图标相同。从副产配方的放货臂顺带走，集装机的下游记在出口带上。
  const side = new Set();
  for (const x of calc.byproducts) if (goals.has(x.itemId)) {
    const recipe = calc.units.find((u) => u.id === x.from)?.recipeId;
    const after = new Map(bp.buildings.filter((b) => isBelt(b) && b.inputObjIdx >= 0).map((b) => [b.inputObjIdx, b]));
    for (const s of bp.buildings) if (s.filterId === x.itemId && byIndex.get(s.inputObjIdx)?.recipeId === recipe) {
      let b = byIndex.get(s.outputObjIdx);
      while (isBelt(b) && !side.has(b)) {
        side.add(b);
        const next = byIndex.get(b.outputObjIdx);
        b = next?.itemId === 2040 ? after.get(next.index) : next;
      }
    }
  }
  const ports = [];
  for (const b of bp.buildings) if (isBelt(b) && goals.has(b.parameters?.iconId) && !side.has(b) && !isBelt(byIndex.get(b.outputObjIdx))) {
    const itemId = b.parameters.iconId;
    ports.push({ b, itemId, rate: b.parameters.count / spareOf(p, itemId) });
  }
  scaleLabs(calc, p, ports);
  for (const x of ports) x.b.parameters.count = x.count ?? beltCount(x.rate);
  return toStr(bp);
}

/** 原料入口与成品出口，告诉玩家从哪接。按多排的量排的（成品写要的数，副产物照实际出的写，同带尾的标签） */
export function portsOf(graph, L, calc, p0) {
  const goals = new Set(calc.targets.map((t) => t.itemId));
  const rates = labRates(L, graph);
  if (p0.spare > 1 && rates.size) {
    const outs = [];
    for (const [leg, rate] of rates) {
      const { itemId, kind } = L.legs[leg];
      if (kind === 'out' && goals.has(itemId)) outs.push({ leg, itemId, rate: rate / spareOf(p0, itemId) });
    }
    scaleLabs(calc, p0, outs);
    for (const x of outs) rates.set(x.leg, x.count ?? x.rate);
  }
  return L.ports.map((p) => {
    const left = p.x < L.width / 2;
    const at = p.y + (L.origin?.y ?? 0); // 「第几行」按蓝图里的坐标说，外沿加地后要平移
    return {
      kind: p.kind,
      item: graph.items.get(p.itemId)?.name ?? ITEMS.get(p.itemId)?.name ?? String(p.itemId),
      rate: rates.get(p.leg) ?? (p.kind === 'out' && goals.has(baseItem(p.itemId)) ? p.rate / spareOf(p0, baseItem(p.itemId)) : p.kind === 'in' && L.legs[p.leg] ? askedRate(L, graph, p.leg, rates) : p.rate),
      // 竖排的蓝图整张顺时针转了 90°：原来的左边成了上边、右边成了下边，第几行成了第几列
      side: L.rotated ? (left ? '上' : '下') : left ? '左' : '右',
      unit: L.rotated ? '列' : '行',
      x: p.x,
      y: at,
    };
  });
}
/** 布局坐标（含外沿平移）→ 蓝图坐标：竖排时整张顺时针转了 90° */
const toBlueprint = (L, x, y) => (L.rotated ? { x: y, y: L.width - 1 - x } : { x, y });
/** describePlan 的结果上记着它从哪张排法来。用 Symbol：展开（{ ...d }）跟着走，发给页面时不带 */
export const FROM = Symbol('from');

/** 实际放了几台工厂：研究站顶上少放的几座不算（plan/exact.js） */
export const factoriesIn = (plan) => plan.layout.factories - plan.graph.groups.reduce((n, g) => n + (g[TRIM] ?? 0), 0);

/** 预检通过且没有自定义站设置时，建筑数据原样保留，只补最终蓝图头和校验码。 */
export function planBlueprint(plan, calc, p, checked, onBlueprint) {
  const text = blueprintText({ ...plan.layout, factories: factoriesIn(plan) }, calc.label);
  const icons = calc.targets.map((t) => t.itemId);
  if (checked) {
    const end = checked.str.indexOf('"');
    const head = checked.str.slice(0, end).split(',');
    // 简头第 2..6 项都是 0，照 emitBlueprint 的顺序填前五个目标。
    for (let i = 0; i < Math.min(5, icons.length); i++) head[2 + i] = icons[i];
    const str = relabelBlueprint(head.join(',') + checked.str.slice(end), { shortDesc: text.title, desc: text.desc });
    return { ...checked, str };
  }
  const parts = lineParts(plan.layout, p, plan.graph);
  const { str, issues } = emitBlueprint(plan.graph, plan.layout, { belt: Number(p.belt), sorter: Number(p.sorter), parts, ...text, targetId: calc.targetId, icons, stationPrefs: p.stationPrefs, onBlueprint });
  return { str, issues, parts, check: checkPlanBlueprint(str, calc, p, plan.layout) };
}

/** 多出来的一直被拿走、几种成品会抢料的：要多少出多少，又不止一种成品 */
export const feeds = (p) => !!p.even && new Set((p.targets ?? [p]).map((t) => String(t.target))).size > 1;

// 开关只影响出图时的分拣器，旧方案没有这个字段，照低科技默认开。传送带不降档（src/emit/economy.js）。
export function lineParts(layout, p, graph) {
  const economy = economyOf(p);
  if (!economy && !p.autoSorter) return null;
  return economyParts(layout, Number(p.belt), Number(p.sorter), ROUTE_DEFAULTS.headroom, { economy, autoSorter: p.autoSorter, graph: feeds(p) ? graph : null });
}

export function carvedCheck(plan, calc, p, onBlueprint) {
  // 出图要逐根选档的（前期线、自动使用低一级分拣器），裁剪时验过的那份没选档，不能直接用
  if (p.carve !== true || p.autoSorter || economyOf(p)) return;
  return takeCarveCheck(plan.graph, plan.layout, {
    belt: Number(p.belt), sorter: Number(p.sorter), stationPrefs: p.stationPrefs,
    noTech: earlyGame(p), zone: calc.zone ? freeZone(calc.zone) : null, edgePorts: edgePortsOf(p), onBlueprint,
  });
}
export function checkPlanBlueprint(str, calc, p, L) {
  // 最低配置按没解锁超级磁场的存档查；按选的那档查，单区最高 161 行
  const shared = shareWarpers(p) ? { requireWarpers: true, missingWarpers: L.missingWarpers } : null;
  return checkBlueprint(str, { noTech: earlyGame(p), zone: calc.zone ? freeZone(calc.zone) : null, edgePorts: edgePortsOf(p), ...shared });
}

/** 跨 46.8° 线的图，线北的一格在图上比线南的宽几倍 */
export const crossWide = () => {
  const { south, north } = crossBands(['mid', 'high']);
  return south.cells / north.cells;
};
/** 两区的图给页面画的建筑表：线北的列按实际宽度拉宽，两区才对得上 */
export function stretched(blueprint) {
  const wide = crossWide();
  return inspectBlueprint(blueprint, false).buildings.map((b) => (b.area ? { ...b, at: b.at.map(([x, y, z]) => [x * wide, y, z]) } : b));
}
/**
 * 看一张蓝图（无带蓝图，handoff.js 的 beltless）：解开、独立检查，给页面画图要的那点东西；不排、不改蓝图。
 * buildings 每个建筑：编号、物品、两头坐标 [x, y, z]、朝向、下游 out / 上游 in（建筑编号，没有是 -1）、配方号、出得最多的那样产物（等离子精炼画精炼油）、
 * 分拣器筛的物品、带子上的标签物品
 */
export function inspectBlueprint(str, checkWith = null) {
  const bp = fromStr(str.trim());
  // checkWith：{ text, zone } 独立检查查这一张、按这一档纬度查（无带蓝图：画图照没平移的，查照写上区域大小、平移过的）；
  // { text, zones } 跨线蓝图按区查（checkAreas，每个区按自己那条带）；false 不查（跨线图：planCross 查过了），check 为 null
  const check = checkWith === false ? null : !checkWith ? checkBlueprint(str) : checkWith.zones ? checkAreas(checkWith.text, checkWith.zones) : checkBlueprint(checkWith.text, checkWith.zone ? { zone: checkWith.zone } : {});
  // 跨线蓝图：区里的坐标从区的左下角算，画图时往北的区往上摞（加上南边各区的高）
  const lift = [];
  for (const a of bp.areas) lift[a.index] = a.parentIndex < 0 ? 0 : lift[a.parentIndex] + a.anchorLocalOffset.y;
  const buildings = bp.buildings.map((b) => ({
    index: b.index,
    itemId: b.itemId,
    at: b.localOffset.map((o) => [o.x, o.y + (lift[b.areaIndex ?? 0] ?? 0), o.z]),
    yaw: b.yaw?.[0] ?? 0,
    out: b.outputObjIdx,
    in: b.inputObjIdx,
    product: productOf(b.recipeId),
    recipeId: b.recipeId,
    filter: b.filterId || 0,
    label: b.parameters?.iconId || 0,
    area: b.areaIndex ?? 0, // 第几区（跨线图：0 线南、1 线北）
  }));
  return { buildings, check: check && { ok: check.ok, errors: check.errors, warnings: check.warnings } };
}

/**
 * 陡坡的步数：相邻两节不在同一格、一格升降超过半层（要超级磁场，docs/game-rules.md 第 34、38 条）。
 * 带子和 beltStats（src/plan/reroute.js）一样：每条链的主链和劈开的那半、增产剂带、翘曲器带
 */
function steepSteps(L) {
  const runs = [];
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    runs.push(t.main, ...t.extra);
  }
  for (const pl of L.proLines || []) runs.push(pl.cells);
  for (const w of L.warperLinks || []) runs.push(w.cells);
  let n = 0;
  for (const t of runs)
    for (let k = 1; k < t.length; k++) {
      const [a, b] = [t[k - 1], t[k]];
      if ((a[0] !== b[0] || a[1] !== b[1]) && Math.abs((b[2] ?? 0) - (a[2] ?? 0)) > 0.5 + 1e-6) n++;
    }
  return n;
}

/**
 * 这张蓝图里每组工厂做了什么、从外面接了什么（游戏 ID、每分钟），量产计算器把它记成「已完成」，设备、配方照这张写（见 handoff.js）。
 * 一组做几样的（shared）台数只记在第一样，group 相同；研究站按台数（不按叠数）
 */
export function madeOf(planned, p = {}) {
  const calc = joined(planned);
  const over = p.spare > 1 && !p.only ? p.spare : 1; // 整条都多排了几倍
  const asked = p.spare > 1 && p.only ? askedCalc(p) : null; // 只多排了几种的，中间料说不清多排了几倍，照要的数重算
  const sum = (c, from, id) => c.flows.reduce((a, f) => (from(f) && f.itemId === id && !f.byproduct ? a + f.rate : a), 0);
  const rate = (u, id) => (asked ? sum(asked, (f) => f.from !== 'RAW', id) : sum(calc, (f) => f.from === u.id, id) / over);
  const rawOf = (r) => (asked?.raw.find((x) => x.itemId === r.itemId) ?? r).rate / over;
  const parts = calc.units
    .filter((u) => u.recipeId)
    .flatMap((u, group) => [u.itemId, ...(u.shared ?? [])].map((id, k) => ({ id, rate: rate(u, id), factory: u.factoryId, count: k ? 0 : (u.labs ?? u.count), recipe: u.recipeId, spray: u.spray?.mode ?? null, group })));
  const supplied = calc.raw.map((r) => ({ id: baseItem(r.itemId), rate: rawOf(r) }));
  return { parts, supplied };
}

/** 平铺和叠带都用最后交给玩家的出口核对余量。 */
export function planBeacon(calc, L, p, counts, cfg, str) {
  const buildings = calc.flows.some((f) => f.extra) ? fromStr(str).buildings : null;
  return lineOfCalc(joined(calc), energyOf(calc, L, p, counts, cfg), { layout: L, buildings, spare: p.spare });
}

export function surplusOf(line, calc) {
  const extra = line.byproducts.filter((b) => b.extra);
  const by = (calc?.byproducts ?? []).filter((b) => !extra.some((x) => x.id === b.itemId));
  return by.map((b) => ({ name: b.item, rate: b.rate, of: ITEMS.get(b.of).name })).concat(extra.map((b) => ({ name: ITEMS.get(b.id).name, rate: b.rate, extra: true })));
}

/** 规划结果 → 页面要的结果：出蓝图、独立检查、各种数字和说明。bare：不放信标、监测器（foldedResult） */
export function describePlan(plan, calc, p, effort, threadCount, checked, onBlueprint, bare = false) {
  const L = plan.layout;
  checked ??= carvedCheck(plan, calc, p, onBlueprint);
  const v = checked?.v ?? validate(plan.graph, L);
  const { str: planned, issues, check, parts } = planBlueprint(plan, calc, p, checked, onBlueprint);
  if (L[LOOSE] && L.feasible && (issues.length || !v.ok || !check.ok)) return describePlan({ ...plan, layout: L[LOOSE] }, calc, p, effort, threadCount, undefined, onBlueprint, bare); // 收口收出了毛病：用没收的
  const str = askedLabels(planned, calc, p);
  const labels = groupLabels(plan.graph.groups); // 图例的字母和图上一样（熔炉用小写字母）
  const noStation = !L.stations?.length; // 没站就没有站配置，省一次解码
  const bs = beltStats(L); // 带子量，和重走守门同一个口径（src/plan/reroute.js）
  const cfg = noStation ? [] : stationCfg(str);
  const line = planBeacon(calc, L, p, parts?.sorterCounts, cfg, str);
  const { blueprint, energy, monitors } = bare ? { blueprint: str, energy: line.energy } : withBeacon(str, line, p);
  const names = (map, fallback) => map?.size ? [...new Set(map.values())].sort().map((id) => ITEMS.get(id)?.name).join('、') : ITEMS.get(fallback)?.name;
  return {
    [FROM]: { plan, calc, effort, str: planned }, // 叠带用
    target: calc.target,
    rate: calc.rate,
    title: calc.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    ms: plan.ms,
    threads: threadCount,
    // 达没达标和页面上的「检查通过」同一个标准：可行、独立检查和出蓝图都没问题，再加利用率到这一档
    // tailed：小搜能用就停的（relay.tail），那时的 targetMet 只是说可以收手，达没达标另看利用率
    goal: { met: plan.targetMet !== false && !(plan.tailed && L.space.space < (plan.effectiveTargetSpace ?? effort.targetSpace)) && !!L.feasible && check.ok && !issues.length, space: L.space.space, target: plan.effectiveTargetSpace ?? effort.targetSpace, feasible: !!L.feasible, rounds: plan.searchRounds, stalled: !!plan.stalled },
    metrics: {
      ...blueprintSize(L), // 竖排时出出来的蓝图转了 90°，宽长对调
      orient: plan.orientTried?.length > 1 || plan.orient === 'v' ? { used: plan.orient, alt: plan.orientAlt ? { ...plan.orientAlt, ...(plan.orientAlt.rotated ? { width: plan.orientAlt.height, height: plan.orientAlt.width } : {}) } : null } : null,
      area: L.area,
      belts: L.belts,
      sorters: L.sorters,
      sorterCounts: parts?.sorterCounts ?? { [p.sorter]: L.sorters },
      factories: factoriesIn(plan),
      airBelts: L.airBelts,
      lifted: bs.lifts, // 原地竖直升降的节数（垂直传送带）
      steep: steepSteps(L), // 一格升一层的陡坡几步；这两样都要超级磁场
      noLift: !!L.noLift, // 按没解锁超级磁场出的图（earlyGame）：升降都是坡，页面不提垂直传送带
      maxLevel: bs.top,
      reroute: L.rerouteGuard ?? null, // 传送带重走的守门：试了几次、第几次换上、没换上的原因、用时（控制台的规划细节写一行）
      roads: L.roads,
      fill: L.fill,
      space: L.space,
      longestBelt: L.longestBelt,
      sorterLengths: L.sorterLengths,
      target: plan.effectiveTargetSpace ?? plan.targetSpace,
      searchRounds: plan.searchRounds,
      stationFallback: !!plan.stationFallback,
      // 出图的是哪个内核（p.core 写明的为准，不写按档位）；auto 换过的 coreSwitch 记着排版内核搜了几段、热启动没有（warm）
      core: plan.coreSwitch ? 'master' : (p.core || effort.core) === 'auto' ? 'typeset' : p.core || effort.core || 'master',
      coreSwitch: plan.coreSwitch ?? null,
      fresh: plan.fresh ?? null, // 卡住时换新种子从头再排过（src/plan/index.js 的 planFresh）：排了几次、挑的第几次、每次的利用率
      ...(L.laneRepair ? { laneRepair: L.laneRepair } : {}),
      splitFit: calc.splitFit ?? null, // 规划前给拆带凑不齐的组多放了几台（src/plan/splitfit.js），控制台的规划细节每项写一行
      power: L.power
        ? {
            name: L.power.name,
            count: L.power.nodes.length,
            ext: Object.entries(L.power.extend).filter(([, v]) => v).map(([k, v]) => `${{ left: '左', right: '右', bottom: '下', top: '上' }[k]} ${v} 格`).join('、'),
          }
        : null,
    },
    groups: plan.graph.groups.map((g) => ({ letter: labels.get(g.id) ?? g.letter, item: groupItem(g).item, factory: g.factory, count: g.count, levels: g.levels ?? 1 })),
    // 按哪片纬度排的（左栏「纬度」；页面检查栏写一句：别转 90°）
    zone: zoneInfo(calc.zone),
    byproducts: surplusOf(line, calc),
    made: madeOf(calc, p),
    recipes: calc.units.filter((u) => recipeChoices(u.itemId)[0]?.id !== u.recipeId).map((u) => ({ item: u.item, recipe: u.recipe })),
    addons: {
      spray: calc.spray ? { name: calc.spray.name, rate: line.spray.rate, units: calc.units.filter((u) => u.spray).map((u) => `${u.item}（${u.spray.mode === 'extra' ? `增产 +${Math.round((u.spray.outMul - 1) * 1000) / 10}%` : `加速 +${Math.round((u.spray.speedMul - 1) * 100)}%`}）`) } : null,
      coaters: L.coaters?.length ?? 0,
      pilers: L.pilers?.length ?? 0,
      notes: [...(L.addonNotes ?? []), ...(L.warperNotes ?? [])],
      warper: shareWarpers(p) && cfg.length > 1 ? sharedWarperInfo(cfg, L.warperNotes)
        : (L.stations || []).some((st) => st.items.some((it) => it.role === 'warper'))
        ? { n: L.stations.filter((st) => st.items.some((it) => it.role === 'warper')).length, of: L.stations.length }
        : null,
      lines: (L.proLines || []).filter((pl) => !pl.fan).map((pl) => (pl.station ? `物流站 ${pl.station.k + 1} 的 ${pl.station.slot} 号口` : `边缘第 ${pl.edge[1] + (L.origin?.y ?? 0)} ${L.rotated ? '列' : '行'}的入口`)),
    },
    model: withMonitors(renderModel(plan.graph, L, parts), monitors),
    watch: watchOf(monitors),
    ...unlit(str, line, p, monitors),
    ports: portsOf(plan.graph, L, calc, p),
    stations: (L.stations || []).map((st) => ({
      ...toBlueprint(L, st.x + (L.origin?.x ?? 0), st.y + (L.origin?.y ?? 0)),
      items: st.items.map((it) => ({ name: ITEMS.get(it.itemId)?.name ?? plan.graph.items.get(it.itemId)?.name ?? String(it.itemId), role: it.role })),
      ports: st.ports.map((p) => ({ slot: p.slot, dir: p.dir, item: plan.graph.items.get(p.itemId)?.name ?? ITEMS.get(p.itemId)?.name ?? String(p.itemId) })),
    })),
    ...(L.sorterAdvice ? { sorterAdvice: { ...L.sorterAdvice, tier: fasterSorter(L.sorterAdvice.current, calc.sorterHint?.tier) } } : {}),
    ...(calc.sorterFit ? { sorterFit: calc.sorterFit } : {}),
    ...extraOf(calc, p),
    penalties: L.penalties.filter((x) => x.kind !== 'fill' && x.kind !== 'long').map((x) => ({ kind: x.kind, msg: x.msg, ...(x.bids?.length ? { bids: [...new Set(x.bids)] } : null), ...(x.item != null ? { item: baseItem(x.item) } : null), ...(x.leg != null ? { leg: x.leg } : null), ...(x.ch != null ? { ch: x.ch } : null) })).concat((L.power?.warnings || []).map((msg) => ({ kind: 'power', msg }))), // 土地利用率在「检查」里单独说；带长先不考虑
    feasible: L.feasible,
    validate: { ok: v.ok, errors: v.errors.slice(0, 10) },
    check: { ok: check.ok && !issues.length, errors: [...issues, ...check.errors].slice(0, 12), warnings: check.warnings },
    blueprint,
    stationCfg: cfg,
    parts: { belt: names(parts?.belts, BELT_IDS[Number(p.belt)] ?? 2003), sorter: names(parts?.arms, Number(p.sorter)) }, // 工厂小窗写传送带、分拣器是哪一级
    energy,
  };
}

// 参考图不能擅自改布局或挪信标。只在替代设置下确实通过独检时，才提示玩家切换。
export function checkedArray(validate, blueprint, bare, opts) {
  const rows = fromStr(blueprint).dragBoxSize.y;
  // 伸出 23.4° 的照真伸到的那行查，别信排图时说的格宽
  if (opts.zone?.key === 'equator' && opts.narrow) opts = { ...opts, narrow: Math.min(opts.narrow, equatorEW(rows)) };
  const check = validate(blueprint, opts);
  if (rows > MOST_ROWS) {
    check.ok = false;
    check.errors.unshift(tooTall(rows));
  }
  if (!check.ok) {
    const noBeacon = bare !== blueprint;
    const low = opts.zone?.key === 'high' && { ...opts, zone: freeZone('equator') };
    if (noBeacon && validate(bare, opts).ok) check.advice = '关掉全息信标再生成。';
    else if (low && validate(blueprint, low).ok) check.advice = '建设纬度选赤道。';
    else if (low && noBeacon && validate(bare, low).ok) check.advice = '建设纬度选赤道。关掉全息信标再生成。';
  }
  return check;
}
// 阵列的接带位置看图标。每张分别写够这一张满负荷的供料量；几条燃料带的（火电厂，lanePerMin 按带头的先后）写各自那条的。
export function arrayPorts(B, feed, r, output = null) {
  const ports = [];
  let lane = 0;
  for (const b of B) {
    const id = b.parameters?.iconId;
    if (!id || b.itemId < 2001 || b.itemId > 2003) continue;
    const out = output?.id === id;
    const rate = out ? output.rate : id === feed?.id ? r.lanePerMin?.[lane++] ?? feed.rate : r.proPerMin;
    ports.push({ kind: out ? 'out' : 'in', item: ITEMS.get(id).name, rate });
  }
  return ports;
}
