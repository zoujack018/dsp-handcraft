// 生成器发的事件里由结果算出来的几项（格式见 server/report/README.md）：ok 的 result、失败以后接着生成的 prev。
// 只用页面上已经显示的数（标题栏、图纸参数），没有的写 null
import { changedKeys } from './telemetry.js';

const ARRAYS = new Set(['ejector', 'silo', 'receiver', 'solar', 'exchanger', 'fuel', 'wind']);
const num = (v) => (Number.isFinite(v) ? v : null);

/** 后台排出来的一张（有带、一塔一物、各种阵列、跨线图、切块拼成的大图）→ result；数照标题栏、图纸参数（fillSheetStats、fillTitleBlock） */
export function planResult(d) {
  // 跨线图（worker/cross.js 的 crossRun）：宽记线南那块的，长记两块加起来的
  const flow = d.flow ? { flow: Math.round(d.flow.share * 1000) / 1000 } : null;
  const short = d.flow?.ok === false ? 1 : 0;
  if (d.cross && !d.mosaic) return { ...flow, w: num(d.cross.south.x), h: num(d.cross.south.y + d.cross.north.y), util: null, belts: null, stations: Array.isArray(d.stationCfg) ? d.stationCfg.length : null, warn: short, threads: num(d.threads), layout: 'cross' };
  // 大图（worker/big.js 的 bigRun）：kinds 种块共 copies 份，folded 份是叠带的；warn 照标题栏：检查报的加上产量不够的块
  if (d.mosaic) {
    const g = d.mosaic;
    return {
      ...flow,
      w: num(g.w),
      h: num(g.h),
      util: null,
      belts: null,
      stations: Array.isArray(d.stationCfg) ? d.stationCfg.length : null,
      warn: (d.check?.errors?.length ?? 0) + (g.short?.length ?? 0),
      threads: num(d.threads),
      layout: 'mosaic',
      ...(g.north ? { north: num(g.north) } : null), // 跨线的大图：线北那块几格宽
      kinds: num(g.kinds),
      copies: num(g.copies),
      folded: Array.isArray(g.parts) ? g.parts.filter((x) => x.folded).length : null,
      spots: num(g.spots),
      times: g.times ?? null,
    };
  }
  const m = d.metrics ?? {};
  const ok = !!(d.feasible && d.check?.ok);
  const warn = ok ? short : (d.check?.errors?.length ?? 0) + (d.penalties?.length ?? 0) + (d.validate?.errors?.length ?? 0);
  const engine = d.array?.plan?.engine;
  return {
    ...flow,
    w: num(m.width),
    h: num(m.height),
    util: Number.isFinite(m.space?.space) ? Math.round(m.space.space * 1000) / 1000 : null,
    belts: num(m.belts),
    stations: Array.isArray(d.stations) ? d.stations.length : null,
    warn,
    threads: num(d.threads),
    layout: !d.array ? 'line' : engine === 'tower' || ARRAYS.has(engine) ? engine : 'frac',
  };
}

/** 继续优化回来的一张（worker/improve.js 的 improve）→ ok 事件（detail 'improve'）的 result：照 planResult，再加这是第几次、换没换、利用率、面积、带数、最终代价的前后 */
export function improveResult(d) {
  const im = d.improve ?? {};
  const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
  return { ...planResult(d), improve: { n: num(im.n), changed: !!im.changed, from: r3(im.from), to: r3(im.to), area: im.area ?? null, belts: im.belts ?? null, cost: im.cost ?? null, segments: num(im.segments) } };
}

/** 无带蓝图（页面上的 flat：stats 是标题栏那几个数，issues 是检查没过的几条）→ result；没有利用率、线程数 */
export function flatResult(flat) {
  const st = flat.stats ?? {};
  return {
    w: num(st.width),
    h: num(st.height),
    util: null,
    belts: num(st.belts),
    stations: flat.zone?.stations?.length ?? 0,
    warn: flat.issues?.length ?? 0,
    threads: null,
    layout: 'flat',
  };
}

/** 这次打开里更早一次生成失败了（lastFailed：{ seq, kind, code, params }）→ prev；没有、或是同一次生成里的（超时转无带）不带 */
export function prevOf(lastFailed, seq, params) {
  if (!lastFailed || lastFailed.seq === seq) return null;
  return { seq: lastFailed.seq, kind: lastFailed.kind, code: lastFailed.code, changed: changedKeys(lastFailed.params, params) };
}
