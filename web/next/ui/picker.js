// 挑物品的弹窗（计算器、生成器换目标）：上面几个页签（选中的下面一道粗线）、一个搜索框，下面照游戏物品面板一行 14 格摆。
// 格子由页面给：cells(页签, 搜的字, 是手机) → [{ value, name（物品，同 ui/icon.js 认的写法）, label（写在格子下面的名字）, on 现在选的, off 点不了, faint 淡一点 } | null 空格]
import { html } from './html.js';
import { icon, labelOf } from './icon.js';
import { phone } from './phone.js';

let dlg = null;

/** 开弹窗；选了一格调 onPick(value, 页签) 并关掉 */
/** 格子下面的名字要显示全（用户 12/19：名字被省略号吃掉，三种增产剂都成了「增产剂 …」）：一行放得下就 11 号（长了缩到 10），
 *  再长就折成两行 10 号。格子能写字的宽 56；汉字算一个字宽，别的算半个多一点（同 panel.js 的 goalFont） */
const tileName = (text) => {
  let w = 0;
  for (const ch of String(text)) w += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.58;
  const fs = 56 / Math.max(0.1, w);
  if (fs >= 10) return html`<span class="nx-tile-n" style="font-size:${+Math.min(11, fs).toFixed(2)}px">${text}</span>`;
  return html`<span class="nx-tile-n two">${text}</span>`;
};

export function openPicker({ title, tabs, tab, cells, onPick }) {
  dlg?.close();
  dlg = document.createElement('dialog');
  dlg.className = 'nx-picker';
  let cur = tab;
  const draw = () => {
    const q = dlg.querySelector('.nx-find')?.value.trim().toLowerCase() ?? '';
    const list = cells(cur, q, phone());
    dlg.querySelector('.nx-ptabs').innerHTML = String(html`${tabs.map(([k, t]) => html`<button type="button" class="${k === cur ? 'on' : ''}" data-tab="${k}" aria-pressed="${k === cur}"><span class="bl">${t}</span></button>`)}`);
    dlg.querySelector('.nx-pgrid').innerHTML = list.length ? String(html`${list.map((c) => (c
      ? html`<button type="button" class="nx-tile${c.on ? ' on' : ''}${c.faint ? ' faint' : ''}" data-v="${c.value}"${c.off ? html` disabled` : ''} title="${c.tip ?? c.label ?? labelOf(c.name)}">${icon(c.name, 36)}${tileName(c.label ?? labelOf(c.name))}</button>`
      : html`<span class="nx-tile empty"></span>`))}`) : '<p class="nx-pnone">没找到</p>';
  };
  dlg.innerHTML = String(html`<form method="dialog" class="nx-phead"><h2 class="nx-ptitle">${title}</h2><button class="nx-pclose" value="close" aria-label="关掉"><span class="bl">关掉</span></button></form>
<div class="nx-pbar"><div class="nx-ptabs" role="tablist"></div><input class="nx-find" type="search" placeholder="搜名字" aria-label="搜名字" autocomplete="off"></div>
<div class="nx-pgrid"></div>`);
  document.body.append(dlg);
  draw();
  dlg.addEventListener('input', (e) => { if (e.target.matches('.nx-find')) draw(); });
  dlg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { cur = t.dataset.tab; draw(); return; }
    const b = e.target.closest('.nx-tile[data-v]');
    if (b && !b.disabled) { dlg.close(); onPick(b.dataset.v, cur); return; }
    if (e.target === dlg) dlg.close(); // 点弹窗外面关
  });
  dlg.addEventListener('close', () => { dlg?.remove(); dlg = null; });
  dlg.showModal();
  dlg.querySelector('.nx-find').focus();
}
