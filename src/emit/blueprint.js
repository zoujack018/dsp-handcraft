// 把规划好的布局翻译成游戏蓝图（建筑、分拣器、传送带及其连接），再编码成蓝图字符串。
//
// 记录格式沿用 antian369/dsp-calc 已在游戏里验证过的写法：
//   - 工厂：中心坐标，yaw 0，parameters {acceleratorMode: 0|1}（0 额外产出、1 生产加速，照配方实际用的模式写），recipeId。
//   - 分拣器：起点/终点分别落在传送带格子和工厂一端的槽位（gamedata.js 的 slotPoint），向上 yaw 0、向下 yaw 180，parameters {length}。
//   - 传送带：方向完全由 outputObjIdx 链决定，这里 yaw 写实际朝向，便于阅读。
//   - 高架：同一格里 z 差 1 的两节带子直接相连就是垂直升降。错开的写法照游戏里手动拉的官方垂直传送带（game-rules 第 6 条）：
//     一叠里按流向，进入的那一节往来路方向错开最多（还剩几节到出口就错几个 0.0016），逐节往前挪，出口那一节正好在格子中心。
//     抬升、落下都这样，带子在游戏里看起来是一根往前走的直的垂直带（往去路方向错开的话，画出来是折返的）。
import { beltCount } from './belt-label.js';
import buildingsData from '../../data/Buildings.json' with { type: 'json' };
import { toStr } from '../vendor/codec/parser.js';
import { BELT_IDS, realItem, slotPoint, LEVEL_M, BELT_LINK_M, GAME_VERSION, SPRAY_LEVELS } from '../gamedata.js';
import { COATER_BEHIND, coaterYaw } from '../rules/coater.js';
import { stationSettings } from '../rules/station.js';
import { TRIM, askedRate, chainTiles, labRates, sprayedItems } from '../model/layout.js';
import { rotateBlueprint } from './rotate.js';

export { GAME_VERSION, stationSettings, chainTiles }; // 旧路径：现在在 gamedata.js、rules/station.js、model/layout.js

const TEMPLATE = new Map(Object.values(buildingsData.buildings).map((b) => [b.itemId, b]));
// 自动集装机不在 antian 的模板里，照参考蓝图（分馏阵列）补上（modelIndex 257，口位 14/15 和别的设备一样）
if (!TEMPLATE.has(2040)) {
  TEMPLATE.set(2040, { index: -1, itemId: 2040, modelIndex: 257, areaIndex: 0, localOffset: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], yaw: [0, 0], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0, outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14, outputOffset: 0, inputOffset: 0, recipeId: 0, filterId: 0, parameters: null });
}
const fresh = (itemId) => {
  const t = TEMPLATE.get(itemId);
  if (!t) throw new Error(`缺少建筑模板 ${itemId}`);
  const [from, to] = t.localOffset;
  // 同 copyOf(t)：模板的键都一样，写出来比逐个键抄快得多
  return {
    parameters: copyOf(t.parameters), index: t.index, itemId: t.itemId, modelIndex: t.modelIndex, areaIndex: t.areaIndex,
    localOffset: [{ x: from.x, y: from.y, z: from.z }, { x: to.x, y: to.y, z: to.z }], yaw: [t.yaw[0], t.yaw[1]],
    tilt: t.tilt, pitch: t.pitch, tilt2: t.tilt2, pitch2: t.pitch2, outputObjIdx: t.outputObjIdx, inputObjIdx: t.inputObjIdx,
    outputToSlot: t.outputToSlot, inputFromSlot: t.inputFromSlot, outputFromSlot: t.outputFromSlot, inputToSlot: t.inputToSlot,
    outputOffset: t.outputOffset, inputOffset: t.inputOffset, recipeId: t.recipeId, filterId: t.filterId,
  };
};
/** 模板、出好的建筑照样抄一份（都是普通的对象、数组和数，模板的物品名、属性不要）；一张图几千座建筑，structuredClone 太慢 */
export const copyOf = (v) => {
  if (Array.isArray(v)) return v.map(copyOf);
  if (v === null || typeof v !== 'object') return v;
  const o = {};
  for (const k in v) if (k !== 'itemName' && k !== 'attributes') o[k] = copyOf(v[k]);
  return o;
};
const HEADING = { E: 90, W: 270, N: 0, S: 180 };
const LIFT_SHIFT = 0.0016;

const isBeltId = (id) => id >= 2001 && id <= 2003;
const cell = (b, dx = 0, dy = 0, dz = 0) => {
  const { x, y, z } = b.localOffset[0];
  return `${b.areaIndex}:${Math.round(x) + dx},${Math.round(y) + dy},${z + dz}`;
};

/** 过线前已喷过的料，过线后穿同级喷涂机不再扣剂。剪开重叠之前先改两边的用量。 */
export function labelCrossSpray(B, sprayed) {
  if (!sprayed?.every((s) => s?.length)) return;
  const at = new Map(), prev = new Map();
  for (const b of B) if (isBeltId(b.itemId)) {
    at.set(cell(b), b);
    if (b.outputObjIdx >= 0) prev.set(b.outputObjIdx, b);
    if (B[b.inputObjIdx]?.itemId === 2040) prev.set(b.index, B[b.inputObjIdx]);
  }
  const coat = B.filter((b) => b.itemId === 2313);
  const coated = new Set(coat.map((c) => at.get(cell(c))));
  const index = [0, 0];
  for (const c of coat) {
    const i = index[c.areaIndex]++;
    for (let b = prev.get(at.get(cell(c))?.index); b; b = prev.get(b.index)) {
      if (b.areaIndex !== c.areaIndex && coated.has(b)) {
        sprayed[c.areaIndex][i] = 0;
        break;
      }
    }
  }
  labelSpray(B, sprayed.flat());
}

/** 沿最后接好的增产剂带走，分流器各支路算在同一个入口，合计后再进位。 */
export function labelSpray(B, sprayed) {
  if (!sprayed?.length) return;
  const feed = new Map(), branches = new Map();
  let i = 0;
  for (const b of B) {
    if (b.itemId === 2313) {
      const [dx, dy] = COATER_BEHIND[b.yaw[0]];
      feed.set(cell(b, dx, dy, 1), sprayed[i++]);
    }
    if (B[b.inputObjIdx]?.itemId === 2020) {
      if (!branches.has(b.inputObjIdx)) branches.set(b.inputObjIdx, []);
      branches.get(b.inputObjIdx).push(b);
    }
  }
  for (const head of B) {
    if (!isBeltId(head.itemId) || !head.parameters?.iconId) continue;
    const level = SPRAY_LEVELS.find((l) => l?.item === head.parameters.iconId);
    if (!level) continue;
    let rate = null;
    const todo = new Set([head]);
    for (const start of todo) {
      let b = start;
      for (; isBeltId(b?.itemId); b = B[b.outputObjIdx]) {
        const items = feed.get(cell(b));
        if (items != null) rate = (rate ?? 0) + items;
      }
      for (const next of branches.get(b?.index) ?? []) todo.add(next);
    }
    // 增产剂也可能是配方的原料或成品，只改实际供剂的入口。
    if (rate != null) head.parameters.count = rate ? Math.max(1, Math.ceil(rate / level.sprays - 1e-9)) : 0;
  }
}

function storagePref(x) {
  const role = (r) => ([0, 1, 2].includes(r) ? r : null);
  return x ? { ...(role(x.localRole) != null ? { localRole: x.localRole } : null), ...(role(x.remoteRole) != null ? { remoteRole: x.remoteRole } : null), ...(x.max >= 0 && x.max <= 100000 ? { max: Math.round(x.max) } : null) } : null;
}

/** 站间翘曲器带。源站从自备货格出，中继站从专用槽（第 6 项）出。输入口由游戏按 needs 匹配，不指定货格。 */
export function emitWarperLinks(layout, stationB, build, prefs) {
  for (const [k, st] of layout.stations.entries()) {
    const i = st.items.findIndex((it) => it.role === 'warper');
    if (i >= 0) stationB[k].parameters.storage[i] = { itemId: st.items[i].itemId, localRole: 0, remoteRole: 2, max: 1000, ...storagePref(prefs?.warper), lockAmount: 0 };
  }
  for (const { from, to, cells } of layout.warperLinks || []) {
    const a = stationB[from.k], b = stationB[to.k];
    const idx = layout.stations[from.k].items.findIndex((it) => it.role === 'warper') + 1;
    a.parameters.slots[from.slot] = { dir: 1, storageIdx: idx || 6 };
    b.parameters.slots[to.slot] = { dir: 2, storageIdx: 0 };
    const bs = build(cells);
    if (!bs.length) continue;
    bs[0].inputObjIdx = a.index;
    bs[0].inputFromSlot = from.slot;
    bs.at(-1).outputObjIdx = b.index;
    bs.at(-1).outputToSlot = to.slot;
  }
}

/**
 * @param graph 生产图
 * @param layout route() 的结果
 * @param {{belt?: 1|2|3, sorter?: number, parts?: object, title?: string, targetId?: number, code?: boolean, onBlueprint?: (bp: object) => void}} opt code: false 只要 blueprint，不编码成字符串；onBlueprint：没有问题的，编码之前先把 blueprint 交出去
 */
export function emitBlueprint(graph, layout, opt = {}) {
  const beltId = BELT_IDS[opt.belt ?? 3];
  const sorterId = opt.sorter ?? 2013;
  const buildings = [];
  const add = (b) => {
    b.index = buildings.length;
    buildings.push(b);
    return b;
  };
  // 供电在左侧或下方外沿加了地时，布局坐标会出现负数，出蓝图时整体平移回来
  const ox = layout.origin?.x ?? 0;
  const oy = layout.origin?.y ?? 0;
  const at = (x, y, z = 0) => [
    { x: x + ox, y: y + oy, z },
    { x: x + ox, y: y + oy, z },
  ];

  // ---------- 工厂 ----------
  const factoryOf = new Map(); // "块ID#i" -> 建筑
  const trimmed = new Map(); // 组 → 已经有几叠少放了顶上那座
  layout.rows.forEach((row, r) => {
    const cy = layout.rowCy[r];
    for (const bid of row) {
      const p = layout.pos.get(bid);
      p.centers.forEach((cx, i) => {
        const f = fresh(p.g.factoryId);
        f.localOffset = at(cx, cy);
        f.yaw = [0, 0];
        f.recipeId = p.g.recipeId;
        // 喷了增产剂的工厂按实际模式选档：speed 生产加速写 1，其余（含不喷、增产、只能加速的配方回退）写 0
        const acceleratorMode = p.g.sprayMode === 'speed' ? 1 : 0;
        f.parameters = p.g.kind === 'lab' ? { researchMode: 1, acceleratorMode } : { acceleratorMode };
        factoryOf.set(`${bid}#${i}`, add(f));
        // 研究站往上叠：每层 z 加 levelZ，上面一台的 inputObjIdx 指向下面一台（antian 的写法）；分拣器只接最底下那台
        let below = f;
        let levels = p.g.levels ?? 1;
        const cut = trimmed.get(p.g.id) ?? 0;
        if (levels > 1 && cut < (graph.byId?.get(p.g.id)?.[TRIM] ?? 0)) { // 凑整叠多出来的几座不放（plan/exact.js），一叠最多少一座
          trimmed.set(p.g.id, cut + 1);
          levels--;
        }
        for (let lv = 1; lv < levels; lv++) {
          const u = fresh(p.g.factoryId);
          u.localOffset = at(cx, cy, p.g.levelZ * lv);
          u.yaw = [0, 0];
          u.recipeId = p.g.recipeId;
          u.parameters = { researchMode: 1, acceleratorMode };
          u.inputObjIdx = below.index;
          below = add(u);
        }
      });
    }
  });

  // ---------- 物流站 ----------
  // 存储：原料设为需求（本地、星际都需求），成品设为供应；站口：出站 dir 1、进站 dir 2，storageIdx 从 1 起
  // opt.stationPrefs：玩家在页面上改过、记住下次套用的设置：翘曲器格、增产剂格（{ warper, spray: { localRole, remoteRole, max } }）
  // 和整站设置（station，见 stationSettings）
  const SPRAY_ITEMS = new Set([1141, 1142, 1143]); // 增产剂 Mk.I~III
  const stationB = [];
  const stationId = layout.stationType === 'pls' ? 2103 : 2104;
  for (const st of layout.stations || []) {
    const b = fresh(stationId);
    b.localOffset = at(st.x, st.y);
    b.yaw = [0, 0];
    const tpl = TEMPLATE.get(stationId).parameters;
    const params = Object.assign(structuredClone(tpl), stationSettings(opt.stationPrefs?.station, stationId)); // 整站设置：玩家改过、记住的
    params.storage = params.storage.map(() => ({ itemId: 0, localRole: 0, remoteRole: 0, max: 0, lockAmount: 0 }));
    st.items.forEach((it, i) => {
      // 翘曲器格（左栏「物流站格子」）：本地仓储、星际需求，站自己的运输船用；上限 1000
      if (it.role === 'warper') return; // emitWarperLinks
      const role = it.role === 'supply' ? 1 : 2;
      // 喷涂用的增产剂（需求）上限 1000，别的物品 5000
      const spray = role === 2 && SPRAY_ITEMS.has(realItem(it.itemId));
      const max = spray ? 1000 : 5000;
      params.storage[i] = { itemId: realItem(it.itemId), localRole: role, remoteRole: role, max, ...(spray ? storagePref(opt.stationPrefs?.spray) : null), lockAmount: 0 };
    });
    params.slots = params.slots.map(() => ({ dir: 0, storageIdx: 0 }));
    for (const p of st.ports) params.slots[p.slot] = { dir: p.dir === 'out' ? 1 : 2, storageIdx: st.items.findIndex((it) => realItem(it.itemId) === realItem(p.itemId)) + 1 };
    params.pilerCount = st.stack ?? 1;
    b.parameters = params;
    stationB.push(add(b));
  }
  // ---------- 传送带 ----------
  const beltAt = new Map(); // "x,y,z" -> 建筑
  const key = (x, y, z) => `${x},${y},${z}`;
  const dirOf = (dx, dy) => (dx > 0 ? 'E' : dx < 0 ? 'W' : dy > 0 ? 'N' : 'S');
  // 出蓝图不抛错：重叠或不相邻的地方把带子断开，记一条问题，照常出图（独立检查会把问题列出来）
  const issues = [];
  // 相邻：水平走一格（坡：高度可以变，半层的坡就是 z 差 0.5，docs/game-rules.md 第 38 条；坡陡不陡由独立检查查），
  // 或同一格里竖直叠放，一节最多升降到两节相距 √5.3 m（游戏报「太远」：原地一步升 2 层不行；官方垂直传送带每节 1 层，半层一步也行）
  const adjacent = ([x, y, z], [x1, y1, z1]) => {
    const flat = Math.abs(x1 - x) + Math.abs(y1 - y);
    return flat === 1 || (flat === 0 && z1 !== z && Math.abs(z1 - z) * LEVEL_M <= BELT_LINK_M + 1e-9);
  };
  /** 按顺序建一串带子并首尾相连；遇到已占用的格子或断开的地方分成几段 */
  const build = (tiles, id = beltId) => {
    const runs = [];
    let cur = [];
    const taken = new Set();
    for (const t of tiles) {
      const k = key(...t);
      if (beltAt.has(k) || taken.has(k)) {
        issues.push(`传送带重叠于 (${t.join(',')})，已在此断开`);
        if (cur.length) runs.push(cur);
        cur = [];
        continue;
      }
      if (cur.length && !adjacent(cur[cur.length - 1], t)) {
        issues.push(`传送带在 (${cur[cur.length - 1].join(',')})→(${t.join(',')}) 不相邻，已在此断开`);
        runs.push(cur);
        cur = [];
      }
      taken.add(k);
      cur.push(t);
    }
    if (cur.length) runs.push(cur);
    return runs.flatMap((r) => buildRun(r, id));
  };
  const buildRun = (tiles, id) => {
    const bs = tiles.map(([x, y, z]) => {
      const k = key(x, y, z);
      const b = fresh(id);
      b.localOffset = at(x, y, z);
      b.parameters = null;
      beltAt.set(k, add(b));
      return b;
    });
    const n = tiles.length;
    for (let i = 0; i < n; i++) {
      const [x, y] = tiles[i];
      if (i + 1 < n) {
        bs[i].outputObjIdx = bs[i + 1].index;
        bs[i].outputToSlot = 1;
      } else {
        bs[i].outputObjIdx = -1;
      }
      // 朝向：往后找第一格换了位置的方向；到链尾就沿用前一段的方向
      let dir = null;
      for (let j = i + 1; j < n; j++) {
        if (tiles[j][0] !== x || tiles[j][1] !== y) {
          dir = dirOf(tiles[j][0] - tiles[j - 1][0], tiles[j][1] - tiles[j - 1][1]);
          break;
        }
      }
      if (!dir) {
        for (let j = i - 1; j >= 0; j--) {
          if (tiles[j][0] !== x || tiles[j][1] !== y) {
            dir = dirOf(x - tiles[j][0], y - tiles[j][1]);
            break;
          }
        }
      }
      bs[i].yaw = [HEADING[dir ?? 'E'], HEADING[dir ?? 'E']];
    }
    // 垂直升降：同一格的一叠带子（官方写法）。u 是「来路」方向：从这一叠指回前一格；一叠在链头时取去路的反方向
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && tiles[j + 1][0] === tiles[i][0] && tiles[j + 1][1] === tiles[i][1]) j++;
      if (j > i) {
        const unit = (from, to) => [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])];
        const u = i > 0 ? unit(tiles[i], tiles[i - 1]) : j + 1 < n ? unit(tiles[j + 1], tiles[j]) : [0, 0];
        for (let m = i; m <= j; m++) {
          const k = j - m; // 还剩几节到出口
          if (!k) continue;
          const p = bs[m].localOffset[0];
          p.x = Math.round((p.x + u[0] * k * LIFT_SHIFT) * 1e4) / 1e4;
          p.y = Math.round((p.y + u[1] * k * LIFT_SHIFT) * 1e4) / 1e4;
          bs[m].localOffset[1] = { ...p };
        }
      }
      i = j + 1;
    }
    return bs;
  };
  const label = (b, itemId, rate) => (b.parameters = { iconId: realItem(itemId), count: beltCount(rate) });
  const rates = labRates(layout, graph);
  for (const chain of layout.chains) {
    const { main, extra, inPort, outPort, inStation, outStation } = chainTiles(layout, chain);
    const id = opt.parts?.belts.get(chain);
    const bs = build(main, id);
    if (inStation) {
      bs[0].inputObjIdx = stationB[inStation.k].index;
      bs[0].inputFromSlot = inStation.slot;
    }
    if (outStation) {
      const last = bs[bs.length - 1];
      last.outputObjIdx = stationB[outStation.k].index;
      last.outputToSlot = outStation.slot;
    }
    for (const t of extra) build(t, id);
    // 原料入口、成品出口贴物品标签，数写这条带自己每分钟走多少（同一种东西分几条带时加起来才是总量；用户 12/26：都写总量会看错）
    const leg = (kind) => chain.parts.find((p) => layout.legs[p.leg]?.kind === kind).leg;
    if (inPort) label(bs[0], chain.itemId, askedRate(layout, graph, leg('in'), rates));
    if (outPort) label(bs[bs.length - 1], chain.itemId, askedRate(layout, graph, leg('out'), rates));
  }

  if (stationB.length) emitWarperLinks(layout, stationB, build, opt.stationPrefs);

  // ---------- 增产剂带（可能几条）、喷涂机、自动集装机（plan/addons.js 的摆法） ----------
  const branches = []; // 从四向分流器分出来的那几条：[带, 头一节]
  for (const pl of layout.proLines || []) {
    const bs = build(pl.cells);
    if (!bs.length) continue;
    if (pl.station) {
      bs[0].inputObjIdx = stationB[pl.station.k].index;
      bs[0].inputFromSlot = pl.station.slot;
    }
    if (pl.fan) branches.push([pl, bs[0]]);
    else label(bs[0], pl.itemId, pl.rate ?? 0); // 分出来的那几条不是入口，不贴标签
  }
  // 四向分流器（不接站时增产剂带只开一个口，别的从已铺的带上分出来；rust 的 coaters.rs，game-rules 第 96 条）：分流器那一格
  // 原来那节拆成进、出两节，各吸在分流器的口上，离中心 FAN_SNAP 格；分出去的那条头上多一节吸在对应的口上（同 plan/crossline.js）
  const FAN_SNAP = 0.2;
  const FAN_SLOT = { N: 0, E: 1, S: 2, W: 3 }; // 朝向 0 时各面的口号（game-rules 第 48 条）
  const STEP = { E: [1, 0], W: [-1, 0], N: [0, 1], S: [0, -1] };
  const BACK = { E: 'W', W: 'E', N: 'S', S: 'N' };
  for (const [pl, head] of branches) {
    const [fx, fy] = pl.fan;
    const mid = beltAt.get(key(fx, fy, 0));
    const prev = mid && buildings.find((b) => b.outputObjIdx === mid.index && isBeltId(b.itemId));
    const next = mid && mid.outputObjIdx >= 0 ? buildings[mid.outputObjIdx] : null;
    if (!prev || !next) {
      issues.push(`四向分流器在 (${fx},${fy}) 找不到前后接着的增产剂带，已略过`);
      continue;
    }
    // 从分流器往这一节是哪一面
    const side = (b) => dirOf(Math.round(b.localOffset[0].x) - (fx + ox), Math.round(b.localOffset[0].y) - (fy + oy));
    const [sIn, sOut, sBr] = [side(prev), side(next), side(head)];
    const sp = fresh(2020);
    sp.localOffset = at(fx, fy, 0);
    sp.yaw = [0, 0];
    add(sp);
    const snap = (s) => at(fx + STEP[s][0] * FAN_SNAP, fy + STEP[s][1] * FAN_SNAP, 0);
    mid.localOffset = snap(sIn);
    mid.yaw = [HEADING[BACK[sIn]], HEADING[BACK[sIn]]];
    mid.outputObjIdx = sp.index;
    mid.outputToSlot = FAN_SLOT[sIn];
    for (const [s, to] of [[sOut, next], [sBr, head]]) {
      const b = fresh(mid.itemId);
      b.localOffset = snap(s);
      b.yaw = [HEADING[s], HEADING[s]];
      b.parameters = null;
      b.inputObjIdx = sp.index;
      b.inputFromSlot = FAN_SLOT[s];
      b.inputToSlot = 1;
      b.outputObjIdx = to.index;
      b.outputToSlot = 1;
      add(b);
    }
  }
  for (const c of layout.coaters || []) {
    const b = fresh(2313);
    b.localOffset = at(c.x, c.y, c.z ?? 0); // 骑在第 z 层的带子上（高架上的喷涂窗口，plan/addons.js）
    const yaw = coaterYaw(c.ix - c.x, c.iy - c.y);
    b.yaw = [yaw, yaw];
    b.parameters = null;
    add(b);
  }
  labelSpray(buildings, sprayedItems({ graph, layout }));
  // 集装机那一格拆成两节带子：进的一节往来路偏 0.2 格接 1 号口，出的一节往去路偏 0.2 格从 0 号口出
  const PILE_SHIFT = 0.199;
  for (const p of layout.pilers || []) {
    const mid = beltAt.get(key(p.x, p.y, 0));
    if (!mid) {
      issues.push(`自动集装机在 (${p.x},${p.y}) 找不到传送带，已略过`);
      continue;
    }
    const next = mid.outputObjIdx;
    const nextSlot = mid.outputToSlot;
    const pl = fresh(2040);
    pl.localOffset = at(p.x, p.y, 0);
    const yaw = HEADING[dirOf(p.dx, p.dy)];
    pl.yaw = [yaw, yaw];
    add(pl);
    mid.localOffset = at(p.x - PILE_SHIFT * p.dx, p.y - PILE_SHIFT * p.dy, 0);
    mid.outputObjIdx = pl.index;
    mid.outputToSlot = 1;
    const ob = fresh(beltId);
    ob.localOffset = at(p.x + PILE_SHIFT * p.dx, p.y + PILE_SHIFT * p.dy, 0);
    ob.yaw = [...mid.yaw];
    ob.parameters = null;
    ob.inputObjIdx = pl.index;
    ob.inputFromSlot = 0;
    ob.outputObjIdx = next;
    ob.outputToSlot = next >= 0 ? nextSlot : 0;
    add(ob);
  }

  // ---------- 分拣器 ----------
  for (const s of layout.sorterList) {
    const p = layout.pos.get(s.bid);
    const seg = layout.segments[s.segId];
    const cy = layout.rowCy[p.row];
    const factoryB = factoryOf.get(`${s.bid}#${s.building}`);
    const beltB = beltAt.get(key(s.col, seg.y, 0));
    if (!beltB) {
      issues.push(`${p.g.item}#${s.building} 的分拣器在 (${s.col},${seg.y}) 找不到传送带，已略过`);
      continue;
    }
    // 分拣器在工厂一端的落点（gamedata.js 的 slotPoint）：研究站、对撞机的槽位不在整格上，整根分拣器对齐到槽位的 x，带子那头接最近那格
    const pt = slotPoint(p.g, s.side, s.col - s.cx);
    const slot = pt.slot;
    const so = fresh(opt.parts?.arms.get(s) ?? sorterId);
    const beltPt = { x: s.cx + pt.dx + ox, y: seg.y + oy, z: 0 };
    const edgePt = { x: s.cx + pt.dx + ox, y: cy + pt.dy + oy, z: 0 };
    if (s.io === 'in') {
      so.localOffset = [beltPt, edgePt];
      so.inputObjIdx = beltB.index;
      so.inputFromSlot = -1;
      so.outputObjIdx = factoryB.index;
      so.outputToSlot = slot;
      so.filterId = 0;
    } else {
      so.localOffset = [edgePt, beltPt];
      so.inputObjIdx = factoryB.index;
      so.inputFromSlot = slot;
      so.outputObjIdx = beltB.index;
      so.outputToSlot = -1;
      so.filterId = realItem(s.itemId); // 出料按物品过滤：有副产物的工厂两根出料分拣器各拿各的
    }
    const up = so.localOffset[1].y > so.localOffset[0].y;
    so.yaw = up ? [0, 0] : [180, 180];
    so.parameters = { length: s.length };
    add(so);
  }
  // 研究站夹带的侧面分拣器（plan/layout/belts.js 的 labGaps）：横着、长 1（窄格的纬度区长 2），从研究站左右两侧的槽位往夹带那一列放产物，
  // 整根对齐槽位的 y，带子那头在夹带那一列（照参考蓝图 test/fixtures/ref-lab-collider.bp.txt）
  for (const g of layout.labGaps || []) {
    for (const t of g.taps) {
      const p = layout.pos.get(t.bid);
      const cy = layout.rowCy[p.row];
      const factoryB = factoryOf.get(`${t.bid}#${t.building}`);
      const beltB = beltAt.get(key(g.x, t.y, 0));
      if (!beltB) {
        issues.push(`${p.g.item}#${t.building} 的侧面分拣器在 (${g.x},${t.y}) 找不到传送带，已略过`);
        continue;
      }
      const [dx, dy] = p.g.slotPos[t.slot];
      const so = fresh(opt.parts?.arms.get(t) ?? sorterId);
      const edgePt = { x: t.cx + dx + ox, y: cy + dy + oy, z: 0 };
      // 带子那头离研究站中心 gapReach 格（窄格的纬度区往外多伸一点，跨的当地格数够 0.88、长度还是 1，gamedata.js 的 labSide）
      const beltPt = { x: t.cx + Math.sign(g.x - t.cx) * (p.g.gapReach ?? Math.abs(g.x - t.cx)) + ox, y: cy + dy + oy, z: 0 };
      so.localOffset = [edgePt, beltPt];
      so.inputObjIdx = factoryB.index;
      so.inputFromSlot = t.slot;
      so.outputObjIdx = beltB.index;
      so.outputToSlot = -1;
      so.filterId = realItem(g.itemId);
      so.yaw = beltPt.x > edgePt.x ? [90, 90] : [270, 270];
      so.parameters = { length: Math.max(1, Math.min(3, Math.round(Math.abs(beltPt.x - edgePt.x)))) }; // 长 1；极地夹带离中心 4 格长 2（游戏贴图时按跨的当地格数重算）
      add(so);
    }
  }

  // ---------- 供电 ----------
  if (layout.power) {
    for (const n of layout.power.nodes) {
      const b = fresh(2201); // 电力感应塔模板；卫星配电站换物品和模型编号
      b.itemId = layout.power.itemId;
      b.modelIndex = layout.power.model;
      b.localOffset = at(n.x, n.y);
      b.yaw = [0, 0];
      b.parameters = null;
      add(b);
    }
  }

  const size = { x: layout.width, y: layout.height };
  const bp = {
    header: {
      layout: 10,
      icons: [...(opt.icons ?? [opt.targetId ?? 0]).slice(0, 5), 0, 0, 0, 0, 0].slice(0, 5), // 游戏蓝图最多 5 个图标：多目标时依次放各个目标
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opt.title ?? '手搓产线',
      desc: opt.desc ?? '',
    },
    version: 1,
    cursorOffset: { x: Math.floor(size.x / 2), y: Math.floor(size.y / 2) },
    cursorTargetArea: 0,
    dragBoxSize: size,
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size }],
    buildings,
  };
  // 竖排：在横排的坐标系里排好、出好，最后整张顺时针转 90°（和游戏里贴图时转一下一样）
  if (layout.rotated) rotateBlueprint(bp);
  if (!issues.length) opt.onBlueprint?.(bp);
  return { blueprint: bp, str: opt.code === false ? null : toStr(bp), issues };
}
