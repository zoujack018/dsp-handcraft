// 蓝图字符串 ↔ 对象。字符串：BLUEPRINT:0,排法,图标×5,0,时间,游戏版本,名字,说明"base64(gzip(建筑数据))"校验码（md5.js）。
// 改自 cying314/edit-dspblue-print 的 src/utils/parser.js（GPL-2.0，经 antian369/dsp-calc），它又照 huww98/dsp_blueprint_editor 的 parser.ts 写；
// 建筑数据的三种格式、全息信标的文字照游戏 0.10.35 的 BlueprintBuilding.Import / Export
import * as pako from 'pako';
import { digest } from './md5.js';
import { getParamParser, getOldParamParser } from './params.js';
import { ITEM_NAMES } from './items.js';

/** 按顺序读写 DataView（小端） */
class Cursor {
  constructor(view) {
    this.view = view;
    this.pos = 0;
  }
  /** 往后切一段 length 字节的 DataView（参数、文字用） */
  getView(length) {
    const r = new DataView(this.view.buffer, this.view.byteOffset + this.pos, length);
    this.pos += length;
    return r;
  }
  getUint8() { const v = this.view.getUint8(this.pos); this.pos += 1; return v; }
  getInt8() { const v = this.view.getInt8(this.pos); this.pos += 1; return v; }
  getInt16() { const v = this.view.getInt16(this.pos, true); this.pos += 2; return v; }
  getInt32() { const v = this.view.getInt32(this.pos, true); this.pos += 4; return v; }
  getFloat32() { const v = this.view.getFloat32(this.pos, true); this.pos += 4; return v; }
  setUint8(x) { this.view.setUint8(this.pos, x); this.pos += 1; }
  setInt8(x) { this.view.setInt8(this.pos, x); this.pos += 1; }
  setInt16(x) { this.view.setInt16(this.pos, x, true); this.pos += 2; }
  setInt32(x) { this.view.setInt32(this.pos, x, true); this.pos += 4; }
  setFloat32(x) { this.view.setFloat32(this.pos, x, true); this.pos += 4; }
}

/** 一个字符一个字节（base64 解出来的二进制串、校验的那段头） */
function bytesOf(s) {
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}
function stringOf(a) {
  let s = '';
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return s;
}
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).toUpperCase().padStart(2, '0'));
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => HEX[b]).join('');
const checksum = (text) => hex(digest(bytesOf(text).buffer));

function readArea(r) {
  return {
    index: r.getInt8(),
    parentIndex: r.getInt8(),
    tropicAnchor: r.getInt16(),
    areaSegments: r.getInt16(),
    anchorLocalOffset: { x: r.getInt16(), y: r.getInt16() },
    size: { x: r.getInt16(), y: r.getInt16() },
  };
}
function writeArea(w, a) {
  w.setInt8(a.index);
  w.setInt8(a.parentIndex);
  w.setInt16(a.tropicAnchor);
  w.setInt16(a.areaSegments);
  w.setInt16(a.anchorLocalOffset.x);
  w.setInt16(a.anchorLocalOffset.y);
  w.setInt16(a.size.x);
  w.setInt16(a.size.y);
}

const isBeltId = (id) => id > 2000 && id < 2010;
const isSorterId = (id) => id > 2010 && id < 2020;
// 坐标、朝向读出来留 4 位小数（float32 的尾数噪声去掉）。大多是整数，整数原样就是（-0 记成 0），不用写成字再读回来
const fix4 = (x) => (Number.isInteger(x) ? x || 0 : +x?.toFixed(4) || 0);

/** 两头之间的那几项（新老格式一样） */
function readLinks(r, b) {
  b.outputObjIdx = r.getInt32();
  b.inputObjIdx = r.getInt32();
  b.outputToSlot = r.getInt8();
  b.inputFromSlot = r.getInt8();
  b.outputFromSlot = r.getInt8();
  b.inputToSlot = r.getInt8();
  b.outputOffset = r.getInt8();
  b.inputOffset = r.getInt8();
  b.recipeId = r.getInt16();
  b.filterId = r.getInt16();
}
function writeLinks(w, b) {
  w.setInt32(b.outputObjIdx);
  w.setInt32(b.inputObjIdx);
  w.setInt8(b.outputToSlot);
  w.setInt8(b.inputFromSlot);
  w.setInt8(b.outputFromSlot);
  w.setInt8(b.inputToSlot);
  w.setInt8(b.outputOffset);
  w.setInt8(b.inputOffset);
  w.setInt16(b.recipeId);
  w.setInt16(b.filterId);
}

/**
 * 一座建筑。开头一个 int32：-101、-102 是新格式（游戏 0.10.31 起，只有分拣器写两头、带子多一个倾斜；-102 是 0.10.35 起参数后面跟文字），
 * -100 是 0.10.30 的格式（两头都写、多一个倾斜），别的数就是老格式的编号（两头都写、没有倾斜）
 */
function readBuilding(r, at) {
  const xyz = () => ({ x: fix4(r.getFloat32()), y: fix4(r.getFloat32()), z: fix4(r.getFloat32()) });
  const num = r.getInt32();
  const b = { parameters: null };
  if (num <= -101) {
    b.index = r.getInt32();
    at?.item.push(r.pos);
    b.itemId = r.getInt16();
    b.modelIndex = r.getInt16();
    b.areaIndex = r.getInt8();
    b.localOffset = [xyz()];
    b.yaw = [fix4(r.getFloat32())];
    if (isBeltId(b.itemId)) {
      b.tilt = r.getFloat32();
      b.pitch = 0;
      b.localOffset[1] = { ...b.localOffset[0] };
      b.yaw[1] = b.yaw[0];
      b.tilt2 = b.tilt;
      b.pitch2 = 0;
    } else if (isSorterId(b.itemId)) {
      b.tilt = r.getFloat32();
      b.pitch = r.getFloat32();
      b.localOffset[1] = xyz();
      b.yaw[1] = fix4(r.getFloat32());
      b.tilt2 = r.getFloat32();
      b.pitch2 = r.getFloat32();
    } else {
      b.tilt = 0;
      b.pitch = 0;
      b.localOffset[1] = { ...b.localOffset[0] };
      b.yaw[1] = b.yaw[0];
      b.tilt2 = 0;
      b.pitch2 = 0;
    }
  } else {
    // -100 和老格式：两头的坐标、朝向都写；-100 多一个倾斜。没写的俯仰角、第二头的倾斜记 0（同游戏），不然按新格式写分拣器时是 NaN
    b.index = num <= -100 ? r.getInt32() : num;
    b.areaIndex = r.getInt8();
    b.localOffset = [xyz(), xyz()];
    b.yaw = [fix4(r.getFloat32()), fix4(r.getFloat32())];
    b.tilt = num <= -100 ? r.getFloat32() : 0;
    b.tilt2 = 0;
    b.pitch = 0;
    b.pitch2 = 0;
    at?.item.push(r.pos);
    b.itemId = r.getInt16();
    b.modelIndex = r.getInt16();
  }
  at?.links.push(r.pos);
  readLinks(r, b);
  b.itemName = ITEM_NAMES.get(b.itemId) || `未知物品_${b.itemId}`;
  b.parameters = null;
  const length = r.getInt16();
  at?.params.push(r.pos);
  if (length > 0) b.parameters = getParamParser(b.itemId).decode(r.getView(length * 4));
  // -102：参数后面是文字（int32 字数，大于 0 时跟一个 C# 字符串）。全息信标的关键词、标签、名称、说明存在这里（见 src/codec/beacon.js）
  if (num <= -102 && r.getInt32() > 0) b.content = readString(r);
  return b;
}

/** C# BinaryWriter 的字符串：7 位变长的字节数 + UTF-8 */
function readString(r) {
  let n = 0;
  for (let shift = 0; ; shift += 7) {
    const c = r.getUint8();
    n |= (c & 127) << shift;
    if (!(c & 128)) break;
  }
  return new TextDecoder().decode(r.getView(n));
}
const utf8 = new TextEncoder();
function stringBytes(s) {
  const body = utf8.encode(s);
  const head = [];
  let n = body.length;
  do {
    head.push((n & 127) | (n > 127 ? 128 : 0));
    n >>>= 7;
  } while (n);
  return [head, body];
}
/** 带文字的建筑（全息信标）多写的字节数 */
function contentSize(b) {
  if (!b.content) return 0;
  const [head, body] = stringBytes(b.content);
  return 4 + head.length + body.length;
}

function writeXYZ(w, v) {
  w.setFloat32(v.x);
  w.setFloat32(v.y);
  w.setFloat32(v.z);
}
function writeParams(w, b, parserOf) {
  if (b.parameters === null) return w.setInt16(0);
  const parser = parserOf(b.itemId);
  const length = parser.getLength(b.parameters);
  w.setInt16(length);
  parser.encode(b.parameters, w.getView(length * 4));
}

/** 新格式（带文字的全息信标写 -102，别的写 -101，老版本游戏也能贴） */
function writeBuilding(w, b) {
  w.setInt32(b.content ? -102 : -101);
  w.setInt32(b.index);
  w.setInt16(b.itemId);
  w.setInt16(b.modelIndex);
  w.setInt8(b.areaIndex);
  writeXYZ(w, b.localOffset[0]);
  w.setFloat32(b.yaw[0]);
  if (isBeltId(b.itemId)) w.setFloat32(b.tilt);
  else if (isSorterId(b.itemId)) {
    w.setFloat32(b.tilt);
    w.setFloat32(b.pitch);
    writeXYZ(w, b.localOffset[1]);
    w.setFloat32(b.yaw[1]);
    w.setFloat32(b.tilt2);
    w.setFloat32(b.pitch2);
  }
  writeLinks(w, b);
  writeParams(w, b, getParamParser);
  if (b.content) {
    const [head, body] = stringBytes(b.content);
    w.setInt32(b.content.length); // 游戏写的是 string.Length（UTF-16 字数），读时只看大于 0
    for (const c of head) w.setUint8(c);
    const v = w.getView(body.length);
    new Uint8Array(v.buffer, v.byteOffset, v.byteLength).set(body);
  }
}
/** 老格式（DSQ 一直这么写，无带蓝图沿用）：开头就是编号，两头的坐标、朝向都写，没有倾斜；参数照老写法（params.js 的 getOldParamParser） */
function writeOldBuilding(w, b) {
  w.setInt32(b.index);
  w.setInt8(b.areaIndex);
  writeXYZ(w, b.localOffset[0]);
  writeXYZ(w, b.localOffset[1]);
  w.setFloat32(b.yaw[0]);
  w.setFloat32(b.yaw[1]);
  w.setInt16(b.itemId);
  w.setInt16(b.modelIndex);
  writeLinks(w, b);
  writeParams(w, b, getOldParamParser);
}

const START = 'BLUEPRINT:';
const TIME_BASE = new Date(0).setUTCFullYear(1);
/**
 * 蓝图头里的时间：游戏复制蓝图时写 DateTime.Now 的 Ticks（电脑本地的钟点、不带时区，BlueprintData），蓝图详情里的「创建时间」原样显示。
 * 所以写的时候按这台电脑的本地钟点（网页里就是玩家电脑的时间和时区），读的时候反过来。以前按世界标准时间写，中国玩家看到的早 8 小时
 */
const localTicks = (d) => (d.getTime() - d.getTimezoneOffset() * 60000 - TIME_BASE) * 10000;
const fromLocalTicks = (ticks) => {
  const wall = TIME_BASE + ticks / 10000;
  return new Date(wall + new Date(wall).getTimezoneOffset() * 60000);
};

/**
 * 解开蓝图字符串。raw：另外给解压后的建筑数据 raw（Uint8Array）和每座建筑几样东西在里面的字节位置 at（各一个数组，下标同 buildings）：
 * item 物品编号（int16，后面紧跟模型号），links 连线那段的开头（readLinks 的顺序，筛选物品在 +16），params 参数（第一个 int32）。
 * src/codec/retier.js 换设备等级、改参数时只改这几处的字节
 */
export function fromStr(str, { raw = false } = {}) {
  if (!str.startsWith(START)) throw Error('Invalid start');
  const p1 = str.indexOf('"', START.length);
  const cells = str.substring(START.length, p1).split(',');
  if (cells.length < 12) throw Error('Header too short');
  const header = {
    layout: parseInt(cells[1]),
    icons: cells.slice(2, 7).map((s) => parseInt(s)),
    time: fromLocalTicks(parseInt(cells[8])),
    gameVersion: cells[9],
    shortDesc: decodeURIComponent(cells[10]),
    desc: decodeURIComponent(cells[11]),
  };
  const p2 = str.length - 33;
  if (str[p2] !== '"') throw Error('Checksum not found');
  if (checksum(str.substring(0, p2)) !== str.substring(p2 + 1)) throw Error('Checksum mismatch');
  return readData(header, unzip(str, p1, p2), raw);
}
/** 压缩的那一段（p1、p2 是两头引号的位置）解开来的字节 */
const unzip = (str, p1, p2) => pako.ungzip(bytesOf(atob(str.substring(p1 + 1, p2))));

/** 解压后的整段建筑数据读成蓝图 */
function readData(header, decoded, raw) {
  const r = new Cursor(new DataView(decoded.buffer));
  const meta = {
    version: r.getInt32(),
    cursorOffset: { x: r.getInt32(), y: r.getInt32() },
    cursorTargetArea: r.getInt32(),
    dragBoxSize: { x: r.getInt32(), y: r.getInt32() },
    primaryAreaIdx: r.getInt32(),
  };
  const areas = [];
  for (let i = r.getUint8(); i > 0; i--) areas.push(readArea(r));
  const buildings = [];
  const at = raw ? { item: [], links: [], params: [] } : null;
  for (let i = r.getInt32(); i > 0; i--) buildings.push(readBuilding(r, at));
  return raw ? { header, ...meta, areas, buildings, raw: decoded, at } : { header, ...meta, areas, buildings };
}

/** 换掉蓝图字符串里压缩的建筑数据（bytes：解压后的整段），头（名字、说明、作者这些）一个字不动，校验码重算 */
export function withData(str, bytes) {
  const p1 = str.indexOf('"', START.length);
  const text = str.substring(0, p1 + 1) + btoa(stringOf(pako.gzip(bytes)));
  return `${text}"${checksum(text)}`;
}

/**
 * 拼字符串：头、压缩的建筑数据、校验码。write 写一座，size(b) 是这座在 81 字节以外多留的（新格式的文字）或少留的（老格式每座 61）。
 * 新格式每座照 81 字节留（分拣器以外写不满，末尾剩的零也一起压进去）：原来就这么留，改了蓝图码会变
 */
function encode(bp, size, write, paramsOf) {
  let text = `${START}0,${bp.header.layout},`;
  for (const i of bp.header.icons) text += `${i},`;
  text += `0,${localTicks(new Date(bp.header.time))},${bp.header.gameVersion},${encodeURIComponent(bp.header.shortDesc)},${encodeURIComponent(bp.header.desc)}"`;
  text += btoa(stringOf(pako.gzip(dataOf(bp, size, write, paramsOf))));
  return `${text}"${checksum(text)}`;
}

/** 蓝图字符串里压缩之前的那一段 */
function dataOf(bp, size, write, paramsOf) {
  // 字节数：头 28、区域个数 1、每个区域 14、建筑个数 4，每座 81 加 size、参数
  let bytes = 28 + 1 + 14 * bp.areas.length + 4 + 81 * bp.buildings.length;
  for (const b of bp.buildings) {
    bytes += size(b);
    if (b.parameters !== null) bytes += paramsOf(b.itemId).getLength(b.parameters) * 4;
  }
  const data = new Uint8Array(bytes);
  const w = new Cursor(new DataView(data.buffer));
  w.setInt32(bp.version);
  w.setInt32(bp.cursorOffset.x);
  w.setInt32(bp.cursorOffset.y);
  w.setInt32(bp.cursorTargetArea);
  w.setInt32(bp.dragBoxSize.x);
  w.setInt32(bp.dragBoxSize.y);
  w.setInt32(bp.primaryAreaIdx);
  w.setUint8(bp.areas.length);
  for (const a of bp.areas) writeArea(w, a);
  w.setInt32(bp.buildings.length);
  for (const b of bp.buildings) write(w, b);
  return data;
}

/** 同 fromStr(toStr(bp))，建筑数据照样写成字节再读回来（坐标的取舍一样），只省掉压缩、校验码这一来一回。头照原样 */
export const reread = (bp) => readData(bp.header, dataOf(bp, (b) => contentSize(b), writeBuilding, getParamParser), false);
/** 字符串（校验码也对）解开来的建筑数据和 bp 写成的字节是不是一样 */
export function holds(str, bp) {
  const p2 = str.length - 33;
  if (checksum(str.substring(0, p2)) !== str.substring(p2 + 1)) return false;
  const a = unzip(str, str.indexOf('"', START.length), p2);
  const b = dataOf(bp, (x) => contentSize(x), writeBuilding, getParamParser);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * 交给帮手线程的样子：{ header, bytes 没压缩的建筑数据 }，省掉压缩、校验码这一来一回。openBlueprint 解开来同 fromStr(toStr(bp))，头也一样：
 * 时间写成 Ticks 再读回来会差 1 毫秒（数太大，double 放不下），照走一趟
 */
export function pack(bp) {
  const { layout, icons, time, gameVersion, shortDesc, desc } = bp.header;
  return {
    header: { layout, icons: [...icons], time: fromLocalTicks(parseInt(localTicks(new Date(time)))), gameVersion, shortDesc, desc },
    bytes: dataOf(bp, (b) => contentSize(b), writeBuilding, getParamParser),
  };
}
/** 蓝图码、pack 给的都能解，每次解出来的都是新的对象 */
export function openBlueprint(x) {
  if (typeof x === 'string') return fromStr(x.trim());
  return readData({ ...x.header, icons: [...x.header.icons], time: new Date(x.header.time) }, x.bytes, false);
}

export const toStr = (bp) => encode(bp, (b) => contentSize(b), writeBuilding, getParamParser);
/** 老格式的蓝图码（DSQ 的写法，每座 61 字节、没有文字）：无带蓝图用，换成新格式蓝图码会变 */
export const toOldStr = (bp) => encode(bp, () => 61 - 81, writeOldBuilding, getOldParamParser);
