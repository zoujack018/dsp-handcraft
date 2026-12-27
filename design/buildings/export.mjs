// 把终稿里每种建筑单独导出成 SVG（不带字母编号），并生成一张总览 index.html。
// 用法：node export.mjs            → 写到本目录的 svg/ 和 index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from './src/building-shapes.mjs';

const outDir = path.dirname(fileURLToPath(import.meta.url));
const PX = 40; // 每格多少像素
const PAD = 0.4;
// 三档斜线：疏（-l）、中、密（-d）。接进 drawing.js 时，图纸的 <defs> 里也要有这三个图案
const pat = (id, p, sw) => `<pattern id="${id}" width="${p}" height="${p}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M${p / 2} 0V${p}" stroke="#a9c4e0" stroke-width="${sw}"/></pattern>`;
const hatchDef = `<defs>${pat('h-l', 0.17, 0.022)}${pat('h', 0.11, 0.03)}${pat('h-d', 0.075, 0.036)}</defs>`;
const none = () => '';
const fac = (kind, w, h, extra = {}) => ({ w, h, draw: (cx, cy) => D.factoryShape(kind, cx, cy, w, h, { hatch: 'h', text: none, tag: none, ...extra }) });
const A = [
  ['熔炉', 'smelter', fac('smelter', 2.4, 2.4)],
  ['制造台 Mk.I – Mk.III', 'assembler', fac('assembler', 3.2, 3.2)],
  ['重组式制造台', 'assembler-advanced', fac('assembler', 3.2, 3.2, { sub: 'advanced' })],
  ['矩阵研究站', 'lab', fac('lab', 4.3, 4.3)],
  ['粒子对撞机', 'collider', fac('collider', 8.6, 4.6)],
  ['化工厂', 'chemical', fac('chemical', 6.4, 3.4)],
  ['量子化工厂', 'chemical-advanced', fac('chemical', 7.6, 3.4, { sub: 'advanced' }), 27], // 后加的，文件编号排在最后，免得别的文件改名
  ['原油精炼厂', 'refinery', fac('refinery', 2.6, 5.4)],
  ['物流站', 'station', { w: 6.8, h: 6.8, draw: (x, y) => D.stationShape(x, y, '', { hatch: 'h', text: none }) }],
  ['分馏塔', 'fractionator', fac('fractionator', 2.4, 2.4, { yaw: 90 })],
  ['电磁轨道弹射器', 'ejector', fac('ejector', 4.3, 4.3)],
  ['垂直发射井', 'silo', fac('silo', 8.6, 7.6)],
  ['射线接收站', 'receiver', fac('receiver', 7.4, 7.4)],
  ['能量枢纽', 'exchanger', fac('exchanger', 6.2, 6.2)],
  ['太阳能板', 'solar', fac('solar', 2.7, 2.7)],
  ['火力发电厂', 'generator-thermal', fac('generator', 6.4, 3.1, { sub: 'thermal' })],
  ['微型聚变发电站', 'generator-fusion', fac('generator', 6.4, 3.1, { sub: 'fusion' })],
  ['人造恒星', 'generator-star', fac('generator', 6.6, 6.6, { sub: 'star' })],
  ['风力涡轮机', 'wind', fac('generator', 2.3, 2.5, { sub: 'wind' })],
  ['小型储物仓', 'store-small', fac('store', 2.1, 2.1)],
  ['大型储物仓', 'store-large', fac('store', 4.1, 2.1)],
  ['小型储物仓 + 物流配送器', 'store-small-distributor', fac('store', 2.1, 2.1, { dist: true }), 28], // 4.0.1 加的，编号排在最后
  ['大型储物仓 + 物流配送器', 'store-large-distributor', fac('store', 4.1, 2.1, { dist: true }), 29],
  ['储液罐', 'tank', fac('smelter', 3.2, 3.2, { letter: '罐' })],
  ['电力感应塔', 'power-tower', { w: 1, h: 1, draw: (x, y) => D.powerShape(x, y, 1) }],
  ['卫星配电站', 'power-satellite', { w: 3, h: 3, draw: (x, y) => D.powerShape(x, y, 3) }],
  ['自动集装机', 'piler', { w: 0.8, h: 0.8, draw: (x, y) => D.deviceShape('piler', x, y) }],
  ['四向分流器', 'splitter', { w: 0.8, h: 0.8, draw: (x, y) => D.deviceShape('splitter', x, y) }],
  ['喷涂机', 'coater', { w: 1.9, h: 1.0, draw: (x, y) => D.deviceShape('coater', x + 0.3, y, 0) }],
];
fs.mkdirSync(path.join(outDir, 'svg'), { recursive: true });
const list = [];
let seq = 0;
A.forEach(([name, slug, a, fixed]) => {
  const W = a.w + 2 * PAD, H = a.h + 2 * PAD;
  const file = `${String(fixed ?? ++seq).padStart(2, '0')}-${slug}.svg`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${+W.toFixed(3)} ${+H.toFixed(3)}" width="${Math.round(W * PX)}" height="${Math.round(H * PX)}"><title>${name}</title>${hatchDef}${a.draw(W / 2, H / 2)}</svg>\n`;
  fs.writeFileSync(path.join(outDir, 'svg', file), svg);
  list.push({ name, file, w: a.w, h: a.h, W, H });
});
const groups = [['产线建筑', 0, 10], ['发射、发电、储存', 10, 24], ['供电与带上的小设备', 24, 29]];
let html = `<!doctype html><meta charset="utf-8"><title>建筑素材（终稿）</title><style>body{margin:0;padding:24px;background:#112f52;color:#dbe8f7;font:14px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 16px;color:#a1bcd8;font-size:13px}h2{font-size:15px;margin:24px 0 10px;color:#a1bcd8;font-weight:600}.g{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end}figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:4px}figcaption{text-align:center;font-size:13px}small{display:block;color:#7f9dbd;font-size:11px}.s{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:flex-end}</style><h1>建筑素材（终稿）</h1><p>每格 ${PX} 像素，不带字母编号，底色透明（这里垫的是图纸底色 #112f52）。最下面一行是生成页预览里的实际大小（8.5 像素一格）。</p>`;
for (const [title, a, b] of groups) {
  html += `<h2>${title}</h2><div class="g">`;
  for (const it of list.slice(a, b)) html += `<figure><img src="svg/${it.file}" width="${Math.round(it.W * PX)}" height="${Math.round(it.H * PX)}" alt="${it.name}"><figcaption>${it.name}<small>${it.w} × ${it.h} 格 · ${it.file}</small></figcaption></figure>`;
  html += '</div>';
}
html += '<h2>实际大小（8.5 像素一格）</h2><div class="s">';
for (const it of list) html += `<img src="svg/${it.file}" width="${+(it.W * 8.5).toFixed(1)}" height="${+(it.H * 8.5).toFixed(1)}" alt="${it.name}">`;
html += '</div>\n';
fs.writeFileSync(path.join(outDir, 'index.html'), html);
console.log(list.length, 'assets');
