// 网页后台（web/src/worker.js）的一段：消耗页的阵列出图。
import { relabelBlueprint } from '../../../src/codec/relabel.js';
import { ITEMS } from '../../../src/gamedata.js';
import { SPRAY as LAUNCH_SPRAY } from '../../../src/launch/specs.js';
import { COATER_IDLE_W, COATER_W, SORTER_IDLE_W, SORTER_W, STATION_CHARGE_W, STATION_CHARGE_W_PLS, STATION_IDLE_W } from '../../../src/metrics/energy.js';
import { arrayPorts, checkedArray } from './describe.js';
import { PHOTON, launchFeed, makeArray } from './launchers.js';
import { checkDishArray, checkRingArray, ringFlat } from './lazy.js';
import { arrayReach, bandOf, zoneFor, zoneInfo, zoneOf } from './params.js';
import { energyTexts, isStation, stationCfg, withBeacon, withMonitors, withPrefs } from './station.js';

export const launchOnly = (L) => `${L.name}选了${L.array}时，目标只能是它一种（${L.array}单独一张蓝图）。可以把别的目标另外生成。`;

/** 信标的名称写什么：炮塔写每分钟要多少弹药，别的按台数要的写几台；发电的和页面标题一样写平均多少 MW，自己填排 × 列的太阳能板不是一圈，写建筑名 */
const beaconTitle = (L, r, n) => {
  if (L.unit) return r.feedId ? { id: r.feedId, rate: r.feedPerMin, by: L.id } : { by: L.id, count: n };
  return { id: L.item, rate: r.avgMW ?? n * r.per, by: L.id, mw: !!L.mw, plain: L.id === 2205 && !!r.use };
};

/** 发射阵列：结果的字段和分馏塔阵列一样，页面照常画图、出检查和说明 */
export function launchRun(L, rate, p) {
  const t0 = performance.now();
  const prefs = p.stationPrefs;
  const r = makeArray(L, rate, p);
  const n = L.count(r);
  const itemName = ITEMS.get(L.item).name;
  // 全息信标同分馏塔阵列（左栏开关，默认有物流站就放）：名称写弹射器阵列（发射井阵列）和太阳帆（火箭），说明写原料、台数、增产剂、用电；独立检查查加了信标的那张
  // 新版按建筑数量命名。拆成多张时，图名和信标写这一张的实际数量。
  const byCount = p.energyByCount && (L.mw || L.id === 2208);
  const array = r.use && L.mw ? L.name + '阵列' : L.array;
  const countTitle = byCount ? `${array} ${n} 座` : null;
  // 略去旧的行星倍率，保留其余蓝图的燃料、分段粘贴等说明。
  const desc = L.id === 2203 || (L.id === 2205 && !r.section) ? `${countTitle} · ${r.width}×${r.height} 格。dspbp.com 生成` : undefined;
  const str = withPrefs(byCount ? relabelBlueprint(r.str, { shortDesc: countTitle, desc }) : r.str, prefs);
  const cfg = r.bp.buildings.some(isStation) ? stationCfg(str) : null;
  const peak = n * r.per;
  const feed = launchFeed(L, r);
  // 收光子的成品回站，有出货就亮绿（夜里、戴森球没建满时产量本来就低）。能量枢纽按用电放电，用得少空蓄电器就出得少，不是故障，不装监测器
  const target = L.id === 2208 ? { id: PHOTON, rate: peak, any: true } : null;
  // 太阳能环分段贴好几排的，排和排只隔一条缝，信标会挡着下一排，不放
  const ringRows = r.section && r.totalRows > 1;
  const { blueprint, energy, monitors } = withBeacon(str, { targets: [], launch: byCount ? { by: L.id, count: n, plain: L.id === 2205 && !!r.use } : beaconTitle(L, r, n), inputs: feed ? [feed] : [], rows: [{ id: L.item, rate: peak, factory: L.id, count: n, spray: r.spray ? r.sprayMode ?? 'speed' : null }], spray: r.spray ? { id: [0, 1141, 1142, 1143][r.spray], rate: r.proPerMin } : null, energy: launchEnergy(L, r, cfg) }, ringRows || r.ring ? { ...p, beacon: '0' } : p, { target });
  // 绕着纬线排的（r.ring）跨好几条纬度带，单区的检查、画示意图的都不认：检查有自己的一份，示意图给它摊平的
  const check = r.ring ? checkedArray(L.id === 2208 ? checkDishArray : checkRingArray, blueprint, str, {}) : checkedArray(L.check, blueprint, str, { narrow: r.narrow, zone: zoneFor(p), r });
  const model = withMonitors(L.model(r.ring ? ringFlat(r) : r), monitors);
  const B = r.bp.buildings;
  const belts = B.filter((b) => b.itemId >= 2001 && b.itemId <= 2003);
  const ground = new Set(), belted = new Set(); // 地面上占了的格、里面是带的格
  const K = (x, y) => `${Math.round(x)},${Math.round(y)}`;
  for (const b of B) {
    const o = b.localOffset[0];
    if (b.itemId >= 2001 && b.itemId <= 2003 && o.z > 0.25) continue;
    const h = { 2104: 3, 2103: 3, [L.id]: L.half, 2212: 1 }[b.itemId] ?? 0;
    // 单排太阳能板的图框只有一格高。框外伸出的机身不计入框内利用率。
    for (let dx = -h; dx <= h; dx++) for (let dy = -h; dy <= h; dy++) {
      const x = Math.round(o.x + dx), y = Math.round(o.y + dy);
      const size = r.ring ? r.bp.areas[b.areaIndex].size : { x: r.width, y: r.height };
      if (!(x >= 0 && x < size.x && y >= 0 && y < size.y)) continue;
      const cell = b.areaIndex ? `${b.areaIndex}:${K(x, y)}` : K(x, y);
      ground.add(cell);
      if (b.itemId >= 2001 && b.itemId <= 2003) belted.add(cell);
    }
  }
  const area = r.ring ? r.bp.areas.reduce((v, a) => v + a.size.x * a.size.y, 0) : r.width * r.height;
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const role = (k) => (k === 1 ? 'supply' : 'demand');
  const storage = st?.parameters.storage ?? [];
  const mw = r.use?.total ?? r.avgMW ?? peak;
  const mwTitle = mw < 1 ? +mw.toPrecision(3) : +mw.toFixed(r.use ? 1 : 2);
  return {
    target: L.name,
    rate: r.avgMW ?? peak,
    title: countTitle ?? (L.unit ? `${L.array} ${n} ${L.unit}` : L.mw ? `${array} ${mwTitle} MW` : `${itemName} ${+peak.toFixed(2)}/分 · ${L.array}`),
    ms: Math.round(performance.now() - t0),
    threads: 1,
    metrics: {
      width: r.width,
      height: r.height,
      area,
      belts: belts.length,
      sorters: L.sorters(r),
      factories: n,
      airBelts: belts.filter((b) => b.localOffset[0].z > 0.25).length,
      lifted: 0,
      steep: 0,
      maxLevel: r.spray ? 2 : 0,
      roads: null,
      fill: 1,
      space: { space: ground.size / area, exBelt: (ground.size - belted.size) / area, factory: (n * L.foot) / area, rows: 1 },
      longestBelt: belts.length,
      sorterLengths: {},
      power: r.power ? { name: r.power === 'substation' ? '卫星配电站' : '电力感应塔', count: r.power === 'substation' ? r.subs : r.towers, ext: '' } : null,
    },
    groups: [{ letter: 'A', item: itemName, factory: L.name, count: n }],
    byproducts: [],
    recipes: [{ item: L.name, recipe: L.array }],
    model,
    ports: st ? [] : arrayPorts(B, feed, r, L.engine === 'receiver' ? { id: PHOTON, rate: peak } : L.engine === 'exchanger' ? { id: 2206, rate: r.fullPerMin } : null),
    stations: st ? [{
      x: Math.round(st.localOffset[0].x),
      y: Math.round(st.localOffset[0].y),
      items: storage.filter((x) => x.itemId).map((x) => ({ name: ITEMS.get(x.itemId)?.name ?? String(x.itemId), role: role(x.localRole) })),
      ports: st.parameters.slots.map((sl, slot) => ({ slot, sl })).filter(({ sl }) => sl.dir).map(({ slot, sl }) => ({ slot, dir: sl.dir === 1 ? 'out' : 'in', item: ITEMS.get(storage[sl.storageIdx - 1]?.itemId)?.name ?? '' })),
    }] : [],
    penalties: [],
    feasible: true,
    validate: { ok: true, errors: [] },
    check: { ok: check.ok, errors: check.errors.slice(0, 12), warnings: [], advice: check.advice },
    blueprint,
    stationCfg: cfg,
    array: { ...(byCount ? { byCount: true } : {}), notes: r.notes, legend: r.legend, plan: { copies: r.copies, engine: L.engine }, fracs: n },
    // 「建设纬度」：检查栏写一句按哪片排（高纬度写能贴到几度）、贴的时候别转 90°（app.js 的 zoneNote）
    zone: r.ring ? { ...r.ring.zone, ring: true } : bandInfo(p) ?? zoneInfo(zoneOf(p) ?? 'equator'),
    ...arrayReach(p, r),
    energy,
    use: useOf(r, L),
  };
}
/** 全球的一条纬度带：写从几度到几度 */
const bandInfo = (p) => (bandOf(p) ? (({ name, from, to }) => ({ name, from, to }))(bandOf(p)) : null);
/** 没带 use 的阵列照台数算：每台多少 × 几台 */
const ARRAY_USE = { ejector: ['弹射', '帆/分'], silo: ['发射', '枚/分'], receiver: ['收光子', '个/分'], exchanger: ['放电', 'MW'], fuel: ['发电', 'MW'] };
const plainUse = (r, L) => (ARRAY_USE[L.engine] ? { label: ARRAY_USE[L.engine][0], unit: ARRAY_USE[L.engine][1], total: L.count(r) * r.per } : null);
/** 阵列有多大用（页面左栏右下角写 = 储电 54 GJ）；只传页面用得上的三样 */
export const useOf = (r, L) => (r?.use?.kind === 'ammo' ? { label: '弹药最多', unit: '个/分', total: r.use.perMin } : r?.use?.kind === 'power' ? { label: '开火用电', unit: 'MW', total: r.use.mw } : r?.use && typeof r.use.total === 'number' && r.use.label ? { label: r.use.label, unit: r.use.unit, total: r.use.total } : r?.wind && typeof r.mw === 'number' ? { label: '发电', unit: 'MW', total: r.mw } : plainUse(r, L)); // 风电阵列没带 use，照它的 MW
/** 发射阵列的用电（字段同 powerDemand）：弹射器（发射井；射线接收站出光子不耗电）、分拣器算工作，喷过的料让它多耗的电算喷涂另加，物流站待机两边都算 */
export function launchEnergy(L, r, cfg) {
  const n = L.count(r);
  const ew = L.workMW * 1e6;
  const stations = r.station ? 1 : 0; // 太阳能环没有物流站
  const stationIdle = stations * STATION_IDLE_W;
  const coaters = r.bp.buildings.filter((b) => b.itemId === 2313).length;
  const arms = r.bp.buildings.filter((b) => b.itemId in SORTER_W);
  const sorters = arms.reduce((sum, b) => sum + SORTER_W[b.itemId], 0);
  const work = n * ew + sorters + stationIdle;
  // 弹药喷涂改变每件的可用次数，不增加炮本身的功率。
  const sprayExtra = (L.engine === 'turret' ? 0 : n * ew * (LAUNCH_SPRAY[r.spray].power - 1)) + coaters * COATER_W;
  return energyTexts({
    total: work + sprayExtra,
    factories: n * ew,
    sorters,
    addons: coaters * COATER_W,
    stationIdle,
    stations,
    stationCharge: !stations ? 0 : r.station === 'pls' ? STATION_CHARGE_W_PLS : STATION_CHARGE_W,
    byFactory: [{ name: L.name, count: n, watts: n * ew }],
    idle: n * L.idleMW * 1e6 + arms.reduce((sum, b) => sum + SORTER_IDLE_W[b.itemId], 0) + coaters * COATER_IDLE_W + stationIdle,
    work,
    sprayExtra,
  }, cfg);
}
