// 规划入口：计算结果 -> 生产图 -> 摆放搜索 -> 候选布局逐个做后处理（接物流站、高架落地、供电）-> 按最终指标挑一个
//
// 搜索（place.js + route.js）只管紧凑的生产区；后处理是一层层独立的步骤，作用在搜索留下的几个候选上，
// 最后按「面积 + 传送带」和空间利用率挑：利用率达标（默认 TARGET_SPACE）的候选里挑代价最小的。
//
// 流程写成一个生成器 planSteps：要搜索、要做后处理时 yield 一个请求，由驱动去执行。
//   planLine       单线程驱动：请求就地执行（测试、命令行 --threads 1、网页没有帮手线程时）。
//   planLineAsync  多线程驱动：搜索的各轮退火、各个候选的后处理分给线程池并行（网页、命令行默认、考卷）。
// 没有时间上限时，两种驱动的结果一致；只剩候选存档满了以后、代价并列的候选留哪个可能不同（见 docs/known-issues.md）。
import { carveGroup } from './carve.js';
import { deliveryLayout } from './deliver.js';
import { hash128 } from './digest.js';
import { finishOne, rerouteTail } from './finish-one.js';
import { finishCountOf } from './frame-candidates.js';
import { planFrame, stationOption, withResume } from './frame.js';
import { buildGraph } from './graph.js';
import { isLanky } from './layout/shared.js';
import { keepMemos, adoptCands, cachedRank, mergeRounds, optimize, precompute, rankCands } from './place.js';
import { DEFAULTS as ROUTE_DEFAULTS, route } from './route.js';
import { engineMode, openFinish, openLayout, rustFinish, rustOptimize, rustTask } from './rust-engine.js';
import { explainSorters } from './sorter-advice.js';
import { AGAIN_SEED, ARCHIVE, AUTO_SEGMENTS, BELT_SLACK, BREATHE_MS, FRESH_SEED, MASTER_RESERVE, MORE_BOOK, MORE_CHECK_MS, MORE_DRY_MS, MORE_GAIN,
    MORE_MIN_WIDTH, MORE_REPEATS, MORE_SEED, MORE_SHAPES, MORE_TAIL_MS, MORE_TRIAL_MS, ORIENT_MIN_MS, PILE_LADDER, PLAN_HANDOFF as HANDOFF,
    PLAN_HEADROOM_MS, ROUND_LANES, ROUND_MIN_MS, SEARCH_RESTARTS, SEARCH_SEED, SPLIT_AREA, SPLIT_THREADS, STARTS_SEED, STARTS_THREADS, TARGET_SPACE, TRY_AREA, TWIN_SHARE } from './tuning-live.js';
import { addCounts, snapWork, workSince, zeroWork } from './work.js';

export { stationOption } from './frame.js';
export { finishOne, finishTail, rerouteTail } from './finish-one.js';
export { extendPorts } from './deliver.js';
export { TARGET_SPACE, BELT_SLACK, AUTO_SEGMENTS, HANDOFF, PILE_LADDER, AGAIN_SEED };

/**
 * 规划流程。yield 的请求：
 *   { kind: 'neighbors', graph, source, ro, swaps, slide, station }  裁剪可选的局部换序与平移（carveGroup）
 *   { kind: 'search', graph, options }  搜索，期待 optimize 的返回值
 *   { kind: 'finish', cands, ctx, cached?, ahead? }  后处理，期待 cands.map((c) => finishOne(c, ctx))；cached（Set）里的下标结果已经有了（planFrame 的后处理记录），
 *                                       驱动可以不做、那一项给什么都行；交来的候选布局驱动不能改（搜索记下的初始解之后几段还会原样再交来）；
 *                                       ahead：提前重走的提示（见 planFrame 的 finish），驱动可以不理
 *   { kind: 'check', run }  继续优化查一批图（planMoreSteps 的 opts.accept），期待 run() 的结果，异步驱动等它
 *   { kind: 'reroute', id, layout, ctx, other }  挑中那张的一次后处理重走，期待 rerouteTail(req)；id 不是 null 时是第一次重走，
 *                                       和 ahead.want 给过的同一个编号输入一样，驱动可以用提前算好的
 * @param {*} calc calculate() 的结果
 * @param {{iterations?, restarts?, seed?, timeLimit?, routeOptions?, station?, power?, powerOptions?, targetSpace?, finishCount?, noGrounding?, adaptive?, beltSlack?, orient?, avoidStations?, iterRamp?}} options
 *
 * avoidStations：块外的物流站 [{ x, y, type: 'pls' | 'ils' }]（纯数据，传得进帮手线程），坐标是搜索排出来的那张的（生产区左下角是 0, 0；
 * 接站往西、往南多出来的地方出图时整块往东、往北挪，这块的站离它们只会更远或者东西错开，调用方按要挪的范围多放几个点）。
 * 选站位的三处（搜索估的空地 holes.js、接站 stations.js、靠左侧的站列 layout/ports.js）都当它们是已经放了的站，两站照样隔开（plan/avoid.js）。
 * 只认横排；不给时和以前一模一样
 *
 * orient：排布方向。'h' 横排（行沿 x，默认）；'v' 竖排（行沿 y：把宽、长上限对调后横着排，出蓝图时整张转 90°，
 * layout.rotated = true）；'auto' 宽、长上限不一样时两种都排、挑最终代价小的（上限一样时两种只差一个旋转，只排横的）。
 * 为什么有用：限宽时横排只能把行切短、摞很多行，每行都多一条通道；竖着排行可以很长
 */
export function* planSteps(calc, options = {}) {
  const r = yield* planOriented(calc, options);
  // 重排从最初的档位和方向出发，不能沿用内核交接、放宽限制后的参数。
  if (r?.resume) r.resume.options = options;
  // 挑定的那张：普通物流的图边出入口通到图外、多出一格（extendPorts，finishTail 里试过、接不出去和超上限的已经按不可行处理）；
  // 各种驱动（planLine、planLineAsync、测试）都经过这里。布局的 legs、ports 和别的候选共用，extendPorts 换成新数组，这里先浅复制一层
  if (!r?.layout) return r;
  const ro = options.routeOptions ?? {};
  const delivered = stationOption(options) ? r.layout : deliveryLayout(r.layout, options.carve, options.gather);
  const layout = explainSorters(r.graph, delivered, ro.sorter ?? ROUTE_DEFAULTS.sorter, ro.headroom ?? ROUTE_DEFAULTS.headroom);
  return layout === r.layout ? r : keepResume(r, { ...r, layout });
}

function* planOriented(calc, options) {
  const ro = options.routeOptions || {};
  // 竖排：供电东西向的格宽（plan/power.js 的 powerScale）落在布局的 y 上，只在按格宽判时记
  const turnPower = calc.zone || options.powerOptions?.ew != null ? { powerOptions: { ...options.powerOptions, ewAxis: 'y' } } : null;
  const swapped = () => {
    if (options.avoidStations?.length) throw new Error('avoidStations 只认横排（orient h）');
    return { ...options, routeOptions: { ...ro, maxWidth: ro.maxHeight ?? null, maxHeight: ro.maxWidth ?? null }, ...turnPower };
  };
  const orient = options.orient ?? 'h';
  const asym = (ro.maxWidth ?? null) !== (ro.maxHeight ?? null);
  if (orient === 'v') {
    const r = yield* planCore(calc, swapped());
    r.layout.rotated = true;
    if (r.resume) r.resume.rotated = true;
    return keepResume(r, { ...r, orient: 'v', orientTried: ['v'] });
  }
  if (orient === 'auto' && asym) {
    // 两种各用一半时间
    const half = (o) => (o.timeLimit ? { ...o, timeLimit: Math.max(ORIENT_MIN_MS, o.timeLimit / 2) } : o);
    const h = yield* planCore(calc, half(options));
    const v = yield* planCore(calc, half(swapped()));
    v.layout.rotated = true;
    if (v.resume) v.resume.rotated = true;
    const score = (r) => (r.layout.feasible ? 0 : 1e9) + r.layout.finalCost;
    const pick = score(v) < score(h) ? v : h;
    return keepResume(pick, { ...pick, ms: h.ms + v.ms, orient: pick === v ? 'v' : 'h', orientTried: ['h', 'v'], orientAlt: { orient: pick === v ? 'h' : 'v', width: (pick === v ? h : v).layout.width, height: (pick === v ? h : v).layout.height, rotated: pick !== v, area: (pick === v ? h : v).layout.area, belts: (pick === v ? h : v).layout.belts, feasible: (pick === v ? h : v).layout.feasible, finalCost: (pick === v ? h : v).layout.finalCost } });
  }
  const r = yield* planFresh(calc, options);
  return keepResume(r, { ...r, orient: 'h', orientTried: ['h'] });
}

/** 排法里出蓝图要用的几样（机器的位置在 sorterList 里）：全一样才是同一张图 */
const MORE_WHOLE = ['width', 'height', 'belts', 'rotated', 'rows', 'rowCy', 'sorterList', 'segments', 'legs', 'chains', 'stations', 'power', 'coaters', 'pilers', 'proLines', 'labGaps', 'warperLinks'];
const moreArea = (L) => L.width * L.height;
const moreSum = (L) => moreArea(L) + L.belts;
export function keepResume(from, to) {
  return from?.resume ? withResume(to, from.resume) : to;
}

/** 结果换成同一次规划里的另一张（pick：planFrame 里做成交出去的样子的候选）：骨架、布局、继续优化接着的那张一起换 */
function withPick(cur, pick, targetMet) {
  const { resume } = cur;
  let layout = resume.ext ? deliveryLayout(pick.layout, true, resume.gather) : pick.layout;
  if (resume.rotated) layout = { ...layout, rotated: true };
  const next = { ...cur, rows: pick.rows, pads: pick.pads, blocks: pick.blocks, streets: pick.streets, layout, pileRelaxed: pick.pileModel ?? null, targetMet };
  return withResume(next, { ...resume, pick });
}

/**
 * 同一次规划里没挑中的候选（options.spares 开了才留），拿了就放掉。返回 (n, fits) => 最小的 n 张能用的：
 * 和挑中的那张排法一样的不要，几张一样的只留一张，fits(layout) 说不行的不要。planRough 拿去试跑，planReadyAsync 做完才能出图
 */
export function planSpares(prev) {
  const { resume } = prev ?? {};
  const list = resume?.spares ?? [];
  if (resume) resume.spares = null;
  return (n, fits = () => true) => {
    const bones = (c) => JSON.stringify([c.rows, c.blocks, c.pads]);
    const look = ({ layout: L }) => [L.width, L.height, L.belts, L.airBelts, L.sorters, L.longestBelt].join();
    const seen = new Set(resume && [bones(resume.pick)]);
    const fresh = (k) => !seen.has(k) && !!seen.add(k);
    const out = [];
    for (const c of list.filter(({ layout: L }) => L.feasible && !L.unattached && !resume.lanky(L) && fits(L)).sort((x, y) => moreSum(x.layout) - moreSum(y.layout))) {
      if (out.length >= n) break;
      if (fresh(look(c)) && fresh(bones(c))) out.push(c);
    }
    return out;
  };
}

/** planSpares 给的一张没重走、没裁的样子：拿去试跑、叠带（带子反正重新走） */
export const planRough = (prev, cand0) => {
  const { home = prev, ...cand } = cand0; // 几个起点一起搜的（together）：别的起点排的，照它自己那次规划做
  return withPick(home, home.resume.rough(cand), false);
};
/** 把 planSpares 给的一张做成能出图的结果，像 planLine 的返回值，能继续优化。还要自己过检查 */
export async function planReadyAsync(prev0, cand0, pool0 = null) {
  const { home: prev = prev0, ...cand } = cand0;
  const { resume } = prev;
  const pick = await driveWith(resume.ready(cand), pool0, resume.calc);
  return withPick(prev, pick, resume.met(pick.layout));
}

const driveWith = (gen, pool0, calc) => (pool0?.size > 1 ? driveAsync(gen, {}, pool0, calc) : driveSync(gen, {}));

/** 这次规划的结果能不能继续优化（planMoreSteps）：有带产线的规划器出的、在这次运行的内存里 */
export function canPlanMore(prev) {
  return !!prev?.resume;
}

/**
 * 继续优化。按段数可复现，按时间时小线（restart）换种子从头排，最后从最好的图热启动；大线只热启动。
 * 每次都按交付的样子比面积 + 带数，更小就换。没换也接着编种子。
 * opts.accept(list, now, room)：网页要出蓝图、独立检查、叠带、试跑过了才换。一遍搜完，把比手上那张（now）小的几张（list）一起交给它，
 *   返回挑中的那张，都不行返回 null；异步驱动时可以返回 Promise。room(x)：手上是 x 时，再查一张最多给几毫秒，0 是别再查了。
 * opts.until：时间到了还没进步就不停，几种搜法轮着来，直到换上更好的一张（或者试不出新样子）。
 * opts.hold：给个空对象，随时能调它的 finish() 拿到目前为止的结果（网页点「停下」）。
 */
export function* planMoreSteps(prev, opts = {}) {
  const st = prev?.resume;
  if (!st) throw new Error('这次规划的结果不能继续优化');
  const segments = opts.segments != null ? Math.max(1, Math.floor(opts.segments)) : null;
  if (segments == null && !(opts.ms >= 0)) throw new Error('继续优化要给 segments 或 ms');
  const t0 = Date.now();
  const left = () => opts.ms - (Date.now() - t0);
  const { onSnapshot, snapshotMs, onRound, onLikely, spares, hopeBy, ...base } = st.options; // hopeBy 只管头一次：这时早过点了，带着会每次重排都早停
  const user = base.routeOptions ?? {};
  const free = !user.maxWidth && !user.maxHeight && !user.maxAspect;
  const seen = new Set();
  const asked = new Set(); // 交给 opts.accept 查过的
  // 几个起点一起搜的（relay.together）隔 STARTS_SEED 用一个种子，和这里是同一个步子：出图用掉的跳过去，重排的一回用几个就迈几步，不重搜
  const used = Math.max(0, (base.relay?.together ?? 1) - 1);
  const stride = Math.max(1, opts.relay?.together ?? 1);
  let best = prev, rejected = false, n = 0;
  let repeats = 0, lastMs = 0;
  // 没进步就不停（opts.until）：占地变小，或者合计少了 MORE_GAIN 以上才算进步。只省了几节带子的先记着，接着搜
  // opts.look：页面上看到的大小（叠过带的）。整套叠完再比（opts.whole）时平铺的可能反而大，照看到的算
  const areaAt = (x) => opts.look?.(x)?.area ?? moreArea(x.layout);
  const sumAt = (x) => opts.look?.(x)?.sum ?? moreSum(x.layout);
  const moved = (x) => x !== prev &&
    (!prev.layout.feasible || areaAt(x) < areaAt(prev) || sumAt(x) <= sumAt(prev) * (1 - MORE_GAIN));
  const stuck = () => opts.until === true && segments == null && !moved(best);
  let found = []; // 这一遍搜出来、等着 opts.accept 查的
  let whole = null; // 这一遍重排的一整回，等着 opts.whole 叠完再比
  const offer = (next, all = false) => {
    const L = next.layout;
    if (!L.feasible || L.unattached || next.resume.lanky(L) || (free && isLanky(L.width, L.height))) return;
    if (segments == null) {
      // 同尺寸也可能换了排法。只记骨架、接站和走线的摘要，不保留整张图。
      seen.add(hash128(JSON.stringify([L.width, L.height, L.belts, L.rows, L.stations?.map((s) => [s.x, s.y]), L.legs.map((l) => l.cells)])));
    }
    if (all) return void (whole = next);
    // 合计要更小，占地也不能变大：拿几十节带子换一列地，玩家看着是更松了
    if (moreSum(L) >= moreSum(best.layout) || (best.layout.feasible && moreArea(L) > moreArea(best.layout))) return;
    if (!opts.accept) best = next;
    else {
      // 这次查过的同一张不再查：那时没换上，现在也换不上。上面那份摘要不够：骨架、走线一样，机器间距、分拣器、电线杆不一样的，试跑可能一张不够一张够
      const whole = hash128(JSON.stringify(MORE_WHOLE.map((k) => L[k])));
      if (!asked.has(whole)) found.push(next);
      asked.add(whole);
    }
  };
  // 查图要的时间：手上那张还没进步的不限，反正还得接着搜；有进步了只给剩下的
  const room = (x) => {
    const ms = segments == null && moved(x) ? left() : Infinity;
    return ms < MORE_CHECK_MS ? 0 : ms;
  };
  // 这一遍搜出来的一起查，过了才换上
  function* settle() {
    if (whole) {
      const next = whole;
      whole = null;
      if (!room(best)) return;
      const now = best;
      const got = yield { kind: 'check', run: () => opts.whole(next, now, room) };
      if (got) best = got;
      return;
    }
    const list = found;
    found = [];
    if (!list.length || !room(best)) return;
    const now = best;
    const got = yield { kind: 'check', run: () => opts.accept(list, now, room) };
    if (got) best = got;
    else rejected = true;
  }
  // 到目前为止最好的那张，带上这次搜了什么。中途叫停（opts.hold）时也从这里交
  const size = (L) => (L.rotated ? [L.height, L.width] : [L.width, L.height]);
  const wrap = () => {
    const [a, b] = [prev.layout, best.layout];
    const improve = {
      segments: n, ms: Date.now() - t0, from: a.space.space, to: b.space.space, changed: best !== prev,
      area: [moreArea(a), moreArea(b)], belts: [a.belts, b.belts], size: [size(a), size(b)],
      cost: [a.finalCost, b.finalCost], ...(rejected && best === prev ? { rejected: true } : {}),
    };
    return withResume({ ...best, improve }, { ...best.resume, options: st.options, k: st.k + n });
  };
  if (opts.hold) opts.hold.finish = wrap;
  // 只在本次热启动的各段间复用后处理记录。原规划的记录只读。
  const own = new Map();
  function* warm(cur, seed, caps = null) {
    const resume = cur.resume;
    yield* resume.more(resume.pick, seed, segments != null ? null : left() > 0 ? left() : MORE_TRIAL_MS, own, (pick, targetMet) => offer(withPick(cur, pick, targetMet)), caps, finishCountOf(cur.resume.options ?? {}));
  }
  function* fresh(seed, routeOptions = base.routeOptions) {
    const o = { ...base, ...(routeOptions ? { routeOptions } : null), seed };
    if (!opts.whole) {
      const r = yield* planSteps(st.calc, o);
      offer(r);
      return r;
    }
    // 整个一回交给调用的一方排（opts.start，同首次出图的 planLineAsync）：几个起点一起搜要它。到点、叫停时它回 null
    const r = yield { kind: 'check', run: () => opts.start(st.calc, { ...o, spares: true, relay: { ...o.relay, ...opts.relay }, halted: () => opts.cancelled?.() || late() }) };
    if (r) offer(r, true);
    return r;
  }
  // 把框收到比手里这张小：宽挨个往两边试，长按「面积必须更小」算出来。玩家自己设的上限照守
  let shape = 0;
  const squeeze = (w, h, own = user) => {
    const d = MORE_SHAPES[shape++ % MORE_SHAPES.length];
    const W = Math.max(MORE_MIN_WIDTH, w + d);
    const H = d ? Math.floor((w * h - 1) / W) : h - 1;
    return { maxWidth: Math.min(W, own.maxWidth || W), maxHeight: Math.min(H, own.maxHeight || H) };
  };
  const moves = {
    warm: (seed) => warm(best, seed),
    fresh: (seed) => fresh(seed),
    tight: (seed) => fresh(seed, { ...user, ...squeeze(...size(best.layout)) }),
  };
  const spent = Object.fromEntries(Object.keys(moves).map((k) => [k, 0]));
  let move = opts.restart ? 'fresh' : 'warm';
  /** 时间到了，手上的又已经有进步：这一遍不等了 */
  const late = () => segments == null && left() <= 0 && !stuck() && (n > 1 || opts.ms >= MORE_TAIL_MS);
  // 走一遍某种搜法。返回 false 是被取消，null 是时间到了不等这一遍
  function* trial() {
    const start = Date.now();
    const count = seen.size;
    n++;
    const seed = (base.seed ?? SEARCH_SEED) + 1 + (MORE_SEED * ((st.k + n) * stride + used) - 1) % (AGAIN_SEED - 1);
    const run = moves[move](seed);
    // 换种子可能多搜好几段。只在请求之间收手，没排完的不交，不改每轮的步数。
    let r = run.next();
    while (!r.done) {
      if (opts.cancelled?.()) return false;
      if (late()) return null;
      r = run.next(yield r.value);
    }
    lastMs = Math.max(1, Date.now() - start); // 查图的时间不算：剩下的够不够再搜一遍，看的是搜
    yield* settle();
    repeats = count > 0 && seen.size === count ? repeats + 1 : 0;
    spent[move] += Math.max(1, Date.now() - start);
    opts.onRound?.({ round: n, space: best.layout.space.space, feasible: !!best.layout.feasible, tried: seen.size, over: segments == null && left() <= 0 });
    return true;
  }
  while (!n || (segments != null ? n < segments : left() > lastMs)) {
    if (segments == null && n) {
      // 重排连续没有新样子也试一次热启动。两种都找不到新样子，就不必等满。
      if (move === 'fresh' && (left() < MORE_TAIL_MS + lastMs || repeats >= MORE_REPEATS)) {
        move = 'warm';
        repeats = 0;
      } else if (repeats >= MORE_REPEATS) break;
      else if (opts.whole && !opts.restart && move !== 'fresh') move = spent.fresh <= spent.warm ? 'fresh' : 'warm';
    }
    const ok = yield* trial();
    if (ok === false) return null;
    if (ok === null) break;
  }
  // 时间用完还没进步：收框重排和接着搜轮着来，谁用的时间少轮到谁，换到更好的才停。
  // 15 道点过一次的题各量五种搜法（out/improve-1212/armsout）：收框重排救回 9 道、3 道只有它行，接着搜 7 道、1 道只有它行，
  // 换种子重排、重排后再磨没有一道是只有它行的，不放。平分时间，不管哪种在这条线上灵，最多慢一倍
  // 两种都白跑过、满 MORE_DRY_MS 没有一种新样子才算到头（大线上收框一遍就能过一分钟，那时接着搜还没轮到）
  let news = Date.now(), count = seen.size;
  const dull = new Set();
  while (stuck()) {
    if (own.size > MORE_BOOK) own.clear(); // 搜得久，后处理记录不能一直攒
    move = spent.tight <= spent.warm ? 'tight' : 'warm';
    if ((yield* trial()) === false) return null;
    if (seen.size > count) {
      [news, count] = [Date.now(), seen.size];
      dull.clear();
    } else if (dull.add(move).size === 2 && Date.now() - news > MORE_DRY_MS) break;
  }
  const done = wrap();
  if (stuck()) done.improve.dry = true;
  return done;
}

/** 继续优化，单线程（见 planMoreSteps） */
export function planMore(prev, opts = {}) {
  return driveSync(planMoreSteps(prev, opts), {});
}

/** 继续优化，多线程（见 planMoreSteps、planLineAsync）；pool 为空或只有 1 个线程时退回单线程 */
export async function planMoreAsync(prev, opts = {}, pool0 = null) {
  const gen = planMoreSteps(prev, opts);
  // 主线程算一会儿就让出一次事件循环，不然「停下」「取消」的消息进不来。返回要不要停
  let last = Date.now();
  const halted = async () => {
    if (!opts.cancelled) return false;
    if (Date.now() - last >= BREATHE_MS) {
      await new Promise((go) => setTimeout(go));
      last = Date.now();
    }
    return opts.cancelled();
  };
  if (pool0?.size > 1) return driveAsync(gen, { halted }, pool0, prev.resume?.calc);
  let r = gen.next();
  while (!r.done) {
    if (await halted()) return null;
    r = gen.next(await runRequest(r.value));
  }
  return r.value;
}

/**
 * 卡住时换新种子从头再排（options.fresh，默认 0 不开；网页、考卷的档位都不开）：一整次排完没达标、而且是连续几段没进步停下的（stalled），
 * 换一个种子从头再排一整次（初始解、各段都重来，不接着上一张退火），最多再排 fresh 次，达标就停。
 * 几次里交哪张：达标的先，再可行的，再不太细长的（同 planFrame 的 lanky），再利用率高的。
 * 整次规划的时间（untilTarget.maxMs）、段数上限（maxSegments）是几次合计，用完就不再排；onRound 的段号接着往下编。
 * 返回值的 fresh 记着排了几次、挑的第几次、每次的利用率、达没达标、可不可行、用时和段数
 */
function* planFresh(calc, options) {
  const extra = Math.max(0, Math.floor(options.fresh ?? 0));
  const base = { ...options };
  delete base.fresh;
  const first = yield* planCore(calc, base);
  if (!extra || !options.untilTarget) return first;
  const ro = options.routeOptions || {};
  const free = !ro.maxWidth && !ro.maxHeight && !ro.maxAspect;
  const lanky = (L) => free && isLanky(L.width, L.height);
  const rank = (r) => [r.targetMet ? 1 : 0, r.layout.feasible ? 1 : 0, lanky(r.layout) ? 0 : 1, r.layout.space?.space ?? 0];
  const better = (a, b) => {
    const x = rank(a);
    const y = rank(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  };
  const ut = options.untilTarget;
  const runs = [first];
  let best = first;
  let rounds = first.searchRounds ?? 0;
  let ms = first.ms ?? 0;
  for (let k = 1; k <= extra && !best.targetMet && runs.at(-1).stalled; k++) {
    const leftMs = ut.maxMs != null ? ut.maxMs - ms : Infinity;
    const leftSeg = ut.maxSegments != null ? ut.maxSegments - rounds : Infinity;
    if (leftMs <= PLAN_HEADROOM_MS || leftSeg < 1) break;
    const used = rounds;
    const r = yield* planCore(calc, {
      ...base,
      seed: (options.seed ?? SEARCH_SEED) + FRESH_SEED * k,
      untilTarget: { ...ut, ...(ut.maxMs != null ? { maxMs: leftMs } : {}), ...(ut.maxSegments != null ? { maxSegments: leftSeg } : {}) },
      ...(options.onRound ? { onRound: (x) => options.onRound({ ...x, round: x.round + used }) } : {}),
    });
    runs.push(r);
    rounds += r.searchRounds ?? 0;
    ms += r.ms ?? 0;
    if (better(r, best)) best = r;
  }
  if (runs.length === 1) return first;
  return keepResume(best, { ...best, searchRounds: rounds, ms, fresh: { runs: runs.length, picked: runs.indexOf(best), spaces: runs.map((r) => r.layout.space?.space ?? null), met: runs.map((r) => !!r.targetMet), feasible: runs.map((r) => !!r.layout.feasible), ms: runs.map((r) => r.ms ?? null), rounds: runs.map((r) => r.searchRounds ?? null) } });
}

/** 换起点再搜的几回怎么省（relay.again）：步数打几折、收尾几张、最多搜几段。一回里步数加几倍图也小不了多少，多一个起点才会，所以宁可多而省 */
const thrifty = ({ relay, untilTarget: ut }) => (relay.again ? { stepScale: relay.again.steps, finishCount: relay.again.finish, ...(ut ? { untilTarget: { ...ut, maxSegments: relay.again.segments } } : {}) } : null);

/**
 * 用哪个内核：routeOptions.core 写明的为准，没写用 options.core（网页档位 EFFORT 给的默认，web/src/worker.js），
 * 都没写是主干内核。'master' 主干内核（等于不写）；'typeset' 排版内核（src/plan/typeset.js）；
 * 'auto'：先用排版内核排，搜完第 AUTO_SEGMENTS 段最好那张还不可行，就换主干内核、同一个种子再排一遍，从排版内核最好那张热启动
 * （行、块、空列交给 options.masterWarm，见 place.js 的 prepare、runRound；按排版内核的口径评估，见 frameOptions 的 tsRules）。
 * 整次规划的时间（untilTarget.maxMs）、段数上限扣掉排版内核用掉的（至少留 MASTER_RESERVE 这一比例）；每段搜索的 timeLimit 照档位原样给。
 * 换过的在返回值的 coreSwitch 里记着排版内核搜了几段、热启动没有（warm），网页打到控制台的「规划细节」；searchRounds、ms 是两次合计。
 * routeOptions.handoffLeft === true（默认关，实验用）：什么时候换不看固定段数，看最好那张还剩几条硬罚（HANDOFF，planFrame 的 handNow），
 * coreSwitch.handoff 记着第几段交的、交时剩几条
 *
 * 接力（options.relay，默认没有，网页和考卷的三档都给）：排版内核只搜开头，剩下的由主干内核一段段接着最好那张退火（relayMaster），
 * 段段都短。交出去的图不会比交接时差：能用的几张连图一起带过去（carry）。各项：
 *   give、after  排版内核搜完第几段就交：还不能用时看 give，能用但没达标看 after
 *   first        主干内核头一段的步数打几折
 *   hard、long   还不能用的段打几折；连着 long 段没进步就改回整段
 *   steps        能用以后的段打几折
 *   wait         还不能用时连着几段没进步才停（没给是 PLAN_WAIT_HARD）
 *   lanes        还不能用时，除了最好那张，再从上一段别的几路的结果出发
 *   push         还不能用时每段把卡住的那几种罚分乘几倍（pushUp）
 *   quit         QUIT_FROM 台以上的线，毛病还剩这么多处以上时：连着 long 段还高于原来的 QUIT_REMAIN 比例就改回整段，再 QUIT_FULL 段还没有就不搜了（flatFor；没给是不看）
 *   pile         QUIT_FROM 台以上、有原油精炼厂的线，只差自动集装机没地方放时，每个内核头这么多段不拆带、照原样接着搜（relaxPile；没给是马上拆）
 */
function* planCore(calc, options) {
  const ro = options.routeOptions || {};
  const core = ro.core ?? options.core;
  // 没有档位给的 options.core、routeOptions 里也没写 auto / master：原样交给 planFrame
  if (!('core' in options) && core !== 'auto' && core !== 'master') return yield* planFrame(calc, options);
  // 往下传的不带 options.core（搜索的活里只看 routeOptions.core），主干内核就是不写
  const base = { ...options };
  delete base.core;
  delete base.autoSegments;
  const pin = (c) => {
    const r = { ...ro };
    delete r.autoSegments;
    if (c == null || c === 'master') delete r.core;
    else r.core = c;
    return r;
  };
  if (core !== 'auto') return yield* planFrame(calc, { ...base, routeOptions: pin(core) });
  // 排版内核搜几段还不可行才换：档位给的 options.autoSegments（美观档），routeOptions.autoSegments 写明的为准，都没写 AUTO_SEGMENTS
  const master = pin('master');
  const left = (cap, used) => Math.max(cap * MASTER_RESERVE, cap - used);
  const ut = options.untilTarget;
  let masterGraph = null; // 提前开的那段和真排的那次用同一份图：初始解的名次按图记（place.js 的 cachedRank）
  const masterOptions = (a) => ({
    ...base,
    // 交来的是能用的图（relay.after）时连图和候选一起带过去：主干内核没排出更好的就还交它
    graph: a.carry ? a.graph : (masterGraph ??= buildGraph(calc)),
    ...(a.carry ? { carry: a.carry } : {}),
    routeOptions: master,
    ...(a.warm ? { masterWarm: a.warm } : {}),
    ...(a.warms ? { masterWarms: a.warms } : {}),
    ...(a.sprayGapTurns === false ? { sprayGapTurns: false } : {}),
    ...(a.pileFrom ? { pileFrom: a.pileFrom } : {}),
    ...(ut ? { untilTarget: { ...ut, ...(ut.maxMs != null ? { maxMs: left(ut.maxMs, a.ms) } : {}), ...(ut.maxSegments != null ? { maxSegments: Math.ceil(left(ut.maxSegments, a.searchRounds)) } : {}) } } : {}),
    ...(options.onRound ? { onRound: (r) => options.onRound({ ...r, round: r.round + a.searchRounds }) } : {}),
  });
  // 提前开下一段（planFrame 的 peekNext）：排版内核这就要交接时，主干内核那一次的第一段搜什么
  const peekMaster = (a) => {
    const first = planFrame(calc, masterOptions(a)).next().value;
    return first?.kind === 'search' ? first : null;
  };
  const a = yield* planFrame(calc, { ...base, routeOptions: pin('typeset'), giveUpAfter: Number(ro.autoSegments ?? options.autoSegments ?? AUTO_SEGMENTS), peekMaster });
  if (!a.gaveUp || a.scouted) return a;
  const b = yield* planFrame(calc, masterOptions(a));
  return keepResume(b, { ...b, searchRounds: a.searchRounds + b.searchRounds, ms: a.ms + b.ms, coreSwitch: { from: 'typeset', segments: a.searchRounds, warm: !!a.warm, ...(a.handoff ? { handoff: a.handoff } : {}) }, ...(a.unattachedSegments != null ? { unattachedSegments: a.unattachedSegments + (b.unattachedSegments ?? 0) } : {}) });
}

/**
 * 就地执行一个请求。后处理记录里已有结果的候选（req.cached）不做。
 * 接物流站（edge）时 finishOne 把段两头直接裁在交来的布局上，这里先复制一份再交：搜索记下的初始解之后几段还会原样再交来，
 * 多线程驱动交给线程的本来就是结构化克隆，这样两种驱动交给后处理的候选才一样
 */
export function runRequest(req, counted = false) {
  // 引擎开成 Rust 时（engine.js）整段搜索、后处理交给 wasm（rust-engine.js），跑不了的照 JS。counted：在记工作量的账（计数器只有 JS 那份在数），后处理照 JS
  if (req.kind === 'search') return rustOptimize(req.graph, req.options) ?? optimize(req.graph, req.options);
  if (req.kind === 'early' || req.kind === 'breathe') return null; // 提前开下一段（startNext）、让路（planInTurn）只对多线程驱动有用
  if (req.kind === 'check') return req.run();
  if (req.kind === 'neighbors') return (counted ? undefined : rustTask(req, req.graph)) ?? carveGroup(req.graph, req);
  const inRust = (task) => (counted ? undefined : rustFinish(task));
  if (req.kind === 'reroute') return inRust(req) ?? rerouteTail(req);
  const own = (c) => (req.ctx.station?.place === 'edge' ? { ...c, layout: structuredClone(c.layout) } : c);
  req.posted?.(); // 后处理记录的键照交来的布局写，在动它们之前
  const one = (cand) => {
    const r = inRust({ kind: 'finish', cand, ctx: req.ctx });
    return r === undefined ? finishOne(own(cand), req.ctx) : r;
  };
  return req.cands.map((c, i) => (req.cached?.has(i) ? null : one(c)));
}

/**
 * 整次规划的工作量的账（routeOptions.workStats === true，默认关、调参用；计数器见 work.js，搜索每轮的见 place.js 的 newRoundWork）：驱动边执行请求边记。
 * 每段（一个搜索请求，连同它后面那几批后处理、挑完的重走）一份：
 *   core 'typeset'（大搜，排版内核）/ 'master'（小搜，主干内核）；rounds 各轮的账（按轮号）；search 各轮加起来；
 *   init 评估初始解那一步（逻辑上的：states 初始解几个、unique 去掉一模一样的、fresh 是 0 时上一段刚评估过同一份、warm 热启动评估几张、conclude 收尾评估几次）；
 *   finish 后处理：cands 交来几个候选、cached 其中几个用的后处理记录（不用做）、reroutes 挑完重走了几次；
 *   threads 各阶段（search 搜索连同评估初始解、finish 后处理、reroute 挑完重走）各线程计数器的差（work.js 的 WORK）合计。
 * total：大搜、小搜各轮的合计（typeset、master），init、finish、threads 合计。
 * 两种驱动的差别（只在 threads 里）：threads.search 的 route 是实际调用数，多线程驱动各线程各评估一遍初始解的一部分、各自评估热启动那张；
 * 多线程驱动接物流站又要供电时把接站拆成两份活（finishSplit），不预留那份接不上要再接时会重选一次塔位（power 多几次）；
 * 先派出去、最后没用上的活（提前重走、同时派的不预留那份）记在 wasted，到规划结束还没回来的数在 inflight。
 * 寻路的 astar0Pops、probe 跟线程以前做过什么有关（work.js 的 probeSpent），两种驱动、线程数不同时会不同
 */
function newLedger() {
  return { segments: [], cur: null, recs: [], wasted: zeroWork(), inflight: 0 };
}

const workOn = (options) => options.routeOptions?.workStats === true;
const PHASES = ['search', 'finish', 'reroute'];
/** 记一个请求（执行之前）：搜索请求开新的一段 */
function bookReq(book, req) {
  if (req.kind === 'search') {
    book.cur = { seg: book.segments.length + 1, core: req.options.routeOptions?.core === 'typeset' ? 'typeset' : 'master', search: null, rounds: [], init: null, finish: { cands: 0, cached: 0, reroutes: 0 }, threads: Object.fromEntries(PHASES.map((k) => [k, zeroWork()])) };
    book.segments.push(book.cur);
  } else if (req.kind === 'finish') {
    book.cur.finish.cands += req.cands.length;
    book.cur.finish.cached += req.cached?.size ?? 0;
  } else if (req.kind === 'reroute') book.cur.finish.reroutes++;
}

/** 请求的结果回来以后：搜索的把各轮的账收进来；main 是主线程在这个请求上干的活（workSince） */
function bookRes(book, req, res, main) {
  const g = book.cur;
  addCounts(g.threads[req.kind === 'search' ? 'search' : req.kind === 'reroute' ? 'reroute' : 'finish'], main);
  if (req.kind === 'search' && res?.workStats) {
    g.rounds = res.workStats.rounds;
    g.init = res.workStats.init;
    g.search = sumRounds(g.rounds);
  }
}

function sumRounds(rounds) {
  const t = {};
  for (const w of rounds) for (const k in w) if (k !== 's') t[k] = (t[k] ?? 0) + w[k];
  return t;
}

/** 收账：线程池里各份活的差按用没用上归到段里或 wasted，再合计 */
function closeLedger(book) {
  for (const rec of book.recs) {
    if (!rec.w) book.inflight++;
    else addCounts(rec.used ? rec.seg.threads[rec.phase] : book.wasted, rec.w);
  }
  const total = { typeset: {}, master: {}, init: {}, finish: {}, threads: Object.fromEntries(PHASES.map((k) => [k, zeroWork()])) };
  for (const g of book.segments) {
    addCounts(total[g.core], g.search ?? {});
    addCounts(total.init, g.init ?? {});
    addCounts(total.finish, g.finish);
    for (const k of PHASES) addCounts(total.threads[k], g.threads[k]);
  }
  return { segments: book.segments, total, wasted: book.wasted, inflight: book.inflight };
}

/**
 * 多线程驱动记账用的线程池：每份活带上 work（tasks.js 的 runTask 回 { r, w }），回来时把 w 记下。
 * 先派出去、不一定用的（提前重走的 reroute、带 twin 的不预留那份接站、带 spare 的提前开的搜索）先记成没用上，用上时驱动调 use；alias 给 .catch 包过的那份认同一个记录
 */
function countedPool(pool, book) {
  const recOf = new WeakMap();
  return {
    size: pool.size,
    run(task) {
      const rec = { seg: book.cur, phase: task.kind === 'finish' || task.kind === 'neighbors' ? 'finish' : task.kind === 'reroute' ? 'reroute' : 'search', used: !(task.kind === 'reroute' || task.twin || task.spare), spare: task.spare, w: null };
      book.recs.push(rec);
      const p = pool.run({ ...task, work: true }).then((x) => {
        rec.w = x.w;
        return x.r;
      });
      recOf.set(p, rec);
      return p;
    },
    ...(pool.drop ? {
      drop: (id) => pool.drop(id),
      promote(id) {
        for (const rec of book.recs) if (id === rec.spare) Object.assign(rec, { used: true, seg: book.cur });
        pool.promote(id);
      },
    } : null),
    alias(q, p) {
      const rec = recOf.get(p);
      if (rec) recOf.set(q, rec);
    },
    use(p) {
      const rec = recOf.get(p);
      if (rec) {
        rec.used = true;
        rec.seg = book.cur;
      }
    },
  };
}

/** 单线程规划 */
export function planLine(calc, options = {}) {
  return driveSync(planSteps(calc, options), options);
}

/** 单线程驱动：就地执行 gen 交来的请求（planSteps、planMoreSteps） */
function driveSync(gen, options) {
  const book = workOn(options) ? newLedger() : null;
  let r = gen.next();
  if (!book) {
    while (!r.done) r = gen.next(runRequest(r.value));
    return r.value;
  }
  while (!r.done) {
    const req = r.value;
    bookReq(book, req);
    const a = snapWork();
    const res = runRequest(req, true);
    bookRes(book, req, res, workSince(a));
    r = gen.next(res);
  }
  return keepResume(r.value, { ...r.value, workStats: closeLedger(book) });
}

// 搜索段的编号（planLineAsync 每段加一，整个线程连着数）：同一次生成里检查没过、换种子重排时再调一次 planLineAsync，编号也不重复，预览照样认出是新的一段
let segSerial = 0;

/**
 * 退火完就收尾（planFrame 的 beginOf）：一段搜索里每回来一轮，就把已经回来的几轮合并、排出眼下的前几名，没收尾过的先派出去。
 * 都带 spare（各有各的编号）：线程池先派退火，线程空了才轮到它们；名次掉出去、还没派的收回。
 * 接站要拆成两份的（twin，同 finishSplit）先派带预留的，接不上再派不预留的；领走时还没做完、照 finishSplit 又该两份同时派的，这时补派不预留的。
 * take 按键领走一份（代价、面积权重也要一样），end 把没人领的收回（已经在跑的让它跑完，没人等）
 */
function finishEarly(pool, twin, seen) {
  const runs = new Map(); // 键 → { cand, ctx, id, cost, aw, used, res }
  const bare = (x) => {
    if (!x.bare) {
      x.bare = pool.run({ kind: 'finish', cand: x.cand, ctx: { ...x.ctx, attachTry: 'bare' }, twin: true, ...(x.used ? null : { spare: x.id }) });
      x.bare.catch(() => {});
    }
    return x.bare;
  };
  const run = async (x) => {
    if (!twin(x.ctx)) return pool.run({ kind: 'finish', cand: x.cand, ctx: x.ctx, spare: x.id });
    const r = await pool.run({ kind: 'finish', cand: x.cand, ctx: { ...x.ctx, attachTry: 'reserve' }, spare: x.id });
    x.tried = true;
    seen.done++;
    if (!r?.attachRetry) return r;
    seen.retried++;
    const q = bare(x);
    if (x.used) pool.use?.(q); // 工作量的账（countedPool）：这份不预留的用上了
    return q;
  };
  return {
    look(top) {
      const keys = new Set(top.map((x) => x.key));
      for (const [key, x] of runs) if (!keys.has(key)) pool.drop(x.id); // 还没派的这时被拒，下面的 catch 把它划掉
      for (const { key, ...x } of top) {
        if (runs.has(key)) continue;
        x.id = ++earlySerial;
        runs.set(key, x);
        x.res = run(x);
        x.res.catch(() => runs.get(key) === x && runs.delete(key)); // 收回的、取消生成时停掉的没人等
      }
    },
    /** both：这一批照 finishSplit 是不是两份同时派 */
    take({ key, cost, aw }, both) {
      const x = runs.get(key);
      if (!x || !Object.is(x.cost, cost) || !Object.is(x.aw, aw)) return null;
      runs.delete(key); // 两个候选不共用一份结果
      x.used = true;
      pool.promote(x.id);
      if (both && !x.tried) bare(x);
      return x.res;
    },
    /** 有没有还没领走的 */
    any: () => runs.size > 0,
    end() {
      for (const x of runs.values()) pool.drop(x.id);
      runs.clear();
    },
  };
}

/**
 * 多线程驱动的一批后处理：每个候选一个小流程，拿到后处理结果后看要不要派提前重走（req.ahead，见 planFrame 的 finish、aheadOn）。
 * ahead：编号 → 提前算的第一次重走（Promise，出错的给 null，到时候当场算）。seen 不是 null 时接站拆成两份活（finishSplit，seen 是它的账）。
 * 只在这一批还有候选没做完时派（有空着的线程可以叠着算；最后一个做完时主线程马上就挑、接着搜或者重走，派了只会和下一段搜索抢线程），
 * 派的是「现在就挑」会挑中的那张、还没派过的。开批时只留开批时会挑中的那张的（别的被比下去了；以后又挑回来的到时候再派或当场算）
 */
async function finishBatch(req, pool, ahead, seen = null, begun = null) {
  const want = req.ahead?.want ?? null;
  const got = new Array(req.cands.length);
  let left = req.cands.length - (req.cached?.size ?? 0);
  const launch = (w) => {
    if (!w || left <= 0 || ahead.has(w.id)) return;
    const p = pool.run({ kind: 'reroute', layout: w.layout, ctx: w.ctx, other: w.other, lazy: true });
    const q = p.catch(() => null);
    pool.alias?.(q, p); // 工作量的账（countedPool）：用上时认得出是哪份活
    ahead.set(w.id, q);
  };
  // 每个候选拿到后处理结果的那份 Promise：接物流站又要供电时接站拆成两份活（finishSplit），别的一份。
  // 后处理记录里已有结果的候选（req.cached）不派。交给线程的是结构化克隆，主线程的候选布局不会被改
  // 搜索时就开始收尾的（finishEarly）领过来，候选的其余几项换成这一批里的那个；没领走的收回。
  // 领要对键；一份都没有就不用对，键留到活派出去以后再写（下面的 posted）
  const keys = begun?.any() ? req.keys?.() : null;
  const early = req.cands.map((cand, i) => {
    const res = keys && !req.cached?.has(i) ? begun.take(keys[i], !!seen && twinNow(seen, pool, req.cands.length)) : null;
    return res && res.then((r) => r && { ...cand, layout: r.layout, ...(r.pre ? { pre: r.pre } : {}) });
  });
  begun?.end();
  const todo = req.cands.map((_, i) => !req.cached?.has(i) && !early[i]);
  const rest = seen ? finishSplit(req, pool, seen, todo) : req.cands.map((cand, i) => (todo[i] ? finishOn(pool, { kind: 'finish', cand, ctx: req.ctx }) : null));
  const results = req.cands.map((_, i) => early[i] ?? rest[i]);
  // 开批时先问一次（排在这批后处理的活后面派）
  if (want) {
    const w = want(got);
    for (const id of [...ahead.keys()]) if (id !== w?.id) ahead.delete(id);
    launch(w);
  } else ahead.clear();
  req.posted?.(); // 都派出去了：后处理记录的键趁这时候写
  const one = async (i) => {
    if (req.cached?.has(i)) return null;
    const r = await results[i];
    got[i] = r;
    left--;
    if (want) launch(want(got));
    return r;
  };
  return Promise.all(req.cands.map((_, i) => one(i)));
}

/**
 * 多线程规划。pool：{ size, run(task) => Promise }，task 见 tasks.js（search / cands / finish / reroute）。
 * 搜索的 restarts 轮退火每轮一份活交给线程池（各轮互不相干，种子由轮号决定），合并时和单线程一样按轮号取 best；
 * 后处理每个候选一份，一批还没做完时把现在会挑中的那张的第一次重走也派出去（finishBatch），最后挑中它时直接用。
 * pool 为空或只有 1 个线程时退回单线程。
 */
export async function planLineAsync(calc, options = {}, pool0 = null) {
  const { halted, ...rest } = options; // 活里不能带函数
  if (!pool0 || pool0.size <= 1) return planLine(calc, rest);
  const n = pool0.size >= STARTS_THREADS ? options.relay?.together ?? 1 : 1;
  if (n > 1) return together(calc, rest, options, pool0, n);
  return driveAsync(planSteps(calc, rest), options, pool0, calc);
}

/**
 * 几个起点一起搜（relay.together）：头一个照常搜；后加的换种子从大搜重来，排在它后面、只用闲着的线程（线程池的 spare），省着搜（thrifty）。
 * 都排完了挑代价最小的，别的起点的候选并进没挑中的里（spares），一起叠带。
 * 一个起点的各轮早早挤到同一张上，多开几轮、多走几步图小不了多少；换个起点才会。
 * 各起点只看自己的段数收手、都等到底，结果和线程快慢无关
 */
async function together(calc, rest, options, pool0, n) {
  const t0 = Date.now();
  const { onRound, onLikely, snapshotMs, onSnapshot, ...quiet } = rest;
  const relay = { ...rest.relay, together: 1 };
  const others = Array.from({ length: n - 1 }, () => behind(pool0));
  let dead = false; // 有一回出错了：整次都不要了，别的几回不再派活
  const how = { ...options, halted: async () => dead || !!(await options.halted?.()) };
  const go = (o, p) => driveAsync(planSteps(calc, o), how, p, calc).catch((e) => {
    dead = true;
    for (const x of others) x.quit();
    throw e;
  });
  keepMemos(2 * n); // 一回两份图：大搜一份、小搜一份
  let made;
  try {
    made = await Promise.all([
      go({ ...rest, relay }, pool0).then((r) => {
        for (const p of others) p.hurry();
        return r;
      }),
      ...others.map((p, k) => go({ ...quiet, relay: { ...relay, tail: 0 }, seed: (rest.seed ?? SEARCH_SEED) + STARTS_SEED * (k + 1), ...thrifty(rest) }, p)),
    ]);
  } finally {
    keepMemos(1);
  }
  if (made.some((r) => !r)) return null; // 半路叫停的
  const worse = (r) => [r.layout.feasible ? 0 : 1, r.resume?.lanky(r.layout) ? 1 : 0, r.layout.finalCost];
  const ahead = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  const best = made.reduce((a, b) => (ahead(worse(b), worse(a)) ? b : a));
  for (const r of made) if (r.resume) r.resume.options = rest; // 叠带可能挑中别的起点的，继续优化一律照原来的步数、轮数
  if (best.resume?.spares) {
    const all = made.flatMap((r) => (r.resume?.spares ?? []).map((c) => (r === best ? c : { ...c, home: r })));
    for (const r of made) if (r.resume) r.resume.spares = null; // 都并过去了，各回自己那份放掉
    best.resume.spares = all;
  }
  return keepResume(best, { ...best, ms: Date.now() - t0, searchRounds: made.reduce((a, r) => a + (r.searchRounds ?? 0), 0) });
}
let startSerial = 0;

/** 排在别人后面的一份线程池：派的活都带 spare（同一个编号），只用闲着的线程 */
function behind(pool0) {
  const tag = `start-${++startSerial}`;
  let front = false;
  const wanted = new Set();
  return {
    size: pool0.size,
    run: (task, ...more) => pool0.run(front || task.spare ? task : { ...task, spare: tag }, ...more),
    // 它自己的提前活用上了（promote），前面的没搜完时也还得排在后面：记着，等前面的搜完再转
    ...(pool0.drop ? { drop: (id) => (wanted.delete(id), pool0.drop(id)), promote: (id) => (front ? pool0.promote(id) : wanted.add(id)) } : {}),
    hurry() { // 前面的搜完了：没派出去的转成正经的活
      front = true;
      for (const id of [tag, ...wanted]) pool0.promote?.(id);
    },
    quit() { // 不要了：没派出去的收回
      for (const id of [tag, ...wanted]) pool0.drop?.(id);
    },
  };
}

/**
 * 换个种子再排的几回叠着排（list：每回的 options），按先后一回回领，每回的结果和单独排一样。
 * bad(每段搜完报的数，见 onRound；排完的给布局) 说这一回看着不成（true）、能成（false）还是看不出来（null）：
 * 有一回看着能成，它后面的当场停下（主线程的活也停：裁空缝一口气上百毫秒，正在等的那回会被堵住），看着又不成了再接着排。
 * 没轮到的只用闲着的线程，最多占 ROUND_LANES 以外的那几个；sure（bad 说不成的从来都不成）的，正在等的那回看着不成时随便用。
 * 没轮到的活带 quiet（页面不算进进度，见 tracked），不报 onRound、onLikely。
 * look(成不成) 告诉它外面正在排的那回（list 前面的）怎么样；next 领下一回（出错的、叫停的是 null）；end 剩下的不要了
 */
export function planInTurn(calc, list, pool0, bad, sure = false) {
  let turn = -1; // 轮到第几回，-1 是外面那回
  let outer = false; // 外面那回看着不成
  let over = false;
  let busy = 0;
  let held = []; // 没轮到的、还没派出去的活：{ i 第几回, id 提前活的编号, go, stop }
  let still = []; // 停着的几回：{ i, go, last 只等裁空缝 }
  const runs = list.map(() => null); // { pool, res, bad: true / false，null 是还看不出来 }
  const looks = (i) => (i < 0 ? outer : runs[i]?.bad ?? null);
  const open = (i) => {
    for (let k = turn; k < i; k++) if (looks(k) === false) return false;
    return true;
  };
  const take = (mine) => {
    const got = held.filter(mine);
    held = held.filter((x) => !mine(x));
    return got;
  };
  const stop = (mine) => take(mine).forEach((x) => x.stop(new Error('不要了')));
  const wake = (mine) => {
    const got = still.filter(mine);
    still = still.filter((x) => !mine(x));
    for (const x of got) x.go();
  };
  const pump = () => {
    if (over) return;
    wake((x) => !x.last && open(x.i));
    for (let i = turn + 1; i < list.length && open(i); i++) runs[i] ??= start(i);
    const room = sure && looks(turn) ? pool0.size : Math.max(1, pool0.size - ROUND_LANES);
    while (busy < room) {
      const x = held.filter((y) => open(y.i)).reduce((a, b) => (a && a.i <= b.i ? a : b), null); // 先轮到的先做
      if (!x) return;
      take((y) => y === x);
      busy++;
      x.go().finally(() => {
        busy--;
        pump();
      });
    }
  };
  const waiting = (i) => {
    const pool = behind(pool0);
    let front = false;
    return {
      ...pool,
      run: (task, ...more) => (front ? pool.run(task, ...more) : new Promise((ok, no) => {
        held.push({ i, id: task.spare, go: () => pool.run({ ...task, quiet: true }, ...more).then(ok, no), stop: no });
        queueMicrotask(pump); // 一批活都排进来了再派
      })),
      drop: (id) => (id != null && stop((x) => x.i === i && x.id === id), pool.drop?.(id)),
      hurry() {
        front = true;
        pool.hurry();
        for (const x of take((y) => y.i === i)) x.go();
        wake((x) => x.i === i);
      },
      breathe: () => (front ? null : new Promise((go) => setTimeout(go))), // 轮到了就一口气做完
      // last：下面是裁空缝、换序，主线程上一口气几十到两百毫秒。不是 sure 的多半用不上，轮到了再做，不去堵正在等的那回
      hold: (last) => (front || over || (open(i) && (sure || !last)) ? null : new Promise((go) => still.push({ i, go, last: open(i) }))),
      quit: () => (stop((x) => x.i === i), pool.quit(), wake((x) => x.i === i)),
    };
  };
  const start = (i) => {
    keepMemos(2 * (list.length + 1)); // 一回两张图：大搜一张、小搜一张
    const o = list[i];
    const run = { pool: waiting(i), bad: null, res: null };
    if (i <= turn) run.pool.hurry();
    const see = (x) => {
      run.bad = bad(x);
      pump();
    };
    run.res = planLineAsync(calc, {
      ...o,
      aside: true,
      onRound: (r) => (see(r), i <= turn && o.onRound?.(r)),
      ...(o.onLikely ? { onLikely: (...a) => i <= turn && o.onLikely(...a) } : null),
      halted: async () => over || !!(await o.halted?.()),
    }, run.pool).then((r) => (r && see(r.layout), r)).catch(() => null);
    return run;
  };
  return {
    look(no) {
      outer = no;
      pump();
    },
    next() {
      if (turn + 1 >= list.length) return null;
      turn++;
      if (runs[turn]) runs[turn].pool.hurry();
      else runs[turn] = start(turn);
      pump();
      return runs[turn].res;
    },
    end() {
      over = true;
      for (const x of runs.slice(turn + 1)) x?.pool.quit();
      keepMemos(1);
    },
  };
}

/** 多线程驱动（planLineAsync、planMoreAsync）：gen 交来的请求分给线程池，calc 给线程里的搜索活。options.halted：办每个请求之前问一次要不要停，停了返回 null */
async function driveAsync(gen, options, pool0, calc) {
  const book = workOn(options) ? newLedger() : null; // 工作量的账（见 newLedger）
  const pool = book ? countedPool(pool0, book) : pool0;
  let r = gen.next();
  let early = null; // 提前开的下一段搜索（startEarly）
  // 接站拆成两份活（finishSplit）；options.finishTwin === false 关掉（测试、核对用）。seen：这次规划里做完了几份带预留的、其中几份要重接（只影响快慢）
  const split = options.finishTwin !== false;
  const seen = { done: 0, retried: 0 };
  const ahead = new Map(); // 提前重走：候选编号 → Promise（见 finishBatch）
  const twin = (c) => split && c.station?.place === 'edge' && !!c.power; // 接站拆不拆成两份活
  const begun = pool.drop ? finishEarly(pool, twin, seen) : null; // 退火完就收尾的那几份
  try {
    while (!r.done) {
      if (options.halted && (await options.halted())) {
        r = { value: null };
        break;
      }
      const req = r.value;
      let res;
      let a = null;
      if (book) {
        bookReq(book, req);
        a = snapWork();
      }
      if (req.kind === 'search') {
        const e = early;
        early = null;
        begun?.end();
        const onPart = begun && req.begin ? (res) => begun.look(req.begin(res)) : null;
        if (e?.fits(req)) res = await e.use(onPart);
        else {
          e?.drop();
          res = await runSearch(req.graph, req.options, calc, pool, { onPart });
        }
      } else if (req.kind === 'early') {
        if (pool.drop) {
          if (!early?.fits(req)) {
            early?.drop();
            early = startEarly(req, calc, pool);
          }
          await early.sent; // 等各轮都派出去再回去：挑图、裁空缝时主线程收不了消息
        }
        res = null;
      } else if (req.kind === 'breathe') {
        await pool.breathe?.();
        res = null;
      } else if (req.kind === 'check') {
        // 一遍搜完了：提前开的都用不上，线程腾给查图
        early?.drop();
        early = null;
        begun?.end();
        res = await req.run();
      } else if (req.kind === 'neighbors') {
        // 只发骨架和后处理前的费用
        const { graph, ...task } = req;
        res = req.swaps && req.slide
          ? (await Promise.all([pool.run({ ...task, calc, slide: false }), pool.run({ ...task, calc, swaps: false })])).flat()
          : await pool.run({ ...task, calc });
      } else if (req.kind === 'reroute') {
        // 第一次重走（id）提前算过就等它，别的当场在主线程算；挑完就这一张，之前派的都用不上了
        const pre = req.id != null ? ahead.get(req.id) : undefined;
        if (req.ctx.carve) ahead.delete(req.id); // 保底图、实际评分冠军可能都要重走
        else ahead.clear();
        const got = pre && (await pre);
        if (got) pool.use?.(pre);
        res = got ? (got.text == null ? got : openLayout(got.text, req.layout)) : runRequest(req, !!book);
      } else {
        const batch = finishBatch(req, pool, ahead, twin(req.ctx) ? seen : null, begun);
        // 这批后处理的活派出去了，线程还有空：下一段搜什么算得出来就先开（planFrame 的 peekNext），排在正经的活后面
        if (req.next && pool.drop) {
          early?.drop();
          const guess = req.next();
          early = guess && startEarly(guess, calc, pool);
        }
        res = await batch;
      }
      if (book) bookRes(book, req, res, workSince(a));
      if (pool.hold) {
        await pool.hold(req.kind === 'breathe' || req.kind === 'neighbors'); // 没轮到、又多半用不上的一回停在这里（planInTurn）
        if (options.halted && (await options.halted())) {
          r = { value: null };
          break;
        }
      }
      r = gen.next(res);
    }
  } finally {
    // 半路抛错的也收：提前派出去的没人要了
    early?.drop();
    begun?.end();
  }
  if (!r.value) return null; // 半路叫停的
  return book ? keepResume(r.value, { ...r.value, workStats: closeLedger(book) }) : r.value;
}

/** 两段搜索的参数一不一样看这个：都是普通对象和数；时间上限、回调不算（时间上限只管到点停，提前开的到的是同一个点） */
const searchKey = ({ timeLimit, ...o }) => JSON.stringify(o);
let earlySerial = 0;
/** 提前开一段搜索：活都带 spare（这一段的编号，线程池先派别的，没派出去的能按它收回）。use 等结果，drop 不要了 */
function startEarly({ graph, options }, calc, pool) {
  const key = searchKey(options);
  const spare = ++earlySerial;
  let state = 'early'; // 用上了（used）以后再派的就是正经的活；不要了（gone）就不再派
  const run = (task) => (state === 'gone' ? Promise.reject(new Error('不要了')) : pool.run(state === 'used' ? task : { ...task, spare }));
  const watch = { onPart: null };
  const sent = new Promise((done) => (watch.sent = done));
  const res = runSearch(graph, options, calc, { size: pool.size, run }, watch);
  res.catch(() => watch.sent()); // 收回的、取消生成时停掉的没人等
  return {
    sent,
    fits: (req) => req.graph === graph && searchKey(req.options) === key,
    use: (onPart) => {
      state = 'used';
      pool.promote(spare);
      watch.onPart = onPart;
      watch.look?.();
      return res;
    },
    drop: () => {
      state = 'gone';
      pool.drop(spare);
    },
  };
}

let adopted = null; // 最近一份 adoptTop 的结果：同样的参数再搜一段时接着用（名次是 cachedRank 记着的同一个对象）
const canonOf = new WeakMap(); // 名次 → 单子里每个初始解头一个一模一样的是第几个（evalCands 第 0 片的 canon）
/**
 * 主线程按名次补上合并各轮要的初始解布局。place.js 的 adoptCands 把可行的全算一遍（几十上百个），这里只算收尾用得上的：
 * 从便宜的算起，凑够 top 种外形、下一个又更贵就停。存档一种外形只留最便宜的，合并进各轮的只会更便宜，后面那些排不进前 top 名。
 * 和前面某个一模一样的也不算：外形、代价都一样，进不了存档（除非头一个被挤出去了，那要外形比存档装得下的还多，这时照整份算）。
 * 单子和起始那张照旧由 place.js 出（precompute），它照名次建单子时顺手留下来（order.map），合并时原样交回去
 */
function adoptTop(graph, options, rank, top) {
  if (adopted?.rank === rank && adopted.graph === graph && adopted.top === top) return adopted;
  let cands = null;
  precompute(graph, { ...options, candRank: { ...rank, order: { map: (f) => (cands = rank.order.map(f)) } } });
  if (!cands) return null; // place.js 记着整份算好的
  const canon = canonOf.get(rank);
  const shapes = new Set();
  let last = Infinity;
  let skipped = false;
  for (const [j, c] of cands.entries()) {
    if (!c.feasible || (canon && canon[rank.order[j]] !== rank.order[j])) continue;
    if (shapes.size >= top && c.cost > last) {
      skipped = true;
      break;
    }
    c.L ??= layoutOf(graph, options, c.st);
    shapes.add(`${c.L.width}:${c.L.height}`);
    if (shapes.size === top) last = c.cost;
  }
  adopted = { graph, rank, top, cands, skipped };
  if (shapes.size > ARCHIVE) adoptRest(adopted, options);
  return adopted;
}

const layoutOf = (graph, { routeOptions = {} }, st) => route(graph, st.rows, routeOptions, st.pads, st.blocks, st.streets || []);
/**
 * 没算的可行初始解都补上，和 adoptCands 一样。和前面某个一模一样的（canonOf）用那个的布局：route() 只看行、块、空列、辅路，再算一遍也是同一张，
 * 布局只读，几个排法指着同一份没事；排法（st）照旧各用各的，队、行宽可能不一样
 */
function adoptRest(got, options) {
  const { cands, rank } = got;
  const canon = canonOf.get(rank);
  const done = new Map(); // 单子里头一个一模一样的是第几个 → 布局
  for (const [j, c] of cands.entries()) {
    if (!c.feasible) continue;
    const i = canon ? canon[rank.order[j]] : j;
    c.L ??= done.get(i) ?? layoutOf(got.graph, options, c.st);
    if (!done.has(i)) done.set(i, c.L);
  }
  got.skipped = false;
}

/** 合并各轮（mergeRounds），初始解用 adoptTop 备好的 */
function mergeAdopted(graph, options, parts, got) {
  if (!got) return mergeRounds(graph, options, parts);
  const opts = { ...options, candRank: { order: { map: () => got.cands } } };
  const res = mergeRounds(graph, opts, parts);
  // 代价并列时先进存档的排前面：没算的那些也占着位置，前几名里有并列的就补齐了再合并一遍
  const cost = res.candidates.slice(0, got.top + 1).map((c) => c.layout.cost);
  if (!got.skipped || cost.every((c, i) => i === 0 || c > cost[i - 1])) return res;
  adoptRest(got, options);
  return mergeRounds(graph, opts, parts);
}

/** 搜一段：各轮分给线程池，合并。watch.onPart：每回来一轮（最后一轮不算），把已经回来的几轮合并的结果交给它（finishEarly） */
async function runSearch(graph, options, calc, pool, watch = {}) {
  const seg = ++segSerial; // 这一段的编号：各份搜索的活带上，网页的实时预览按它变没变认段（web/src/worker/progress.js 的 tracked）
  // 每轮一份活，线程池按先来先做分派：各轮用时差得不少（同样步数，布局大小不同），这样比按轮号预先分组更均匀。
  // 有时间上限而轮数多于线程时，每轮只给自己那份时间，排在后面的轮次也有时间跑。
  const n = options.restarts ?? SEARCH_RESTARTS;
  let opts = { ...options };
  delete opts.onSnapshot; // 函数不能结构化克隆；帮手线程按 opts.snapshotMs 自己装快照钩子
  if (opts.timeLimit && n > pool.size) opts.timeLimit = Math.max(ROUND_MIN_MS, (opts.timeLimit * pool.size) / n);
  // 分开评估初始解（routeOptions.splitCands，默认开，写 false / 0 关）：不然每个线程开轮前都把全部初始解评估一遍（排版内核两百来个，和一轮退火差不多久）。
  // 先切成线程数那么多片、各线程评估一片（place.js 的 evalCands），排好名次（rankCands）交给各轮，各轮只评估名次第一的那个；
  // 同样的参数再搜一段时直接用记下的名次（cachedRank）。结果和不分开一样
  let rank = null;
  if ((options.routeOptions?.splitCands ?? true) && !options.initial) {
    rank = cachedRank(graph, options);
    if (!rank) {
      const co = { routeOptions: opts.routeOptions };
      const parts = await Promise.all(Array.from({ length: pool.size }, (_, k) => pool.run({ kind: 'cands', calc, options: co, part: k, parts: pool.size, seg })));
      rank = rankCands(graph, options, parts);
      canonOf.set(rank, parts[0].canon);
    }
    // 名次只发前 n 名：第 s 轮只看第 0 名和第 s 名（place.js 的 runRound，s < n），几百名整份发过去，每份活都要照着抄一遍初始解。
    // 不到 n 名的原样发，轮数多过初始解时照旧认得出「用完了」。工作量的账（work.js）照旧发整份
    const lean = rank.order.length > n && n > 0 && !workOn(options);
    opts = { ...opts, candRank: lean ? { order: rank.order.slice(0, n), cost: rank.cost.slice(0, n), ok: rank.ok.slice(0, n) } : rank };
  }
  // pool.run 是同步往线程 postMessage 的，先把各轮的 Promise 建出来（工作线程随即开跑）、不 await，
  // 主线程趁各轮在跑把初始解算好（place.js 的 precompute；分开评估时按名次补上主线程要的布局，adoptTop；工作量的账要照整份记，adoptCands）
  const back = [];
  const top = finishCountOf(options);
  let got = null; // adoptTop 备好的初始解
  watch.look = () => {
    if (watch.onPart && back.length && back.length < n) watch.onPart(mergeAdopted(graph, options, back, got));
  };
  const pending = Promise.all(Array.from({ length: n }, (_, s) => pool.run({ kind: 'search', calc, options: opts, rounds: [s], seg, lazy: true }).then((part) => {
    back.push(...part);
    watch.look();
    return part;
  })));
  pending.catch(() => {}); // precompute 若抛错，pending 还在飞——先挂个 catch 免得变成 unhandledRejection（下面的 await 仍会把真正的错抛出来）
  if (rank && options.routeOptions?.workStats !== true && (options.candidateLimit ?? ARCHIVE) === ARCHIVE && top <= ARCHIVE) got = adoptTop(graph, options, rank, top);
  else if (rank) adoptCands(graph, options, rank);
  else precompute(graph, options); // 和 mergeRounds 用同一个 options：键一样，命中 memo
  watch.sent?.();
  const parts = (await pending).flat();
  return mergeAdopted(graph, options, parts, got);
}

/**
 * 派一个候选的后处理（task：{ kind: 'finish', cand, ctx, twin? }）。接站要换几种先后各做一遍的（ctx.attachTries），几遍互不相干，拆开派：
 * 头一遍照旧，后面几遍排在别的活后面、线程闲着才做（SPLIT_AREA 以上的等头一遍回来再派）。合起来和一个线程挨个做一字不差（finish_one）：头一遍要重接的、做出来太大的只要头一遍，
 * 别的照先后留最好的。候选比线程少，不拆时大家等最长的那个。
 * 返回结果的 Promise，drop() 是不要了、没派出去的收回
 */
function finishOn(pool, task) {
  const { cand, ctx } = task;
  if (!pool.drop || pool.size < SPLIT_THREADS || !(ctx.attachTries > 0) || ctx.station?.place !== 'edge' || engineMode() !== 'rust') {
    const p = pool.run({ ...task, lazy: true });
    const q = p.then((r) => (r?.text == null ? r : openFinish(r.text, cand)));
    pool.alias?.(q, p); // 工作量的账（countedPool）：用上时认得出是哪份活
    return Object.assign(q, { drop() {} });
  }
  const { attachTries, ...rest } = ctx;
  const spare = ++earlySerial;
  let gone = false;
  const drop = () => {
    gone = true;
    pool.drop(spare);
  };
  const first = pool.run({ ...task, ctx: { ...rest, attachOnly: 0 } });
  const others = (extra) => Array.from({ length: attachTries }, (_, i) => {
    const p = pool.run({ ...task, ctx: { ...rest, attachOnly: i + 1 }, twin: true, ...extra });
    p.catch(() => {}); // 收回的没人等
    return p;
  });
  // 大的多半接完站就到了 TRY_AREA、只要头一遍：等头一遍回来，还要比的才派后面几遍
  const early = cand.layout.area < SPLIT_AREA ? others({ spare }) : null;
  const all = async () => {
    let best = await first;
    if (best?.text == null) return drop(), best; // 退回 JS 做的：只有这一遍
    if (best.retry) return drop(), { attachRetry: true };
    if ((best.area ?? cand.layout.area) >= TRY_AREA) drop();
    else if (early || !gone) {
      if (early) pool.promote(spare);
      for (const p of early ?? others()) {
        const r = await p;
        if (r && (r.class < best.class || (r.class === best.class && r.cost < best.cost))) best = r;
      }
    }
    return openFinish(best.text, cand);
  };
  return Object.assign(all(), { drop });
}

const twinNow = (seen, pool, n) => seen.retried > 0 && seen.retried >= seen.done * TWIN_SHARE && pool.size >= 2 * n;
/**
 * 接物流站（edge）又要供电的后处理，多线程时把 finishOne 里一先一后的两次接站拆成两份活（ctx.attachTry）：
 * 带预留那份接上了就用它；接不上（返回 { attachRetry: true }）就用不预留那份。两份从同一个候选（各自一份结构化克隆）出发，
 * 供电预选只读布局、attachStations 先复制再改，所以不预留那份和 finishOne 接不上以后再接的那次一字不差。
 * 这次规划里做完的带预留那份要重接的已经有 TWIN_SHARE 那么多（seen）、线程又够每个候选两份时，两份同时派（带预留的先派、先占线程），
 * 用不上的那份白算完扔掉、不等它；否则只派带预留的，要重接的再补派不预留的。补派、同时派的不预留那份带 twin（网页的进度不数它，web/src/worker/progress.js 的 tracked）。
 * todo：哪几个要做。返回每个候选一个 Promise（finishBatch 等）
 */
function finishSplit(req, pool, seen, todo) {
  const n = todo.filter(Boolean).length;
  const reserveCtx = { ...req.ctx, attachTry: 'reserve' };
  const bareCtx = { ...req.ctx, attachTry: 'bare' };
  const bare = (cand) => finishOn(pool, { kind: 'finish', cand, ctx: bareCtx, twin: true });
  const first = req.cands.map((cand, i) => (todo[i] ? finishOn(pool, { kind: 'finish', cand, ctx: reserveCtx }) : null));
  const both = twinNow(seen, pool, n) ? req.cands.map((cand, i) => (todo[i] ? bare(cand) : null)) : null;
  // 用不上的那份没人等：先挂个 catch，免得线程池停掉（取消生成）时变成 unhandledRejection
  if (both) for (const p of both) p?.catch(() => {});
  return first.map(async (p, i) => {
    if (!p) return null;
    const r = await p;
    seen.done++;
    if (!r?.attachRetry) {
      both?.[i].drop();
      return r;
    }
    seen.retried++;
    const q = both ? both[i] : bare(req.cands[i]);
    pool.use?.(q); // 工作量的账（countedPool）：这份不预留的用上了
    return q;
  });
}
