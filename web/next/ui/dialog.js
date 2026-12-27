// 弹窗和小注（样式 dialog.css）。样子照样图 15-说明弹窗、11-菜单和小注：
// - 弹窗：白底、深色外框，标题用名称字号加粗、右上角 ×，下面一排按钮（橙色的是下一步，别的描边）；点外面、按 Esc、点 × 关；
// - 小注：指着（或用键盘到）带点线的标签时，旁边出一块说明，移开就收，不用点
import { html, inner } from './html.js';
import { cross } from './glyphs.js';

/**
 * title 标题；body 中间（html`` 拼的；普通字符串会转义）；actions [{ label, act, hot }]，点了调 onAct(act, close)；width 宽；cls 另加的类。
 * 返回 { el, close }
 */
export function openDialog({ title, body, actions = [], width = 520, cls = '', onAct, onClose }) {
  const d = document.createElement('dialog');
  d.className = `nx-dlg${cls ? ` ${cls}` : ''}`;
  d.style.width = `${width}px`;
  d.innerHTML = String(html`<header class="nx-dlg-h"><h2 class="nx-dlg-t bl">${title}</h2><button class="nx-dlg-x" type="button" data-dlg="close" aria-label="关上">${cross()}</button></header>
<div class="nx-dlg-b">${body}</div>${actions.length ? html`<footer class="nx-dlg-f">${actions.map((a) => html`<button class="nx-dlg-btn${a.hot ? ' hot' : ''}" type="button" data-dlg="${a.act}"><span class="bl">${a.label}</span></button>`)}</footer>` : ''}`);
  document.body.append(d);
  const close = () => d.open && d.close();
  d.addEventListener('click', (e) => {
    if (e.target === d) return close(); // 点外面（弹窗外的那层）
    const b = e.target.closest('[data-dlg]');
    if (!b) return;
    if (b.dataset.dlg === 'close') return close();
    onAct?.(b.dataset.dlg, close);
  });
  d.addEventListener('close', () => {
    d.remove();
    onClose?.();
  });
  d.showModal();
  d.querySelector('.nx-dlg-btn.hot, .nx-dlg-btn')?.focus();
  return { el: d, close };
}

let tip = null;
/** 小注：贴着 anchor 右边（放不下就左边）出一块说明；body 是 html`` 或 raw()，普通字符串会转义 */
export function showTip(anchor, body, { width = 320 } = {}) {
  hideTip();
  tip = document.createElement('div');
  tip.className = 'nx-tipbox';
  tip.setAttribute('role', 'tooltip');
  tip.style.width = `${width}px`;
  tip.innerHTML = inner(body);
  document.body.append(tip);
  const r = anchor.getBoundingClientRect(), h = tip.offsetHeight;
  const side = anchor.closest('.nx-side');
  const left = side ? side.getBoundingClientRect().right + 8 : r.right + 12;
  tip.style.left = `${Math.min(left, innerWidth - width - 8)}px`;
  tip.style.top = `${Math.max(56, Math.min(r.top - 12, innerHeight - h - 8))}px`;
}
export function hideTip() {
  tip?.remove();
  tip = null;
}
