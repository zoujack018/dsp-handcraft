// 小菜单（点小箭头、「调整」出来的几项，样式 panel.css）：C1 墨线框（12/24 画稿）。一项一行，名字一列对齐，右边小字紧跟着；现在选的那项粗一点、下面一道粗线（选中统一是下面一道粗线）。
// 开的时候从按钮那边淡入、挪 4 像素（panel.css 的 @starting-style，同旧版）；点外面、按 Esc、点开它的那行滚走了就关，按 Esc 关的焦点回到那个按钮
import { html } from './html.js';
import { icon } from './icon.js';

const itemRole = (it) => {
  if (it.role === 'menuitem') return html`role="menuitem"`;
  return html`role="${it.role ?? 'menuitemradio'}" aria-checked="${it.on ? 'true' : 'false'}"`;
};

/**
 * items 每项 { value, label, note, on, disabled, cols, role, icon }（默认单选，动作项不标选中），或 { group: '一组的小标题' }（空字串是一道分隔线），或 { head: ['第一栏', '数1', '数2'…] }（带数的几行上面那行栏名）；
 * cols 是靠右的几栏数（计算器「怎么喷」四种方案比设备、用电、原料），own 第几栏加粗。title 是最上面一行小字
 */
export const menuHtml = ({ title = '', items }) => html`<div class="nx-menu" role="menu">${title ? html`<p class="nx-menu-t bl">${title}</p>` : ''}${items.map((it) => it.head ? html`<p class="nx-menu-h bl" role="presentation">${it.head.map((h, i) => html`<span class="${i ? 'nx-mi-c' : 'nx-mi-hl'}">${h}</span>`)}</p>` : it.group === '' ? html`<hr class="nx-menu-sep">` : it.group ? html`<p class="nx-menu-t nx-menu-g bl" role="presentation">${it.group}</p>` : html`<button type="button" ${itemRole(it)} class="nx-mi${it.on ? ' on' : ''}" data-v="${it.value}"${it.disabled ? html` disabled` : ''}>${it.icon ? icon(it.icon) : ''}<span class="nx-mi-l bl">${it.label}</span>${it.note ? html`<span class="nx-mi-n bl">${it.note}</span>` : ''}${(it.cols ?? []).map((v, i) => html`<span class="nx-mi-c num bl${it.own === i ? ' own' : ''}">${v}</span>`)}</button>`)}</div>`;

let open = null;

/** 一块里第一段看得见的字：左边在哪、多大 */
function firstText(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.data.trim()) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    if (b.width) return { x: b.left, size: parseFloat(getComputedStyle(n.parentElement).fontSize) };
  }
  return null;
}

/** 在 anchor 下面（放不下就上面）开一个菜单；选了一项调 onPick(value) */
export function openMenu(anchor, spec, onPick) {
  closeMenu();
  const host = document.createElement('div');
  host.className = 'nx-menu-host';
  host.innerHTML = String(menuHtml(spec));
  document.body.append(host);
  window.dsphcFlush?.(); // 外语：先翻好再量，不然照中文的宽度摆，翻完就伸出屏幕右边
  const menu = host.firstElementChild, r = anchor.getBoundingClientRect(), from = firstText(anchor);
  // 字和点开它的那行字一样大、左边对齐，菜单至少和那行一样宽（右边放得下的话；17 是菜单的框加左边空）（用户 12/25「字体应该跟原文一样大，而且要跟原文强制对齐」）
  if (from) menu.style.setProperty('--mfs', `${Math.min(14, Math.max(12, from.size))}px`);
  menu.style.minWidth = `${Math.max(160, Math.min(Math.round(r.width) + 34, Math.floor(innerWidth - 8 - (from?.x ?? r.left) + 17)))}px`;
  // 名字一列对齐：量出最宽的名字，每项的名字都占这么宽（右边的小字就排成一列）
  const tw = Math.max(0, ...[...menu.querySelectorAll('.nx-mi-l')].map((l) => l.getBoundingClientRect().width));
  if (tw) menu.style.setProperty('--tw', `${Math.ceil(tw)}px`);
  const mh = menu.offsetHeight, mw = menu.offsetWidth, up = r.bottom + 4 + mh > innerHeight - 8;
  menu.style.left = '0px';
  const item = menu.querySelector('.nx-mi-l'), mine = from && item && firstText(item);
  const left = mine ? from.x - mine.x : r.left;
  menu.style.left = `${Math.max(4, Math.min(left, innerWidth - mw - 8))}px`;
  menu.style.top = `${up ? Math.max(8, r.top - 4 - mh) : r.bottom + 4}px`;
  menu.classList.toggle('up', up); // 开在按钮上面的从下往上淡入
  const onDoc = (e) => { if (!host.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closeMenu();
    anchor.focus?.();
  };
  // 点开它的那行挪走了（手机滑页面、转屏）：收起，不留在原地挡着别的
  const onMove = (e) => {
    if (e.type === 'scroll' && host.contains(e.target)) return;
    const q = anchor.getBoundingClientRect();
    if (Math.hypot(q.left - r.left, q.top - r.top) > 4) closeMenu();
  };
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b || b.disabled) return;
    closeMenu();
    onPick(b.dataset.v);
  });
  setTimeout(() => document.addEventListener('pointerdown', onDoc), 0);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('scroll', onMove, { capture: true, passive: true });
  addEventListener('resize', onMove);
  open = { host, off: () => { document.removeEventListener('pointerdown', onDoc); document.removeEventListener('keydown', onKey, true); document.removeEventListener('scroll', onMove, true); removeEventListener('resize', onMove); } };
  const current = spec.focusFirst ? null : menu.querySelector('.on');
  (current ?? menu.querySelector('[data-v]:not([disabled])'))?.focus();
}

export function closeMenu() {
  if (!open) return;
  open.off();
  open.host.remove();
  open = null;
}
