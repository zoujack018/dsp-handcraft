// 线程池只管派发、重试、取消和暂停。每次新开线程时读取当前配置，派活时记下这份工作的归属。
import { POOL_WAIT_MS } from '../../src/plan/tuning.js';

export function helperPool(settings, account = () => null) {
  let pool = null; // null 未建，false 不可用
  function makePool() {
    if (pool !== null) return pool;
    const { helperUrl, moduleWorker, threads, Worker } = settings();
    pool = false;
    if (!helperUrl || threads < 2 || typeof Worker === 'undefined') return pool;
    let workers = [];
    try {
      const idle = [];
      const queue = [];
      let spares = []; // 不一定用得上的活（提前开的下一段搜索，task.spare 是编号）：别的都派完了才派
      const waiting = new Map();
      let seq = 0;
      let paused = false;
      const pauses = new Set();
      let closed = null; // 关了的原因：关了以后再派的活当场按出错退回，不能排着等（没有线程去做，排图流程会一直等下去）
      const pump = () => {
        while (!paused && idle.length && (queue.length || spares.length)) {
          const w = idle.pop();
          const job = queue.shift() ?? spares.shift();
          waiting.set(job.id, job);
          if (job.limit) {
            job.w = w;
            job.timer = setTimeout(() => redo(job), job.limit);
          }
          w.postMessage({ type: 'task', id: job.id, task: job.task });
        }
      };
      const spawn = () => {
        const { partsBase, defs, engineMsg } = settings();
        const w = moduleWorker ? new Worker(helperUrl, { type: 'module' }) : new Worker(helperUrl);
        if (partsBase) w.postMessage({ type: 'partsBase', base: partsBase }); // 大图的活要用按需下载的那一块，帮手自己不知道网站在哪
        if (defs) w.postMessage({ type: 'defs', defs });
        if (engineMsg) w.postMessage(engineMsg);
        w.onmessage = (ev) => {
          if (!workers.includes(w)) return; // 暂停时关掉的线程迟到的回话：那份活已经放回队列了
          const { id, result, error, progress, eng } = ev.data;
          const job = waiting.get(id);
          if (!job) return;
          if (eng) job.acc?.add(eng); // 这份活前后的引擎账（帮手线程算好的差）
          if (progress) {
            // 搜索中途的快照（实时预览），不是任务完成：交给上层转发，活接着等
            if (!job.gone) mine.onProgress?.(job.task, progress);
            return;
          }
          waiting.delete(id);
          if (job.limit) clearTimeout(job.timer);
          idle.push(w);
          pump();
          if (error) job.reject(Object.assign(new Error(error), ev.data.partsFailed ? { partsFailed: true } : null));
          else job.resolve(result);
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          if (!workers.includes(w)) return;
          for (const job of waiting.values()) if (job.limit && job.w === w) return redo(job); // 大图的活：别的帮手手上的不停
          close(new Error(e.message || '帮手线程出错'), mine.ok); // 这一次由 once 单线程重来；试都没试通的（poolReady）不再新开
        };
        idle.push(w);
        return w;
      };
      /**
       * 大图的活（带时限的）到点没做完、或者做它的帮手崩了：只换掉那一个帮手，这件活排到最前面重做一次；第二次还不成就回 null（没排成）。
       * 一件活几秒到几十秒，关掉整个池子等于全部重来
       */
      const redo = (job) => {
        clearTimeout(job.timer);
        waiting.delete(job.id);
        job.w.terminate();
        workers = workers.filter((x) => x !== job.w);
        if (job.again) job.resolve(null);
        else {
          job.again = true;
          queue.unshift(job);
        }
        try {
          workers.push(spawn());
        } catch (e) {
          return close(e, true); // 新的开不出来
        }
        pump();
      };
      /** 关掉这个池子：停掉帮手线程，在跑的、排着的、之后再派的活都按 why 退回 */
      const close = (why, renew) => {
        if (closed) return;
        closed = why;
        for (const w of workers) w.terminate();
        workers = [];
        idle.length = 0;
        for (const job of waiting.values()) if (job.limit) clearTimeout(job.timer);
        for (const job of [...waiting.values(), ...queue.splice(0), ...spares.splice(0)]) job.reject(why);
        waiting.clear();
        if (pool === mine && renew) pool = null; // 下次生成再新开
      };
      const size = threads;
      for (let n = 0; n < size; n++) workers.push(spawn());
      const mine = pool = {
        size,
        // limit：这件活最多做多少毫秒，只有大图的活给（见 redo）
        run: (task, limit = 0) => new Promise((resolve, reject) => {
          if (closed) return reject(closed);
          (task.spare ? spares : queue).push({ id: ++seq, task, resolve, reject, acc: account(), limit });
          pump();
        }),
        // 提前开的那段用上了：没派出去的转成正经的活
        promote: (id) => {
          queue.push(...spares.filter((job) => job.task.spare === id));
          spares = spares.filter((job) => job.task.spare !== id);
        },
        // 不要了：没派出去的收回（已经在跑的让它跑完，没人等）
        drop: (id) => {
          const got = spares.filter((job) => job.task.spare === id);
          spares = spares.filter((job) => job.task.spare !== id);
          for (const job of got) job.reject(new Error('不要了'));
        },
        // 热身让路：没派出去的收回，在跑的不等了（那几个线程做完手上这一份就接新活，不用重开）
        clear: (why) => {
          for (const job of waiting.values()) job.gone = true; // 它们迟到的快照别画到玩家那张上；不从 waiting 里删，不然线程回话时认不出、收不回来
          for (const job of [...waiting.values(), ...queue.splice(0), ...spares.splice(0)]) job.reject(why);
        },
        // 发给每个开着的帮手线程（换引擎，engineApply）：排在它们后面的活之前处理
        post: (m) => {
          for (const w of workers) w.postMessage(m);
        },
        // 取消本轮生成：停掉所有帮手线程（正在跑的退火没法中途叫停，只能整个关掉），没做完的活都按出错退回；下次生成再新开
        stop: () => close(new Error('已停止'), true),
        // 暂停（排有带的超时，页面的 beltTimeout）：停掉帮手线程，手上没做完的活按派出的先后放回队列最前面，排图流程原地等着、算完的都留着；
        // 继续（resume，页面的「强制继续」）时重开同样多的帮手线程接着派。每份活的输入是定的，重做出来的一样，所以结果和不停一样
        pause: () => {
          if (paused || closed) return;
          paused = true;
          for (const watch of pauses) watch(true);
          for (const w of workers) w.terminate();
          workers = [];
          idle.length = 0;
          for (const job of waiting.values()) if (job.limit) clearTimeout(job.timer);
          queue.unshift(...[...waiting.values()].sort((a, b) => a.id - b.id));
          waiting.clear();
        },
        resume: () => {
          if (!paused || closed) return;
          paused = false;
          for (const watch of pauses) watch(false);
          try {
            for (let n = 0; n < size; n++) workers.push(spawn());
          } catch (error) {
            return close(error, true);
          }
          pump();
        },
        paused: () => paused,
        // 调度器的保险只计算活跃时间。取消会令未完成的任务退回，由调用方在 finally 解除订阅。
        onPause: (watch) => {
          pauses.add(watch);
          if (paused) watch(true);
          return () => pauses.delete(watch);
        },
      };
    } catch {
      for (const w of workers) w.terminate();
      workers.length = 0;
      pool = false;
    }
    return pool;
  }
  /** 帮手线程能不能用：发一个空活等回音。3 秒没等到，这一张先单线程排；机器忙、回得晚的，回来了下一张就用得上 */
  async function poolReady() {
    const p = makePool();
    if (!p) return null;
    if (!p.ok) {
      p.ping ??= p.run({ kind: 'ping' }).then(() => (p.ok = true), () => {});
      p.wait ??= Promise.race([p.ping, new Promise((r) => setTimeout(r, POOL_WAIT_MS))]);
      await p.wait;
      p.tried = true;
    }
    return p.ok ? p : null;
  }
  return { makePool, poolReady, now: () => pool };
}
