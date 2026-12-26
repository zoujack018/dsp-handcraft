// 物品、建筑图标：全站一张图集（样式 icons.css），五个工具共用、只下一次。
// 名字照游戏里的叫法；图集里是 DSQ 的叫法，对不上的写在 ALIAS（同样图 kit.mjs）。
// NX_ICONS 是图集里的名字表，打包时由 tools/build-next.mjs 从 web/calc/calc-icons.js 读出来填上；Node 里跑测试时没有，图标留空位
import { html } from './html.js';

/* global NX_ICONS */
const LIST = typeof NX_ICONS === 'undefined' ? { cols: 16, names: [], grid: [] } : NX_ICONS;
const AT = new Map(LIST.names.map((n, i) => [n, i]));
// 图集里没有的几样（选目标窗的「建筑」「消耗」两页空着，用户 12/25）另有一小张 icons-more.webp（make-icons-more.py），接在图集后面编号；[名字, 在游戏物品面板的格子]
const MORE = [['储液罐', 2210], ['抽水站', 2307], ['蓄电器', 2110], ['蓄电器（满）', 2111], ['近程电浆塔', 2506], ['植物燃料', 1814]];
const BASE = LIST.names.length;
if (BASE) MORE.forEach(([n], i) => AT.set(n, BASE + i));
const GRID = new Map((LIST.grid ?? []).map((g, i) => [g, i]).filter(([g]) => g >= 1000).concat(BASE ? MORE.map(([, g], i) => [g, BASE + i]) : []));

export const ALIAS = {
  '制造台 Mk.I': '制作台Mk.Ⅰ', '制造台 Mk.II': '制作台Mk.Ⅱ', '制造台 Mk.III': '制作台Mk.Ⅲ',
  电磁矩阵: '蓝矩阵', 能量矩阵: '红矩阵', 结构矩阵: '黄矩阵', 信息矩阵: '紫矩阵', 引力矩阵: '绿矩阵',
  高能石墨: '高级石墨', 粒子宽带: '粒子带宽', 卡西米尔晶体: '卡西米尔晶片', 火力发电厂: '火力发电机', 星际物流站: '星际物流运输站',
  反物质燃料棒: '反物质燃烧棒', '增产剂Mk.I': '增产剂Mk.Ⅰ', '增产剂Mk.II': '增产剂Mk.Ⅱ', '增产剂Mk.III': '增产剂Mk.Ⅲ',
  '增产剂 Mk.I': '增产剂Mk.Ⅰ', '增产剂 Mk.II': '增产剂Mk.Ⅱ', '增产剂 Mk.III': '增产剂Mk.Ⅲ', // 生成器的物品表中间有空格（12/19 挑物品时三种增产剂没图标）
  星际物流运输船: '星际物流运输机', 高级石墨烯: '石墨烯', 木材: '木',
};

/** 图集里第几格；找不到是 -1。name 可以是 { name, atlas, grid }：atlas 是图集里的叫法（计算器的老名字），grid 是游戏物品面板的格子（预览器从蓝图里读到的物品） */
export const iconAt = (name) => (typeof name === 'object' && name ? AT.get(name.atlas) ?? GRID.get(name.grid) ?? AT.get(name.name) ?? AT.get(ALIAS[name.name]) ?? -1 : AT.get(name) ?? AT.get(ALIAS[name]) ?? -1);

/** 写在页面上的名字：物品可以是名字，也可以是 { name, grid } */
export const labelOf = (n) => (typeof n === 'object' && n ? n.name : n);

/** 图标：列表 24、目标和产出 36。找不到的留同样大的空位，排版不跳。{ name, off: true } 是变灰的那种（没有增产剂） */
export const icon = (name, size = 24) => {
  // 常规图和缺图占位由所在行定大小，窄格缩放时图集坐标一起变。
  const i = iconAt(name), custom = size === 24 ? '' : `--s:${size}px;`;
  if (i < 0) return html`<i class="nx-ic miss"${custom ? html` style="${custom}"` : ''} aria-hidden="true"></i>`;
  const more = i >= BASE;
  return html`<i class="nx-ic${more ? ' more' : ''}${name?.off ? ' off' : ''}" style="${custom}--c:${more ? i - BASE : i % LIST.cols};--r:${more ? 0 : Math.floor(i / LIST.cols)}" aria-hidden="true"></i>`;
};

// ---------- 图纸（SVG）里的图标：进出口旁边那些 ----------
// 样式里的背景图放不进 SVG，也进不了「复制图片」，所以从同一张图集里裁成一小张一小张的。先等 picsReady()，再照名字取 pic()
let atlas = null, extra = null, waiting = null;
const cut = new Map();
/** 图集读进来（浏览器早就下过，只是解一次）；读不了的不挡着画图，图标那格空着 */
const sheetOf = async (cls) => {
  const probe = Object.assign(document.createElement('i'), { className: cls });
  probe.hidden = true;
  document.body.append(probe);
  const urls = [...getComputedStyle(probe).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)].map((m) => m[1]);
  probe.remove();
  for (const src of urls) { // 前一种格式浏览器不认就试下一种
    const img = Object.assign(new Image(), { src });
    if (await img.decode().then(() => true, () => false)) return img;
  }
  return null;
};
export const picsReady = () => (waiting ??= (async () => {
  [atlas, extra] = await Promise.all([sheetOf('nx-ic'), sheetOf('nx-ic more')]);
  if (!atlas) waiting = null;
})().catch(() => { waiting = null; }));
/** 一个图标的图片地址（64 像素见方）；没有这个图标、图集没读进来是空串 */
export function pic(name) {
  const i = iconAt(name);
  const more = i >= BASE, from = more ? extra : atlas;
  if (i < 0 || !from) return '';
  if (!cut.has(i)) {
    const s = more ? from.naturalHeight : from.naturalWidth / LIST.cols, k = more ? i - BASE : i, cv = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    try {
      cv.getContext('2d').drawImage(from, (more ? k : k % LIST.cols) * s, more ? 0 : Math.floor(k / LIST.cols) * s, s, s, 0, 0, 64, 64);
      cut.set(i, cv.toDataURL());
    } catch { return ''; }
  }
  return cut.get(i);
}
