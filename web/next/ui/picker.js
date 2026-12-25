// 挑物品的弹窗（计算器、生成器换目标）：照线上 4.6 的样子（用户 12/25「大弹窗的内部设计除了圆角参考老的」）——
// 头上一行：标题、几个页签（分段按钮）、带放大镜的搜索框、×；下面照游戏物品面板一行 14 格，每格有底色，现在选的橙框，原料淡一点，空格也画底色。全部直角。
// 格子由页面给：cells(页签, 搜的字, 是手机) → [{ value, name（物品，同 ui/icon.js 认的写法）, label（写在格子下面的名字）, on 现在选的, off 点不了, faint 淡一点 } | null 空格]
import { html, raw } from './html.js';
import { icon, labelOf } from './icon.js';
import { phone } from './phone.js';
import { tr } from './lang.js';

let dlg = null;
// 放大镜、×（同 4.6 的图标：16 像素、2 粗、圆头）
const GLASS = raw('<svg class="nx-pglass" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>');
const X = raw('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>');

/** 开弹窗；选了一格调 onPick(value, 页签) 并关掉 */
/** 格子下面的名字要显示全（用户 12/19：名字被省略号吃掉，三种增产剂都成了「增产剂 …」）：一行放得下就 11 号（长了缩到 10），
 *  再长就折成两行 10 号。格子能写字的宽 56；汉字算一个字宽，别的算半个多一点（同 panel.js 的 goalFont） */
// 外语按译名量（用户 12/25：英文名在格子里被截成「Electromag」）：一行放不下就折两行，字号按两行放得下算，最小 9；在词中间断的加连字符
const tileName = (text) => {
  const shown = tr(String(text));
  let w = 0, cjk = false;
  for (const ch of shown) { const c = ch.charCodeAt(0) > 0x2e80; cjk ||= c; w += c ? 1 : 0.58; }
  const fs = 56 / Math.max(0.1, w);
  if (fs >= 10) return html`<span class="nx-tile-n" style="font-size:${+Math.min(11, fs).toFixed(2)}px">${text}</span>`;
  if (cjk) return html`<span class="nx-tile-n two">${text}</span>`;
  const f2 = +Math.max(9, Math.min(10.5, 112 / w)).toFixed(2);
  return html`<span class="nx-tile-n two lat" style="font-size:${f2}px;line-height:${+(f2 + 2).toFixed(2)}px">${text}</span>`;
};

/** remove：{ label, run } 时标题旁边多一个字按钮（几样目标时「去掉这一样」），点了关弹窗再 run */
export function openPicker({ title, tabs, tab, cells, onPick, remove = null }) {
  dlg?.close();
  dlg = document.createElement('dialog');
  dlg.className = 'nx-picker';
  let cur = tab;
  const draw = () => {
    const q = dlg.querySelector('.nx-find')?.value.trim().toLowerCase() ?? '';
    const list = cells(cur, q, phone());
    dlg.querySelector('.nx-ptabs').innerHTML = String(html`${tabs.map(([k, t]) => html`<button type="button" class="${k === cur ? 'on' : ''}" data-tab="${k}" aria-pressed="${k === cur}">${t}</button>`)}`);
    dlg.querySelector('.nx-pgrid').innerHTML = list.length ? String(html`${list.map((c) => (c
      ? html`<button type="button" class="nx-tile${c.on ? ' on' : ''}${c.faint ? ' faint' : ''}" data-v="${c.value}"${c.off ? html` disabled` : ''} title="${c.tip ?? c.label ?? labelOf(c.name)}">${icon(c.name, 36)}${tileName(c.label ?? labelOf(c.name))}</button>`
      : html`<span class="nx-tile empty" aria-hidden="true"></span>`))}`) : '<p class="nx-pnone">没找到</p>';
  };
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = String(html`<div class="nx-phead"><div class="nx-ptitle"><h2>${title}</h2>${remove ? html`<button type="button" class="nx-pdel">${remove.label}</button>` : ''}</div>
<div class="nx-ptabs" role="group" aria-label="分类"></div>
<label class="nx-pfind">${GLASS}<input class="nx-find" type="search" placeholder="搜索物品" aria-label="搜索物品" autocomplete="off"></label>
<button type="button" class="nx-pclose" aria-label="关闭">${X}</button></div>
<div class="nx-pgrid"></div>`);
  document.body.append(dlg);
  draw();
  dlg.addEventListener('input', (e) => { if (e.target.matches('.nx-find')) draw(); });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('.nx-pclose')) { dlg.close(); return; }
    if (e.target.closest('.nx-pdel')) { dlg.close(); remove.run(); return; }
    const t = e.target.closest('[data-tab]');
    if (t) { cur = t.dataset.tab; draw(); return; }
    const b = e.target.closest('.nx-tile[data-v]');
    if (b && !b.disabled) { dlg.close(); onPick(b.dataset.v, cur); return; }
    if (e.target === dlg) dlg.close(); // 点弹窗外面关
  });
  // 关的时候先等淡出放完（base.css 的 dialog 过渡，关 150ms）再拿掉
  const me = dlg;
  me.addEventListener('close', () => { if (dlg === me) dlg = null; setTimeout(() => me.remove(), 220); });
  dlg.showModal();
  dlg.querySelector('.nx-find').focus();
}
