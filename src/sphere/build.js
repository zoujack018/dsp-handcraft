// 几层图案拼成一张能贴的戴森球蓝图，顺手算好要多少火箭、多少帆、发多少电、帆多久吸满
import { angle, chain } from './vec.js';
import { cellAt, cells } from './paint.js';
import { frameRockets, guessCells, NODE_ROCKETS, sizeOf } from './sheet.js';
import { sphereLayers, watts } from '../view/sphere.js';
import { KIND } from '../codec/sphere.js';

/** 一层图纸的底数：节点几个、每条框架转多少角、每块壳多大。换半径只重算乘法 */
export function measure(sheet) {
  return { nodes: sheet.nodes.length, turns: sheet.frames.map((f) => angle(sheet.nodes[f.a].p, sheet.nodes[f.b].p)), shells: sheet.shells.map((s) => sizeOf(sheet, s)) };
}
export const rocketsAt = (m, R) => m.nodes * NODE_ROCKETS + m.turns.reduce((a, t) => a + frameRockets(t, R), 0);
export const sailsAt = (m, R) => m.shells.reduce((a, s) => a + guessCells(s, R), 0);

let across = null;
/** 这一层反着转：游戏里每层都朝同一边转，把轴翻过来就反了。图案先跟着翻半圈，贴上去那一下和不翻的一模一样；再翻一次就翻回来 */
export function flip(l) {
  across ??= cells().map((c) => cellAt(-c.lat, -c.lon).i);
  return { ...l, back: !l.back, rot: chain(l.rot, [1, 0, 0, 0]), nodes: l.nodes.map((n) => ({ ...n, pos: [n.pos[0], -n.pos[1], -n.pos[2]] })), cells: l.cells && l.cells.map((x, i) => (i < across.length ? l.cells[across[i]] : x)) };
}
/**
 * layers: [{ sheet, radius, rot, colors: (调色板第几色 | 'line', 节点位置, 第几块壳, 框架的另一头) => [r, g, b, 255] | null, cells 逐格涂的颜色, proto: { frame: 0～2, shell: 0～6 }, back 反着转 }]，回能写成蓝图的对象。
 * 默认写「所有层级」（不带戴森云，不会盖掉玩家的帆轨道）。最外一层给 1 号：新开的戴森球里有一个空的 1 号层，给别层会把它挤歪
 */
export function assemble(layers, kind = KIND.layers) {
  const order = layers.map((l, i) => i).sort((a, b) => layers[b].radius - layers[a].radius);
  // 节点的颜色：自己写了的照写的，连着的框架都换了颜色的跟着框架，别的用调色板的线色
  const tint = (sheet) => { const own = sheet.nodes.map((n) => n.color); for (const f of sheet.frames) for (const i of [f.a, f.b]) if (sheet.nodes[i].color == null) own[i] = own[i] === 'line' ? 'line' : (f.color ?? 'line') === 'line' ? 'line' : own[i] ?? f.color; return own.map((c) => c ?? 'line'); };
  return {
    kind,
    layers: layers.map(({ sheet, radius, rot = [0, 0, 0, 1], colors = () => null, proto = {}, cells = null, back = false }, i) => {
      const dots = tint(sheet), mid = (s) => { const p = s.nodes.map((n) => sheet.nodes[n].p); return p.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]).map((x) => x / p.length); };
      const made = {
        id: order.indexOf(i) + 1, radius, rot, cells, grid: 0,
        nodes: sheet.nodes.map(({ p }, k) => ({ id: k + 1, pos: p.map((x) => Math.fround(x * radius)), sp: NODE_ROCKETS, color: colors(dots[k], p) })),
        frames: sheet.frames.map((f, k) => ({ id: k + 1, a: f.a + 1, b: f.b + 1, euler: f.euler, proto: f.proto ?? proto.frame ?? 0, spMax: frameRockets(angle(sheet.nodes[f.a].p, sheet.nodes[f.b].p), radius), color: colors(f.color ?? 'line', sheet.nodes[f.a].p, undefined, sheet.nodes[f.b].p) })),
        shells: sheet.shells.map((s, k) => ({ id: k + 1, nodes: s.nodes.map((n) => n + 1), proto: s.proto ?? proto.shell ?? 0, color: colors(s.color ?? 0, mid(s), k) })),
      };
      return back ? flip(made) : made;
    }),
  };
}
/** 准数，同预览器的算法。share 是最忙的那个节点要吸几张帆，busy 是有几个节点在吸 */
export function count(d) {
  const L = sphereLayers(d).map((l) => { const each = new Map(), sails = [...l.cells(each)].reduce((a, n) => a + n, 0), busy = [...each.values()].filter(Boolean); return { id: l.id, radius: l.radius, rockets: l.sp, sails, share: Math.max(0, ...busy), busy: busy.length }; });
  const sum = (k) => L.reduce((a, l) => a + l[k], 0), rockets = sum('rockets'), sails = sum('sails');
  return { rockets, sails, watts: watts(rockets, sails), share: Math.max(0, ...L.map((l) => l.share)), busy: sum('busy'), layers: L };
}
/** 太阳帆吸附（0～6 级）：一个节点隔多少秒吸一张 */
export const ABSORB = [6, 4, 2, 1, 1 / 2, 1 / 4, 1 / 6];
/** 帆管够的话，几小时吸满：看要吸得最多的那个节点，最后一张还要 4 分钟长成细胞点 */
export const fillHours = ({ share }, level = 0) => (share ? (share * ABSORB[level]) / 3600 + 4 / 60 : 0);
/** 一分钟最多吸几张。打得比这快，多的帆寿命一到就没了 */
export const absorbRate = ({ busy }, level = 0) => (busy * 60) / ABSORB[level];
