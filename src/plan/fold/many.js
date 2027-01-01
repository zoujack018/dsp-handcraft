// 一道题叠几张（web/src/worker/fold.js 的 foldRun）：挑中的和几张备选分给帮手线程，留最小的、产量够的。
//
// 试跑很费时，只试跑手上最小的那张（几次一起派），有空着的帮手就先试着；它不够才轮到下一张，都不够再叠一遍、每张当场试跑。
import {
  FOLD_MANY_SETTLE as SETTLE, FOLD_MANY_GRACE as GRACE, FOLD_MANY_AFTER as AFTER, FOLD_MANY_LATE as LATE,
  FOLD_MANY_SPARE as SPARE, FOLD_MANY_MIN_MS,
} from '../tuning-live.js';
import { flowVerdict } from '../flow-check.js';
import { foldFirst, outdoes, whyNotAgain, whyNotFold, whyNotRoll } from '../pick.js';
import { bendsOf, better, rollable, rollTask } from './roll.js';

const ROLLS = {}; // 换着走法再走的，排在叠带、试跑后面
const LAST = {}; // 排在最后的活（idle、rival 派的）
const KEPT = {}; // 照原大小打磨的那张的试跑，和 LAST 一样排在最后，先来的先

/**
 * first 挑中的那张，next() 一张张给备选（回 Promise，没了给 null）：都是 { task 给 foldLine 的, from 调用方自己认的 }。
 * helpers { size 几个帮手, run(task) 派一份活、回 Promise, now() 现在几毫秒, sleep(ms) }；sizeOf(宽, 长) 一张占多少地（不给就是宽乘长），比 cap 小才要；costOf(x) 挑图时一张算多大（不给就是 sizeOf，调用方把带子也折进去），比 roof 小才要；ms 最多做多久；most 一张可指望的都没有时最多做多久（大图走得慢，多等一会儿多半就叠成了），不给就是 ms；others 最多叠几张备选；
 * rolls 喷涂的图叠好以后，最小那张换着走法再走（roll.js）最多几份，不给就不走：只用试跑剩下的帮手，收工时走到哪算哪。
 * halted() 不用做了（取消、热身让路）：没派的都不派，尽快收工。
 * plain 要交的那张照原大小、只把带子打磨短的活（同 first）：一上来就派给空着的帮手，叠不成就交它。idle 叫起来的时候先试跑它，它不够才轮到平铺的；rival 那回两张一起试跑。
 * idle(run)：叠带的都派完了、帮手还有空着的、手上又没有一张可指望的，就叫一声：多半叠不成，调用方可以先做叠不成时要的，用 run 派，排在最后；叠成了还没派的就不派了。
 * rival(run)：平铺的试跑（回 Promise：{ ok }，量不了是 null），和 idle 叫起来的是同一回。到点了最小的那张还在试跑，不扔它：反正要等平铺的，两边一起跑，平铺的够了再等它 after 毫秒。不给就只等 grace。
 * prepare(from, x, live)：x 的试跑派出去了，多半挑它：调用方可以趁试跑的工夫先做挑中它时要的。live() 说它还有没有指望；又叫了一声就是换了一张。
 * 返回 { best, near, poors, said, lost }：best 产量够的里最小的，near 都不够时出得最多的，都是 { from, r foldLine 给的 }，没有是空的；poors 试跑不够的几张（near 也在里面），平时那几分钟的产量会摆，要挑得再公平地量，还可能交它们，原因由调用方说；said 每份的下场，lost 叠成了没交的几张和原因（{ w, h, why }），都给控制台看
 */
export async function foldMany(first, next, helpers, { cap, roof = cap, ms, most = ms, grace = GRACE, settle = SETTLE, others = Infinity, halted = () => false, idle = () => {}, rival = null, plain = null, after = AFTER, rolls = 0, prepare = () => {}, sizeOf = (w, h) => w * h, costOf = (x) => sizeOf(x.w, x.h) }) {
  let best = null;
  let near = null;
  const poors = []; // 试跑不够的都记着
  const pool = queued(helpers, halted, () => !hopeful() && early().catch(() => {})); // 派的活被扔了的不用管
  const from = pool.now();
  // 后面 cap 会跟着手上最小的那张收紧，roof 不动：一样大的还要留着比先后
  let until = from + ms;
  const roomy = cap;
  const last = from + Math.max(ms, most);
  /** 手上有没有可指望的：叠成了、没试出不够 */
  const hopeful = () => found.some(({ x }) => !failed.has(x));
  const rest = (end) => Math.max(0, end - pool.now());
  const left = (more = 0) => (halted() || (done && !more) ? 0 : rest((hopeful() ? until : last) + more));
  const said = [];
  const lost = [];
  const lose = ({ w, h }, why) => lost.push({ w, h, why });
  const found = []; // 叠成的 { one 底下那张, at 它是第几张（挑中的是 0）, x { str, w, h, stats, untried, flow }, cost }
  const trials = new Map(); // x → { runs 试跑回来的几次, end 定下来的结果（Promise） }
  const failed = new Set(); // 试跑不够、量不了的 x
  let folding = true; // 还有没叠完的
  const ready = new Set(); // 叫过 prepare 的 x
  /** 试跑 x，试过的给上次那回。likely：多半挑它 */
  const trialOf = (x, one, likely = true) => {
    if (!trials.has(x)) {
      const runs = [];
      const end = trial(x.flow, { size: pool.size, run: (t) => pool.run(t, x) }, runs).catch(() => null).then((v) => {
        if (!v?.ok) failed.add(x);
        pool.drop(x);
        if (v?.ok && folding) for (const l of [KEPT, LAST]) pool.drop(l); // 叠完以后别扔：可能已经到点、交不了这张，还得靠平铺的
        return v;
      });
      trials.set(x, { runs, end });
    }
    if (likely && !ready.has(x)) {
      ready.add(x);
      prepare(one.from, x, () => !failed.has(x));
    }
    return trials.get(x).end;
  };
  // 照原大小打磨的那张。叠成了一张就把它没派的试跑扔了（drop(KEPT)），后来又要用就重新试
  let kept = null;
  let whole = null; // 它做好的样子
  let keeping = null;
  let over = false; // 交图了：还没回来的回来也不用管
  const keep = () => (keeping ??= Promise.resolve(kept).then((k) => {
    if (!k || over || halted()) return { ok: false };
    if (!hopeful() && !best) prepare(k.one.from, k.x, () => !hopeful() && !best);
    return trial(k.x.flow, { size: pool.size, run: (t) => pool.run(t, KEPT) }, []);
  }).catch((e) => (e?.cut ? (keeping = null) : { ok: false }))); // 是扔掉的才重新试，出错的不再试
  const late = (task) => pool.run(task, LAST);
  let level = null; // 平铺的试跑，和 idle 叫起来的是同一回
  let back = 0; // 它第几毫秒回来的
  let tell;
  const heard = new Promise((go) => (tell = go)); // 它回来了
  const flatly = () => (level ??= Promise.resolve(versus(late)).catch(() => null).then((v) => {
    back = pool.now();
    tell(v);
    return v;
  }));
  /** 多半叠不成，帮手有空：先试跑照原大小打磨的，它不够再轮到平铺的 */
  const early = async () => {
    if (kept && ((await keep())?.ok || over || best || halted() || !keeping)) return;
    await idle(late);
  };
  /** 到点了还没定：平铺的和照原大小打磨的一起试跑，有一张够了就回，都不够等都回来 */
  const either = () => {
    if (!kept) return flatly();
    return new Promise((go) => {
      const mine = keep();
      flatly().then((v) => (v?.ok === false ? mine.then((k) => go(k?.ok ? k : v)) : go(v)));
      mine.then((k) => k?.ok && go(k));
    });
  };
  let lead = null; // 手上最小的那张，试出不够的不算
  const nearer = (from, r) => {
    const one = { from, r };
    poors.push(one);
    if (outdoes(r.share, near?.r.share)) near = one;
  };

  /** 叠一张；出错了只丢这一张 */
  const fold = ({ task }, how) => pool.run(() => ({ ...task, cap, ms: rest(until), most: left(), ...how })).catch((e) => ({ ok: false, why: `出错：${e.message}` }));
  let asked = 0;
  const take = async () => {
    const at = ++asked;
    const one = await next();
    return one && { ...one, at };
  };
  let done = false; // 有一张能用，别的不等了
  let enough; // 不等没叠完的了：它们自己到点会停，回来也没人看
  const settled = new Promise((go) => (enough = () => {
    if (folding) rolled(); // 走到哪算哪
    done = true;
    go();
  }));
  let roll = null; // 照手上最小的那张换着走法再走：{ top 那张, x 现在最省的, runs 派了几份, end 都做完了 }
  /** 闲着的帮手照 top 换着走法再走，接着最省的那张往下走。换了一张就不做原来的了 */
  const rollOn = (top) => {
    if (!rollable(top.x) || !rolls || top.rolled || roll?.top === top) return;
    pool.drop(ROLLS);
    const me = (roll = { top, x: top.x, runs: 0 });
    const spin = async () => {
      while (roll === me && folding && !halted() && !failed.has(top.x) && me.runs < rolls) {
        const seed = ++me.runs;
        const r = await pool.run(() => ({ ...rollTask(top.one.task, me.x, seed), cap: roomy, ms: rest(until) }), ROLLS).catch(() => null);
        const [x] = r?.ok ? r.all : [];
        if (x?.again && better(x, me.x)) me.x = x;
      }
    };
    me.end = Promise.all(Array.from({ length: Math.min(rolls, pool.size) }, spin)).then(() => roll === me && folding && rolled());
  };
  /** 换着走法省下来了：顶替原来那张，马上去试跑 */
  const rolled = () => {
    const { top, x } = roll ?? {};
    if (!top || x === top.x || top.rolled || failed.has(top.x) || halted()) return;
    top.rolled = true;
    const cost = costOf(x) + bendsOf(x);
    const no = whyNotRoll(cost, top.cost);
    if (no) return void lose(x, no);
    said.push(`${x.w}×${x.h} 带子 ${top.x.stats.belts} → ${x.stats.belts}`);
    found.push({ ...top, x, cost });
    look();
  };
  /** 试跑手上最小的那张：够了再等别的一会儿就收工，不够就换下一张 */
  const look = () => {
    const [top] = found.filter(({ x }) => !failed.has(x)).sort(foldFirst);
    if (!top || top === lead) return;
    lead = top;
    pool.want(top.x);
    const tried = trialOf(top.x, top.one);
    rollOn(top); // 试跑先派，剩下的帮手才换着走法
    tried.then((v) => {
      if (!v?.ok) return void (folding && look());
      cap = Math.min(cap, sizeOf(top.x.w, top.x.h)); // 后派的照它要
      const wait = typeof settle === 'function' ? settle(pool.now() - from, top.x) : settle;
      const most = last > until ? rest(until + LATE) : Infinity; // 还没走通的拖到 last 才回，不等它们
      if (Math.min(wait, most) < Infinity) pool.sleep(Math.min(wait, most)).then(enough);
    });
  };
  const lane = async (one) => {
    for (; one && left(); one = await take()) {
      const r = await fold(one, { trial: false });
      if (!folding || halted()) return; // 已经收工了、不用做了
      said.push(r.ok ? `${r.all[0].w}×${r.all[0].h}` : r.why);
      if (!r.ok) continue;
      for (const x of r.all) {
        const cost = costOf(x);
        const no = whyNotFold(cost, roof);
        if (no) lose(x, no);
        else found.push({ one, at: one.at, x, cost: cost + bendsOf(x) });
      }
      look();
    }
  };
  const lanes = [lane({ ...first, at: 0 }), ...Array.from({ length: Math.min(others, pool.size - 1) }, async () => lane(await take()))];
  if (plain) kept = fold(plain, { trial: false }).then((r) => {
    const [x] = r.ok ? r.all : [];
    const no = x && whyNotFold(costOf(x), roof);
    if (no) lose(x, no);
    if (!x || no) return null;
    whole = x;
    return { one: { ...plain, at: 0 }, x };
  });
  const folded = Promise.all(lanes).then(async () => {
    for (let last = null; roll && roll !== last; ) await (last = roll).end; // 又换了一张的接着等
  });
  await Promise.race([settled, folded]);
  folding = false;
  pool.drop(ROLLS);
  if (last > until) until = Math.min(last, Math.max(until, pool.now())); // 拖过了点才叠完：后面的宽限从现在算
  found.sort(foldFirst);
  // 叠完了，最小那张还在试跑：帮手有空的，后面几张也先试着（照先后，一起试几张看还坐得下几张），它不够时马上有得换。大线试跑一张要半秒，等它不够了再试下一张就到点了。
  // 小线几毫秒就试完，隔一会儿再说
  const spare = async () => {
    if (best || done) return;
    pool.spare();
    const others = found.filter(({ x }) => x !== lead?.x);
    const lane = async () => {
      while (others.length && !best) {
        const { one, x } = others.shift();
        if (!failed.has(x) && (await trialOf(x, one, false))?.ok) others.length = 0; // 后面的比它大，用不着了
      }
    };
    const seats = Math.floor(pool.size / (found[0].x.flow?.length || 1)) - 1;
    await Promise.all(Array.from({ length: Math.max(1, seats) }, lane));
  };
  if (!done && pool.size > 1 && found.length > 1) pool.sleep(SPARE).then(spare);
  const versus = rival && pool.size > 1 ? rival : null; // 只有一个线程的两边跑不到一起
  let flat = null;
  /** 等试跑等到头：有一张够了的（等着的时候才够也算）最多再等 grace；不然到点以后和平铺的比，平铺的不够就一直等下去（试跑自己会完） */
  const patience = async (time) => {
    if (done || !versus) return void (await pool.sleep(time));
    const race = pool.sleep(left()).then(() => {
      if (over || halted() || best) return null; // 睡着的工夫已经定了、交了
      return (flat ??= either().then((f) => (f?.ok === false ? new Promise(() => {}) : pool.sleep(after))));
    });
    await Promise.race([race, settled.then(() => pool.sleep(grace))]);
  };
  const poor = new Set(); // 哪几张底图叠完都不够
  let picked = null; // 够产、要交的 x
  const blank = new Set(); // 没量出来的 x：量不了，或者回来的几次还定不下来
  for (const { one, x } of found) {
    const time = done ? Math.min(grace, left(grace)) : left(grace);
    if ((time < FOLD_MANY_MIN_MS || done) && !trials.has(x)) continue; // 到点了、不等了：只看早就派过的
    if (time >= FOLD_MANY_MIN_MS || (versus && !done)) pool.want(x);
    const v = (await Promise.race([trialOf(x, one), patience(time).then(() => null)])) ?? verdictOf(trials.get(x).runs);
    if (!v) {
      blank.add(x);
      continue;
    }
    const { flow, again, bends, ...rest } = x;
    const r = { ...rest, share: v.ok ? 1 : v.share, rates: v.rates, full: v.full, curve: v.curve };
    if (v.ok) {
      picked = x;
      best = { from: one.from, r: { ok: true, ...r } };
      break;
    }
    poor.add(one);
    nearer(one.from, r);
  }
  const at = found.findIndex(({ x }) => x === picked);
  for (const [i, { x }] of found.entries()) if (x !== picked && !poors.some(({ r }) => r.str === x.str)) lose(x, blank.has(x) ? '没量出产量' : picked && i > at ? '不比交的那张省' : '没来得及试跑');
  let least = roof;
  if (!best)
    await Promise.all([...poor].map(async (one) => {
      if (!left() || !rest(until)) return; // 过了点的一上来就停，不用派
      const r = await fold(one, { again: true });
      const no = r.ok && whyNotAgain(costOf(r), least);
      if (r.ok && !no) {
        if (best) lose(best.r, '又叠出更省的');
        least = costOf(r);
        cap = Math.min(cap, sizeOf(r.w, r.h));
        best = { from: one.from, r };
      } else {
        if (no) lose(r, no);
        if (r.near) nearer(one.from, r.near);
      }
    }));
  // 都不成：交照原大小打磨的那张。到点了平铺的也一起试跑：它够了再等 grace，量不了再等 after，它也不够就等到底
  if (!best && kept && !halted()) {
    const never = new Promise(() => {});
    // 到点才去叫平铺的；前面叫过、回来了的不用等到点。宽限从它回来那刻算，前面等过的不再给一遍
    const start = async () => {
      const f = await Promise.race([heard, pool.sleep(left()).then(() => (over || halted() ? never : flatly()))]);
      return f?.ok === false ? never : pool.sleep(Math.max(0, back + (f ? grace : after) - pool.now()));
    };
    const tired = versus ? start() : never;
    const k = await Promise.race([kept, tired.then(() => null)]);
    const v = k && (await Promise.race([keep(), tired.then(() => null)]));
    if (v && !halted()) {
      const { flow, again, bends, ...rest } = k.x;
      const r = { ...rest, share: v.ok ? 1 : v.share, rates: v.rates, full: v.full, curve: v.curve };
      if (v.ok) best = { from: k.one.from, r: { ok: true, ...r } };
      else if (v.share != null) nearer(k.one.from, r); // 不够的也比比谁出得多
    }
  }
  if (whole && ![best, ...poors].some((x) => x?.r.str === whole.str)) lose(whole, best ? '叠成的够产了' : '没量出产量');
  over = true;
  pool.close(best ? null : LAST);
  return { best, near, poors, said, lost };
}

/** 回来的几次能不能定：有一次量不了就不能 */
const verdictOf = (runs) => (runs.every(Boolean) ? flowVerdict(runs) : null);

/** 试跑一张，回来的记进 runs：几份活一起派，够了就不等剩下的，不够的跑完才知道最多出多少；没有别的帮手时一份接一份。量不了返回 null */
async function trial(tasks, pool, runs) {
  if (!tasks) return null;
  if (pool.size < 2) {
    for (const t of tasks) {
      runs.push(await pool.run(t));
      const v = verdictOf(runs);
      if (v?.ok || !runs.at(-1)) return v;
    }
    return verdictOf(runs);
  }
  return new Promise((ok, bad) => {
    for (const t of tasks)
      pool.run(t).then((r) => {
        runs.push(r);
        const v = verdictOf(runs);
        if (v?.ok || runs.length === tasks.length) ok(v);
      }, bad);
  });
}

/**
 * 帮手忙得过来才派：叠带的先，空出来的才给试跑，只派 want 说的那张的（被比下去、还没开始的先不派），再空才轮到换着走法的（ROLLS），然后 KEPT、LAST 的，叠完了（spare）还空着才轮到别的几张；什么都没得派了叫一声 idle。
 * run(task, x)：叠带的给函数，派出去那一刻才算还剩多少时间；试跑的 x 是哪张。drop(x)：那张没派的不要了。close(x)：收工，往后只派 x 的。
 * 不要了的一律当场退回（回一个错），不能不出声：有人在等
 */
function queued(pool, halted, idle) {
  let wait = [];
  let busy = 0;
  let wanted = null;
  let only; // 收工以后还派谁的
  let spare = false; // 叠完了：帮手空着时，不是 want 说的那张也派
  const cut = (no) => {
    const out = wait.filter(no);
    wait = wait.filter((w) => !out.includes(w));
    for (const w of out) w.bad(Object.assign(new Error('用不着了'), { cut: true }));
  };
  const go = () => {
    if (halted()) cut(() => true);
    else if (only !== undefined) cut((w) => !w.x || w.x !== only);
    while (busy < pool.size) {
      const w = wait.find((w) => !w.x) ?? wait.find((w) => w.x === wanted) ?? wait.find((w) => w.x === ROLLS) ?? wait.find((w) => w.x === KEPT || w.x === LAST) ?? (spare ? wait[0] : null);
      if (!w) return void pool.sleep(0).then(() => busy < pool.size && !wait.length && only === undefined && !halted() && idle()); // 刚做完的那份还没人看过，等一下再说有没有指望
      wait = wait.filter((o) => o !== w);
      busy++;
      pool.run(typeof w.task === 'function' ? w.task() : w.task).then(w.ok, w.bad).finally(() => {
        busy--;
        go();
      });
    }
  };
  return {
    size: pool.size, now: () => pool.now(), sleep: (ms) => pool.sleep(ms),
    run: (task, x = null) => new Promise((ok, bad) => {
      wait.push({ task, x, ok, bad });
      go();
    }),
    want: (x) => {
      wanted = x;
      go();
    },
    drop: (x) => {
      cut((w) => w.x === x);
      go();
    },
    spare: () => {
      spare = true;
      go();
    },
    close: (x) => {
      only = x;
      go();
    },
  };
}
