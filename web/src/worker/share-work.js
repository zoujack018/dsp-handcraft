// 大图的一块在一个帮手线程里从头做到尾。别的帮手闲着时，这一块把自己的退火、收尾、试跑分给它们做（块多、都忙着时没人来领，还是自己做）。
// 谁做哪份由后台线程定（helper-pool.js 的 parts），两头都不会抢到同一份。各份的输入是定的、按编号收，所以和一个线程挨个做完的图一字不差。
//   帮手 → 后台：{ id 这一块的活, part: { add 第几份, task } | { ready: 1 } 手上没活了，要一份自己做 | { on: [第几份] } 提前派的用上了 | { off: [第几份] } 不要了 }
//   后台 → 帮手：{ type: 'part', id, give 自己做第几份（没有剩的是 null）} | { type: 'part', id, n 第几份, result 别人做完的 } | { type: 'part', id, n, bad: 1 } 别人没做成
import { runTask } from '../../../src/plan/tasks.js';
import { SHARE_SIZE } from '../../../src/plan/tuning.js';

const open = new Map(); // 活的编号 → 这一块的那几份

/**
 * 给一块用的池子：{ size, run } 照 helper-pool.js 的，排图用。不给 promote、drop：那样排图会提前开下一段、提前收尾（src/plan/index.js 的 driveAsync），
 * 占着别的块要用的帮手，没人来领时还会干等。later 是带这两样的一份，只给试跑用。end 收尾：没做的都不要了
 */
export function shareWork(id, post = (m) => self.postMessage(m)) {
  const jobs = new Map(); // 第几份 → { task, resolve, reject }，做完就删
  let seq = 0;
  let asked = false; // 问过要一份，还没回
  let ended = false;
  const send = (part) => post({ id, part });
  const ask = () => {
    if (asked || ended || ![...jobs.values()].some((j) => !j.task.spare)) return;
    asked = true;
    send({ ready: 1 });
  };
  const done = (n, settle) => {
    const job = jobs.get(n);
    if (!job) return; // 不要了的
    jobs.delete(n);
    settle(job);
  };
  const own = (n) => done(n, (job) => {
    try {
      job.resolve(runTask(job.task));
    } catch (e) {
      job.reject(e);
    }
  });
  open.set(id, ({ give, n, bad, result }) => {
    if (n != null) {
      if (bad) own(n); // 那个帮手出错了：自己做
      else done(n, (job) => job.resolve(result));
    } else {
      asked = false;
      if (give != null) own(give);
    }
    setTimeout(ask); // 等上一份的结果有人接了、该派的都派了再要
  });
  const off = (list) => {
    if (list.length) send({ off: list });
    for (const n of list) done(n, (job) => job.reject(new Error('不要了')));
  };
  const spares = (tag) => [...jobs].filter(([, j]) => j.task.spare === tag).map(([n]) => n);
  const run = (task) => new Promise((resolve, reject) => {
    const n = ++seq;
    jobs.set(n, { task, resolve, reject });
    send({ add: n, task });
    ask();
  });
  const later = {
    run,
    promote: (tag) => {
      const list = spares(tag);
      for (const n of list) jobs.get(n).task = { ...jobs.get(n).task, spare: undefined };
      if (list.length) send({ on: list });
      ask();
    },
    drop: (tag) => off(spares(tag)),
  };
  return {
    size: SHARE_SIZE,
    run,
    later,
    end: () => {
      ended = true;
      off([...jobs.keys()]);
      open.delete(id);
    },
  };
}
/** 帮手线程收到后台回的话 */
export const shareReply = (msg) => open.get(msg.id)?.(msg);
