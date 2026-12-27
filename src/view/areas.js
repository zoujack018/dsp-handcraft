// 跨纬度的蓝图（好几个区，全球蓝图从南极摞到北极）画到一张平面图上时每个区挪多少（格）。
// 区的坐标从区自己的左下角算；anchorLocalOffset 是这个区的左下角相对上一级区（parentIndex）的位置，上一级不一定排在前面
// （全球蓝图里南半球的区一级级挂向赤道那个区，编号却从南极排起），所以按上一级递归着加。
// 每个区都绕满一圈的（全球蓝图）：各区东西向的格数不一样（越往两极越少），按最宽那个区居中摆，画出来是两头尖的一块；
// 不是全球的（跨两三条带的那种）照 anchorLocalOffset 的东西向偏移摆。

/** 每个区 [往东挪几格, 往北挪几格]（下标是区的 index） */
export function areaShifts(areas) {
  const by = new Map(areas.map((a) => [a.index, a]));
  const north = new Map();
  const east = new Map();
  const walk = (a, seen = new Set()) => {
    if (north.has(a.index)) return;
    const up = by.get(a.parentIndex);
    if (!up || seen.has(a.index)) {
      north.set(a.index, 0);
      east.set(a.index, 0);
      return;
    }
    seen.add(a.index);
    walk(up, seen);
    north.set(a.index, north.get(up.index) + a.anchorLocalOffset.y);
    east.set(a.index, east.get(up.index) + a.anchorLocalOffset.x);
  };
  for (const a of areas) walk(a);
  // 绕满一圈：区宽是这条带一圈的格数（每段 5 格），留 2 格余量（有的写一圈少一格）
  const ring = areas.length > 1 && areas.every((a) => a.size.x >= a.areaSegments * 5 - 2);
  const widest = Math.max(0, ...areas.map((a) => a.size.x));
  const out = [];
  for (const a of areas) out[a.index] = [ring ? Math.floor((widest - a.size.x) / 2) : east.get(a.index), north.get(a.index)];
  return out;
}
