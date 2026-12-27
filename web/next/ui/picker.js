// 挑物品的弹窗（计算器、生成器换目标）：照线上 4.6 的样子（用户 12/25「大弹窗的内部设计除了圆角参考老的」）——
// 头上一行：标题、几个页签（分段按钮）、带放大镜的搜索框、×；下面照游戏物品面板的格子（picker-grid.js），每格有底色，现在选的橙框，原料淡一点，空格也画底色。全部直角。
// 宽屏上弹窗大小固定：换页签、搜索都不变，格子照窗口的高缩到放得下，不滚（用户 12/26「放整齐，不要上下移动了」）。
// 格子由页面给：cells(页签, 搜的字, 是手机) → [{ value, name（物品，同 ui/icon.js 认的写法）, label（写在格子下面的名字）, on 现在选的, off 点不了, faint 淡一点 } | null 空格]，数组上的 cols 是一行几格
import { html, raw } from './html.js';
import { icon, labelOf } from './icon.js';
import { phone } from './phone.js';
import { tr } from './lang.js';

let dlg = null;
// 放大镜、×（同 4.6 的图标：16 像素、2 粗、圆头）
const GLASS = raw('<svg class="nx-pglass" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>');
const X = raw('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>');

/** 格子下面的名字要显示全（用户 12/19：名字被省略号吃掉，三种增产剂都成了「增产剂 …」；12/25：英文的 Accumulator 从中间断开）：
 *  从 11 号往下试到 8 号，头一个「照词断行、最多两行（小于 9.5 号时三行）、每个词都放得下」的字号就是它。
 *  汉字、假名哪里都能断，别的照空格和连字符断。还放不下的（德语、俄语的长词）8 号，词里断开，最多四行。
 *  room 是格子能写字的宽，em(字) 是一段字有几个字高宽。回 { size, lines, cut } */
export function fitName(text, room, em) {
  const bits = String(text).match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef-]+-?|-|\s+/g) ?? [];
  const parts = bits.map((s) => ({ w: em(s), gap: /^\s/.test(s) }));
  for (let size = 11; size >= 8; size -= 0.5) {
    let lines = 1, x = 0, sp = 0, ok = true;
    for (const { w, gap } of parts) {
      if (gap) { sp = w * size; continue; }
      const need = w * size;
      if (need > room) { ok = false; break; }
      if (x && x + sp + need > room) { lines++; x = need; } else x += (x ? sp : 0) + need;
      sp = 0;
    }
    if (ok && lines <= (size < 9.5 ? 3 : 2)) return { size, lines, cut: false };
  }
  return { size: 8, lines: 3, cut: true };
}
// 词里断开的地方要有连字符：在「元音 + 辅音 + 元音」的辅音前面放软连字符，断在那里才显出来
const VOWEL = 'aeiouyäöüáéíóúàèùâêîôûãõаеёиоуыэюя';
// 俄语常有两个辅音挨着（Пространствен-ный）：从两个辅音中间断
const RU_V = 'аеёиоуыэюя', RU_C = 'бвгджзклмнпрстфхцчшщ';
export const softHyphens = (s) => s.replace(new RegExp(`(?<=[\\p{L}]{2}[${VOWEL}])(?=[^${VOWEL}\\s-][${VOWEL}]\\p{L})|(?<=\\p{L}[${RU_V}][${RU_C}])(?=[${RU_C}][${RU_V}]\\p{L})`, 'giu'), '\u00ad');
/** 开着的弹窗里每格的名字照格子真实的宽定大小（名字放进页面以后才翻，这里先拿译名）；字宽照页面的字体量（Windows 的字比 Mac 宽），量不了时照大概的算 */
function fitNames(box) {
  const tile = box.querySelector('.nx-tile[data-v]'), room = (tile?.clientWidth ?? 0) - 6;
  if (room <= 0) return;
  const pen = document.createElement('canvas').getContext?.('2d'), seen = new Map();
  if (pen) pen.font = `400 100px ${getComputedStyle(tile).fontFamily}`;
  const em = (s) => {
    if (!seen.has(s)) seen.set(s, pen ? pen.measureText(s).width / 100 : [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.58), 0));
    return seen.get(s);
  };
  for (const el of box.querySelectorAll('.nx-tile-n')) {
    const name = tr(el.textContent), { size, lines, cut } = fitName(name, room, em);
    if (cut) el.textContent = softHyphens(name);
    el.style.fontSize = `${size}px`;
    el.style.wordBreak = /^\p{Script=Han}{1,4} \S+$/u.test(name) ? 'keep-all' : ''; // 「增产剂 Mk.III」从空格断，不断成「增产 / 剂 Mk.III」
    el.classList.toggle('two', lines === 2);
    el.classList.toggle('three', lines > 2);
    el.classList.toggle('cut', cut);
  }
}

const ROWS = 8, COLS = 13; // 物品页的行数、列数：弹窗照它定大小

/** remove：{ label, run } 时标题旁边多一个字按钮（几样目标时「去掉这一样」），点了关弹窗再 run。
 *  multi：按住 Shift 连着选（用户 12/26）。{ max, pick(值, 页签), done() }：pick 选上或去掉一样，回现在一共几样；满了没加上回 'full'，这一格不能连着选回 null（照平常那样选）。
 *  弹窗一直开着，关的时候 done()。连着选过以后不按 Shift 再点一样：加上它，关掉 */
export function openPicker({ title, tabs, tab, cells, onPick, remove = null, multi = null }) {
  dlg?.close();
  dlg = document.createElement('dialog');
  dlg.className = 'nx-picker';
  let cur = tab, many = false;
  const found = () => cells(cur, dlg.querySelector('.nx-find')?.value.trim().toLowerCase() ?? '', phone());
  const draw = () => {
    const list = found(), box = dlg.querySelector('.nx-pgrid'), cols = list.cols ?? COLS;
    box.style.setProperty('--cols', cols);
    box.style.setProperty('--rows', Math.max(ROWS, Math.ceil(list.length / cols)));
    dlg.querySelector('.nx-ptabs').innerHTML = String(html`${tabs.map(([k, t]) => html`<button type="button" class="${k === cur ? 'on' : ''}" data-tab="${k}" aria-pressed="${k === cur}">${t}</button>`)}`);
    box.innerHTML = list.length ? String(html`${list.map((c) => (c
      ? html`<button type="button" class="nx-tile${c.on ? ' on' : ''}${c.faint ? ' faint' : ''}" data-v="${c.value}"${c.off ? html` disabled` : ''} title="${c.tip ?? c.label ?? labelOf(c.name)}">${icon(c.name, 36)}<span class="nx-tile-n">${c.label ?? labelOf(c.name)}</span></button>`
      : html`<span class="nx-tile empty" aria-hidden="true"></span>`))}`) : '<p class="nx-pnone">没找到</p>';
    if (dlg.open) fitNames(dlg);
  };
  /** 连着选一样：选上、去掉回 true，满了回 'full'，这一格不能连着选回 false */
  const pickMany = (v) => {
    const n = multi.pick(v, cur);
    if (n == null) return false;
    many = true;
    const on = new Set(found().filter((c) => c?.on).map((c) => String(c.value)));
    for (const b of dlg.querySelectorAll('.nx-tile[data-v]')) b.classList.toggle('on', on.has(b.dataset.v)); // 只换橙框，不重画
    dlg.querySelector('.nx-pdel')?.remove(); // 已经换过、加过，「去掉这一样」指的是哪样说不清了
    const hint = dlg.querySelector('.nx-phint');
    hint.textContent = n === 'full' ? `（最多 ${multi.max} 样）` : `（已选 ${n} 样）`;
    hint.classList.toggle('full', n === 'full');
    return n === 'full' ? n : true;
  };
  dlg.setAttribute('aria-label', title);
  dlg.innerHTML = String(html`<div class="nx-phead"><div class="nx-ptitle"><h2>${title}</h2>${multi ? html`<span class="nx-phint" role="status">（按住 Shift 可以连续选择）</span>` : ''}${remove ? html`<button type="button" class="nx-pdel">${remove.label}</button>` : ''}</div>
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
    if (b && !b.disabled) {
      const v = b.dataset.v;
      if (e.shiftKey && multi && pickMany(v)) return;
      if (many) {
        const got = b.classList.contains('on') || pickMany(v);
        if (got === 'full') return;
        if (got) { dlg.close(); return; }
        many = false; // 换成不能连着选的（消耗页的阵列）
      }
      dlg.close();
      onPick(v, cur);
      return;
    }
    if (e.target === dlg) dlg.close(); // 点弹窗外面关
  });
  dlg.addEventListener('mousedown', (e) => { if (e.shiftKey && e.target.closest('.nx-tile')) e.preventDefault(); }); // 按着 Shift 点，浏览器会拉选一片字
  // 弹窗开着时滚轮什么都不动，后面的页面也不动；搜到的多得一屏放不下才滚那一格一格的
  dlg.addEventListener('wheel', (e) => {
    const g = e.target.closest('.nx-pgrid');
    if (!e.ctrlKey && !(g && g.scrollHeight > g.clientHeight + 1)) e.preventDefault();
  }, { passive: false });
  // 关的时候先等淡出放完（base.css 的 dialog 过渡，关 150ms）再拿掉
  const me = dlg;
  me.addEventListener('close', () => { if (dlg === me) dlg = null; if (many) multi.done(); setTimeout(() => me.remove(), 220); });
  dlg.showModal();
  fitNames(dlg);
  dlg.querySelector('.nx-find').focus();
}
