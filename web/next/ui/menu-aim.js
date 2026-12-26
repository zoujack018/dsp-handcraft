// 二级菜单的鼠标路径（用户 12/25「二级菜单加一个方便选择的鼠标路径」）：从这一行斜着移去二级菜单，路上划过别的行也不换。
// 做法：从鼠标到二级菜单靠近这边的上下两个角拉一个看不见的三角，放在这一行里面、盖住别的行；鼠标在三角里，样式的 :hover 就还算指着这一行。
// 往菜单那边走，三角跟着鼠标变小；往回走、上下走出三角、停住不动，就收掉，底下那一行照常亮。
const BACK = 4; // 三角的尖往后退几像素：手抖一下不算走出去
const PAD = 8; // 上下两个角各放宽一点
const WAIT = 300; // 在别的行上停这么久（毫秒），就当是要那一行

/** 三角的位置和形状：p 鼠标，row 这一行、sub 二级菜单的框（getBoundingClientRect）；left、top 相对这一行。鼠标已经到菜单那边了给 null */
export function aimShape(p, row, sub) {
  const right = sub.left + sub.right > row.left + row.right, near = right ? sub.left : sub.right;
  if (right ? p.x >= near : p.x <= near) return null;
  const tip = p.x + (right ? -BACK : BACK), top = Math.min(p.y, sub.top - PAD), bottom = Math.max(p.y, sub.bottom + PAD), left = Math.min(tip, near);
  const at = (x, y) => `${x - left}px ${y - top}px`;
  return { right, left: left - row.left, top: top - row.top, width: Math.abs(near - tip), height: bottom - top, clip: `polygon(${at(tip, p.y)}, ${at(near, sub.top - PAD)}, ${at(near, sub.bottom + PAD)})` };
}

/** rows：带二级菜单的那一行，any：菜单里的任何一行，sub：行里的二级菜单（都是选择器）。只管鼠标，触屏和键盘照旧 */
export function aimMenus({ rows, any, sub }) {
  let tri = null, timer = 0, x = 0;
  const off = () => { clearTimeout(timer); tri?.remove(); };
  const make = () => {
    const el = document.createElement('i');
    el.setAttribute('aria-hidden', 'true');
    // 三角底下的那一行照样能点
    el.addEventListener('click', (e) => {
      off();
      // 不用 .click()：那样算键盘点的，选完会把焦点框留在顶上那格
      document.elementFromPoint(e.clientX, e.clientY)?.closest('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: e.detail, clientX: e.clientX, clientY: e.clientY }));
    });
    return el;
  };
  const cover = (row, e) => {
    const m = row.querySelector(sub), s = m && aimShape({ x: e.clientX, y: e.clientY }, row.getBoundingClientRect(), m.getBoundingClientRect());
    if (!s) return off();
    tri ??= make();
    tri.style.cssText = `position:absolute;cursor:pointer;z-index:1;left:${s.left}px;top:${s.top}px;width:${s.width}px;height:${s.height}px;clip-path:${s.clip}`;
    tri.dataset.to = s.right ? '1' : '-1';
    if (tri.parentElement !== row) row.append(tri);
  };
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const go = (e.clientX - x) * Number(tri?.dataset.to ?? 1);
    x = e.clientX;
    clearTimeout(timer);
    if (tri && e.target === tri) {
      if (go < -1) return off();
      timer = setTimeout(off, WAIT);
      if (go > 0) cover(tri.parentElement, e); // 上下走不跟：慢慢往下移的，走出三角就换行
      return;
    }
    const row = e.target.closest?.(any);
    if (row?.matches(rows)) cover(row, e);
    else if (tri?.isConnected) off();
  });
}
