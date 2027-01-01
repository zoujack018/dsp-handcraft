// 全球的排图：几张图排成一队，一张一张交给页面平常那条路（main.js 的 runPlan → onResult），排好的留着，点哪块看哪块。
// 都排好了问后台一次，勾上的几块拼成一张，复制它贴一次（docs/globe.md「拼成一张」）。
// 图按参数认：改了一块，别的几块排好的还在，再点「生成蓝图」只排变了的
import { ledgerOf } from '../../../../src/planet/ledger.js';
import { PLOT_KEYS, plotOf } from '../../../../src/planet/plots.js';
import * as G from './globe.js';
import * as V from './globe-view.js';
import { planetMap } from './globe-map.js';
import { html } from '../../ui/html.js';
import { consumeMode } from './consume.js';
import { failSay } from './parts.js';
import { paramsOf } from './state.js';

const TRIES = 2; // 拉满了排、排不下的，降一点再排几回

/**
 * page 是 main.js 给的几样：st、ui；ask(类型, 参数) 问后台；start(参数, 预告) 排一张；show() 照 ui 重画；save()；
 * snap() 现在这张图记成一份，back(那份) 放回画布；clear() 回到还没排的样子；label(蓝图串) 外语页把蓝图的名字换成那种语言；
 * joined(这一次的记录) 排完拼好了，报给统计，回这一次的编号；picture(哪一块, [{ str, place, times }]) 画一块地方的小图，回图片地址（globe-pic.js）
 */
export function createGlobe({ st, ui, ask, start, show, save, snap, back, clear, nameOf, toast, label = (s) => s, picture = null, joined = () => null }) {
  const shots = new Map(), copies = new Set(); // copies：单独复制过哪一块的哪张
  let plan = null, jobs = [], queue = [], now = null, asking = false, home = null, shown = null, tries = 0, open = false;
  let count = 0; // 每张图存一次给一个新的号：重排过、改过物流站的，拼图就认得出不是原来那张
  let fresh = false; // plan 是照现在的设置问的（改了设置、后台还没回的时候不是）
  let planned = null; // 拼好了、在等后台回话的那次拼图
  let whole = null, joining = null; // 拼好的那一张 { sign 哪几张拼的, str, error 拼不成的原因, parts 分开贴的几份（copied 复制过没有） }；正在拼的那几张
  let near = false; // 画布上放大看着选中的那块；平常看整颗星
  const solos = new Map(); // 哪一块 → 它单独的那张 { sign 哪几张拼的, str, buildings 几座, run 哪一次排的 }，点画布上那块就复制它
  let all = 0, spent = 0, top = 0; // 这一轮要排的几张一共约几秒、排完的占几秒、进度条到过哪（只进不退）
  let t0 = 0, secs = 0; // 这一轮什么时候开始的、一共用了几秒
  let moving = null; // 产量正拉着、后台还没回话的那块：小图对不上了，画布上先涂几成
  const tops = new Map(); // 产线的设置（lineSign）→ 真排出来各样最多做到多少：比估的准，画布上的「最多」、几成照它写
  const again = new Map(); // 哪张图 → 排过几次：同样的设置再排一次换一个种子（同直接生成）
  let ticket = 0; // 开排一张、停下都换一个号：问后台回来号不对的，是停下以前那次的，不算数（停下马上再点，排的又是同一张，光看 now 认不出）
  const pics = new Map(); // 哪一块 → { sign 哪几张画的, url }
  const on = () => G.globeOn(st);
  /** 正在排（或者正要排下一张）：先不给换。排到一半没有结果的（超时弹窗关掉了）不算 */
  const busy = () => !!now && (asking || !!ui.run);

  const rows = () => V.plotRows(st, { plan, jobs, shots, running: busy() ? now : null, copies, busy: busy(), seen: opens, display });
  /** 选中那块排不了的整句原因：条里只放得下两行 */
  const whyNow = () => rows().find((r) => r.key === st.globe.at)?.say ?? '';
  const keepShot = (id, keepWarpers) => shots.set(id, { ...snap(), no: ++count, keepWarpers });
  const done = (j) => shots.get(j.id)?.look === 'done';
  // 报错的块没有排图任务，光看任务会和没勾它时的旧图对上。
  const unplanned = () => st.globe.on.find((key) => plan?.plots?.[key]?.error || !plan?.plots?.[key]?.sheets?.length);
  const allDone = () => jobs.length > 0 && jobs.every(done);
  /** 这块有没有排出来的图（排不成的也算）；放的是产线，不是阵列。没有图的产线才有工序图可看 */
  const drawn = (key) => V.jobsAt(jobs, key).some((j) => shots.has(j.id)), isLine = (key) => !consumeMode(G.plotData(st, key));
  /** 现在勾上的几块是哪几张图：和拼的时候一样，拼好的那张才算数 */
  const signOf = (key) => JSON.stringify(jobs.filter((j) => j.at[key]).map((j) => [shots.get(j.id)?.no, j.at[key]]));
  // 单块也带着各处阵列的座数，别处改了份数也要等新信标。
  const sign = (only) => PLOT_KEYS.map((key) => (!only || key === only || plan?.plots?.[key]?.kind === 'array' ? signOf(key) : '')).join();
  /** 这块地方单独的那张。改过这一块、后台还没回话的不给 */
  const soloOf = (key) => { const p = solos.get(key); return fresh && !now && key !== moving && p?.sign === sign(key) ? p : null; };

  /** 点画布上这块，有没有东西可放大看：排好的看图，还没排的产线看工序图；阵列没有工序图 */
  const opens = (key) => isLine(key) || (fresh && key !== moving && drawn(key));

  const topOf = (key) => tops.get(V.lineSign(st, key)) ?? null;
  /** 估的最多换成真排出来的 */
  function takeTops() {
    for (const [key, r] of Object.entries(plan?.plots ?? {})) {
      const top = r.kind === 'line' ? topOf(key) : null;
      if (!top) continue;
      r.most = top;
      if (r.full || G.fillOf(G.plotData(st, key)) === 1) r.rates = top;
    }
  }
  /** 一张产线排完了，记下真的最多：铺满的是做到多少，照填的数排成的只会更多，放不下的照后台反推的 */
  function learn(job, res) {
    const key = job.keys[0], r = plan?.plots?.[key];
    if (r?.kind !== 'line' || !res) return;
    const made = r.ids.map((id) => res.filled?.find((x) => x.item === id)?.rate ?? 0), full = !!job.params.grow;
    const top = res.full ? res.most : made.every((v) => v > 0) && (full || made.some((v, i) => v > r.most[i])) ? made : null;
    if (top?.length !== r.ids.length) return;
    tops.set(V.lineSign(st, key), top);
    takeTops();
  }

  function takePlan(d) {
    plan = d?.error ? null : d;
    fresh = true;
    moving = null;
    takeTops();
    G.takeRates(st, plan);
    jobs = plan ? V.jobsOf(st, plan) : [];
    takeMade();
    for (const key of PLOT_KEYS) draw(key);
    save();
    planned?.();
  }
  /** 排好的几块写成真做到的产量：结果里的 filled 是一张图的，一块几张、贴几次的合起来 */
  function takeMade() {
    for (const key of PLOT_KEYS) {
      const mine = V.jobsAt(jobs, key), sum = new Map();
      if (!mine.every((j) => shots.get(j.id)?.res?.filled)) continue;
      for (const j of mine) for (const { item, rate } of shots.get(j.id).res.filled) sum.set(item, (sum.get(item) ?? 0) + rate * j.times);
      G.takeMade(st, key, sum);
    }
  }
  /** 阵列重复贴会凑整。画布和目标框照信标写实数，保留手填的数供下次排图。 */
  function display(key, d) {
    const r = plan?.plots?.[key];
    if (moving || r?.kind !== 'array' || !r.per || (!me.whole && !soloOf(key))) return d;
    const n = r.sheets.reduce((sum, s) => sum + s.n * s.times, 0);
    return { ...d, targets: [{ ...d.targets[0], n, rate: n * r.per }] };
  }
  /** 一张排好的图拼的时候要的：摆在哪以排完的结果为准（东西少的产线会少用几条带） */
  const pieceOf = (j) => {
    const { str, res, keepWarpers } = shots.get(j.id);
    // 记住的翘曲器设置套在整张新图上，出图后手改的只管那一站。设回 1000 时从蓝图里看不出来。
    const keep = j.params.stationPrefs?.warper ? res?.stationCfg?.map((_, k) => k) : keepWarpers;
    return { str, place: res?.place ?? j.place, times: j.times, ...(keep?.length && { keepWarpers: keep }) };
  };
  const placed = () => PLOT_KEYS.flatMap((key) => V.jobsAt(jobs, key)).filter(done);
  /** 排好的几张图，物流站充电一共最多多少（瓦） */
  const charge = () => placed().reduce((n, j) => n + (shots.get(j.id).res?.energy?.stationCharge ?? 0) * j.times, 0);
  /** 这几块一共几座物流站 */
  const stations = (keys) => keys.flatMap((key) => V.jobsAt(jobs, key)).reduce((n, j) => n + (shots.get(j.id).res?.stationCfg?.length ?? 0) * j.times, 0);
  /** 总账：没排的照估的，排好的产线照真做到的 */
  function ledger() {
    if (!plan) return null;
    const list = PLOT_KEYS.flatMap((key) => {
      const r = plan.plots[key];
      if (!r || r.error) return [];
      const mine = V.jobsAt(jobs, key), real = mine.length === 1 && done(mine[0]) ? shots.get(mine[0].id).res?.ledger : null;
      return [real ?? r];
    });
    return ledgerOf(list);
  }
  const secsOf = (j) => plan.plots[j.keys[0]].seconds / V.jobsAt(jobs, j.keys[0]).length;
  /** 一块的图都排好了：画它的小图放进星球里，画好再重画一次页面 */
  async function draw(key) {
    const mine = V.jobsAt(jobs, key), now = signOf(key);
    if (!picture || !mine.length || !mine.every(done) || pics.get(key)?.sign === now) return;
    let url = null;
    try { url = await picture(key, mine.map(pieceOf)); } catch (e) { console.warn('[dsp-handcraft] 小图没画成', key, e); } // 画不成就照旧涂色块，不耽误复制
    if (now !== signOf(key)) {
      if (url) URL.revokeObjectURL(url);
      return;
    }
    if (pics.has(key)) URL.revokeObjectURL(pics.get(key).url);
    pics.delete(key);
    if (url) pics.set(key, { sign: now, url });
    show();
  }
  const drawFor = (j) => { for (const key of j.keys) draw(key); };
  /** 现在还对得上的小图：改了哪块，那块就没有 */
  const picsNow = () => new Map([...pics].filter(([key, p]) => key !== moving && p.sign === signOf(key)).map(([key, p]) => [key, p.url]));
  /** 选中那块的第一张图（阵列一条带一张）交什么参数：预告、工序图照它；没有就照整块的 */
  const viewParams = () => V.jobsAt(jobs, st.globe.at)[0]?.params ?? (G.lineOk(st) && !consumeMode(st) ? { ...paramsOf(st), whole: '1', big: '1' } : null); // 还没有要排的图：照整条带的算

  /** 选中的那块有排好的图就放上来（有好几张的放头一张能用的），没有就回到工序图。返回放没放 */
  function reveal(job = V.jobsAt(jobs, st.globe.at).find(done) ?? V.jobsAt(jobs, st.globe.at).find((j) => shots.has(j.id))) {
    shown = job && shots.has(job.id) ? job.id : null;
    if (shown) back(shots.get(shown));
    else clear();
    return !!shown;
  }

  async function next() {
    now = queue.shift() ?? null;
    if (!now) return finish();
    const job = now, mine = ++ticket;
    G.select(st, job.keys[0]);
    asking = true;
    show(); // 左上角换回开排前那块，先不给改
    const [fc, chain] = await Promise.all([ask('forecast', job.params), ask('chain', job.params)]);
    if (mine !== ticket) return; // 停下了
    asking = false;
    if (!fc || fc.error) {
      shots.set(job.id, { look: 'error', err: { title: '排不了', text: failSay(fc?.error) }, fc, chain });
      return next();
    }
    shown = job.id;
    const n = again.get(job.id) ?? 0;
    again.set(job.id, n + 1);
    start({ ...job.params, again: n }, { fc, chain });
  }
  function finish() {
    const bad = jobs.find((j) => shots.get(j.id)?.look === 'error');
    fresh = true; // 排的时候改设置会停下，排到这里就是没改过
    G.select(st, bad?.keys[0] ?? (V.jobsAt(jobs, home).length ? home : jobs[0].keys[0]));
    save();
    secs = (performance.now() - t0) / 1000;
    join(); // 先记下在拼了，再把图放上来：复制按钮不会先亮一下
    reveal(bad);
    if (bad) toast('有的图没排成，原因写在那一块上', { kind: 'warn' });
  }
  /** 拼成一张，每块地方也单独给一张：一块一条，从北到南；一张图贴在两块的写两条。有的图没排成就只给排好的那几块。等的时候改了哪块，回来的就不算数了 */
  async function join() {
    const mark = sign(), request = joining = { sign: mark }, all = allDone();
    const ready = PLOT_KEYS.filter((key) => { const mine = V.jobsAt(jobs, key); return mine.length && mine.every(done); });
    const r = ready.length ? await ask('globeJoin', { pieces: ready.flatMap((key) => V.jobsAt(jobs, key).map((j) => ({ key, ...pieceOf(j) }))), goals: V.goalsOf(st, jobs, ready) }) : null;
    const error = r?.error || r?.errors?.[0] || (r?.str ? '' : '后台没回话');
    const str = error || !all ? '' : await label(r.str);
    const parts = error || !all ? [] : await Promise.all((r.parts ?? []).map(async (p) => ({ ...p, str: await label(p.str), copied: false })));
    const single = await Promise.all(Object.entries(r?.plots ?? {}).map(async ([key, p]) => [key, { ...p, str: await label(p.str) }]));
    // 拼着的时候动过设置：等后台回了话再看这张还算不算数，没真改到的照收，不用再点一次
    if (on() && !fresh) await new Promise((ok) => { planned = ok; });
    if (joining !== request) return;
    joining = planned = null;
    if (!on() || mark !== sign()) return;
    if (!ready.length) return show();
    const missing = PLOT_KEYS.filter((key) => V.jobsAt(jobs, key).length && !ready.includes(key));
    const run = { seq: joined({ ...V.record(st, ready), secs, machines: placed().reduce((n, j) => n + j.n * j.times, 0), buildings: r?.buildings ?? 0, parts: r?.parts?.length ?? 0, stations: stations(ready), missing, error: String(error) }), sent: new Set() };
    solos.clear();
    for (const [key, one] of single) solos.set(key, { sign: sign(key), ...one, run });
    if (!all || unplanned()) return show();
    whole = { sign: mark, str, error: String(error), buildings: r?.buildings ?? 0, parts, run, retry: !!r?.partsFailed };
    show();
    toast(error ? `没拼成一张：${error}` : parts.length ? `拼好了，建筑多，可以分 ${parts.length} 份贴` : '拼好了，复制后贴一次就行', { kind: error ? 'warn' : 'ok' });
  }

  const me = {
    on, shots,
    /** 每分钟多少、要贴哪几张：每次改了设置先问这个，再问选中那块的预告 */
    askPlan: () => V.planAsk(st, topOf),
    /** 设置改了，等后台回话：这会儿点回别的块，拼好的那张先不给复制 */
    touch() { fresh = false; },
    takePlan, viewParams,
    get error() { return !st.globe?.on.length ? '先勾一个位置' : plan ? V.errorOf(st, st.globe.at, plan.plots?.[st.globe.at]) : '后台没回话，再试一次'; },
    /** 点「生成蓝图」：排还没有的；都有了、只差拼的就拼，拼过了就全部重排 */
    go() {
      if (busy()) return; // 第一张还没开排时连点两下
      const bad = unplanned();
      if (bad) {
        G.select(st, bad);
        show();
        return toast(me.error || '后台没回话，再试一次', { kind: 'warn', settings: true });
      }
      if (!jobs.length) return toast('先勾一个位置', { kind: 'warn', settings: true });
      const left = jobs.filter((j) => !done(j));
      copies.clear();
      home = st.globe.at;
      t0 = performance.now();
      if (!left.length && (whole?.sign !== sign() || whole.retry)) return finish(); // retry：拼图那块代码没下下来，图都在，只重拼
      whole = null;
      solos.clear();
      const keep = new Set(left.length ? jobs.map((j) => j.id) : []); // 对不上的旧图放掉：一张大图几万个建筑，留着占内存
      for (const id of [...shots.keys()]) if (!keep.has(id)) shots.delete(id);
      queue = left.length ? left : [...jobs];
      tries = 0;
      near = false; // 排的时候看整颗星，一块一块画出来
      [all, spent, top] = [queue.reduce((n, j) => n + secsOf(j), 0), 0, 0];
      next();
    },
    /** 平常那条路排完一张。拉满了、排完才知道放不下的，降一点再来 */
    async took() {
      if (!now || ui.run || (ui.look !== 'done' && ui.look !== 'error')) return;
      const job = now, mine = ticket;
      learn(job, ui.res);
      if (ui.look === 'error' && ui.res?.full && st.globe.fill !== 0 && tries < TRIES) {
        const was = st.globe.fill;
        st.globe.fill = +(G.fillOf(G.plotData(st, st.globe.at)) * (tries++ || !topOf(st.globe.at) ? 0.92 : 0.97)).toFixed(3); // 最多已经换成反推的（learn），头一回只再让一点
        asking = true;
        const less = await ask('globe', V.planAsk(st, topOf));
        if (mine !== ticket) return;
        if (less?.plots?.[st.globe.at] && !less.plots[st.globe.at].error) {
          takePlan(less);
          queue = [...V.jobsAt(jobs, st.globe.at), ...queue.filter((j) => jobs.some((x) => x.id === j.id))];
          return next();
        }
        st.globe.fill = was; // 后台没答上来：这张当没排成，接着排下一张
        asking = false;
      }
      tries = 0;
      spent += secsOf(job);
      keepShot(job.id);
      takeMade();
      if (done(job)) drawFor(job);
      next();
    },
    /** 停下：排好的留着，剩下的不排了，选中的回到开排前那块 */
    stop() {
      if (now && home) G.select(st, home);
      now = null;
      ticket++;
      asking = false;
      queue = [];
    },
    /** 画布上看的是整颗星，还是放大看着选中的那块 */
    get planet() { return on() && !near; },
    look(close) { near = close; },
    /** 左上角写哪块的目标：正排着图的时候一块一块换过去，左上角还是开排前选中的那块，先不给改 */
    get goal() {
      const lock = busy(), key = lock ? home : st.globe.at, on = st.globe.on;
      return { key, st: display(key, lock ? G.plotState(st, key) : st), name: on.length > 1 ? plotOf(key).name : '', none: !on.length, lock };
    },
    /** 要排的几张一共走到几成。p 是正在排的那张走到几成（不知道给空的） */
    progress(p) {
      if (now && all > 0) top = Math.max(top, Math.min(0.99, (spent + (p ?? 0) * secsOf(now)) / all));
      return top;
    },
    get running() { return !!now; },
    /** 有没有哪张排成了：没拼成一张时，点那一块还能单独复制 */
    get any() { return jobs.some(done); },
    pick(key) {
      if (busy()) return true;
      this.stop();
      G.select(st, key);
      save();
      if (!reveal(fresh ? undefined : null)) return false; // 刚改了设置、后台还没回话：存着的图对不上了，不放上来
      show();
      return true;
    },
    more() { open = !open; show(); },
    /** 画布上这张复制过了：写上，贴到哪一张不会记混 */
    copied() {
      if (!on() || !shown) return;
      copies.add(V.copyKey(st.globe.at, shown));
      const list = V.jobsAt(jobs, st.globe.at), i = list.findIndex((j) => j.id === shown), more = [...list.slice(i + 1), ...list.slice(0, i)].find(done);
      if (more) reveal(more);
      show();
    },
    /** 这块地方单独的那张：放大看着它时，右上角复制的就是这张（没有是 null） */
    solo: soloOf,
    opens,
    /** 底栏的「工序图」，看选中的那块：off 是现在不能看的原因。正在排的时候没有这一格（null），看整颗星时正在拼、那块排好了的也没有 */
    get graph() {
      if (now || (!near && (me.stage !== 'wait' || drawn(st.globe.at)))) return null;
      return { off: !st.globe.on.length ? '先勾一个位置' : isLine(st.globe.at) ? '' : '阵列没有工序图' };
    },
    /** 这块单独复制过了：以后贴别的块，要对着它的信标 */
    soloCopied(key) {
      for (const j of V.jobsAt(jobs, key)) copies.add(V.copyKey(key, j.id));
      show();
    },
    /** 选中的那块有好几张图 */
    /** 没拼成、一张一张复制时：正看着的是这块的第几张、一共几张、要贴几次 */
    get sheet() {
      const list = V.jobsAt(jobs, st.globe.at), i = list.findIndex((j) => j.id === shown);
      return { i: i + 1, all: list.length, times: list[i]?.times ?? 1 };
    },
    /** 正在排的这张贴在哪几块（上报带着） */
    get plots() { return now?.keys ?? null; },
    /** 反馈带的：勾了哪几块、各做什么 */
    record: () => V.record(st, st.globe.on),
    /** 改了画布上这张的物流站：存着的那份跟着换，拼好的那张不算数了 */
    edited(warper) {
      if (!on() || !shown) return;
      const keep = shots.get(shown).keepWarpers ?? [];
      if (warper != null && !keep.includes(warper)) keep.push(warper);
      keepShot(shown, keep);
      drawFor(jobs.find((j) => j.id === shown));
    },
    /** 拼成的那一张走到哪了：run 正在一张一张排，wait 有的还没排、或者还没拼，join 正在拼，whole 拼好了，apart 没拼成（或者有的图没排成），只能一块一块复制 */
    get stage() {
      if (now) return 'run';
      if (!fresh || moving || !jobs.length || unplanned() || jobs.some((j) => !shots.has(j.id))) return 'wait';
      if (!allDone()) return 'apart';
      const s = sign();
      return joining?.sign === s ? 'join' : whole?.sign !== s ? 'wait' : whole.error ? 'apart' : 'whole';
    },
    /** 拼好的那一张（没拼好是 null） */
    get whole() { return on() && me.stage === 'whole' ? whole : null; },
    /** 手填的座数改了，即使凑整后还能用同一张底图，也要等重拼才显示实数。 */
    ownRate() {
      G.ownRate(st);
      if (!on() || !consumeMode(st)) return;
      whole = joining = null;
      for (const p of G.picked(st)) if (p.key === st.globe.at || (p.same && p.twin === st.globe.at)) solos.delete(p.key);
    },
    /** 拉到最多的几成：先照上次说的最多自己算，松手再问后台 */
    slide(fill) { moving = st.globe.at; G.slide(st, fill, plan); },
    /** 拉了又拉回原处，没改 */
    release() { moving = null; },
    twin: () => G.sameAsTwin(st),
    /** 勾上一块、去掉一块。勾掉的那几张排好的图还留着，勾回来不用重排 */
    tick(key) { me.stop(); G.tick(st, key); },
    get secs() { return secs.toFixed(0); },
    /** 看整颗星时底栏右边那句：排的时候写在排哪块、做到哪一步 */
    hint: (stage) => (now ? `正在排${now.keys.map((k) => plotOf(k).name).join('、')}${stage ? `：${stage}` : ''}` : !st.globe.on.length ? '点一块地方勾上它' : whyNow() || (me.stage === 'wait' && st.globe.on.some((key) => isLine(key) && !drawn(key)) ? '点一块看工序图，横着拖调产量' : st.globe.on.some(soloOf) ? '点一块放大，横着拖调产量' : st.globe.on.length > 1 ? '点一块改它，横着拖调产量' : '横着拖调产量')),
    /** 要在图示上拖这一块：先选中它。排着图的、不知道最多是多少的不给拖 */
    grab: (key) => !!rows().find((r) => r.key === key)?.can && me.take(key),
    /** 接下来改的是这一块：选中它。正在排的时候不行 */
    take(key) {
      if (busy()) return false;
      me.stop();
      G.select(st, key);
      return true;
    },
    /** 画布上的整颗星 */
    map: () => planetMap(st, rows(), nameOf, { at: me.goal.key, pics: picsNow(), busy: busy() }),
    /** 别的已经复制过：地上多半有对齐用的信标了 */
    begun: (key) => !!whole?.parts?.some((p) => p.copied) || rows().some((r) => r.key !== key && r.copied),
    /** 分开贴的第 i 份复制过了 */
    partCopied(i) {
      if (!whole?.parts?.[i]) return;
      whole.parts[i].copied = true;
      show();
    },
    /** 右栏：分开粘贴（拼好了、建筑多的才有） */
    parts: () => V.partsBlock(me.whole?.parts),
    /** 右栏：推荐贴图的 mod */
    mod: V.modBlock,
    /** 右栏的总账 */
    ledger: () => V.ledgerBlock(ledger(), nameOf, { open, charge: charge() }),
    /** 看整颗星时底栏的读数：[名字, 数, 单位]。用电、发电排完才写，同右栏 */
    get reads() {
      const n = jobs.filter(done).length, l = ['whole', 'apart'].includes(me.stage) ? ledger() : null, w = me.whole;
      return [['图', now ? `${n}/${jobs.length}` : `${jobs.length}`, '张'], ...(w?.buildings ? [['建筑', w.buildings, '台']] : []), ...(l ? [['用电', ...V.power(l.use)], ['发电', ...V.power(l.gen)]] : [])];
    },
    /** 「生成蓝图」下面那行小字 */
    get sub() {
      if (!st.globe?.on.length) return '先勾一个位置';
      if (fresh && unplanned()) return '先改好设置';
      const left = jobs.filter((j) => !done(j));
      if (!left.length && jobs.length) return whole?.sign === sign() ? '全部重新排一遍' : '图都排好了，只差拼成一张';
      const secs = left.reduce((n, j) => n + secsOf(j), 0);
      return left.length ? `${left.length} 张图，约 ${Math.max(1, Math.ceil(secs))} 秒` : '';
    },
  };
  return me;
}
