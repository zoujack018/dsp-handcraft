// 网页后台（web/src/worker.js）的一段：进度、预览、取消。
import { spaceStats } from '../../../src/metrics/space.js';
import { PREVIEW_EVERY } from '../../../src/plan/tuning-live.js';
import { previewBetter, previewShapeOk } from '../autowatch.js';
import { renderModel } from '../model.js';
import { hub } from './state.js';
import { currentPool } from './threads.js';

const sizeText = (x) => {
  if (x.cross?.south) return [x.cross.south, x.cross.north].map((s) => `${s.x}×${s.y}`).join('、'); // 南北两块
  const { width, height, w = width, h = height } = x.metrics ?? x;
  return w ? `${w}×${h}` : '没排成的';
};
const drew = new WeakMap(); // 哪张图玩家等了几毫秒
/** 记下这张图从开排到能比花了多久，没选上时写进去 */
export const waited = (d, ms) => (d && drew.set(d, ms), d);
/**
 * 没选上的一张：在哪一步（at）、哪张（what：几张，或者一张图、一份排法，写它多大）、为什么（src/plan/pick.js 的 whyNot）、玩家为它等了几毫秒（ms，和别的一起做、说不清的不写）。
 * 只进控制台和测试集的结果（tools/testset/host.mjs），不上页面
 */
export const skipped = (at, what, why, ms = drew.get(what)) => void console.info(`[dsp-handcraft] 没选上：${at} ${typeof what === 'string' ? what : sizeText(what)}，${why}${ms >= 50 ? `，花了 ${(ms / 1000).toFixed(1)} 秒` : ''}`);

/**
 * 给帮手线程池包一层，数搜索的轮数和后处理的候选数，报给页面（type: 'progress'）。
 * 利用率不到目标、加重面积再搜时搜索的总轮数会变多，估算跟着加一段
 */
export function tracked(helpers, id, est, restarts, preview = null) {
  const n = { search: [0, 0], finish: [0, 0] };
  const guessed = new Map(); // 猜着先收尾的：编号 → 领走没有、做完没有
  // 搜到第几段：搜索的活带着 planLineAsync 编的段号（seg，整个线程连着数，换种子重排也不重复），段号一变就是新的一段
  let gen = 0;
  let lastSeg = null;
  const post = () => {
    const phases = Math.max(1, gen || Math.ceil(n.search[1] / Math.max(1, restarts)));
    // 实测估时（previewer 跑约一秒后算出）比开搜前的公式准，有就用它；公式按期望段数估，实际搜的段数多了就按实际的
    const live = preview?.liveEst;
    self.postMessage({ type: 'progress', id, est: hub.carried + (live ?? (est.search + est.finish) * Math.max(est.segs ?? 1, phases)), live: live != null, maxMs: preview?.maxMs ?? null, search: n.search, finish: n.finish });
  };
  post();
  if (!helpers) return null;
  return {
    size: helpers.size,
    run: (task) => {
      if (cancelled.has(id)) return Promise.reject(new Error(CANCELLED)); // 热身让路以后线程还开着，别再往里派
      const k = n[task.kind];
      if (task.quiet) task.gen = 0; // 还没轮到的那一份规划（planInTurn）：不算进度，预览也不画
      // 接站拆成两份时不预留的那份（planLineAsync 的 finishSplit）不另算一个候选；别的活（初始解分片、提前重走）不进进度
      if (!k || task.twin || task.quiet) return helpers.run(task);
      // 退火完就收尾的（planLineAsync 的 finishEarly）是猜的，领走了（promote）才算一个候选
      if (task.kind === 'finish' && task.spare) {
        const g = { used: false, done: false };
        guessed.set(task.spare, g);
        const end = () => {
          g.done = true;
          if (!g.used) return;
          k[0]++;
          post();
        };
        return helpers.run(task).then((r) => {
          end();
          return r;
        }, (e) => {
          guessed.delete(task.spare);
          throw e;
        });
      }
      k[1]++;
      // 给搜索任务标上第几段（没达标接着搜时一段一段来），快照带着它回来，预览好不认上一段的旧账。
      // 按 seg 变没变数（每段少开几轮时，routeOptions.lanes，一段的活数不等于 restarts）；没带 seg 的照活数推
      if (task.kind === 'search') {
        if (task.seg == null) task.gen = Math.max(1, Math.ceil(k[1] / Math.max(1, restarts)));
        else {
          if (task.seg !== lastSeg) {
            lastSeg = task.seg;
            gen++;
          }
          task.gen = gen;
        }
      }
      post();
      return helpers.run(task).then((r) => {
        k[0]++;
        post();
        return r;
      }, (e) => {
        if (task.spare) k[1]--; // 提前开的那段没派出去就不要了
        throw e;
      });
    },
    ...(helpers.drop ? { drop: helpers.drop, promote: (spare) => {
      helpers.promote(spare);
      const g = guessed.get(spare);
      if (!g) return;
      guessed.delete(spare);
      g.used = true;
      n.finish[1]++;
      if (g.done) n.finish[0]++;
      post();
    } } : null),
  };
}

/**
 * 实时预览（只画目前最好的那一张）+ 实测估时，同一条快照通道两用。
 * 帮手线程每半秒把「这一轮搜到第几步」连同这一轮目前最好那张的代价、利用率报上来，最好那张换了还带它的绘图模型（见 snapshotPayload），这里：
 *   1）记下每轮最好那张的图；第一张能看的马上给页面，之后每 PREVIEW_EVERY 看一次，所有轮里有比页面上那张更好的就换上
 *      （好坏见 autowatch.js 的 previewBetter；长宽比离谱、超出宽长上限的不给看，见 previewShapeOk）；
 *   2）跑满约一秒后用实测速度估剩余时间（剩余步数 ÷ 速度，几轮并行取最慢的那轮）；第一秒之前页面沿用 estimateSeconds 的公式。
 * 没达标接着搜（untilTarget）时每段搜索是新一段（gen），上一段的快照不再理会；页面上那张留着，新一段搜出更好的才换。
 */
export function previewer(id, est, restarts, threads, maxMs) {
  const t0 = Date.now();
  const rounds = new Map(); // 这一段里每轮的进度：{ first, i0, t, i, iterations, best, timeLimit, pic }；pic 是这一轮最好那张的图 { model, space, cost, gen }
  let gen = 1;
  let shown = null; // 页面上那张：{ space, cost, gen }
  let lastSent = 0;
  let started = false;
  const ctl = { id, liveEst: null, maxMs };
  const estimate = (now) => {
    let slowest = 0;
    let n = 0;
    let avg = 0;
    for (const r of rounds.values()) {
      if (now - r.t > 2500) continue; // 已经搜完的轮不算
      if (r.t - r.first < 900 || r.i <= r.i0) continue; // 跑满约一秒才有实测速度
      const v = ((r.i - r.i0) * 1000) / (r.t - r.first); // 步/秒
      let left = (r.iterations - r.i) / v;
      if (r.timeLimit) left = Math.min(left, Math.max(0, r.timeLimit - (now - r.first)) / 1000); // 有时间上限的轮到点收手
      slowest = Math.max(slowest, left);
      n++;
      avg += r.iterations / v;
    }
    if (!n) return;
    // 轮数多于线程时还有没开跑的轮，按实测的平均每轮时长补上
    const waves = Math.ceil(Math.max(0, restarts - rounds.size) / Math.max(1, threads));
    ctl.liveEst = (now - t0) / 1000 + slowest + waves * (avg / n) + est.finish;
    self.postMessage({ type: 'progress', id, est: hub.carried + ctl.liveEst, live: true, maxMs });
  };
  /** 到点了就挑所有轮里最好的那张，比页面上那张好才发 */
  const show = (now) => {
    if (shown && now - lastSent < PREVIEW_EVERY) return;
    let top = null;
    for (const r of rounds.values()) if (r.pic && previewBetter(r.pic, top)) top = r.pic;
    if (!top || !previewBetter(top, shown)) return;
    shown = { space: top.space, cost: top.cost, gen: top.gen };
    lastSent = now;
    self.postMessage({ type: 'preview', id, model: top.model });
  };
  /** 收一份快照。task 是线程池里那份活（带 gen、options）；单线程回退时传 { gen: 1, options } */
  ctl.take = (task, p) => {
    if (task.kind && task.kind !== 'search') return;
    const g = task.gen ?? 1;
    if (g > gen) {
      gen = g;
      rounds.clear();
      ctl.liveEst = null;
    } else if (g < gen) return;
    const now = Date.now();
    if (!started) {
      started = true;
      self.postMessage({ type: 'preview', id, model: null }); // 搜索开始了：页面先写「搜索中」，等第一张图
    }
    let r = rounds.get(p.s);
    if (!r) rounds.set(p.s, (r = { first: now, i0: p.i, timeLimit: task.options?.timeLimit ?? null, pic: null }));
    Object.assign(r, { t: now, i: p.i, iterations: p.iterations, best: p.best });
    if (p.model && previewShapeOk(p.model, task.options?.routeOptions)) r.pic = { model: p.model, space: p.space, cost: p.best, gen: g };
    show(now);
    estimate(now);
  };
  return ctl;
}
export const stopped = new Set(); // 继续优化点了「停下」的：不再搜，把手里最好的交回去
const asked = new Set(); // 页面取消了的请求（取消本轮生成）：搜索那边后来再出结果就不发了
const quits = new Set(); // 整条线不排了、改用旁边切块那张的（quitRun）
export const cancelled = { has: (id) => asked.has(id) || quits.has(id), add: (id) => asked.add(id), delete: (id) => asked.delete(id) };
/** 停掉编号 id 的这一份：正在排、或者暂停着的，帮手线程也停 */
export function cancelRun(id) {
  cancelled.add(id);
  if (hub.activeId !== id && hub.pausedId !== id) return;
  currentPool()?.stop?.();
  if (hub.pausedId === id) hub.pausedId = null;
}
/** 编号 id 的整条线不排了，页面还等着这个编号的图：停掉帮手，等它收手（job）。等的时候页面取消了的照样算取消 */
export async function quitRun(id, job) {
  quits.add(id);
  currentPool()?.stop?.();
  await job.catch(() => null);
  quits.delete(id);
}

export const CANCELLED = '已取消本轮生成。';
/** 换到下一步（压 50 行、跨线）：进度条照这一步重新估，状态栏写在做什么（页面 setBusy 的计时器） */
export const stageMsg = (id, stage, est, drawn = false, clock = false) => self.postMessage({ type: 'progress', id, stage, est: est == null ? null : est + hub.carried, reest: true, search: null, finish: null, round: 0, ...(drawn ? { drawn } : null), ...(clock ? { clock } : null) });

/**
 * 快照 → 发给上层的消息体：步数、这一轮目前最好那张的代价每次都带（半秒一报，给实测估时用）；
 * 最好那张换了才重算它的空间利用率（不可行时为 null）、画它的绘图模型（几十 KB，最多一秒一份，没画上的下一报再画）。
 * 转模型失败只丢这一份预览，绝不影响搜索。
 */
export function snapshotPayload(snap, state) {
  if (snap.best !== state.bestRef) {
    state.bestRef = snap.best;
    state.dirty = true;
    try {
      state.space = snap.best?.feasible ? spaceStats(snap.best).space : null;
    } catch {
      state.space = null;
    }
  }
  let model = null;
  if (state.dirty && Date.now() - state.last >= 1000) {
    state.last = Date.now();
    state.dirty = false;
    try {
      model = renderModel(snap.graph, snap.best);
    } catch {
      model = null;
    }
  }
  return { s: snap.s, i: snap.i, iterations: snap.iterations, best: snap.bestCost, space: state.space, model };
}
