// 资料搜索（样图 17、19）：从右上角那格长出来，盖住中间和右边（手机上整屏）；答案跟着问题一起给（右边的关键数）。
// 怎么搜同旧版（web/src/tip-search.js 的 findTips：问题和章名里都有才算，问题里有的排前面），题目表打包成模块 nx:tips，点了才下
import { findTips } from '../../../src/tip-search.js';
import { INDEX as ALL } from 'nx:tips';
import { LANG, LANG_DIR } from '../../ui/lang.js';
import { newUrl } from '../../lib/links.js';

const INDEX = ALL[LANG] ?? ALL.zh; // 这一页那种语言的题目（资料只有中文、繁体、英文）
const DIR = ALL[LANG] && LANG_DIR ? `${LANG_DIR}/` : '';
import { hitRow } from './parts.js';

const ENTRIES = INDEX.items.map(([g, id, title, key]) => ({ n: g + 1, title, group: INDEX.groups[g][1], key, href: newUrl(`/${DIR}tips/${INDEX.groups[g][0]}/#${id}`) }));

export function createSearch(root) {
  const field = root.querySelector('.tp-fin'), list = root.querySelector('.tp-hits'), foot = root.querySelector('.tp-ffoot'), count = root.querySelector('.tp-fcount');
  const clear = root.querySelector('.tp-fclr'), cancel = root.querySelector('.tp-fesc');
  let hits = [], terms = [], on = 0, back = null;

  const select = (i, scroll = true) => {
    const rows = list.children;
    if (!rows.length) return;
    on = (i + rows.length) % rows.length;
    for (const [k, r] of [...rows].entries()) r.setAttribute('aria-selected', String(k === on));
    field.setAttribute('aria-activedescendant', rows[on].id);
    if (scroll) rows[on].scrollIntoView({ block: 'nearest' });
  };
  const render = () => {
    const found = findTips(ENTRIES, field.value);
    hits = found.items;
    terms = found.terms;
    list.innerHTML = hits.map((h, i) => String(hitRow(h, terms, i, i === 0))).join('');
    list.hidden = !hits.length;
    field.setAttribute('aria-expanded', String(!!hits.length));
    clear.hidden = !field.value;
    foot.hidden = !terms.length;
    count.textContent = !terms.length ? '' : hits.length ? `${hits.length} 条` : '没找到，换个短词试试';
    root.classList.toggle('none', !!terms.length && !hits.length);
    on = 0;
    if (hits.length) field.setAttribute('aria-activedescendant', 'tp-hit-0');
    else field.removeAttribute('aria-activedescendant');
    list.scrollTop = 0;
  };
  const open = (from) => {
    if (root.open && back) { field.focus(); return; }
    back = from;
    document.documentElement.classList.add('tp-finding');
    render();
    if (!root.open) root.showModal();
    field.focus({ preventScroll: true });
    field.select();
  };
  const close = () => {
    if (!root.open) return;
    root.close();
    document.documentElement.classList.remove('tp-finding');
    back?.focus?.({ preventScroll: true });
    back = null;
  };
  /** 打开一条：同一页的就地跳过去、关上搜索；别的章换页 */
  const go = (a, e) => {
    const u = new URL(a.href);
    if (u.pathname === location.pathname && !(e?.metaKey || e?.ctrlKey || e?.shiftKey)) {
      e?.preventDefault();
      close();
      history.pushState(null, '', u.hash);
      document.getElementById(u.hash.slice(1))?.scrollIntoView();
      dispatchEvent(new Event('scroll'));
    } else if (!e) location.href = a.href;
    else if (!(e.metaKey || e.ctrlKey || e.shiftKey)) close();
  };

  field.addEventListener('input', render);
  root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  root.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    // 结果靠方向键选。首尾接起来，Tab 不跑到浏览器地址栏。
    if (e.key === 'Tab' && e.target === (e.shiftKey ? field : cancel)) {
      e.preventDefault();
      (e.shiftKey ? cancel : field).focus();
    }
  });
  field.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); select(on + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const a = list.children[on]; if (a) go(a); }
  });
  list.addEventListener('pointermove', (e) => {
    const a = e.target.closest('.tp-hit');
    if (a && e.pointerType === 'mouse') select([...list.children].indexOf(a), false);
  });
  list.addEventListener('mousedown', (e) => { if (e.button === 0) e.preventDefault(); }); // 点结果时输入框不丢焦点
  list.addEventListener('click', (e) => { const a = e.target.closest('.tp-hit'); if (a) go(a, e); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'close') close();
    else if (b.dataset.act === 'clear') { field.value = ''; render(); field.focus(); }
  });
  return { open, close, render };
}
