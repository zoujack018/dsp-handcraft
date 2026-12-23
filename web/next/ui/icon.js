// 物品、建筑图标：全站一张图集（样式 icons.css），五个工具共用、只下一次。
// 名字照游戏里的叫法；图集里是 DSQ 的叫法，对不上的写在 ALIAS（同样图 kit.mjs）。
// NX_ICONS 是图集里的名字表，打包时由 tools/build-next.mjs 从 web/calc/calc-icons.js 读出来填上；Node 里跑测试时没有，图标留空位
import { html } from './html.js';

/* global NX_ICONS */
const LIST = typeof NX_ICONS === 'undefined' ? { cols: 16, names: [], grid: [] } : NX_ICONS;
const AT = new Map(LIST.names.map((n, i) => [n, i]));
const GRID = new Map((LIST.grid ?? []).map((g, i) => [g, i]).filter(([g]) => g >= 1000));

export const ALIAS = {
  '制造台 Mk.I': '制作台Mk.Ⅰ', '制造台 Mk.II': '制作台Mk.Ⅱ', '制造台 Mk.III': '制作台Mk.Ⅲ',
  电磁矩阵: '蓝矩阵', 能量矩阵: '红矩阵', 结构矩阵: '黄矩阵', 信息矩阵: '紫矩阵', 引力矩阵: '绿矩阵',
  高能石墨: '高级石墨', 粒子宽带: '粒子带宽', 卡西米尔晶体: '卡西米尔晶片', 火力发电厂: '火力发电机', 星际物流站: '星际物流运输站',
  反物质燃料棒: '反物质燃烧棒', '增产剂Mk.I': '增产剂Mk.Ⅰ', '增产剂Mk.II': '增产剂Mk.Ⅱ', '增产剂Mk.III': '增产剂Mk.Ⅲ',
  '增产剂 Mk.I': '增产剂Mk.Ⅰ', '增产剂 Mk.II': '增产剂Mk.Ⅱ', '增产剂 Mk.III': '增产剂Mk.Ⅲ', // 生成器的物品表中间有空格（12/19 挑物品时三种增产剂没图标）
  星际物流运输船: '星际物流运输机', 高级石墨烯: '石墨烯',
};

/** 图集里第几格；找不到是 -1。name 可以是 { name, atlas, grid }：atlas 是图集里的叫法（计算器的老名字），grid 是游戏物品面板的格子（预览器从蓝图里读到的物品） */
export const iconAt = (name) => (typeof name === 'object' && name ? AT.get(name.atlas) ?? GRID.get(name.grid) ?? AT.get(name.name) ?? AT.get(ALIAS[name.name]) ?? -1 : AT.get(name) ?? AT.get(ALIAS[name]) ?? -1);

/** 写在页面上的名字：物品可以是名字，也可以是 { name, grid } */
export const labelOf = (n) => (typeof n === 'object' && n ? n.name : n);

/** 图标：列表 24、目标和产出 36。找不到的留同样大的空位，排版不跳 */
export const icon = (name, size = 24) => {
  // 常规图和缺图占位由所在行定大小，窄格缩放时图集坐标一起变。
  const i = iconAt(name), custom = size === 24 ? '' : `--s:${size}px;`;
  if (i < 0) return html`<i class="nx-ic miss"${custom ? html` style="${custom}"` : ''} aria-hidden="true"></i>`;
  return html`<i class="nx-ic" style="${custom}--c:${i % LIST.cols};--r:${Math.floor(i / LIST.cols)}" aria-hidden="true"></i>`;
};
