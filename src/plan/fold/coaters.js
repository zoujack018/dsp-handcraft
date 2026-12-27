// 喷涂机组、自动集装机找地方。机组原来在哪（跟着行、跟着站挪过去）就先试哪，占着就一圈圈往外找最近的空处。
//
// 一台喷涂机骑在一条货带上（高度 k），背后那格高一层（k + 2）横过一条增产剂带。所以货带要直着穿过它：前后各一格都得空，
// 再往外一格也得走得出去；增产剂那条要从一组的头上直着穿过，两头都得有出口。
import { PILER_OVER } from '../../rules/piler.js';
import { hitsMachine } from './boxes.js';
import { COATER, PILER, SPLITTER } from './common.js';

const AROUND = [];
for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) AROUND.push([x, y, Math.abs(x) + Math.abs(y) * 1.05]);
AROUND.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
const FAR = 14;

/**
 * 给每组找地方，占住格子，写进 site.groupAt、site.coatAt。跟着站走的先放。
 * spots：组 → { skip 跳过前几个能放的, flip 增产剂带反着走, lift 先试高处 }，走不通时搜索换着花样给。
 * 有一组放不下就返回 { ok: false, why, at, stuckGroup }
 */
export function placeCoaters(site, spots) {
  const { P, V } = site;
  const order = [...P.groups].sort((a, b) => (a.station == null) - (b.station == null) || a.id - b.id);
  for (const g of order) {
    const m0 = g.members[0];
    const x0 = g.x;
    const y0 = g.station == null ? Math.round(V.map(m0.y)) : V.stationY[g.station] + m0.y - P.stations0[g.station].y;
    const { skip = 0, flip = false, lift = false } = spots.get(g.id) ?? {};
    const spot = findSpot(site, g, x0, y0, { skip, flip, lift });
    if (!spot) return { ok: false, why: '喷涂机放不下', at: [[x0, y0, 0]], stuckGroup: g.id };
    const coaters = g.members.map((c) => ({ id: c.id, x: spot.x + c.x - m0.x, y: spot.y + c.y - m0.y, k: spot.k, back: c.back }));
    site.groupAt[g.id] = { ...spot, id: g.id, flip, coaters };
    for (const c of coaters) claim(site, c);
  }
  for (const g of site.groupAt) for (const c of g.coaters) site.coatAt.set(c.id, c); // 按组号的先后，别按谁先放下
  return null;
}

function findSpot(site, g, x0, y0, { skip, flip, lift }) {
  const levels = g.k >= 2 ? [2, 0] : [0, 2]; // 骑地面带，还是骑第 1 层带：先照原来的
  if (lift) levels.reverse();
  let left = skip;
  let last = null; // 能放的没那么多，就放最后一处
  for (const k of levels)
    for (const [dx, dy, d] of AROUND) {
      if (d > FAR) break;
      if (!sits(site, g, x0 + dx, y0 + dy, k, flip)) continue;
      last = { x: x0 + dx, y: y0 + dy, k };
      if (left-- > 0) continue;
      return last;
    }
  return last;
}

/** 一组的第一台放在 (x, y)、骑在高度 k 上行不行 */
function sits(site, g, x, y, k, flip) {
  const m0 = g.members[0];
  if (!g.members.every((c) => coaterSits(site, g, c, x + c.x - m0.x, y + c.y - m0.y, k))) return false;
  // 增产剂带两头：进来的那格要空，后面还要接着走的话出去的那格也要空
  const { free } = site;
  const [bx, by] = m0.back;
  const [dx, dy] = g.dir;
  const z = g.members.at(-1);
  const near = [x + bx - dx, y + by - dy];
  const far = [x + z.x - m0.x + bx + dx, y + z.y - m0.y + by + dy];
  const [enter, leave] = flip ? [far, near] : [near, far];
  return free(enter[0], enter[1], k + 2) && (g.endsChain || free(leave[0], leave[1], k + 2));
}

function coaterSits(site, g, c, x, y, k) {
  const { P, V, W, H, A, router, arm, half, stations, free } = site;
  const [bx, by] = c.back;
  const inside = (px, py) => px >= 0 && py >= 0 && px < W && py < H;
  // 高处的喷涂机只怕接半层带的手臂（抬得高），地面的什么手臂都怕
  const underArm = (px, py) => (k >= 2 ? arm[py * W + px] === 2 : arm[py * W + px] > 0);
  // 自己那格往上 4 个半层、背后 3 个、前面 2 个都要空
  for (const [px, py, tall] of [[x, y, 4], [x + bx, y + by, 3], [x - bx, y - by, 2]]) {
    if (!free(px, py, k, tall) || underArm(px, py)) return false;
  }
  // 骑在高处时，脚下三格不许有半层带
  if (k && (half[y * W + x] || half[(y + by) * W + x + bx] || half[(y - by) * W + x - bx])) return false;
  // 货带进出：再往外一格也得走得通；那格要是站身，得是它自己要接的那座站
  for (const [px, py, part] of [[x + 2 * bx, y + 2 * by, c.around[0]], [x - 2 * bx, y - 2 * by, c.around[1]]]) {
    if (!inside(px, py)) return false;
    const st = part?.st == null ? null : stations[part.st];
    const ownStation = st && Math.max(Math.abs(st.x - px), Math.abs(st.y - py)) === 3;
    if (router.block[k * A + py * W + px] && !ownStation) return false;
  }
  return !P.rows.some((r) => {
    const cy = V.cy[r.r];
    return Math.abs(cy - y) <= 6 && r.machines.some((m) => Math.abs(m.cx - x) < 8 && hitsMachine(COATER, g.yaw, x, y, m, cy));
  });
}

/** 放下以后这几格别的带子不许进：自己那格 4 个半层、背后 3 个、前面 2 个；骑在高处时脚下的半层也不许 */
function claim(site, { x, y, k, back: [bx, by] }) {
  const { fill, arm, W } = site;
  for (let q = 0; q < 4; q++) fill(x, y, k + q);
  for (let q = 0; q < 3; q++) fill(x + bx, y + by, k + q);
  for (let q = 0; q < 2; q++) fill(x - bx, y - by, k + q);
  if (k) for (const j of [-1, 0, 1]) fill(x + j * bx, y + j * by, 1);
  arm[y * W + x] = 1;
}

const FAN_TALL = 4; // 分流器四周低两层（4 个半层）都空着
const TURNS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const YAW = { '0,1': 0, '1,0': 90, '0,-1': 180, '-1,0': 270 };
/** 集装机前后各一格连它自己，头顶最低能过第几个半层的带（rules/piler.js 按层写） */
const OVER = PILER_OVER.map((z) => z * 2);

/**
 * 给每台自动集装机找地方：骑在地面带上，带子直着穿过它，前后各一格是它自己的。先试原来那格、原来的流向，再一圈圈往外找。
 * 写进 site.pileAt（{ x, y, d 流向 }）。spots 的键是 `p${编号}`，用法同 placeCoaters
 */
export function placePilers(site, spots) {
  const { P, V, arm, W } = site;
  for (const p of P.pilers) {
    const { skip = 0 } = spots.get(`p${p.id}`) ?? {};
    const y0 = Math.round(V.map(p.y));
    const turns = [p.dir, ...TURNS.filter((d) => d.join() !== p.dir.join())];
    let left = skip;
    let spot = null;
    for (const [dx, dy, far] of AROUND) {
      if (far > FAR || left < 0) break;
      const x = p.x + dx;
      const y = y0 + dy;
      for (const d of turns) {
        if (!pilerSits(site, x, y, d)) continue;
        spot = { x, y, d }; // 能放的没那么多，就放最后一处
        if (left-- <= 0) break;
      }
    }
    if (!spot) return { ok: false, why: '自动集装机放不下', at: [[p.x, y0, 0]] };
    site.pileAt[p.id] = spot;
    const { x, y, d } = spot;
    [-1, 0, 1].forEach((j, i) => {
      for (let k = 0; k < OVER[i]; k++) site.fill(x + j * d[0], y + j * d[1], k);
    });
    arm[y * W + x] = 1;
  }
  return null;
}

/**
 * 给每台四向分流器找地方：自己那格、上下左右四格都不许有别的带（别的带离它的十字太近会撞，game-rules 第 66 条），四面都是口，接哪面走线时再定。
 * 写进 site.fanAt（{ x, y }）。spots 的键是 `f${编号}`，用法同 placeCoaters
 */
export function placeFans(site, spots) {
  const { P, V, W, H, free, arm } = site;
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const sits = (x, y) => {
    if (!free(x, y, 0, FAN_TALL) || arm[y * W + x]) return false;
    let sides = 0;
    for (const [dx, dy] of TURNS) {
      if (!inside(x + dx, y + dy)) continue;
      if (!free(x + dx, y + dy, 0, FAN_TALL) || arm[(y + dy) * W + x + dx]) return false;
      sides++;
    }
    return sides > 2 && !P.rows.some((r) => Math.abs(V.cy[r.r] - y) <= 6 && r.machines.some((m) => Math.abs(m.cx - x) < 8 && hitsMachine(SPLITTER, 0, x, y, m, V.cy[r.r])));
  };
  for (const f of P.fans) {
    let { skip: left = 0 } = spots.get(`f${f.id}`) ?? {};
    const y0 = Math.round(V.map(f.y));
    const at = AROUND.find(([dx, dy, far]) => far <= FAR && inside(f.x + dx, y0 + dy) && sits(f.x + dx, y0 + dy) && left-- <= 0);
    if (!at) return { ok: false, why: '四向分流器放不下', at: [[f.x, y0, 0]] };
    const [x, y] = [f.x + at[0], y0 + at[1]];
    site.fanAt[f.id] = { x, y };
    site.solid(x, y);
    for (const [dx, dy] of TURNS) for (let k = 0; k < FAN_TALL; k++) site.fill(x + dx, y + dy, k);
  }
  return null;
}

function pilerSits({ P, V, W, free, arm }, x, y, [dx, dy]) {
  for (let i = 0; i < 3; i++) {
    const px = x + (i - 1) * dx;
    const py = y + (i - 1) * dy;
    if (!free(px, py, 0, OVER[i]) || arm[py * W + px]) return false;
  }
  // 再往外一格也得走得出去
  if (!free(x - 2 * dx, y - 2 * dy, 0) || !free(x + 2 * dx, y + 2 * dy, 0)) return false;
  const yaw = YAW[`${dx},${dy}`];
  return !P.rows.some((r) => Math.abs(V.cy[r.r] - y) <= 6 && r.machines.some((m) => Math.abs(m.cx - x) < 8 && hitsMachine(PILER, yaw, x, y, m, V.cy[r.r])));
}
