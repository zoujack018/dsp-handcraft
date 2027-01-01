// 生成器页面上的几块（纯函数）：数从引擎来（预告 forecast、排好的结果 result、画好的图 drawResult），样子照样图：
// 开场 1-生成器-开场、几样一起做 1b、生成中 13、画好 2、报错 14（out/redesign-1217/）。栏宽、目标块、右栏的行和计算器一样
//（左右 264（用户 12/25「现在的 90% 左右」）、列表图标 24、一行 36，用户 12/17 定的，见 docs/decisions.md）
import { html, raw } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { cross, chev, redo } from '../../ui/glyphs.js';
import { targetBlock, optRow, pickRow, stats, hotButton, rowList, doneBlock, pasteArea, progressBlock } from '../../ui/panel.js';
import { canvasBar } from '../../ui/canvas.js';
import { OK, falls, thin, untested } from '../../../src/checks.js';
import { smallRate } from '../../../src/extra-note.js';
import { num, rateText } from '../../lib/format.js';
import { DSQ } from '../../lib/links.js';
import { consumeMode, launchMode, pilesOf, foldsOf, LAUNCH_UNIT, fuelOf, useTarget, gridTarget, GRID_OK, MAX_RING_PANELS, energyPer, energyCount } from './consume.js';
import { DEFAULTS, TUNE_HIGH } from './state.js';
import { GENERATORS } from '../../../../src/metrics/energy.js';
import { yieldPanel } from './yield.js';
import { minuteOf } from '../../../src/yield-curve.js';
import { spaceOf } from '../../../src/sheet-area.js';

import { ROUTE_MACHINES, BELT_TIME_LIMIT_MS, BELT_TIME_REF_BENCH_MS, BELT_TIME_FACTOR } from '../../../../src/plan/tuning.js';

export const BIG = ROUTE_MACHINES;
export const BELT_LIMIT = { ms: BELT_TIME_LIMIT_MS, refBench: BELT_TIME_REF_BENCH_MS, factor: BELT_TIME_FACTOR };
const say = (n) => num(n >= 100 ? Math.round(n) : n, 1);
const outputRate = (n) => n >= 100 ? say(n) : rateText(n);
/** 一直全开着用多少电（瓦）：引擎把增产剂多耗的和喷涂机单放在 sprayExtra，work 里没有（旧版分两行写「工作」「喷涂另加」），配电要两样加起来 */
export const fullPower = (e) => (e?.work ?? 0) + (e?.sprayExtra ?? 0);

/** 设备、物流、供电、分拣器、传送带、增产剂的名字（同旧版页面上的单选；图标照名字找，ui/icon.js 的 ALIAS） */
export const MACHINE = { 2303: '制造台 Mk.I', 2304: '制造台 Mk.II', 2305: '制造台 Mk.III', 2318: '重组式制造台', 2302: '电弧熔炉', 2315: '位面熔炉', 2319: '负熵熔炉', 2309: '化工厂', 2317: '量子化工厂', 2901: '矩阵研究站', 2902: '自演化研究站' };
export const KIND_KEY = { assembler: 'assembler', smelter: 'smelter', chemical: 'chemical', lab: 'lab' };
export const STATION = { ils: '星际物流运输站', pls: '行星内物流运输站', '': '不用物流站' };
export const POWER = { substation: '卫星配电站', tesla: '电力感应塔', '': '不放供电' };
export const SORTER = { 2011: '分拣器', 2012: '高速分拣器', 2013: '极速分拣器', 2014: '集装分拣器' };
export const BELT = { 1: '传送带', 2: '高速传送带', 3: '极速传送带' };
const SPRAY_NAME = ['', '增产剂 Mk.I', '增产剂 Mk.II', '增产剂 Mk.III'];
const SPRAY_ATLAS = ['', '增产剂Mk.Ⅰ', '增产剂Mk.Ⅱ', '增产剂Mk.Ⅲ'];
/** 科技选项增产剂那行写的喷法（全增产写「增产」） */
const SPRAY_WAY = { last: '最后一道', speed: '加速', machines: '设备最少', power: '用电最少' };

/** 底栏和大数字读同一个数。满载填错了也照写，别把 1.5 座改成 2 座。pair：一座站放不下，左右两座算一对（引擎预告的 tower.per） */
function goalAmount(st, t, pair) {
  if (energyPer(st, st, t)) return { key: 'n', rate: energyCount(st, st, t), unit: LAUNCH_UNIT[t.id], short: '座', consume: true };
  const consume = consumeMode(st), tower = st.layout === 'tower' && !consume, full = tower && st.full === '1';
  const key = full ? 'stations' : tower ? 'belts' : 'rate';
  const unit = launchMode(st, t) ? LAUNCH_UNIT[t.id] : full ? (!st.station ? '份' : pair ? '对物流站' : '座物流站') : tower ? '条带子' : '个 / 分钟';
  const short = full ? (!st.station ? '份' : pair ? '对' : '座') : tower ? '带' : consume ? unit : '';
  return { key, rate: Number(t[key] ?? 1), unit, short, consume };
}
export function phoneGoal(st, nameOf, { pair = false } = {}) {
  const t = st.targets[st.sel] ?? st.targets[0];
  if (!t) return EMPTY;
  const { rate, short } = goalAmount(st, t, pair);
  return html`<span>${nameOf(t.id)}</span> ${rateText(rate, 4)}${short ? ' ' + short : ''}`;
}

/** 左上角（perMin：一塔一物每分钟出多少，写在「条带子」「座物流站」旁边，share.js 的 towerRate）：一样东西时是计算器那种目标块（大数字能直接改）；两样起换成格子（田字），大数字只有一个，改的是选中的那样 */
/** 目标最多几样（用户 12/25） */
export const MAX_GOALS = 8;
/** 全球（globe-run.js 的 goal）：label 勾了好几块时写现在改的是哪块；lock 正在排，先不给改 */
export function goalBlock(st, nameOf, { pair = false, perMin = 0, solarMW, label, lock = false } = {}) {
  const t = st.targets[st.sel] ?? st.targets[0];
  if (!t) return targetBlock({ name: null, empty: html`<button type="button" data-act="pick">${EMPTY}</button>` });
  const { key, rate, unit: plain, consume } = goalAmount(st, t, pair), name = nameOf(t.id);
  const word = rate === 1 && !consume ? html`<span data-one>${plain}</span>` : plain; // 外语 1 个用单数
  // 方阵按所选纬度的日均出力，等预告回来再写；太阳能环按整圈平均出力。
  const output = key !== 'n' ? null : t.id === 2205 && gridTarget(st) ? solarMW : rate * energyPer(st, st, t);
  const unit = output > 0 ? html`${num(rate)} ${word} <span class="nx-dim-r">${t.id === 2208 ? `全开 ${num(output)} 光子/分` : `= ${num(output, 2)} MW`}</span>`
    : perMin > 0 ? html`${word}<span class="nx-dim-r">= ${rateText(perMin, perMin < 100 ? 1 : 0)}/分</span>` : word;
  if (st.targets.length < 2) return targetBlock({ label, name, rate, unit, rateLabel: key === 'n' ? '建筑数量' : undefined, editable: !lock, pick: !lock, pm: !lock, add: consume ? '' : '＋ 添加目标', full: lock });
  // 几样一起做：每格右上角小字写这一样的产量（独立评审：不用一个个点开看）
  const amount = (g) => {
    const v = goalAmount(st, g, pair).rate;
    const rounded = Number(v.toFixed(3));
    return rounded < 0.05 ? v : rounded;
  };
  return targetBlock({ label, name, rate, unit, rateLabel: key === 'n' ? '建筑数量' : undefined, editable: !lock, pm: !lock, goals: st.targets.map((g, i) => ({ name: nameOf(g.id), on: i === st.sel, rate: amount(g) })), remove: lock ? '' : '去掉这样', full: lock || st.targets.length >= MAX_GOALS });
}
/** 左栏几排 × 几列：标签左边，框右边带单位，下面一行小字 */
const numRow = ({ label, inputs, note = '' }) => html`<div class="nx-opt gn-numopt${note ? ' noted' : ''}"><span class="nx-opt-k bl">${label}</span><span class="gn-nums">${inputs.map((x, i) => html`${i ? html`<span class="gn-nx">×</span>` : ''}<input class="gn-num" type="number" inputmode="numeric" min="${x.min ?? 1}" ${x.max ? html`max="${x.max}"` : ''} step="1" data-k="${x.k}" value="${x.value ?? ''}" placeholder="${x.ph ?? ''}" aria-label="${x.aria ?? label}">${x.unit ? html`<span class="gn-nu">${x.unit}</span>` : ''}`)}</span></div>${note ? html`<p class="nx-opt-n bl">${note}</p>` : ''}`;
/** 烧什么、用哪种弹药。名字长、种数多（火电五种），一行放不下：写现在选的，点了出菜单（同「外部供应」那行）。不烧东西的没有 */
function fuelRow(st) {
  const fuel = st && fuelOf(st);
  return fuel ? pickRow({ label: fuel.label, value: fuel.options.find(([r]) => Number(r) === Number(st.recipes[fuel.t.id]))?.[1] ?? fuel.options[0][1], act: 'fuel' }) : '';
}
/** 消耗页阵列才有的几行（同旧版）：燃料 / 弹药、几排 × 几列 */
function consumeRows(st, fc) {
  const out = [fuelRow(st)];
  const t = useTarget(st);
  if (t && GRID_OK.has(t.id)) {
    const grid = gridTarget(st);
    const u = !fc?.output || (grid && !/^[台座]$/.test(LAUNCH_UNIT[t.id])) ? fc?.use : null;
    let use = u ? `= ${u.label} ${num(u.total, 1)} ${u.unit}` : '';
    if (t.id === 2205 && !grid) {
      const short = energyCount(st, st, t) - MAX_RING_PANELS;
      use = short > 0 ? `最多排 ${num(MAX_RING_PANELS)} 座，还差 ${num(short)} 座` : '每圈 333 座，不足一圈补齐';
    }
    out.push(numRow({ label: '几排 × 几列', inputs: [{ k: 'grid-rows', value: t.rows ?? '', ph: '排', aria: '几排' }, { k: 'grid-cols', value: t.cols ?? '', ph: '列', aria: '几列' }], note: fc?.error || use || '填行列可设置总数' }));
  }
  return out;
}

/** 左栏的设置（照现在网站左栏那几项；「蓝图长宽比」删掉了，用户 12/25：不重要） */
export const OPTIONS = [
  { label: '排列方案', name: 'layout', help: 'layout', options: [['line', '整条产线'], ['flat', '无带产线'], ['tower', '一塔一物']] },
  { label: '满载模式', name: 'full', help: 'full', options: [['1', '开'], ['0', '关']], only: 'tower' },
  { label: '建设纬度', name: 'lat', help: 'lat', options: [['equator', '赤道'], ['high', '高纬度'], ['globe', '全球']] }, // 在搜索力度上面（用户 12/27）
  { label: '搜索力度', name: 'effort', options: [['normal', '标准'], ['fine', '美观']] },
  { label: '冗余设计', name: 'extra', help: 'extra', options: [['1', '开'], ['0', '关']] }, // 有的工序比量产计算器多放几台（用户 12/29：做成左栏的开关）
  { label: '分馏阵列排法', name: 'fracengine', options: [['template', '方案 1'], ['anneal', '方案 2']], only: 'frac' },
  { label: '全息信标', name: 'beacon', help: 'beacon', options: [['1', '开'], ['0', '关']] },
  { label: '准备翘曲器', name: 'warper', help: 'warper', options: [['1', '每站'], ['shared', '共享'], ['0', '不放']] }, // 往后挪两格（用户 12/19）；字改短（用户 12/25）
];
/** frac：「分馏阵列排法」只在目标是重氢、选了分馏塔阵列、不用地面回路时有（同旧版 toggleFracEngine），下面写方案 2 还没进游戏验过 */
/** 满载模式只在一塔一物时有，这时「搜索力度」「准备翘曲器」灰掉（一塔一物不搜，也不放翘曲器；用户 12/25）；
 *  消耗页的阵列「排列方案」「搜索力度」灰掉（同旧版 applyLayout），上面加它自己那几行。fc 是预告（几排 × 几列下面写用途）。
 *  全球（plots 是勾上的几块）：没有「搜索力度」「冗余设计」「全息信标」「准备翘曲器」四行，固定标准、开、不放、每站（globe.js 的 plotState；用户 12/28）；用不上的排列方案灰掉；燃料是左上角那块的。own 是左上角写的那块，一块都没勾是 null。
 *  「冗余设计」：无带、一塔一物、阵列用不上，灰掉；kept：这张图要分成几块（切块、跨线），各块自己凑整，减不掉，关了也照开着的排，灰掉写「开」。
 *  外部供应那行用户 12/19 晚去掉了（生成前直接在工序图上点），科技选项是第一行 */
export const optionRows = (st, { frac = false, fc = null, tech = '', plots = null, own = st, kept = false } = {}) => {
  const consume = consumeMode(st) && !plots, tower = st.layout === 'tower' && !consume;
  const still = plots ? ['layout'] : consume ? ['layout', 'effort'] : tower ? ['effort'] : [];
  if (tower || st.station !== 'ils') still.push('warper');
  if (kept || frac || consume || st.layout !== 'line') still.push('extra');
  // 无带和阵列把共享按每站处理，切回整条产线仍用原选择。
  const perStation = consume || st.layout === 'flat';
  const warper = still.includes('warper') ? '0' : perStation && st.warper === 'shared' ? '1' : st.warper;
  const shown = OPTIONS.filter((o) => !(o.only === 'frac' && !frac) && !(o.only === 'tower' && !tower) && !(plots && ['effort', 'extra', 'beacon', 'warper'].includes(o.name)) && !(o.name === 'extra' && DSQ)); // DSQ 用不了 Rust 引擎，不试跑，关了说不出产量差多少
  return html`<div class="nx-opts">${tech}${consume ? consumeRows(st, fc) : plots ? fuelRow(own) : ''}${shown.map((o) => optRow({ ...o, value: o.name === 'warper' ? warper : o.name === 'extra' && still.includes('extra') ? '1' : st[o.name], disabled: o.name === 'warper' && perStation ? ['shared'] : [], ...(o.only === 'frac' ? { note: '方案 2 还没进游戏验过' } : {}), ...(still.includes(o.name) ? { off: true } : {}) }))}</div>`;
};

/** 读数（样图 v4 挪到底栏，见 readouts）：生成前是这条线有多大，生成中是用时和现在最好的，画好后是这张图的样子。
 *  每格 [名字, 数, 单位, 点了做什么] */
// 最后一格原来是「要挖的矿」，用户 12/19 划掉，换成按钮副行里的「约几秒」（无带不估）
export function statsOpen(fc, sc, { flat = false } = {}) {
  if (!fc || fc.error || !sc) return [['建筑', '—'], ['线路', '—'], ['工厂满负荷', '—'], ['预计用时', '—']];
  const s = runSeconds(fc);
  const secs = !flat && s > 0 ? [say(Math.max(1, Math.ceil(s))), '秒'] : ['—'];
  return [['建筑', say(fc.machines), '台'], ['线路', sc.order?.length ?? sc.lines.length, '条'], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], ['预计用时', ...secs]];
}
// 炮塔和密排阵列没有产出，预告给的是整套的用途。发电量已在目标下方。
export function statsConsume(fc, kind = '建筑', count = '台') {
  const output = count === '台' && fc.output ? [['产出', num(fc.output.total, 1), fc.output.unit], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW']] : [];
  if (!fc.output && fc.use) output.push([fc.use.label, num(fc.use.total, 1), fc.use.unit]);
  return [[kind, say(fc.machines), count], ...output, ['贴几份', say(fc.copies ?? 1), '份']];
}
/** 分馏塔阵列（重氢选了分馏塔）：几座分馏塔、每分钟出多少重氢、满负荷用电、阵列几份（引擎预告的 frac） */
export const statsFrac = (fc) => [['分馏塔', say(fc.machines), '座'], ['每分钟', outputRate(fc.output?.total ?? 0), '个'], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], ['阵列', say(fc.copies ?? 1), '份']];
/** 满载分张：双站按座数写，不接站的按份数写。 */
export function towerSplit(w, station = w?.per) {
  if (!(w?.sheets > 1)) return null;
  const n = w.stack * (station ? w.per ?? 1 : 1), k = w.sheets;
  return {
    cell: [station ? '座数×次数' : '份数×次数', `${num(n)}×${num(k)}=${num(n * k)}`, ''],
    text: station ? `每张 ${num(n)} 座，贴 ${num(k)} 次，共 ${num(n * k)} 座` : `每张 ${num(n)} 份，贴 ${num(k)} 次，共 ${num(n * k)} 份`,
  };
}
/** 一塔一物：几台工厂、每分钟出多少、满负荷用电、几带（引擎预告的 tower） */
export function statsTower(fc, st) {
  if (!fc || fc.error) return statsOpen(null, null);
  const t = st.targets[st.sel] ?? st.targets[0];
  const split = st.full === '1' && towerSplit(fc.tower, st.station);
  const last = split ? split.cell : st.full === '1' ? (!st.station ? ['要几份', num(t?.stations ?? 1), '份'] : fc.tower?.per === 2 ? ['物流站共', num((t?.stations ?? 1) * 2), '座'] : ['要几座', num(t?.stations ?? 1), '座']) : ['成品带', rateText(t?.belts ?? 1, 4), '条']; // 满载模式填的是几座，产量写在「每分钟」
  const rate = (fc.tower?.rate ?? 0) * (split ? fc.tower.sheets : 1);
  return [['建筑', say(fc.machines), '台'], ['每分钟', outputRate(rate), '个'], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], last];
}
export const statsRun = ({ used, eta, best, space }) => [['已用', used, '秒'], ['预计', eta, eta === '—' ? '' : '秒'], ['现在最好', best || '—', best ? '格' : ''], ['空间利用率', space ?? '—', space != null ? '%' : '']];
/** 出图后试跑产量够不够：不够、没试跑成的写几个字（大图是里面哪一样不够），够的、不用试跑的是空串 */
export const yieldWord = (res) => (falls(res) ? '产量不够' : untested(res) || thin(res) ? '产量没核对' : '');
/** 画好后：尺寸、利用率、工作用电（点了开用电那栏，「用电分布」按钮去掉了）、检查（有事的点了滚到图下面那条牌子；「看条件」样图 v4 去掉了）。
 *  跨线图头两格换成南块、北块各多大（同旧版标题栏）；大图有一样产不够的也写产量不够 */
export function statsDone(res, size) {
  const flat = res.text != null && res.blueprint == null;
  const ok = res.checks?.fit.is === OK;
  const less = yieldWord(res), card = falls(res) || res.mosaic || thin(res); // card 图下面有牌子说这件事，点了滚过去；只是没试跑的没有（用户 12/30：不出牌子）
  const last = less ? ['检查', less, '', ...(card ? ['to-check'] : [])]
    : flat ? ['建造步骤', '看图解', '', 'howto']
    : ok ? ['检查', '通过', ''] : ['检查', '有问题', '', 'to-check'];
  const space = spaceOf(res), c = res.cross, full = ['空间利用率', space != null ? Math.round(space * 100) : '—', space != null ? '%' : ''];
  const dims = [...(c ? [['南块', `${c.south.x}×${c.south.y}`, '格'], ['北块', `${c.north.x}×${c.north.y}`, '格']] : [['尺寸', `${size[0]}×${size[1]}`, '格']]),
    ...((c || res.mosaic) && space == null ? [] : [full])];
  if (res.array?.byCount) {
    const copies = res.array.plan.copies;
    return [dims[0], ['建筑', say(res.metrics.factories * copies), '座'], ['贴几份', say(copies), '份'], last];
  }
  return [...dims, ['工作用电', say(fullPower(res.energy) / 1e6), 'MW', 'power'], last];
}
/** 窄屏顶上那排读数（宽屏读数在底栏） */
export const statsRow = (cells) => stats(cells, { short: true });

/** 左下角：生成前「生成蓝图」（太大时灰掉，点了先问）；生成中进度；画好后和报错后「换个排法」 */
/** 这份预告算不算太大（同旧版 tooBig）：只管直接生成（无带、一塔一物、消耗页的阵列不用搜），分馏塔阵列不算；
 *  后台会自己切成块排的（预告的 big.ok，worker/big.js 的 bigForecast）不算，照常点 */
export const tooBig = (fc, direct = true) => direct && !!fc && !fc.error && !fc.frac && fc.machines >= BIG && !fc.big?.ok;
/** 预计几秒：会切成块排的线照切块估（同旧版 forecastText） */
export const runSeconds = (fc) => (fc?.big?.will ? fc.big.seconds : fc?.seconds); // 真会切的才按切块估（同旧版 app.js）
export const EMPTY = '先选目标产物';
export const PREPARE = '正在准备工序图…';
export const LOAD_ERROR = '工序图没载入';
export const graphRetry = () => html`${LOAD_ERROR} → <button class="gn-retry" type="button" data-act="retry-engine">重试</button>`;
export const WAIT = '下载完自动开始';
export const RECALC = '正在重算…';
/** 点过才写正在重算；下载时另有提示。 */
export function goOpen(fc, { sub: more = '', direct = true, empty = false, failure = false, queued = false, pending = false } = {}) {
  if (empty) return hotButton({ title: EMPTY, act: 'pick', low: true });
  if (failure) return hotButton({ title: '重试', sub: LOAD_ERROR, act: 'retry-engine', low: true });
  if (pending) return hotButton({ title: '生成蓝图', sub: queued ? RECALC : '', act: 'generate', low: true });
  // 下载时点了就记住。页面脚本还没到时，index.html 那段把副行换成 note。
  if (!fc) return hotButton({ title: '生成蓝图', sub: queued ? WAIT : PREPARE, note: WAIT, act: 'generate', low: true });
  if (more) return hotButton({ title: '生成蓝图', sub: more, act: 'generate', low: true }); // 全球：几张图、约几秒
  if (fc.error) return hotButton({ title: '生成蓝图', sub: '先改好设置', act: 'generate', low: true, big: true });
  // 副行：约几秒；太大时换成那句
  const big = tooBig(fc, direct);
  const s = direct ? runSeconds(fc) : 0, secs = s > 0 ? say(Math.max(1, Math.ceil(s))) : '';
  const sub = big ? `${say(fc.machines)} 台建筑，排起来会很慢` : secs ? `约 ${secs} 秒` : '';
  return hotButton({ title: '生成蓝图', sub, act: big ? 'too-big' : 'generate', low: true, big });
}
export const runWords = (improve) => improve
  ? { label: '还在优化', hint: '停下会保留最好的图' }
  : { label: '还在排', hint: '停下会取消这次生成' };
/** eta：一共要几秒（底栏不写），不知道的不写 */
export const goRun = (pct, improve = false, eta = 0) => progressBlock({ pct, ...(pct == null ? runWords(improve) : { label: improve ? '继续优化' : '生成蓝图', eta: eta > 0 ? `约 ${say(eta)} 秒` : '' }) });
/** 画好后：有带的直接生成、设置没改过时大字是「继续优化」（接着这张搜）；别的大字「换个排法」。
 *  按钮上面一行两个词（样图 v4 的 G6，用户 12/25 定）：换个排法、换配方（回到工序图换珍奇、换配方）；大字已经是换个排法时只有换配方 */
const IC_EDIT = raw('<svg class="gn-tbi" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 12h2.5l7-7L9 2.5l-7 7Z M8 3.5l2.5 2.5"/></svg>');
export const goDone = (secs, { improve = false } = {}) => html`<div class="gn-tb">${improve ? html`<button type="button" data-act="regen">${redo()}<span class="bl">换个排法</span></button><i></i>` : ''}<button type="button" data-act="fix">${IC_EDIT}<span class="bl">换配方</span></button></div>${improve
  ? doneBlock({ title: '继续优化', sub: '接着找更好的，这张不会丢', act: 'improve' })
  : doneBlock({ title: '换个排法', sub: `已完成，用时 ${secs} 秒`, act: 'regen' })}`;
/** 从画好的蓝图点「换配方」回到工序图时，「生成蓝图」上面一行：回到刚才那张（右边小字写它多大） */
export const goBack = ([w, h]) => html`<button class="gn-back" type="button" data-act="back"><span class="bl">← 回到刚才的蓝图</span><small class="bl">${w}×${h} 格</small></button>`;
const UPGRADE = { belt: ['升级传送带', BELT], sorter: ['升级分拣器', SORTER] };
/** 该升哪几样，主要卡在的那样排头一个（后台的 upgrade，src/plan/bottleneck.js） */
export const upgradesOf = (up) => Object.keys(UPGRADE).filter((k) => UPGRADE[k][1][up?.[k]]).sort((a, b) => (b === up.main) - (a === up.main));
export const upgradeTitle = (up) => { const ks = upgradesOf(up); return ks.length > 1 ? '升级传送带和分拣器' : UPGRADE[ks[0]][0]; };
const upgradeNames = (up) => upgradesOf(up).map((k) => UPGRADE[k][1][up[k]]);
/** 牌子上按钮的字：换成哪一样；两样一起升的照旧写升级哪两样 */
export const upgradeWord = (up) => { const n = upgradeNames(up); return n.length > 1 ? upgradeTitle(up) : `换${n[0]}`; };
/** 该升级的那张怎么说：{ title, text }。后台给的是「哪样不够快：为什么」一整句（bottleneck.js 的 why），拆成两截；
 *  分拣器的有明细（sorter-advice.js 的 worst）就写短一点，几根、伸几格不说 */
export function upgradeSay(up, worst = null) {
  const [title, text = ''] = up.why.split('：');
  if (up.main !== 'sorter' || !worst) return { title, text };
  const need = num(worst.need, 1), can = num(worst.capacity, 1), item = worst.item.replace('（副产）', '');
  return { title, text: worst.need > worst.capacity ? `做${worst.group}，每台每分钟要搬 ${need} 个${item}，现在只搬得了 ${can} 个。` : `做${worst.group}，每台每分钟要搬 ${need} 个${item}，现在刚好搬 ${can} 个，没有余量。` };
}
/** 生成前就看得出带子不够快、多半排不出来（预告里的 upgrade）：「生成蓝图」上面一行，点了只换带子，不马上排 */
export const goAhead = (up) => html`<button class="gn-back" type="button" data-act="up-ahead"><span class="bl">${upgradeTitle(up)}</span><small class="bl">不升多半排不出来</small></button>`;
/** 报错后的左下角：卡在带子、分拣器上的，大按钮直接升级、马上重排（两样都不够快的一起升：只升主要那样，13 道里只有 7 道排得成，一起升 11 道）；别的是换个样子再排一次。
 *  不劝换「搜索力度」（用户 12/25「不要再怪搜索力度了，搜索力度跟这个没有关系」） */
export function goFail(up) {
  const to = upgradeNames(up);
  if (!to.length) return hotButton({ title: '再排一次', sub: '换个排法，或者改小一点', act: 'regen' });
  const sub = to.length > 1 ? html`<span>${to[0]}</span> + <span>${to[1]}</span>` : `换成${to[0]}，马上重排`;
  return html`${pasteArea({ title: '换个排法', sub: '设置不变，再排一次', act: 'regen' })}${hotButton({ title: upgradeTitle(up), sub, act: 'upgrade' })}`;
}

/** 顶上一排最右那格（用户 12/19 晚：复制蓝图放回右上角，顶上凑五格）：画好后橙色「复制蓝图」；
 *  别的时候灰着，副行写什么时候能复制（橙色每页只给下一步那一个） */
export const copyOff = (sub) => hotButton({ title: '复制蓝图', sub, act: 'copy', glyph: 'copy', disabled: true });
export const hotCopy = (chars, copied = false, unlock = '', { title = '复制蓝图', sub = unlock || `${num(chars)} 字符` } = {}) => hotButton({ title: copied ? '已复制' : title, sub: copied ? '进游戏按 O，贴进蓝图库' : sub, act: 'copy', glyph: 'copy' });
/** 全球：复制按钮上写什么（globe-run.js 的 stage）：拼好了复制拼成的那一张（勾了好几块的写「一起复制」）；放大看着一块时只复制这一块；另外几种还不能复制，只有副行 */
export const GLOBE_COPY = {
  whole: { title: '一起复制', sub: '都在一张图里' }, one: { title: '复制蓝图', sub: '贴一次就行' }, slow: { sub: '图很大，贴下去要等很久' }, apart: { title: '复制这一块', sub: '没拼成一张，一块一块贴' },
  join: { sub: '正在拼成一张' }, run: { sub: '生成后能复制' }, wait: { sub: '生成后能复制' },
};
/** 全球：画着一张、可拼成的那张还没好时的左下角：正在拼、接着排下一张；有的还没排、只差拼的给「生成蓝图」 */
export const goGlobe = (stage, sub) => (stage === 'join' ? progressBlock({ pct: null, label: '拼成一张', hint: '几张图拼到一起', stop: '' })
  : stage === 'run' ? progressBlock({ pct: null, label: '生成蓝图', hint: '接着排下一张' }) : hotButton({ title: '生成蓝图', sub, act: 'generate', low: true }));
/** 全球：拼好了，左下角 */
export const goPlanet = (secs) => doneBlock({ title: '换个排法', sub: `已完成，用时 ${secs} 秒`, act: 'regen' });
/** 全球：放大看一块时，画布左上角只有这一个钮（用户 12/29） */
export const nearHead = () => html`<button type="button" class="gn-near" data-act="g-whole"><span class="bl">← 返回</span></button>`;
/** 全球：看整颗星时的底栏。graph 是「工序图」那一格（globe-run.js 的 graph，null 不出） */
export const barPlanet = ({ reads = [], hint = '', graph = null, note = null } = {}) => canvasBar({ say: sayBar(note), tabs: [['planet', '整颗星'], ...(graph ? [['plan', '工序图', { act: 'g-graph', off: graph.off }]] : [])], active: 'planet', tabAct: 'g-whole', bare: true, reads: readouts(reads), note: hint, label: '看哪张图' });
/** goGlobe 那几样，窄屏底栏最右那格 */
export const phoneGlobe = (stage, sub) => (stage === 'join' ? { title: '复制蓝图', act: 'copy', off: true, sub: GLOBE_COPY.join.sub }
  : stage === 'run' ? { title: '停下', act: 'stop', sub: '接着排下一张' } : { title: '生成蓝图', act: 'generate', sub });

/** 科技选项：这条线要建的每种设备几台（能换型号的带小箭头）；物流站、供电、分拣器、传送带排好后才知道几个；最后是增产剂 */
export function techList(st, fc, counts = null) {
  const rows = [];
  const kinds = new Map();
  for (const g of fc?.graph?.groups ?? []) kinds.set(g.factory, g.kind);
  for (const { name, count } of fc?.byFactory ?? []) {
    const kind = kinds.get(name);
    rows.push([{ name, key: KIND_KEY[kind] ? `kind:${kind}` : '' }, count]);
  }
  rows.push([{ name: STATION[st.station] ?? STATION.ils, key: 'station' }, counts ? counts.station : '—']);
  rows.push([{ name: POWER[st.power] ?? POWER.substation, key: 'power' }, counts ? counts.power : '—']);
  rows.push([{ name: SORTER[st.sorter], key: 'sorter' }, counts ? counts.sorter : '—']);
  rows.push([{ name: BELT[st.belt], key: 'belt' }, counts ? counts.belt : '—']);
  const [level, mode] = String(st.spray || '0').split('|');
  const l = Number(level) || 0;
  rows.push(l ? [{ name: SPRAY_NAME[l], atlas: SPRAY_ATLAS[l], key: 'spray' }, SPRAY_WAY[mode] ?? '增产'] : [{ ...NO_SPRAY, name: '不喷增产剂', key: 'spray' }, '']);
  return rowList(rows, { pick: (r) => !!r.key, act: 'tech' });
}
export const techNote = () => html`<p class="gn-note bl">— 排好后才知道要几个</p>`;
/** 科技选项收在左栏外部供应下面（用户 12/19：右栏整栏去掉，科技选项「收起放这里」）：一行，点了展开；里面先是一键换整套，再是每样设备（排好后写几个）。
 *  preset：现在正好是哪一套（低科技、高科技……），都不是就空着 */
export const techFold = ({ open = false, preset = '', list = '', note = false }) => html`<div class="gn-fold${open ? ' open' : ''}"><button class="nx-opt nx-optpick" type="button" data-act="techfold" aria-expanded="${open ? 'true' : 'false'}"><span class="nx-opt-k bl">科技选项</span><span class="nx-opt-v bl">${open ? '收起' : preset}</span>${chev()}</button>${open ? html`<div class="gn-foldbox">${pickRow({ label: '一键换整套', value: preset || '选一套', act: 'tune' })}${list}${note ? techNote() : ''}</div>` : ''}</div>`;

/** 一键换整套（同旧版 TUNES，物流方式照旧版的 logistics）；最高那档叫「黑雾科技」（用户 12/25） */
const TUNE_LOW = { power: 'tesla', station: '', belt: '1', sorter: '2012', smelter: '2302', assembler: '2303', chemical: '2309', lab: '2901', pilertech: '0', pile: '1', labstack: 3 }; // 增产剂不在里面：换科技不动它（用户 2027/1/1）。pile：一塔一物接传送带时，带上叠几层也照它算
export const TUNES = [
  ['低科技', '普通传送带、Mk.I 制造台', TUNE_LOW],
  ['中科技', '高速传送带、Mk.II 制造台', { ...TUNE_LOW, station: 'pls', belt: '2', sorter: '2013', assembler: '2304', labstack: 5 }],
  ['高科技', '极速传送带、Mk.III 制造台', TUNE_HIGH],
  ['黑雾科技', '负熵熔炉、重组式制造台', { ...TUNE_HIGH, smelter: '2319', assembler: '2318', lab: '2902', labstack: 15 }],
];
/** 换成第 i 套：低科技自动用低一级分拣器，别的几套不用（同旧版 applyTune，自己点过的开关也跟着换）。返回这一套动了哪几项 */
export function useTune(st, i) {
  const set = TUNES[i][2];
  Object.assign(st, set);
  st.autoSorter = i === 0;
  return Object.keys(set);
}
/** 现在正好是哪一套（第几个），都不是给 -1 */
export const tuneOf = (st) => TUNES.findIndex(([, , set]) => Object.entries(set).every(([k, v]) => String(st[k]) === String(v)));
/** 科技那格写什么：正好是哪一套写那套；一样都没换过（同站点默认：极速带、集装分拣器、星际站、卫星站、叠 4 层、Mk.I 设备）写「默认」；
 *  换过又哪套都不是写「自定义」（12/25，主会话定的；菜单里不加「默认」那项） */
export function tuneName(st) {
  const i = tuneOf(st);
  if (i >= 0) return TUNES[i][0];
  return Object.keys(TUNE_HIGH).every((k) => String(st[k]) === String(DEFAULTS[k])) ? '默认' : '自定义';
}

/* ---------- 画布上面一排十格（样图 v4 的 H6，用户 12/24 定、12/25 改字）：小字在上，图标 + 短名字在下；
   指着停一下或者点一下出菜单，带 › 的再出二级（集装物流、集装分拣器改良、垂直建造、怎么喷） ---------- */
const PILE = ['未研究', '1 级', '2 级', '3 级'].map((t, i) => [String(i + 1), t, `叠 ${i + 1} 层`]);
const PILER = [['未研究', '带上叠 1 层，每趟 2 个'], ['1 级', '带上叠 2 层，每趟 2 个'], ['2 级', '带上叠 2 层，每趟 3 个'], ['3 级', '带上叠 3 层，每趟 3 个'], ['4 级', '带上叠 3 层，每趟 4 个'], ['5 级', '带上叠 4 层，每趟 4 个'], ['6 级', '带上叠 4 层，每趟 4 个，双向']].map(([t, n], i) => [String(i), t, n]);
const LABS = [3, 5, 7, 9, 11, 13, 15].map((n, i) => [String(n), i ? `${i} 级` : '未研究', `${n} 层`]);
/** 游戏里研究站最高叠几层（垂直建造 6 级） */
export const LAB_MOST = 15;
/** 怎么喷（用户 12/25：太长了，字少一点） */
export const WAYS = [['last', '最后一道', '只喷最后一步'], ['machines', '设备最少', '靠前的加速，靠后的增产'], ['power', '用电最少', '每一步挑最省电的'], ['extra', '全增产', '省原料'], ['speed', '全加速', '省机器，不省原料']];
/** 不喷增产剂：图标变灰 */
const NO_SPRAY = { name: '增产剂', atlas: '增产剂Mk.Ⅲ', off: true };
/** 每格：k 设置的键，items [值, 菜单里的名字, 右边小字, 格子里的短名字, 图标（空 = 不画）] */
const STRIP = [
  { k: 'power', label: '供电', hide: [''], items: [['', '不放电线杆', '', '不放', ''], ['tesla', '电力感应塔', '', '感应塔'], ['substation', '卫星配电站', '', '卫星站']] }, // 没人不接电：菜单里不列（用户 12/25）
  { k: 'station', label: '物流站', items: [['', '不用物流站', '', '不用', '四向分流器'], ['pls', '行星内物流运输站', '', '行星内'], ['ils', '星际物流运输站', '', '星际']] }, // 不接物流站：原料走带子进来，画四向分流器
  { k: 'belt', label: '传送带', items: [['1', '传送带', '360/分', '普通'], ['2', '高速传送带', '720/分', '高速'], ['3', '极速传送带', '1800/分', '极速']] },
  { k: 'sorter', label: '分拣器', items: [['2011', '分拣器', '90/分', '普通'], ['2012', '高速分拣器', '180/分', '高速'], ['2013', '极速分拣器', '360/分', '极速'], ['2014', '集装分拣器', '600/分', '集装']] },
  { k: 'smelter', label: '熔炉', items: [['2302', '电弧熔炉', '速度 ×1', '电弧'], ['2315', '位面熔炉', '速度 ×2', '位面'], ['2319', '负熵熔炉', '速度 ×3', '负熵']] },
  { k: 'assembler', label: '制造台', items: [['2303', '制造台 Mk.I', '速度 ×0.75', 'Mk.I'], ['2304', '制造台 Mk.II', '速度 ×1', 'Mk.II'], ['2305', '制造台 Mk.III', '速度 ×1.5', 'Mk.III'], ['2318', '重组式制造台', '速度 ×3', '重组']] },
  { k: 'chemical', label: '化工厂', items: [['2309', '化工厂', '速度 ×1', '普通'], ['2317', '量子化工厂', '速度 ×2', '量子']] },
  { k: 'lab', label: '研究站', items: [['2901', '矩阵研究站', '速度 ×1', '矩阵'], ['2902', '自演化研究站', '速度 ×3', '自演化']] },
  { k: 'spray', label: '增产剂', items: [['0', '不喷增产剂', '', '不喷增产剂', NO_SPRAY], ['1', '增产剂 Mk.I', '', 'Mk.I', SPRAY_ATLAS[1]], ['2', '增产剂 Mk.II', '', 'Mk.II', SPRAY_ATLAS[2]], ['3', '增产剂 Mk.III', '', 'Mk.III', SPRAY_ATLAS[3]]] },
];
const arrowR = raw('<svg class="nx-g gn-mar" width="7" height="10" viewBox="-1 -1 7 10" aria-hidden="true"><path d="M.5.5L4 4L.5 7.5"/></svg>');
/** 菜单：rows [{ k, v, t, note, icon, on, off, sub }]、{ sep }、{ box, t, on, off }、{ num, k, t, v, max, unit, say }（自己填数）；head 顶上一行小字（二级菜单写是什么）；left 往左开 */
function stripMenu(rows, { head = '', left = false, cls = '' } = {}) {
  const icons = rows.some((r) => r.icon);
  const mark = (r) => (icons ? html`<span class="gn-mic">${r.icon ? icon(r.icon, 20) : ''}</span>` : '');
  return html`<div class="gn-mm${left ? ' lf' : ''}${cls ? ` ${cls}` : ''}" role="menu">${head ? html`<div class="gn-mh bl" role="presentation">${head}</div>` : ''}${rows.map((r) => {
    if (r.sep) return html`<div class="gn-msep" role="separator"></div>`;
    if (r.num) return html`<label class="gn-mi nm" role="none"><span class="gn-mt2 bl">${r.t}</span><span class="gn-nums"><input class="gn-num" type="number" inputmode="numeric" min="1" max="${r.max}" step="1" data-k="${r.k}" value="${r.v}" aria-label="${r.say}"><span class="bl">${r.unit}</span></span></label>`;
    if (r.box != null) return html`<div class="gn-mi bx${r.off ? ' off' : ''}" role="none"><button class="gn-mb" type="button" role="menuitemcheckbox" aria-checked="${r.on ? 'true' : 'false'}" data-act="tk" data-k="${r.k}"${r.off ? html` disabled` : ''}>${mark(r)}<span class="gn-mt2 bl">${r.t}</span><span class="gn-box${r.on ? ' on' : ''}"></span></button></div>`;
    return html`<div class="gn-mi${r.on ? ' on' : ''}${r.sub ? ' has' : ''}" role="none"><button class="gn-mb" type="button" role="menuitemradio" aria-checked="${r.on ? 'true' : 'false'}" data-act="tk" data-k="${r.k}" data-v="${r.v}"${r.w ? html` data-w="${r.w}"` : ''}${r.sub ? html` aria-haspopup="menu"` : ''}>${mark(r)}<span class="gn-mt bl"><span>${r.t}</span></span><small class="gn-mn bl">${r.note || ''}</small><span class="gn-mars">${r.sub ? arrowR : ''}</span></button>${r.sub || ''}</div>`;
  })}</div>`;
}
/** 一格：小字、图标 + 短名字、菜单。宽屏（page.css，1900 像素起）放得下：短名字换成全名 full，小字右边写几个关键的数 info（带速、倍率、叠几层） */
const stripCell = (k, label, value, menu, { ico = '', tech = false, full = '', info = [], off = false } = {}) => html`<div class="gn-rc${tech ? ' t' : ''}" data-k="${k}"${off ? html` hidden` : ''}><button class="gn-rch" type="button" data-act="tk-open" aria-haspopup="menu" aria-expanded="false"><small class="bl"><span class="gn-rk">${label}</span>${info.map((t) => html`<span class="gn-ri">${t}</span>`)}</small><span class="gn-rv">${ico ? icon(ico, 20) : ''}<span class="bl${full && full !== value ? ' sh' : ''}">${value}</span>${full && full !== value ? html`<span class="bl fu">${full}</span>` : ''}${chev()}</span></button>${menu}</div>`;
/** 十格：科技、供电、物流站、传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂（顺序同旧版那排）。
 *  科技那格写哪一套（tuneName）；canAuto 能不能自动用低一级分拣器（早期科技才有），auto 开着没有；传送带菜单最下面「不用自动集装机」「带子不上下叠」打勾就是 piler '0'、fold '0'，本来就不放、不叠的排法灰掉（pilesOf、foldsOf）；
 *  uses 这条线要哪几种机器（usedKinds）：用不到的那格收起来，别的变宽（用户 12/25），null 是还不知道，全列。frac 分馏阵列用的是固定排法 */
export function techStrip(st, { canAuto = false, auto = false, uses = null, frac = false } = {}) {
  const tune = tuneOf(st);
  const cells = [stripCell('tune', '科技', tuneName(st), stripMenu(TUNES.map(([t, note], i) => ({ k: 'tune', v: String(i), t, note, on: tune === i }))), { tech: true })];
  const spray = String(st.spray || '0').split('|'), level = spray[0] || '0', way = WAYS.some(([w]) => w === spray[1]) ? spray[1] : 'extra'; // 全增产不写喷法
  const pileM = () => stripMenu(PILE.map(([v, t, note]) => ({ k: 'pile', v, t, note, on: String(st.pile) === v })), { head: '运输站集装物流' });
  // 一塔一物接传送带：接进来的料叠几层，决定一条带子运多少
  const loadM = () => stripMenu(PILE.map(([v, , note]) => ({ k: 'pile', v, t: note, on: String(st.pile) === v })), { head: '接进来的原料' });
  const towerBelts = st.layout === 'tower' && !consumeMode(st);
  const pilerM = () => stripMenu(PILER.map(([v, t, note]) => ({ k: 'pilertech', v, t, note, on: String(st.pilertech) === v })), { head: '集装分拣器改良科技水平' });
  const labsM = () => stripMenu(LABS.map(([v, t, note]) => ({ k: 'labstack', v, t, note, on: String(st.labstack) === v })), { head: '垂直建造（研究站最多叠几层）' });
  const wayM = (l) => stripMenu(WAYS.map(([w, t, note]) => ({ k: 'spray', v: l, w, t, note, on: level === l && way === w })), { head: '怎么喷', left: true });
  const subOf = { station: (v) => (v ? pileM() : towerBelts ? loadM() : ''), sorter: (v) => (v === '2014' ? pilerM() : ''), lab: () => labsM(), spray: (v) => (v !== '0' ? wayM(v) : '') };
  for (const g of STRIP) {
    const tower = frac && g.k === 'power' && st.power; // 分馏阵列的固定排法自带电力感应塔，换不成卫星配电站
    const cur = g.k === 'spray' ? level : tower ? 'tesla' : String(st[g.k] ?? '');
    const now = g.items.find(([v]) => v === cur) ?? g.items[0];
    const hide = [...(g.hide ?? []), ...(tower ? ['substation'] : [])];
    const rows = g.items.filter(([v]) => !hide.includes(v)).map(([v, t, note, , ic]) => ({ k: g.k, v, t, note, icon: ic ?? t, on: v === cur, sub: subOf[g.k]?.(v) ?? '' }));
    if (g.k === 'sorter') rows.push({ sep: true }, { k: 'auto', box: true, t: '够用时换低一级分拣器', on: canAuto && auto, off: !canAuto });
    if (g.k === 'belt') rows.push({ sep: true }, { k: 'piler', box: true, t: '不用自动集装机', on: pilesOf(st) && st.piler === '0', off: !pilesOf(st) }, { k: 'fold', box: true, t: '带子不上下叠', on: foldsOf(st) && st.fold === '0', off: !foldsOf(st) });
    if (g.k === 'lab') rows.push({ sep: true }, { num: true, k: 'labstack', t: '最多叠', v: st.labstack, max: LAB_MOST, unit: '层', say: '研究站最多叠几层' }); // 不用照科技的档填（用户 12/29）
    const more = { station: () => (cur || towerBelts) && PILE.find(([v]) => v === String(st.pile))?.[2], lab: () => `${st.labstack} 层`, spray: () => level !== '0' && WAYS.find(([w]) => w === way)?.[1] }[g.k]?.();
    cells.push(stripCell(g.k, g.label, now[3], stripMenu(rows), { ico: now[4] ?? now[1], full: now[1] === g.label ? '' : now[1], info: [now[2], more].filter(Boolean), off: !!uses && !!KIND_KEY[g.k] && !uses.includes(g.k) }));
  }
  return html`<div class="gn-strip" role="group" aria-label="科技和设备">${cells}</div>`;
}

/** 底栏读数（样图 v4：顶上那排读数挪到底栏，跟在标签后面，字号同底栏、淡一档）：cells [名字, 数, 单位, 点了做什么]。
 *  第五项是指着看的说明。名字写短（预计功耗、用时），尺寸只写数；单位紧跟着数；「检查通过」连着写。点了做什么的是按钮（检查有要看的，跳到图下面那几句，工作用电开用电那栏） */
const READ_KEY = { 工厂满负荷: '预计功耗', 预计用时: '用时', 布局检查: '检查', 尺寸: '', 共几台: '建筑', 每份几台: '每份' };
export const readouts = (cells, lead = true) => cells.map(([k0, v, u = '', act = '', tip = ''], i) => {
  const k = READ_KEY[k0] ?? k0;
  const body = html`<span class="bl">${k}${k && k !== '检查' ? ' ' : ''}<span class="nx-crv">${typeof v === 'number' ? num(v) : v}</span>${u ? html`<span class="nx-cru">${u}</span>` : ''}</span>`;
  const cls = `nx-cextra nx-cread${i || !lead ? '' : ' first'}`;
  return act ? html`<button class="${cls}" type="button" data-act="${act}" data-k="${k0}"${tip ? html` title="${tip}"` : ''}>${body}</button>` : html`<span class="${cls}" data-k="${k0}"${tip ? html` title="${tip}"` : ''}>${body}</span>`;
});

/** 几种设备的短名 */
const SHORT = [[/熔炉$/, '熔炉'], [/^(重组式)?制造台/, '制造台'], [/化工厂$/, '化工厂'], [/研究站$/, '研究站'], [/精炼厂$/, '精炼厂'], [/对撞机$/, '对撞机']];
/** 这条线要哪几种能换型号的机器（KIND_KEY 的名字）：照引擎预告的台数，分馏塔、射线接收站这类阵列一种也没有；报错的不知道，回 null */
const KIND_NAME = { 熔炉: 'smelter', 制造台: 'assembler', 化工厂: 'chemical', 研究站: 'lab' };
export const usedKinds = (fc) => (fc?.byFactory?.length && !fc.error ? [...new Set(fc.byFactory.map(({ name }) => KIND_NAME[SHORT.find(([re]) => re.test(name))?.[1]]).filter(Boolean))] : null);
/** 底栏一共几台、指着「建筑」看每种几台：生成前、生成中照引擎预告（报错、还没算好时不写；阵列只有一种，「分馏塔 9 座」那格已经写了），画好后照这张图的电账，要贴几份的写明是一份（一塔一物几座站叠成一张的写整张）。
 *  power 是要另写的那格功耗：生成中读数换成用时，没有功耗了；[名字, 瓦] */
export function barNeed({ look, tower = false, fc = null, res = null, running = false }) {
  if (look === 'open' || look === 'run') {
    if (!fc || fc.error || (fc.frac && !tower && !running)) return undefined;
    return { list: fc.byFactory ?? [], power: running ? ['工厂满负荷', fullPower(fc.power)] : null };
  }
  if (look !== 'done' || !res?.energy || res.array?.byCount) return undefined;
  const plan = res.array?.plan, split = plan?.engine === 'tower' && towerSplit(plan);
  const sheets = Math.ceil((plan?.copies ?? 1) / (plan?.stack ?? 1));
  return { list: res.energy.byFactory ?? [], each: sheets > 1, sheets, ...(split ? { cell: split.cell } : {}), power: running ? ['工作用电', fullPower(res.energy)] : null };
}
/** 读数加上一共几台建筑：每种几台太占地方，指着这格才看得到。没有「建筑」那格的（生成中、画好后）接在最后。
 *  生成中每帧照顺序改前四个数（main.js 的 tick），所以后加的都排在它们后面 */
function barReads(reads, { list = [], each = false, sheets = 1, cell, power = null } = {}) {
  const machines = [...list].filter((f) => f.count > 0).sort((a, b) => b.count - a.count);
  if (!machines.length) return readouts(reads);
  const own = reads[0]?.[0] === '建筑';
  const more = power?.[1] > 0 && !reads.some(([k]) => k === power[0]) ? [[power[0], say(power[1] / 1e6), 'MW']] : [];
  const kinds = machines.map((f) => `${f.name} ×${num(f.count)}`).join('、');
  return readouts([...(own ? [[...reads[0].slice(0, 3), '', kinds]] : reads), ...(own || !each ? [] : [cell ?? ['贴几份', sheets, '份']]), ...(own ? [] : [[each ? '每份几台' : '共几台', machines.reduce((n, f) => n + f.count, 0), '台', '', kinds]]), ...(own ? reads.slice(1) : []), ...more]);
}

/** 画布底栏：生成前是工序图（生成中多一个布局图）、读数和一句说明；画好后看哪一层、读数、缩放；报错时那句话（红字）
 *  （样图 v4：读数从顶上一排挪下来，「用电分布」「供电范围」两个开关去掉，用户 12/24） */
// 生成前画布里是工序图（用户 12/19 晚：外部供应直接摆在这里），右边写怎么改；生成中照旧能看目前最好的一张。
// graph：全球里单看一块（同 barPlanet 的），前面多一个「整颗星」回去，右边那句就写短的。
// moved：宽屏上放大、挪过工序图（graph-cam.js），出一个「全图」回到整张。hint：右边那句换成它：生成中后台在做哪一步（progress 的 stage，同旧版状态栏句首）、生成前预告里分拣器那句（同旧版预告下面那行小字）
export const barPlan = (active = 'plan', { layout = true, canPick = true, zoom = '', moved = false, reads = [], need, hint = '', graph = null, note = null, tip = null } = {}) => canvasBar({
  say: note ? sayBar(note) : tip ? tipBar(tip) : '',
  tabs: graph ? [['planet', '整颗星', { act: 'g-whole' }], ['plan', '工序图', { off: graph.off }]] : layout ? [['plan', '工序图'], ['layout', '布局图']] : [['plan', '工序图']], active, tabAct: 'view', bare: true,
  extra: zoom && active === 'plan' ? [['ext-fit', '全图', zoom === 'fit'], ['ext-read', '看清', zoom === 'read']] : moved && active === 'plan' ? [['ext-fit', '全图']] : '',
  reads: barReads(reads, need),
  note: hint || (active === 'layout' ? '还在搜，这是目前最好的一张'
    : !canPick ? '' : zoom === 'read' && !graph ? '滑动看图，点物品改外供' : zoom ? '点物品改外供' : '点击卡片改为外部供应'), noteKeep: !!hint, label: '看哪张图',
});
/** 画好后的底栏：总览、图上有的那几层（同预览器）、读数 */
// levels 是有带子的那几层的层高：叠带的图有半层（0、0.5、1），按钮的值是层高 + 1，写法同楼层图右边的 L1.5
const floorTabs = (levels) => [['all', '总览'], ...levels.map((z) => [String(z + 1), `L${z + 1}`])];
export const barDone = ({ levels = [0, 1, 2], floor = 'all', reads = [], need, note = null } = {}) => canvasBar({ tabs: floorTabs(levels), active: floor, reads: barReads(reads, need), copyImage: true, say: sayBar(note) });
/** 不能用的那张：为什么写在图下面的牌子上（noteCard），底栏照样写多大 */
export const barError = ({ levels = [0, 1, 2], floor = 'all', reads = [], need, note = null } = {}) => canvasBar({ tabs: floorTabs(levels), active: floor, reads: barReads(reads, need), say: sayBar(note) });

/** 通知（样图 16）：不飘在图上，占一会儿底栏，说完自己走。ok 打勾、info 一个点、go 箭头（要你去点什么）、warn 红三角；要你动手的右边一个词 */
const NOTE_ICON = {
  ok: '<path d="M0 -5l4.5 5l8 -10"/>',
  info: '<circle cx="6" cy="-5" r="3.2"/>',
  go: '<path d="M0 -5h13m-5 -5l5 5l-5 5"/>',
  warn: '<path d="M0 1l7 -12l7 12z"/><path d="M7 -6v3.5m0 1.5v1"/>',
};
export const noticeBar = ({ kind = 'info', text, guide = false, act = '', word = '' }) => html`<div class="nx-cbar gn-nbar ${kind}" role="status"><svg class="gn-ni" width="16" height="15" viewBox="-1 -13 16 15" aria-hidden="true">${raw(NOTE_ICON[kind] ?? NOTE_ICON.info)}</svg><p class="gn-nt bl">${text}</p>${guide ? html`<button class="gn-na gn-import" type="button" data-act="import-guide"><span class="bl">怎么贴进游戏</span></button>` : ''}${act ? html`<button class="gn-na" type="button" data-act="${act}"><span class="bl">${word}</span></button>` : ''}</div>`;
/** 同样的通知，宽屏只占底栏右边，左边的读数照常；窄屏底栏没有读数，照旧用上面那条 */
const sayBar = (n) => (n ? html`<div class="nx-cnote gn-say ${n.kind ?? 'info'}" role="status"><svg class="gn-ni" width="16" height="15" viewBox="-1 -13 16 15" aria-hidden="true">${raw(NOTE_ICON[n.kind] ?? NOTE_ICON.info)}</svg><p class="gn-nt bl">${n.text}</p>${n.guide ? html`<button class="gn-na gn-import" type="button" data-act="import-guide"><span class="bl">怎么贴进游戏</span></button>` : ''}${n.act ? html`<button class="gn-na" type="button" data-act="${n.act}"><span class="bl">${n.word}</span></button>` : ''}</div>` : '');
/** 生成前的一句建议，后面跟一个点了就换好的词：{ text, act, v, word } */
const tipBar = ({ text, act = '', v = '', word = '' }) => html`<div class="nx-cnote gn-say tip"><p class="gn-nt bl">${text}</p>${act ? html`<button class="gn-na" type="button" data-act="${act}" data-v="${v}"><span class="bl">${word}</span></button>` : ''}</div>`;
/** 宽屏底栏不写的几格：几条线路；用时在左下角；画好后的用电右栏写着；检查过了不说，有事的出牌子。
 *  full：试跑出来几分钟满产（引擎的 flow.full），量不了的没有；curve：有产量曲线，点了右栏换到「产量」 */
const BAR_OFF = new Set(['线路', '预计用时', '已用', '预计', '工作用电', '检查']);
export function barCells(cells, { full = null, curve = false } = {}) {
  const li = cells.filter(([k]) => !BAR_OFF.has(k));
  if (full == null) return li;
  const at = li.findIndex(([k]) => k === '建造步骤');
  li.splice(at < 0 ? li.length : at, 0, ['满产', html`<span class="gn-ab">约</span> ${minuteOf(full)}`, '分', curve ? 'yield' : '', '全部建好、通了电、原料不断，要这么久产量才到顶']);
  return li;
}

const BROKEN = '程序出错了，再排一次';
/** 后台报错的原话里玩家看不懂的，写给人看：[认哪句, 换成什么]。上报、控制台里还是原话（用户 12/30 挑的几句） */
const ERROR_SAY = [
  [/^(?:要打开「Rust 加速」|排图程序没下载下来，刷新页面再试)。?$/, '排图程序没下载下来，刷新页面再试'],
  [/^(「[^」]+」)需要.+目前只能排.+外部供应。$/, '$1这里排不了，把它改成外部供应'],
  [/^无带流生成器认不出这些物品：(.+)$/, '无带产线做不了$1'],
  [/^无带流生成器不认识「(.+?)」.*$/, '无带产线用不了$1，换一种设备'],
  [/^增产剂超过一条极速传送带的运量.*$/, '增产剂一条带送不完，把产量改小'],
  [/^退火排法排不出[^]*$/, '方案 2 排不出这个产量，换方案 1'],
  [/再点一次「生成蓝图」/, '再排一次'], // 弹窗和牌子上的按钮叫这个
  [/^(?:喷涂剂排线错误|不认识的生产建筑大类：.*|分拣器槽位不对：.*|分馏阵列模板有 .*)$/, BROKEN],
];
/** 报错写在页面上的那句；一个中文字都没有的是程序自己出错，写 broken */
export function errorSay(msg, broken = BROKEN) {
  const s = String(msg), hit = ERROR_SAY.find(([re]) => re.test(s));
  return hit ? s.replace(...hit) : /[\u4e00-\u9fff]/.test(s) ? s : broken;
}
/** 分块排要的那几样设置（worker/planet.js 的 bigNeeds）叫什么 */
const NEED = { station: STATION, belt: BELT, sorter: SORTER, power: POWER };
/**
 * 没排出来的说明框写哪几句：{ says 一行一句（排了几秒、为什么、怎么才排得出）, set 按钮替玩家换哪几样设置, ext 改成外部供应的那样, label 按钮的字（没有就没这个按钮） }。
 * 怎么才排得出只写在真题上试过管用的（docs/decisions.md 12/30）
 */
export function lateSay({ sec, why = '', up = null, need = null, ext = null, lean = false, machines = 0, goals = 1 }) {
  const says = [machines >= LATE_BIG ? `这条线要 ${num(machines)} 台工厂，排了 ${num(sec)} 秒还没排完。` : `排了 ${num(sec)} 秒还没排完。`], ups = upgradesOf(up);
  if (why) return { says: [`排了 ${num(sec)} 秒，没排出来。`, why], again: true, label: '再排一次' };
  if (need) return { says: [...says, `这么大的产线，换成${Object.entries(need).map(([k, v]) => NEED[k][v]).join('、')}就好排了。`, ...(ext ? [`还没有这些的，把「${ext.name}」改成外部供应，只剩 ${num(ext.left)} 台。`] : [])], set: need, label: '换好再排' };
  if (ups.length) return { says: [...says, up.why], set: Object.fromEntries(ups.map((k) => [k, up[k]])), label: upgradeWord(up) };
  if (lean) return { says: [...says, '打开冗余设计就好排了。'], set: { extra: '1' }, label: '打开冗余设计' };
  if (machines < LATE_BIG) return { says: [...says, '这条线不大，接着排多半能排出来。'] };
  if (ext) return { says: [...says, `把「${ext.name}」改成外部供应，只剩 ${num(ext.left)} 台，就好排了。`], ext: ext.name, label: '改成外部供应' };
  return { says: [...says, goals > 2 ? '一次少做几样，分开生成，就好排了。' : '把每分钟改小，或者把几样中间产物改成外部供应。'] };
}
const LATE_BIG = 100; // 台。再小的线到时限没排完多半是电脑忙
/** 点了生成、没出图的那句；后台没回话、代码没下下来的（请重试）再排一次就行 */
export const failSay = (msg) => (!msg || msg === '请重试' ? '程序没准备好，再排一次' : errorSay(msg));

/** 一件事：粗的是哪里、出了什么事，后面是为什么、怎么办 */
const noteLine = (n) => (n.h ? html`<b class="gn-why">${n.h}</b>${n.t}` : n.t);
/** 要玩家知道的事（没排成、产量不够、副产物要接走、贴的时候要注意什么）：图下面一条，有毛病的上边一道红线（不占顶上的装饰、不挡图、不整块红）。
 *  没有叉：一直留着，重排、改了设置才走。n = { title, text 一句，或者一行一样（字，或者 { h, t }）, act, word, bad 有毛病, live 要念出来（没排成的）} */
export const noteCard = ({ title, text = '', act = '', word = '', bad = false, live = false }) => html`<div class="gn-notice${bad ? ' bad' : ''}" role="${live ? 'alert' : 'status'}"><b class="gn-notice-t">${title}</b>${text.length ? html`<div class="gn-notice-s">${[text].flat().map((t) => html`<p>${t.h ? noteLine(t) : t}</p>`)}</div>` : ''}${act ? html`<button class="gn-notice-b" type="button" data-act="${act}">${word}</button>` : ''}</div>`;

/**
 * 右栏「用电」（底栏点「用电分布」，样图 12 右下）：一直全开着用多少、待机多少；谁在用（多到少，下面一道尺寸线按用电长短）；
 * 发电需求（三种发电站各要几台，选一种）；物流站充电打斜条纹列在最后，不算进合计。energy 是引擎回的（work、sprayExtra、idle、stationCharge、stations），byType 是蓝图里数的
 */
export function powerPanel(energy, byType = [], { head = true, mode = 'work' } = {}) {
  // 额定功耗 / 待机功耗（用户 12/25：「变成可以切换的那种…待机功耗放在右边，点一下就切换成计算待机」）：大数字是现在算的那种，右边写另一种、点了换过来；
  // 谁在用、发电需求都按现在这种算。物流站充电照每座站的「最大充能功率」列出来，不算进额定功耗和发电需求（用户 12/26；12/25 算过进去）；待机时不列
  const idle = mode === 'idle', key = idle ? 'idle' : 'watts';
  const charge = energy?.stationCharge > 0 ? energy.stationCharge : 0;
  const station = byType.find((e) => e.id === 2104 || e.id === 2103 || /物流运输站$/.test(e.name));
  const work = fullPower(energy), stand = energy?.idle ?? 0, now = idle ? stand : work;
  const frac = !idle && energy?.fracWatts; // 分馏塔叠层、喷过的更费电，单台的数不准
  const mw = (w) => num(w / 1e6, w >= 1e7 ? 1 : 2);
  const extra = !idle && charge ? [{ name: '物流站充电', pic: station?.name ?? '星际物流运输站', n: energy?.stations ?? station?.n ?? 0, w: charge, unit: '座', out: true }] : [];
  const list = byType.filter((e) => (e[key] ?? 0) > 0).map((e) => ({ name: e.name, n: e.n, w: frac && e.id === 2314 ? frac : e[key], unit: '台' }));
  const top = [...list.sort((x, y) => y.w - x.w).slice(0, 5 - extra.length), ...extra], max = Math.max(1, ...list.map((e) => e.w)); // 长短只和算进合计的比，充电常常大好几倍
  const gens = GENERATORS.map((g) => ({ name: g.name, n: now / g.watts }));
  const foot = extra.length ? '物流站充电不算进额定功耗。点物流站能改充能功率。' : '';
  return html`<section class="gn-pw">
${head ? html`<header class="gn-pw-h"><h2 class="gn-pw-t bl">用电</h2><span class="gn-pw-s bl">全开着</span><button class="gn-pw-x" type="button" data-act="power" aria-label="收起">${cross()}</button></header>` : ''}
<div class="gn-pw-big"><span class="gn-pw-main"><span class="gn-pw-k bl">${idle ? '待机功耗' : '额定功耗'}</span><span class="gn-pw-v num bl">${num(now / 1e6, 1)}<span class="nx-unit">MW</span></span></span><button class="gn-pw-idle" type="button" data-act="pw-mode" data-v="${idle ? 'work' : 'idle'}" aria-label="换成算${idle ? '额定功耗' : '待机功耗'}"><span class="gn-pw-k bl">${idle ? '额定功耗' : '待机功耗'}</span><span class="gn-pw-iv num bl">${num((idle ? work : stand) / 1e6, 1)}</span></button></div>
<h3 class="gn-pw-sec bl">谁在用</h3>
<ul class="gn-pw-rows">${top.map((e) => html`<li class="gn-pw-row${e.out ? ' out' : ''}">${icon({ name: e.pic ?? e.name })}<span class="gn-pw-n bl">${e.name}</span><span class="gn-pw-r num bl">${mw(e.w)}</span><span class="gn-pw-dim" style="--w:${+Math.min(1, e.w / max).toFixed(4)}"><i></i><span class="bl">${num(e.n)} ${e.unit}</span></span></li>`)}</ul>
<h3 class="gn-pw-sec bl">发电需求</h3>
<ul class="gn-pw-rows">${gens.map((g) => html`<li class="gn-pw-row gen">${icon({ name: g.name })}<span class="gn-pw-n bl">${g.name}</span><span class="gn-pw-r num bl"><span class="gn-pw-ap">≈</span>${num(g.n, 1)}</span></li>`)}</ul>
${foot ? html`<p class="gn-pw-f bl">${foot}</p>` : ''}
</section>`;
}

/** 有没有「产量」可看：画得出曲线的，或者有建筑可列的 */
const hasYield = (flow, vs) => !!flow && (!!flow.curve || !!vs);

/**
 * 画好后的右栏（同旧版 4.6 的「楼层与用电」，用户 12/25「右栏还是放楼层和用电，跟老版一样」）：上面三个页签：产量（yield.js，有才给，默认打开）、用电、楼层；
 * 楼层：总览和有带子的每一层一张卡片（名字、几格、小图），点了看那层；用电：新版原来那块（powerPanel，用户 12/25「用电就用原来的」），不要标题那行。
 * cards [{ v（同底栏楼层按钮的值）, name, count, thumb（小图的 SVG，大图没有）}]；energy 是引擎回的，byType 是蓝图里数的各种设备用电
 */
export function rail({ tab = 'power', byproducts, cards = [], floor = 'all', energy = null, byType = [], mode = 'work', flow = null, vs = null, look = {} } = {}) {
  const made = hasYield(flow, vs);
  const tabs = [...(made ? [['yield', '产量']] : []), ...(energy ? [['power', '用电']] : []), ['floors', '楼层']]; // 产量在前（用户 12/29 要看这张图自己的产量线），用电在楼层前（用户 12/25）
  if (tab === 'yield' && !made) tab = 'power';
  if (tab === 'power' && !energy) tab = 'floors';
  const extra = byproducts?.filter((b) => b.extra).map((b) => html`<p class="gn-note">${b.name}要运走 ${smallRate(b.rate, num)}/分</p>`);
  const head = html`<div class="gn-rtabs" role="tablist">${tabs.map(([k, t]) => html`<button class="gn-rtab${k === tab ? ' on' : ''}" type="button" role="tab" aria-selected="${String(k === tab)}" data-act="rail" data-v="${k}"><span class="bl">${t}</span></button>`)}</div>${extra}`;
  if (tab === 'yield') return html`${head}<div class="nx-scroll gn-rpw" role="tabpanel" aria-label="产量">${yieldPanel(flow, vs, look)}</div>`;
  if (tab === 'power') return html`${head}<div class="nx-scroll gn-rpw" role="tabpanel" aria-label="用电">${powerPanel(energy, byType, { head: false, mode })}</div>`;
  return html`${head}<div class="nx-scroll gn-rbody" role="tabpanel" aria-label="选择预览楼层">${cards.map((c) => html`<button class="gn-rcard${c.v === floor ? ' on' : ''}" type="button" data-act="floor" data-v="${c.v}" aria-pressed="${String(c.v === floor)}" aria-label="${c.name}，${c.count} 个带格">
<span class="gn-rinfo"><b class="bl">${c.name}</b><span class="bl">${c.count ? `${num(c.count)} 格` : '空'}</span></span>${c.thumb ? html`<span class="gn-rthumb">${raw(c.thumb)}</span>` : ''}</button>`)}</div>`;
}


/**
 * 图的下面：图上的字母各是什么（用户 12/26：「每个字母代表哪个写在下方, 检查和接口去掉不用写了」），蓝图字符串（框里能全选，复制蓝图）；
 * 有问题、贴的时候要注意的写在牌子上（noteCard），这里不写。r 是 null 时是生成前，只有字符串那块；
 * r = { str, canCopy, debug, unlock, letters: letterRows 的结果 }
 */
const debugBlock = (str) => html`<details class="gn-debug"><summary><strong>这张图不能建</strong><span>查看排查用的字符串</span><span>收起字符串</span></summary>
<textarea class="gn-res-bp" id="gn-bp" readonly spellcheck="false" aria-label="排查用的字符串">${str}</textarea>
<div class="gn-res-row"><button class="gn-res-copy" type="button" data-act="copy-debug">复制供排查</button><span class="gn-res-hint" id="gn-debug-msg" role="status">仅用于查错，请勿导入游戏</span></div></details>`;

const copyBlock = (r) => html`<div class="gn-res-p"><h2 class="gn-res-h"><label for="gn-bp">蓝图字符串</label>${r ? html`<span class="gn-res-m">${num(r.str.length)} 字符</span>` : ''}</h2>
<textarea class="gn-res-bp" id="gn-bp" readonly spellcheck="false" placeholder="生成后出现在这里">${r?.str ?? ''}</textarea>
<div class="gn-res-row">${r?.unlock ? html`<strong>${r.unlock}</strong>` : ''}<button class="gn-res-copy" type="button" data-act="copy"${r && r.canCopy !== false ? '' : html` disabled`}>复制蓝图</button>${r && r.canCopy !== false ? html`<span class="gn-res-hint">复制不了时，点进框里全选</span>` : ''}</div></div>`;

/** 这条线一共要做多少这样东西：拆成几路的合起来（要多少出多少时，送出去的和自己用的常常分两组做），顺带出来的不算；没有返回 null */
export function needOf(lines, itemId) {
  const own = lines?.filter((l) => l.itemId === itemId) ?? [], main = own.filter((l) => !l.by);
  return own.length ? (main.length ? main : own).reduce((n, l) => n + l.rate, 0) : null;
}

/** 图纸已按机器和配方合好每一组。大写在前、小写（熔炉）在后。 */
export function letterRows(groups, nameOf) {
  const rows = [];
  for (const g of groups ?? []) {
    if (!g.product) continue;
    const maker = { name: nameOf(g.factoryId), n: g.count, levels: g.levels ?? 1, least: g.least ?? g.levels ?? 1 };
    rows.push({ letter: g.letter, name: nameOf(g.product), makers: [maker] });
  }
  const small = (r) => r.letter !== r.letter.toUpperCase();
  return rows.sort((a, b) => small(a) - small(b) || a.letter.length - b.letter.length || a.letter.localeCompare(b.letter));
}
const lettersBlock = (rows) => html`<div class="gn-res-p"><h2 class="gn-res-h">图上的字母</h2><ul class="gn-abc">${rows.map((r) => html`<li><b class="bl">${r.letter}</b>${icon({ name: r.name })}<span class="gn-abc-n bl" title="${r.name}">${r.name}</span>${r.makers.map((m) => html`<span class="gn-abc-m"><span class="bl">${m.name}</span><span class="num bl">×${num(m.n)}</span>${m.levels > 1 ? html`<span class="bl">叠 ${m.least < m.levels ? `${m.least}~${m.levels}` : m.levels} 层</span>` : ''}</span>`)}</li>`)}</ul></div>`;
export const resultBlocks = (r) => html`${hasYield(r?.flow, r?.vs) ? html`<section class="gn-res-yl"><h2>产量</h2>${yieldPanel(r.flow, r.vs, r.look)}</section>` : ''}${r?.letters?.length ? lettersBlock(r.letters) : ''}${r?.debug ? debugBlock(r.str) : copyBlock(r)}`;
