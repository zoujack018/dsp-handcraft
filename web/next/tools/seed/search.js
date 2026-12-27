// 往后一段一段（200 个）交给几个后台线程（web/src/seed-worker.js，新旧两版同一份），找到 10 个、看完一圈、找满 5 分钟或点「停下」为止；
// 条件没变、种子还在上次找过的那段里，就接着上次停的地方往后找，结果接在后面。
// 改条件只查随页面打包的样本表，后台线程只在「往后找」时启动。
import { scanRange } from '../../../src/seed-scan.js';
import { createProbabilities } from '../../../src/seed-probability.js';
import { wishNow, wishActive, resultLine } from './conds.js';

export const CHUNK = 200;
export const CAP = 10; // 点一次最多找这么多个就先停（用户 12/10）
const TIME_CAP = 5 * 60 * 1000; // 点一次最多找 5 分钟
const SPAN = 100000000;
const TELL = 250; // 搜索进度最多这么多毫秒换一次字
const THREADS = Math.max(1, Math.min(6, Math.floor((globalThis.navigator?.hardwareConcurrency || 4) / 2))); // 大约是性能核的个数

/**
 * ctx() 回现在的 { seed, starCount, wish }；worker 是后台线程文件的地址（打包出来的 nx:seed）；onChange() 结果、状态、概率变了
 */
export function createSearch({ ctx, worker, onChange }) {
  const search = { key: '', wish: null, start: 0, end: 0, results: [], run: null, done: false };
  const pool = [];
  let workersUnavailable = false;
  const probs = createProbabilities();
  globalThis.dsphcProb = probs.history;
  let runs = 0;
  let telling = 0;
  /** 数字在变：隔一会儿告诉页面一次（结果、开始、收尾照样马上 onChange） */
  const tell = () => { telling ||= setTimeout(() => { telling = 0; onChange(); }, TELL); };

  function fillPool() {
    if (!worker || workersUnavailable || typeof Worker !== 'function') return pool;
    try {
      while (pool.length < THREADS) {
        const wk = new Worker(worker);
        wk.onerror = (e) => {
          e.preventDefault?.();
          workersUnavailable = true;
          for (const w of pool) {
            w.onmessage = w.onerror = null;
            w.terminate();
          }
          pool.length = 0;
          wk.onErr?.(e);
        };
        pool.push(wk);
      }
    } catch {
      for (const wk of pool) wk.terminate();
      pool.length = 0;
      workersUnavailable = true;
    }
    return pool;
  }

  function start() {
    const { seed, starCount, wish } = ctx();
    if (search.run || !wishActive(wish)) return false;
    const w = wishNow(wish);
    const key = JSON.stringify([w, starCount]);
    const offset = (n) => (n - search.start + SPAN) % SPAN;
    const cont = key === search.key && search.results.length < 400 && offset(seed + 1) <= offset(search.end);
    const from = cont ? search.end : (seed + 1) % 100000000;
    if (!cont) {
      search.key = key;
      search.wish = w;
      search.start = from;
      search.results = [];
    }
    const total = Math.ceil(SPAN / CHUNK);
    const run = { id: ++runs, from, total, next: 0, flushed: 0, got: new Map(), found: 0, last: -1, t0: performance.now(), starCount, wish: w };
    search.run = run;
    search.done = false;
    onChange();
    const job = (i) => ({ run: run.id, id: i, from: (from + i * CHUNK) % 100000000, count: CHUNK, starCount: run.starCount, wish: run.wish });
    const timeUp = () => performance.now() - run.t0 > TIME_CAP;
    const take = () => {
      if (search.run !== run || run.next >= total) return -1;
      if (!timeUp()) return run.next++;
      if (run.flushed >= run.next) finish(run);
      return -1;
    };
    const got = (i, found) => {
      if (search.run !== run) return false;
      run.got.set(i, found);
      const had = run.found;
      while (run.got.has(run.flushed) && run.found < CAP) {
        for (const r of run.got.get(run.flushed)) {
          if (run.found >= CAP) break;
          search.results.push({ ...r, starCount: run.starCount, line: resultLine(r, run.wish) });
          run.found++;
          run.last = r.seed;
        }
        run.got.delete(run.flushed);
        run.flushed++;
      }
      if (run.found >= CAP || run.flushed >= total || (run.flushed >= run.next && timeUp())) finish(run);
      else if (run.found > had) onChange();
      else tell();
      return search.run === run;
    };
    const workers = fillPool();
    for (const wk of workers) {
      const feed = () => {
        const i = take();
        if (i >= 0) wk.postMessage(job(i));
      };
      wk.onmessage = (e) => {
        if (e.data.run !== run.id) return;
        if (got(e.data.id, e.data.found)) feed();
      };
      wk.onErr = () => {
        if (search.run !== run) return;
        run.got.clear();
        run.next = run.flushed;
        setTimeout(step, 0);
      };
      feed();
    }
    if (!workers.length) step();
    function step() {
      const i = take();
      if (i < 0) return;
      const j = job(i);
      if (got(i, scanRange(j.from, j.count, j))) setTimeout(step, 0);
    }
    return true;
  }
  /** 收尾：下次从这次看到的地方接着找（够 10 个时从第 10 个后面接） */
  function finish(run) {
    search.run = null;
    search.done = true;
    search.end = run.found >= CAP ? (run.last + 1) % 100000000 : (run.from + run.flushed * CHUNK) % 100000000;
    probs.searched(run, CHUNK, TIME_CAP);
    onChange();
  }
  const stop = () => search.run && finish(search.run);
  /** 条件或恒星数换了，旧列表和续找位置一起作废。迟到的回信也过不了 got 的检查。 */
  function invalidate() {
    const { starCount, wish } = ctx();
    if (!search.key || search.key === JSON.stringify([wishNow(wish), starCount])) return;
    Object.assign(search, { key: '', wish: null, results: [], run: null, done: false });
  }
  function changed() {
    invalidate();
    onChange();
  }
  function prob() {
    const { starCount, wish } = ctx();
    return probs.read(starCount, wish);
  }
  /** 正在找的这次已经看了多少个种子 */
  const checked = () => (search.run ? search.run.flushed * CHUNK : 0);

  return { search, start, stop, changed, resized: changed, prob, checked };
}
