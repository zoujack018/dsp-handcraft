// 蓝图预览器的页面逻辑：玩家贴一段蓝图字符串，解开（src/vendor/codec/parser.js）、画出来（beltless.js 的预览器画法），
// 左栏写这张图的名字、大小、用电、产出和原料、要备的建筑（src/view/summary.js）；图纸上面那排下拉换熔炉、制造台、传送带的等级
// （src/codec/retier.js，只改建筑编号和模型号），复制的是换过的。全在这个页面里算，蓝图不发到哪里（只在点「分享」时记一条，telemetry.js）。
import { SPRITE, glyphSvg, glyphOf } from './glyphs.js';
import { beltlessSvg } from './beltless.js';
import { BIG_SHEET, bigSheet, mountSheet } from './big-sheet.js';
import { createViewer } from './viewer.js';
import { initHead } from './head.js';
import { imageAllowed, wireLinkShare, wireImageMenu, wireImageButtons } from './share-image.js';
import { fromStr } from '../../src/vendor/codec/parser.js';
import { retierBlueprint, tierCounts, pileCounts, sprayCounts, stationBlocks, TIERS } from '../../src/codec/retier.js';
import { initBarScroll, TUNE_ICON } from './bar-scroll.js';
import { summarize } from '../../src/view/summary.js';
import { areaShifts } from '../../src/view/areas.js';
import { lenientCheck } from '../../src/view/lenient.js';
import { BEACON_ID } from '../../src/codec/beacon.js';
import { stationPanel, fillSliders, wireStationPanel } from './station-panel.js';
import { stationSettings } from '../../src/rules/station.js';
import { ITEMS, SPRAY_LEVELS, recipe as recipeOf } from '../../src/gamedata.js';
import { fmtWatts } from '../../src/metrics/energy.js';
import vanilla from '../../data/Vanilla.json' with { type: 'json' };
import { version } from '../../package.json';
import { tracker, catchErrors, trackOpen, OLD_UI } from './telemetry.js';

catchErrors('view', version, OLD_UI); // 页面脚本出错也报（jserror）

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (n) => (Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n).toLocaleString('zh-CN') : n < 10 ? n.toFixed(2).replace(/0$/, '') : n.toFixed(1));
const FINE = '#a9c4e0';

document.body.insertAdjacentHTML('afterbegin', SPRITE);

// ---------- 物品图标：页面旁边有 icons/ 就用游戏图标，没有用线条图形（同生成器的 pic、drawIcon） ----------
const ICONS = `${window.dsphcRoot || ''}icons/`;
const ICON_NAME = new Map(vanilla.items.map((x) => [x.ID, x.IconName]));
let iconMode = false;
const itemOf = (id) => {
  const it = ITEMS.get(Number(id));
  return { id: Number(id), name: it?.name ?? (Number(id) === BEACON_ID ? '全息信标' : `未知 ${id}`), type: it?.type ?? 0, icon: ICON_NAME.get(Number(id)) ?? '' };
};
function pic(id) {
  const it = itemOf(id);
  return iconMode && it.icon ? `<img class="gl pic" src="${ICONS}${esc(it.icon)}.png" alt="" onerror="this.remove()">${glyphSvg(it)}` : glyphSvg(it);
}
/** 图纸上进出口旁边的物品图标：以 (0, 0) 为中心、0.8 格见方 */
function drawIcon(id) {
  const it = itemOf(id);
  if (!it.id) return null;
  if (iconMode && it.icon) return `<image href="${esc(ICONS + it.icon)}.png" x="-0.4" y="-0.4" width="0.8" height="0.8"/>`;
  const g = glyphOf(it);
  return `<svg x="-0.4" y="-0.4" width="0.8" height="0.8" viewBox="0 0 24 24"><use href="#g-${g.id}" style="--fill:${g.fill}" stroke="${FINE}" stroke-width="1.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// ---------- 能换等级的几类（顺序、按钮上写的、下拉里每档右边的小字同生成器顶上那排；供电设施大小不一样，换不了） ----------
const FAMILY = {
  station: { name: '物流站', label: { 2103: '行星内物流站', 2104: '星际物流站' }, note: { 2103: '4 格', 2104: '5 格' } },
  belt: { name: '传送带', label: { 2001: '普通传送带', 2002: '高速传送带', 2003: '极速传送带' }, note: { 2001: '360/分', 2002: '720/分', 2003: '1800/分' } },
  sorter: { name: '分拣器', label: { 2011: '普通分拣器', 2012: '高速分拣器', 2013: '极速分拣器', 2014: '集装分拣器' }, note: { 2011: '90/分', 2012: '180/分', 2013: '360/分', 2014: '600/分' } },
  smelter: { name: '熔炉', label: { 2302: '电弧熔炉', 2315: '位面熔炉', 2319: '负熵熔炉' }, note: { 2302: '速度 ×1', 2315: '速度 ×2', 2319: '速度 ×3' } },
  assembler: { name: '制造台', label: { 2303: 'Mk.I 制造台', 2304: 'Mk.II 制造台', 2305: 'Mk.III 制造台', 2318: '重组式制造台' }, note: { 2303: '速度 ×0.75', 2304: '速度 ×1', 2305: '速度 ×1.5', 2318: '速度 ×3' } },
  chemical: { name: '化工厂', label: { 2309: '化工厂', 2317: '量子化工厂' }, note: { 2309: '速度 ×1', 2317: '速度 ×2' } },
  lab: { name: '研究站', label: { 2901: '矩阵研究站', 2902: '自演化研究站' }, note: { 2901: '速度 ×1', 2902: '速度 ×3' } },
};
const SPRAY_TEXT = (x) => (x ? `Mk.${'I'.repeat(x.level)} ${x.mode === 'speed' ? '加速' : '增产'}` : '');
const SPRAY_NOTE = { extra: ['', '多 12.5%', '多 20%', '多 25%'], speed: ['', '快 25%', '快 50%', '快 100%'] };

// ---------- 状态 ----------
const state = {
  text: '', // 贴进来的原样
  pick: {}, // { 类: 换成的物品编号, pile: 出货叠几层, spray: { level, mode }, stations: { 第几座: { storage, set } } }，没有的是原样
  tune: null, // 「科技」最近点的那档（下拉里只勾它）；之后自己换过哪一项、撤销、换了蓝图就清掉，不打勾
  counts: {}, // 原样每类各档几座（tierCounts）
  piles: {}, // 原样物流站出货叠几层各几座（pileCounts）
  sprays: null, // 原样的增产剂（sprayCounts，没有喷涂机是 null）
  blocks: {}, // 物流站换不了的原因（stationBlocks）
  stations: [], // 原样各座物流站的参数
  cur: '', // 换过等级的蓝图字符串（没换就是原样）
  look: null, // 画图、点开小窗要的建筑表
  sum: null, // summarize
  drawn: null, // beltlessSvg 的结果
  level: 'all',
  tab: 'floors',
  machine: null, // 点开的建筑编号
  station: null, // 点开的第几座站
};

const isStation = (b) => b.itemId === 2103 || b.itemId === 2104;

/** 解开的蓝图 → 画图要的建筑表（同 worker/describe.js 的 inspectBlueprint；跨纬度的蓝图各区照 areaShifts 摆） */
function lookOf(bp) {
  const shift = areaShifts(bp.areas); // 跨纬度的蓝图：各区挪到一张图上（全球蓝图居中摞，src/view/areas.js）
  const productOf = (id) => {
    if (!(id > 0)) return 0;
    try {
      const outs = recipeOf(id).outputs;
      return outs.reduce((a, x) => (x.count > a.count ? x : a), outs[0]).id;
    } catch {
      return 0;
    }
  };
  return bp.buildings.map((b) => ({
    index: b.index,
    itemId: b.itemId,
    at: b.localOffset.map((o) => [o.x + (shift[b.areaIndex ?? 0]?.[0] ?? 0), o.y + (shift[b.areaIndex ?? 0]?.[1] ?? 0), o.z]),
    yaw: b.yaw?.[0] ?? 0,
    out: b.outputObjIdx,
    in: b.inputObjIdx,
    product: productOf(b.recipeId),
    recipeId: b.recipeId,
    filter: b.filterId || 0,
    label: b.parameters?.iconId || 0,
    parameters: b.parameters,
  }));
}

// ---------- 看图工具 ----------
const viewer = createViewer({
  box: $('drawing'),
  enabled: () => !!state.drawn,
  onSelect: () => {},
  onFactory: () => {},
  onStation: (k) => openPopup(null, k),
  onMachine: (i) => openPopup(Number(i), null),
  onClear: () => openPopup(null, null),
  onZoom: (n) => ($('zoom-label').textContent = `${n}%`),
  zoomable: () => $('sheet').classList.contains('is-expanded'),
});
window.addEventListener('resize', () => viewer.refresh());
if (typeof ResizeObserver === 'function') new ResizeObserver(() => viewer.refresh()).observe($('drawing'));
document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => viewer.fit()));
$('zoom-in').addEventListener('click', () => viewer.zoomBy(1.25));
$('zoom-out').addEventListener('click', () => viewer.zoomBy(0.8));
function expandViewer(on) {
  $('sheet').classList.toggle('is-expanded', on);
  document.body.classList.toggle('viewer-expanded', on);
  $('expand-view').textContent = on ? '退出大图' : '大图';
  $('expand-view').setAttribute('aria-pressed', String(on));
  viewer.refresh();
}
$('expand-view').addEventListener('click', () => expandViewer(!$('sheet').classList.contains('is-expanded')));
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape') return;
    if ($('sheet').classList.contains('is-expanded')) {
      e.preventDefault();
      e.stopPropagation();
      expandViewer(false);
      $('expand-view').focus();
    } else openPopup(null, null);
  },
  true,
);

// ---------- 贴蓝图 ----------
const ERRORS = {
  'Invalid start': '这不是蓝图字符串。',
  'Checksum not found': '蓝图不完整，重新复制一次。',
  'Checksum mismatch': '蓝图不完整，重新复制一次。',
  'Header too short': '蓝图不完整，重新复制一次。',
};
function setStatus(msg, err = false) {
  $('status').textContent = msg;
  $('status').classList.toggle('err', err);
}
let pasteTimer = 0;
$('paste').addEventListener('input', () => {
  clearTimeout(pasteTimer);
  pasteTimer = setTimeout(() => load($('paste').value), 120);
});
$('clear').addEventListener('click', () => {
  $('paste').value = '';
  load('');
  $('paste').focus();
});
// ---------- 打开文件、拖进来：游戏存的蓝图文件（.txt，一行 BLUEPRINT: 开头）在浏览器里读出来，照贴进来一样载入；不传到哪里 ----------
const FILE_MAX = 32 * 1024 * 1024; // 再大的蓝图也到不了这么大
async function openFile(file) {
  if (!file) return;
  if (file.size > FILE_MAX) return setStatus('文件太大，读不了。', true);
  let text;
  try {
    text = (await file.text()).trim();
  } catch {
    return setStatus('读不了这个文件。', true);
  }
  if (!text.startsWith('BLUEPRINT:')) return setStatus(ERRORS['Invalid start'], true); // 不是蓝图（图片之类）：不往框里填乱码
  clearTimeout(pasteTimer);
  $('paste').value = text;
  load(text);
}
$('open-file').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => {
  openFile($('file').files[0]);
  $('file').value = ''; // 同一个文件再选一次也要读
});
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
let dropTimer = 0;
document.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  document.body.classList.add('dropping');
  clearTimeout(dropTimer);
  dropTimer = setTimeout(() => document.body.classList.remove('dropping'), 150);
});
document.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  clearTimeout(dropTimer);
  document.body.classList.remove('dropping');
  openFile(e.dataTransfer.files[0]); // 拖了好几个只要第一个
});
function load(raw) {
  const text = raw.trim();
  $('clear').hidden = !text;
  if (!text) {
    state.text = '';
    setStatus('');
    return showEmpty();
  }
  if (text === state.text) return;
  let bp;
  try {
    bp = fromStr(text);
  } catch (e) {
    state.text = '';
    setStatus(ERRORS[e.message] ?? '解不开这段蓝图，重新复制一次。', true);
    return showEmpty();
  }
  setStatus('');
  state.text = text;
  state.pick = {};
  state.tune = null;
  state.counts = tierCounts(bp.buildings);
  state.piles = pileCounts(bp.buildings);
  state.sprays = sprayCounts(bp.buildings);
  state.blocks = stationBlocks(bp.buildings);
  state.stations = bp.buildings.filter(isStation).map((b) => b.parameters ?? {});
  state.level = 'all';
  state.machine = null;
  state.station = null;
  render(bp, true);
}
function showEmpty() {
  state.drawn = null;
  state.look = null;
  viewer.reset();
  $('drawing').classList.remove('has-svg');
  $('drawing').innerHTML = '<div class="empty"><strong>把蓝图字符串贴到<span class="on-side">左边</span><span class="on-top">上面</span></strong><ol class="steps"><li>游戏里打开蓝图，复制蓝图字符串</li><li>贴进来就画出来</li><li>点机器、物流站看详情</li></ol></div>';
  for (const id of ['info-field', 'out-field', 'in-field', 'flow-note', 'list-field', 'changed', 'layer-rail', 'view-cards', 'sheet-stats', 'copy-top', 'tech-line', 'machine-info', 'image-tools']) $(id).hidden = true;
  $('stage').classList.add('bar-off');
  $('sheet-name').textContent = '蓝图平面图';
  $('floor-name').textContent = '—';
  $('floor-description').textContent = '等待贴入蓝图';
  $('floor-meta').textContent = '';
  $('sheet-tools').querySelectorAll('button').forEach((b) => (b.disabled = true));
}

// ---------- 画 ----------
/** 照现在选的重出蓝图字符串，左栏、小窗、画图要的都照它算 */
function recompute(bp0 = null) {
  state.cur = Object.keys(state.pick).length ? retierBlueprint(state.text, state.pick) : state.text;
  const bp = state.cur === state.text && bp0 ? bp0 : fromStr(state.cur);
  state.bp = bp;
  state.look = lookOf(bp);
  state.sum = summarize(bp.buildings);
  return bp;
}
/** 照现在选的等级重出、重画；first：刚贴进来的（图按全图适配），换等级时图上照原来的大小、位置 */
function render(bp0, first = false) {
  try {
    const bp = recompute(bp0);
    draw(first);
    fillSide(bp);
    fillBar();
    fillRail();
    renderPopup();
    checkLater();
  } catch (e) {
    // 中途出错（坏数据）：回到空白页、报读不了，同一段还能再贴
    console.error(e);
    clearTimeout(checkTimer);
    state.text = '';
    state.cur = '';
    setStatus('解不开这段蓝图，重新复制一次。', true);
    showEmpty();
  }
}
/** 「检查（宽松）」卡片：画完再查（大图要一秒多），查的是现在这张（换过等级的） */
let checkTimer = 0;
function checkLater() {
  clearTimeout(checkTimer);
  $('lenient').innerHTML = '<li>检查中…</li>';
  const text = state.cur;
  checkTimer = setTimeout(() => {
    if (text !== state.cur) return;
    let r;
    try {
      r = lenientCheck(text);
    } catch {
      $('lenient').innerHTML = '<li class="err">查不了这张</li>';
      return;
    }
    $('lenient').innerHTML = !r
      ? '<li>跨好几条纬度带的蓝图，不查。</li>'
      : r.map((x) => (x.count ? `<li class="err">${esc(x.bad)}：${x.count} 处<small>${esc(x.samples[0])}</small></li>` : `<li class="ok">${esc(x.name)}</li>`)).join('');
  }, 50);
}
/** 蓝图多大（格）：游戏里框选的大小（单区的蓝图）；跨纬度的、无带流那种写 1×1 的照画出来的范围 */
function sizeOf(bp, st) {
  const d = bp.dragBoxSize;
  return bp.areas.length === 1 && d.x > 1 && d.y > 1 ? [d.x, d.y] : [st.width, st.height];
}
function draw(first = false) {
  const keep = !!state.drawn && !first;
  const big = state.look.length >= BIG_SHEET; // 切块拼成的大图：样子同平常的图，整张看时笔画并在一起，放大才逐个画
  state.drawn = big ? bigSheet(state.look, drawIcon, { level: state.level }) : beltlessSvg(state.look, drawIcon, null, { viewer: true, level: state.level });
  const box = $('drawing');
  box.classList.add('has-svg');
  box.innerHTML = state.drawn.svg;
  const svg = box.querySelector('svg');
  state.sheet = big ? mountSheet(svg, state.drawn) : null;
  viewer.attach(svg, !keep, keep, state.sheet);
  $('sheet-tools').querySelectorAll('button').forEach((b) => (b.disabled = false));
  const st = state.drawn.stats;
  const [w, h] = sizeOf(state.bp, st);
  $('sheet-stats').hidden = false;
  // 没有工厂的（全球射线接收站、发电阵列）写建筑总数，不写「工厂 0」
  const count = st.factories ? `<span>工厂<b>${st.factories}</b></span>` : `<span>建筑<b>${state.bp.buildings.length}</b></span>`;
  $('sheet-stats').innerHTML = `<span><b>${w}×${h}</b>格</span>${count}<span>分拣器<b>${st.sorters}</b></span><span>传送带<b>${st.belts}</b></span>`;
  const all = state.level === 'all';
  // 图下面的「图例」卡片：在看哪层、线的意思、大小，工厂字母（同无带蓝图）
  $('view-cards').hidden = false;
  $('floor-name').textContent = all ? '看的：总览' : `看的：L${state.level + 1}（${state.level === 0 ? '地面' : '高架'}）`;
  $('floor-description').textContent = all ? '实线地面，虚线高架' : '虚线是别的层';
  $('floor-meta').textContent = `大小：${w} × ${h} 格`;
  $('copy-top').hidden = false;
  syncImageTools();
  $('factory-legend').innerHTML = state.drawn.groups.map((g) => `<span><b>${esc(g.letter)}</b>${esc(itemOf(g.product).name)} <small>×${g.count}${g.levels > 1 ? ` 叠×${g.levels} 层` : ''}</small></span>`).join('');
}

/** 图纸栏的名字：蓝图自己起了名字的用它，游戏默认的「新蓝图」、没起名的写它做什么 */
function titleOf(bp) {
  const name = bp.header.shortDesc?.trim();
  if (name && name !== '新蓝图') return name;
  const main = state.sum.flow.outputs[0];
  return main ? `${main.name} ${fmt(main.rate)}/分` : '蓝图平面图';
}
const row = (id, name, value, unit = '') => `<li>${pic(id)}<span>${esc(name)}</span><b>${value}</b>${unit ? `<small>${unit}</small>` : ''}</li>`;
function fillSide(bp) {
  const s = state.sum;
  $('sheet-name').textContent = titleOf(bp);
  const [w, h] = sizeOf(bp, state.drawn.stats);
  const p = s.power;
  const info = [
    ['名字', esc(bp.header.shortDesc?.trim() || '（没起名）')],
    ['大小', `${w} × ${h} 格`],
    ['建筑', `${bp.buildings.length.toLocaleString('zh-CN')} 个`],
    ['用电', p.work ? `约 ${fmtWatts(p.work)}` : '不用电'],
  ];
  if (p.stations) info.push(['站充电', `最多 ${fmtWatts(p.stationCharge)}`]);
  if (s.spray) info.push(['增产剂', `${s.spray.guessed ? '按 ' : ''}${SPRAY_LEVELS[s.spray.level].name.replace('增产剂 ', '')}${s.spray.guessed ? ' 算' : ''}，喷了 ${s.spray.sprayed.size} 台`]);
  $('info').innerHTML = info.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  $('info-field').hidden = false;
  const { outputs, inputs } = s.flow;
  $('out-field').hidden = !outputs.length;
  $('out-list').innerHTML = outputs.map((x) => row(x.id, x.name, fmt(x.rate))).join('');
  $('in-field').hidden = !inputs.length;
  $('in-list').innerHTML = inputs.map((x) => row(x.id, x.name, fmt(x.rate))).join('');
  const t = s.flow.tight;
  const main = t && t.outputs.reduce((a, x) => (x.count > a.count ? x : a), t.outputs[0]);
  // 一项一行（规矩 8：短句、一秒能懂）
  const lines = !s.groups.length
    ? ['工厂没设配方，算不出产出。']
    : [
        ...(t ? [`卡在：${main.name}（${t.n} 台${t.factory}）`] : []),
        ...(s.flow.extra.length ? [`多出来：${s.flow.extra.map((x) => `${x.name} ${fmt(x.rate)}`).join('、')}`] : []),
        '按工厂满速算，不管带子运不运得过来。',
      ];
  $('flow-note').innerHTML = lines.map(esc).join('<br>');
  $('flow-note').hidden = false;
  $('list-field').hidden = false;
  $('build-list').innerHTML = s.list.map((x) => row(x.id, x.name, x.n.toLocaleString('zh-CN'))).join('');
  // 改了等级：写改了什么，能改回原样
  const changes = Object.keys(FAMILY)
    .filter((k) => state.pick[k])
    .map((k) => {
      const id = state.pick[k];
      const from = Object.keys(state.counts[k] ?? {}).map(Number).filter((x) => x !== id);
      const n = from.reduce((a, x) => a + state.counts[k][x], 0);
      return n ? `${from.map((x) => FAMILY[k].label[x]).join('、')} → ${FAMILY[k].label[id]}（${n.toLocaleString('zh-CN')} 座）` : '';
    })
    .filter(Boolean);
  if (state.pick.pile) changes.push(`物流站出货：${pileText(state.piles)} → 叠 ${state.pick.pile} 层`);
  const edited = Object.keys(state.pick.stations ?? {}).map((k) => `T${Number(k) + 1}`);
  if (edited.length) changes.push(edited.length > 4 ? `物流站参数：改了 ${edited.length} 座` : `物流站参数：改了 ${edited.join('、')}`);
  if (state.pick.spray) changes.push(`增产剂 ${SPRAY_TEXT(sprayNow(false)) || '原样'} → ${SPRAY_TEXT(state.pick.spray)}`);
  $('changed').hidden = !changes.length;
  $('changed-text').innerHTML = changes.length ? [...changes, '复制的是换过的。'].map(esc).join('<br>') : '';
  $('copy-top').textContent = '复制蓝图';
}
$('undo').addEventListener('click', () => {
  state.pick = {};
  state.tune = null;
  render(null);
});

// ---------- 图纸上面那排：换等级（左边一个「科技」，放不下时整排平移着看，同生成器） ----------
/** 这一类现在是哪档：选过的照选的；没选过的原样（混着几档时是 null） */
function current(k) {
  if (state.pick[k]) return state.pick[k];
  const ids = Object.keys(state.counts[k] ?? {}).map(Number);
  return ids.length === 1 ? ids[0] : null;
}
/** 原样的出货叠层写成字：都一样的写几层（0 是照科技上限），不一样的写「几种」 */
function pileText(piles) {
  const ks = Object.keys(piles).map(Number);
  return ks.length !== 1 ? '原样' : ks[0] ? `叠 ${ks[0]} 层` : '照科技上限';
}
/** 增产剂现在是哪级、增产还是加速（picked：算上选过的）；看不出（没写等级、几种混着）是 null */
function sprayNow(picked = true) {
  if (picked && state.pick.spray) return state.pick.spray;
  const sp = state.sprays;
  if (!sp) return null;
  const levels = Object.keys(sp.levels).map(Number);
  const mode = sp.modes.speed && !sp.modes.extra ? 'speed' : sp.modes.extra && !sp.modes.speed ? 'extra' : null;
  return levels.length === 1 && mode ? { level: levels[0], mode } : null;
}
const item = (value, label, note, checked, disabled = '') =>
  `<button type="button" role="menuitemradio" tabindex="-1" data-value="${esc(value)}" aria-checked="${!!checked}"${disabled ? ` disabled title="${esc(disabled)}"` : ''}>${esc(label)}${note ? `<span class="pill-note">${esc(note)}</span>` : ''}</button>`;
const group = (text) => `<div class="pill-group" role="presentation">${esc(text)}</div>`;
const pillHtml = (key, title, icon, text, items) =>
  `<div class="pill-wrap" data-family="${key}"><button type="button" class="pill" aria-haspopup="menu" aria-expanded="false" title="${esc(title)}"><span class="pill-ico" aria-hidden="true">${icon}</span><span class="pill-text">${esc(text)}</span></button><div class="pill-menu" role="menu" aria-label="${esc(title)}">${items.join('')}</div></div>`;
function familyPill(k) {
  const f = FAMILY[k];
  const now = current(k);
  const ids = Object.keys(state.counts[k]).map(Number);
  const mixed = ids.length > 1;
  const items = [
    ...(mixed ? [item('', '原样', ids.map((id) => `${f.label[id]} ${state.counts[k][id]}`).join(' · '), !state.pick[k])] : []),
    ...TIERS[k].map((id) => item(id, f.label[id], f.note[id], now === id && (!mixed || !!state.pick[k]), k === 'station' && !ids.every((x) => x === id) ? state.blocks[id] : '')),
  ];
  let text = now ? f.label[now] : `${f.name}：原样`;
  if (k === 'station' && Object.keys(state.piles).length) {
    // 物流站那个下拉另带一组：出货叠几层（站参数里存着；同一个下拉里，不做二级）
    const pile = state.pick.pile ?? null;
    const ks = Object.keys(state.piles).map(Number);
    const same = ks.length === 1 && ks[0] > 0 ? ks[0] : null;
    items.push(group('出货叠几层'));
    if (!same) items.push(item('pile:', '原样', pileText(state.piles), !pile));
    for (const n of [1, 2, 3, 4]) items.push(item(`pile:${n}`, `叠 ${n} 层`, '', pile ? pile === n : same === n));
    const shown = pile ?? same;
    if (shown) text += ` · 叠 ${shown} 层`;
  }
  return pillHtml(k, `换${f.name}`, pic(now ?? ids[0]), text, items);
}
function sprayPill() {
  const now = sprayNow();
  const orig = sprayNow(false);
  const items = [];
  if (!orig) items.push(item('spray:', '原样', '图里看不出几级、或几种混着', !state.pick.spray));
  for (const mode of ['speed', 'extra']) {
    items.push(group(mode === 'speed' ? '加速：设备做得更快' : '增产：同样原料多出产物'));
    for (const level of [1, 2, 3]) items.push(item(`spray:${level}|${mode}`, SPRAY_TEXT({ level, mode }), SPRAY_NOTE[mode][level], now && now.level === level && now.mode === mode));
  }
  return pillHtml('spray', '换增产剂', pic(now ? 1140 + now.level : 1143), now ? SPRAY_TEXT(now) : '增产剂：原样', items);
}
/**
 * 「科技」四档，同生成器（web/src/app.js 的 TUNES，用户 2026/12/09 定的）：低科技、中科技、高科技、高科技（黑雾）。
 * 这里只换蓝图里有的那几类：供电换不了；增产剂去不掉（生成器那边是不增产），照原样；
 * 物流站出货叠层照生成器的「运输站集装物流」：中科技 1 层，高两档 4 层，低科技回到原样；
 * 物流站中科技换行星内、高科技换星际（换不了的，比如两座站挨得太近，照原样），低科技（生成器是不用物流站）照原样；
 * 增产剂下拉里自己选过的留着
 */
const TUNE_LOW = { belt: 2001, sorter: 2012, smelter: 2302, assembler: 2303, chemical: 2309, lab: 2901 };
const TUNE_HIGH = { pile: 4, station: 2104, belt: 2003, sorter: 2014, smelter: 2315, assembler: 2305, chemical: 2317, lab: 2901 };
const PRESET = {
  low: TUNE_LOW,
  mid: { ...TUNE_LOW, pile: 1, station: 2103, belt: 2002, sorter: 2013, assembler: 2304 },
  high: TUNE_HIGH,
  darkfog: { ...TUNE_HIGH, smelter: 2319, assembler: 2318, lab: 2902 },
};
const TUNES = [
  ['low', '低科技', '普通传送带、Mk.I 制造台'],
  ['mid', '中科技', '高速传送带、Mk.II 制造台'],
  ['high', '高科技', '极速传送带、Mk.III 制造台'],
  ['darkfog', '高科技（黑雾）', '负熵熔炉、重组式制造台'],
];
function techPick(kind) {
  const p = PRESET[kind];
  const pick = { ...state.pick };
  for (const k of Object.keys(FAMILY)) {
    if (!state.counts[k]) continue;
    // 物流站：这档不换（低科技）或换不了的，回到原样（别留着上一档换的）
    if (k === 'station' && (!p[k] || (state.blocks[p[k]] && !Object.keys(state.counts.station).every((id) => Number(id) === p[k])))) delete pick[k];
    else if (p[k]) pick[k] = p[k];
  }
  if (Object.keys(state.piles).length) {
    if (p.pile) pick.pile = p.pile;
    else delete pick.pile;
  }
  return tidy(pick);
}
/** 选的和原样一样的不记（一个都没换时「改回原样」那块不出来） */
function tidy(pick) {
  const out = { ...pick };
  for (const k of Object.keys(FAMILY)) {
    const ids = Object.keys(state.counts[k] ?? {}).map(Number);
    if (out[k] && ids.length === 1 && ids[0] === out[k]) delete out[k];
  }
  const ks = Object.keys(state.piles).map(Number);
  if (out.pile && ks.length === 1 && ks[0] === out.pile) delete out.pile;
  const sp = sprayNow(false);
  if (out.spray && sp && sp.level === out.spray.level && sp.mode === out.spray.mode) delete out.spray;
  // 物流站：改回原来那个数的也不记
  const rest = (x, was) => Object.entries(x ?? {}).filter(([k, v]) => v !== was?.[k]);
  const stations = Object.entries(out.stations ?? {}).flatMap(([k, e]) => {
    const was = state.stations[k];
    const storage = Object.entries(e.storage ?? {}).map(([i, x]) => [i, rest(x, was.storage?.[i])]).filter(([, x]) => x.length);
    const set = rest(e.set, was);
    return storage.length || set.length ? [[k, { storage: Object.fromEntries(storage.map(([i, x]) => [i, Object.fromEntries(x)])), set: Object.fromEntries(set) }]] : [];
  });
  if (stations.length) out.stations = Object.fromEntries(stations);
  else delete out.stations;
  return out;
}
// 右上角「科技选项」：点一下藏起 / 露出图纸上面那排（同生成器），记在这个浏览器里
const BAR_OFF = 'dsphc-viewer-bar-off';
let barOff = false;
try {
  barOff = localStorage.getItem(BAR_OFF) === '1';
} catch {
  /* 存不了就只管这一页 */
}
$('bar-btn').setAttribute('aria-pressed', String(!barOff));
$('bar-btn').addEventListener('click', () => {
  barOff = !barOff;
  $('bar-btn').setAttribute('aria-pressed', String(!barOff));
  try {
    localStorage.setItem(BAR_OFF, barOff ? '1' : '0');
  } catch {
    /* 存不了就只管这一页 */
  }
  if (state.look) fillBar();
  viewer.refresh();
});
function fillBar() {
  const fams = Object.keys(FAMILY).filter((k) => state.counts[k]);
  const any = fams.length || state.sprays;
  $('tech-line').hidden = !any || barOff;
  $('stage').classList.toggle('bar-off', !any || barOff);
  $('bar-row').innerHTML = fams.map(familyPill).join('') + (state.sprays ? sprayPill() : '');
  $('tune').innerHTML = pillHtml(
    'tune',
    '一键调整这张图的设备',
    TUNE_ICON,
    '科技',
    TUNES.map(([k, label, note]) => item(`tune:${k}`, label, note, state.tune === k)),
  ).replace(/^<div class="pill-wrap"/, '<div class="pill-wrap tune-pill"');
}
/** 下拉里点了一项 */
function choose(key, value) {
  const pick = { ...state.pick };
  if (key === 'tune') {
    state.pick = techPick(value.slice(5));
    state.tune = value.slice(5);
    return render(null);
  }
  if (value.startsWith('pile:')) {
    const n = Number(value.slice(5));
    if (n) pick.pile = n;
    else delete pick.pile;
  } else if (value.startsWith('spray:')) {
    const [l, m] = value.slice(6).split('|');
    if (l) pick.spray = { level: Number(l), mode: m };
    else delete pick.spray;
  } else if (Number(value)) pick[key] = Number(value);
  else delete pick[key];
  state.pick = tidy(pick);
  state.tune = null;
  render(null);
}
{
  const line = $('tech-line');
  const bar = $('toolbar');
  initBarScroll(bar);
  const close = (w, shut) => {
    w.classList.remove('open');
    w.querySelector('.pill').setAttribute('aria-expanded', 'false');
    if (shut) w.classList.add('shut');
  };
  // 下拉里每档右边的小字左边对齐（同生成器的 alignNotes）；往右放不下就靠右展开（.flip）
  const ready = (w) => {
    const menu = w.querySelector('.pill-menu');
    const notes = [...menu.querySelectorAll('.pill-note')];
    menu.style.display = 'block';
    notes.forEach((n) => (n.style.minWidth = ''));
    const width = Math.max(0, ...notes.map((n) => n.getBoundingClientRect().width));
    notes.forEach((n) => (n.style.minWidth = `${Math.ceil(width)}px`));
    const right = Math.min(document.documentElement.clientWidth - 8, line.getBoundingClientRect().right);
    w.classList.toggle('flip', w.getBoundingClientRect().left + menu.offsetWidth > right);
    menu.style.display = '';
  };
  const open = (w) => {
    ready(w);
    line.querySelectorAll('.pill-wrap.open').forEach((o) => o !== w && close(o, false));
    w.classList.remove('shut');
    w.classList.add('open');
    w.querySelector('.pill').setAttribute('aria-expanded', 'true');
  };
  const picked = (w, key, value) => {
    close(w, true);
    choose(key, value);
    // 重画过的这一排：选完的那个先别再弹出来（同生成器选完一项），焦点留在按钮上
    const again = line.querySelector(`[data-family="${key}"]`);
    again?.classList.add('shut');
    again?.querySelector('.pill').focus({ preventScroll: true });
  };
  line.addEventListener('pointerover', (e) => {
    const w = e.target.closest('.pill-wrap');
    if (!w || w.contains(e.relatedTarget)) return;
    w.classList.remove('shut');
    ready(w);
  });
  line.addEventListener('click', (e) => {
    const w = e.target.closest('.pill-wrap');
    if (!w) return;
    const it = e.target.closest('[data-value]');
    if (it) {
      if (!it.disabled) picked(w, w.dataset.family, it.dataset.value);
      return;
    }
    if (e.target.closest('.pill')) w.classList.contains('open') ? close(w, true) : open(w);
  });
  line.addEventListener('keydown', (e) => {
    const w = e.target.closest('.pill-wrap');
    if (!w) return;
    const items = [...w.querySelectorAll('[data-value]:not([disabled])')];
    const i = items.indexOf(e.target);
    if (e.key === 'Escape' && w.classList.contains('open')) {
      e.stopPropagation();
      close(w, true);
      w.querySelector('.pill').focus();
    } else if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      if (!w.classList.contains('open')) open(w);
      const at = i < 0 ? Math.max(0, items.findIndex((x) => x.getAttribute('aria-checked') === 'true')) : (i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      items[at]?.focus();
    }
  });
  document.addEventListener('pointerdown', (e) => line.querySelectorAll('.pill-wrap.open').forEach((w) => !w.contains(e.target) && close(w, false)));
}

// ---------- 右栏：楼层、带子、用电 ----------
function railTab(tab) {
  state.tab = tab;
  for (const [t, page] of [['floors', 'floor-list'], ['belts', 'belt-key'], ['power', 'power-pane']]) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === tab));
    $(page).hidden = t !== tab;
  }
}
$('tab-floors').addEventListener('click', () => railTab('floors'));
$('tab-belts').addEventListener('click', () => railTab('belts'));
$('tab-power').addEventListener('click', () => railTab('power'));
function fillRail() {
  const d = state.drawn;
  $('layer-rail').hidden = false;
  const floors = d.floors.filter((f) => f.cells.size);
  const cards = [{ z: 'all', name: '总览', cells: floors.reduce((a, f) => a + f.cells.size, 0) }, ...floors.map((f) => ({ z: f.z, name: `L${f.z + 1}`, cells: f.cells.size }))];
  $('tab-floors').hidden = !floors.length;
  if (!floors.length && state.tab === 'floors') state.tab = 'belts';
  $('floor-list').innerHTML = cards.map((f) => `<button type="button" class="floor-card" data-floor="${f.z}" aria-label="${f.name}，${f.cells} 个带格"><span class="floor-info"><strong>${f.name}</strong><small>${f.cells} 格</small></span><span class="floor-thumb">${d.thumbnail(f.z)}</span></button>`).join('');
  markFloor();
  $('belt-key-list').innerHTML = d.items.length ? d.items.map((x) => `<li><i style="--c:${x.color}"></i>${pic(x.id)}<span>${esc(itemOf(x.id).name)}</span></li>`).join('') : '<li><span>看不出带子运什么</span></li>';
  fillPower();
  railTab(state.tab);
}
const markFloor = () => $('floor-list').querySelectorAll('.floor-card').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.floor === String(state.level))));
function fillPower() {
  const p = state.sum.power;
  $('tab-power').hidden = !p.work;
  if (!p.work && state.tab === 'power') state.tab = 'belts';
  $('power-pane').innerHTML = p.work
    ? `<dl><dt>工作</dt><dd>${fmtWatts(p.work)}</dd></dl><table><caption>按一直在干活算</caption>${p.byType.map((e) => `<tr><th>${esc(e.name)} ${e.n}</th><td>${fmtWatts(e.watts)}</td></tr>`).join('')}</table>${p.stations ? `<p>站充电另算：最多 ${fmtWatts(p.stationCharge)}</p>` : ''}`
    : '';
}
$('floor-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-floor]');
  if (!b || !state.drawn) return;
  state.level = b.dataset.floor === 'all' ? 'all' : Number(b.dataset.floor);
  draw();
  markFloor();
});

// ---------- 点开机器、物流站 ----------
function openPopup(machine, station) {
  state.machine = machine;
  state.station = station;
  renderPopup();
}
$('close-machine').addEventListener('click', () => openPopup(null, null));
/** 第 k 座站改了：记下来、重出蓝图字符串；图不用重画，小窗里已经是新值（重画会丢焦点） */
function editStation(k, { storage, set }) {
  const was = state.pick.stations?.[k] ?? {};
  const next = { storage: { ...was.storage }, set: { ...was.set, ...set } };
  for (const [i, x] of Object.entries(storage ?? {})) next.storage[i] = { ...next.storage[i], ...x };
  return { ...state.pick.stations, [k]: next };
}
function applyStations(stations) {
  state.pick = tidy({ ...state.pick, stations });
  fillSide(recompute());
  fillPower();
}
wireStationPanel($('machine-body'), {
  onStorage: (i, x) => applyStations(editStation(state.station, { storage: { [i]: x } })),
  onSet: (key, v) => {
    applyStations(editStation(state.station, { set: { [key]: v } }));
    const b = $('set-all'); // 抄给所有站以后又改了，要能再抄一次
    if (b?.disabled) Object.assign(b, { textContent: '所有站都这样设', disabled: false });
  },
});
// 这座的整站设置照抄给所有站（范围不一样的项那种站不动）
$('machine-body').addEventListener('click', (e) => {
  if (e.target.id !== 'set-all') return;
  const me = state.look.filter(isStation)[state.station];
  const set = stationSettings(me.parameters, me.itemId);
  applyStations(Object.fromEntries(state.stations.map((_, k) => [k, editStation(k, { set })[k]])));
  e.target.textContent = '已设好';
  e.target.disabled = true;
});
/** 分拣器那头在机器的哪边（游戏坐标 y 朝北） */
function sideOf(b, p) {
  const [dx, dy] = [p[0] - b.at[0][0], p[1] - b.at[0][1]];
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '右边' : '左边') : dy > 0 ? '上边' : '下边';
}
function renderPopup() {
  const box = $('machine-info');
  const look = state.look;
  if (!look || (state.machine == null && state.station == null)) return (box.hidden = true);
  const byIdx = new Map(look.map((b) => [b.index, b]));
  if (state.station != null) {
    const st = look.filter(isStation)[state.station];
    if (!st) return (box.hidden = true);
    const p = st.parameters ?? {};
    const all = state.stations.length > 1;
    $('machine-title').innerHTML = `${pic(st.itemId)}<span>物流站 T${state.station + 1}</span><small>${esc(itemOf(st.itemId).name)}</small>`;
    $('machine-body').innerHTML = stationPanel(
      { type: st.itemId, storage: p.storage ?? [], slots: p.slots ?? [], pilerCount: p.pilerCount, set: stationSettings(p, st.itemId) },
      {
        label: `T${state.station + 1}`,
        nameOf: (id) => itemOf(id).name,
        pic,
        drawIcon: (id) => drawIcon(id) ?? '',
        turn: (((Math.round(st.yaw / 90) % 4) + 4) % 4),
        setsNote: all ? '只改这一座' : '',
        setsMore: all ? '<button type="button" class="linkish" id="set-all">所有站都这样设</button>' : '',
      },
    );
    fillSliders($('machine-body'));
    box.hidden = false;
    return;
  }
  const b = byIdx.get(state.machine);
  if (!b) return (box.hidden = true);
  const name = itemOf(b.itemId).name;
  const mark = state.drawn.machines?.find((m) => m.index === b.index);
  const tag = mark ? `${mark.letter}${mark.num}` : '';
  const g = b.recipeId > 0 ? state.sum.groups.find((x) => x.recipeId === b.recipeId && x.factoryId === b.itemId && (x.spray != null) === !!state.sum.spray?.sprayed.has(b.index)) : null;
  // 接在这座上的分拣器：往里送的、往外拿的
  const beltItem = state.drawn.beltItem;
  const arms = look
    .filter((s) => s.itemId >= 2011 && s.itemId <= 2014 && (s.out === b.index || s.in === b.index))
    .map((s) => {
      const into = s.out === b.index;
      const other = byIdx.get(into ? s.in : s.out);
      const far = into ? s.at[0] : s.at[1] ?? s.at[0];
      // 运的什么：分拣器筛的；没筛的看那条带运的（带子运好几样时不一定是这一样，只认配方里有的）
      const mine = new Set((g ? (into ? g.inputs : g.outputs) : []).map((x) => x.id));
      const onBelt = other && other.itemId >= 2001 && other.itemId <= 2003 ? beltItem?.get(other.index) : 0;
      const item = s.filter || (mine.has(onBelt) ? onBelt : mine.size === 1 ? [...mine][0] : 0);
      const what = item ? `<b>${esc(itemOf(item).name)}</b> ` : '';
      const where = !other ? '' : other.itemId >= 2001 && other.itemId <= 2003 ? `${sideOf(b, far)}的${what ? ` ${what}` : ''}带` : `${esc(itemOf(other.itemId).name)}`;
      const textOf = into ? (where ? `从${where}上取` : `取 ${what}`) : where ? `放到${where}上` : `放出 ${what}`;
      return { into, html: `<li>${item ? pic(item) : pic(s.itemId)}<span>${textOf}</span><small>${esc(itemOf(s.itemId).name)}</small></li>` };
    })
    .sort((a, c) => Number(c.into) - Number(a.into))
    .map((x) => x.html)
    .join('');
  if (!(b.recipeId > 0)) {
    $('machine-title').innerHTML = `${pic(b.itemId)}<span>${esc(name)}</span><small>${tag}</small>`;
    $('machine-body').innerHTML = `<p class="mc-sub">没设配方</p>${arms ? `<ul class="mc-list">${arms}</ul>` : ''}`;
    box.hidden = false;
    return;
  }
  if (!g) {
    $('machine-title').innerHTML = `${pic(b.itemId)}<span>${esc(name)}</span><small>${tag}</small>`;
    $('machine-body').innerHTML = '<p class="mc-sub">不认识这个配方</p>';
    box.hidden = false;
    return;
  }
  const main = g.outputs.reduce((a, x) => (x.count > a.count ? x : a), g.outputs[0]);
  const per = (x) => x.rate / g.n;
  const tile = (x) => `<div class="mc-tile" title="${esc(x.name)}"><span class="mc-ico">${pic(x.id)}<b>×${fmt(x.count)}</b></span><small>${fmt(per(x))}/分</small></div>`;
  const spray = g.spray ? `喷了${SPRAY_LEVELS[state.sum.spray.level].name}（${g.spray === 'extra' ? '增产' : '加速'}）· ` : '';
  $('machine-title').innerHTML = `${pic(main.id)}<span>${esc(main.name)}</span><small>${tag}</small>`;
  $('machine-body').innerHTML =
    `<p class="mc-sub">${esc(g.factory)} · 这组 ${g.n} 台${mark?.levels > 1 ? `（叠 ${mark.levels} 层）` : ''}</p>` +
    `<div class="mc-recipe">${g.inputs.map(tile).join('')}<span class="mc-arrow">→</span>${g.outputs.map(tile).join('')}</div>` +
    `<p class="mc-sub">${spray}${esc(g.name)} · 每次 ${fmt(g.time)} 秒 · 每台满速出 ${esc(main.name)} <b class="num">${fmt(per(main))}</b>/分，这组共 <b class="num">${fmt(main.rate)}</b>/分</p>` +
    (arms ? `<ul class="mc-list">${arms}</ul>` : '');
  box.hidden = false;
}

// ---------- 复制 ----------
$('copy-top').addEventListener('click', async () => {
  const t = state.cur;
  if (!t) return;
  try {
    await navigator.clipboard.writeText(t);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  $('copy-top').textContent = '已复制';
  setTimeout(() => ($('copy-top').textContent = '复制蓝图'), 2000);
});

// ---------- 右上角「分享」：分享这一页的干净地址（share-image.js 的 wireLinkShare）。
// 图纸上点右键、图纸右上角的圆按钮：复制现在这张平面图的图片，上面写蓝图名字和大小，右下角写网址（wireImageMenu、wireImageButtons）。
// 嵌在别的网页里这几样都没有 ----------
function imageOk() {
  let framed = true;
  try {
    framed = window.top !== window;
  } catch {
    /* 拿不到外层：当嵌着 */
  }
  return imageAllowed(location, framed);
}
$('share-btn').hidden = !imageOk();
/** 图纸右上角复制图片的圆按钮：画出了图才有 */
function syncImageTools() {
  $('image-tools').hidden = !imageOk() || !shareImageArgs();
}
function shareImageArgs() {
  const svg = $('drawing').querySelector('svg');
  const box = viewer.fullBox();
  if (!state.drawn || !state.bp || !svg || !box) return null;
  const tr = (x) => window.dsphcTr?.(x) ?? x;
  const [w, h] = sizeOf(state.bp, state.drawn.stats);
  const own = state.bp.header.shortDesc?.trim();
  const main = state.sum?.flow.outputs[0]?.name;
  return { svg: state.sheet?.still() ?? svg, box, title: `${$('sheet-name').textContent} · ${tr(`${w} × ${h} 格`)}`, name: own && own !== '新蓝图' ? own : main ? tr(main) : $('sheet-name').textContent };
}
const events = tracker('view', version, OLD_UI);
trackOpen('view', version, { ui: OLD_UI, sheet: () => $('drawing') }); // 打开了记一条（open）
const onShare = (detail) => events.send('share', { detail });
wireLinkShare($('share-btn'), onShare);
if (imageOk()) {
  wireImageMenu($('drawing'), shareImageArgs, onShare);
  wireImageButtons($('image-tools'), shareImageArgs, onShare);
}

// ---------- 开页 ----------
initHead();
showEmpty();
// 页面旁边有 icons/ 目录就用游戏图标（同生成器）
{
  const probe = new Image();
  probe.onload = () => {
    iconMode = true;
    if (state.look) {
      draw();
      fillSide(state.bp);
      fillBar();
      fillRail();
      renderPopup();
    }
  };
  probe.src = `${ICONS}iron-ore.png`;
}
// 从蓝图生成器页头的「蓝图预览器」过来的：带着那边现在这张蓝图（app.js 放在 sessionStorage 的 dsphc-view-bp，取了就删）
try {
  const carried = sessionStorage.getItem('dsphc-view-bp');
  if (carried) {
    sessionStorage.removeItem('dsphc-view-bp');
    // 浏览器存不下那么长的蓝图，生成器只留了个记号
    if (carried === 'too-big') setStatus('蓝图太大，带不过来。回生成器复制，再贴到这里。');
    else $('paste').value = carried;
  }
} catch {
  /* 浏览器不让读：照常空着 */
}
if ($('paste').value.trim()) load($('paste').value); // 带过来的、浏览器回退时框里留着的
