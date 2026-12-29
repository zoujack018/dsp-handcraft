// 右栏「产量」（窄屏在图的下面）：这张蓝图从开工起每分钟出多少、第几分钟满产。数是后台试跑好的（web/src/yield-curve.js），这里只画。
// 几种成品的点哪种看哪种。灰的细线是左栏「冗余设计」换到另一头的那张；最下面列每种建筑几台，和量产计算器比（web/src/worker/more.js）。
// 字越少越好（用户 12/29）：左栏有的、图上看得出的、为什么多放都不写
import { html, raw } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { num, rateText } from '../../lib/format.js';
import { minuteOf } from '../../../src/yield-curve.js';

const W = 216, TOP = 22, FLOOR = 128, H = 150; // 图的宽、最高处、横轴、总高
const f1 = (v) => String(Math.round(v * 10) / 10);
const STEP = { 10: 2, 15: 5, 20: 5, 30: 10, 40: 10, 45: 15, 60: 20, 90: 30, 120: 30, 180: 60, 240: 60, 360: 120, 600: 200 }; // 横轴隔几分钟写一个数

/** 第 i 种成品第几分钟满产，没产够的是 null */
const fullOf = (flow, i) => (flow.goals[i].short ? null : flow.curve.goals[i].full ?? null);
/** 先看哪种：有没产够的看差得最多的，都够的看最慢的（和底栏「满产」同一个数） */
function firstOf(flow) {
  const lack = (i) => (fullOf(flow, i) == null ? 1e6 * (2 - Math.min(1, flow.goals[i].got / flow.goals[i].rate)) : fullOf(flow, i));
  return flow.curve.goals.reduce((k, _, i) => (lack(i) > lack(k) ? i : k), 0);
}

const mean = (list) => list.reduce((n, v) => n + v, 0) / list.length;
/** 一张图第 nth 种成品的线，画到第 minutes 分钟，一串 [第几分钟, 每分钟几个]。刚开工往上爬的 15 秒一点；爬到平常的量以后
 *  每分钟取一回平均（一小时以上的两分钟、更长的再多），细到 15 秒就糊成一片。两张图照一样的取法才好比。差一两分钟没量到的接平均 */
function trace(flow, nth, minutes) {
  const { pts } = flow.curve.goals[nth], late = mean(pts.slice(pts.length >> 1)), n = minutes * 4;
  const from = Math.min(n, pts.findIndex((v) => v >= late * 0.99)), k = 4 * Math.ceil(minutes / 60), rest = mean(pts.slice(from));
  const line = Array.from({ length: from + 1 }, (_, i) => [i / 4, pts[i]]);
  for (let i = from; i < n; i += k) line.push([Math.min(minutes, (i + k / 2) / 4), i + k <= pts.length ? mean(pts.slice(i, i + k)) : rest]);
  return [...line, [minutes, line.at(-1)[1]]];
}
/** 横轴画到第几分钟：和另一头那张比时放长些，看得到它也满产；但只到这张真量过的地方，后面不编 */
function axisOf({ curve }, other, nth) {
  const seen = Math.min(other?.ok ? other.curve.minutes : 0, curve.goals[nth].pts.length / 4 + 1);
  return Math.max(curve.minutes, ...Object.keys(STEP).map(Number).filter((m) => m <= seen));
}

/**
 * 第 nth 种成品的产量：横着是开工后第几分钟，竖着是每分钟出多少，从 0 起；平线是要的产量，竖线标满产那一分钟。
 * 灰的细线是 other（「冗余设计」换到另一头的那张）的同一种成品。流速监测器的检测线不画（用户 12/29「不要绿线」）
 */
function chart(flow, other, nth) {
  const { rate } = flow.curve.goals[nth], full = fullOf(flow, nth), minutes = axisOf(flow, other, nth), goal = rateText(rate), R = W - 7 - 6.5 * goal.length; // 右边让出写数的地方
  const own = trace(flow, nth, minutes), grey = other ? trace(other, nth, minutes) : [];
  const top = Math.max(1.1 * rate, ...[...own, ...grey].map((p) => p[1])), x = (m) => f1((m / minutes) * R), y = (v) => f1(FLOOR - ((FLOOR - TOP) * v) / top), g = y(rate);
  const line = (pts, cls, title = '') => `<path class="gn-yl-l${cls}" d="M${pts.map(([m, v]) => `${x(m)} ${y(v)}`).join('L')}">${title}</path>`;
  const at = full != null ? Number(x(full)) : 0, left = at > R * 0.6; // 太靠右的，字写在竖线左边
  return `<svg class="gn-yl" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="gn-fl-b" d="M0 ${FLOOR}H${f1(R)}"/><path class="gn-yl-g" d="M0 ${g}H${f1(R)}"/><text class="gn-yl-r" x="${W}" y="${f1(Number(g) + 4)}" text-anchor="end">${goal}</text>`
    + (other ? line(grey, ' ot', `<title>${other.lean ? '打开冗余设计' : '关掉冗余设计'}</title>`) : '') + line(own, ' on')
    + (full != null ? `<path class="gn-yl-v" d="M${f1(at)} ${g}V${FLOOR}"/><circle class="gn-yl-d" cx="${f1(at)}" cy="${g}" r="3"/><text class="gn-yl-m" x="${f1(at + (left ? -8 : 8))}" y="${FLOOR - 12}"${left ? ' text-anchor="end"' : ''}>第 ${minuteOf(full)} 分钟</text>` : '')
    + Array.from({ length: Math.floor(minutes / STEP[minutes]) + 1 }, (_, i) => i * STEP[minutes]).map((m) => `<text class="gn-yl-t" x="${x(m)}" y="${H - 4}" text-anchor="${m === 0 ? 'start' : 'middle'}">${m === minutes ? `${m} 分` : m}</text>`).join('') + '</svg>';
}

/** 用了哪些建筑、各几台（后台给的，web/src/worker/more.js 的 moreOn）：和量产计算器（原计划）不一样的写「几 → 几」，一样的、没得比的只写几台 */
function built({ from, to, list }) {
  const n = from == null ? 0 : to - from, step = (a, b) => html`<span class="gn-pw-r num bl">${a != null && a !== b ? html`<span class="gn-pw-ap">${num(a)} →</span>` : ''}${num(b)}</span>`;
  return html`<div class="gn-vs-h"><h3 class="bl">${n > 0 ? `比原计划多 ${num(n)} 台` : n < 0 ? `比原计划少 ${num(-n)} 台` : `共 ${num(to)} 台`}</h3>${n ? step(from, to) : ''}</div>
<ul class="gn-pw-rows">${list.map((x) => html`<li class="gn-pw-row gen">${icon({ name: x.name })}<span class="gn-pw-n bl">${x.name}</span>${step(x.from, x.to)}</li>`)}</ul>`;
}

/** flow 是引擎回的试跑结果；vs { more, other 拿来比的那张的试跑结果（没有的是 null）, lean 这张是不是关了「冗余设计」的 }：整条产线的图才有；
 *  pick 点了看哪种成品（名字）。
 *  没有 curve 的（产量太小，算不准几分钟满产）不画图，只列建筑 */
export function yieldPanel(flow, vs = null, { pick = null } = {}) {
  const c = flow.curve, other = c && vs?.other?.curve ? { ...vs.other, lean: vs.lean } : null, found = c ? c.goals.findIndex((g) => g.name === pick) : -1, nth = found >= 0 ? found : c ? firstOf(flow) : 0;
  const full = c ? fullOf(flow, nth) : null, [k, about, v, u] = full != null ? ['满产', '约', minuteOf(full), '分'] : ['实际产量', '', c ? rateText(flow.goals[nth].got) : '', '/ 分'];
  return html`<section class="gn-pw gn-ylp${c ? '' : ' bare'}">
${c ? html`<p class="gn-yl-big"><span class="bl">${k}</span><span class="gn-yl-n">${about ? html`<span class="bl">${about}</span>` : ''}<b class="num bl">${v}</b><span class="bl">${u}</span></span></p>
<div class="gn-yl-box">${raw(chart(flow, other, nth))}</div>` : ''}
${c?.goals.length > 1 ? html`<ul class="gn-pw-rows gn-yl-ps">${c.goals.map((g, i) => html`<li><button class="gn-pw-row gen gn-yl-p${i === nth ? ' on' : ''}" type="button" data-act="yield-pick" data-v="${g.name}" aria-pressed="${String(i === nth)}">${icon({ name: g.name })}<span class="gn-pw-n bl">${g.name}</span><span class="gn-pw-r num bl">${fullOf(flow, i) == null ? '没到' : html`${num(minuteOf(g.full))}<span class="nx-unit">分</span>`}</span></button></li>`)}</ul>` : ''}
${vs ? built(vs.more) : ''}</section>`;
}
