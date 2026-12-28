// 生成器页面上的几块（纯函数）：数从引擎来（预告 forecast、排好的结果 result、画好的图 drawResult），样子照样图：
// 开场 1-生成器-开场、几样一起做 1b、生成中 13、画好 2、报错 14（out/redesign-1217/）。栏宽、目标块、右栏的行和计算器一样
//（左右 264（用户 12/25「现在的 90% 左右」）、列表图标 24、一行 36，用户 12/17 定的，见 docs/decisions.md）
import { html, raw } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { cross, chev } from '../../ui/glyphs.js';
import { targetBlock, optRow, pickRow, stats, hotButton, rowList, doneBlock, pasteArea, progressBlock } from '../../ui/panel.js';
import { canvasBar } from '../../ui/canvas.js';
import { num } from '../../lib/format.js';
import { consumeMode, launchMode, pilesOf, foldsOf, LAUNCH_UNIT, fuelOf, luminoOn, windOn, useTarget, gridTarget, GRID_OK } from './consume.js';
import { starCount, starMW } from './globe.js';
import { DEFAULTS, TUNE_HIGH } from './state.js';
import { GENERATORS } from '../../../../src/metrics/energy.js';

import { ROUTE_MACHINES, BELT_TIME_LIMIT_MS, BELT_TIME_REF_BENCH_MS, BELT_TIME_FACTOR } from '../../../../src/plan/tuning.js';

export const BIG = ROUTE_MACHINES;
export const BELT_LIMIT = { ms: BELT_TIME_LIMIT_MS, refBench: BELT_TIME_REF_BENCH_MS, factor: BELT_TIME_FACTOR };
const say = (n) => num(n >= 100 ? Math.round(n) : n, 1);
/** 一直全开着用多少电（瓦）：引擎把增产剂多耗的和喷涂机单放在 sprayExtra，work 里没有（旧版分两行写「工作」「喷涂另加」），配电要两样加起来 */
export const fullPower = (e) => (e?.work ?? 0) + (e?.sprayExtra ?? 0);

/** 设备、物流、供电、分拣器、传送带、增产剂的名字（同旧版页面上的单选；图标照名字找，ui/icon.js 的 ALIAS） */
export const MACHINE = { 2303: '制造台 Mk.I', 2304: '制造台 Mk.II', 2305: '制造台 Mk.III', 2318: '重组式制造台', 2302: '电弧熔炉', 2315: '位面熔炉', 2319: '负熵熔炉', 2309: '化工厂', 2317: '量子化工厂', 2901: '矩阵研究站', 2902: '自演化研究站' };
export const KIND_KEY = { assembler: 'assembler', smelter: 'smelter', chemical: 'chemical', lab: 'lab' };
export const STATION = { ils: '星际物流运输站', pls: '行星内物流运输站', '': '不接物流站' };
export const POWER = { substation: '卫星配电站', tesla: '电力感应塔', '': '不放供电' };
export const SORTER = { 2011: '分拣器', 2012: '高速分拣器', 2013: '极速分拣器', 2014: '集装分拣器' };
export const BELT = { 1: '传送带', 2: '高速传送带', 3: '极速传送带' };
const SPRAY_NAME = ['', '增产剂 Mk.I', '增产剂 Mk.II', '增产剂 Mk.III'];
const SPRAY_ATLAS = ['', '增产剂Mk.Ⅰ', '增产剂Mk.Ⅱ', '增产剂Mk.Ⅲ'];
/** 科技选项增产剂那行写的喷法（全增产写「增产」） */
const SPRAY_WAY = { last: '最后一道', speed: '加速', machines: '设备最少', power: '用电最少' };

/** 底栏和大数字读同一个数。满载填错了也照写，别把 1.5 座改成 2 座。pair：一座站放不下，左右两座算一对（引擎预告的 tower.per） */
function goalAmount(st, t, pair, stars) {
  if (stars && starMW(st, st, t)) return { key: 'rate', rate: starCount(st, st, t), unit: '座', short: '座', consume: true }; // 全球里人造恒星写几座
  const consume = consumeMode(st), tower = st.layout === 'tower' && !consume, full = tower && st.full === '1';
  const key = full ? 'stations' : tower ? 'belts' : 'rate';
  const unit = launchMode(st, t) ? LAUNCH_UNIT[t.id] : full ? (!st.station ? '份' : pair ? '对物流站' : '座物流站') : tower ? '条带子' : '个 / 分钟';
  const short = full ? (!st.station ? '份' : pair ? '对' : '座') : tower ? '带' : consume ? unit : '';
  return { key, rate: Number(t[key] ?? 1), unit, short, consume };
}
export function phoneGoal(st, nameOf, { pair = false, stars = false } = {}) {
  const t = st.targets[st.sel] ?? st.targets[0];
  if (!t) return EMPTY;
  const { rate, short } = goalAmount(st, t, pair, stars);
  return html`<span>${nameOf(t.id)}</span> ${num(rate, 4)}${short ? ' ' + short : ''}`;
}

/** 左上角（perMin：一塔一物每分钟出多少，写在「条带子」「座物流站」旁边，share.js 的 towerRate）：一样东西时是计算器那种目标块（大数字能直接改）；两样起换成格子（田字），大数字只有一个，改的是选中的那样 */
/** 目标最多几样（用户 12/25） */
export const MAX_GOALS = 8;
/** 全球（globe-run.js 的 goal）：label 勾了好几块时写现在改的是哪块；lock 正在排，先不给改；stars 人造恒星写几座 */
export function goalBlock(st, nameOf, { pair = false, perMin = 0, label, lock = false, stars = false } = {}) {
  const t = st.targets[st.sel] ?? st.targets[0];
  if (!t) return targetBlock({ name: null, empty: html`<button type="button" data-act="pick">${EMPTY}</button>` });
  const { key, rate, unit: word, consume } = goalAmount(st, t, pair, stars), name = nameOf(t.id);
  const unit = perMin > 0 ? html`${word}<span class="nx-dim-r">= ${num(perMin, perMin < 100 ? 1 : 0)}/分</span>` : word;
  if (st.targets.length < 2) return targetBlock({ label, name, rate, unit, editable: !lock, pick: !lock, pm: !lock, add: consume ? '' : '＋ 添加目标', full: lock });
  // 几样一起做：每格右上角小字写这一样的产量（独立评审：不用一个个点开看）
  const amount = (g) => Number(Number(g[key] ?? 1).toFixed(3));
  return targetBlock({ label, name, rate, unit, editable: !lock, pm: !lock, goals: st.targets.map((g, i) => ({ name: nameOf(g.id), on: i === st.sel, rate: amount(g) })), remove: lock ? '' : '去掉这样', full: lock || st.targets.length >= MAX_GOALS });
}
/** 左栏填数的一行（光能、风能利用率，几排 × 几列）：标签左边，框右边带单位，下面一行小字 */
const numRow = ({ label, inputs, note = '' }) => html`<div class="nx-opt gn-numopt${note ? ' noted' : ''}"><span class="nx-opt-k bl">${label}</span><span class="gn-nums">${inputs.map((x, i) => html`${i ? html`<span class="gn-nx">×</span>` : ''}<input class="gn-num" type="number" inputmode="numeric" min="${x.min ?? 1}" ${x.max ? html`max="${x.max}"` : ''} step="1" data-k="${x.k}" value="${x.value ?? ''}" placeholder="${x.ph ?? ''}" aria-label="${x.aria ?? label}">${x.unit ? html`<span class="gn-nu">${x.unit}</span>` : ''}`)}</span></div>${note ? html`<p class="nx-opt-n bl">${note}</p>` : ''}`;
/** 光能、风能利用率：list 里有太阳能环、风电的才有 */
function lightRows(list, st) {
  const out = [];
  if (list.some(luminoOn)) out.push(numRow({ label: '光能利用率', inputs: [{ k: 'lumino', value: Math.round(st.lumino * 100), min: 10, max: 500, unit: '%' }], note: '太阳能环一排的出力跟着乘，星图里行星信息上写的光能利用率' }));
  if (list.some(windOn)) out.push(numRow({ label: '风能利用率', inputs: [{ k: 'wind', value: st.wind, min: 1, max: 1000, unit: '%' }], note: '风电阵列每台 300 kW 跟着乘，星图里行星信息上写的风能利用率' }));
  return out;
}
/** 烧什么、用哪种弹药。名字长、种数多（火电五种），一行放不下：写现在选的，点了出菜单（同「外部供应」那行）。不烧东西的没有 */
function fuelRow(st) {
  const fuel = st && fuelOf(st);
  return fuel ? pickRow({ label: fuel.label, value: fuel.options.find(([r]) => Number(r) === Number(st.recipes[fuel.t.id]))?.[1] ?? fuel.options[0][1], act: 'fuel' }) : '';
}
/** 消耗页阵列才有的几行（同旧版）：燃料 / 弹药、光能利用率、风能利用率、几排 × 几列（下面写这张阵列有多大用） */
function consumeRows(st, fc) {
  const out = [fuelRow(st), ...lightRows([st], st)];
  const t = useTarget(st);
  if (t && GRID_OK.has(t.id)) {
    // 没填排法、目标框本来就是这个数（MW、每分钟）的不重复写，留着「填了就照这个排」
    const u = gridTarget(st) || /^[台座]$/.test(LAUNCH_UNIT[t.id]) ? fc?.use : null, use = fc?.error ? fc.error : u ? `= ${u.label} ${num(u.total, 1)} ${u.unit}` : '';
    out.push(numRow({ label: '几排 × 几列', inputs: [{ k: 'grid-rows', value: t.rows ?? '', ph: '排', aria: '几排' }, { k: 'grid-cols', value: t.cols ?? '', ph: '列', aria: '几列' }], note: use || '填了就照这个排，目标跟着变' }));
  }
  return out;
}

/** 左栏的设置（照现在网站左栏那几项；「蓝图长宽比」删掉了，用户 12/25：不重要） */
export const OPTIONS = [
  { label: '排列方案', name: 'layout', help: 'layout', options: [['line', '直接生成'], ['flat', '无带生成'], ['tower', '一塔一物']] },
  { label: '满载模式', name: 'full', help: 'full', options: [['1', '开'], ['0', '关']], only: 'tower' },
  { label: '建设纬度', name: 'lat', help: 'lat', options: [['equator', '赤道'], ['high', '高纬度'], ['globe', '全球']] }, // 在搜索力度上面（用户 12/27）
  { label: '搜索力度', name: 'effort', options: [['normal', '标准'], ['fine', '美观']] },
  { label: '分馏阵列排法', name: 'fracengine', options: [['template', '方案 1'], ['anneal', '方案 2']], only: 'frac' },
  { label: '全息信标', name: 'beacon', help: 'beacon', options: [['1', '开'], ['0', '关']] },
  { label: 'Rust 加速', name: 'rust', help: 'rust', options: [['1', '开'], ['0', '关']] },
  { label: '准备翘曲器', name: 'warper', options: [['1', '每站'], ['shared', '共享'], ['0', '不放']] }, // 往后挪两格（用户 12/19）；字改短（用户 12/25）
];
/** 左栏的设置；rust：{ note 这一项下面一行小字（加载中…、加载失败）, off 灰掉 } */
/** frac：「分馏阵列排法」只在目标是重氢、选了分馏塔阵列、不用地面回路时有（同旧版 toggleFracEngine），下面写方案 2 还没进游戏验过 */
/** 满载模式只在一塔一物时有，这时「搜索力度」「Rust 加速」「准备翘曲器」灰掉（一塔一物不搜，也不放翘曲器；用户 12/25）；
 *  消耗页的阵列「排列方案」「搜索力度」灰掉（同旧版 applyLayout），上面加它自己那几行。fc 是预告（几排 × 几列下面写用途）。
 *  全球（plots 是勾上的几块）：和直接生成一个摆法，用不上的排列方案、全息信标灰掉；燃料是左上角那块的，光能、风能利用率整颗星一样。own 是左上角写的那块，一块都没勾是 null。
 *  外部供应那行用户 12/19 晚去掉了（生成前直接在工序图上点），科技选项是第一行 */
export const optionRows = (st, { rust = {}, frac = false, fc = null, tech = '', plots = null, own = st } = {}) => {
  const consume = consumeMode(st) && !plots, tower = st.layout === 'tower' && !consume;
  const still = plots ? ['layout', 'beacon'] : consume ? ['layout', 'effort'] : tower ? ['effort', 'rust', 'warper'] : [];
  const shown = OPTIONS.filter((o) => !(o.name === 'rust' && rust.hide) && !(o.only === 'frac' && !frac) && !(o.only === 'tower' && !tower));
  return html`<div class="nx-opts">${tech}${consume ? consumeRows(st, fc) : plots ? html`${fuelRow(own)}${lightRows(plots, st)}` : ''}${shown.map((o) => optRow({ ...o, value: (o.name === 'rust' && (rust.off || tower)) || (o.name === 'warper' && tower) || (o.name === 'beacon' && plots) ? '0' : st[o.name], ...(o.name === 'rust' ? { note: tower ? '' : rust.note ?? '', off: !!rust.off } : {}), ...(o.only === 'frac' ? { note: '方案 2 还没进游戏验过' } : {}), ...(still.includes(o.name) ? { off: true } : {}) }))}</div>`;
};

/** 读数（样图 v4 挪到底栏，见 readouts）：生成前是这条线有多大，生成中是用时和现在最好的，画好后是这张图的样子。
 *  每格 [名字, 数, 单位, 点了做什么] */
// 最后一格原来是「要挖的矿」，用户 12/19 划掉，换成按钮副行里的「约几秒」（无带不估）
export function statsOpen(fc, sc, { flat = false } = {}) {
  if (!fc || fc.error || !sc) return [['建筑', '—'], ['线路', '—'], ['工厂满负荷', '—'], ['预计用时', '—']];
  const s = runSeconds(fc);
  const secs = !flat && s > 0 ? [say(Math.max(1, Math.ceil(s))), '秒'] : ['—'];
  return [['建筑', say(fc.machines), '台'], ['线路', sc.lines.length, '条'], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], ['预计用时', ...secs]];
}
/** 消耗页的阵列（发电、发射、炮阵……）：几台、产出（发电多少 MW、每分钟弹射多少）或者用途、满负荷用电、要贴几份 */
export function statsConsume(fc, kind = '建筑', count = '台') {
  const out = fc.output ? [num(fc.output.total, 1), fc.output.unit] : fc.use ? [num(fc.use.total, 1), fc.use.unit] : ['—', ''];
  return [[kind, say(fc.machines), count], [fc.output ? '产出' : fc.use?.label ?? '产出', out[0], out[1]], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], ['贴几份', say(fc.copies ?? 1), '份']];
}
/** 分馏塔阵列（重氢选了分馏塔）：几座分馏塔、每分钟出多少重氢、满负荷用电、阵列几份（引擎预告的 frac） */
export const statsFrac = (fc) => [['分馏塔', say(fc.machines), '座'], ['每分钟', say(fc.output?.total ?? 0), '个'], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], ['阵列', say(fc.copies ?? 1), '份']];
/** 一塔一物：几台工厂、每分钟出多少、满负荷用电、几带（引擎预告的 tower） */
export function statsTower(fc, st) {
  if (!fc || fc.error) return statsOpen(null, null);
  const t = st.targets[st.sel] ?? st.targets[0];
  const last = st.full === '1' ? (!st.station ? ['要几份', num(t?.stations ?? 1), '份'] : fc.tower?.per === 2 ? ['物流站共', num((t?.stations ?? 1) * 2), '座'] : ['要几座', num(t?.stations ?? 1), '座']) : ['要几带', num(t?.belts ?? 1, 4), '条']; // 满载模式填的是几座，产量写在「每分钟」
  return [['建筑', say(fc.machines), '台'], ['每分钟', say(fc.tower?.rate ?? 0), '个'], ['工厂满负荷', say(fullPower(fc.power) / 1e6), 'MW'], last];
}
export const statsRun = ({ used, eta, best, space }) => [['已用', used, '秒'], ['预计', eta, eta === '—' ? '' : '秒'], ['现在最好', best || '—', best ? '格' : ''], ['空间利用率', space ?? '—', space != null ? '%' : '']];
/** 画好后：尺寸、利用率、工作用电（点了开用电那栏，「用电分布」按钮去掉了）、检查（要看的点了跳到图下面那几句；「看条件」样图 v4 去掉了）。
 *  跨线图（含高纬度的大图）没有利用率：头两格换成线南、线北各多大（同旧版标题栏）；切块拼的大图也没有，只写尺寸；大图产量不够的块也算要看的（同旧版「需注意 N 处」） */
export function statsDone(res, size) {
  const short = res.mosaic?.short?.length ?? 0;
  const issues = (res.check?.errors?.length ?? 0) + (res.penalties?.length ?? 0) + (res.validate?.errors?.length ?? 0) + short;
  const flat = res.text != null && res.blueprint == null;
  const ok = res.feasible !== false && res.check?.ok !== false && !short;
  const last = ok && res.flow?.ok === false ? ['检查', '产量不够', '', 'to-check'] // 出图后试跑产不够
    : flat ? ['建造步骤', '看图解', '', 'howto']
    : ok ? ['检查', '通过', ''] : ['检查', `${issues || ''} 处要看`, '', 'to-check'];
  const space = res.metrics?.space?.space, c = res.cross;
  const dims = c ? [['线南', `${c.south.x}×${c.south.y}`, '格'], ['线北', `${c.north.x}×${c.north.y}`, '格']]
    : [['尺寸', `${size[0]}×${size[1]}`, '格'], ...(res.mosaic ? [] : [['空间利用率', space != null ? Math.round(space * 100) : '—', space != null ? '%' : '']])];
  return [...dims, ['工作用电', say(fullPower(res.energy) / 1e6), 'MW', 'power'], last];
}
/** 窄屏顶上那排读数（宽屏读数在底栏） */
export const statsRow = (cells) => stats(cells, { short: true });
/** 报错时顶上一排换成一句话：哪里不能用、为什么 */
export const errorHead = (title, text) => html`<div class="gn-err" role="alert"><svg class="gn-err-i" width="30" height="26" viewBox="0 0 30 26" aria-hidden="true"><path d="M1 25L15 1L29 25Z"/><path d="M15 9v8m0 3v1.6"/></svg><p class="gn-err-t bl">${title}</p><p class="gn-err-s bl">${text}</p></div>`;

/** 左下角：生成前「生成蓝图」（太大时灰掉，点了先问）；生成中进度；画好后和报错后「重新生成」 */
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
  // 几台、约几秒都在顶上一排了（用户 12/19），副行只留太大时那句；后台会切成块排的写切成几块（同旧版预告那行）
  const big = tooBig(fc, direct);
  const sub = big ? `${say(fc.machines)} 台建筑，排起来会很慢` : direct && fc.big?.will ? `切成 ${fc.big.copies} 块排` : '';
  return hotButton({ title: '生成蓝图', sub, act: big ? 'too-big' : 'generate', low: true, big });
}
export const runWords = (improve) => improve
  ? { label: '还在优化', hint: '停下会保留最好的图' }
  : { label: '还在排', hint: '停下会取消这次生成' };
export const goRun = (pct, improve = false) => progressBlock({ pct, ...(pct == null ? runWords(improve) : { label: improve ? '继续优化' : '生成蓝图' }) });
/** 画好后：有带的直接生成、设置没改过时大字是「继续优化」（接着这张搜）；别的大字「重新生成」。
 *  按钮上面一行两个词（样图 v4 的 G6，用户 12/25 定）：重新生成、改配方（回到工序图换珍奇、换配方）；大字已经是重新生成时只有改配方 */
const IC_REDO = raw('<svg class="gn-tbi" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M11.5 7A4.5 4.5 0 1 1 9.8 3.5M10 1v3h-3"/></svg>');
const IC_EDIT = raw('<svg class="gn-tbi" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 12h2.5l7-7L9 2.5l-7 7Z M8 3.5l2.5 2.5"/></svg>');
export const goDone = (secs, { improve = false } = {}) => html`<div class="gn-tb">${improve ? html`<button type="button" data-act="regen">${IC_REDO}<span class="bl">重新生成</span></button><i></i>` : ''}<button type="button" data-act="fix">${IC_EDIT}<span class="bl">改配方</span></button></div>${improve
  ? doneBlock({ title: '继续优化', sub: `已完成，用时 ${secs} 秒`, act: 'improve' })
  : doneBlock({ title: '重新生成', sub: `已完成，用时 ${secs} 秒`, act: 'regen' })}`;
/** 从画好的蓝图点「改配方」回到工序图时，「生成蓝图」上面一行：回到刚才那张（右边小字写它多大） */
export const goBack = ([w, h]) => html`<button class="gn-back" type="button" data-act="back"><span class="bl">← 回到刚才的蓝图</span><small class="bl">${w}×${h} 格</small></button>`;
const UPGRADE = { belt: ['升级传送带', BELT], sorter: ['升级分拣器', SORTER] };
/** 该升哪几样，主要卡在的那样排头一个（后台的 upgrade，src/plan/bottleneck.js） */
export const upgradesOf = (up) => Object.keys(UPGRADE).filter((k) => UPGRADE[k][1][up?.[k]]).sort((a, b) => (b === up.main) - (a === up.main));
export const upgradeTitle = (up) => { const ks = upgradesOf(up); return ks.length > 1 ? '升级传送带和分拣器' : UPGRADE[ks[0]][0]; };
const upgradeNames = (up) => upgradesOf(up).map((k) => UPGRADE[k][1][up[k]]);
/** 生成前就看得出带子不够快、多半排不出来（预告里的 upgrade）：「生成蓝图」上面一行，点了只换带子，不马上排 */
export const goAhead = (up) => html`<button class="gn-back" type="button" data-act="up-ahead"><span class="bl">${upgradeTitle(up)}</span><small class="bl">不升多半排不出来</small></button>`;
/** 报错后的左下角：卡在带子、分拣器上的，大按钮直接升级、马上重排（两样都不够快的一起升：只升主要那样，13 道里只有 7 道排得成，一起升 11 道）；别的是换个样子再排一次。
 *  不劝换「搜索力度」（用户 12/25「不要再怪搜索力度了，搜索力度跟这个没有关系」） */
export function goFail(up) {
  const to = upgradeNames(up);
  if (!to.length) return hotButton({ title: '再排一次', sub: '换个排法，或者改小一点', act: 'regen' });
  const sub = to.length > 1 ? html`<span>${to[0]}</span> + <span>${to[1]}</span>` : `换成${to[0]}，马上重排`;
  return html`${pasteArea({ title: '重新生成', sub: '照现在的设置，换个样子', act: 'regen' })}${hotButton({ title: upgradeTitle(up), sub, act: 'upgrade' })}`;
}

/** 顶上一排最右那格（用户 12/19 晚：复制蓝图放回右上角，顶上凑五格）：画好后橙色「复制蓝图」；
 *  别的时候灰着，副行写什么时候能复制（橙色每页只给下一步那一个） */
export const copyOff = (sub) => hotButton({ title: '复制蓝图', sub, act: 'copy', glyph: 'copy', disabled: true });
export const hotCopy = (chars, copied = false, unlock = '', { title = '复制蓝图', sub = unlock || `${num(chars)} 字符` } = {}) => hotButton({ title: copied ? '已复制' : title, sub: copied ? '进游戏按 O，贴进蓝图库' : sub, act: 'copy', glyph: 'copy' });
/** 全球：复制按钮上写什么（globe-run.js 的 stage）：拼好了复制拼成的那一张（勾了好几块的写「一起复制」），没拼成就一块一块复制；另外几种还不能复制，只有副行 */
export const GLOBE_COPY = {
  whole: { title: '一起复制', sub: '都在一张图里' }, one: { title: '复制蓝图', sub: '贴一次就行' }, slow: { sub: '图很大，贴下去要等很久' }, apart: { title: '复制这一块', sub: '没拼成一张，一块一块贴' },
  join: { sub: '正在拼成一张' }, run: { sub: '生成后能复制' }, wait: { sub: '生成后能复制' },
};
/** 全球：画着一张、可拼成的那张还没好时的左下角：正在拼、接着排下一张；有的还没排、只差拼的给「生成蓝图」 */
export const goGlobe = (stage, sub) => (stage === 'join' ? progressBlock({ pct: null, label: '拼成一张', hint: '几张图拼到一起', stop: '' })
  : stage === 'run' ? progressBlock({ pct: null, label: '生成蓝图', hint: '接着排下一张' }) : hotButton({ title: '生成蓝图', sub, act: 'generate', low: true }));
/** 全球：拼好了，左下角；放大一块时画布左上角那个钮 */
export const goPlanet = (secs) => doneBlock({ title: '重新生成', sub: `已完成，用时 ${secs} 秒`, act: 'regen' });
export const nearHead = (name, sheets = '') => html`<button type="button" class="gn-near" data-act="g-whole"><span class="bl">← 整颗星</span></button><b class="bl">${name}</b>${sheets}`;
/** 全球：看整颗星时的底栏。graph 是「工序图」那一格（globe-run.js 的 graph，null 不出） */
export const barPlanet = ({ reads = [], hint = '', graph = null } = {}) => canvasBar({ tabs: [['planet', '整颗星'], ...(graph ? [['plan', '工序图', { act: 'g-graph', off: graph.off }]] : [])], active: 'planet', tabAct: 'g-whole', bare: true, reads: readouts(reads), note: hint, label: '看哪张图' });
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
const TUNE_LOW = { power: 'tesla', station: '', belt: '1', sorter: '2012', smelter: '2302', assembler: '2303', chemical: '2309', lab: '2901', spray: '0', pilertech: '0', pile: '1', labstack: 3 }; // pile：一塔一物接传送带时，带上叠几层也照它算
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
/** 怎么喷（用户 12/25：太长了，字少一点） */
export const WAYS = [['last', '最后一道', '前面都不喷'], ['machines', '设备最少', '先加速，后增产'], ['power', '用电最少', '每行挑最省电的'], ['extra', '全增产', '能增产就增产'], ['speed', '全加速', '原料不省']];
/** 不喷增产剂：图标变灰 */
const NO_SPRAY = { name: '增产剂', atlas: '增产剂Mk.Ⅲ', off: true };
/** 每格：k 设置的键，items [值, 菜单里的名字, 右边小字, 格子里的短名字, 图标（空 = 不画）] */
const STRIP = [
  { k: 'power', label: '供电', hide: [''], items: [['', '不放电线杆', '', '不放', ''], ['tesla', '电力感应塔', '', '感应塔'], ['substation', '卫星配电站', '', '卫星站']] }, // 没人不接电：菜单里不列（用户 12/25）
  { k: 'station', label: '物流站', items: [['', '传送带', '', '传送带', '四向分流器'], ['pls', '行星内物流运输站', '', '行星内'], ['ils', '星际物流运输站', '', '星际']] }, // 不接物流站：画四向分流器，写「传送带」
  { k: 'belt', label: '传送带', items: [['1', '传送带', '360/分', '普通'], ['2', '高速传送带', '720/分', '高速'], ['3', '极速传送带', '1800/分', '极速']] },
  { k: 'sorter', label: '分拣器', items: [['2011', '分拣器', '90/分', '普通'], ['2012', '高速分拣器', '180/分', '高速'], ['2013', '极速分拣器', '360/分', '极速'], ['2014', '集装分拣器', '600/分', '集装']] },
  { k: 'smelter', label: '熔炉', items: [['2302', '电弧熔炉', '速度 ×1', '电弧'], ['2315', '位面熔炉', '速度 ×2', '位面'], ['2319', '负熵熔炉', '速度 ×3', '负熵']] },
  { k: 'assembler', label: '制造台', items: [['2303', '制造台 Mk.I', '速度 ×0.75', 'Mk.I'], ['2304', '制造台 Mk.II', '速度 ×1', 'Mk.II'], ['2305', '制造台 Mk.III', '速度 ×1.5', 'Mk.III'], ['2318', '重组式制造台', '速度 ×3', '重组']] },
  { k: 'chemical', label: '化工厂', items: [['2309', '化工厂', '速度 ×1', '普通'], ['2317', '量子化工厂', '速度 ×2', '量子']] },
  { k: 'lab', label: '研究站', items: [['2901', '矩阵研究站', '速度 ×1', '矩阵'], ['2902', '自演化研究站', '速度 ×3', '自演化']] },
  { k: 'spray', label: '增产剂', items: [['0', '不喷增产剂', '', '不喷增产剂', NO_SPRAY], ['1', '增产剂 Mk.I', '', 'Mk.I', SPRAY_ATLAS[1]], ['2', '增产剂 Mk.II', '', 'Mk.II', SPRAY_ATLAS[2]], ['3', '增产剂 Mk.III', '', 'Mk.III', SPRAY_ATLAS[3]]] },
];
const arrowR = raw('<svg class="nx-g gn-mar" width="7" height="10" viewBox="-1 -1 7 10" aria-hidden="true"><path d="M.5.5L4 4L.5 7.5"/></svg>');
/** 菜单：rows [{ k, v, t, note, icon, on, off, sub }]、{ sep }、{ box, t, on, off }；head 顶上一行小字（二级菜单写是什么）；left 往左开 */
function stripMenu(rows, { head = '', left = false, cls = '' } = {}) {
  const icons = rows.some((r) => r.icon);
  const mark = (r) => (icons ? html`<span class="gn-mic">${r.icon ? icon(r.icon, 20) : ''}</span>` : '');
  return html`<div class="gn-mm${left ? ' lf' : ''}${cls ? ` ${cls}` : ''}" role="menu">${head ? html`<div class="gn-mh bl" role="presentation">${head}</div>` : ''}${rows.map((r) => {
    if (r.sep) return html`<div class="gn-msep" role="separator"></div>`;
    if (r.box != null) return html`<div class="gn-mi bx${r.off ? ' off' : ''}" role="none"><button class="gn-mb" type="button" role="menuitemcheckbox" aria-checked="${r.on ? 'true' : 'false'}" data-act="tk" data-k="${r.k}"${r.off ? html` disabled` : ''}>${mark(r)}<span class="gn-mt2 bl">${r.t}</span><span class="gn-box${r.on ? ' on' : ''}"></span></button></div>`;
    return html`<div class="gn-mi${r.on ? ' on' : ''}${r.sub ? ' has' : ''}" role="none"><button class="gn-mb" type="button" role="menuitemradio" aria-checked="${r.on ? 'true' : 'false'}" data-act="tk" data-k="${r.k}" data-v="${r.v}"${r.w ? html` data-w="${r.w}"` : ''}${r.sub ? html` aria-haspopup="menu"` : ''}>${mark(r)}<span class="gn-mt bl"><span>${r.t}</span></span><small class="gn-mn bl">${r.note || ''}</small><span class="gn-mars">${r.sub ? arrowR : ''}</span></button>${r.sub || ''}</div>`;
  })}</div>`;
}
/** 一格：小字、图标 + 短名字、菜单。宽屏（page.css，1900 像素起）放得下：短名字换成全名 full，小字右边写几个关键的数 info（带速、倍率、叠几层） */
const stripCell = (k, label, value, menu, { ico = '', tech = false, full = '', info = [], off = false } = {}) => html`<div class="gn-rc${tech ? ' t' : ''}" data-k="${k}"${off ? html` hidden` : ''}><button class="gn-rch" type="button" data-act="tk-open" aria-haspopup="menu" aria-expanded="false"><small class="bl"><span class="gn-rk">${label}</span>${info.map((t) => html`<span class="gn-ri">${t}</span>`)}</small><span class="gn-rv">${ico ? icon(ico, 20) : ''}<span class="bl${full && full !== value ? ' sh' : ''}">${value}</span>${full && full !== value ? html`<span class="bl fu">${full}</span>` : ''}${chev()}</span></button>${menu}</div>`;
/** 十格：科技、供电、物流站、传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂（顺序同旧版那排）。
 *  科技那格写哪一套（tuneName）；canAuto 能不能自动用低一级分拣器（早期科技才有），auto 开着没有；传送带菜单最下面「禁用自动集装机」「禁用叠带」打勾就是 piler '0'、fold '0'，本来就不放、不叠的排法灰掉（pilesOf、foldsOf）；
 *  uses 这条线要哪几种机器（usedKinds）：用不到的那格收起来，别的变宽（用户 12/25），null 是还不知道，全列 */
export function techStrip(st, { canAuto = false, auto = false, uses = null } = {}) {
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
    const cur = g.k === 'spray' ? level : String(st[g.k] ?? '');
    const now = g.items.find(([v]) => v === cur) ?? g.items[0];
    const hide = g.hide ?? [];
    const rows = g.items.filter(([v]) => !hide.includes(v)).map(([v, t, note, , ic]) => ({ k: g.k, v, t, note, icon: ic ?? t, on: v === cur, sub: subOf[g.k]?.(v) ?? '' }));
    if (g.k === 'sorter') rows.push({ sep: true }, { k: 'auto', box: true, t: '自动使用低一级分拣器', on: canAuto && auto, off: !canAuto });
    if (g.k === 'belt') rows.push({ sep: true }, { k: 'piler', box: true, t: '禁用自动集装机', on: pilesOf(st) && st.piler === '0', off: !pilesOf(st) }, { k: 'fold', box: true, t: '禁用叠带', on: foldsOf(st) && st.fold === '0', off: !foldsOf(st) });
    const more = { station: () => (cur || towerBelts) && PILE.find(([v]) => v === String(st.pile))?.[2], lab: () => LABS.find(([v]) => v === String(st.labstack))?.[2], spray: () => level !== '0' && WAYS.find(([w]) => w === way)?.[1] }[g.k]?.();
    cells.push(stripCell(g.k, g.label, now[3], stripMenu(rows), { ico: now[4] ?? now[1], full: now[1] === g.label ? '' : now[1], info: [now[2], more].filter(Boolean), off: !!uses && !!KIND_KEY[g.k] && !uses.includes(g.k) }));
  }
  return html`<div class="gn-strip" role="group" aria-label="科技和设备">${cells}</div>`;
}

/** 底栏读数（样图 v4：顶上那排读数挪到底栏，跟在标签后面，字号同底栏、淡一档）：cells [名字, 数, 单位, 点了做什么]。
 *  名字写短（预计功耗、用时、利用率），尺寸只写数；单位紧跟着数；「检查通过」连着写。点了做什么的是按钮（检查有要看的，跳到图下面那几句，工作用电开用电那栏） */
const READ_KEY = { 工厂满负荷: '预计功耗', 预计用时: '用时', 空间利用率: '利用率', 布局检查: '检查', 尺寸: '', 共几台: '建筑', 每份几台: '每份' };
export const readouts = (cells, lead = true) => cells.map(([k0, v, u = '', act = ''], i) => {
  const k = READ_KEY[k0] ?? k0;
  const body = html`<span class="bl">${k}${k && k !== '检查' ? ' ' : ''}<span class="nx-crv">${typeof v === 'number' ? num(v) : v}</span>${u ? html`<span class="nx-cru">${u}</span>` : ''}</span>`;
  const cls = `nx-cextra nx-cread${i || !lead ? '' : ' first'}`;
  return act ? html`<button class="${cls}" type="button" data-act="${act}" data-k="${k0}">${body}</button>` : html`<span class="${cls}" data-k="${k0}">${body}</span>`;
});

/** 要建的机器几台，写在底栏（用户 12/25「为什么不显示需要多少建筑（多少熔炉多少制造台）」「直接加在底栏就可以了」）：
 *  宽屏写名字，放不下时换成小图标（page.css 的 .gn-need）。list：引擎预告、画好后用电账里的 byFactory */
const SHORT = [[/熔炉$/, '熔炉'], [/^(重组式)?制造台/, '制造台'], [/化工厂$/, '化工厂'], [/研究站$/, '研究站'], [/精炼厂$/, '精炼厂'], [/对撞机$/, '对撞机']];
/** 这条线要哪几种能换型号的机器（KIND_KEY 的名字）：照引擎预告的台数，分馏塔、射线接收站这类阵列一种也没有；报错的不知道，回 null */
const KIND_NAME = { 熔炉: 'smelter', 制造台: 'assembler', 化工厂: 'chemical', 研究站: 'lab' };
export const usedKinds = (fc) => (fc?.byFactory?.length && !fc.error ? [...new Set(fc.byFactory.map(({ name }) => KIND_NAME[SHORT.find(([re]) => re.test(name))?.[1]]).filter(Boolean))] : null);
const needCell = (list) => html`<span class="nx-cextra nx-cread gn-need" data-k="要建">${list.map(({ name, count }) => html`<span class="gn-nq" title="${name}">${icon(name, 18)}<span class="bl gn-nq-t">${SHORT.find(([re]) => re.test(name))?.[1] ?? name}</span><span class="bl">${num(count)}</span></span>`)}</span>`;
/** 底栏写哪几种机器：生成前、生成中照引擎预告（报错、还没算好时不写；阵列只有一种，「分馏塔 9 座」那格已经写了），画好后照这张图的电账，要贴几份的写明是一份（一塔一物几座站叠成一张的写整张）。
 *  power 是要另写的那格功耗：生成中读数换成用时，没有功耗了；[名字, 瓦] */
export function barNeed({ look, tower = false, fc = null, res = null, running = false }) {
  if (look === 'open' || look === 'run') {
    if (!fc || fc.error || (fc.frac && !tower && !running)) return undefined;
    return { list: fc.byFactory ?? [], power: running ? ['工厂满负荷', fullPower(fc.power)] : null };
  }
  if (look !== 'done' || !res?.energy) return undefined;
  const sheets = Math.ceil((res.array?.plan?.copies ?? 1) / (res.array?.plan?.stack ?? 1));
  return { list: res.energy.byFactory ?? [], each: sheets > 1, sheets, power: running ? ['工作用电', fullPower(res.energy)] : null };
}
/** 读数加上要建的机器：接在「建筑」后面；没有「建筑」那格的（生成中、画好后）接在最后，先写一共几台。
 *  生成中每帧照顺序改前四个数（main.js 的 tick），所以后加的都排在它们后面 */
function barReads(reads, { list = [], each = false, sheets = 1, power = null } = {}) {
  const machines = [...list].filter((f) => f.count > 0).sort((a, b) => b.count - a.count);
  if (!machines.length) return readouts(reads);
  const own = reads[0]?.[0] === '建筑', i = own ? 1 : reads.length;
  const more = power?.[1] > 0 && !reads.some(([k]) => k === power[0]) ? [[power[0], say(power[1] / 1e6), 'MW']] : [];
  return html`${readouts([...reads.slice(0, i), ...(own || !each ? [] : [['贴几份', sheets, '份']]), ...(own ? [] : [[each ? '每份几台' : '共几台', machines.reduce((n, f) => n + f.count, 0), '台']])])}${needCell(machines)}${readouts([...reads.slice(i), ...more], false)}`;
}

/** 画布底栏：生成前是工序图（生成中多一个布局图）、读数和一句说明；画好后看哪一层、读数、缩放；报错时那句话（红字）
 *  （样图 v4：读数从顶上一排挪下来，「用电分布」「供电范围」两个开关去掉，用户 12/24） */
// 生成前画布里是工序图（用户 12/19 晚：外部供应直接摆在这里），右边写怎么改；生成中照旧能看目前最好的一张。
// graph：全球里单看一块（同 barPlanet 的），前面多一个「整颗星」回去，右边那句就写短的。
// moved：宽屏上放大、挪过工序图（graph-cam.js），出一个「全图」回到整张。hint：右边那句换成它：生成中后台在做哪一步（progress 的 stage，同旧版状态栏句首）、生成前预告里分拣器那句（同旧版预告下面那行小字）
export const barPlan = (active = 'plan', { layout = true, canPick = true, zoom = '', moved = false, reads = [], need, hint = '', graph = null } = {}) => canvasBar({
  tabs: graph ? [['planet', '整颗星', { act: 'g-whole' }], ['plan', '工序图', { off: graph.off }]] : layout ? [['plan', '工序图'], ['layout', '布局图']] : [['plan', '工序图']], active, tabAct: 'view', bare: true,
  extra: zoom && active === 'plan' ? [['ext-fit', '全图', zoom === 'fit'], ['ext-read', '看清', zoom === 'read']] : moved && active === 'plan' ? [['ext-fit', '全图']] : '',
  reads: barReads(reads, need),
  note: hint || (active === 'layout' ? '还在搜，这是目前最好的一张'
    : !canPick ? '' : zoom === 'read' && !graph ? '滑动看图，点物品改外供' : zoom ? '点物品改外供' : '点击卡片改为外部供应'), noteKeep: !!hint, label: '看哪张图',
});
/** 画好后的底栏：总览、图上有的那几层（同预览器）、读数 */
// levels 是有带子的那几层的层高：叠带的图有半层（0、0.5、1），按钮的值是层高 + 1，写法同楼层图右边的 L1.5
const floorTabs = (levels) => [['all', '总览'], ...levels.map((z) => [String(z + 1), `L${z + 1}`])];
export const barDone = ({ levels = [0, 1, 2], floor = 'all', reads = [], need } = {}) => canvasBar({ tabs: floorTabs(levels), active: floor, reads: barReads(reads, need), copyImage: true });
/** 报错：读数那排没了，哪里不能用、为什么写在底栏（红字，原来在顶上一排）；有撞在一起的带子时后面跟一句红虚线 */
export const barError = (note = '红虚线：撞在一起的带子', { levels = [0, 1, 2], floor = 'all', title = '', text = '' } = {}) => canvasBar({ tabs: floorTabs(levels), active: floor,
  reads: title ? html`<p class="nx-cextra gn-cerr bl" role="alert"><b>${title}</b>${text ? html`<span>${text}</span>` : ''}</p>` : '', note });

/** 通知（样图 16）：不飘在图上，占一会儿底栏，说完自己走。ok 打勾、info 一个点、go 箭头（要你去点什么）、warn 红三角；要你动手的右边一个词 */
const NOTE_ICON = {
  ok: '<path d="M0 -5l4.5 5l8 -10"/>',
  info: '<circle cx="6" cy="-5" r="3.2"/>',
  go: '<path d="M0 -5h13m-5 -5l5 5l-5 5"/>',
  warn: '<path d="M0 1l7 -12l7 12z"/><path d="M7 -6v3.5m0 1.5v1"/>',
};
export const noticeBar = ({ kind = 'info', text, guide = false, act = '', word = '' }) => html`<div class="nx-cbar gn-nbar ${kind}" role="status"><svg class="gn-ni" width="16" height="15" viewBox="-1 -13 16 15" aria-hidden="true">${raw(NOTE_ICON[kind] ?? NOTE_ICON.info)}</svg><p class="gn-nt bl">${text}</p>${guide ? html`<button class="gn-na gn-import" type="button" data-act="import-guide"><span class="bl">怎么贴进游戏</span></button>` : ''}${act ? html`<button class="gn-na" type="button" data-act="${act}"><span class="bl">${word}</span></button>` : ''}</div>`;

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
  const mw = (w) => num(w / 1e6, w >= 1e7 ? 1 : 2);
  const extra = !idle && charge ? [{ name: '物流站充电', pic: station?.name ?? '星际物流运输站', n: energy?.stations ?? station?.n ?? 0, w: charge, unit: '座', out: true }] : [];
  const list = byType.filter((e) => (e[key] ?? 0) > 0).map((e) => ({ name: e.name, n: e.n, w: e[key], unit: '台' }));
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

/**
 * 画好后的右栏（同旧版 4.6 的「楼层与用电」，用户 12/25「右栏还是放楼层和用电，跟老版一样」）：上面两个页签，用电在前、默认打开；
 * 楼层：总览和有带子的每一层一张卡片（名字、几格、小图），点了看那层；用电：新版原来那块（powerPanel，用户 12/25「用电就用原来的」），不要标题那行。
 * cards [{ v（同底栏楼层按钮的值）, name, count, thumb（小图的 SVG，大图没有）}]；energy 是引擎回的，byType 是蓝图里数的各种设备用电
 */
export function rail({ tab = 'power', cards = [], floor = 'all', energy = null, byType = [], mode = 'work' } = {}) {
  const tabs = [...(energy ? [['power', '用电']] : []), ['floors', '楼层']]; // 用电在前、默认打开（用户 12/25）
  if (tab === 'power' && !energy) tab = 'floors';
  const head = html`<div class="gn-rtabs" role="tablist">${tabs.map(([k, t]) => html`<button class="gn-rtab${k === tab ? ' on' : ''}" type="button" role="tab" aria-selected="${String(k === tab)}" data-act="rail" data-v="${k}"><span class="bl">${t}</span></button>`)}</div>`;
  if (tab === 'power') return html`${head}<div class="nx-scroll gn-rpw" role="tabpanel" aria-label="用电">${powerPanel(energy, byType, { head: false, mode })}</div>`;
  return html`${head}<div class="nx-scroll gn-rbody" role="tabpanel" aria-label="选择预览楼层">${cards.map((c) => html`<button class="gn-rcard${c.v === floor ? ' on' : ''}" type="button" data-act="floor" data-v="${c.v}" aria-pressed="${String(c.v === floor)}" aria-label="${c.name}，${c.count} 个带格">
<span class="gn-rinfo"><b class="bl">${c.name}</b><span class="bl">${c.count ? `${num(c.count)} 格` : '空'}</span></span>${c.thumb ? html`<span class="gn-rthumb">${raw(c.thumb)}</span>` : ''}</button>`)}</div>`;
}


/**
 * 图的下面：图上的字母各是什么（用户 12/26：「每个字母代表哪个写在下方, 检查和接口去掉不用写了」），蓝图字符串（框里能全选，复制蓝图）；
 * 检查过了什么都不写，有问题、贴的时候非知道不可的才列（「要注意」，底栏的「N 处要看」跳到这里）。r 是 null 时是生成前，只有字符串那块；
 * r = { str, canCopy, debug, unlock, letters: letterRows 的结果, notes: [{ t, err }] }
 */
const debugBlock = (str) => html`<details class="gn-debug"><summary><strong>这张图不能建</strong><span>查看排查用的字符串</span><span>收起字符串</span></summary>
<textarea class="gn-res-bp" id="gn-bp" readonly spellcheck="false" aria-label="排查用的字符串">${str}</textarea>
<div class="gn-res-row"><button class="gn-res-copy" type="button" data-act="copy-debug">复制供排查</button><span class="gn-res-hint" id="gn-debug-msg" role="status">仅用于查错，请勿导入游戏</span></div></details>`;

const copyBlock = (r) => html`<div class="gn-res-p"><h2 class="gn-res-h"><label for="gn-bp">蓝图字符串</label>${r ? html`<span class="gn-res-m">${num(r.str.length)} 字符</span>` : ''}</h2>
<textarea class="gn-res-bp" id="gn-bp" readonly spellcheck="false" placeholder="生成后出现在这里">${r?.str ?? ''}</textarea>
<div class="gn-res-row">${r?.unlock ? html`<strong>${r.unlock}</strong>` : ''}<button class="gn-res-copy" type="button" data-act="copy"${r && r.canCopy !== false ? '' : html` disabled`}>复制蓝图</button>${r && r.canCopy !== false ? html`<span class="gn-res-hint">复制不了时，点进框里全选</span>` : ''}</div></div>`;

/** 图上的字母：groups 是图上的几组工厂 [{ letter, product, factoryId, count, levels }]。字母按产物定，同一样东西两种工厂做的并成一行；大写在前、小写（熔炉）在后 */
export function letterRows(groups, nameOf) {
  const by = new Map();
  for (const g of groups ?? []) {
    if (!g.product || g.letter === '?') continue;
    const row = by.get(g.letter) ?? by.set(g.letter, { letter: g.letter, name: nameOf(g.product), makers: [] }).get(g.letter);
    row.makers.push({ name: nameOf(g.factoryId), n: g.count, levels: g.levels ?? 1 });
  }
  const small = (r) => r.letter !== r.letter.toUpperCase();
  return [...by.values()].sort((a, b) => small(a) - small(b) || (a.letter < b.letter ? -1 : 1));
}
const lettersBlock = (rows) => html`<div class="gn-res-p"><h2 class="gn-res-h">图上的字母</h2><ul class="gn-abc">${rows.map((r) => html`<li><b class="bl">${r.letter}</b>${icon({ name: r.name })}<span class="gn-abc-n bl" title="${r.name}">${r.name}</span>${r.makers.map((m) => html`<span class="gn-abc-m"><span class="bl">${m.name}</span><span class="num bl">×${num(m.n)}</span>${m.levels > 1 ? html`<span class="bl">叠 ${m.levels} 层</span>` : ''}</span>`)}</li>`)}</ul></div>`;
const notesBlock = (notes) => html`<div class="gn-res-p" id="gn-check"><h2 class="gn-res-h">要注意</h2><ul class="gn-res-l">${notes.map((n) => html`<li class="${n.err ? 'err' : ''}">${n.t}</li>`)}</ul></div>`;
export const resultBlocks = (r) => html`${r?.notes?.length ? notesBlock(r.notes) : ''}${r?.letters?.length ? lettersBlock(r.letters) : ''}${r?.debug ? debugBlock(r.str) : copyBlock(r)}`;
