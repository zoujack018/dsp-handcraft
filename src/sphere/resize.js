// 拖半径：整颗球等比放大缩小；拖转速差：层和层拉开、隔层反转（都是用户 2026/12/31）。图案照单位球存，节点、壳合不合规矩都和半径无关，换半径只要重新装配、重新数
import { assemble, count, fillHours } from './build.js';
import { follow } from './generate.js';
import { LAYER_GAP } from './solve.js';
import { holder } from './star.js';
import { SIZE, STEP, upOf } from './reach.js';
import { dot } from './vec.js';
import { watts } from '../view/sphere.js';

const LOW = SIZE[0];

/** 各层想要这么大（want，最外一层 R 米）：挤到了就挨着排，隔 1000 米，最里一层不小于 4000 米 */
function settle(want, R) {
  const at = want.map((_, i) => i).sort((a, b) => want[a] - want[b]), r = [...want];
  at.forEach((i, n) => { r[i] = Math.max(Math.round(want[i]), n ? r[at[n - 1]] + LAYER_GAP : LOW); });
  r[at.at(-1)] = R;
  for (let n = at.length - 2; n >= 0; n--) r[at[n]] = Math.min(r[at[n]], r[at[n + 1]] - LAYER_GAP);
  return r;
}
/** 照出来时的 full 等比缩放 */
const scaled = (full, R) => { const k = R / Math.max(...full); return settle(full.map((x) => x * k), R); };
/** 层和层拉开 far（0～1）成：最外一层不动，最里一层往 4000 米缩，中间的跟着比例走。越靠里转得越快，所以拉得越开转速差得越多 */
function spread(r, far) {
  const top = Math.max(...r), low = Math.min(...r);
  if (!far || low >= top) return r;
  const p = Math.log((low * (LOW / low) ** far) / top) / Math.log(low / top);
  return settle(r.map((x) => top * (x / top) ** p), top);
}
/** 从最外一层往里：往左拉（other）隔一层反着转，往右拉都跟最外一层同向。有的作品本来就有轴朝下的，照轴朝哪边算 */
function turned(on, r, other) {
  const back = on.map(() => false); let last = null;
  for (const k of r.map((_, i) => i).sort((a, b) => r[b] - r[a])) { const up = upOf(on[k]); back[k] = !!last && (other ? dot(up, last) > 0 : dot(up, last) < -1e-9); last = back[k] ? up.map((x) => -x) : up; }
  return back;
}
/** 靠轮廓认的作品（tight），层和层的远近走样了没有 */
function squashed(on, r) {
  const most = Math.max(...on.map((l) => l.tight ?? 0)), off = on.flatMap((l, k) => (l.tight ? [r[k] / l.ratio] : []));
  return off.length > 0 && Math.max(...off) / Math.min(...off) > most + 1e-9;
}
const fullOf = (c) => c.from.full ?? c.sphere.layers.map((l) => l.radius);
/** 最外一层最小能到多少米：层摆得开，也不走样。平时那么大就已经挤满的，就是平时那么大 */
export function smallest(c) {
  const full = fullOf(c), top = Math.max(...full);
  for (let R = LOW + LAYER_GAP * (full.length - 1); R < top; R += STEP) if (!squashed(c.on, scaled(full, R))) return R;
  return top;
}
/** 最外一层改成 R 米，比最小的还小就照最小的；不给 R 就回到出来时那么大；gap 是转速差（见 GAP）。图案、颜色都不变。反复拖也照出来时的算，不会越拖越走样 */
export function resize(c, R = null, absorb = 0, gap = 0) {
  const full = fullOf(c), r = spread(R == null ? full : scaled(full, Math.min(SIZE[1], Math.max(R, smallest(c)))), Math.abs(gap) / 100), back = gap ? turned(c.on, r, gap < 0) : c.on.map(() => false), same = back.every((x, k) => x === !!c.on[k].back);
  if (same && r.every((x, k) => x === c.sphere.layers[k].radius)) return c;
  const on = same ? c.on : c.on.map((l, k) => ({ ...l, back: back[k] })), sphere = assemble(on.map((l, k) => ({ ...l, radius: r[k] })), c.sphere.kind), n = count(sphere), home = c.from.home ?? c.star;
  const made = { ...c, ...n, layers: n.layers.map((l) => ({ ...l, watts: watts(l.rockets, l.sails) })), on, sphere, star: r.every((x, k) => x === full[k]) ? home : holder(r).name, hours: fillHours(n, absorb), from: { ...c.from, full, home } };
  // 翻过来的层，涂的格子换了位置，哪几格是哪种颜色要重新认
  return same ? made : follow({ ...made, seen: new Map() }, c);
}
