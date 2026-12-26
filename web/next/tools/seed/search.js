// 往后找种子、算概率：照旧版 web/src/seed-app.js 原样搬来（那个文件冻结，新版不引它）。
// 往后一段一段（200 个）交给几个后台线程（web/src/seed-worker.js，新旧两版同一份），找到 10 个、看完一圈、找满 5 分钟或点「停下」为止；
// 条件没变、种子还在上次找过的那段里，就接着上次停的地方往后找，结果接在后面。
// 概率只粗略估一下（用户 12/25「选完一条需求之后会算卡很久……概率模糊一点就行」）：对一串固定的种子直接数（seed-probability.js），
// 碰到 40 个符合的、或者算满 2 秒就停，最多用两个线程；原来一点就占 6 个线程算 20 秒、左栏一秒重画几百次。找种子的时候让给找种子
import { scanRange } from '../../../src/seed-scan.js';
import { probabilityKey, sampleMatches, probabilityStats, chanceWithin, addProbabilityBatch } from '../../../src/seed-probability.js';
import { wishNow, wishActive, resultLine } from './conds.js';

export const CHUNK = 200;
export const CAP = 10; // 点一次最多找这么多个就先停（用户 12/10）
const TIME_CAP = 5 * 60 * 1000; // 点一次最多找 5 分钟
const SPAN = 100000000;
const PROB_N = 1000000;
const PROB_MIN = 300; // 看过这么多个才写
const PROB_ENOUGH = 40; // 碰到这么多个符合的就够了（差两成左右）
const PROB_BATCH = 100;
const PROB_TIME = 2000;
const TELL = 250; // 找的时候、算概率的时候，页面最多这么多毫秒换一次字
const THREADS = Math.max(1, Math.min(6, Math.floor((globalThis.navigator?.hardwareConcurrency || 4) / 2))); // 大约是性能核的个数
const PROB_THREADS = Math.min(2, THREADS);

/** 粗略的数：1、1.5、2、3……9 再乘 10 的几次方 */
const rough = (v) => {
  const mag = 10 ** Math.floor(Math.log10(v)), m = v / mag;
  return Number(((m < 1.25 ? 1 : m < 1.75 ? 1.5 : Math.round(m)) * mag).toPrecision(2));
};

/** 概率写成「概率约 20‱」；一个没碰到写「概率不到 4‱」；悬停看抽样多少、区间（同旧版 renderProb） */
export function probText(stats) {
  if (!stats) return { text: '', tip: '随便一个种子满足这些条件的概率' };
  const permyriad = (p) => Number((10000 * p).toPrecision(2));
  let text;
  if (!stats.hits) {
    const up = 10000 * stats.upper;
    const mag = 10 ** Math.floor(Math.log10(up));
    text = `概率不到 ${Number((Math.ceil(up / mag - 1e-9) * mag).toPrecision(1))}‱`;
  } else text = `概率约 ${rough(10000 * stats.estimate)}‱`;
  return { text, tip: `抽样 ${stats.tested} 个，符合 ${stats.hits} 个；约 95% 采样区间 ${permyriad(stats.lower)}–${permyriad(stats.upper)}‱` };
}

/**
 * ctx() 回现在的 { seed, starCount, wish }；worker 是后台线程文件的地址（打包出来的 nx:seed）；onChange() 结果、状态、概率变了
 */
export function createSearch({ ctx, worker, onChange }) {
  const search = { key: '', wish: null, start: 0, end: 0, results: [], run: null, done: false };
  const pool = [];
  let workersUnavailable = false;
  const probs = new Map();
  let probOn = false;
  let runs = 0;
  let telling = 0;
  /** 数字在变：隔一会儿告诉页面一次（结果、开始、收尾照样马上 onChange） */
  const tell = () => { telling ||= setTimeout(() => { telling = 0; onChange(); }, TELL); };

  /** 后台线程开到 n 个（算概率两个就够，找种子才全开） */
  function fillPool(n = THREADS) {
    if (!worker || workersUnavailable || typeof Worker !== 'function') return pool;
    try {
      while (pool.length < n) {
        const wk = new Worker(worker);
        wk.onmessage = (e) => (e.data.kind === 'prob' ? probGot(wk, e.data) : wk.onScan?.(e));
        wk.onerror = (e) => {
          e.preventDefault?.();
          // 失败的在途采样放回队列；改用页面计算
          workersUnavailable = true;
          for (const w of pool) {
            const job = w.probJob;
            const p = job && probs.get(job.key);
            if (p) p.retry.push(job);
            w.onmessage = w.onerror = null;
            w.terminate();
          }
          pool.length = 0;
          wk.onErr?.(e);
          probFeed();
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
      wk.onScan = (e) => {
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
    onChange();
    if (probOn) startProb(); // 找种子时概率停着，两秒早过了：重新给两秒，不然数一直空着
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
    startProb();
  }
  /** 恒星数换了：概率另算一份（碰过找种子那块才算，同旧版 renderProb(probOn)） */
  function resized() {
    invalidate();
    onChange();
    if (probOn) startProb();
  }

  function probOf() {
    const { starCount, wish } = ctx();
    const w = wishNow(wish);
    const key = probabilityKey(starCount, w);
    if (!probs.has(key)) {
      if (probs.size >= 24) probs.delete(probs.keys().next().value);
      probs.set(key, { key, starCount, wish: w, tested: 0, hits: 0, next: 0, until: 0, cpuMs: 0, pending: new Map(), retry: [] });
    }
    return probs.get(key);
  }
  function probTake(p, count = PROB_BATCH) {
    if (performance.now() > p.until || (p.hits >= PROB_ENOUGH && p.tested >= PROB_MIN)) return null;
    if (p.retry.length) {
      const job = p.retry.shift();
      if (job.count > count) {
        p.retry.unshift({ ...job, from: job.from + count, count: job.count - count });
        return { ...job, count };
      }
      return job;
    }
    if (p.next >= PROB_N) return null;
    const from = p.next;
    count = Math.min(count, PROB_N - from);
    p.next += count;
    return { kind: 'prob', key: p.key, from, count, starCount: p.starCount, wish: p.wish };
  }
  function probFeed() {
    if (!probOn || search.run || !wishActive(ctx().wish)) return;
    const p = probOf();
    const workers = fillPool(PROB_THREADS);
    if (workers.length) {
      for (const wk of workers.slice(0, PROB_THREADS)) {
        if (wk.probBusy) continue;
        const job = probTake(p);
        if (!job) break;
        wk.probBusy = true;
        wk.probJob = job;
        wk.postMessage(job);
      }
      return;
    }
    if (probFeed.busy) return;
    const job = probTake(p, 10);
    if (!job) return;
    probFeed.busy = true;
    setTimeout(() => {
      const t0 = performance.now();
      const hits = sampleMatches(job.from, job.count, job);
      addProbabilityBatch(p, { ...job, hits, ms: performance.now() - t0 });
      probFeed.busy = false;
      tell();
      probFeed();
    }, 0);
  }
  function probGot(wk, data) {
    wk.probBusy = false;
    wk.probJob = null;
    const p = probs.get(data.key);
    if (p && addProbabilityBatch(p, data)) tell();
    probFeed();
  }
  /** 开始（接着）算现在这组条件的概率：每次碰一下给 2 秒 */
  function startProb() {
    probOn = true;
    if (!wishActive(ctx().wish)) return;
    probOf().until = performance.now() + PROB_TIME;
    probFeed();
  }
  /** 现在这组条件的概率和提醒：{ text, tip, warn } */
  function prob() {
    const { starCount, wish } = ctx();
    const on = wishActive(wish);
    const p = on ? probs.get(probabilityKey(starCount, wishNow(wish))) : null;
    const stats = p && p.tested >= PROB_MIN ? probabilityStats(p.hits, p.tested) : null;
    let warn = '';
    if (stats && p.cpuMs > 0) {
      const speed = (p.tested / (p.cpuMs / 1000)) * (pool.length ? THREADS : 1);
      if (chanceWithin(stats.upper, speed * (TIME_CAP / 1000)) < 0.5) warn = '很难找：点一次「往后找」多半找不到，放宽一两样试试';
    }
    return { ...probText(stats), warn };
  }
  /** 正在找的这次已经看了多少个种子 */
  const checked = () => (search.run ? search.run.flushed * CHUNK : 0);

  // 调试：控制台里看概率算到哪了（同旧版 dsphcProb）
  globalThis.dsphcProb = () => [...probs.values()].map((p) => ({ key: p.key, starCount: p.starCount, seeds: p.tested, hits: p.hits, cpuMs: p.cpuMs, ...probabilityStats(p.hits, p.tested) }));

  return { search, start, stop, changed, resized, startProb, prob, checked };
}
