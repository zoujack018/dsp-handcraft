// 布局校验：不依赖布线器的内部记账，从结果本身重新检查几何与连通约束。
// errors 表示布局一定有问题；warnings 表示需要留意的风险。
import { chainTiles } from '../model/layout.js';
import { STATION_PORTS } from '../rules/station.js';
import { occupancy } from './power.js';
import { RAMP_STEP, STEEP_DZ, OVERPASS_Z, OVERPASS_ZMAX, OVERPASS_IDS } from '../gamedata.js';

export function validate(graph, layout) {
  const errors = [];
  const warnings = [];
  const occ = new Map(); // "x,y,z" -> 描述
  const claim = (x, y, z, what) => {
    const k = `${x},${y},${z}`;
    if (occ.has(k)) errors.push(`格子 (${x},${y},${z}) 同时被「${occ.get(k)}」和「${what}」占用`);
    else occ.set(k, what);
  };
  const factoryCell = new Set();
  const overpassCell = new Set(); // 熔炉、制造台本体的格子：第 OVERPASS_Z~OVERPASS_ZMAX 层的高架带能从头顶过（gamedata.js，实测，game-rules 第 31 条）

  // 工厂本体（熔炉、制造台 3×3，化工厂 9×4；同一块里相邻两台化工厂共用中间那半格）；高架带不能从工厂上方经过，熔炉、制造台头顶的第 OVERPASS_Z~OVERPASS_ZMAX 层除外
  layout.rows.forEach((row, r) => {
    const cy = layout.rowCy[r];
    for (const bid of row) {
      const p = layout.pos.get(bid);
      const hw = (p.g.bodyWidth - 1) / 2;
      const mine = new Set();
      p.centers.forEach((cx, i) => {
        for (let x = cx - hw; x <= cx + hw; x++) {
          for (let y = cy - p.g.bodyBelow; y <= cy + p.g.bodyAbove; y++) {
            const k = `${x},${y}`;
            if (mine.has(k)) continue;
            mine.add(k);
            claim(x, y, 0, `${p.g.item}#${i}`);
            factoryCell.add(k);
            if (OVERPASS_IDS.has(p.g.factoryId)) overpassCell.add(k);
          }
        }
      });
    }
  });
  // 物流站 7×7：地面除了站口那两节短带都归站；高架带不能从站上方经过
  const stationCell = new Set();
  const stubCells = new Set(layout.legs.flatMap((l) => (l.stub || []).map(([x, y]) => `${x},${y}`)));
  for (const st of layout.stations || []) {
    for (let dx = -3; dx <= 3; dx++)
      for (let dy = -3; dy <= 3; dy++) {
        const k = `${st.x + dx},${st.y + dy}`;
        stationCell.add(k);
        if (!stubCells.has(k)) claim(st.x + dx, st.y + dy, 0, '物流站');
      }
  }
  // 传送带：每种物品一条链，逐格相邻，不出界，不压工厂
  const ox = layout.origin?.x ?? 0;
  const oy = layout.origin?.y ?? 0;
  const checkTiles = (tiles, name) => {
    tiles.forEach(([x, y, z], i) => {
      claim(x, y, z, `${name}带`);
      if (z > 0 && factoryCell.has(`${x},${y}`) && !(z >= OVERPASS_Z && z <= OVERPASS_ZMAX && overpassCell.has(`${x},${y}`))) errors.push(`${name}高架带从工厂上方 (${x},${y}) 经过`);
      if (z > 0 && stationCell.has(`${x},${y}`)) errors.push(`${name}高架带从物流站上方 (${x},${y}) 经过`);
      // 左边、下边往外加过地（供电外沿、出入口往外伸的那一节）时坐标可以是负的，范围按 layout.origin 平移
      if (x < -ox || x >= layout.width - ox || y < -oy || y >= layout.height - oy) errors.push(`${name}带超出蓝图范围 (${x},${y})`);
      const n = tiles[i + 1];
      // 相邻：水平走一格（坡一格最多升降 STEEP_DZ 层，一层的陡坡要超级磁场，后处理重走 plan/reroute.js 才出；不用原地升降时最多 RAMP_STEP 半层，
      // game-rules 第 38 条；平常的高架不走坡），或者同一格里上下差一层（原地竖直升降，不用原地升降 layout.noLift 时一节都不该有）
      const flat = n ? Math.abs(n[0] - x) + Math.abs(n[1] - y) : 1;
      const ramp = layout.noLift ? RAMP_STEP : STEEP_DZ;
      if (n && !(flat === 1 || (flat === 0 && Math.abs(n[2] - z) === 1))) errors.push(`${name}带在 (${x},${y},${z}) 处断开`);
      else if (n && flat === 1 && Math.abs(n[2] - z) > ramp + 1e-9) errors.push(`${name}带在 (${x},${y},${z}) 处斜着升降 ${Math.abs(n[2] - z)} 层（一格最多升降 ${ramp} 层，平常的升降在同一格里竖直叠放）`);
      else if (n && flat === 0 && layout.noLift) errors.push(`${name}带在 (${x},${y},${z}) 处原地竖直升降（选了不用原地升降）`);
    });
  };
  for (const chain of layout.chains) {
    const name = graph.items.get(chain.itemId).name;
    const { main, extra } = chainTiles(layout, chain);
    for (const tiles of [main, ...extra]) checkTiles(tiles, name);
  }

  // 增产剂带单独写在 proLines。出图会丢掉重占的一节并断开，必须在编码前逐格查，包括同一条带折回自己。
  const proCells = new Set();
  for (const [i, line] of (layout.proLines ?? []).entries()) {
    const st = layout.stations?.[line.station?.k];
    const q = STATION_PORTS[line.station?.slot];
    // 只放行这条带自己站口的两节短带。已经被别的带占过的格子仍由 claim 报错。
    if (st && q) for (let j = 0; j < 2; j++) {
      const k = `${st.x + q.dx + j * q.nx},${st.y + q.dy + j * q.ny},0`;
      if (line.cells[j]?.join(',') === k && occ.get(k) === '物流站') occ.delete(k);
    }
    if (!line.cells.length) errors.push(`第 ${i + 1} 条增产剂带没有带子`);
    checkTiles(line.cells, `第 ${i + 1} 条增产剂`);
    for (const c of line.cells) proCells.add(c.join(','));
  }
  for (const w of layout.warperLinks ?? []) for (const c of w.cells) {
    if (proCells.has(c.join(','))) errors.push(`格子 (${c}) 同时被增产剂带和翘曲器带占用`);
  }
  for (const c of layout.coaters ?? []) {
    const k = `${c.ix},${c.iy},${(c.z ?? 0) + 1}`;
    if (!proCells.has(k)) errors.push(`喷涂机 (${c.x},${c.y}) 取料格 (${k}) 没有增产剂带`);
  }

  // 每个块的每种输入、输出都必须有一段同物品的地面带，位于相邻通道、覆盖全部工厂、且在分拣器够得着的距离内
  const reach = (p, seg) => {
    const cy = layout.rowCy[p.row];
    if (seg.ch === p.row) return cy - p.g.edgeBelow - seg.y; // 从分拣器在工厂一端的落点到轨道
    if (seg.ch === p.row + 1) return seg.y - (cy + p.g.edgeAbove);
    return Infinity;
  };
  const covers = (p, seg) => p.centers.every((c) => seg.a <= c + (p.g.tap ?? 0) + 1 && seg.b >= c + (p.g.tap ?? 0) - 1);
  // 研究站夹带（layout/belts.js 的 labGaps）：产物从侧面出，每台研究站要有一根侧面分拣器接在它那条夹带的地面格上
  const gapTaps = new Map(); // "块#第几台" -> 夹带
  for (const g of layout.labGaps || []) {
    for (const t of g.taps) {
      gapTaps.set(`${t.bid}#${t.building}`, g);
      if (t.y < g.y0 || t.y > g.y1) errors.push(`${layout.pos.get(t.bid).g.item}#${t.building} 的侧面分拣器接的 (${g.x},${t.y}) 不在夹带上`);
    }
  }
  for (const p of layout.pos.values()) {
    const need = [...p.g.inputs.map((id) => ({ id, io: 'in' })), ...(p.g.outputs ?? [{ itemId: p.g.itemId }]).map((o) => ({ id: o.itemId, io: 'out' }))];
    for (const n of need) {
      if (n.io === 'out' && p.g.sideItem === n.id) {
        for (let i = 0; i < p.n; i++) if (!gapTaps.has(`${p.bid}#${i}`)) errors.push(`${p.g.item}（块 ${p.bid}）第 ${i} 台的「${graph.items.get(n.id).name}」没有接上夹带`);
        continue;
      }
      const segs = layout.segments.filter((s) => s.itemId === n.id && reach(p, s) <= 3 && covers(p, s));
      if (!segs.length) errors.push(`${p.g.item}（块 ${p.bid}）的${n.io === 'in' ? '输入' : '输出'}「${graph.items.get(n.id).name}」没有可接的带`);
    }
  }

  // 逐根检查已落位的分拣器：列在工厂可用范围内且落在所接的带上，长度 1~3，同一通道同一列的分拣器不接同一格带子
  const segById = new Map(layout.segments.map((s) => [s.id, s]));
  const spans = new Map(); // "通道|列" -> [{who}]
  for (const s of layout.sorterList || []) {
    const p = layout.pos.get(s.bid);
    const seg = segById.get(s.segId);
    const who = `${p.g.item}#${s.building}${s.side === 'top' ? '上' : '下'}侧「${graph.items.get(s.itemId).name}」`;
    if (!seg) {
      errors.push(`${who} 分拣器没有对应的带`);
      continue;
    }
    if (p.g.slots?.[s.side]?.[s.col - s.cx] == null) errors.push(`${who} 分拣器列 ${s.col} 不在工厂边上（没有对应的槽位）`);
    if (s.col < seg.a || s.col > seg.b) errors.push(`${who} 分拣器列 ${s.col} 不在带的范围 [${seg.a},${seg.b}] 内`);
    const len = reach(p, seg);
    if (len !== s.length || len < 1 || len > 3) errors.push(`${who} 分拣器长度 ${s.length}（几何上为 ${len}）不合法`);
    // 碰撞规则：同一通道同一列的两根分拣器，只有接到同一格带子或交叉时才碰撞。
    // 下方行伸上来的（工厂上侧）占轨道 0..track，上方行伸下来的占 track..n-1，两段不能有公共格。
    const k = `${seg.ch}|${s.col}`;
    if (!spans.has(k)) spans.set(k, []);
    const fromBelow = s.side === 'top';
    for (const o of spans.get(k)) {
      const ok = fromBelow !== o.fromBelow && (fromBelow ? seg.track < o.track : o.track < seg.track);
      if (!ok) errors.push(`${who} 与 ${o.who} 在通道${seg.ch} 第 ${s.col} 列相对，会碰撞`);
    }
    spans.get(k).push({ who, fromBelow, track: seg.track });
  }
  // 供电：设施不压任何东西、不出界，所有工厂和分拣器都在某个设施的覆盖范围内
  if (layout.power) {
    const P = layout.power;
    const { occ, targets } = occupancy(layout, { ...layout.power.options, power: P.itemId });
    const h = (P.size - 1) / 2;
    for (const n of P.nodes)
      for (let dx = -h; dx <= h; dx++)
        for (let dy = -h; dy <= h; dy++) {
          const x = n.x + dx;
          const y = n.y + dy;
          if (occ.has(x, y)) errors.push(`${P.name} (${n.x},${n.y}) 压在 (${x},${y}) 的建筑或带子上`);
          const e = P.extend;
          if (x < -e.left || y < -e.bottom || x >= layout.width - e.left || y >= layout.height - e.bottom) errors.push(`${P.name} (${n.x},${n.y}) 出界`);
        }
    const r2 = P.cover * P.cover;
    const [kx, ky] = P.ewScale ?? [1, 1]; // 按纬度区排、跨线的块：东西向按椭圆（plan/power.js 的 powerScale）
    const miss = targets.filter((t) => !P.nodes.some((n) => (kx * (n.x - t.x)) ** 2 + (ky * (n.y - t.y)) ** 2 <= r2));
    if (miss.length) warnings.push(`${miss.length} 个工厂/分拣器不在${P.name}覆盖范围内（如 ${miss[0].what} @ ${miss[0].x},${miss[0].y}）`);
  }
  return { ok: errors.length === 0, errors, warnings };
}
