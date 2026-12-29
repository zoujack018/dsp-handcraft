// 全球：六块各是什么样子（画布上的整颗星 globe-map.js 照它画）；放大看一块时的「只复制这一块」、右栏的分开粘贴和总账；还有问后台、排图时每一块交什么参数。
// 左上角就是直接生成那一块（parts.js 的 goalBlock），改的是画布上选中的那块地方。设计见 docs/globe.md
import { bandText, plotOf } from '../../../../src/planet/plots.js';
import { html } from '../../ui/html.js';
import { rowList } from '../../ui/panel.js';
import { num, rateText } from '../../lib/format.js';
import { LAUNCH_UNIT, consumeMode, launchMode, energyCount, energyPer } from './consume.js';
import { fillOf, picked, plotData, plotList, plotState, toneOf, usedOf } from './globe.js';
import { paramsOf } from './state.js';

/** 一块地方的参数。照几成填产量的，目标一律写 60（定过比例的写比例）：后台照它算出来的数才不会跟着上一次的变 */
function plotParams(st, key) {
  const d = plotData(st, key), p = paramsOf(plotState(st, key));
  return d.fill === 0 ? p : { ...p, targets: p.targets.map((t, i) => ({ ...t, rate: d.mix?.[i] ?? 60 })) };
}
/** 问后台的那份（worker/globe.js）：只问勾上的 */
export const planAsk = (st, mostOf = () => null) => ({ plots: picked(st).map(({ key, data: d }) => {
  const most = d.fill == null ? null : mostOf(key);
  return { key, fill: fillOf(d), params: plotParams(st, key), ...(d.fill !== 0 && d.mix ? { mix: true } : {}), ...(most ? { most } : {}) };
}) });
/** 一块产线除了做多少以外的设置：一样的，排过一次就知道真的最多是多少 */
export function lineSign(st, key) {
  const p = plotParams(st, key), one = p.targets[0]?.rate || 1;
  return JSON.stringify({ ...p, targets: p.targets.map((t) => [t.target, +(t.rate / one).toFixed(3)]) });
}

/** 报给统计的一次全球：params 几块共用的设置，plots 各做什么；targets 是几块合起来的目标（格式见 server/report/README.md） */
export function record(st, keys) {
  const { targets, raw, recipes, rare, rareOff, rareAcid, again, ...shared } = keys.length ? plotParams(st, keys.find((k) => !consumeMode(plotData(st, k))) ?? keys[0]) : paramsOf(st); // 共用的照一块产线的写
  const plots = Object.fromEntries(keys.map((key) => {
    const d = plotData(st, key), p = plotParams(st, key);
    return [key, { targets: d.targets.map((t) => ({ target: t.id, rate: t.rate })), fill: fillOf(d), ...(p.raw?.length ? { raw: p.raw } : {}), ...(Object.keys(p.recipes ?? {}).length ? { recipes: p.recipes } : {}), ...(d.rare ? {} : { rare: false }), ...(d.rareOff.length ? { rareOff: d.rareOff } : {}) }];
  }));
  return { params: { ...shared, lat: 'globe', plots }, targets: Object.values(plots).flatMap((p) => p.targets) };
}

/** 一张图交给引擎的参数 */
const sheetParams = (st, key, s) => ({ ...plotParams(st, key), targets: s.targets, ...(s.band != null ? { band: s.band } : {}), ...s.more });
/**
 * 要排的图，参数一样只排一次。南北用同一张也能贴不同份数，贴几次、摆在哪按块记在 at 里。
 * 后台给的一张图里 more 是这张另外要交给引擎的参数。
 * 赤道先排：最大的那张，排不下早知道
 */
export function jobsOf(st, plan) {
  const jobs = new Map();
  for (const key of ['nequator', 'sequator', 'north', 'south', 'npole', 'spole']) for (const s of plan?.plots?.[key]?.sheets ?? []) {
    const params = sheetParams(st, key, s), id = JSON.stringify(params);
    const job = jobs.get(id) ?? { id, params, keys: [], band: s.band ?? null, at: {} };
    job.keys.push(key);
    job.at[key] = { times: s.times, rows: s.rows ?? 1, n: s.n, place: s.place ?? null };
    jobs.set(id, job);
  }
  return [...jobs.values()];
}
export const jobsAt = (jobs, key) => jobs.filter((j) => j.at[key]).map((j) => ({ ...j, ...j.at[key] }));
/** 几块地方各做什么、做多少，写在对齐的信标上：产线写真做到的产量，阵列写几台 */
export const goalsOf = (st, jobs, keys) => keys.map((key) => {
  const d = plotData(st, key), count = new Map();
  if (!consumeMode(d)) return { key, list: d.targets.map((t) => ({ id: t.id, rate: t.rate })) };
  for (const j of jobsAt(jobs, key)) for (const t of j.params.targets) count.set(t.target, (count.get(t.target) ?? 0) + j.n * j.times);
  return { key, list: [...count].map(([by, n]) => ({ by, count: n })) };
});
export const copyKey = (key, id) => `${key} ${id}`;

/** 产量后面的单位：阵列照它自己的，别的每分钟 */
const unitOf = (d, t) => (launchMode({ recipes: d.recipes }, t) ? LAUNCH_UNIT[t.id].replace(/^\S+ \/ 分钟$/, '/ 分') : '/ 分');
export const big = (v) => (v >= 1e4 ? num(Math.round(v), 0) : rateText(v));
/** 一块放什么、多少，写成一行 */
export function amountOf(st, d) {
  const [t] = d.targets;
  return d.targets.length > 1 ? `${d.targets.length} 样` : energyPer(st, d, t) ? `${num(energyCount(st, d, t))} 座` : `${big(t.rate)} ${unitOf(d, t)}`;
}
/** 最多多少，和上面同一个单位：论台、论座的带上单位，每分钟多少的只写数 */
export function mostOf(st, d, most) {
  const [t] = d.targets, per = energyPer(st, d, t), n = big(per ? Math.round(most / per) : most), unit = launchMode(d, t) ? LAUNCH_UNIT[t.id] : '';
  return /^[台座]$/.test(unit) ? `${n} ${unit}` : n;
}
/** 后台说的排不了的原因，写给人看：填过头的换成这块自己的单位，四位数起加逗号 */
export function errorOf(st, key, r) {
  if (!r?.error) return '';
  if (r.most && !r.small) return `放不下，最多 ${mostOf(st, plotData(st, key), r.most[0])}`;
  return r.error.replace(/\d{4,}/g, (n) => num(Number(n), 0));
}

/** 六块，从北到南：plotList 的那些，加上用了几成 used、最多多少 most、什么颜色 tone、排到哪了 state、bad 有没有出错、can 能不能在图示上拖（知道最多是多少、没在排）、why 排不了的原因，写在条里（太小的只写头一句，怎么办写在左栏），brief 两极的圆里只放得下的三个字，say 底栏写的整句、
 * ready 能不能点一下就复制（solo(哪一块) 有它单独的那张），copied 复制过没有 */
export function plotRows(st, { plan, jobs, shots, running, copies, busy = false, solo = () => null, display = (key, d) => d }) {
  return plotList(st).map((p) => {
    const { key, data, same, on } = p, r = plan?.plots?.[key], mine = jobsAt(jobs, key), used = usedOf(data, r);
    if (!on) return { ...p, used: 0, most: 0, tone: '', bad: false, state: '', why: '', brief: '', say: '', can: false, ready: false, copied: false };
    const failed = mine.map((j) => shots.get(j.id)).find((s) => s?.look === 'error'), bad = !!r?.error || !!failed, tone = toneOf(used);
    const ready = !busy && !!solo(key);
    const state = running?.keys.includes(key) ? '在排' : bad && !r?.small && !tone ? '不行' : busy && mine.length && mine.every((j) => shots.get(j.id)?.look === 'done') ? '好了' : same ? '同北边' : '';
    const most = r?.most?.[0] ?? 0, over = tone && most ? `放不下，最多 ${mostOf(st, data, most)}` : '';
    const say = over || errorOf(st, key, r) || (failed?.err?.text ?? ''), why = r?.small ? say.split('。')[0] : say; // 条里、底栏写的
    return { ...p, data: display(key, data), used, most, tone, bad, state, why, say, brief: over || (say && (r?.error ? '放不下' : '没排成')), can: !busy && r?.most?.[0] > 0, ready, copied: ready && mine.length > 0 && mine.every((j) => copies.has(copyKey(key, j.id))) };
  });
}
/** 贴下去要卡很久的：游戏确认粘贴时每座都和图里的每一座比一遍，时间跟着座数的平方长（docs/globe.md「分开粘贴」）。用户贴 3.3 万座的一份就嫌久，取 2 万座 */
const SLOW = 20000;
export const slowPaste = (n) => n > SLOW;
const cls = (...list) => list.filter(Boolean).join(' ');
/** 用了几成写成宽度 */
export const pct = (used) => `${(Math.min(used, 1) * 100).toFixed(1)}%`;

/** 产量后面写什么：排的时候写走到哪，平常写用了几成。铺满的不写；太小的原因写在条里（用户 12/27） */
export const stateOf = ({ used, tone, state }) => state || (tone ? '放不下' : used > 0.9995 ? '' : `${Math.max(1, Math.round(used * 100))}%`);
/**
 * 放大看着一块时，画布左上角名字后面：「只复制这一块」，和在整颗星上点它一样（main 为真时右上角那个大按钮就是复制这一块，这里不重复）。
 * 有好几张的（极地两条纬度带）、一张要贴几次的，一张一格：点哪张看哪张，复制的是正看着的那张
 */
export function sheetRows(st, { jobs, shots, shown, copies, main = false }) {
  const { at } = st.globe, mine = jobsAt(jobs, at), many = mine.length > 1, list = many || mine[0]?.times > 1;
  if (!mine.some((j) => j.id === shown) || (main && !list)) return '';
  return html`${list ? html`<div class="gn-gs" role="group" aria-label="看哪张图">${mine.map((j) => html`<button type="button" class="gn-near${j.id === shown ? ' on' : ''}" data-act="g-sheet" data-v="${String(jobs.findIndex((x) => x.id === j.id))}"${shots.has(j.id) ? '' : html` disabled`}>${j.band != null ? html`<span class="bl">${bandText(j.band)}</span>` : ''}<span class="gn-gs-n num bl">${num(j.n, 0)} ${j.params?.energyByCount ? '座' : '台'} · ${copies.has(copyKey(at, j.id)) ? '已复制' : j.rows > 1 ? `贴 ${j.times} 次，${j.rows} 排` : `贴 ${j.times} 次`}</span></button>`)}</div>` : ''}${main ? '' : html`<button type="button" class="gn-near" data-act="copy-one"><span class="bl">${many ? '只复制这一张' : '只复制这一块'}</span></button>`}`;
}

/**
 * 右栏最上面「分开粘贴」：整张太大，贴的时候游戏会卡住，切成几份从上往下一份一份贴。点一行复制那一份，复制过的写上。
 * parts 是 src/planet/split.js 切的几份，照贴的先后
 */
export function partsBlock(parts) {
  if (!parts?.length) return '';
  return html`<section class="gn-gl-c" aria-label="分开粘贴"><h2 class="nx-label bl">分开粘贴</h2>
<ol>${parts.map((p, i) => html`<li><button type="button" class="${cls('gn-gl-b', p.copied && 'did')}" data-act="copy-part" data-v="${String(i)}"><span class="gn-gl-w"><b class="num">${String(i + 1)}</b><span class="bl">${p.name}</span>${p.of > 1 ? html`<span class="num">${`${p.i}/${p.of}`}</span>` : ''}</span><span class="gn-gl-n bl">${p.copied ? '已复制' : '复制'}</span></button></li>`)}</ol></section>`;
}

const PASTE_MOD = 'https://thunderstore.io/c/dyson-sphere-program/p/DSPCraftingSpeed/FastBlueprintPaste/';
/** 右栏「分开粘贴」下面：推荐一个让贴图不那么卡的 mod，全球都写，不看几座（docs/globe.md「分开粘贴」） */
export const modBlock = () => html`<section class="gn-gl-c" aria-label="贴得更快"><h2 class="nx-label bl">贴得更快</h2><p>推荐装这个 mod，贴图快很多。</p>
<a class="gn-gl-b" href="${PASTE_MOD}" target="_blank" rel="noopener"><span class="gn-gl-w"><b>FastBlueprintPaste</b></span><span class="gn-gl-n bl">去下载</span></a></section>`;

/** 用电、发电写成 [数, 单位]：不到 0.1 GW 的写 MW */
export const power = (w) => (w > 0 && w < 1e8 ? [num(w / 1e6, 0), 'MW'] : [num(w / 1e9, 1), 'GW']);
const gw = (w) => power(w).join(' ');
/** 右栏的总账（看整颗星时）：电、要从外星运来的、能运走的。只列数，不当成错。charge 是排好以后物流站充电最多多少瓦 */
export function ledgerBlock(l, nameOf, { open = false, charge = 0 } = {}) {
  if (!l || !(l.bring.length || l.send.length || l.use || l.gen)) return '';
  const few = open ? l.bring.length : 8;
  const list = (rows) => rowList(rows.map((x) => [nameOf(x.item), big(x.rate)])), must = l.send.filter((x) => x.must), send = l.send.filter((x) => !x.must);
  return html`<section class="gn-gl-t" aria-label="总账"><h2 class="nx-label bl">总账</h2>
<dl class="gn-gl-p"><div><dt class="bl">用电</dt><dd class="num bl">${gw(l.use)}</dd></div><div><dt class="bl">发电</dt><dd class="num bl">${gw(l.gen)}</dd></div></dl>${charge ? html`<p class="gn-gl-q">物流站充电另算，最多 ${gw(charge)}，充满后很少。</p>` : ''}
${send.length ? html`<h3 class="gn-gl-h bl">能运走<small>每分钟</small></h3>${list(send)}` : ''}
${must.length ? html`<h3 class="gn-gl-h bl">多出来的<small>不运走会堵</small></h3>${list(must)}` : ''}
${l.bring.length ? html`<h3 class="gn-gl-h bl">要运来<small>每分钟</small></h3>${list(l.bring.slice(0, few))}${l.bring.length > 8 ? html`<button type="button" class="gn-gl-m bl" data-act="g-more" aria-expanded="${open ? 'true' : 'false'}">${open ? '收起' : `还有 ${l.bring.length - few} 样`}</button>` : ''}` : ''}
</section>`;
}
