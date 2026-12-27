// 实验用。正常收工由固定的候选集、单张走线预算和试跑结果决定。保险触发时整批作废，不能拿先回来的部分作比较。
import { FOLD_WORK } from '../tuning.js';
import { flowVerdict } from '../flow-check.js';

/** guardMs 必填，没有量过慢机前不设生产默认值。每次生成（含欠产重排）共用一份记录。 */
export function foldBudget({ guardMs, work = FOLD_WORK }) {
  if (!Number.isInteger(guardMs) || guardMs < 1 || guardMs > 2147483647) throw Error('foldBudget.guardMs 必须是正整数毫秒，不能超过计时器上限');
  if (!Number.isFinite(work) || work <= 0) throw Error('foldBudget.work 必须是正数');
  return { guardMs, work, status: 'skipped', batches: 0, candidates: 0, folds: 0, retries: 0, flows: 0, routeWork: 0 };
}

/**
 * 和 foldMany 共用候选和派活接口。按输入序号收齐一批，再按面积、底图顺序、同底图的原始顺序逐张判断。
 * 主图及每张备选最多各叠一次，只有试跑明确不够时才补一次。重叠和收窄等单张任务内部规则由 foldLine 决定。
 * 回 {best, near}。超时、取消或派活失败都不保留局部赢家，后续交由调用方试跑平铺图。
 */
export async function foldByWork(first, next, pool, { cap, roof = cap, others, sizeOf, costOf = (x) => sizeOf(x.w, x.h), budget, halted, abort, onPause }) {
  if (!['skipped', 'complete'].includes(budget.status)) return {};
  budget.batches++;
  let end = pool.now() + budget.guardMs;
  let stopped = false;
  let inFlight = 0;
  const check = () => {
    if (stopped || halted() || pool.now() >= end) throw Error('本批叠带已停止');
  };
  // 限制在途任务数，避免挂在池子队尾的活拿到过期的剩余时限。下标与任务一一对应。
  async function batch(items, run) {
    let cursor = 0;
    const results = new Array(items.length);
    async function lane() {
      while (cursor < items.length) {
        check();
        const at = cursor++;
        inFlight++;
        try {
          results[at] = await run(items[at]);
          check();
        } finally {
          inFlight--;
        }
        if (results[at] == null) throw Error('叠带或试跑没有返回结果');
      }
    }
    await Promise.all(Array.from({ length: Math.min(items.length, pool.size) }, lane));
    return results;
  }
  const fold = async (ones, again) => {
    const results = await batch(ones, ({ task }) => {
      budget.folds++;
      if (again) budget.retries++;
      return pool.run({ ...task, cap, work: budget.work, workOnly: true, ms: end - pool.now(), trial: again, again });
    });
    for (const r of results) {
      budget.routeWork += r.routeWork ?? 0;
      budget.flows += r.innerFlows ?? 0;
    }
    return results;
  };
  async function choose() {
    const ones = [first];
    for (let i = 0; i < others; i++) {
      check();
      const one = await next();
      check();
      if (!one) break;
      ones.push(one);
    }
    budget.candidates += ones.length;
    const folds = await fold(ones, false);
    const candidates = folds.flatMap((r, at) => r.ok ? r.all.map((x) => ({ at, x, cost: costOf(x) })) : [])
      .filter(({ cost }) => cost < roof).sort((a, b) => a.cost - b.cost || a.at - b.at);
    const poor = new Set();
    let near = null;
    const nearer = (from, r) => {
      if (r && (!near || r.share > near.r.share)) near = { from, r };
    };
    for (const { at, x } of candidates) {
      const { flow, ...result } = x;
      if (!flow?.length) continue;
      // flowVerdict 取第一个合格种子的数，按完成顺序交给它会留下另一处随机性。
      const runs = await batch(flow, (job) => {
        budget.flows++;
        return pool.run(job);
      });
      const v = flowVerdict(runs);
      if (!v) throw Error('试跑种子不足以判断产量');
      const r = { ...result, share: v.share, rates: v.rates };
      const { from } = ones[at];
      if (v.ok) return { best: { from, r: { ...r, ok: true } }, near };
      poor.add(at);
      nearer(from, r);
    }
    const retry = ones.filter((_, at) => poor.has(at));
    const retried = await fold(retry, true);
    let best = null;
    for (const [i, r] of retried.entries()) {
      const { from } = retry[i];
      if (r.ok && costOf(r) < (best ? costOf(best.r) : roof)) best = { from, r };
      else if (!r.ok) nearer(from, r.near);
    }
    return { best, near };
  }

  let timer, unsubscribe, pausedAt = null, expired = false;
  // 线程无响应时也能回来。同步调用不能被 JS 计时器打断，任务内另按相同的截止时间检查，回话后也要再查。
  try {
    const alarm = new Promise((_, reject) => {
      const arm = () => {
        timer = setTimeout(() => {
          expired = true;
          reject(Error('叠带保险超时'));
        }, Math.max(0, end - pool.now()));
      };
      // 暂停时线程池会把在途任务收回，恢复后重派。不能在暂停期间关掉池子并擅自交平铺图。
      unsubscribe = onPause?.((paused) => {
        if (paused) {
          pausedAt = pool.now();
          clearTimeout(timer);
        } else {
          end += pool.now() - pausedAt;
          pausedAt = null;
          arm();
        }
      });
      if (pausedAt == null) arm();
    });
    const result = await Promise.race([choose(), alarm]);
    check();
    budget.routeWork = +budget.routeWork.toFixed(3);
    budget.status = 'complete';
    return result;
  } catch (e) {
    const timedOut = expired || pool.now() >= end;
    budget.status = halted() ? 'cancelled' : timedOut ? 'timeout' : 'error';
    if (budget.status === 'error') budget.reason = String(e?.message ?? e);
    if (inFlight && budget.status !== 'cancelled') abort?.();
    return {};
  } finally {
    stopped = true;
    unsubscribe?.();
    clearTimeout(timer);
  }
}
