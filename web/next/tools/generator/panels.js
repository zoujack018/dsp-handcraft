// 右栏的详情（样图 12：点物流站、点工厂、点带子；用到才下，和 detail.js 一起）：纯函数，数从 detail.js 和引擎回的 stationCfg 来。
// 用电分布那块在 parts.js（底栏点了就要，不用等这块）
import { html, raw } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { cross } from '../../ui/glyphs.js';
import { beltVar } from '../../ui/lines.js';
import { num, rateText } from '../../lib/format.js';
import { detailHead, sec, kv } from '../../ui/station.js';
// 物流站那块挪到 ui/station.js（预览器也用），这里接着导出给 main.js
export { stationDetail, stationSliders, ROLE, STATION_SETS, STATION_FLAGS, capOptions } from '../../ui/station.js';

/**
 * 点工厂（样图 12 中）：info 是 detail.js 的 machineInfo；zoom 是放大那张图（工厂居中，分拣器落在带上的那头放货物图标）；
 * 每样进出料一行，顺序和放大图里一样从上到下：图标的框是那条带的颜色，和放大图里的一样，两边对得上（用户 12/26「用图片的方式快速知道抓的都是什么货物」）；
 * need 这条线要多少（线路表里这样东西的每分钟）
 */
export function machineDetail(info, { zoom = '', need = null } = {}) {
  const per = info.levels > 1 ? `这一叠（${info.levels} 层）每分钟` : '一台每分钟';
  const row = (r) => html`<li class="gn-mc-row"><span class="gn-mc-ic" style="--c:${r.n ? beltVar(r.n) : 'var(--ink)'}">${icon(r.name, 32)}</span><span class="gn-mc-n bl">${r.name}</span><span class="gn-mc-d bl">${r.into ? `从${r.sides}取` : `放到${r.sides}`}，臂长 ${r.arm}</span><span class="gn-mc-io bl">${r.into ? '进' : '出'}</span><span class="gn-mc-v num bl">${num(r.rate, 2)}</span></li>`;
  const tools = [info.sorters.length ? `分拣器：${info.sorters.join('、')}` : '', info.belts.length ? `带子：${info.belts.join('、')}` : ''].filter(Boolean).join('，');
  return html`<section class="gn-pw gn-dt">${detailHead(`${info.name} ${info.tag}`, '', icon(info.name))}
<div class="gn-mc-sub"><span class="bl">${info.factory}</span><span class="bl">这组 ${num(info.count)} 台</span></div>
${sec(per)}${zoom ? html`<div class="gn-mc-zoom">${raw(zoom)}</div>` : ''}
<ul class="gn-mc-rows">${info.rows.map(row)}</ul>
<ul class="gn-dt-kvs">${kv('做一次', num(info.time, 2), '秒')}${kv('这组一共出', num(info.total, 1), '/ 分')}${need != null ? kv('这条线要', rateText(need), '/ 分') : ''}</ul>
${tools ? html`<p class="gn-pw-f bl">${tools}</p>` : ''}</section>`;
}

/**
 * 一路运多少：横着是起点到终点（第几节带），竖着是这一段运多少。每一段平的写上数：段太窄放不下的不写，最多的那段总写；
 * 挨着的两个数离得太近只留一个。路上有自动集装机的，在那一节画一道竖虚线、底下放它的图标
 */
function flowChart(flow, len, max, pilers = []) {
  const W = 216, H = 132, top = 20, bot = 8, x = (at) => (len > 1 ? (at / (len - 1)) * W : 0), y = (v) => top + (H - top - bot) * (1 - v / Math.max(1, max));
  let d = '';
  const flats = [];
  flow.forEach((f, i) => {
    const px = +x(f.at).toFixed(1), py = +y(f.v).toFixed(1);
    d += i ? `H${px}V${py}` : `M${px} ${py}`;
    const next = flow[i + 1];
    if (next && f.v > 0) flats.push({ cx: (px + x(next.at)) / 2, w: x(next.at) - px, py, v: f.v });
  });
  const peak = flats.reduce((a, f) => (!a || f.v > a.v ? f : a), null);
  const keep = flats.filter((f) => f === peak || f.w >= 26);
  const placed = [];
  for (const f of [...keep].sort((a, b) => (a === peak ? -1 : b === peak ? 1 : b.w - a.w))) {
    if (placed.some((p) => Math.abs(p.cx - f.cx) < 30 && Math.abs(p.py - f.py) < 16)) continue;
    placed.push(f);
  }
  const labels = placed.map((f) => `<text class="gn-fl-t" x="${Math.min(W - 14, Math.max(14, f.cx)).toFixed(1)}" y="${(f.py - 7).toFixed(1)}">${num(f.v, 1)}</text>`).join('');
  return `<svg class="gn-fl" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${pilers.map((p) => `<path class="gn-fl-p" d="M${x(p).toFixed(1)} ${top}V${H - bot}"/>`).join('')}<path class="gn-fl-b" d="M0 ${H - bot}H${W}"/><path class="gn-fl-l" d="${d}"/>${labels}</svg>`;
}

/** 点带子（样图 12 右）：info 是 detail.js 的 routeInfo */
export function routeDetail(info, { all = false } = {}) {
  const peak = `最多的一段 ${num(info.max, 1)}${info.cap >= info.max ? (info.pilers.length ? `，那一段能运 ${num(info.cap)}` : `，这条带能运 ${num(info.cap)}`) : ''}`;
  const at = (p) => Math.min(100 * (1 - 8 / 216), Math.max(100 * 8 / 216, (100 * p) / Math.max(1, info.length - 1)));
  return html`<section class="gn-pw gn-dt">${detailHead(info.name, info.n ? `${info.n} 号线` : '', info.item ? icon(info.name) : '')}
<ul class="gn-dt-kvs">${kv('长度', `${info.floors.map((z) => `L${z + 1}`).join('、')}，${num(info.length)} 格`)}${kv('从哪来', info.from)}${kv('到哪去', info.to)}${kv('方向', `${info.head} 到 ${info.tail}`)}</ul>
${info.max > 0 ? html`${sec('一路运多少', '个 / 分钟')}<div class="gn-fl-box" style="--c:${info.n ? beltVar(info.n) : 'var(--ink)'}">${raw(flowChart(info.flow, info.length, info.max, info.pilers))}${info.pilers.length ? html`<div class="gn-fl-pi">${info.pilers.map((p) => html`<span style="left:${at(p).toFixed(1)}%" title="自动集装机">${icon('自动集装机', 16)}</span>`)}</div>` : ''}<div class="gn-fl-x"><span class="bl">起点</span><span class="bl">终点</span></div></div>` : '' /* 没有工厂从这段取放：量算不出来，不写 0 */}
<p class="gn-pw-f bl">${info.max > 0 ? html`${peak}<br>` : ''}${all ? '图上同样的货一起亮，再点一下放开' : '图上只亮这一条，再点一下放开'}</p></section>`;
}

// 导入步骤摘自 web/faq.js 的 bp-library-import。保留目标两侧的按键，方便对照游戏找位置。
const finger = (x, y) => html`<g transform="translate(${x} ${y})">
<path fill="var(--paper)" d="M0 0q-5 0-5 6v25l-7-8q-4-4-8 0t0 7l13 20v7h30v-6q7-9 7-18V22q0-7-8-6-1-6-9-4-3-6-9-3V5Q4 0 0 0Z"/>
<path d="M4 9v11m9-8v10m9-6v8M-11-2l-6-6M0-7v-9m10 14 7-7"/><path class="solid" d="M-9 55h34v9H-9Z"/></g>`;
const step = (n, title, picture, text) => html`<li><h3>${title}<span class="num">0${n}</span></h3>
<svg viewBox="0 0 232 158" aria-hidden="true">${picture}</svg><p>${text}</p></li>`;

export const importGuide = () => html`<section class="gn-pw gn-guide">
${detailHead('怎么贴进游戏')}
<ol>
${step(1, '打开蓝图库', html`
<path class="secondary" d="M12 68H220L231 114v26H1v-26ZM1 114h230"/>
${['I', 'O', 'P'].map((k, i) => html`<g transform="translate(${44 + i * 72} ${i === 1 ? 99 : 88})">
<path fill="var(--paper)" d="M-25-24H25L32 9V22H-32V9Z"/><path d="M-32 9H32"/>
<path class="${i === 1 ? 'solid' : ''}" d="M-25-24H25L27 3H-27Z"/><text class="key ${i === 1 ? 'reverse' : ''}" y="-3">${k}</text></g>`)}
<path class="solid" d="M105 8h22v27h13l-24 26-24-26h13Z"/><path d="M84 39l-9-9m73 9 9-9"/>`,
'研究「批量建造」后，复制完整的蓝图代码，回到游戏按字母 O 或数字 0。')}
${step(2, '新建空蓝图', html`
<g class="secondary"><path d="M1 28H231M1 104H231M67 40v49M22 78l25-31M40 78 15 47"/>
<circle cx="19" cy="80" r="7"/><circle cx="43" cy="80" r="7"/>
<path d="M171 42h12l10 4 10-4h12v40h-12l-10 4-10-4h-12ZM193 46v40m9-10h17m-8-9v18"/></g>
<path d="M91 40h29l13 13v39H91ZM120 40v13h13M103 69h20m-10-10v20"/><path class="solid" d="M83 102h58v3H83Z"/>${finger(123, 86)}`,
'点左上角剪刀右边的第一个按钮（纸张加号）。')}
${step(3, '粘贴代码', html`
<path class="secondary" d="M1 28H231M1 80H231M86 39h58v30H86Z"/>
<text x="41" y="59">代码分享</text><text x="115" y="59">复制</text>
<path class="solid" d="M156 39h74v30h-74Z"/><text class="reverse" x="193" y="59">粘贴</text>
<path d="M12 96h22l9 9v30H12ZM34 96v9h9M18 108h11m-11 7h19m-19 7h19M50 114h76l41-40-12 4m12-4-4 12"/>${finger(196, 78)}`,
'单击刚建的空蓝图，在右侧「代码分享」一行点「复制」右边的「粘贴」。')}
${step(4, '保存蓝图', html`
<path d="M5 6h124l19 19v86H5ZM129 6v19h19"/><text x="64" y="29">包含设施</text>
<path class="secondary" d="M16 43h112M16 95h72M25 43v14h20V43m16 0v14h20V43m16 0v14h20V43M25 95V81h20v14m16 0V81h20v14M17 69h110"/>
<path class="solid" d="M103 57h125v33H103Z"/><text class="reverse" x="165" y="79">保存更改</text>${finger(181, 93)}`,
'核对右侧「包含设施」的数量，再点右下角「保存更改」。')}
</ol>
<p class="gn-pw-f">如果选中的是旧蓝图，保存后会覆盖它。</p>
<p>双击保存好的蓝图，在星球上选位置建造。</p></section>`;
