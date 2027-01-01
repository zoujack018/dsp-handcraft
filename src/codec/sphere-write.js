// 对象 → 戴森球蓝图字符串，sphere.js 的反面。字段照游戏 0.10.35 的 Export：DysonBlueprintData、DysonSphereLayer、DysonNode、DysonFrame、DysonShell、DysonOrbitBlueprintData
import * as pako from 'pako';
import { digest } from '../vendor/codec/md5.js';
import { HEAD, KIND } from './sphere.js';

const VERSION = '0.10.35.29659', LAYERS = 10, SWARM_ORBITS = 20, SWARM_COLORS = 32, POOL = 64;
/** 框架的样式从 1 往后排（0 号是节点的样式）：1、2、3 */
const FRAME_PROTO = 1;
const NONE = [0, 0, 0, 0];

function writer() {
  let buf = new Uint8Array(1 << 16), v = new DataView(buf.buffer), p = 0;
  const room = (n) => {
    if (p + n <= buf.length) return;
    const next = new Uint8Array(Math.max(buf.length * 2, p + n));
    next.set(buf); buf = next; v = new DataView(buf.buffer);
  };
  const i32 = (x) => { room(4); v.setInt32(p, x, true); p += 4; };
  const f32 = (x) => { room(4); v.setFloat32(p, x, true); p += 4; };
  const u8 = (x) => { room(1); v.setUint8(p++, x); };
  return { i32, f32, bool: (x) => u8(x ? 1 : 0), rgba: (c) => { for (let i = 0; i < 4; i++) u8((c ?? NONE)[i] ?? 255); }, end: () => buf.subarray(0, p) };
}

/** 一池东西：容量、下一个空号、回收表（空）、一个一个写。编号从 1 起，连着 */
function pool(w, all, one) {
  let size = POOL;
  while (size <= all.length + 1) size *= 2;
  w.i32(size); w.i32(all.length + 1); w.i32(0);
  all.forEach((x, i) => { w.i32(i + 1); one(x, i + 1); });
}
const byId = (all) => [...all].sort((a, b) => a.id - b.id);

function layer(w, L) {
  w.i32(1);
  pool(w, byId(L.nodes), (n, id) => {
    w.i32(5); w.i32(id); w.i32(0); w.bool(false); w.bool(false);
    n.pos.forEach(w.f32);
    w.i32(30); w.i32(id); w.i32(0); w.i32(0); w.i32(0); w.i32(0);
    w.rgba(n.color);
  });
  pool(w, byId(L.frames), (f, id) => {
    w.i32(1); w.i32(id); w.i32(FRAME_PROTO + (f.proto ?? 0)); w.bool(false);
    w.i32(f.a); w.i32(f.b); w.bool(f.euler); w.i32(f.spMax ?? 20);
    w.rgba(f.color);
  });
  pool(w, byId(L.shells), (s, id) => {
    w.i32(2); w.i32(id); w.i32(s.proto ?? 0); w.i32(L.id * 10000 + id);
    w.rgba(s.color);
    w.i32(s.nodes.length); s.nodes.forEach(w.i32);
  });
  w.i32(L.grid ?? 0);
  w.bool(!!L.cells);
  if (L.cells) { w.i32(L.cells.length); L.cells.forEach(w.rgba); }
}
const orbit = (w, o) => { w.i32(0); w.i32(o?.id ?? 0); w.f32(o?.radius ?? 0); (o?.rot ?? [0, 0, 0, 1]).forEach(w.f32); w.bool(o?.on ?? false); };

/** 节点最高到多少度，四舍五入（游戏拿它和应力系统比） */
export const latitudeOf = (layers) => Math.max(0, ...layers.flatMap((L) => L.nodes.map(({ pos: [x, y, z] }) => Math.round((Math.asin(Math.min(1, Math.abs(y) / Math.hypot(x, y, z))) * 180) / Math.PI))));

/**
 * 写一段戴森球蓝图。d 同 readSphere 回的：{ kind, swarm, swarmColors, layers: [{ id, radius, rot, nodes, frames, shells, cells }] }；
 *  节点、框架、壳的编号要从 1 连着排。ticks 是写在开头的时间（.NET 的刻）
 */
export function writeSphere(d, { ticks = '639000000000000000', version = VERSION } = {}) {
  const w = writer(), { kind } = d;
  w.i32(0);
  if (kind === KIND.swarm || kind === KIND.sphere) {
    w.i32(-1); w.i32(-1);
    for (let i = 0; i < SWARM_ORBITS; i++) orbit(w, d.swarm?.find((o) => o.id === i + 1));
    w.i32(SWARM_COLORS);
    for (let i = 0; i < SWARM_COLORS; i++) (d.swarmColors?.[i] ?? NONE).forEach(w.f32);
  }
  if (kind === KIND.layers || kind === KIND.sphere) {
    // 轨道按半径从小到大排 10 格，层的内容按层号排 11 格（0 号空着）
    const sorted = [...d.layers].sort((a, b) => a.radius - b.radius);
    w.i32(-1); w.i32(-1);
    w.i32(LAYERS);
    for (let i = 0; i < LAYERS; i++) { const L = sorted[i]; w.bool(!!L); if (L) orbit(w, { id: L.id, radius: L.radius, rot: L.rot, on: true }); }
    w.i32(LAYERS + 1);
    for (let i = 0; i <= LAYERS; i++) { const L = d.layers.find((x) => x.id === i); w.bool(!!L); if (L) layer(w, L); }
  }
  if (kind === KIND.layer) layer(w, d.layers[0]);
  const zip = pako.gzip(w.end());
  let bin = '';
  for (let i = 0; i < zip.length; i += 8192) bin += String.fromCharCode(...zip.subarray(i, i + 8192));
  const s = `${HEAD}0,${ticks},${version},${kind},${latitudeOf(d.layers)}"${btoa(bin)}`;
  return `${s}"${Array.from(new Uint8Array(digest(new TextEncoder().encode(s).buffer)), (b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')}`;
}
