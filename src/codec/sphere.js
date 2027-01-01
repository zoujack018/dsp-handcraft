// 戴森球蓝图字符串 → 对象。字符串：DYBP:0,时间,游戏版本,种类,最高纬度"base64(gzip(数据))"校验码（和工厂蓝图同一种 md5.js）。
// 字段顺序照游戏 0.10.35 的 DysonBlueprintData.Import / ImportOld，每层照 DysonSphereLayer、DysonNode、DysonFrame、DysonShell 的 ImportFromBlueprint。
// 只读不写：预览器复制的是原样
import * as pako from 'pako';
import { digest } from '../vendor/codec/md5.js';

export const HEAD = 'DYBP:';
export const isSphere = (text) => text.startsWith(HEAD);
/** 种类（EDysonBlueprintType） */
export const KIND = { layer: 1, layers: 2, swarm: 3, sphere: 4 };
const SWARM_ORBITS = 20;
const LAST_OLD = [0, 9, 24, 11286]; // 这一版和更早的，轨道和开头少几个字段

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');
const newer = (v) => {
  const a = v.split('.').map(Number);
  for (let i = 0; i < 4; i++) if ((a[i] || 0) !== LAST_OLD[i]) return (a[i] || 0) > LAST_OLD[i];
  return false;
};

function reader(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const i32 = () => { p += 4; return v.getInt32(p - 4, true); };
  const f32 = () => { p += 4; return v.getFloat32(p - 4, true); };
  const u8 = () => v.getUint8(p++);
  const many = (n, size, one) => { // 数目不对的（坏蓝图）先拦下，不去开几亿个格子
    if (n < 0 || n * size > v.byteLength - p) throw new Error('Bad count');
    return Array.from({ length: n }, one);
  };
  return { i32, f32, u8, many, bool: () => u8() !== 0, rgba: () => [u8(), u8(), u8(), u8()] };
}

/** 一池节点（框架、壳）：下标就是编号，删掉的是空位；后面跟着空位编号的回收表 */
function pool(r, one) {
  r.i32(); // 容量
  const cursor = r.i32(), recycled = r.i32(), all = [];
  for (let i = 1; i < cursor; i++) {
    const id = r.i32();
    if (!id) continue;
    const x = one(r);
    if (id !== i || x.id !== i) throw new Error('Bad id');
    all.push(x);
  }
  r.many(recycled, 4, r.i32);
  return all;
}
function node(r) {
  const v = r.i32(), id = r.i32();
  r.i32(); r.bool(); r.bool();
  const pos = [r.f32(), r.f32(), r.f32()], sp = r.i32();
  if (v >= 2) r.i32();
  r.i32();
  if (v >= 1) r.i32();
  r.i32();
  if (v >= 4) r.i32();
  return { id, pos, sp, color: v >= 5 ? r.rgba() : null };
}
function frame(r) {
  const v = r.i32(), id = r.i32();
  r.i32(); r.bool();
  const a = r.i32(), b = r.i32(), euler = r.bool();
  r.i32();
  return { id, a, b, euler, color: v >= 1 ? r.rgba() : null };
}
function shell(r) {
  const v = r.i32(), id = r.i32(), proto = r.i32();
  r.i32();
  const color = v >= 2 ? r.rgba() : null;
  return { id, proto, color, nodes: r.many(r.i32(), 4, r.i32) };
}
function layer(r) {
  const v = r.i32(), L = { nodes: pool(r, node), frames: pool(r, frame), shells: pool(r, shell), cells: null };
  if (v >= 1) {
    r.i32();
    if (r.bool()) L.cells = r.many(r.i32(), 4, r.rgba);
  }
  return L;
}
const orbit = (r, now) => {
  if (now) r.i32();
  return { id: r.i32(), radius: r.f32(), rot: [r.f32(), r.f32(), r.f32(), r.f32()], on: r.bool() };
};

/**
 * 解开一段戴森球蓝图。回 { version 游戏版本, kind 种类, latitude 最高到多少度, swarm 戴森云的 20 条轨道（没有是 null）, swarmColors 每条的 HSVA,
 *  layers: [{ id, radius 半径（单层蓝图没写，是 null）, rot 朝向（四元数）, nodes, frames, shells, cells }] }
 */
export function readSphere(text) {
  if (!isSphere(text)) throw new Error('Invalid start');
  const from = text.indexOf('"'), to = text.lastIndexOf('"');
  if (from < 0) throw new Error('Header too short');
  if (to <= from) throw new Error('Checksum not found');
  if (hex(digest(new TextEncoder().encode(text.slice(0, to)).buffer)) !== text.slice(to + 1, to + 33)) throw new Error('Checksum mismatch');
  const head = text.slice(HEAD.length, from).split(',');
  const version = head[2] ?? '', kind = Number(head[3]), latitude = Number(head[4]) || 0, now = newer(version);
  const r = reader(pako.ungzip(Uint8Array.from(atob(text.slice(from + 1, to)), (c) => c.charCodeAt(0))));
  const out = { version, kind, latitude, swarm: null, swarmColors: null, layers: [] };
  if (now) r.i32();
  if (kind === KIND.swarm || kind === KIND.sphere) {
    r.i32(); r.i32();
    out.swarm = Array.from({ length: SWARM_ORBITS }, () => orbit(r, now));
    if (now) out.swarmColors = r.many(r.i32(), 16, () => [r.f32(), r.f32(), r.f32(), r.f32()]);
  }
  if (kind === KIND.layers || kind === KIND.sphere) {
    r.i32(); r.i32();
    const orbits = new Map(r.many(r.i32(), 1, () => (r.bool() ? orbit(r, now) : null)).filter(Boolean).map((o) => [o.id, o]));
    r.many(r.i32(), 1, (_, id) => (r.bool() ? { id, ...layer(r) } : null)).forEach((L) => {
      if (!L) return;
      const o = orbits.get(L.id);
      out.layers.push({ ...L, radius: o?.radius ?? null, rot: o?.rot ?? [0, 0, 0, 1] });
    });
  }
  if (kind === KIND.layer) out.layers.push({ id: 1, ...layer(r), radius: null, rot: [0, 0, 0, 1] });
  return out;
}
