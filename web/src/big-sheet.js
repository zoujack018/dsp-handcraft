// 上万个建筑的大图怎么画（切块拼成的一张有五千到一千格宽、三到七万个建筑；预览器贴进来的大蓝图也走这里）。
// 照平常那样把每个建筑都画成 SVG，一张就有七八万个元素：打开要两秒，拖动每秒三四帧。所以分两档：
//   整张看：样子和平常的图一样（工厂轮廓、字母编号、分拣器、实线地面虚线高架），只是同一种笔画的并成一个元素（merge），
//   四五万个元素并成几十个，剩下的多是工厂上的字；每格不到 LABEL 像素时字看不清，不画。
//   放大到每格 NEAR 像素以上：平常的那些元素原样画，只画取景框里的那些格子，拖到哪儿补哪儿，拖出去的拿掉。
// 图按 TILE × TILE 格分成小块，一小块里每一层各一组，同一层的几块放在一起，上下关系和平常那张图一样
// （机器、分拣器、物流站、各层带子、压在带子上的小设备）。
import { beltlessSvg } from './beltless.js';
import { hatchDefs, linkedRuns, runPoints, viaShape } from './drawing.js';

/** 每格多少像素以上逐个画：再小的话框里的建筑太多，拖不动 */
export const NEAR = 12;
/** 每格不到多少像素就不画工厂上的字（字高约一格） */
export const LABEL = 3;
/** 细节按多大一块补（格） */
const TILE = 16;
/** 建筑记在中心所在的那一小块里，最宽的（大型采矿机、发射井）从中心往外伸这么多格：取景框往外多补一圈，边上的不缺半个 */
const REACH = 9;
/** 多少个建筑以上，预览器改用这里的画法（平常的图最多一万出头，照旧） */
export const BIG_SHEET = 20000;
/** 放到最大时每格多少像素（平常是全图的 24 倍，上千格宽的图那样放到头也看不清） */
const MAX_CELL = 64;

const PAPER = '#112f52';
const FRAME = '#82a2c3';
const F3 = (v) => Math.round(v * 1000) / 1000;
const TAG = /<(\/?)([a-z]+)([^>]*?)(\/?)>/g;
const attr = (s, k) => Number(new RegExp(` ${k}="([^"]*)"`).exec(s)?.[1]);
/** 一个图形的轨迹和别的属性（同样的能并成一笔）；画不成一条轨迹的返回 null */
function traceOf(name, attrs) {
  if (name === 'path') {
    const d = / d="([^"]*)"/.exec(attrs);
    return d && [attrs.replace(d[0], ''), d[1]];
  }
  if (name === 'circle') {
    const [x, y, r] = [attr(attrs, 'cx'), attr(attrs, 'cy'), attr(attrs, 'r')];
    return [attrs.replace(/ (?:cx|cy|r)="[^"]*"/g, ''), `M${F3(x - r)} ${y}a${r} ${r} 0 1 0 ${F3(2 * r)} 0a${r} ${r} 0 1 0 ${F3(-2 * r)} 0Z`];
  }
  if (name === 'rect' && !/ r[xy]=/.test(attrs)) {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => attr(attrs, k));
    return [attrs.replace(/ (?:x|y|width|height)="[^"]*"/g, ''), `M${x} ${y}h${w}v${h}h${-w}Z`];
  }
  return null;
}
/**
 * 一堆互不压着的图形（每座建筑一段 SVG）并成几笔：同一种笔画（颜色、粗细……）的轨迹接在一起。一座建筑里谁先画谁后画不变：
 * 它的每一笔只往后找一样的，找不到就新开一笔。返回 { shapes, labels 字单放，看不清时整组藏起来 }。
 * 带变换的（图标、转过的小设备）、能点的物流站拆不开，原样留着
 */
export function merge(parts) {
  const strokes = [];
  let raw = '';
  let labels = '';
  for (const part of parts) {
    if (/ transform=| opacity=|class="station"/.test(part)) {
      raw += part;
      continue;
    }
    let at = 0;
    const words = /<text[^]*?<\/text>/g;
    labels += (part.match(words) ?? []).join('');
    for (const [, , name, attrs] of part.replace(words, '').replace(/<title>[^]*?<\/title>/g, '').matchAll(TAG)) {
      const trace = traceOf(name, attrs);
      if (!trace) continue; // 只剩外面那层 <g>
      const style = trace[0].trim();
      while (at < strokes.length && strokes[at].style !== style) at++;
      if (at === strokes.length) strokes.push({ style, d: [] });
      strokes[at].d.push(trace[1]);
    }
  }
  return { shapes: strokes.map((s) => `<path d="${s.d.join('')}" ${s.style}/>`).join('') + raw, labels };
}

/** 一串格子连成一笔：只留起点、拐角、终点 */
function lineOf(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    if (c && (b[0] - a[0]) * (c[1] - b[1]) === (b[1] - a[1]) * (c[0] - b[0]) && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0) continue;
    d += `L${b[0]} ${b[1]}`;
  }
  return d;
}
/** 带子的方向箭头（同 drawing.js 的 runShape）：画在 b 那格，朝 a → b */
function arrowOf(a, b) {
  const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!n) return '';
  const [u, v] = [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
  const at = (x, y) => `${F3(b[0] + x * u - y * v)} ${F3(b[1] + x * v + y * u)}`;
  return `M${at(-0.22, -0.21)}L${at(0.06, 0)}L${at(-0.22, 0.21)}`;
}

/**
 * buildings、icon：同 beltlessSvg。stationTip：物流站带悬停提示（生成器：能点开改）。
 * level：一开始就只看这一层，看高架时机器只画轮廓（预览器：换层整张重出）；不给的先画总览，换层用 mountSheet 的 setLevel，
 * 机器照画、变淡（生成器，同跨线图）。seam：跨线的大图，46.8° 线在哪（同 beltlessSvg）。返回同 beltlessSvg 的 viewer（svg、items、groups、stats、machines、beltItem、floors、thumbnail），
 * svg 里只有整张看的那一档，放上页面以后交给 mountSheet
 */
export function bigSheet(buildings, icon, { stationTip = false, level = 'all', seam = null, frame = false } = {}) {
  const d = beltlessSvg(buildings, icon, null, { viewer: true, pieces: true, stationTip, level, seam, frame });
  const { sheet, viewBox, floors, colorOf } = d;
  const rect = (fill, more = '') => `<rect x="${F3(sheet.x)}" y="${F3(sheet.y)}" width="${F3(sheet.w)}" height="${F3(sheet.h)}" fill="${fill}"${more}/>`;
  const details = detailsOf(d, level);
  const far = details.whole();
  const defs = `<defs><pattern id="bl-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#1b3d60" stroke-width="0.035"/></pattern><pattern id="bl-major" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#bl-grid)"/><path d="M5 0H0V5" fill="none" stroke="#294c70" stroke-width="0.055"/></pattern>${hatchDefs('bl-hatch')}</defs>`;
  const fade = (z) => (!(z > 0) ? '1' : z === level ? '0.45' : '0.25'); // 看高架时底下的机器多淡：只画了轮廓的不用那么淡
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="蓝图平面图">${defs}${rect(PAPER)}${rect('url(#bl-major)')}` +
    `<g class="bs-far"><g class="bs-body" opacity="${fade(level)}">${far.body}</g><g class="bs-belts">${far.belts(level)}</g></g>` +
    `<g class="bs-near" style="display:none"><g class="bs-layers"></g></g>${d.seam}` +
    `${rect('none', ` stroke="${FRAME}" stroke-width="0.07"`)}</svg>`;
  /** 右栏的小图：工厂只画轮廓，带子每色一笔（同平常那张） */
  let outline = null;
  const thumbnail = (z) => {
    outline ??= merge(d.pieces.outline()).shapes;
    const lines = new Map();
    for (const f of floors) {
      if (z !== 'all' && f.z !== z) continue;
      for (const run of f.runs) {
        const pts = runPoints(run);
        const c = colorOf(run.itemId);
        lines.set(c, (lines.get(c) ?? '') + (pts.length > 1 ? lineOf(pts) : `M${pts[0][0] - 0.2} ${pts[0][1]}h0.4`));
      }
    }
    return `<svg viewBox="${viewBox}" aria-hidden="true">${rect(PAPER)}${outline}${[...lines].map(([c, s]) => `<path d="${s}" fill="none" stroke="${c}" stroke-width="0.5" stroke-linecap="square"/>`).join('')}</svg>`;
  };
  return { svg, viewBox, items: d.items, groups: d.groups, stats: d.stats, machines: d.machines, beltItem: d.beltItem, floors, thumbnail, belts: far.belts, details, level, fade };
}

/** 细节：按小块存着，要画哪块现拼；whole 是整张并成几笔的。first：图是照看这一层出的 */
function detailsOf({ sheet, floors, colorOf, pieces }, first) {
  const nx = Math.ceil(sheet.w / TILE) + 1;
  const ny = Math.ceil(sheet.h / TILE) + 1;
  const col = (x) => Math.floor((x - sheet.x) / TILE);
  const row = (y) => Math.floor((y - sheet.y) / TILE);
  const keyOf = (x, y) => Math.max(0, Math.min(ny - 1, row(y))) * nx + Math.max(0, Math.min(nx - 1, col(x)));
  /** 一列建筑按中心分进各小块 */
  const spread = (list) => {
    const m = new Map();
    for (const p of list) {
      const k = keyOf(p.x, p.y);
      (m.get(k) ?? m.set(k, []).get(k)).push(p);
    }
    return (k) => m.get(k)?.map((p) => p.draw()).join('') ?? '';
  };
  /** 一段折线按小块切开：到了块边上多连一格，隔壁那块接着画 */
  const cutRun = (pts, each, where = keyOf) => {
    for (let from = 0, i = 1; i < pts.length; i++) {
      if (where(...pts[i]) === where(...pts[from]) && i < pts.length - 1) continue;
      each(pts[from], lineOf(pts.slice(from, i + 1)));
      from = i;
    }
  };
  /** 一层带子分进各小块：每块同色的并成一笔。底下的纸色衬线单放一层，不盖住隔壁块的带子 */
  const spreadFloor = (floor, dashed, where = keyOf) => {
    const m = new Map();
    const at = (x, y) => {
      const k = where(x, y);
      return m.get(k) ?? m.set(k, { under: '', lines: new Map(), arrows: new Map(), rest: '' }).get(k);
    };
    const add = (map, c, s) => map.set(c, (map.get(c) ?? '') + s);
    for (const run of floor.runs) {
      const c = colorOf(run.itemId);
      const pts = runPoints(run);
      if (pts.length === 1) {
        at(...pts[0]).rest += `<rect x="${pts[0][0] - 0.17}" y="${pts[0][1] - 0.17}" width="0.34" height="0.34" fill="${c}"/>`;
        continue;
      }
      cutRun(pts, (p, s) => {
        const t = at(...p);
        t.under += s;
        add(t.lines, c, s);
      }, where);
      const cells = run.cells;
      for (let i = cells.length > 3 ? 2 : 1; i < cells.length; i += 6) add(at(...cells[i]).arrows, c, arrowOf(cells[i - 1], cells[i]));
    }
    const vias = new Set();
    for (const v of floor.vias) {
      const key = `${v.x},${v.y},${v.itemId}`;
      if (vias.has(key)) continue;
      vias.add(key);
      at(v.x, v.y).rest += viaShape(v.x, v.y, colorOf(v.itemId));
    }
    const dash = dashed ? ' stroke-dasharray="0.52 0.2"' : '';
    return [
      (k) => (m.get(k)?.under ? `<path d="${m.get(k).under}" fill="none" stroke="${PAPER}" stroke-width="0.52" stroke-linecap="square"/>` : ''),
      (k) => {
        const t = m.get(k);
        if (!t) return '';
        return [...t.lines].map(([c, s]) => `<path d="${s}" fill="none" stroke="${c}" stroke-width="0.3" stroke-linecap="square"${dash}/>`).join('') +
          [...t.arrows].map(([c, s]) => `<path d="${s}" fill="none" stroke="${c}" stroke-width="0.1"/>`).join('') + (where === keyOf ? t.rest : merge([t.rest]).shapes);
      },
    ];
  };
  const body = [spread([...pieces.boxes, ...pieces.extra]), spread(pieces.arms), spread(pieces.base)];
  const zoneArms = spread(pieces.zoneArms);
  const tops = spread(pieces.tops);
  const made = new Map();
  /** 看这一层时从下到上有哪几层：{ body 看高架时变淡的那几层, draw(小块) } */
  const layers = (level) => {
    if (made.has(level)) return made.get(level);
    const all = level === 'all';
    const out = body.map((draw) => ({ body: true, draw }));
    if (!all) {
      // 只看一层：别的层接着走的那几段画淡虚线，同布线图的单层图
      const m = new Map();
      for (const run of linkedRuns(floors, level))
        cutRun(runPoints(run), (p, s) => {
          const k = keyOf(...p);
          m.set(k, `${m.get(k) ?? ''}<path d="${s}" fill="none" stroke="${colorOf(run.itemId)}" stroke-width="0.12" stroke-opacity="0.65" stroke-dasharray="0.25 0.3"/>`);
        });
      out.push({ draw: (k) => m.get(k) ?? '' });
    }
    for (const f of floors) {
      if (!all && f.z !== level) continue;
      out.push(...spreadFloor(f, all && f.z > 0).map((draw) => ({ draw })));
      if (f.z === 0) out.push({ draw: zoneArms });
    }
    if (!(level > 0) || level === first) out.push({ draw: tops });
    made.set(level, out);
    return out;
  };
  /** 整张看的那一档：次序同 layers，每层并成几笔。body 是看高架时变淡的那几层（只拼一次），belts(level) 是换层要重拼的 */
  const whole = () => {
    const all = () => 0;
    const join = (list) => merge(list.map((p) => p.draw()));
    const words = ({ shapes, labels }) => `${shapes}<g class="bs-labels">${labels}</g>`;
    const body = [[...pieces.boxes, ...pieces.extra], pieces.arms, pieces.base].map((list) => words(join(list))).join('');
    const [arms, top] = [pieces.zoneArms, pieces.tops].map((list) => words(join(list)));
    const belts = (level) => {
      let s = '';
      if (level !== 'all') {
        const d = new Map();
        for (const run of linkedRuns(floors, level)) d.set(run.itemId, (d.get(run.itemId) ?? '') + lineOf(runPoints(run)));
        s += [...d].map(([item, p]) => `<path d="${p}" fill="none" stroke="${colorOf(item)}" stroke-width="0.12" stroke-opacity="0.65" stroke-dasharray="0.25 0.3"/>`).join('');
      }
      for (const f of floors) {
        if (level !== 'all' && f.z !== level) continue;
        s += spreadFloor(f, level === 'all' && f.z > 0, all).map((draw) => draw(0)).join('') + (f.z === 0 ? arms : '');
      }
      return s + (!(level > 0) || level === first ? top : '');
    };
    return { body, belts };
  };
  /** 取景框（图上的坐标）里有哪些小块 */
  const tilesIn = ({ x, y, width, height }) => {
    const out = [];
    for (let r = Math.max(0, row(y - REACH)); r <= Math.min(ny - 1, row(y + height + REACH)); r++)
      for (let c = Math.max(0, col(x - REACH)); c <= Math.min(nx - 1, col(x + width + REACH)); c++) out.push(r * nx + c);
    return out;
  };
  return { layers, whole, tilesIn, count: nx * ny };
}

/**
 * 接管放上页面的那张 svg。返回：
 *   onView(取景框, 每格几像素)：看图工具每次挪动、缩放后调（viewer.js 的 attach），换档、补小块、拿掉看不见的；
 *   setLevel(z)：只看一层（'all' 总览）；still()：拿去存图片的一份（整张看的那一档，带字）；maxScale：看图工具放到最大时每格几像素；
 *   near：每格不到这么多像素时，看图工具把整张当一张图片挪，不每帧重画（viewer.js 的 glide）
 */
export function mountSheet(svg, d) {
  const far = svg.querySelector('.bs-far');
  const near = svg.querySelector('.bs-near');
  const holder = svg.querySelector('.bs-layers');
  let level = d.level;
  let layers = null; // 细节各层：{ draw, node }
  let close = false;
  let labels = true; // 整张看时工厂上的字画着没有
  let seen = null; // 最近一次的取景框
  const on = new Map(); // 已经画着的小块 → 它在各层里的那几组
  const clear = () => {
    holder.replaceChildren();
    layers = null;
    on.clear();
  };
  const fill = (view) => {
    if (!layers) {
      layers = d.details.layers(level).map((l) => {
        const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        if (l.body) node.setAttribute('opacity', d.fade(level));
        holder.append(node);
        return { draw: l.draw, node };
      });
    }
    const want = new Set(d.details.tilesIn(view));
    for (const [k, nodes] of on) {
      if (want.has(k)) continue;
      for (const n of nodes) n.remove();
      on.delete(k);
    }
    for (const k of want) {
      if (on.has(k)) continue;
      const nodes = [];
      for (const { draw, node } of layers) {
        const html = draw(k);
        if (!html) continue;
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.innerHTML = html;
        node.append(g);
        nodes.push(g);
      }
      on.set(k, nodes);
    }
  };
  return {
    maxScale: MAX_CELL,
    near: NEAR,
    onView(view, scale) {
      seen = view;
      const legible = scale >= LABEL;
      if (legible !== labels) far.classList.toggle('bs-tiny', !(labels = legible));
      const now = scale >= NEAR;
      if (now) fill(view);
      if (now === close) return;
      close = now;
      far.style.display = now ? 'none' : '';
      near.style.display = now ? '' : 'none';
      if (!now) clear();
    },
    setLevel(z) {
      level = z;
      far.querySelector('.bs-belts').innerHTML = d.belts(z);
      far.querySelector('.bs-body').setAttribute('opacity', d.fade(z));
      clear();
      if (close) fill(seen);
    },
    still() {
      const copy = svg.cloneNode(false);
      for (const n of svg.children) if (n !== near) copy.append(n.cloneNode(true));
      const shown = copy.querySelector('.bs-far');
      shown.style.display = '';
      shown.classList.remove('bs-tiny');
      return copy;
    },
  };
}
