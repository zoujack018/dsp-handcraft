// 网页后台（web/src/worker.js）的一段：物流站设置、全息信标、流速监测器写进蓝图，算用电。
import { addBeaconTo, replaceBeaconLine, writeBeacon } from '../../../src/codec/beacon.js';
import { addMonitorsTo } from '../../../src/codec/monitor.js';
import { crossPower, crossSeam, externalPorts } from '../../../src/emit/check.js';
import { checkMonitors, monitorScale } from '../../../src/emit/monitor.js';
import { MONITOR_W, SORTER_W, beaconWatts, fmtWatts, generatorsFor, powerDemand, powerText, stationChargeW } from '../../../src/metrics/energy.js';
import { stationSettings } from '../../../src/rules/station.js';
import { fromStr, toStr } from '../../../src/vendor/codec/parser.js';
import { beaconCharge, beaconWords, monitorGoal, partsOf } from '../beacon.js';
import { drawMonitorIP, validIP } from '../monitor-ip.js';
import { zoneFor } from './params.js';
import { hub } from './state.js';

/**
 * 蓝图里各座物流站的设置（页面点站看简介、在简介里改）：存储格（物品、本地 / 星际 0 仓储 1 供应 2 需求、上限）、
 * 12 个站口（dir 1 出站 2 进站、接第几格）、出货叠几层；顺序和图上 T1、T2… 一样（出蓝图时按 layout.stations 的顺序放）
 */
export const isStation = (b) => b.itemId === 2104 || b.itemId === 2103;
export function stationCfg(str) {
  try {
    return fromStr(str).buildings.filter(isStation).map((b) => ({
      type: b.itemId,
      storage: b.parameters.storage.map((x) => ({ itemId: x.itemId, localRole: x.localRole, remoteRole: x.remoteRole, max: x.max })),
      slots: b.parameters.slots.map((x) => ({ dir: x.dir, storageIdx: x.storageIdx })),
      pilerCount: b.parameters.pilerCount,
      set: stationSettings(b.parameters, b.itemId), // 整站设置：充能功率、路程、起送量…
    }));
  } catch {
    return [];
  }
}
/** 按出图的站口数共享翘曲器的站，跨线图两块一起数。接收翘曲器的入口不指向货格。 */
export function sharedWarperInfo(cfg, notes = []) {
  const linked = cfg.filter((st) => st.slots.some((sl) => sl.dir === 2 && sl.storageIdx === 0)).length;
  return { n: cfg.filter((st) => st.storage.some((x) => x.itemId === 1210)).length, of: cfg.length, linked, notes };
}
/** 分馏阵列自带的站（照原图，不经 emitBlueprint）：翘曲器格、增产剂格也按存过的设置改 */
export function withPrefs(str, prefs) {
  if (!prefs?.warper && !prefs?.spray && !prefs?.station) return str;
  const bp = fromStr(str);
  for (const st of bp.buildings.filter(isStation))
    for (const x of Object.assign(st.parameters, stationSettings(prefs.station, st.itemId)).storage) {
      const k = x.itemId === 1210 ? 'warper' : [1141, 1142, 1143].includes(x.itemId) && (x.localRole === 2 || x.remoteRole === 2) ? 'spray' : null;
      if (k && prefs[k]) {
        Object.assign(x, prefs[k]);
        // 只用星际需求的存档切到行星内站，增产剂改由本地送来。
        if (st.itemId === 2103 && k === 'spray' && x.remoteRole === 2) x.localRole = 2;
      }
    }
  return toStr(bp);
}

/** edits：{ 第几座站: { 物品 ID: { localRole, remoteRole, max } } }（无带蓝图面板里改过的格子） */
export function withEdits(str, edits) {
  if (!edits || !Object.keys(edits).length) return str;
  const bp = fromStr(str);
  bp.buildings.filter(isStation).forEach((st, k) => {
    for (const x of st.parameters.storage) if (x.itemId && edits[k]?.[x.itemId]) Object.assign(x, edits[k][x.itemId]);
  });
  return toStr(bp);
}
/** 在简介里改了第 k 座站的存储格（storage[i] 为空的那格不动）、整站设置（set，整张图的站都改）：改这张蓝图里的参数，重出字符串 */
export function patchStation({ str, k, storage = [], set = null }) {
  const bp = fromStr(str);
  const all = bp.buildings.filter(isStation);
  const st = all[k];
  if (!st) throw new Error('找不到这座物流站');
  const chargeLine = () => beaconCharge(fmtWatts(all.reduce((w, b) => w + stationChargeW(b.itemId, b.parameters), 0)), hub.beaconPack);
  const prev = set?.workEnergyPerTick != null ? chargeLine() : null;
  if (set) for (const b of all) Object.assign(b.parameters, stationSettings(set, b.itemId));
  if (prev) replaceBeaconLine(bp, prev, chargeLine());
  storage.forEach((x, i) => {
    if (!x || !st.parameters.storage[i]?.itemId) return;
    Object.assign(st.parameters.storage[i], { localRole: x.localRole, remoteRole: x.remoteRole, max: x.max });
  });
  const out = toStr(bp);
  const cfg = stationCfg(out);
  return { blueprint: out, stationCfg: cfg, ...(set?.workEnergyPerTick != null ? { charge: stationCharge(cfg) } : null) };
}

/** 结果里带着的「不放流速监测器的那份」：照这张图自己的试跑，怎么设灯都会闪的才用（flow.js 的 lampOf） */
export const UNLIT = Symbol('unlit');
/** 结果的 ms 里，有多少是看稳不稳、为了稳再排的（judge.js）。只给后台自己看，不发给页面 */
export const CALM_TIME = Symbol('calmTime');
/** 结果上记着它多不稳（flow.js 的 shakyOf，0 是稳），「继续优化」不换成明显更晃的。没看过的没有。只给后台自己看 */
export const SHAKY = Symbol('shaky');
export const unlit = (str, line, p, monitors) => (monitors?.length === 1 ? { [UNLIT]: () => withBeacon(str, line, p, { target: null }) } : null);

// 模型画的是平移、旋转前的坐标。一塔一物可能复用上次的模型，不能改它的设备数组。
export function withMonitors(model, monitors) {
  if (!monitors?.length) return model;
  const devices = monitors.map((monitor) => {
    const { x, y, z } = monitor.localOffset[0];
    return {
      kind: 'monitor', z: Math.round(z * 2) / 2,
      x: (model.rotated ? model.width - 1 - y : x) - (model.origin?.x ?? 0),
      y: (model.rotated ? x : y) - (model.origin?.y ?? 0),
    };
  });
  return { ...model, devices: [...(model.devices ?? []), ...devices] };
}

/** 流速监测器的检测线：成品每分钟到几个亮绿灯。跨线图两块各一台，加起来。没放的是 null。结果里带着，页面不画 */
export const watchOf = (monitors) => (monitors?.length ? Math.round(monitors.reduce((n, { parameters: q }) => n + (q.targetCargoAmount * 360) / q.periodTicksCount, 0) * 10) / 10 : null);

// 页面已抽好号。直接调用后台的旧入口也只在开新图时抽一次，继续优化沿用这个 p。
export function withMonitorIP(p) {
  if (p.beacon === '0' || validIP(p.monitorIP)) return p;
  return { ...p, monitorIP: drawMonitorIP() };
}
/** 排好的图换一个联动编号：信标和流速监测器一起换。没放监测器的信标不联动（0），不动 */
export function withIP(str, ip) {
  if (!str || !validIP(ip)) return str;
  const bp = fromStr(str);
  for (const { itemId, parameters: q } of bp.buildings) {
    if (itemId === 2030) q.digitalSignalId = ip;
    else if (itemId === 2401 && q._defaultParams[6] > 0) q._defaultParams[6] = ip;
  }
  return toStr(bp);
}

/** 流速监测器换统计时长（span，帧）和检测线（line，每分钟几个），图里只有一台的才用。返回 { blueprint, watch } */
export function withLamp(str, { span, line }) {
  const bp = fromStr(str), lamps = bp.buildings.filter((b) => b.itemId === 2030);
  for (const { parameters: q } of lamps) Object.assign(q, { periodTicksCount: span, targetCargoAmount: Math.round((line * span) / 360) });
  return { blueprint: toStr(bp), watch: watchOf(lamps) };
}

/**
 * 不接站的图从哪几节带子接到图外、各朝哪边（给信标让路）。接站的没有。
 * 朝外是带子离开口的反方向；口那一格原地升降的跳过，只有一格的认不出，不管
 */
function mouthsOut(bp) {
  const B = bp.buildings;
  const cell = (b) => [Math.round(b.localOffset[0].x), Math.round(b.localOffset[0].y)];
  const ports = externalPorts(B);
  const out = [];
  for (const { b, isIn, own } of ports) {
    const [x, y] = cell(b);
    const stays = (c) => c && cell(c)[0] === x && cell(c)[1] === y;
    let next = own;
    for (let n = 0; stays(next) && n < 100; n++) next = isIn ? B[next.outputObjIdx] : ports.into.get(next.index);
    if (next && !stays(next)) out.push({ x, y, dx: Math.sign(x - cell(next)[0]), dy: Math.sign(y - cell(next)[1]) });
  }
  return out;
}

/** 左栏的全息信标同时管两件。开着就一定放信标，接不接站都一样（12/26 用户）；不能完整监测时仍保留信标。 */
export function withBeacon(str, line, p, { towerUnits, mouths = null, shares = null, near = 'open', within = false, zones = [zoneFor(p)], target = line.targets.length === 1 ? line.targets[0] : null, tried = [] } = {}) {
  const plain = { blueprint: str, energy: line.energy };
  if (p.beacon === '0') return plain;
  try {
    const bp = fromStr(str.trim());
    const ports = bp.buildings.some(isStation) ? [] : mouthsOut(bp);
    const cross = bp.areas.length > 1;
    const inside = cross || line.rows?.[0]?.factory === 2314;
    let beacon;
    let at;
    for (const area of bp.areas) {
      if (tried.includes(area.index)) continue;
      at = area.index;
      const scale = monitorScale(bp, area.index, zones[area.index]);
      beacon = (within && addBeaconTo(bp, {}, { near, areaIndex: area.index, ...scale, inside: true })) || addBeaconTo(bp, {}, { near, areaIndex: area.index, ...scale, inside, ports });
      if (beacon) break;
    }
    if (!beacon) return plain;
    const ip = p.monitorIP;
    const goal = monitorGoal(line, target);
    const monitors = addMonitorsTo(bp, goal, ip, zones, towerUnits, shares, mouths);
    if (monitors.length) beacon.parameters._defaultParams[6] = ip;
    const extra = beaconWatts(beacon) + monitors.length * MONITOR_W;
    const e = line.energy;
    const energy = energyTexts({ ...e, total: e.total + extra, work: e.work + extra, idle: e.idle + extra, addons: e.addons + extra });
    writeBeacon(beacon, beaconWords({ ...line, energy, ...partsOf(bp), beltless: near === 'belt' }, hub.beaconPack));
    const blueprint = toStr(bp);
    // 普通线和跨线图在挑选时已经查过主体，这里只复查最后加入的设备。
    if (monitors.length) {
      // 一塔一物的多路都在一区；跨线图两块各做各的，两区各一台，按各自那一区的格宽查
      const errors = [];
      const placed = fromStr(blueprint);
      for (const area of new Set(monitors.map((m) => m.areaIndex ?? 0))) checkMonitors(placed, (m) => errors.push(m), monitorScale(bp, area, zones[area]), area);
      if (errors.length) return withBeacon(str, line, p, { near, zones, target: null, tried });
    }
    if (cross && (!crossSeam(blueprint).ok || crossPower(blueprint).uncovered.length)) {
      // 另一片纬度的建筑可能越过接缝。先撤监测器，只放信标还不行就换到另一块。
      return withBeacon(str, line, p, { near, zones, target: null, tried: monitors.length ? tried : [...tried, at] });
    }
    return { blueprint, energy, monitors };
  } catch (e) {
    console.warn('[dsp-handcraft] 全息信标没加上：', e);
    return plain;
  }
}

/** 用电：数值和要显示的文字都在后台算好（页面不引游戏数据） */
export function energyOf(calc, L, p, sorterCounts, cfg) {
  const e = energyTexts(powerDemand(calc, L, { sorter: Number(p.sorter), sorterCounts }), cfg);
  return { ...e, detail: `${e.byFactory.map((f) => `${f.name} ${f.count} 台 ${fmtWatts(f.watts)}`).join('、')}${e.stations ? `；物流站充电另算，最多 ${e.stationChargeText}` : ''}` };
}
/** 按蓝图逐站合计，含多座、混合站型和套用过的整站设置。充电一直单列，不加进生产用电。 */
function stationCharge(cfg) {
  const stationCharge = cfg.reduce((n, st) => n + stationChargeW(st.type, st.set), 0);
  return { stationCharge, stationChargeText: fmtWatts(stationCharge) };
}
/**
 * 用电卡片、标题栏的文字：待机、工作、喷涂另加（没喷为 null）、最大（满负荷总数）、物流站充电最多多少；
 * gens：最大用电按额定功率折成几台火力发电厂 / 微型聚变发电站 / 人造恒星（两位小数）
 */
export function energyTexts(e, cfg) {
  if (cfg?.length) e = { ...e, stations: cfg.length, ...stationCharge(cfg) };
  return {
    ...e,
    text: powerText(e),
    totalText: fmtWatts(e.total),
    idleText: fmtWatts(e.idle),
    workText: fmtWatts(e.work),
    sprayText: e.sprayExtra > 0 ? fmtWatts(e.sprayExtra) : null,
    maxText: fmtWatts(e.total),
    stationChargeText: e.stationChargeText ?? fmtWatts(e.stationCharge),
    gens: generatorsFor(e.total).map((g) => ({ name: g.name, n: Math.round(g.n * 100) / 100, unit: g.name === '人造恒星' ? '座' : '台' })),
  };
}

/** 无带蓝图的用电（字段同 powerDemand）：工厂照产线算（同排有带的，台数和蓝图里的一样），分拣器、喷涂机、自动集装机、物流站照蓝图里数的 */
export function flatEnergy(calc, buildings, cfg) {
  const of = (keep) => buildings.filter((b) => keep(b.itemId));
  const stations = of((id) => id === 2104 || id === 2103);
  const parts = { sorters: of((id) => id in SORTER_W).length, coaters: of((id) => id === 2313), pilers: of((id) => id === 2040), stations };
  // 跨线图可以混用分拣器。按拼好以后的实际型号算，含两区。
  const sorterCounts = {};
  for (const { itemId } of buildings) if (itemId in SORTER_W) sorterCounts[itemId] = (sorterCounts[itemId] ?? 0) + 1;
  return energyTexts(powerDemand(calc, parts, { sorterCounts }), cfg);
}
