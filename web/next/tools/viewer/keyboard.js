// 图上的工厂、仓库和物流站。站的 data-station 是从零数的序号，换型号后靠蓝图里的建筑索引找回。
export function buildingButtons(cam, model, nameOf) {
  const machines = new Map([...model.machines, ...model.others].map((m) => [m.index, m]));
  const buttons = new Map();
  for (const node of cam.querySelectorAll('[data-machine], [data-station]')) {
    const { machine, station } = node.dataset;
    const st = station != null ? model.stations[Number(station)] : null;
    const m = st ?? machines.get(Number(machine));
    if (!m) continue;
    const label = st ? `T${st.no} ${nameOf(m.itemId)}` : m.tag ? `${m.tag} ${nameOf(m.g.product || m.itemId)}` : nameOf(m.itemId);
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', label);
    node.setAttribute('aria-describedby', 'vw-key-help');
    node.setAttribute('tabindex', '-1');
    buttons.set(node, {
      node, index: m.index, label, sel: st ? { station: Number(station) } : { machine: m.index },
      x: st ? st.x : m.cx, y: st ? st.y : m.cy, w: st ? 6.8 : m.w, h: st ? 6.8 : m.h,
    });
  }
  return buttons;
}

export const directions = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

// 优先选正前方 90° 内最近的建筑，错开的两排也能上下走。扇区里没有才找侧前方。
export function nearest(buttons, from, [dx, dy]) {
  let best, dist = Infinity, direct = false;
  for (const b of buttons.values()) {
    const x = b.x - from.x, y = b.y - from.y, ahead = dx * x + dy * y;
    if (ahead <= 0) continue;
    const straight = ahead >= Math.abs(dx * y - dy * x), d = x * x + y * y;
    if (straight === direct ? d >= dist : !straight) continue;
    best = b;
    dist = d;
    direct = straight;
  }
  return best;
}

// 角标在尺寸线那层按像素画，缩小后仍能找到，复制图片和放大镜里都没有。
export function corners(b, [x, y], scale) {
  const w = b.w * scale / 2 + 5, h = b.h * scale / 2 + 5;
  const l = Math.min(14, w * 0.7, h * 0.7);
  let path = '';
  for (const i of [-1, 1]) for (const j of [-1, 1]) path += `M${x + i * w} ${y + j * (h - l)}v${j * l}h${-i * l}`;
  return `<g class="vw-corners"><path d="${path}"/><path d="${path}"/></g>`;
}
