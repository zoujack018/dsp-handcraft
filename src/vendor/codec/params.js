// 建筑参数（蓝图里每座建筑后面那串 int32）的编解码：每种建筑一张表，写明第几个数是什么、怎么换算。
// 改自 cying314/edit-dspblue-print 的 src/utils/paramParser（GPL-2.0，经 antian369/dsp-calc）。原来是 ParamParser、ParamOpt 几层类，
// 这里收成「字段（位置 + 换算）」和「表（长度 + 字段树）」两样；字段的先后、长度、没给值时写的数都照原来的，解出来的对象键的先后也一样
import { isBelt, isInserter, isAssembler, isLab, isTurret } from './items.js';

const getInt = (v, pos) => v.getInt32(pos * 4, true);
const setInt = (v, pos, x) => v.setInt32(pos * 4, x, true);
const same = (x) => x;

/** 一个数：pos 是第几个 int32（可以是函数：位置要看前面读到的数，战场分析基站用）；enc 对象值 → 原始值，dec 反过来 */
class Field {
  constructor(pos, enc = same, dec = same) {
    this.pos = pos;
    this.enc = enc;
    this.dec = dec;
  }
  at(v) {
    return typeof this.pos === 'function' ? this.pos(v) : this.pos;
  }
  write(v, x) {
    setInt(v, this.at(v), this.enc(x, v));
  }
  read(v) {
    return this.dec(getInt(v, this.at(v)), v);
  }
}
const int = (pos) => new Field(pos);
/** 开关：yes / no 两个原始值对 true / false，别的数原样 */
const bool = (pos, yes = 1, no = -1) =>
  new Field(
    pos,
    (x) => (x === true ? yes : x === false ? no : x),
    (x) => (x === yes ? true : x === no ? false : x),
  );
const conv = (pos, enc, dec) => new Field(pos, enc, dec);

// 字段树（对象、数组套字段）照键的先后写进、读出；值不是对象时下面各项都按没给值写
function writeTree(t, p, v) {
  if (t === null || typeof t !== 'object') return;
  if (t instanceof Field) return t.write(v, p);
  for (const k of Object.keys(t)) writeTree(t[k], p === null || typeof p !== 'object' ? null : p[k], v);
}
function readTree(t, v) {
  if (t === null || typeof t !== 'object') return t;
  if (t instanceof Field) return t.read(v);
  const out = Array.isArray(t) ? [] : {};
  for (const k of Object.keys(t)) out[k] = readTree(t[k], v);
  return out;
}

/** 定长的表：getLength 几个 int32、encode 写进 DataView、decode 读出对象 */
const table = (size, fields) => ({
  getLength: () => size,
  encode: (p, v) => writeTree(fields, p, v),
  decode: (v) => readTree(fields, v),
});

/** 不认识的建筑：参数原样放在 _defaultParams（Int32Array）里，长度照它 */
const rawParams = {
  getLength(p) {
    if (p._defaultParams instanceof Int32Array) return p._defaultParams.length;
    return p._defaultParams ? Object.keys(p._defaultParams).length : 0;
  },
  encode(p, v) {
    for (let i = 0; i < this.getLength(p); i++) setInt(v, i, p._defaultParams[i]);
  },
  decode(v) {
    const raw = new Int32Array(v.byteLength / 4);
    for (let i = 0; i < raw.length; i++) raw[i] = getInt(v, i);
    return { _defaultParams: raw };
  },
};

// 充电功率：MW ↔ 原始值
const energyEnc = (mw) => Math.round((mw * 50000) / 3);
const energyDec = (raw) => Math.round((raw / 5000) * 3) / 10;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/**
 * 物流站一类：kinds 物品格数（行星内 4、星际 5、大型采矿机 1），ports 带口数。
 * 物品格从第 0 个数起每格 6 个，带口从第 192 个起每个 4 个，整站的设置从第 320 个起；共 2048 个
 */
function stationParams(kinds, ports) {
  const storage = range(kinds, (i) => ({
    itemId: int(i * 6), // 物品 ID
    localRole: int(i * 6 + 1), // 本地：0 仓储、1 供应、2 需求
    remoteRole: int(i * 6 + 2), // 星际：同上
    max: int(i * 6 + 3), // 上限
    lockAmount: int(i * 6 + 4), // 锁定：0 不锁、1 满仓、2 半仓
  }));
  const slots = range(ports, (i) => ({
    dir: int(192 + i * 4), // 0 没接、1 输出、2 输入
    storageIdx: int(192 + i * 4 + 1), // 输出第几格（1 起，6 是翘曲器）
  }));
  const b = 320;
  return table(2048, {
    storage,
    slots,
    workEnergyPerTick: conv(b, energyEnc, energyDec), // 最大充电功率（MW）
    tripRangeOfDrones: conv(
      b + 1,
      (deg) => Math.round(Math.sin(((90 - deg) * Math.PI) / 180) * 100000000),
      (raw) => 90 - Math.round((Math.asin(raw / 100000000) * 180) / Math.PI),
    ), // 运输机最远路程（度）
    tripRangeOfShips: conv(b + 2, (ly) => ly * 24000, (raw) => raw / 24000), // 运输船最远路程（光年，10000 无限）
    includeOrbitCollector: bool(b + 3), // 去轨道采集器取货
    warpEnableDistance: conv(b + 4, (au) => au * 40000, (raw) => raw / 40000), // 曲速启用路程（AU）
    warperNecessary: bool(b + 5), // 翘曲器必备
    deliveryAmountOfDrones: int(b + 6), // 运输机起送量（%）
    deliveryAmountOfShips: int(b + 7), // 运输船起送量（%）
    pilerCount: int(b + 8), // 输出集装：0 照科技上限、1~4
    miningSpeed: int(b + 9), // 开采速度（大型采矿机）
    droneAutoReplenish: bool(b + 10, 1, 0), // 自动补充运输机
    shipAutoReplenish: bool(b + 11, 1, 0), // 自动补充运输船
  });
}

/** 储物仓：bans 限制自动放入的格数，storageType 0 不过滤、9 有过滤，filters 每格过滤的物品 */
const storageParams = (cells) => table(110, { bans: int(0), storageType: int(1), filters: range(cells, (i) => int(10 + i)) });

// 战场分析基站：过滤器那 60 格只在 storageType 为 9 时占位置，后面的设置跟着挪
const battleBase = (() => {
  const CELLS = 60;
  const filtered = (v) => getInt(v, 1) === 9;
  const after = (k) => (v) => 10 + (filtered(v) ? CELLS : 0) + k;
  return table(110, {
    bans: int(0),
    storageType: int(1),
    filters: range(CELLS, (i) => conv(10 + i, same, (x, v) => (filtered(v) ? x : 0))),
    workEnergyPerTick: conv(after(0), energyEnc, energyDec),
    autoPickEnabled: bool(after(1), 1, 0),
    autoReplenishFleet: bool(after(2), 1, 0),
    moduleEnabled: bool(after(3), 1, 0), // 战斗无人机
    autoReconstruct: bool(after(4), 1, 0),
    droneEnabled: bool(after(5), 1, 0), // 建设无人机
    dronesPriority: int(after(6)), // 0 优先修理、1 均衡、2 优先建造
    fighters: range(12, (i) => int(after(7 + i))), // 战斗无人机编队
  });
})();

const splitter = table(6, { priority: range(4, (i) => bool(i, 1, 0)) }); // 四个口是不是优先
const lab = table(2, { researchMode: int(0), acceleratorMode: int(1) }); // 研究模式 0 未选、1 合成矩阵、2 科研；增产 0 额外产出、1 加速
const assembler = table(1, { acceleratorMode: int(0) });
const belt = table(2, { iconId: int(0), count: int(1) }); // 带子上的图标标签和数
const inserter = table(1, { length: int(0) }); // 分拣器长度 1~3
const tank = table(2, { output: bool(0), input: bool(1) });
const ejector = table(2, { orbitId: int(0), tenfoldSpeed: bool(1, 1, 0) });
const receiver = table(1, { productId: int(0) }); // 射线接收站：0 发电、1208 光子生成
const exchanger = table(1, { mode: int(0) }); // 能量枢纽：-1 放电、0 待机、1 充电
const silo = table(1, { tenfoldSpeed: bool(0, 1, 0) });
// 全息信标的备注逐字带颜色，原数组要完整保留。旧调用方直接改数组，两种写法指向同一格。
const marker = {
  ...rawParams,
  decode(v) {
    const { _defaultParams } = rawParams.decode(v);
    return {
      _defaultParams,
      get color() { return this._defaultParams[0]; },
      set color(value) { this._defaultParams[0] = value; },
      get digitalSignalId() { return this._defaultParams[6]; },
      set digitalSignalId(value) { this._defaultParams[6] = value; },
    };
  },
  encode(p, v) {
    rawParams.encode(p, v);
    // 经过 structuredClone 后访问器变成普通字段。
    if (p.color != null) setInt(v, 0, p.color);
    if (p.digitalSignalId != null) setInt(v, 6, p.digitalSignalId);
  },
};
// 流速监测器（BuildingParameters，见 game-rules 第 44 条）
const monitor = table(128, {
  targetBeltId: int(0),
  offset: int(1),
  targetCargoAmount: int(2), // 一个周期的目标个数 × 10
  periodTicksCount: int(3), // 监测周期（帧）
  passOperator: int(4), // 0 等于、1 不等于、2 大于等于、3 大于、4 小于等于、5 小于
  passColorId: int(5),
  failColorId: int(6),
  cargoFilter: int(14),
  spawnItemOperator: int(20), // 0 不勾、1 生成、2 消耗
  systemWarningMode: int(10),
  systemWarningIconId: int(17),
  alarmMode: int(12),
  tone: int(7),
  falloffRadius: [conv(18, (m) => m * 10, (raw) => raw / 10), conv(19, (m) => m * 10, (raw) => raw / 10)],
  repeat: bool(11, 1, 0),
  pitch: int(9),
  volume: int(8),
  length: conv(13, (s) => s * 10000, (raw) => raw / 10000),
  digitalSignalId: int(21), // IP，0 不联动
});
const dispenser = table(128, {
  playerMode: int(0), // 机甲：1 回收、2 供应和回收、3 供应
  storageMode: int(1), // 配送器之间：0 不勾、1 供应、2 需求
  workEnergyPerTick: conv(2, energyEnc, energyDec),
  courierAutoReplenish: bool(3, 1, 0),
});
// 炮台：攻击设置是 4 档优先级（地面、低空、高空、太空，各 0~3）各占 2 位
const turret = table(128, {
  group: int(1),
  vsSettings: conv(
    2,
    (p) => (p ? (p[0] << 0) + (p[1] << 2) + (p[2] << 4) + (p[3] << 6) : 0),
    (raw) => [raw & 3, (raw >> 2) & 3, (raw >> 4) & 3, (raw >> 6) & 3],
  ),
  phasePos: conv(3, (s) => s * 60, (raw) => raw / 60), // 干扰塔相位偏移（秒）
});

const BY_ID = new Map([
  [2103, stationParams(4, 12)], // 行星内物流运输站
  [2104, stationParams(5, 12)], // 星际物流运输站
  [2316, stationParams(1, 9)], // 大型采矿机
  [2101, storageParams(30)],
  [2102, storageParams(60)],
  [3009, battleBase],
  [2020, splitter],
  [2106, tank],
  [2311, ejector],
  [2208, receiver],
  [2209, exchanger],
  [2312, silo],
  [2030, monitor],
  [2401, marker],
  [2107, dispenser],
]);

/** 这种建筑的参数怎么编解码：{ getLength(p), encode(p, DataView), decode(DataView) } */
export function getParamParser(itemId) {
  if (isBelt(itemId)) return belt;
  if (isInserter(itemId)) return inserter;
  if (isAssembler(itemId)) return assembler;
  if (isLab(itemId)) return lab;
  if (isTurret(itemId)) return turret;
  return BY_ID.get(itemId) ?? rawParams;
}

/**
 * 老写法（DSQ 的 Scripts/blueprint.js 自带的编码，parser.js 的 toOldStr 用）：带子、分拣器、工厂、研究站同上；
 * 物流站只写物品格前四项、带口、整站前九项，船距、曲速距离取整，取轨道采集器、翘曲器必备没给时写 -1。
 * 无带蓝图一直是这么编的，换成上面的写法蓝图码会变（物流站模板里带着锁定数量、自动补充这些）
 */
function oldStation(kinds) {
  return {
    getLength: () => 2048,
    encode(p, v) {
      const b = 320;
      setInt(v, b, energyEnc(p.workEnergyPerTick));
      setInt(v, b + 1, Math.round(Math.sin(((90 - p.tripRangeOfDrones) * Math.PI) / 180) * 100000000));
      setInt(v, b + 2, Math.round(p.tripRangeOfShips * 24000));
      setInt(v, b + 3, p.includeOrbitCollector ? 1 : -1);
      setInt(v, b + 4, Math.round(p.warpEnableDistance * 40000));
      setInt(v, b + 5, p.warperNecessary ? 1 : -1);
      setInt(v, b + 6, p.deliveryAmountOfDrones);
      setInt(v, b + 7, p.deliveryAmountOfShips);
      setInt(v, b + 8, p.pilerCount);
      for (let i = 0; i < kinds; i++) {
        const s = p.storage[i];
        setInt(v, i * 6, s.itemId);
        setInt(v, i * 6 + 1, s.localRole);
        setInt(v, i * 6 + 2, s.remoteRole);
        setInt(v, i * 6 + 3, s.max);
      }
      for (let i = 0; i < 12; i++) {
        setInt(v, 192 + i * 4, p.slots[i].dir);
        setInt(v, 192 + i * 4 + 1, p.slots[i].storageIdx);
      }
    },
  };
}
const OLD_STATIONS = new Map([
  [2103, oldStation(4)],
  [2104, oldStation(5)],
]);
/** 老写法的参数编码；只认无带蓝图里会出现、带参数的建筑，别的抛错 */
export function getOldParamParser(itemId) {
  if (isBelt(itemId)) return belt;
  if (isInserter(itemId) && itemId !== 2014) return inserter;
  if (isAssembler(itemId)) return assembler;
  if (isLab(itemId)) return lab;
  const p = OLD_STATIONS.get(itemId);
  if (!p) throw new Error(`老写法不编这种建筑的参数：${itemId}`);
  return p;
}
