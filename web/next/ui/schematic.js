// 原理图画成 SVG（生成器画布里、计算器表下面）：摆在哪由 scheme.js 算好，这里只画（12/19 第二版：卡片 + 外部供应那张图的直角细线）。
// 一组工厂一张方块（几种设备一样大，叠几层表示几台）、写字母，下面一行名字和台数；矿也是一张卡片（细边、里面是矿的图标），下面写名字；
// 成品在最右（图标，下面每分钟多少）。图上不写线号和每段运多少（在右边线路表里）；线一样细，进卡片的地方一个小箭头。
// 颜色和粗细都走样式（ui/schematic.css），换深浅色不重画。整张居中放进画布（864×732 时一比一，放不下就整张缩小）。
// 生成中：先画一层淡淡的底稿（虚线、空方块），上面那层从左往右上墨（ink 0–1，页面动画改 #gn-cut 的宽）
import { esc, raw } from './html.js';
import { icon } from './icon.js';
import { machineGlyph, sheetDefs } from './sheet.js';
import { num } from '../lib/format.js';
import { NODE } from './scheme.js';

const F = (v) => +Number(v).toFixed(2);
/** 100 以上取整，以下一位小数（同样图的 say） */
const say = (n) => num(n >= 100 ? Math.round(n) : n, 1);
/** 画布多大（1440×900 时）：原理图比它小就一比一居中 */
export const VIEW = [864, 732];
/** 数字多宽（DIN：数字 0.48 个字高，逗号小数点 0.24；同 ui/panel.js 的 bigSize） */
const numW = (t) => [...String(t)].reduce((w, ch) => w + (/\d/.test(ch) ? 0.48 : ch === ',' || ch === '.' ? 0.24 : 0.5), 0);
/** 叠层：一台以上往右上错开几层（最多 3 层），每层错 4 */
const STEP = 4;

/** 字大概多宽（12 号：汉字 12，别的 7） */
const textW = (t) => [...String(t)].reduce((w, ch) => w + (/[\x00-\x7f]/.test(ch) ? 7 : 12), 0);
/** 卡片下面那行字：垫一块纸色的底（隔几列的线从卡片和字后面穿过去，字不被线划开） */
const caption = (x, y, name, q = '') => `<rect class="sc-tb" x="${F(x - (textW(name) + (q ? textW(q) + 5 : 0)) / 2 - 3)}" y="${F(y - 11)}" width="${F(textW(name) + (q ? textW(q) + 5 : 0) + 6)}" height="15"/>`
  + `<text class="sc-t" x="${F(x)}" y="${F(y)}">${esc(name)}${q ? `<tspan class="sc-q" dx="5">${q}</tspan>` : ''}</text>`;
/** 图标放进 SVG（图集是样式里的背景图） */
const iconAt = (name, x, y, size) => `<foreignObject x="${F(x)}" y="${F(y)}" width="${size}" height="${size}">${icon(name, size)}</foreignObject>`;

/** 整张的取景：外沿往外留 24，至少画布那么大（小的一比一居中），中心对准外沿中心 */
export function viewOf(box, view = VIEW) {
  const w = Math.max(view[0], box.x1 - box.x0 + 48), h = Math.max(view[1], box.y1 - box.y0 + 48);
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  return [F(cx - w / 2), F(cy - h / 2), F(w), F(h)];
}

/**
 * sc 是 scheme.js 算好的那张；nameOf(物品编号) 给图标用的名字（副产写着「（副产）」，图标照真实物品）；ink 上了几成墨（1 画完，0 只有底稿）。
 * view 取景至少多大（计算器表下面那块宽 864）；cls 加在 svg 上；size 写上原本的宽高（计算器照它缩）。
 * 生成器生成前用 ext.js 的工序图（用户 12/19 晚），这张现在只有计算器用
 * 返回整个 <svg>
 */
export function schematicSvg(sc, { ink = 1, nameOf = (id, n) => n, label = '工序原理图', view = VIEW, cls = '', size = false } = {}) {
  const draft = [], s = [];
  for (const e of sc.edges) {
    if (e.cls === 'ln') draft.push(`<path class="sc-de" d="${e.d}"/>`);
    s.push(`<path class="sc-${e.cls}" d="${e.d}"/>`);
  }
  const h = NODE / 2;
  for (const n of sc.nodes) {
    const z = Math.min(3, n.count - 1);
    let stack = '';
    for (let i = z; i > 0; i--) stack += `<rect x="${F(n.x - h + i * STEP)}" y="${F(n.y - h - i * STEP)}" width="${NODE}" height="${NODE}"/>`;
    draft.push(`<g class="sc-dn">${stack}<rect x="${F(n.x - h)}" y="${F(n.y - h)}" width="${NODE}" height="${NODE}"/></g>`);
    s.push(`<g class="sc-stack">${stack}<rect x="${F(n.x - h)}" y="${F(n.y - h)}" width="${NODE}" height="${NODE}"/></g><g transform="translate(${F(n.x)} ${F(n.y)}) scale(${F(n.u)})">${machineGlyph(n.kind, n.sz)}</g>`
      + `<text class="sc-l" x="${F(n.x)}" y="${F(n.y + 5.5)}">${n.letter}</text>`
      + caption(n.x, n.y + h + 18, n.name, `×${num(n.count)}`));
  }
  for (const o of sc.ores) {
    const box = `<rect x="${F(o.x - h)}" y="${F(o.y - h)}" width="${NODE}" height="${NODE}"/>`;
    draft.push(`<g class="sc-dn">${box}</g>`);
    s.push(`<g class="sc-ore">${box}</g>${iconAt(nameOf(o.itemId, o.name), o.x - 14, o.y - 14, 28)}${caption(o.x, o.y + h + 18, o.name)}`);
  }
  for (const o of sc.outs) {
    const v = say(o.rate), vz = F(Math.min(18, 72 / numW(v)));
    s.push(`${iconAt(nameOf(o.itemId, o.name), o.x - 20, o.y - 20, 40)}<text class="sc-v sc-mid" x="${F(o.x)}" y="${F(o.y + 48)}" font-size="${vz}">${v}</text>`);
  }
  const vb = viewOf(sc.box, view);
  // 上墨的那层只在没画完时裁（从外沿左边起往右，ink 是几成）
  const cut = ink < 1 ? `<clipPath id="gn-cut"><rect class="gn-cutr" x="${F(sc.box.x0 - 24)}" y="${vb[1]}" width="${F((sc.box.x1 - sc.box.x0 + 48) * ink)}" height="${vb[3]}" data-w="${F(sc.box.x1 - sc.box.x0 + 48)}"/></clipPath>` : '';
  return raw(`<svg class="nx-sc${cls ? ` ${cls}` : ''}" viewBox="${vb.join(' ')}"${size ? ` width="${vb[2]}" height="${vb[3]}"` : ''} preserveAspectRatio="xMidYMid meet" aria-label="${label}"><defs>${sheetDefs()}${cut}</defs>`
    + `${ink < 1 ? `<g class="sc-draft">${draft.join('')}</g>` : ''}<g class="sc-ink"${ink < 1 ? ' clip-path="url(#gn-cut)"' : ''}>${s.join('')}</g></svg>`);
}
