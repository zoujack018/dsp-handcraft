// 排图、测速和帮手线程。新版网站把这一段拆开，工序图和预告不用等它。
import { foldBudget } from '../../../src/plan/fold/budget.js';
import { engineCounts } from '../../../src/plan/rust-engine.js';
import { runTask } from '../../../src/plan/tasks.js';
import { sealed } from '../checks.js';
import { prefetchParts } from '../parts.js';
import { beltlessRun } from './beltless.js';
import { runBench, timeBench } from './bench.js';
import { cutNeed, extFor } from './big.js';
import { bigTask, blockTask } from './block.js';
import { goalsOf, withSprayWays } from './goals.js';
import { improve } from './improve.js';
import { altGo, altRun, altStop, altTake, altWaits, moreOn } from './more.js';
import { cancelRun, cancelled, snapshotPayload, stopped } from './progress.js';
import { run } from './run.js';
import { shareReply, shareWork } from './share-work.js';
import { hub } from './state.js';
import { patchStation, stationCfg, withEdits, withMonitorIP } from './station.js';
import { countsDelta, currentPool, engineAccEnd, engineAccStart, engineLoad } from './threads.js';
import { upgradeFor } from './upgrade.js';
import { warmStop, warmUp } from './warm.js';

// 整包的入口已经带齐排图代码。新版网站打包时换成 dispatch-lazy.js。
export function prepare() {}

/** 交图。页面要和计算器比台数的（msg.compare，新版才要）带上多放了哪几台（more.js）；edits：玩家在这张上改过的物流站格子（station.js 的 withEdits），只改交出去的这份 */
function deliver(type, msg, data, p) {
  if (cancelled.has(msg.id)) return null;
  sealed(data);
  let more = null;
  try {
    if (msg.compare && data && p?.layout === 'line') more = moreOn(data, p);
  } catch (e) {
    console.info(`[dsp-handcraft] 没和计算器比台数：${e.message}`);
  }
  if (msg.edits && data?.blueprint) {
    const blueprint = withEdits(data.blueprint, msg.edits);
    data = { ...data, blueprint, stationCfg: stationCfg(blueprint) };
  }
  self.postMessage({ type, id: msg.id, data: more ? { ...data, more } : data });
  return more;
}

export async function dispatch(msg) {
  // 帮手线程：只管跑分来的活
  if (msg.type === 'task') {
    // 实时预览：搜索任务带了 snapshotMs 开关时在这里装快照钩子（回调传不过线程，只能本地装）。
    // 快照走 { id, progress } 消息发回总调度线程，别和任务完成 { id, result } 弄混
    if (msg.task.kind === 'search' && msg.task.options?.snapshotMs > 0) {
      const st = { last: 0, bestRef: null, space: null };
      msg.task.options.onSnapshot = (snap) => {
        try {
          self.postMessage({ id: msg.id, progress: snapshotPayload(snap, st) });
        } catch {
          /* 预览发不出去就算了，搜索照常 */
        }
      };
    }
    if (msg.task.look) msg.task.told = (r) => self.postMessage({ id: msg.id, progress: r }); // 试跑先回够不够，接着看稳不稳
    try {
      // 测速（runBench）：在这个线程里计时，只回毫秒
      const e0 = engineCounts();
      const result = msg.task.kind === 'ping' ? 'pong' : msg.task.kind === 'bench' ? timeBench(msg.task) : msg.task.kind === 'block' ? await blockTask(msg.task, msg.task.share ? shareWork(msg.id) : null) : msg.task.kind === 'big' ? bigTask(msg.task) : runTask(msg.task);
      const eng = countsDelta(e0, engineCounts()); // 这份活在 Rust 里跑了没有、退回了没有（后台线程记到那一次排图上）
      self.postMessage({ id: msg.id, result, ...(eng ? { eng } : {}) });
    } catch (e) {
      self.postMessage({ id: msg.id, error: e.message || String(e), ...(e.partsFailed ? { partsFailed: true } : null) });
    }
    return;
  }
  if (msg.type === 'part') return shareReply(msg);
  if (msg.type === 'prefetch') {
    // 页面空下来了：先取 Rust 引擎、编好，排哪张图都用它；只在某几种排法用到的那几块等它下完再下，不分它的网速
    const engine = hub.engineWant === 'rust' ? engineLoad() : null;
    if (!engine) prefetchParts();
    else engine.then(() => { prefetchParts(); warmUp(); });
    return;
  }
  if (msg.type === 'cancel') {
    // 取消本轮生成：停掉帮手线程（makePool 的 stop），planOne 那边见 cancelled 就不再单线程重来。
    // 单线程回退（没有帮手线程）时正在跑的 planLine 停不下来，这条消息等它跑完才轮到，结果照常发出去，页面那边编号已经加了一、不认
    if (hub.retry?.id === msg.id) cancelRun(hub.retry.rid);
    cancelRun(msg.id);
    altStop(msg.id);
    // 继续优化已经交了结果、页面却取消了（结果它不认）：退回上一份，两边还是同一张
    if (hub.lastLine?.undo?.id === msg.id) {
      const { id, ...was } = hub.lastLine.undo;
      Object.assign(hub.lastLine, was, { undo: null });
    }
    return;
  }
  if (msg.type === 'stop') {
    stopped.add(msg.id);
    if (hub.retry?.id === msg.id) cancelRun(hub.retry.rid); // 跨线图正在重排的那一次（redraw.js）
    if (hub.activeId === msg.id) currentPool()?.stop?.();
    return;
  }
  if (msg.type === 'pause') {
    // 排有带的超时（页面的 beltTimeout）：暂停正在排的这一份（makePool 的 pause），回 paused 让页面接着出无带蓝图。
    // 没有帮手线程（单线程回退）的停不了，不回话，页面等不到就整个换掉后台线程
    if ((hub.activeId === msg.id || altWaits(msg.id)) && currentPool()?.pause) {
      currentPool().pause();
      hub.pausedId = msg.id;
      // 超时：说得清是带子慢的、换几样设置就能分块排的、哪样从外面送就小得多的，弹窗里一起说
      const p = hub.running?.id === msg.id ? hub.running.params : null, upgrade = p && upgradeFor(p), need = p && cutNeed(p), ext = p && extFor(hub.running.asked);
      self.postMessage({ type: 'paused', id: msg.id, ...(upgrade ? { upgrade } : null), ...(need ? { need } : null), ...(ext ? { ext } : null) });
    }
    return;
  }
  if (msg.type === 'resume') {
    // 页面「强制继续」：暂停着的那一份接着排
    if (hub.pausedId === msg.id) {
      hub.pausedId = null;
      currentPool()?.resume?.();
    }
    return;
  }
  try {
    const asked = msg.params;
    if (msg.params) msg = { ...msg, params: withSprayWays(msg.params) }; // 设备最少、用电最少：先挑好每道配方的喷法
    if (msg.type === 'patch') self.postMessage({ type: 'patched', id: msg.id, data: patchStation(msg) });
    else if (msg.type === 'beltless') {
      // 无带蓝图（量产计算器「生成无带蓝图」带过来的）：照页面的设置（同排有带的，msg.params）算产线、拼 DSQ 无带流生成器的输入（src/beltless/input.js），
      // 出整张、重新摆放（带子区、物流站照画布上拖到的地方放），解出建筑表、跑独立检查。
      // 出错也回 inspected（不能走最后那个 catch：它回的 result 会被当成排布的结果）
      let data;
      try {
        const p = withMonitorIP(msg.params);
        const { targets, frac } = goalsOf(p);
        if (frac.on && frac.isGoal) throw new Error('重氢选了分馏塔阵列，无带蓝图排不了');
        if (frac.ej.goal) throw new Error(`${frac.ej.goal.name}选了${frac.ej.goal.array}，无带蓝图排不了`);
        data = beltlessRun(msg, p, targets, frac);
      } catch (e) {
        data = { error: e.message };
      }
      self.postMessage({ type: 'inspected', id: msg.id, data: sealed(data) });
    }
    else if (msg.type === 'improve') {
      await altStop();
      hub.planning++;
      let data;
      const acc = engineAccStart();
      try {
        data = await improve(msg.id, msg.ms > 0 ? Number(msg.ms) : null); // ms：测试用，页面不给
      } finally {
        hub.planning--;
      }
      // 引擎账放进 improve 里：没换时回的只有 improve 这一项（页面照它判，test/worker-improve.test.js）
      const ran = engineAccEnd(acc);
      if (data?.improve) data.improve.engineRun = ran;
      deliver('improved', msg, data, hub.lastLine?.p);
      altGo(msg.id);
    } else if (msg.type === 'plan') {
      await warmStop();
      const params = withMonitorIP(msg.params);
      hub.running = { id: msg.id, params, asked };
      const had = await altTake(msg.id, params, msg.swap);
      if (msg.swap && cancelled.has(msg.id)) return; // 等的时候点了停下
      if (had) return altRun(msg.id, had, params, deliver('result', msg, had, params));
      await altStop();
      hub.lastLine = null; // 开排新的一张：上一张不能再继续优化了，放掉它占的内存
      // 还有暂停着的一份（页面没点强制继续就排别的）：先停掉，不然新的活排在暂停的队列里派不出去
      if (hub.pausedId != null && hub.pausedId !== msg.id) {
        cancelled.add(hub.pausedId);
        hub.pausedId = null;
        currentPool()?.stop?.();
      }
      hub.planning++;
      let data;
      const acc = engineAccStart();
      try {
        const budget = params.foldBudget == null ? null : foldBudget(params.foldBudget);
        data = await run(budget ? { ...params, foldBudget: budget } : params, msg.id);
        if (budget && data) data.foldBudget = budget;
      } finally {
        hub.planning--;
        if (hub.activeId === msg.id) hub.activeId = null; // 已交卷的编号不再接受暂停，避免把空闲线程池挂起
      }
      if (data && typeof data === 'object') data.engineRun = engineAccEnd(acc);
      const upgrade = data && !cancelled.has(msg.id) ? upgradeFor(params, data) : null;
      if (upgrade) data.upgrade = upgrade;
      altRun(msg.id, data, params, deliver('result', msg, data, params));
    } else if (msg.type === 'bench') {
      await altStop(); // 开页马上点了生成的：测速等不到下一次，不加建筑的那张先让路
      await runBench(); // 不抛错：测不成就算了
      hub.benchAsked = true;
      warmUp();
      altGo();
    }
  } catch (e) {
    if (!cancelled.has(msg.id)) self.postMessage({ type: 'result', id: msg.id, data: { error: e.message } });
  }
}
