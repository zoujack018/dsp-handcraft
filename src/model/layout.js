// 布局数据模型：route()（plan/route.js）排出来、后处理（plan/index.js 的 finishOne / finishTail）接着改、出蓝图（emit/blueprint.js）
// 和度量（metrics/）读的那个布局对象 L。这里只放对它的只读查询，规划器、出蓝图、度量都从这里拿，互相不依赖。
// 字段：rows、segments（取放段）、legs（高架和出入口）、chains（每种物品一条带：parts 依次是段、高架、研究站夹带）、
// sorterList、ports、stations、power …… 各字段谁写谁读见 docs/rust-port.md「布局对象」。

const range = (from, to) => {
  const out = [];
  const step = from <= to ? 1 : -1;
  for (let x = from; step > 0 ? x <= to : x >= to; x += step) out.push(x);
  return out;
};

/**
 * 一种物品的整条带子，按流向列出每一格 [x, y, z]。劈开的段里死胡同那一半单独成链。
 * @returns {{main: number[][], extra: number[][][], inPort: boolean, outPort: boolean}}
 */
export function chainTiles(layout, chain) {
  const main = [];
  const extra = [];
  let inPort = false;
  let outPort = false;
  let inStation = null; // 原料从物流站的哪个口出来：{k, slot}
  let outStation = null; // 成品进物流站的哪个口
  for (const part of chain.parts) {
    if (part.gap != null) {
      // 研究站夹带（plan/layout/belts.js 的 labGaps）：两台研究站中间那一列，从带头往北到带尾（原地升起那格）
      const g = layout.labGaps[part.gap];
      for (let y = g.y0; y <= g.y1; y++) main.push([g.x, y, 0]);
      continue;
    }
    if (part.leg != null) {
      const l = layout.legs[part.leg];
      if (l.kind === 'in') {
        inPort = true;
        // 物流站：先是站口那两节短带（从站往外），再到走廊里的出入口格
        if (l.stub) {
          main.push(...l.stub);
          inStation = l.station;
        }
        if (l.pre) main.push(...l.pre); // 边缘入口往外接出去的几节（给喷涂机腾地方，见 plan/addons.js）
        if (!l.direct && l.seam == null) main.push([l.edge, l.py, 0]); // 通到线边的口停在高处，没有落地那一节（plan/layout/ports.js）
        main.push(...l.cells);
      } else if (l.kind === 'out') {
        outPort = true;
        main.push(...l.cells);
        if (!l.direct && l.seam == null) main.push([l.edge, l.py, 0]);
        if (l.post) main.push(...l.post); // 出口往外多接的一节（边上被别的带压着时，plan/index.js 的 extendCrossedPorts）
        if (l.stub) {
          main.push(...l.stub.slice().reverse());
          outStation = l.station;
        }
      } else {
        main.push(...l.cells);
      }
      continue;
    }
    const s = layout.segments[part.seg];
    if (s.split == null) {
      const xs = s.dir > 0 ? range(s.a, s.b) : range(s.b, s.a);
      main.push(...xs.map((x) => [x, s.y, 0]));
    } else {
      const left = s.split > s.a ? range(s.split - 1, s.a).map((x) => [x, s.y, 0]) : [];
      const right = range(s.split, s.b).map((x) => [x, s.y, 0]);
      if (s.cont === 'L') {
        main.push(...left);
        if (right.length) extra.push(right);
      } else if (s.cont === 'R') {
        main.push(...right);
        if (left.length) extra.push(left);
      } else {
        if (left.length) extra.push(left);
        if (right.length) extra.push(right);
      }
    }
  }
  return { main, extra, inPort, outPort, inStation, outStation };
}
