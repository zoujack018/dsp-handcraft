// 大图复用同一份矢量线稿。物流站、升降点、线号原样保留，字单放一组，每格不到 LABEL 像素时藏起来。
// 预览器从每格 NEAR 像素起，在工厂和物流站之间逐块补工厂的点击区域。平移时只换进出画面的块。
// 生成器的中图（MID_SHEET）保留整图的点击区域，详情卡片仍取局部的逐件画法（details.layers）。
// 每样东西怎么画不另写：把图纸模型切成只剩这一样，交给 sheet.js 的 sheetSvg（普通图的输出一字不动）。
// 带子是例外：一条带要按小块切开，这里照 sheet.js 的样子另画（一层一样物品一组 .rn，里面 .u 衬线、.l 线、.ad/.an 箭头），
// 类和变量同普通图，canvas.css 的白天夜里、dimFloors 的看单层照样管用
import { sheetSvg, bulletSvg, lineVar } from './sheet.js';
import { runPoints } from '../../src/drawing.js';

/** 多少个建筑以上改用这里的画法（同旧版；平常的图最多一万出头，照旧） */
export const BIG_SHEET = 20000;
/**
 * 生成器里多少个建筑以上改用「并成几笔、拖动缩放只挪画好的那张」（用户 12/25「满载模式……会卡顿在放大图的时候」）：
 * 照平常那样，480 台的满载图有 2.3 万个元素，放大一帧要一百多毫秒
 */
export const MID_SHEET = 1000;
/** 每格多少像素以上能点工厂 */
export const NEAR = 12;
/** 每格不到多少像素就不画工厂上的字 */
export const LABEL = 3;
/** 细节按多大一块补（格） */
const TILE = 16;
/** 最宽的建筑从中心往外伸这么多格：取景框往外多补一圈，边上的不缺半个 */
const REACH = 9;
/** 放到最大时每格多少像素 */
const MAX_CELL = 64;

const F3 = (v) => Math.round(v * 1000) / 1000;
const SHAPES = new Set(['path', 'circle', 'rect', 'polyline', 'polygon', 'line']);
const TOKEN = /<text\b[^]*?<\/text>|<title>[^]*?<\/title>|<(\/?)([a-z]+)\b([^>]*?)(\/?)>/g;
const num = (attrs, k, d = NaN) => {
  const m = new RegExp(` ${k}="([^"]*)"`).exec(attrs);
  return m ? Number(m[1]) : d;
};
const drop = (attrs, keys) => attrs.replace(new RegExp(` (?:${keys})="[^"]*"`, 'g'), '');
const pointsOf = (attrs) => (/ points="([^"]*)"/.exec(attrs)?.[1].trim().split(/\s+/) ?? []).map((p) => p.split(',').map(Number));

/** 带 translate(…) rotate(…) 的折线（分拣器夜里的小箭头）：算成图上的坐标；别的变换、带弧线的拆不开，回 null */
function bake(d, transform) {
  const t = /^translate\((-?[\d.e-]+)[ ,]+(-?[\d.e-]+)\)(?: rotate\((-?[\d.e-]+)\))?$/.exec(transform.trim());
  if (!t) return null;
  const steps = [...d.matchAll(/([ML])\s*(-?[\d.e-]+)[ ,](-?[\d.e-]+)\s*/g)];
  if (steps.map((s) => s[0]).join('') !== d) return null;
  const [tx, ty, deg = 0] = t.slice(1).map((v) => Number(v ?? 0));
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return steps.map(([, op, x, y]) => `${op}${F3(tx + x * c - y * s)} ${F3(ty + x * s + y * c)}`).join('');
}

/** 一个图形的轨迹和别的属性（同样的能并成一笔）；画不成一条轨迹的回 null */
function traceOf(name, attrs) {
  let d = null, rest = attrs;
  if (name === 'path') {
    d = / d="([^"]*)"/.exec(attrs)?.[1] ?? null;
    rest = drop(attrs, 'd');
    const t = / transform="([^"]*)"/.exec(attrs);
    if (d && t) {
      d = bake(d, t[1]);
      rest = drop(rest, 'transform');
    }
  } else if (/ transform=/.test(attrs)) return null;
  else if (name === 'circle') {
    const [x, y, r] = [num(attrs, 'cx', 0), num(attrs, 'cy', 0), num(attrs, 'r')];
    d = `M${F3(x - r)} ${y}a${r} ${r} 0 1 0 ${F3(2 * r)} 0a${r} ${r} 0 1 0 ${F3(-2 * r)} 0Z`;
    rest = drop(attrs, 'cx|cy|r');
  } else if (name === 'rect') {
    if (/ r[xy]=/.test(attrs)) return null;
    const [x, y, w, h] = [num(attrs, 'x', 0), num(attrs, 'y', 0), num(attrs, 'width'), num(attrs, 'height')];
    d = `M${x} ${y}h${w}v${h}h${-w}Z`;
    rest = drop(attrs, 'x|y|width|height');
  } else if (name === 'line') {
    d = `M${num(attrs, 'x1', 0)} ${num(attrs, 'y1', 0)}L${num(attrs, 'x2', 0)} ${num(attrs, 'y2', 0)}`;
    rest = drop(attrs, 'x1|y1|x2|y2');
  } else if (name === 'polyline' || name === 'polygon') {
    const pts = pointsOf(attrs);
    if (!pts.length) return null;
    d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('') + (name === 'polygon' ? 'Z' : '');
    rest = drop(attrs, 'points');
  }
  return d && !/NaN/.test(d) ? [rest.trim(), d] : null;
}

/** 外面那层组里管样子的：类和样式（data-machine 这类不管样子，并掉） */
const ctxOf = (attrs) => [/ class="[^"]*"/, / style="[^"]*"/].map((re) => re.exec(attrs)?.[0] ?? '').join('');
/** 照记下的外层把里面的包起来 */
const wrap = (ctx, inner) => (ctx ? ctx.split('|').reduceRight((s, a) => `<g${a}>${s}</g>`, inner) : inner);

/**
 * 一层里互不压着的一堆东西（每样一段 SVG）并成几笔：同一种笔画、外层也一样的接在一起。一样东西里谁先画谁后画不变：
 * 它的每一笔只往后找一样的，找不到就新开一笔。返回 { shapes, labels 字单放, raw 原样留着的 }。
 * 能点的物流站、升降点、线号、带透明度的、有拆不开的图形的，原样留着
 */
export function merge(parts) {
  const strokes = [];
  const labels = new Map();
  let raw = '';
  for (const part of parts) {
    if (/ data-station=| opacity=| class="(?:via|bul)"/.test(part)) {
      raw += part;
      continue;
    }
    const found = [], words = [], stack = [];
    let ok = true;
    for (const [all, close, name, attrs, self] of part.matchAll(TOKEN)) {
      const ctx = stack.filter(Boolean).join('|');
      if (!name) {
        if (all.startsWith('<text')) words.push([ctx, all]);
        continue;
      }
      if (name === 'g') {
        if (close) stack.pop();
        else if (!self) stack.push(ctxOf(attrs));
        continue;
      }
      const trace = !close && SHAPES.has(name) ? traceOf(name, attrs) : null;
      if (!trace) {
        ok = false;
        break;
      }
      found.push([ctx, ...trace]);
    }
    if (!ok) {
      raw += part;
      continue;
    }
    let at = 0;
    for (const [ctx, style, d] of found) {
      while (at < strokes.length && (strokes[at].style !== style || strokes[at].ctx !== ctx)) at++;
      if (at === strokes.length) strokes.push({ ctx, style, d: [] });
      strokes[at].d.push(d);
    }
    for (const [ctx, w] of words) labels.set(ctx, (labels.get(ctx) ?? '') + w);
  }
  // 挨着的几笔外层一样的，包在同一组里
  let shapes = '';
  for (let i = 0; i < strokes.length;) {
    let inner = '', j = i;
    for (; j < strokes.length && strokes[j].ctx === strokes[i].ctx; j++) inner += `<path d="${strokes[j].d.join('')}"${strokes[j].style ? ` ${strokes[j].style}` : ''}/>`;
    shapes += wrap(strokes[i].ctx, inner);
    i = j;
  }
  return { shapes, raw, labels: [...labels].map(([ctx, w]) => wrap(ctx, w)).join('') };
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
/** 一段折线按小块切开：到了块边上多连一格，隔壁那块接着画 */
function cutRun(pts, where, each) {
  for (let from = 0, i = 1; i < pts.length; i++) {
    if (where(...pts[i]) === where(...pts[from]) && i < pts.length - 1) continue;
    each(pts[from], lineOf(pts.slice(from, i + 1)));
    from = i;
  }
}
/** 箭头（同 sheet.js 的 floorRuns）：白天的画在 b 那格，夜里的画在 a、b 中间，朝 a → b，算成图上的坐标 */
const DAY = [[-0.2, -0.24], [0.08, 0], [-0.2, 0.24]];
const NIGHT = [[-0.14, -0.13], [0, 0], [-0.14, 0.13]];
function arrowOf(shape, [x, y], a, b) {
  const n = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[0] - a[0]) / n, v = (b[1] - a[1]) / n;
  return shape.map(([p, q], i) => `${i ? 'L' : 'M'}${F3(x + p * u - q * v)} ${F3(y + p * v + q * u)}`).join('');
}

/**
 * 一层带子按小块分（where(x, y) → 第几块）：每块里同一样物品的并成一组 .rn（属性同 sheet.js），升降点原样。回 (第几块) => 那块的 SVG
 */
function floorOf(m, fl, where, one) {
  const tiles = new Map();
  const tile = (x, y) => {
    const k = where(x, y);
    return tiles.get(k) ?? tiles.set(k, { items: new Map(), vias: '' }).get(k);
  };
  const of = (t, item) => t.items.get(item) ?? t.items.set(item, { line: '', ad: '', an: '' }).get(item);
  for (const run of fl.runs) {
    const pts = runPoints(run);
    if (pts.length < 2) continue;
    cutRun(pts, where, (p, d) => { of(tile(...p), run.itemId).line += d; });
    for (let i = 3; i < pts.length - 1; i += 6) {
      const [a, b, e] = [pts[i - 1], pts[i], pts[i + 1]];
      if (b[0] - a[0] !== e[0] - b[0] || b[1] - a[1] !== e[1] - b[1]) continue;
      const t = of(tile(b[0], b[1]), run.itemId);
      t.ad += arrowOf(DAY, b, a, b);
      t.an += arrowOf(NIGHT, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a, b);
    }
  }
  const seen = new Set();
  for (const v of fl.vias) {
    const key = `${v.x},${v.y},${v.itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tile(v.x, v.y).vias += one('floors', { z: fl.z, runs: [], vias: [v] });
  }
  const up = fl.z > 0 ? ' up' : '';
  return (k) => {
    const t = tiles.get(k);
    if (!t) return '';
    let s = '';
    for (const [item, x] of t.items) {
      s += `<g class="rn${up}" data-item="${item}" data-z="${fl.z}" style="--c:${lineVar(m.items, item)}">`
        + `${x.line ? `<path class="u" d="${x.line}"/><path class="l" d="${x.line}"/>` : ''}${x.ad ? `<path class="ad" d="${x.ad}"/>` : ''}${x.an ? `<path class="an" d="${x.an}"/>` : ''}</g>`;
    }
    return s + t.vias;
  };
}

/** 图纸模型（sheet.js 的 sheetModel）→ 从下到上一层层：每样东西在哪、怎么画（同 sheetSvg 的先后） */
function layersOf(m) {
  const blank = { machines: [], others: [], stations: [], floors: [], sorters: [], devices: [], power: [], ends: [], items: m.items, pick: m.pick };
  const one = (k, x) => sheetSvg({ ...blank, [k]: [x] });
  const at = (x, y, draw) => ({ x, y, draw });
  const parts = (k, x, y) => m[k].map((o) => at(o[x], o[y], () => one(k, o)));
  // 分拣器一段里先是臂，最后是落点的星（星在最上面一层）
  const half = (so, star) => {
    const s = one('sorters', so), cut = s.lastIndexOf('<g class="st">');
    return star ? s.slice(cut) : s.slice(0, cut);
  };
  const used = new Set();
  const bullets = m.ends.filter((e) => !used.has(e.cell.join()) && used.add(e.cell.join())).map((e) => at(e.cell[0], e.cell[1], () => bulletSvg(m, e)));
  const ground = m.floors.find((f) => f.z === 0);
  // 点得到的地方（生成器，m.pick）：工厂、带子并成一笔以后点不出是哪台、哪条，另放一层不上色的，属性同 sheet.js（web/src/viewer.js 认）
  const machines = [...m.machines, ...m.others].map((o) => at(o.cx, o.cy, () => `<rect class="hit" data-machine="${o.index}" x="${F3(o.cx - o.w / 2)}" y="${F3(o.cy - o.h / 2)}" width="${F3(o.w)}" height="${F3(o.h)}"/>`));
  const hits = !m.pick ? [] : [
    ...machines,
    ...m.floors.flatMap((fl) => fl.runs.map((run) => [run, runPoints(run)]).filter(([run, pts]) => run.beltId != null && pts.length > 1)
      .map(([run, pts]) => at(pts[0][0], pts[0][1], () => `<path class="hit" data-route-run="${run.beltId}:${fl.z}:${run.cells.length}" d="${lineOf(pts)}"/>`))),
  ];
  // 进出口旁边的物品图标：生成器的才画（同 sheet.js），两万个建筑以上的预览器不画
  const ports = !m.pick ? [] : (m.ports ?? []).filter((p) => p.href).map((p) => at(p.at[0], p.at[1], () => one('ports', p)));
  return { one, machines, layers: [
    { parts: [...parts('machines', 'cx', 'cy'), ...parts('others', 'cx', 'cy')], merge: true },
    { parts: parts('stations', 'x', 'y') },
    ...(ground ? [{ floor: ground }] : []),
    { parts: m.sorters.map((so) => at((so.fx + so.ex) / 2, (so.fy + so.ey) / 2, () => half(so, false))), merge: true },
    { parts: parts('devices', 'x', 'y'), merge: true },
    ...m.floors.filter((f) => f.z > 0).map((floor) => ({ floor })),
    { parts: parts('power', 'x', 'y'), merge: true },
    { parts: m.sorters.map((so) => at(so.ex, so.ey, () => half(so, true))), merge: true },
    ...(hits.length ? [{ parts: hits }] : []),
    { parts: bullets },
    ...(ports.length ? [{ parts: ports }] : []),
  ] };
}

/**
 * 图纸模型 → 大图：svg（放进 <svg class="nx-sheet"> 的，点击区域空着，放上页面以后交给 mountSheet）、
 * far（整张看那一档，放大镜用）、details（细节按小块现拼）
 */
export function bigSheet(m) {
  const { one, machines, layers } = layersOf(m);
  const { x0, y0, w, h } = m.bounds;
  const nx = Math.ceil(w / TILE) + 1, ny = Math.ceil(h / TILE) + 1;
  const col = (x) => Math.floor((x - x0) / TILE), row = (y) => Math.floor((y - y0) / TILE);
  const keyOf = (x, y) => Math.max(0, Math.min(ny - 1, row(y))) * nx + Math.max(0, Math.min(nx - 1, col(x)));
  /** 一列东西按中心分进各小块 */
  const spread = (list) => {
    const tiles = new Map();
    for (const p of list) {
      const k = keyOf(p.x, p.y);
      (tiles.get(k) ?? tiles.set(k, []).get(k)).push(p);
    }
    return (k) => tiles.get(k)?.map((p) => p.draw()).join('') ?? '';
  };
  const chunks = layers.map((l) => {
    if (l.floor) return floorOf(m, l.floor, () => 0, one)(0);
    const drawn = l.parts.map((p) => p.draw());
    if (!l.merge) return drawn.join('');
    const { shapes, raw, labels } = merge(drawn);
    return shapes + raw + (labels ? `<g class="bs-labels">${labels}</g>` : '');
  });
  const far = chunks.join('');
  let near = null;
  const details = {
    // 生成器的整图已经有点击区域。预览器只给能看到的工厂补区域，不构造整张图的细节索引。
    hits: m.pick ? null : spread(machines),
    /** 局部详情图各层：(第几块) => 那块在这一层的 SVG（第一次查看时才拼） */
    layers: () => (near ??= layers.map((l) => (l.floor ? floorOf(m, l.floor, keyOf, one) : spread(l.parts)))),
    /** 取景框（图上的坐标）里有哪些小块 */
    tilesIn: ({ x, y, width, height }) => {
      const out = [];
      for (let r = Math.max(0, row(y - REACH)); r <= Math.min(ny - 1, row(y + height + REACH)); r++)
        for (let c = Math.max(0, col(x - REACH)); c <= Math.min(nx - 1, col(x + width + REACH)); c++) out.push(r * nx + c);
      return out;
    },
    count: nx * ny,
  };
  // 第一层是机器。站、带子和线号在点击区域上方，维持原来的遮挡顺序。
  const slots = '<g class="bs-near" style="display:none"></g>';
  const svg = `<g class="bs-far">${m.pick ? far : chunks[0] + slots + chunks.slice(1).join('')}</g>`;
  return { svg, far, details };
}

/** 预览器。只增删透明的点击区域，避免在第一次放大或导出时切换整套图形。 */
export function mountSheet(svg, d) {
  const ink = mountWhole(svg, true);
  const near = svg.querySelector('.bs-near');
  const tiles = new Map();
  return {
    ...ink,
    vector: true,
    near: NEAR,
    onView(view, scale) {
      ink.onView(view, scale);
      if (scale < NEAR) {
        if (tiles.size) {
          near.style.display = 'none';
          near.replaceChildren();
          tiles.clear();
        }
        return;
      }
      const want = new Set(d.details.tilesIn(view));
      for (const [k, node] of tiles) {
        if (want.has(k)) continue;
        node.remove();
        tiles.delete(k);
      }
      for (const k of want) {
        if (tiles.has(k)) continue;
        const html = d.details.hits(k);
        if (!html) continue;
        const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        node.innerHTML = html;
        near.append(node);
        tiles.set(k, node);
      }
      const display = tiles.size ? '' : 'none';
      if (near.style.display !== display) near.style.display = display;
    },
    whole() {
      const restore = ink.whole(), display = near.style.display;
      near.style.display = 'none';
      return () => {
        restore();
        near.style.display = display;
      };
    },
  };
}

/**
 * 大图上的工厂编号和线号。只把画面附近的块挂在 SVG 里。只隐藏整个组，在滚轮缩放时浏览器仍会为
 * 鼠标下的 SVG 重排组内的字。块移走后留着，挪回来直接接上。站保持原位，键盘随时能跳转。
 */
function labelTiles(svg) {
  const tiles = [];
  function group(parent, items, lineNumbers) {
    const groups = new Map();
    for (const item of items) {
      const word = lineNumbers ? item.querySelector('text') : item;
      if (!word) continue;
      const x = Math.floor(Number(word.getAttribute('x')) / TILE) * TILE;
      const y = Math.floor(Number(word.getAttribute('y')) / TILE) * TILE;
      if (!Number.isFinite(x + y)) continue;
      const key = `${x},${y}`;
      if (!groups.has(key)) {
        const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        groups.set(key, node);
        tiles.push({ x, y, node, parent, lineNumbers });
      }
      groups.get(key).append(item);
    }
  }
  // 工厂编号在各自的原图层内，线号是预览器的最上层。原有颜色、悬停提示和昼夜切换都跟着走。
  for (const labels of svg.querySelectorAll('.bs-labels')) group(labels, labels.querySelectorAll(':scope > text[x][y]'), false);
  group(svg.querySelector('.bs-far'), svg.querySelectorAll('.bs-far > .bul'), true);
  return (view, scale) => {
    // 低于识字倍率时，预留以当前中心放到 LABEL 后会看到的区域，避免在门槛处一次排几千个字。
    const trim = view ? Math.max(0, 1 - scale / LABEL) / 2 : 0;
    for (const { x, y, node, parent, lineNumbers } of tiles) {
      const w = (lineNumbers ? 0 : trim) * (view?.width ?? 0) - REACH;
      const h = (lineNumbers ? 0 : trim) * (view?.height ?? 0) - REACH;
      const inside = !view || (x + TILE >= view.x + w && y + TILE >= view.y + h
        && x <= view.x + view.width - w && y <= view.y + view.height - h);
      if (inside && !node.parentNode) parent.append(node);
      if (!inside && node.parentNode) node.remove();
    }
  };
}

/** 合并笔画的图共用文字开关，复制整图时临时显示所有编号 */
export function mountWhole(svg, tiledLabels = false) {
  const update = tiledLabels ? labelTiles(svg) : null;
  let last = null;
  const far = svg.querySelector('.bs-far');
  let labels = true;
  return {
    maxScale: MAX_CELL,
    near: Infinity,
    onView(view, scale) {
      if (update) {
        last = { view, scale };
        update(view, scale);
      }
      const legible = scale >= LABEL;
      if (legible !== labels) far.classList.toggle('bs-tiny', !(labels = legible));
    },
    whole() {
      far.classList.toggle('bs-tiny', false);
      update?.();
      return () => {
        if (last) update(last.view, last.scale);
        far.classList.toggle('bs-tiny', !labels);
      };
    },
  };
}
