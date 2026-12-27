// 叠带各步共用的小东西
import { FOLD_WORK_UNIT as WORK_UNIT } from '../tuning-live.js';
import { freeZone, latZone, powerApart, STATION_CLEAR, stationEwX } from '../../gamedata.js';
import { POWER, powerReach } from '../../rules/power.js';

export const TOWER = 2201;
export const SUBSTATION = 2212;
export const COATER = 2313;
export const SPLITTER = 2020; // 四向分流器
export const PILER = 2040;
export { FOLD_NEARLY as NEARLY } from '../tuning-live.js';
const EQUATOR_EW = latZone('equator').ew;

/**
 * 这张图按什么条件叠：按哪一档纬度排的 key（equator / high；普通产线选赤道时不按区排，是 null）和供电 powerId（感应塔、配电站，没有是 null）。
 *   zone   独立检查按哪一档查，null 是不按区；只贴在一条带里的块（高纬度大图）给那条带
 *   ew     叠带自己挑位置时东西向一格按标准格的几倍算：不按区的照赤道那档最窄的，留点余地
 *   given  原图就摆着的东西按几倍算：不按区的是 1，照原图的标准
 *   power  { id, type, r 中心往外占几格, cover, link 覆盖和连接几格, stationX, stationY 离站中心这么多格以内不行, apart(dx, dy) 两座能不能这么近 }
 */
export function envOf(key, powerId, zone = key && freeZone(key)) {
  const { ew } = latZone(key ?? 'equator');
  return { key, zone, ew, given: key ? ew : 1, power: powerId ? powerOf(powerId, ew) : null };
}
function powerOf(id, ew) {
  const type = id === TOWER ? 'tesla' : 'substation';
  const { cover, link } = powerReach(type);
  const wide = POWER[type].size > 1;
  return {
    id, type, r: wide ? 1 : 0, cover, link,
    // 感应塔可以贴着站身，配电站的顶盘要让开站外一圈
    stationX: wide ? Math.max(STATION_CLEAR, stationEwX(ew)) + 1 : Math.ceil((3.183 + 0.239) / ew) - 1,
    stationY: wide ? STATION_CLEAR + 1 : 3,
    apart: (dx, dy) => powerApart(id, id, dx, dy, wide ? null : [ew, 1]),
  };
}
export const isBelt = (id) => id >= 2001 && id <= 2003;
export const isSorter = (id) => id >= 2011 && id <= 2014;
export const isStation = (id) => id === 2103 || id === 2104;

/** 朝向取整到 0、90、180、270 */
export const rightAngle = (b) => ((Math.round((b.yaw?.[0] ?? 0) / 90) * 90) % 360 + 360) % 360;

/** 工厂中心到最边上那列几格 */
export const halfWidth = (m) => (m.g.bodyWidth - 1) / 2;
export const leftOf = (m) => m.cx - halfWidth(m);
export const rightOf = (m) => m.cx + halfWidth(m);

/** 工厂和物流站中心东西向差这么多格以内，上下就得错开（熔炉、精炼厂、化工厂是赤道量好的数，别的按碰撞体推；别的纬度按格宽折） */
const STATION_X = { smelter: 4.9, refinery: 4.9, chemical: 7.9 };
export const machineStationX = (m) => {
  const x = STATION_X[m.g.kind];
  return x ? (x * EQUATOR_EW) / m.g.ew : (3.4 + Math.max(m.g.collider[0], m.g.bodyWidth) / 2) / m.g.ew;
};

/** 带种子的随机数，0～1 */
export const random = (s) => () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);

/**
 * 工作量账本，叠一次一本。什么时候停按做了多少活算，不看钟：同一张图、同一个种子，机器快慢、前面叠过什么都不影响结果。
 * 一次「活」折成多少，是在一台空着的 M 系列 Mac 上单线程量的，单位百万分之一毫秒。全是整数，先加后加一个样
 */
// Rust 的 Kit.used 在 rust/crates/fold/src/lib.rs 按相同权重计费，改一边会改变停止时机。
const COST = { pop: 100, find: 80000, seat: 16, plan: 80000 };
export class Meter {
  pops = 0; // 走线从堆里取了几次
  finds = 0; // 走了几条线
  seats = 0; // 给分拣器落列试了几步
  plans = 0; // 排了几次通道
  due = Infinity; // 调用方给了时间上限的，到这时（performance.now）就别再做底子
  get late() {
    return this.due < Infinity && performance.now() > this.due;
  }
  get used() {
    return this.pops * COST.pop + this.finds * COST.find + this.seats * COST.seat + this.plans * COST.plan;
  }
}
/** 保留旧入口。单张工作量上限还要乘 work 和面积系数，见 index.js 的 fold。 */
export { WORK_UNIT };
