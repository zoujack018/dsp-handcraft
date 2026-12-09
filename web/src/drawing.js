import { factoryShape, stationShape, powerShape, deviceShape } from './building-shapes.mjs';
// 精确楼层切片：L1 对应 z=0；沿导出的逐格路径拆分，不按整段最高层猜测。
export const COLORS = ['#ffd166', '#f4978e', '#7fd1ae', '#9ad0f5', '#e8b4f8', '#c5e17a', '#ffb877', '#8ee3e0', '#f7a6c3', '#d9c3ff', '#b8f2a1', '#ffe3a3'];
const INK = '#e6f0ff';
const PAPER = '#112f52';
// 建筑按蓝图的画法：蓝底白线，不填色块。粗线是机器轮廓，细线是机壳、炉口、罐体；
// 轮廓就是规规矩矩的长方形（不出头），轮廓里面沿右边和下边排一道 45° 斜线的「手打阴影」，两头 45° 收口，阴影不出轮廓。
export const LINE = '#eef5ff'; // 轮廓（粗）
const MARK = '#ff4d4f'; // 不可行时出问题的工厂描的红框
export const FINE = '#a9c4e0'; // 机壳、中心标记（细）
const HEAVY = 0.085;
const MED = 0.05;
const THIN = 0.03;
const ARM = '#dbe8f7'; // 分拣器
// 选中一条线时，其他物品统一画成这一种灰蓝（不用半透明，免得黄色和底色混成橄榄色）
const DIM = '#3d5f84';
const SANS = '"DIN Alternate", "Bahnschrift", "PingFang SC", "Microsoft YaHei", sans-serif';
// 平面图里方形机器画多大（格）：熔炉、制造台按碰撞体，研究站碰撞体 4.5 格，略收一点
const FOOT = { smelter: 2.4, assembler: 3.2, lab: 4.3, fractionator: 2.4, ejector: 4.3 };
/** 平面图里机器的框：方形机器按 FOOT；化工厂按碰撞体 7 格宽、上方比下方多占一行（框中心往上挪半格）；对撞机按碰撞体 9×5 略收 */
export function footprint(g) {
  if (g.kind === 'chemical') return { w: (g.w ?? 8) - 0.4, h: (g.below ?? 1) + (g.above ?? 1) + 0.4, dy: ((g.above ?? 1) - (g.below ?? 1)) / 2 };
  if (g.kind === 'collider') return { w: (g.w ?? 10) - 0.4, h: (g.h ?? 5) - 0.4, dy: ((g.above ?? 2) - (g.below ?? 2)) / 2 };
  if (g.kind === 'silo') return { w: 8.6, h: 7.6, dy: Math.sign((g.above ?? 0) - (g.below ?? 0)) * 0.72 }; // 垂直发射井：碰撞体主体，往背面偏（正面两角不画）
  if (g.kind === 'receiver') return { w: 7.4, h: 7.4, dy: 0 }; // 射线接收站：盘面 7.48 格见方（离地 4.5 m，带子、分流器在底下）
  if (g.kind === 'exchanger') return { w: 6.2, h: 6.2, dy: 0 }; // 能量枢纽：主体 6.21 格见方（顶上 9.31 格、离地 5.6 m）
  if (g.kind === 'turret' || g.kind === 'collector') return { w: (g.w ?? 3) - 0.2, h: (g.h ?? 3) - 0.2, dy: g.dy ?? 0 }; // 炮阵、轨道采集器：模型给的建造盒外接框
  if (g.kind === 'accumulator' || g.kind === 'wireless') return { w: g.w ?? 2.2, h: g.h ?? 2.5, dy: 0 }; // 蓄电器、无线输电塔（密排阵列，grid.js 的 gridModel 给建造盒）
  if (g.kind === 'solar') return { w: 2.7, h: 2.7, dy: 0 }; // 太阳能板 2.79 格见方
  if (g.kind === 'generator') return { w: g.w ?? 6, h: g.h ?? 3, dy: g.dy ?? 0 }; // 燃料发电阵列：火电、聚变朝东 6.6 × 3.3，人造恒星 6.84 见方（fuel.js 的 fuelModel 给）
  if (g.kind === 'refinery') return { w: (g.w ?? 2.8) - 0.2, h: (g.h ?? 5.4) - 0.2, dy: g.shift?.[1] ?? 0 }; // 原油精炼厂：长条，往南偏（gamedata.js）
  const s = FOOT[g.kind] ?? 3;
  return { w: s, h: s, dy: 0 };
}
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const routeColor = (model, id) => COLORS[Object.keys(model.items).indexOf(String(id)) % COLORS.length] || INK;

/** 楼层按 z 分（取到 1e-3）：半层的带（z = 0.5、1.5…，docs/game-rules.md 第 38 条）单独一层 */
const zKey = (z) => Math.round((z ?? 0) * 1000) / 1000;

/**
 * 按 z 从小到大排的楼层：整数层 0..max(2, 最高层) 都有（空的也给），半层只在有格子时才有。
 * 坡（相邻两格位置不同、高度不同）不记升降点，连着的那一小段归高的那边：往上走时新的那段记 from（上一格），往下走时离开的那段记 to（下一格）；
 * 同一格里高度变了（原地升降、原地升半层）照旧记升降点 vias
 */
export function sliceRoutes(routes) {
  const levels = new Map();
  const ensure = (z) => {
    if (!levels.has(z)) levels.set(z, { z, runs: [], vias: [], items: new Set(), cells: new Set() });
    return levels.get(z);
  };
  for (const { itemId, cells } of routes) {
    let run = null;
    const viaKeys = new Set();
    for (let i = 0; i < cells.length; i++) {
      const [x, y] = cells[i];
      const z = zKey(cells[i][2]);
      const floor = ensure(z);
      floor.items.add(String(itemId));
      floor.cells.add(`${x},${y}`);
      const prev = cells[i - 1];
      const pz = prev ? zKey(prev[2]) : z; // 上一格的高度
      const slope = pz !== z && (prev[0] !== x || prev[1] !== y); // 坡：换了格又换了高度
      if (!run || run.z !== z) {
        if (slope && z < pz) run.to = [x, y]; // 往下走：坡那一小段归离开的那段
        // prev：同一条带换层之前的那一段（在别的层；带头那段是 null），单层图据此找别层接着走的那几段（linkedRuns）；往上走：坡那一小段归新的这段
        run = { z, itemId, cells: [], prev: run, ...(slope && z > pz ? { from: [prev[0], prev[1]] } : {}) };
        floor.runs.push(run);
      }
      if (!run.cells.length || run.cells.at(-1)[0] !== x || run.cells.at(-1)[1] !== y) run.cells.push([x, y, z]);
      if (pz !== z && !slope) {
        // 同一格里换了高度：升降节点在两层都标出；中间层只画节点，不把不相连的线拼起来。
        for (const [level, to] of [[pz, z], [z, pz]]) {
          const key = `${x},${y},${level},${to}`;
          if (viaKeys.has(key)) continue;
          viaKeys.add(key);
          ensure(level).vias.push({ x, y, itemId, to, direction: Math.sign(z - pz) });
        }
      }
    }
  }
  const top = Math.max(2, ...[...levels.keys()].map(Math.floor));
  for (let z = 0; z <= top; z++) ensure(z);
  return [...levels.values()].filter((f) => Number.isInteger(f.z) || f.cells.size).sort((a, b) => a.z - b.z);
}

/** 一段带画成折线的点：坡上接过来的那一格（from）、本层的格、坡下去的那一格（to），没有的不放 */
export const runPoints = (run) => [...(run.from ? [run.from] : []), ...run.cells, ...(run.to ? [run.to] : [])];

/**
 * 单看第 level 层时，本层的带在升降点前后接着走的别层那几段：本层每段往前、往后各找一段。
 * 竖着穿过某层的那一格（只有一格、前后都接着别的层）不算那层的带：往外找时跳过去接着找，本层的这种格也不往外找，
 * 免得看 L2 时把从 L2 穿过去的 L3、L4 整层都带出来。坡上只占一格的那几段（带 from / to）跳过去时也带上，虚线才连得上
 */
export function linkedRuns(floors, level) {
  const next = new Map(); // 每段 → 同一条带的下一段
  for (const f of floors) for (const r of f.runs) if (r.prev) next.set(r.prev, r);
  const out = new Set();
  for (const f of floors) {
    if (f.z !== level) continue;
    for (const run of f.runs) {
      if (run.cells.length === 1 && run.prev && next.has(run)) continue;
      for (const step of [(r) => r.prev, (r) => next.get(r)]) {
        for (let r = step(run); r && r.z !== level; r = step(r)) {
          if (r.cells.length > 1) {
            out.add(r);
            break;
          }
          if (r.from || r.to) out.add(r);
        }
      }
    }
  }
  return [...out];
}

const F3 = (n) => +n.toFixed(3);
const seg = (x1, y1, x2, y2, c, w, extra = '') => `<path d="M${F3(x1)} ${F3(y1)}L${F3(x2)} ${F3(y2)}" stroke="${c}" stroke-width="${w}" fill="none"${extra}/>`;
const ring = (x, y, r, c, w, fill = 'none') => `<circle cx="${F3(x)}" cy="${F3(y)}" r="${F3(r)}" fill="${fill}" stroke="${c}" stroke-width="${w}"/>`;
// 建筑的画法（工厂、物流站、供电、带上的小设备）在 building-shapes.mjs
export { factoryShape, stationShape, powerShape, deviceShape };
/**
 * 分拣器（机械臂的平面符号）：工厂一端 (fx, fy) 一个空心转轴圈，一根臂伸到所接那格带子的中心 (bx, by)，那里一个实心圆点是爪（压在带子上）；
 * 臂竖着（vertical）或横着。臂中间一个开口箭头指向搬运方向（out：从工厂搬到带子），放在带子前面半格的空当里（两条轨道之间、不被带子压住）；
 * 臂太短（1 格长、贴着工厂）就不画
 */
export function sorterShape(fx, fy, bx, by, out, c, vertical, bold = false) {
  const [af, ab, p] = vertical ? [fy, by, fx] : [fx, bx, fy];
  const d = Math.sign(ab - af) || 1;
  const k = out ? d : -d;
  const mid = ab - d * 0.5;
  const pt = (a, q) => (vertical ? `${F3(q)} ${F3(a)}` : `${F3(a)} ${F3(q)}`);
  const arrow = Math.abs(ab - af) > 0.62 ? `<path d="M${pt(mid - 0.08 * k, p - 0.13)}L${pt(mid + 0.06 * k, p)}L${pt(mid - 0.08 * k, p + 0.13)}" fill="none" stroke="${c}" stroke-width="${THIN * 1.4}"/>` : '';
  const aw = bold ? 0.12 : 0.06; // bold：不可行时出问题的分拣器（臂和爪都粗一号）
  const arm = vertical ? seg(p, af + d * 0.12, p, ab, c, aw) : seg(af + d * 0.12, p, ab, p, c, aw);
  return `${arm}${ring(fx, fy, bold ? 0.15 : 0.12, c, MED, PAPER)}<circle cx="${F3(bx)}" cy="${F3(by)}" r="${bold ? 0.15 : 0.11}" fill="${c}"/>${arrow}`;
}
/**
 * 一段带（pts：折线的点，图上坐标，坡上接着的那一格也在里面；cells：本层那几格）：底下一道纸色衬线把交叉的线隔开，上面照物品颜色，方头、尖角；
 * 固定间距加方向箭头（只放在本层的格上），短段也至少一个。只有一个点的画成小方块。width 线宽，plain 不画衬线和箭头（缩略图），dashed 画虚线（总览里高架的）
 */
export function runShape(pts, cells, c, { width = 0.3, plain = false, dashed = false } = {}) {
  if (pts.length === 1) return `<rect x="${pts[0][0] - 0.17}" y="${pts[0][1] - 0.17}" width="0.34" height="0.34" fill="${c}"/>`;
  const line = pts.map(([x, y]) => `${x},${y}`).join(' ');
  let s = plain ? '' : `<polyline points="${line}" fill="none" stroke="${PAPER}" stroke-width="0.52" stroke-linecap="square" stroke-linejoin="miter"/>`;
  s += `<polyline points="${line}" fill="none" stroke="${c}" stroke-width="${width}" stroke-linecap="square" stroke-linejoin="miter" ${dashed ? 'stroke-dasharray="0.52 0.2"' : ''}/>`;
  if (!plain) for (let i = cells.length > 3 ? 2 : 1; i < cells.length; i += 6) {
    const a = cells[i - 1], b = cells[i];
    const dx = b[0] - a[0], dy = -(a[1] - b[1]); // 往左走时 dy 是 -0，箭头写 rotate(-180)
    if (!Math.hypot(dx, dy)) continue;
    s += `<path d="M-0.22 -0.21L0.06 0L-0.22 0.21" transform="translate(${b[0]} ${b[1]}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI})" fill="none" stroke="${c}" stroke-width="0.10"/>`;
  }
  return s;
}
/** 同一格里换高度的升降点：小方块加「+」 */
export const viaShape = (x, y, c) => `<rect x="${x - 0.27}" y="${y - 0.27}" width="0.54" height="0.54" fill="${PAPER}" stroke="${c}" stroke-width="0.1"/><path d="M${x - 0.12} ${y}H${x + 0.12}M${x} ${y - 0.12}V${y + 0.12}" stroke="${c}" stroke-width="0.08"/>`;
/** 进出口：带子那一格外面一圈，原料入口（input）虚线、成品出口实线 */
export const portShape = (x, y, c, input) => `<circle cx="${x}" cy="${y}" r="0.46" fill="none" stroke="${c}" stroke-width="0.1" ${input ? 'stroke-dasharray="0.18 0.12"' : ''}/>`;

/** 建筑阴影的三档斜线（疏 -l、中、密 -d），画法里按 id、id-l、id-d 取 */
export const hatchDefs = (id) => [['-l', 0.17, 0.022], ['', 0.11, 0.03], ['-d', 0.075, 0.036]].map(([k, p, w]) => `<pattern id="${id}${k}" width="${p}" height="${p}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M${p / 2} 0V${p}" stroke="${FINE}" stroke-width="${w}"/></pattern>`).join('');
/**
 * 喷涂机的朝向（图上角度：0 朝右、90 朝下、180 朝左、270 朝上，机头指着下游）：给了 to（格坐标里从取料格指向喷涂机，y 朝上）按 to，
 * 给了 dir 就是这个角度，给了游戏的 yaw 按 yaw（0 朝北），都没有就看压着的那格带子往哪走
 */
const coaterDir = (dv, routes) => {
  const ang = (dx, dy) => (Math.round(Math.atan2(-dy, dx) * 180 / Math.PI) + 360) % 360;
  if (dv.to) return ang(dv.to[0], dv.to[1]);
  if (dv.dir != null) return dv.dir;
  if (dv.yaw != null) return (Math.round(dv.yaw / 90) * 90 + 270) % 360;
  for (const { cells } of routes || []) {
    const i = cells.findIndex(([x, y]) => x === dv.x && y === dv.y);
    if (i < 0) continue;
    const [a, b] = cells[i + 1] ? [cells[i], cells[i + 1]] : [cells[i - 1], cells[i]];
    if (a && b && (a[0] !== b[0] || a[1] !== b[1])) return ang(b[0] - a[0], b[1] - a[1]);
  }
  return 0;
};

// icon(物品编号)：原料入口旁边画的物品图标，返回以 (0, 0) 为中心、0.8 格见方的 SVG 标记（或 null）；页面给，不给就不画
export function drawingSvg(model, floors, { level = 0, focus = '', selected = '', buildings = true, sorters = true, power = false, mini = false, id = 'main', label = '产线布线图', icon = null, faults = null } = {}) {
  const W = model.width, H = model.height;
  // 竖排（model.rotated）：图在横排的坐标里画，最后整组顺时针转 90° 显示（和出出来的蓝图一致），字再各自转回来摆正
  const rot = !!model.rotated;
  const DW = rot ? H : W, DH = rot ? W : H;
  let spin = rot ? 90 : 0;
  const ox = model.origin?.x ?? 0, oy = model.origin?.y ?? 0;
  const X = (x) => x + ox + 0.5;
  const Y = (y) => H - y - oy - 0.5;
  const all = level === 'all';
  const shown = all ? floors : floors.filter((f) => f.z === level);
  const parts = [];
  const riders = []; // 骑在带子上的建筑（炮）：带子画完再画
  const hits = [];
  const title = (s) => mini ? '' : `<title>${escape(s)}</title>`;
  const dim = (itemId) => !!focus && String(itemId) !== focus;
  const attrs = (itemId) => `data-route-item="${itemId}"`;
  const tint = (itemId, c) => (dim(itemId) ? DIM : c);
  // 设备标号：A 12 一行，同大同色同粗细，字母和编号之间 0.12 个字宽的细空（比普通空格小一半：看得出分开、又不散）；
  // 按大写字母高度（约 0.7 个字号）垂直居中，所以基线在中心下 0.35 个字号
  const tag = (x, y, letter, num, size) =>
    `<text x="${x}" y="${F3(y + size * 0.35)}" fill="${LINE}" font-size="${size}" font-family='${SANS}' font-weight="500" text-anchor="middle"${spin ? ` transform="rotate(${-spin} ${x} ${y})"` : ''}>${escape(letter)}${num ? `<tspan dx="${F3(size * 0.12)}">${num}</tspan>` : ''}</text>`;
  // extra：另加的属性（熔炉编号描底色的那圈）
  const text = (x, y, value, size = 0.8, color = INK, weight = 400, extra = '') => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family='${SANS}' font-weight="${weight}" text-anchor="middle" dominant-baseline="central"${extra}${spin ? ` transform="rotate(${-spin} ${x} ${y})"` : ''}>${escape(value)}</text>`;
  parts.push(`<defs><pattern id="${id}-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#1b3d60" stroke-width="0.035"/></pattern><pattern id="${id}-major" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#${id}-grid)"/><path d="M5 0H0V5" fill="none" stroke="#294c70" stroke-width="0.055"/></pattern>${hatchDefs(`${id}-hatch`)}</defs>`);
  const hatch = `${id}-hatch`;
  const c0 = parts.length; // 从这里起是布局本身（竖排时整组转 90°）
  parts.push(`<rect width="${W}" height="${H}" fill="${PAPER}"/>`);
  if (!mini) parts.push(`<rect width="${W}" height="${H}" fill="url(#${id}-major)"/>`);
  // 每台工厂是同一个标号里的第几台（A1、A2…）：按看图的顺序数，从上往下一行行、每行从左往右。
  // 竖排整张顺时针转了 90°：屏幕上的上下是原来的 x、左右是原来的 y
  const nth = new Map(); // 组 → 各台的序号（和 centers 一一对应）
  {
    const all = [];
    for (const row of model.rows) for (const g of row.groups) if (g.letter && !g.store) g.centers.forEach((cx, i) => all.push({ g, i, cy: row.cy, cx }));
    all.sort((a, b) => (rot ? a.cx - b.cx || a.cy - b.cy : b.cy - a.cy || a.cx - b.cx));
    const count = new Map();
    for (const { g, i } of all) {
      const k = (count.get(g.letter) ?? 0) + 1;
      count.set(g.letter, k);
      (nth.get(g) || nth.set(g, []).get(g))[i] = k;
    }
  }
  if (buildings) {
    for (const [ri, row] of model.rows.entries()) for (const [gi, g] of row.groups.entries()) {
      const { w, h, dy } = footprint(g);
      for (const [i, cx] of g.centers.entries()) {
        const x = X(cx), y = Y(row.cy + dy);
        // 工厂约三层高（研究站每层 3 格高，叠几层就高几倍）：高过机器的楼层只剩一个虚线占地
        const levels = g.levels ?? 1;
        // 排进行里的储物仓（箱子供货）：和外面那种一样写「仓」（顶上放了配送器的画配送器，不写字），储液罐写「罐」，一叠多高按层数 × 每层抬多高
        const st = g.store;
        const above = !all && level >= (st ? Math.ceil(levels * (g.levelZ ?? 2)) : g.kind === 'lab' ? 3 * levels : 3);
        const num = nth.get(g)?.[i];
        // 原油精炼厂的圆头放在没有分拣器的那一头（两头都有画成长方）
        let round;
        if (g.kind === 'refinery') {
          const y0 = row.cy + dy - h / 2, y1 = row.cy + dy + h / 2;
          const ends = model.sorters.filter((so) => so.x1 == null && so.x >= cx - w / 2 - 0.01 && so.x <= cx + w / 2 + 0.01 && so.y0 >= y0 - 0.5 && so.y0 <= y1 + 0.5);
          const top = ends.some((so) => so.y1 > so.y0), bottom = ends.some((so) => so.y1 < so.y0);
          round = top && bottom ? 'none' : top ? 'bottom' : bottom ? 'top' : undefined;
        }
        const no = num ? ` · 编号 ${g.letter}${num}` : '';
        const hint = st ? `${g.factory}${st.dist ? ' + 物流配送器' : ''} · ${st.kind === 'in' ? '原料' : '成品'} ${g.item} · 叠 ${levels} 层` : g.kind === 'lab' ? `${g.item}${no} · ${g.factory} · 每叠 ${levels} 层` : `${g.item}${no} · ${g.factory} · 约三层体量示意`;
        // 单击工厂开小窗（app.js 的 renderMachine）：data-machine 是 行:组:第几台；储物仓照旧在线路简介框里写介绍
        (g.kind === 'turret' ? riders : parts).push(`<g class="factory"${g.recipe ? ` data-machine="${ri}:${gi}:${i}"` : ''}>${title(hint)}${factoryShape(st?.tank ? 'smelter' : g.kind, x, y, w, h, { letter: st ? (st.tank ? '罐' : st.dist ? '' : '仓') : g.letter, dist: !!st?.dist && !st.tank, num, mini, text, tag, hidden: above, hatch, levels, yaw: g.yaw, sub: g.factoryId === 2318 || g.factoryId === 2317 ? 'advanced' : g.sub, round })}</g>`);
      }
    }
    // 不可行时出问题的那几块（app.js 的 faultsOf：faults.bids 是块 ID）：每台外面描一圈红框
    if (faults?.bids.size && !mini)
      for (const row of model.rows)
        for (const g of row.groups) {
          if (!faults.bids.has(g.id)) continue;
          const { w, h, dy } = footprint(g);
          for (const cx of g.centers) parts.push(`<rect class="mark" x="${F3(X(cx) - w / 2 - 0.35)}" y="${F3(Y(row.cy + dy) - h / 2 - 0.35)}" width="${F3(w + 0.7)}" height="${F3(h + 0.7)}" fill="none" stroke="${MARK}" stroke-width="0.22" pointer-events="none"/>`);
        }
    // 箱子供货的储物仓、储液罐（plan/storage.js）：仓画成方框写「仓」（顶上放了物流配送器的画配送器，不写字），储液罐写「罐」
    for (const s of model.stores || []) {
      const [bw, bh] = { 2101: [2.4, 2.4], 2102: [4.4, 2.4], 2106: [3.5, 3.5] }[s.type] ?? [2.4, 2.4];
      const what = s.type === 2106 ? '储液罐' : s.type === 2101 ? '小型储物仓' : '大型储物仓';
      const hint = `${what}${s.dist ? ' + 物流配送器' : ''} · ${s.kind === 'in' ? '原料' : '成品'} ${model.items[s.itemId]?.name ?? model.items[100000 + s.itemId]?.name ?? ''} · 叠 ${s.layers} 层`;
      for (const [px, py] of s.tank ? [[s.tank.x, s.tank.y]] : s.boxes) {
        parts.push(`<g class="factory">${title(hint)}${factoryShape(s.tank ? 'smelter' : 'store', X(px), Y(py), bw - 0.3, bh - 0.3, { letter: s.tank ? '罐' : s.dist ? '' : '仓', dist: !!s.dist && !s.tank, mini, text, tag, hidden: !all && level >= 3, hatch })}</g>`);
      }
    }
    (model.stations || []).forEach((st, k) => {
      const x = X(st.x), y = Y(st.y);
      parts.push(`<g class="station" data-station="${k}">${title(`物流塔 ${k + 1} · 点一下看站口、存储，可以改供需和上限`)}${stationShape(x, y, `T${k + 1}`, { hatch, text, mini })}</g>`);
    });
  }
  if (buildings) for (const st of model.stationSites || []) {
    // 搜索中预留的物流站位置（打分时估的空地，搜索结束后才真正接站）：虚线八角轮廓
    const x = X(st.x), y = Y(st.y);
    const o = `M${x - 2.6} ${y - 3.4}H${x + 2.6}L${x + 3.4} ${y - 2.6}V${y + 2.6}L${x + 2.6} ${y + 3.4}H${x - 2.6}L${x - 3.4} ${y + 2.6}V${y - 2.6}Z`;
    parts.push(`<g class="station-site">${title('预留的物流站位置：搜索时按这里留空地，搜索结束后再真正接站，位置可能会变')}<path d="${o}" fill="none" stroke="${FINE}" stroke-width="${mini ? 0.2 : HEAVY}" stroke-dasharray="0.6 0.45"/>${mini ? '' : text(x, y, '站', 1.05, FINE, 500)}</g>`);
  }
  if (!mini && power && model.power) for (const n of model.power.nodes) parts.push(`<circle cx="${X(n.x)}" cy="${Y(n.y)}" r="${model.power.cover}" fill="rgba(255,214,102,0.035)" stroke="rgba(255,214,102,0.22)" stroke-width="0.06" stroke-dasharray="0.4 0.3"/>`);
  // 工厂的轮廓框（格坐标，y 向上），分拣器的转轴画在轮廓线上
  const boxes = [];
  for (const row of model.rows) for (const g of row.groups) {
    const { w, h, dy } = footprint(g);
    for (const cx of g.centers) boxes.push({ x0: cx - w / 2, x1: cx + w / 2, y0: row.cy + dy - h / 2, y1: row.cy + dy + h / 2 });
  }
  const pivotY = (so) => {
    const b = boxes.find((q) => so.x >= q.x0 - 0.01 && so.x <= q.x1 + 0.01 && so.y0 >= q.y0 - 0.5 && so.y0 <= q.y1 + 0.5);
    return b ? (so.y1 > so.y0 ? b.y1 : b.y0) : so.y0;
  };
  // 分拣器压在地面的带子上面、高架的带子下面：先画好，画完地面那层再放进去
  const sorterParts = [];
  if (!mini && (all || level === 0) && sorters) for (const so of model.sorters) {
    // 分拣器（机械臂的平面符号）：工厂一端一个空心转轴圈，一根臂伸到所接那格带子的中心，那里一个实心圆点是爪（压在带子上）；
    // 臂中间一个开口箭头指向搬运方向（取料朝工厂，出料朝带子）。平时浅色线，选中某个物品时接它的分拣器变成它的颜色
    const on = focus && String(so.itemId) === focus;
    const bad = !!faults?.sorters.has(`${so.bid}|${so.itemId}`); // 不可行时出问题的分拣器：红、粗一号
    const c = bad ? MARK : on ? routeColor(model, so.itemId) : dim(so.itemId) ? DIM : ARM;
    if (so.x1 != null) {
      // 横着的（研究站夹带的侧面分拣器，x1 是带子那一列）：转轴圈画在工厂轮廓的左边或右边上，臂横着伸到带子那格
      const b = buildings ? boxes.find((q) => so.x >= q.x0 - 0.5 && so.x <= q.x1 + 0.5 && so.y0 >= q.y0 - 0.01 && so.y0 <= q.y1 + 0.01) : null;
      const xf = X(b ? (so.x1 > so.x ? b.x1 : b.x0) : so.x), xb = X(so.x1), y = Y(so.y0);
      sorterParts.push(`<g ${attrs(so.itemId)}>${sorterShape(xf, y, xb, y, so.io === 'out', c, false, bad)}</g>`);
      continue;
    }
    const x = X(so.x), yf = Y(buildings ? pivotY(so) : so.y0), yb = Y(so.y1);
    sorterParts.push(`<g ${attrs(so.itemId)}>${sorterShape(x, yf, x, yb, so.io === 'out', c, true, bad)}</g>`);
  }
  // 单看一层时，本层的带在升降点前后接着走的别层那几段（linkedRuns）画在本层下面：照带的颜色，又淡又细的虚线，
  // 一眼能分出不是这一层的；只是示意，不带 route-hit、点不中。总览和缩略图不画
  if (!all && !mini) {
    const linked = linkedRuns(floors, level).map((run) => `<polyline points="${runPoints(run).map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="none" stroke="${tint(run.itemId, routeColor(model, run.itemId))}" stroke-width="0.12" stroke-opacity="0.65" stroke-dasharray="0.25 0.3"/>`);
    if (linked.length) parts.push(`<g class="linked-runs" pointer-events="none">${linked.join('')}</g>`);
  }
  // 蓝底套线将跨层交叉隔开；层内保持真实格点，绝不平移线路。
  for (const floor of shown) {
    if (floor.z > 0) parts.push(sorterParts.splice(0).join('')); // 地面那层画完了：分拣器接在后面，高架的带再压在上面
    parts.push(`<g data-level="${floor.z}">`);
    for (const [index, run] of floor.runs.entries()) {
      const runId = `${floor.z}:${index}`;
      const c = tint(run.itemId, routeColor(model, run.itemId));
      // 坡上接着的那一格（from / to）也连上：只有一格的段带着坡也画成折线
      const line = runPoints(run);
      const pts = line.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ');
      if (!mini) {
        const hitAttrs = `class="route-hit" data-route-run="${runId}" tabindex="0" role="button" aria-label="${escape(model.items[run.itemId]?.name)}，L${floor.z + 1}，${run.cells.length} 格，查看线路简介" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"`;
        if (line.length > 1) hits.push(`<polyline points="${pts}" ${hitAttrs}/>`);
        else hits.push(`<circle cx="${X(run.cells[0][0])}" cy="${Y(run.cells[0][1])}" r="0.12" ${hitAttrs}/>`);
      }
      parts.push(`<g ${attrs(run.itemId)}>${title(`${model.items[run.itemId]?.name} · L${floor.z + 1} · z=${floor.z}`)}`);
      const at = ([x, y]) => [X(x), Y(y)];
      parts.push(runShape(line.map(at), run.cells.map(at), c, { width: mini ? 0.5 : selected === runId ? 0.46 : 0.3, plain: mini, dashed: all && floor.z > 0 }));
      parts.push('</g>');
    }
    if (!mini) {
      const grouped = new Map();
      for (const via of floor.vias) {
        const key = `${via.x},${via.y},${via.itemId}`;
        if (!grouped.has(key)) grouped.set(key, { ...via, to: [] });
        grouped.get(key).to.push(via.to + 1);
      }
      for (const via of grouped.values()) {
        const x = X(via.x), y = Y(via.y), c = tint(via.itemId, routeColor(model, via.itemId));
        parts.push(`<g ${attrs(via.itemId)}>${title(`${model.items[via.itemId]?.name} · L${floor.z + 1} ↔ ${via.to.map((z) => `L${z}`).join(' / ')} · ${via.direction > 0 ? '上行' : '下行'}`)}${viaShape(x, y, c)}</g>`);
      }
    }
    parts.push('</g>');
  }
  parts.push(sorterParts.splice(0).join('')); // 单看 L1 时接在地面那层后面
  // 不可行时出问题的带子（faults.cells：物品:x,y,z）：带子本色上压一道红虚线（用户 12/09 挑的 B），连着的格连成一笔
  if (faults?.cells.size && !mini) {
    const lines = [];
    for (const route of model.routes || []) {
      let run = [];
      const flush = () => {
        if (run.length > 1) lines.push(`<polyline points="${run.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}"/>`);
        else if (run.length === 1) lines.push(`<rect x="${F3(X(run[0][0]) - 0.12)}" y="${F3(Y(run[0][1]) - 0.12)}" width="0.24" height="0.24" fill="${MARK}" stroke="none"/>`);
        run = [];
      };
      for (const p of route.cells) {
        const ok = faults.cells.has(`${route.itemId}:${p[0]},${p[1]},${p[2]}`) && (all || zKey(p[2]) === level);
        const prev = run.at(-1);
        if (!ok || (prev && Math.abs(prev[0] - p[0]) + Math.abs(prev[1] - p[1]) > 1)) flush();
        if (ok) run.push(p);
      }
      flush();
    }
    if (lines.length) parts.push(`<g class="fault-belts" fill="none" stroke="${MARK}" stroke-width="0.16" stroke-dasharray="0.42 0.3" stroke-linecap="butt" stroke-linejoin="miter" pointer-events="none">${lines.join('')}</g>`);
  }
  parts.push(riders.join('')); // 炮骑在弹药带上（游戏里带子从炮底下穿过）：画在带子上面，不让带子压着炮
  // 分馏阵列里的小设备（压在带子上）：自动集装机是小方框里三道横线（叠起来），四向分流器是方框加十字，喷涂机是菱形
  if (!mini && (all || level === 0)) for (const dv of model.devices || []) {
    const x = X(dv.x), y = Y(dv.y);
    const name = { piler: '自动集装机', splitter: '四向分流器', coater: '喷涂机' }[dv.kind] ?? dv.kind;
    parts.push(`<g class="device">${title(name)}${deviceShape(dv.kind, x, y, dv.kind === 'coater' ? coaterDir(dv, model.routes) : 0)}</g>`);
  }
  if (!mini && model.power && (all || level === 0 || power)) for (const n of model.power.nodes) {
    parts.push(`<g>${title(model.power.name)}${powerShape(X(n.x), Y(n.y), model.power.size)}</g>`);
  }
  const marks = []; // 原料入口的物品图标：等标尺画完再放，压在标尺上面
  if (!mini) for (const route of model.routes || []) {
    for (const [enabled, p, kind] of [[route.inPort, route.cells[0], '原料入口'], [route.outPort, route.cells.at(-1), '成品出口']]) {
      if (!enabled || !p || (!all && zKey(p[2]) !== level)) continue;
      const x = X(p[0]), y = Y(p[1]);
      const bp = rot ? [p[1] + oy, W - 1 - (p[0] + ox)] : [p[0] + ox, p[1] + oy]; // 提示里的坐标按出出来的蓝图说
      parts.push(`<g ${attrs(route.itemId)}>${title(`${kind} · ${model.items[route.itemId]?.name} · (${bp[0]}, ${bp[1]})`)}${portShape(x, y, tint(route.itemId, routeColor(model, route.itemId)), kind === '原料入口')}</g>`);
      // 原料入口旁边的物品图标（只有带子、箱子送料才有入口，物流站没有）：口在左右边上（或往里一格）就放到图框外面、贴着框，
      // 在图里面的（箱子的出口）放在圈上面；竖排时转回来摆正
      const g = kind === '原料入口' && icon?.(route.itemId);
      if (!g) continue;
      const edge = x <= 1.5 || x >= W - 1.5;
      const ix = !edge ? x : x < W / 2 ? -0.55 : W + 0.55, iy = edge ? y : y - 0.95;
      marks.push(`<g class="port-icon" ${attrs(route.itemId)} transform="translate(${F3(ix)} ${F3(iy)})${spin ? ` rotate(${-spin})` : ''}">${title(`原料入口 · ${model.items[route.itemId]?.name}`)}<rect x="-0.5" y="-0.5" width="1" height="1" fill="${PAPER}" stroke="${FINE}" stroke-width="0.04"/>${g}</g>`);
    }
  }
  const turn = `matrix(0 1 -1 0 ${H} 0)`; // 横排坐标 (u, v) → 显示坐标 (H − v, u)：顺时针转 90°
  if (rot) {
    const inner = parts.splice(c0);
    parts.push(`<g transform="${turn}">${inner.join('')}</g>`);
    spin = 0;
  }
  // 外框、尺寸线、标尺都按显示出来的宽长画
  {
    const W = DW, H = DH;
  parts.push(`<rect width="${W}" height="${H}" fill="none" stroke="#82a2c3" stroke-width="0.07"/>`);
  if (!mini) {
    parts.push(`<g class="dimension-lines" fill="none" stroke="#8cadd0" stroke-width="0.05"><path d="M0 -0.4V-1.35M${W} -0.4V-1.35M0 -1.35H${W}M-0.2 -1.1L0.2 -1.6M${W - 0.2} -1.1L${W + 0.2} -1.6M${W + 0.4} 0H${W + 1.35}M${W + 0.4} ${H}H${W + 1.35}M${W + 1.35} 0V${H}M${W + 1.1} -0.2L${W + 1.6} 0.2M${W + 1.1} ${H - 0.2}L${W + 1.6} ${H + 0.2}"/></g>`);
    // 总宽、总长（161x 那种）比标尺数字大，全图时也看得清：一般 1 格高，大图跟着长，最多 1.8 格（再大出图边）；
    // 底下那块纸色把尺寸线断开，宽度跟着字
    const ds = Math.min(1.8, Math.max(1, Math.max(W, H) / 90)), dm = F3(ds * 2.6 + 1.2);
    parts.push(`<rect x="${F3(W / 2 - dm / 2)}" y="-1.9" width="${dm}" height="1" fill="${PAPER}"/>${text(W / 2, -1.35, `${W}x`, F3(ds), '#bfd5ec')}<g transform="translate(${W + 1.35} ${H / 2}) rotate(-90)"><rect x="${F3(-dm / 2)}" y="-0.5" width="${dm}" height="1" fill="${PAPER}"/>${text(0, 0, `${H}x`, F3(ds), '#bfd5ec')}</g>`);
    // 标尺直接使用蓝图坐标，origin 只用于几何映射，避免二次平移。
    const ticks = [];
    for (let x = 0; x < W; x++) ticks.push(`M${x + 0.5} ${H}v${x % 5 === 0 ? 0.24 : 0.1}`);
    for (let y = 0; y < H; y++) ticks.push(`M0 ${H - y - 0.5}h-${y % 5 === 0 ? 0.24 : 0.1}`);
    parts.push(`<path d="${ticks.join('')}" fill="none" stroke="#8cadd0" stroke-width="0.04"/>`);
    for (let x = 0; x < W; x += 5) parts.push(text(x + 0.5, H + 0.95, x, 0.62, '#a1bcd8'));
    for (let y = 0; y < H; y += 5) parts.push(text(-0.85, H - y - 0.5, y, 0.62, '#a1bcd8'));
  }
  }
  if (marks.length) parts.push(rot ? `<g transform="${turn}">${marks.join('')}</g>` : marks.join(''));
  const hitLayer = rot && hits.length ? `<g transform="${turn}">${hits.join('')}</g>` : hits.join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${mini ? `-0.6 -0.6 ${DW + 1.2} ${DH + 1.2}` : `-2 -2.3 ${DW + 4.3} ${DH + 4.3}`}" ${mini ? 'aria-hidden="true"' : `role="group" aria-label="${escape(label)}，${DW} 乘 ${DH} 格"`}>${parts.join('')}${hitLayer}</svg>`;
}
