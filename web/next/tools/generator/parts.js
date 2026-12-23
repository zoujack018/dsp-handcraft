// 生成器页面上的几块（纯函数）：数从引擎来（预告 forecast、排好的结果 result、画好的图 drawResult），样子照样图：
// 开场 1-生成器-开场、几样一起做 1b、生成中 13、画好 2、报错 14（out/redesign-1217/）。栏宽、目标块、右栏的行和计算器一样
//（左右 288、列表图标 24、一行 36，用户 12/17 定的，见 docs/decisions.md）
import { html, raw } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { cross, chev } from '../../ui/glyphs.js';
import { targetBlock, optRow, pickRow, stats, hotButton, rowList, doneBlock, pasteArea, progressBlock } from '../../ui/panel.js';
import { canvasBar } from '../../ui/canvas.js';
import { num } from '../../lib/format.js';
import { consumeMode, launchMode, LAUNCH_UNIT, fuelOf, luminoOn, windOn, useTarget, GRID_OK } from './consume.js';

/** 网站现在的规矩：1000 台以上的线，点「生成蓝图」先问要不要改用一塔一物（web/src/limits.js 的 ROUTE_MACHINES） */
export const BIG = 1000;
const say = (n) => num(n >= 100 ? Math.round(n) : n, 1);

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

/** 底栏和大数字读同一个数。满载填错了也照写，别把 1.5 座改成 2 座。 */
function goalAmount(st, t) {
  const consume = consumeMode(st), tower = st.layout === 'tower' && !consume, full = tower && st.full === '1';
  const key = full ? 'stations' : tower ? 'belts' : 'rate';
  const unit = launchMode(st, t) ? LAUNCH_UNIT[t.id] : full ? '座物流站' : tower ? '条带子' : '个 / 分钟';
  const short = full ? '座' : tower ? '带' : consume ? unit : '';
  return { key, rate: Number(t[key] ?? 1), unit, short, consume };
}
export function phoneGoal(st, nameOf) {
  const t = st.targets[st.sel] ?? st.targets[0];
  if (!t) return EMPTY;
  const { rate, short } = goalAmount(st, t);
  return html`<span>${nameOf(t.id)}</span> ${num(rate, 4)}${short ? ' ' + short : ''}`;
}

/** 左上角：一样东西时是计算器那种目标块（大数字能直接改）；两样起换成格子（田字），大数字只有一个，改的是选中的那样 */
export function goalBlock(st, nameOf) {
  const t = st.targets[st.sel] ?? st.targets[0];
  if (!t) return targetBlock({ name: null, empty: html`<button type="button" data-act="pick">${EMPTY}</button>` });
  const { key, rate, unit, consume } = goalAmount(st, t), name = nameOf(t.id);
  if (st.targets.length < 2) return targetBlock({ name, rate, unit, editable: true, add: consume ? '' : '＋ 添加目标' });
  // 几样一起做：每格右上角小字写这一样的产量（独立评审：不用一个个点开看）
  const amount = (g) => Number(Number(g[key] ?? 1).toFixed(3));
  return targetBlock({ name, rate, unit, editable: true, goals: st.targets.map((g, i) => ({ name: nameOf(g.id), on: i === st.sel, rate: amount(g) })), remove: '去掉这样' });
}
/** 左栏填数的一行（光能、风能利用率，几排 × 几列）：标签左边，框右边带单位，下面一行小字 */
const numRow = ({ label, inputs, note = '' }) => html`<div class="nx-opt gn-numopt"><span class="nx-opt-k bl">${label}</span><span class="gn-nums">${inputs.map((x, i) => html`${i ? html`<span class="gn-nx">×</span>` : ''}<input class="gn-num" type="number" inputmode="numeric" min="${x.min ?? 1}" ${x.max ? html`max="${x.max}"` : ''} step="1" data-k="${x.k}" value="${x.value ?? ''}" placeholder="${x.ph ?? ''}" aria-label="${x.aria ?? label}">${x.unit ? html`<span class="gn-nu">${x.unit}</span>` : ''}`)}</span></div>${note ? html`<p class="nx-opt-n bl">${note}</p>` : ''}`;
/** 消耗页阵列才有的几行（同旧版）：燃料 / 弹药、光能利用率、风能利用率、几排 × 几列（下面写这张阵列有多大用） */
function consumeRows(st, fc) {
  const out = [];
  const fuel = fuelOf(st);
  // 燃料、弹药名字长、种数多（火电五种），一行放不下：写现在选的，点了出菜单（同「外部供应」那行）
  if (fuel) out.push(pickRow({ label: fuel.label, value: fuel.options.find(([r]) => Number(r) === Number(st.recipes[fuel.t.id]))?.[1] ?? fuel.options[0][1], act: 'fuel' }));
  if (luminoOn(st)) out.push(numRow({ label: '光能利用率', inputs: [{ k: 'lumino', value: Math.round(st.lumino * 100), min: 10, max: 500, unit: '%' }], note: '太阳能环一排的出力跟着乘，星图里行星信息上写的光能利用率' }));
  if (windOn(st)) out.push(numRow({ label: '风能利用率', inputs: [{ k: 'wind', value: st.wind, min: 1, max: 1000, unit: '%' }], note: '风电阵列每台 300 kW 跟着乘，星图里行星信息上写的风能利用率' }));
  const t = useTarget(st);
  if (t && GRID_OK.has(t.id)) {
    const u = fc?.use, use = fc?.error ? fc.error : u ? `= ${u.label} ${num(u.total, 1)} ${u.unit}` : '';
    out.push(numRow({ label: '几排 × 几列', inputs: [{ k: 'grid-rows', value: t.rows ?? '', ph: '排', aria: '几排' }, { k: 'grid-cols', value: t.cols ?? '', ph: '列', aria: '几列' }], note: use || '填了就照这个排，目标框跟着变成这么多台' }));
  }
  return out;
}

/** 左栏的设置（照现在网站左栏那几项；长宽比有「不限」，那是网站的默认） */
export const OPTIONS = [
  { label: '排列方案', name: 'layout', help: 'layout', options: [['line', '直接生成'], ['flat', '无带生成'], ['tower', '一塔一物']] },
  { label: '满载模式', name: 'full', help: 'full', options: [['1', '开'], ['0', '关']], only: 'tower' },
  { label: '搜索力度', name: 'effort', options: [['normal', '标准'], ['fine', '美观']] },
  { label: '建设纬度', name: 'lat', help: 'lat', options: [['equator', '赤道'], ['high', '高纬度']] },
  { label: '分馏阵列排法', name: 'fracengine', options: [['template', '方案 1'], ['anneal', '方案 2']], only: 'frac' },
  { label: '全息信标', name: 'beacon', help: 'beacon', options: [['1', '开'], ['0', '关']] },
  { label: 'Rust 加速', name: 'rust', help: 'rust', options: [['1', '开'], ['0', '关']] },
  { label: '自备翘曲器', name: 'warper', options: [['1', '每站一格'], ['shared', '共享一格'], ['0', '不放']] }, // 往后挪两格（用户 12/19）
  { label: '蓝图长宽比', name: 'aspect', options: [['', '不限'], ['4', '4 : 1'], ['3', '3 : 1'], ['2', '2 : 1']] },
];
/** 左栏的设置；rust：{ note 这一项下面一行小字（加载中…、加载失败）, off 灰掉 } */
/** frac：「分馏阵列排法」只在目标是重氢、选了分馏塔阵列、不用地面回路时有（同旧版 toggleFracEngine），下面写方案 2 还没进游戏验过 */
/** 满载模式只在一塔一物时有；消耗页的阵列「排列方案」「搜索力度」灰掉（同旧版 applyLayout），上面加它自己那几行。fc 是预告（几排 × 几列下面写用途）。
 *  外部供应那行用户 12/19 晚去掉了（生成前直接在工序图上点），科技选项是第一行 */
export const optionRows = (st, { rust = {}, frac = false, fc = null, tech = '' } = {}) => {
  const consume = consumeMode(st);
  const shown = OPTIONS.filter((o) => !(o.name === 'rust' && rust.hide) && !(o.only === 'frac' && !frac) && !(o.only === 'tower' && (st.layout !== 'tower' || consume)));
  return html`<div class="nx-opts">${tech}${consume ? consumeRows(st, fc) : ''}${shown.map((o) => optRow({ ...o, value: o.name === 'rust' && rust.off ? '0' : st[o.name], ...(o.name === 'rust' ? { note: rust.note ?? '', off: !!rust.off } : {}), ...(o.only === 'frac' ? { note: '方案 2 还没进游戏验过' } : {}), ...(consume && (o.name === 'layout' || o.name === 'effort') ? { off: true } : {}) }))}</div>`;
};

/** 顶上一排：生成前是这条线有多大，生成中是用时和现在最好的，画好后是这张图的样子 */
// 最后一格原来是「要挖的矿」，用户 12/19 划掉，换成按钮副行里的「约几秒」（无带不估）
export function statsOpen(fc, sc, { flat = false } = {}) {
  if (!fc || fc.error || !sc) return stats([['建筑', '—'], ['线路', '—'], ['工厂满负荷', '—'], ['预计用时', '—']], { short: true });
  const secs = !flat && fc.seconds > 0 ? [say(Math.max(1, Math.ceil(fc.seconds))), '秒'] : ['—'];
  return stats([['建筑', say(fc.machines), '台'], ['线路', sc.lines.length, '条'], ['工厂满负荷', say((fc.power?.work ?? 0) / 1e6), 'MW'], ['预计用时', ...secs]], { short: true });
}
/** 消耗页的阵列（发电、发射、炮阵……）：几台、产出（发电多少 MW、每分钟弹射多少）或者用途、满负荷用电、要贴几份 */
export function statsConsume(fc, kind = '建筑', count = '台') {
  const out = fc.output ? [num(fc.output.total, 1), fc.output.unit] : fc.use ? [num(fc.use.total, 1), fc.use.unit] : ['—', ''];
  return stats([[kind, say(fc.machines), count], [fc.output ? '产出' : fc.use?.label ?? '产出', out[0], out[1]], ['工厂满负荷', say((fc.power?.work ?? 0) / 1e6), 'MW'], ['贴几份', say(fc.copies ?? 1), '份']], { short: true });
}
/** 分馏塔阵列（重氢选了分馏塔）：几座分馏塔、每分钟出多少重氢、满负荷用电、阵列几份（引擎预告的 frac） */
export const statsFrac = (fc) => stats([['分馏塔', say(fc.machines), '座'], ['每分钟', say(fc.output?.total ?? 0), '个'], ['工厂满负荷', say((fc.power?.work ?? 0) / 1e6), 'MW'], ['阵列', say(fc.copies ?? 1), '份']], { short: true });
/** 一塔一物：几台工厂、每分钟出多少、满负荷用电、几带（引擎预告的 tower） */
export function statsTower(fc, st) {
  if (!fc || fc.error) return statsOpen(null, null);
  const t = st.targets[st.sel] ?? st.targets[0];
  const last = st.full === '1' ? ['要几座', num(t?.stations ?? 1), '座'] : ['要几带', num(t?.belts ?? 1, 4), '条']; // 满载模式填的是几座，产量写在「每分钟」
  return stats([['建筑', say(fc.machines), '台'], ['每分钟', say(fc.tower?.rate ?? 0), '个'], ['工厂满负荷', say((fc.power?.work ?? 0) / 1e6), 'MW'], last], { short: true });
}
export const statsRun = ({ used, eta, best, space }) => stats([['已用', used, '秒'], ['预计', eta, eta === '—' ? '' : '秒'], ['现在最好', best || '—', best ? '格' : ''], ['空间利用率', space ?? '—', space != null ? '%' : '']], { short: true });
export function statsDone(res, size, unlock) {
  const issues = (res.check?.errors?.length ?? 0) + (res.penalties?.length ?? 0) + (res.validate?.errors?.length ?? 0);
  const flat = res.text != null && res.blueprint == null;
  const ok = res.feasible !== false && res.check?.ok !== false;
  const last = ok && res.flow?.ok === false ? ['检查', '产量不够', '', 'to-check'] // 出图后试跑产不够
    : flat ? ['建造步骤', '看图解', '', 'howto']
    : ok && unlock ? ['布局检查', html`通过<small class="gn-conditions">看条件</small>`, '', 'to-check']
    : ['检查', ok ? '通过' : `${issues || ''} 处要看`, '', 'to-check'];
  const space = res.metrics?.space?.space;
  return stats([['尺寸', `${size[0]}×${size[1]}`, '格'], ['空间利用率', space != null ? Math.round(space * 100) : '—', space != null ? '%' : ''], ['工作用电', say((res.energy?.work ?? 0) / 1e6), 'MW'], last], { short: true });
}
/** 报错时顶上一排换成一句话：哪里不能用、为什么 */
export const errorHead = (title, text) => html`<div class="gn-err" role="alert"><svg class="gn-err-i" width="30" height="26" viewBox="0 0 30 26" aria-hidden="true"><path d="M1 25L15 1L29 25Z"/><path d="M15 9v8m0 3v1.6"/></svg><p class="gn-err-t bl">${title}</p><p class="gn-err-s bl">${text}</p></div>`;

/** 左下角：生成前「生成蓝图」（太大时灰掉，点了先问）；生成中进度；画好后和报错后「重新生成」 */
/** 这份预告算不算太大（同旧版 tooBig）：只管直接生成（无带、一塔一物、消耗页的阵列不用搜），分馏塔阵列不算 */
export const tooBig = (fc, direct = true) => direct && !!fc && !fc.error && !fc.frac && fc.machines >= BIG;
export const EMPTY = '先选目标产物';
export const PREPARE = '正在准备工序图…';
export const LOAD_ERROR = '工序图没载入';
export const graphRetry = () => html`${LOAD_ERROR} → <button class="gn-retry" type="button" data-act="retry-engine">重试</button>`;
export const WAIT = '下载完自动开始';
export const RECALC = '正在重算…';
/** 点过才写正在重算；下载时另有提示。 */
export function goOpen(fc, { direct = true, empty = false, failure = false, queued = false, pending = false } = {}) {
  if (empty) return hotButton({ title: EMPTY, act: 'pick', low: true });
  if (failure) return hotButton({ title: '重试', sub: LOAD_ERROR, act: 'retry-engine', low: true });
  if (pending) return hotButton({ title: '生成蓝图', sub: queued ? RECALC : '', act: 'generate', low: true });
  // 下载时点了就记住。页面脚本还没到时，index.html 那段把副行换成 note。
  if (!fc) return hotButton({ title: '生成蓝图', sub: queued ? WAIT : PREPARE, note: WAIT, act: 'generate', low: true });
  if (fc.error) return hotButton({ title: '生成蓝图', sub: '先改好设置', act: 'generate', low: true, big: true });
  // 几台、约几秒都在顶上一排了（用户 12/19），副行只留太大时那句
  const big = tooBig(fc, direct);
  return hotButton({ title: '生成蓝图', sub: big ? `${say(fc.machines)} 台建筑，排起来会很慢` : '', act: big ? 'too-big' : 'generate', low: true, big });
}
export const runWords = (improve) => improve
  ? { label: '还在优化', hint: '停下会保留最好的图' }
  : { label: '还在排', hint: '停下会取消这次生成' };
export const goRun = (pct, improve = false) => progressBlock({ pct, ...(pct == null ? runWords(improve) : { label: improve ? '继续优化' : '生成蓝图' }) });
/** 画好后：有带的直接生成、设置没改过时大字是「继续优化」（接着这张搜），右边小字「重新生成」（同旧版）；别的大字「重新生成」 */
export const goDone = (secs, { improve = false } = {}) => (improve
  ? doneBlock({ title: '继续优化', sub: `已完成，用时 ${secs} 秒`, act: 'improve', side: '重新生成' })
  : doneBlock({ title: '重新生成', sub: `已完成，用时 ${secs} 秒`, act: 'regen' }));
export const goError = () => pasteArea({ title: '重新生成', sub: '照现在的设置，换个样子', act: 'regen' });

/** 顶上一排最右那格（用户 12/19 晚：复制蓝图放回右上角，顶上凑五格）：画好后橙色「复制蓝图」；
 *  别的时候灰着，副行写什么时候能复制（橙色每页只给下一步那一个） */
export const copyOff = (sub) => hotButton({ title: '复制蓝图', sub, act: 'copy', glyph: 'copy', disabled: true });
export const hotCopy = (chars, copied = false, unlock = '') => hotButton({ title: copied ? '已复制' : '复制蓝图', sub: copied ? '进游戏按 O，贴进蓝图库' : unlock || `${num(chars)} 字符`, act: 'copy', glyph: 'copy' });
export const hotRetry = (effort) => (effort === 'fine' ? hotButton({ title: '再排一次', sub: '换个排法，或者改小一点', act: 'regen' }) : hotButton({ title: '调到美观，再排一次', sub: '多搜一会儿，换个排法', act: 'retry' }));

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
  rows.push([{ name: l ? SPRAY_NAME[l] : '增产剂', atlas: l ? SPRAY_ATLAS[l] : '增产剂Mk.Ⅲ', key: 'spray' }, l ? SPRAY_WAY[mode] ?? '增产' : '不喷']);
  return rowList(rows, { pick: (r) => !!r.key, act: 'tech' });
}
export const techNote = () => html`<p class="gn-note bl">— 排好后才知道要几个</p>`;
/** 科技选项收在左栏外部供应下面（用户 12/19：右栏整栏去掉，科技选项「收起放这里」）：一行，点了展开；里面先是一键换整套，再是每样设备（排好后写几个）。
 *  preset：现在正好是哪一套（低科技、高科技……），都不是就空着 */
export const techFold = ({ open = false, preset = '', list = '', note = false }) => html`<div class="gn-fold${open ? ' open' : ''}"><button class="nx-opt nx-optpick" type="button" data-act="techfold" aria-expanded="${open ? 'true' : 'false'}"><span class="nx-opt-k bl">科技选项</span><span class="nx-opt-v bl">${open ? '收起' : preset}</span>${chev()}</button>${open ? html`<div class="gn-foldbox">${pickRow({ label: '一键换整套', value: preset || '选一套', act: 'tune' })}${list}${note ? techNote() : ''}</div>` : ''}</div>`;

/** 画布底栏：生成前是工序图（生成中多一个布局图）和一句说明；画好后看哪一层、用电、供电范围、缩放；报错时说明红虚线 */
// 生成前画布里是工序图（用户 12/19 晚：外部供应直接摆在这里），右边写怎么改；生成中照旧能看目前最好的一张
export const barPlan = (active = 'plan', { layout = true, canPick = true, zoom = '' } = {}) => canvasBar({
  tabs: layout ? [['plan', '工序图'], ['layout', '布局图']] : [['plan', '工序图']], active, tabAct: 'view', bare: true,
  extra: zoom && active === 'plan' ? [['ext-fit', '全图', zoom === 'fit'], ['ext-read', '看清', zoom === 'read']] : '',
  note: active === 'layout' ? '还在搜，这是目前最好的一张'
    : !canPick ? '' : zoom === 'read' ? '滑动看图，点物品改外供' : zoom ? '点物品改外供' : '点一样东西，改成从外面送来（虚线框）', label: '看哪张图',
});
/** 画好后的底栏：总览、图上有的那几层（同预览器）；用电分布、供电范围是开关 */
const floorTabs = (levels) => [['all', '总览'], ...Array.from({ length: levels }, (_, i) => [String(i + 1), `L${i + 1}`])];
export const barDone = ({ levels = 3, floor = 'all', power = false, cover = false } = {}) => canvasBar({ tabs: floorTabs(levels), active: floor, extra: [['power', '用电分布', power], ['cover', '供电范围', cover]], copyImage: true });
export const barError = (note = '红虚线：撞在一起的带子', { levels = 3, floor = 'all' } = {}) => canvasBar({ tabs: floorTabs(levels), active: floor, note });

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
 * 发多少才够（三种发电站各要几台，选一种）；物流站充电另算。energy 是引擎回的（work、idle、gens、stationCharge），byType 是蓝图里数的
 */
export function powerPanel(energy, byType = []) {
  const mw = (w) => num(w / 1e6, w >= 1e7 ? 1 : 2);
  const top = byType.slice(0, 5), max = Math.max(1, ...top.map((e) => e.watts));
  const charge = energy?.stationCharge > 0 ? `物流站充电另算：最多 ${num(energy.stationCharge / 1e6, 1)} MW，电存满后就很少。` : '';
  return html`<section class="gn-pw">
<header class="gn-pw-h"><h2 class="gn-pw-t bl">用电</h2><span class="gn-pw-s bl">全开着</span><button class="gn-pw-x" type="button" data-act="power" aria-label="收起">${cross()}</button></header>
<div class="gn-pw-big"><span class="gn-pw-v num bl">${num((energy?.work ?? 0) / 1e6, 1)}<span class="nx-unit">MW</span></span><span class="gn-pw-idle"><span class="gn-pw-k bl">待机</span><span class="gn-pw-iv num bl">${num((energy?.idle ?? 0) / 1e6, 1)}</span></span></div>
<h3 class="gn-pw-sec bl">谁在用</h3>
<ul class="gn-pw-rows">${top.map((e) => html`<li class="gn-pw-row">${icon({ name: e.name })}<span class="gn-pw-n bl">${e.name}</span><span class="gn-pw-r num bl">${mw(e.watts)}</span><span class="gn-pw-dim" style="--w:${+(e.watts / max).toFixed(4)}"><i></i><span class="bl">${num(e.n)} 台</span></span></li>`)}</ul>
<h3 class="gn-pw-sec bl">发多少才够，选一种</h3>
<ul class="gn-pw-rows">${(energy?.gens ?? []).map((g) => html`<li class="gn-pw-row gen">${icon({ name: g.name })}<span class="gn-pw-n bl">${g.name}</span><span class="gn-pw-r num bl">${num(g.n, 1)}</span></li>`)}</ul>
${charge ? html`<p class="gn-pw-f bl">${charge}</p>` : ''}
</section>`;
}


/**
 * 往下翻的头三块：蓝图字符串（框里能全选，复制蓝图）、接口、检查。r 是 null 时是生成前（写「生成后…」）；
 * r = { str, canCopy, debug, unlock, ports: [一句] 或 [每座站的接口和库存], notes: [{ t, err, ok }] | null（无带蓝图不列检查） }
 */
const debugBlock = (str) => html`<details class="gn-debug"><summary><strong>这张图不能建</strong><span>查看排查用的字符串</span><span>收起字符串</span></summary>
<textarea class="gn-res-bp" id="gn-bp" readonly spellcheck="false" aria-label="排查用的字符串">${str}</textarea>
<div class="gn-res-row"><button class="gn-res-copy" type="button" data-act="copy-debug">复制供排查</button><span class="gn-res-hint" id="gn-debug-msg" role="status">仅用于查错，请勿导入游戏</span></div></details>`;

const copyBlock = (r) => html`<div class="gn-res-p"><h2 class="gn-res-h"><label for="gn-bp">蓝图字符串</label>${r ? html`<span class="gn-res-m">${num(r.str.length)} 字符</span>` : ''}</h2>
<textarea class="gn-res-bp" id="gn-bp" readonly spellcheck="false" placeholder="生成后出现在这里">${r?.str ?? ''}</textarea>
<div class="gn-res-row">${r?.unlock ? html`<strong>${r.unlock}</strong>` : ''}<button class="gn-res-copy" type="button" data-act="copy"${r && r.canCopy !== false ? '' : html` disabled`}>复制蓝图</button>${r && r.canCopy !== false ? html`<span class="gn-res-hint">复制不了时，点进框里全选</span>` : ''}</div></div>`;

const itemCell = (name) => html`<span class="gn-item">${name ? icon({ name: name.replace(/（副产）$/, '') }) : ''}${name}</span>`;
function stationTables({ station, x, y, common, stock, ports }) {
  const caps = common == null && stock.some((s) => s.max != null);
  return html`<section class="gn-station">
<header><h3>物流站 ${station}</h3>${x != null && y != null ? html`<span>中心第 ${x} 列，第 ${y} 行</span>` : ''}
${common != null ? html`<span class="gn-limit">每种上限 ${num(common)}</span>` : ''}</header>
<div class="gn-tables">
<table aria-label="物流站 ${station} 的接口"><thead><tr><th scope="col">站口</th><th scope="col">方向</th><th scope="col">物品</th></tr></thead>
<tbody>${ports.map((p) => html`<tr><td>${p.slot != null ? `${p.slot} 号口` : ''}</td><td>${p.dir === 'out' ? '出' : p.dir === 'in' ? '进' : ''}</td><td>${itemCell(p.item)}</td></tr>`)}</tbody></table>
<table aria-label="物流站 ${station} 的库存"><thead><tr><th scope="col">库存</th><th scope="col">设置</th>${caps ? html`<th scope="col">上限</th>` : ''}</tr></thead>
<tbody>${stock.map((s) => html`<tr><td>${itemCell(s.item)}</td><td>${s.role}</td>${caps ? html`<td>${s.max != null ? num(s.max) : ''}</td>` : ''}</tr>`)}</tbody></table>
</div></section>`;
}
export const resultBlocks = (r) => html`${r?.debug ? debugBlock(r.str) : copyBlock(r)}
<div class="gn-res-p"><h2 class="gn-res-h">接口</h2>${r?.ports[0]?.station ? r.ports.map(stationTables) : html`<ul class="gn-res-l">${r ? r.ports.map((t) => html`<li>${t}</li>`) : html`<li class="wait">生成后列在这里</li>`}</ul>`}</div>
${r && r.notes === null ? '' : html`<div class="gn-res-p" id="gn-check"><h2 class="gn-res-h">检查</h2><ul class="gn-res-l">${r ? r.notes.map((n) => html`<li class="${n.err ? 'err' : n.ok ? 'ok' : ''}">${n.t}</li>`) : html`<li class="wait">生成后列在这里</li>`}</ul></div>`}`;
