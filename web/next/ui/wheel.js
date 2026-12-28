// 画布上的滚轮（用户 12/26）：平常滚的是整页，鼠标停在画布上也一样；在画布里点一下，滚轮才放大缩小，鼠标离开画布又变回滚整页。
// 种子查找器的星图不用先点（用户 12/27），别的画布都一样。按着 Ctrl / ⌘ 滚、触控板双指捏不用先点
const areas = new Map(); // 画布 → 点过、鼠标还没离开
function press(e) {
  if (e.pointerType === 'touch') return;
  for (const box of areas.keys()) if (box.contains(e.target)) areas.set(box, true);
}

/** box：一块画布；always()：不用点也缩放（大图铺满时没有页面可滚）。返回一个函数：这一下滚轮该不该缩放 */
export function wheelArea(box, always = () => false) {
  if (!areas.size) globalThis.addEventListener?.('pointerdown', press, true); // 图上的点击有的会拦下来，在外面先收到
  areas.set(box, false);
  // 画布上面还叠着提示、尺寸线：离开整块画布才算离开
  (box.closest?.('.nx-canvas') ?? box).addEventListener?.('pointerleave', () => areas.set(box, false));
  // 页面还在惯性里滑的时候点了画布：那一串滚动拦不住（cancelable 是 false），不缩放，不然一边滑一边放大
  return (e) => e.ctrlKey || e.metaKey || (e.cancelable !== false && (areas.get(box) || always()));
}

/** 滚轮一下缩放几倍（同蓝图画布 web/src/viewer.js）；page 是画布的高（滚轮按页算时用） */
export function wheelFactor(e, page) {
  const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? page : 1);
  return Math.exp(-Math.max(-150, Math.min(150, d)) * 0.003);
}
