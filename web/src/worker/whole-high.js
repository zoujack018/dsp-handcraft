// 网页后台（web/src/worker.js）的一段：全球里高纬度一侧的产线拉满（whole.js 的 wholeMake 接过来用）。
//
// 三条带 50、25、25 行，一份排成几行差得很多：26 行的进不了北边两条带，18 行的放进去空着 7 行。份数又少，改一点产量每份的大小就变，
// 照「占了一圈的几成」改产量、整轮重排，会来回跳。所以反过来做：排好的每一份当积木，一份做多少是定的，换产量只换用几份，
// 不用重排就能试很多个产量，挑放得下的最大的（climb）。一样东西切多大最省地排之前看不出来（站占的地、几份凑不凑得满一圈），
// 帮手有空的就几种大小一起排，拼的时候自己挑。第二轮照拼出来的把每份做得刚刚好，只有离拼满还差得多才排。
import { WHOLE_PACKS, WHOLE_SIZES_HIGH, WHOLE_STEPS_HIGH } from '../../../src/plan/tuning-live.js';
import { roundDown } from '../../../src/planet/fill.js';
import { part } from '../parts.js';

const NEAR = 1.01; // 一样多的产量，比最省的多占不到这么多倍的也试：占地是估的，差这么点分不出
const QUIT = 1.005; // 问放不放得下时，超过一圈这么多倍的不接着磨
const PASSES = 3; // 铺开试一回，再往上挪两回
const MOST_LANES = 12; // 一回最多试几个产量
const LOW = 0.55, HIGH = 1; // 头一回试占地估成几成的：真占的比估的多一两成，差得多的多三四成
const STEP = 0.08; // 后面每回再往上几成
const FEW = 3; // 平常切出来不到这么多份的，小的总排：一份太大，零头浪费得多
const THIN = 5, FINER = 1.06; // 平均每种不到这么多份的：一份的零头大，拼好以后把卡住产量的那几种照多做这么多倍重切一遍，再往上拼
const MISSES = 2; // 一个都放不下时，产量打六折最多再排几轮

/** 每种块的积木：[[{ cap 一份做全部的几成（块自己写了 k 的照它；试跑只有九成的按九成算，多放几份）, land 每条带里要占一圈的几成（放不进的是 Infinity）, forms, short 没量到产量的才有 }]]，几轮、几种大小的放一起。哪条带都放不进的形状不要；有量过够产的，没量到的就不用 */
export function bricksOf(sets, bands) {
  const big = part('big');
  return sets[0].bins.map((_, i) => {
    const list = sets.flatMap(({ k, bins }) => {
      const { n, forms, share = 1, b, short } = bins[i] ?? { forms: [] }, fit = forms.filter((f) => !f.bad && Object.keys((f.land ??= big.landOf(f, bands))).length);
      if (!fit.length) return [];
      return [{ cap: ((b?.k ?? k) * share) / n, land: bands.map((l) => Math.min(...fit.map((f) => f.land[l] ?? Infinity)) / (big.LANES[l].H * big.LANES[l].cells)), forms: fit, short }];
    });
    const sure = list.filter((x) => !x.short);
    return sure.length ? sure : list;
  });
}

/** 三条带的地各值多少（合起来是 1），一格一格试 */
const pricesOf = (N) => Array.from({ length: N + 1 }, (_, a) => Array.from({ length: N + 1 - a }, (_, b) => [a / N, b / N, (N - a - b) / N])).flat();
const COARSE = pricesOf(8), FINE = pricesOf(24);
const cheapest = (land, price) => { let m = Infinity; for (let l = 0; l < 3; l++) if (land[l] < Infinity) m = Math.min(m, land[l] * price[l]); return m; };

/**
 * 这些积木最满的那条带大约要占几成：份可以随便分去哪条带（按能拆开算，份数多时差不多）。
 * 每条带的地标一个价，每份挑最便宜的带放，总价最高的那种标法就是答案（线性规划的对偶）
 */
export function loadOf(list, prices = FINE) {
  let most = 0;
  for (const price of prices) {
    let sum = 0;
    for (const { n, land } of list) sum += n * cheapest(land, price);
    if (sum > most) most = sum;
  }
  return most;
}

/** 这种块做 k 倍，照这种标价用哪几份最便宜（最多两种大小混着）：[每种积木几份] */
function pick(bricks, k, price) {
  const cost = bricks.map((b) => cheapest(b.land, price));
  let best = null;
  for (let i = 0; i < bricks.length; i++) for (let j = 0; j < bricks.length; j++) {
    const [a, b] = [bricks[i].cap, bricks[j].cap];
    if (i !== j && cost[i] / a > cost[j] / b) continue; // i 是划算的那种，j 只来补零头
    const most = Math.ceil(k / a - 1e-6);
    for (let n = i === j ? most : Math.max(0, most - 6); n <= most; n++) {
      const m = i === j ? 0 : Math.max(0, Math.ceil((k - n * a) / b - 1e-6)), sum = n * cost[i] + m * cost[j];
      if (!best || sum < best.sum - 1e-12) best = { sum, i, j, n, m };
    }
  }
  const counts = Array(bricks.length).fill(0);
  counts[best.i] += best.n;
  counts[best.j] += best.m;
  return counts;
}

/** 做 k 倍用哪几份：几种标价各挑一遍，留最满的那条带最不满的。返回 { k 真做得到几倍, picks, land 最满的占几成 } */
function planOf(bricks, k) {
  const got = [], seen = new Set();
  for (const price of COARSE) {
    const picks = bricks.map((x) => pick(x, k, price)), key = picks.join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const land = loadOf(picks.flatMap((p, i) => p.map((n, j) => ({ n, land: bricks[i][j].land })).filter((x) => x.n)));
    got.push({ k: +Math.min(...bricks.map((x, i) => x.reduce((sum, b, j) => sum + b.cap * picks[i][j], 0))).toFixed(6), picks, land });
  }
  return got.sort((a, b) => a.land - b.land).slice(0, 3);
}

/** 值得试的几个产量，从小到大：做得多又不多占地的留下。lo、hi 是占地的范围 */
export function stepsOf(bricks, lo, hi) {
  const one = planOf(bricks, 1)[0].land, out = [], N = 240;
  for (let i = 0; i <= N; i++) out.push(planOf(bricks, ((lo + ((hi - lo) * i) / N) / one)));
  let least = Infinity;
  const kept = [], had = new Set();
  for (const x of out.flat().sort((a, b) => b.k - a.k || a.land - b.land)) {
    const key = x.picks.join('|');
    if (had.has(key) || x.land > least * NEAR) continue;
    had.add(key);
    least = Math.min(least, x.land);
    kept.push(x);
  }
  return kept.reverse();
}

const kindsAt = (bricks, x) => x.picks.map((p, i) => ({
  need: p.flatMap((n, j) => Array(n).fill(bricks[i][j].cap)),
  forms: bricks[i].flatMap((b) => b.forms.map((f) => ({ str: f.str, limits: f.limits, cap: f.bad ? 0 : b.cap }))),
}));
/** 挑好的装成 finish 要的。blocks 是做 k 倍时的几种块；站格照最大的那份定上限，所以 cutBlocks 的 n 是「都这么大要几份」 */
const drawnAt = (bricks, x, blocks, k) => ({
  cutBlocks: x.picks.map((p, i) => ({ ...blocks[i], n: k / Math.max(...bricks[i].map((b, j) => (p[j] ? b.cap : 0))) })),
  bins: x.picks.map((p, i) => ({ b: blocks[i], n: p.reduce((a, b) => a + b, 0), forms: bricks[i].flatMap((b) => b.forms), share: 1 })),
  short: x.picks.flatMap((p, i) => p.flatMap((n, j) => (n && bricks[i][j].short) || [])), // 没量到产量的照实写，不算通过
});

/**
 * 拿排好的积木找放得下的最多。一回试十来个产量，一个帮手试一个：先铺开，再在放得下的上面一点点试。
 * 回 { k 做得到几倍, q 怎么拼, bricks, bands, x }，一份都放不下是 null
 */
export async function climb({ bricks, bands, pack, off, threads, start = null, passes = PASSES }) {
  const all = stepsOf(bricks, 0.3, 1.6);
  const at = (land) => { const i = all.findIndex((x) => x.land > land); return i < 0 ? all.length : i; };
  const N = Math.max(WHOLE_PACKS, Math.min(MOST_LANES, threads));
  // 试 all 里 [from, to) 这一段；一段至少几档，档数少的一档多试几个种子
  let best = start, seed = start ? 500 : 0;
  let from = Math.min(start ? all.findIndex((x) => x.k > start.k * 1.001) : at(LOW), all.length - 1), to = Math.max(at(start ? start.x.land + STEP : HIGH), from + 3);
  for (let pass = 0; pass < passes && !off() && from >= 0 && from < all.length; ) {
    const list = all.slice(from, to), some = Array.from({ length: N }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / N)]);
    const got = await Promise.all(some.map(async (x) => ({ x, q: await pack(kindsAt(bricks, x), bands, seed++) })));
    const fit = got.filter((g) => g.q?.full <= 1).sort((a, b) => b.x.k - a.x.k)[0];
    if (fit) best = { k: fit.x.k, q: fit.q, bricks, bands, x: fit.x };
    else if (best || !from) break;
    if (best) {
      pass++;
      from = all.indexOf(best.x) + 1;
      to = Math.max(at(best.x.land + STEP), from + 3);
    } else { // 一个都放不下：往下挪
      to = from;
      from = Math.max(0, Math.min(at(all[from].land * 0.85), from - 3));
    }
  }
  return best;
}

/** 照写的产量：正好够的几种凑法，各换几个种子拼，有放得下的就是它 */
async function exact({ bricks, bands, pack, off, threads }) {
  const plans = planOf(bricks, 1), N = Math.max(WHOLE_PACKS, Math.min(MOST_LANES, threads));
  for (let r = 0; r < 2 && !off(); r++) {
    const got = await Promise.all(Array.from({ length: N }, async (_, i) => ({ x: plans[i % plans.length], q: await pack(kindsAt(bricks, plans[i % plans.length]), bands, r * N + i) })));
    const fit = got.find((g) => g.q?.full <= 1);
    if (fit) return { k: fit.x.k, q: fit.q, bricks, bands, x: fit.x };
  }
  return null;
}

/**
 * 拉满：回 whole.js 的 finish 要的 { k, q, bands, drawn }，排不出来的是 { error }，怎么都放不下的是 { full 大约还能做几成 }，取消了是 null。
 * have：照写的产量排、平常那种切法没放下的，带着排好的那几种来：另切几种大小再拼；还放不下的回 { full 最多能做几成 }，是真拼出来的数。
 * scale(k, f)：做 k 倍、一份大 f 倍切成哪几种块；prove：挑中的试跑够不够
 */
export async function growHigh({ cut, S, say, send, draw, scale, prove, off, log, threads, have = null }) {
  const all = [1, 2, 3], { WHOLE_MENU_HIGH: menu, WHOLE_MENU_SIZES: few } = part('big'), sets = [];
  const pack = (kinds, whole, seed) => send({ kind: 'big', whole, kinds, fill: true, steps: WHOLE_STEPS_HIGH, quit: QUIT, seed: 1 + S * 1000 + seed * 10 });
  for (let r = 0, k = 1; r <= MISSES; r++, k *= 0.6) {
    const t1 = performance.now(), blocks = r ? scale(k) : cut.blocks, K = blocks.length;
    // 每种块另切几种大小：大的都排，小的帮手排得开、或者份数少的才排。切出来份数一样的只排一回
    const more = [], seen = new Set(blocks.map((b, i) => `${i} ${b.n}`));
    for (const f of WHOLE_SIZES_HIGH) {
      const next = scale(k, f).map((b, of) => ({ ...b, of, f, trial: true })).filter((b) => !seen.has(`${b.of} ${b.n}`));
      const list = f > 1 || K * menu.length + (more.length + next.length) * few.length <= threads ? next : next.filter((b) => blocks[b.of].n <= FEW);
      for (const b of list) seen.add(`${b.of} ${b.n}`), more.push(b);
    }
    const drawn = await draw(have ? more : [...blocks, ...more], (done, total) => say(`${r ? `第 ${r + 1} 轮，` : ''}排第 ${Math.min(done + 1, total)}/${total} 张`, done / (total || 1)));
    if (off()) return null;
    if (drawn.error) return { error: drawn.error };
    if (have) drawn.bins.unshift(...have.bins);
    const t2 = performance.now();
    say('拼成一整张', 1);
    sets.push({ k, bins: drawn.bins.slice(0, K) });
    for (const f of new Set(more.map((b) => b.f))) sets.push({ k, bins: blocks.map((_, i) => { const j = more.findIndex((b) => b.of === i && b.f === f); return j < 0 ? null : drawn.bins[K + j]; }) });
    const lost = bricksOf(sets, all).findIndex((x, i) => !x.length && sets.some(({ bins }) => bins[i]?.forms.some((f) => !f.bad)));
    if (lost >= 0) return { error: `「${blocks[lost].name}」放不进去。把产量调小一点，或者再点一次「生成蓝图」。` };
    /** 拿手上的积木拼出最多的，挑中的有试跑不够的就不要它，再拼。start 从它往上 */
    const top = async (start = null, passes = PASSES) => {
      for (;;) {
        const bricks = bricksOf(sets, all);
        if (bricks.some((x) => !x.length)) return start; // 有一种块试跑下来一种够的都没有
        // 站要离分界远，有的东西怎么排都进不了北边 25 行的带：那几条空着
        const far = all.findIndex((_, l) => !bricks.some((x) => x.some((b) => b.land[l] < Infinity))), bands = far < 0 ? all : all.slice(0, far);
        if (!bands.length) return start;
        const how = { bricks, bands, pack, off, threads, start, passes }, got = (have && (await exact(how))) || (await climb(how));
        if (!got || got === start || off() || (await prove(got.q.at, bricks.map((l) => ({ forms: l.flatMap((b) => b.forms) }))))) return got;
      }
    };
    const thin = !have && drawn.bins.slice(0, K).reduce((n, b) => n + b.n, 0) < THIN * K; // 份数少的：头一回只铺开试一遍，认出谁卡着，重切完再细试
    let good = await top(null, thin ? 1 : PASSES), again = thin, fine = 0; // fine：重切的那遍排了多久
    if (good && !have && !off() && good.q.at.length < THIN * K) {
      const want = good.k * FINER, count = (of) => good.x.picks[of].reduce((a, b) => a + b, 0), made = (of) => good.bricks[of].reduce((sum, b, j) => sum + b.cap * good.x.picks[of][j], 0);
      const next = scale(want).flatMap((b, of) => (made(of) >= want ? [] : [{ ...scale(want, b.n / count(of))[of], of, k: want, trial: true }]));
      const t3 = performance.now(), finer = await draw(next, (done, total) => say(`再排第 ${Math.min(done + 1, total)}/${total} 张`, done / total));
      fine = performance.now() - t3;
      if (off()) return null;
      if (!finer.error) {
        drawn.done += finer.done;
        sets.push({ k: want, bins: blocks.map((_, i) => finer.bins[next.findIndex((b) => b.of === i)] ?? null) });
      }
      again = true;
    }
    if (good && again && !off()) good = await top(good, PASSES - 1);
    if (off()) return null;
    log.push({ k: +(good?.k ?? k).toFixed(4), full: +(good?.q.full ?? 9).toFixed(4), copies: good?.q.at.length ?? 0, draws: drawn.done, shapes: Math.round(t2 - t1 + fine), pack: Math.round(performance.now() - t2 - fine) });
    console.info(`[dsp-handcraft] 高纬一侧：${good ? `做得到 ${good.k.toFixed(3)} 倍` : '没放下'}，${JSON.stringify(log.at(-1))}`);
    if (have && !(good?.k >= 1 - 1e-6)) return { full: good?.k ?? 0 };
    if (good) {
      const at = have ? 1 : Math.min(good.k, ...cut.input.targets.map((t) => roundDown(t.rate * good.k, 3) / t.rate)); // 照写出来的产量算，抹掉的零头、照写的产量多出来的那点都不写
      return { k: have ? 1 : good.k, q: good.q, bands: good.bands, drawn: drawnAt(good.bricks, good.x, scale(at), at) };
    }
  }
  return { full: 0.6 ** (MISSES + 1) }; // 这么少也没试过，照它说「最多约多少」
}
