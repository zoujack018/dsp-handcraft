// 网页后台（web/src/worker.js）的一段：重氢的分馏塔阵列。
import { needsGroundLoop } from '../../../src/fractionate/tech.js';
import { ITEMS, SPRAY_LEVELS } from '../../../src/gamedata.js';
import { SPRAY as LAUNCH_SPRAY } from '../../../src/launch/specs.js';
import { fracWatts, COATER_IDLE_W, COATER_W, IDLE_W, PILER_IDLE_W, PILER_W, STATION_CHARGE_W, STATION_CHARGE_W_PLS, STATION_IDLE_W } from '../../../src/metrics/energy.js';
import { RESTACK_FULL_TECH } from '../../../src/rules/restack.js';
import { toStr } from '../../../src/vendor/codec/parser.js';
import { sprayOf } from '../line-tech.js';
import { arrayPorts, checkedArray } from './describe.js';
import { DEUTERIUM, launchOptions } from './launchers.js';
import { annealedEstimate, annealedFit, arrayModel, checkArray, coverFar, dropPower, fractionatorArray, restackArray } from './lazy.js';
import { arrayLimits, arrayReach, arrayZoneFor, pilerTechOf, zoneInfo } from './params.js';
import { energyTexts, isStation, stationCfg, withBeacon, withMonitors, withPrefs } from './station.js';

// 地面回路没有第二种排法。旧链接即使带着方案 2，也先按这套设备能放的排。
export const fractionOptions = (p) => needsGroundLoop(p) ? { ...launchOptions(p), piler: p.piler } : arrayLimits(p);
export function fractionEstimate(rate, p) {
  const spray = sprayOf(p).level;
  if (!needsGroundLoop(p) && p.fracengine === 'anneal') return annealedEstimate(rate, { spray, zone: arrayZoneFor(p) });
  const r = fractionatorArray(rate, { spray, ...fractionOptions(p) });
  if (pilerTechOf(p) >= RESTACK_FULL_TECH) restackArray(r);
  return r;
}

/** 分馏塔阵列：结果的字段和普通产线一样，页面照常画图、出检查和说明 */
export function fractionRun(rate, spray = 0, limits = {}, prefs = null, anneal = null, p = null) {
  const t0 = performance.now();
  // anneal：用退火排法（物流站在上、方形左右对称；不管宽、长、长宽比上限，说明里写一句；纬度带放不下就多贴几份）
  const r = anneal ? annealedFit(rate, { spray, ...anneal, zone: limits.zone }) : fractionatorArray(rate, { spray, ...limits });
  if (anneal && (limits.maxWidth != null || limits.maxHeight != null || limits.maxAspect != null)) r.notes.push('宽度、长度、长宽比上限对新排法不起作用（这一版只排成接近方形）。');
  if (r.plan.engine !== 'loop' && p?.power === '') dropPower(r);
  if (p && pilerTechOf(p) >= RESTACK_FULL_TECH) restackArray(r);
  if (r.power !== '') coverFar(r, limits.zone);
  const model = arrayModel(r);
  const B = r.buildings;
  const isBelt = (b) => b.itemId >= 2001 && b.itemId <= 2003;
  const belts = B.filter(isBelt);
  const ground = new Set(), belted = new Set(); // 地面上占了的格、里面是带的格
  const K = (x, y) => `${Math.round(x)},${Math.round(y)}`;
  for (const b of B) {
    const o = b.localOffset[0];
    const h = isStation(b) ? 3 : b.itemId === 2314 || b.itemId === 2212 ? 1 : 0;
    if (isBelt(b) && o.z > 0.25) continue;
    for (let dx = -h; dx <= h; dx++) for (let dy = -h; dy <= h; dy++) ground.add(K(o.x + dx, o.y + dy));
    if (isBelt(b)) belted.add(K(o.x, o.y));
  }
  const area = r.width * r.height;
  const st = B.find(isStation);
  const per = r.fracs * r.plan.perTower;
  // 两套参考图都自带翘曲器货格，先清空再套站设置。
  const warper = p?.warper === '0' && st?.parameters.storage.find((x) => x.itemId === 1210);
  if (warper) {
    Object.assign(warper, { itemId: 0, localRole: 0, remoteRole: 0, max: 0, lockAmount: 0 });
    r.str = toStr(r.bp);
  }
  const bare = withPrefs(r.str, prefs);
  const cfg = st ? stationCfg(bare) : null;
  const line = { targets: [{ id: DEUTERIUM, rate: r.plan.engine === 'loop' ? per : rate / (r.plan.copies || 1) }], inputs: [{ id: 1120, rate: per }], rows: [{ id: DEUTERIUM, rate: per, factory: 2314, count: r.fracs }], energy: fracEnergy(r, cfg) };
  const id = SPRAY_LEVELS[r.spray]?.item;
  if (id && model.items[id].rate) line.spray = { id, rate: model.items[id].rate };
  const { blueprint, energy, monitors } = withBeacon(bare, line, p);
  const check = checkedArray(checkArray, blueprint, bare, { zone: limits.zone, power: p?.power });
  const role = (n) => (n === 1 ? 'supply' : 'demand');
  const names = { 1120: '氢', 1121: '重氢', 1143: '增产剂 Mk.III', 1210: '空间翘曲器' };
  const storage = st?.parameters.storage;
  return {
    target: '重氢',
    rate: per,
    title: `重氢 ${+per.toFixed(2)}/分 · 分馏塔阵列`,
    ms: Math.round(performance.now() - t0),
    threads: 1,
    metrics: {
      width: r.width,
      height: r.height,
      area,
      belts: belts.length,
      sorters: 0,
      factories: r.fracs,
      airBelts: belts.filter((b) => b.localOffset[0].z > 0.25).length,
      lifted: 0,
      steep: 0,
      maxLevel: Math.max(0, ...belts.map((b) => Math.round(b.localOffset[0].z * 2))),
      roads: null,
      fill: 1,
      space: { space: ground.size / area, exBelt: (ground.size - belted.size) / area, factory: (r.fracs * 9) / area, rows: 1 },
      longestBelt: 0,
      sorterLengths: {},
      power: model.power ? { name: model.power.name, count: model.power.nodes.length, ext: '' } : null,
    },
    groups: [...new Set(model.rows.flatMap((row) => row.groups.map((g) => g.letter)))].sort().map((k) => ({ letter: k, item: '重氢', factory: '分馏塔', count: model.rows.reduce((n, row) => n + row.groups.filter((g) => g.letter === k).length, 0) })),
    byproducts: [],
    recipes: [{ item: '重氢', recipe: '重氢分馏（分馏塔阵列）' }],
    model: withMonitors(model, monitors),
    ports: st ? [] : arrayPorts(B, { id: 1120, rate: per }, r, { id: DEUTERIUM, rate: per }),
    stations: st ? [{
      x: Math.round(st.localOffset[0].x),
      y: Math.round(st.localOffset[0].y),
      items: storage.filter((s) => s.itemId).map((s) => ({ name: names[s.itemId] ?? ITEMS.get(s.itemId)?.name ?? String(s.itemId), role: role(s.localRole) })),
      ports: st.parameters.slots.map((sl, slot) => ({ slot, sl })).filter(({ sl }) => sl.dir).map(({ slot, sl }) => ({ slot, dir: sl.dir === 1 ? 'out' : 'in', item: ITEMS.get(storage[sl.storageIdx - 1]?.itemId)?.name ?? '' })),
    }] : [],
    penalties: [],
    feasible: true,
    validate: { ok: true, errors: [] },
    check: { ok: check.ok, errors: check.errors.slice(0, 12), warnings: check.warnings, advice: check.advice },
    blueprint,
    stationCfg: cfg,
    array: { notes: r.notes, plan: r.plan, fracs: r.fracs, legend: r.plan.engine === 'loop' ? '' : undefined },
    zone: zoneInfo(limits.zone),
    ...(p ? arrayReach(p, r) : {}),
    energy,
  };
}

/** 分馏塔阵列的用电（字段同 powerDemand）：分馏塔、自动集装机算工作，喷涂机算喷涂另加，物流站待机两边都算；电力感应塔、分流器、带子不耗电 */
export function fracEnergy(r, cfg) {
  const n = (id) => r.buildings.filter((b) => b.itemId === id).length;
  const fracs = n(2314);
  const pilers = n(2040) + n(2014); // 2014：反着放的集装分拣器，耗电和集装机一样
  const coaters = n(2313);
  const stations = n(2104) + n(2103);
  // 满进料缓冲时的上限（game-rules 第 81 条），叠层增加的功率也受喷涂影响。
  const pile = r.plan.pile ?? 4;
  const fw = fracWatts(pile);
  const stationIdle = stations * STATION_IDLE_W;
  const work = fracs * fw + pilers * PILER_W + stationIdle;
  const extra = Math.round(fracs * fw * (LAUNCH_SPRAY[r.spray].power - 1));
  const sprayExtra = coaters * COATER_W + extra;
  return energyTexts({
    total: work + sprayExtra,
    ...(pile > 1 || extra ? { fracWatts: fracs * fw + extra } : null),
    factories: fracs * fw,
    sorters: 0,
    addons: pilers * PILER_W + coaters * COATER_W,
    stationIdle,
    stations,
    stationCharge: n(2104) * STATION_CHARGE_W + n(2103) * STATION_CHARGE_W_PLS,
    byFactory: [{ name: '分馏塔', count: fracs, watts: fracs * fw }],
    idle: fracs * IDLE_W[2314] + pilers * PILER_IDLE_W + coaters * COATER_IDLE_W + stationIdle,
    work,
    sprayExtra,
  }, cfg);
}
