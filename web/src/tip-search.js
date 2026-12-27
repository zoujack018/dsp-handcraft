// 目录和分组页都能直接查本语言的标题。分组地址复用导航链接（第一项是全部），兼容离线版。
export function findTips(entries, query) {
  const terms = [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
  const matches = [];
  if (terms.length) {
    for (const item of entries) {
      const title = item.title.toLowerCase();
      const group = item.group.toLowerCase();
      if (!terms.every((term) => title.includes(term) || group.includes(term))) continue;
      const score = terms.filter((term) => title.includes(term)).length;
      matches.push({ item, score });
    }
    matches.sort((a, b) => b.score - a.score);
  }
  return { terms: terms.sort((a, b) => b.length - a.length), items: matches.map((x) => x.item) };
}

// 检索和交互两个函数以原文嵌入页面，不依赖打包器、远程请求或浏览器存储。
function initSearch(find) {
  const get = (id) => document.getElementById(id);
  const box = get('tip-find');
  if (!box.showModal) return;
  const trigger = get('tip-open');
  const field = get('tip-search');
  const clear = get('tip-clear');
  const list = get('tip-list');
  const count = get('tip-count');
  const { groups, labels } = JSON.parse(get('tip-index').textContent);
  const categories = document.querySelectorAll('.chips a');
  const entries = groups.flatMap(([, group, questions, icon], i) => {
    const url = categories[i + 1].href;
    return questions.map(([key, title]) => ({ title, group, icon, href: url + '#' + key }));
  });
  let terms = [], current = null;

  function highlight(text, matches = terms) {
    const span = document.createElement('span');
    const value = text.toLowerCase();
    let start = 0;
    for (let i = 0; i < text.length;) {
      const term = matches.find((s) => value.startsWith(s, i));
      if (!term) { i++; continue; }
      const mark = document.createElement('mark');
      mark.textContent = text.slice(i, i + term.length);
      span.append(text.slice(start, i), mark);
      i += term.length;
      start = i;
    }
    span.append(text.slice(start));
    return span;
  }

  function select(link) {
    if (link === current) return;
    current?.setAttribute('aria-selected', 'false');
    current = link;
    if (current) {
      current.setAttribute('aria-selected', 'true');
      field.setAttribute('aria-activedescendant', current.id);
    } else field.removeAttribute('aria-activedescendant');
  }

  function render() {
    const found = find(entries, field.value);
    terms = found.terms;
    clear.hidden = !field.value;
    const links = found.items.map(({ title, group, icon, href }, i) => {
      const link = document.createElement('a');
      link.href = href;
      link.id = 'tip-hit-' + i;
      link.tabIndex = -1;
      link.setAttribute('role', 'option');
      link.setAttribute('aria-selected', 'false');
      const img = document.createElement('img');
      img.src = icon;
      img.alt = '';
      img.width = img.height = 26;
      const categoryTerms = terms.filter((s) => !title.toLowerCase().includes(s));
      link.append(img, highlight(title), highlight(group, categoryTerms));
      return link;
    });
    list.replaceChildren(...links);
    list.hidden = !links.length;
    field.setAttribute('aria-expanded', String(!list.hidden));
    list.scrollTop = 0;
    select(list.firstElementChild);
    count.textContent = !terms.length ? '' : links.length ? labels.count.replace('{n}', links.length) : labels.empty;
  }

  function fit() {
    const viewport = window.visualViewport;
    if (viewport) box.style.setProperty('--viewport', viewport.height + 'px');
  }
  function open() {
    if (box.open) return;
    field.value = '';
    render();
    fit();
    box.showModal();
    field.focus({ preventScroll: true });
    window.visualViewport?.addEventListener('resize', fit);
  }
  box.addEventListener('close', () => {
    if (!box.open) window.visualViewport?.removeEventListener('resize', fit);
  });
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  get('tip-close').addEventListener('click', () => box.close());
  clear.addEventListener('click', () => {
    field.value = '';
    render();
    field.focus({ preventScroll: true });
  });
  list.addEventListener('pointermove', (e) => {
    const link = e.target.closest('a');
    if (link && e.pointerType === 'mouse') select(link);
  });
  list.addEventListener('mousedown', (e) => { if (e.button === 0) e.preventDefault(); });
  list.addEventListener('click', (e) => {
    if (e.target.closest('a') && !e.metaKey && !e.ctrlKey && !e.shiftKey) box.close();
  });
  field.addEventListener('input', render);
  field.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      box.close();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      current?.click();
    } else if (current && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      select(e.key === 'ArrowDown' ? current.nextElementSibling || list.firstElementChild : current.previousElementSibling || list.lastElementChild);
      current.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.altKey || e.shiftKey || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
    if (!box.open && e.target.closest('textarea, input, [contenteditable]')) return;
    e.preventDefault();
    open();
  });
  trigger.title = trigger.getAttribute('aria-label') + (/Mac/.test(navigator.platform) ? ' (⌘K)' : ' (Ctrl+K)');
  trigger.addEventListener('click', open);
  trigger.hidden = false;
}

// 新版资料页（web/next/tools/tips）只用 findTips：这串字标成 pure，打包时没用到就连 initSearch 一起丢掉；旧版 site.js 照旧拿这串字
const searchScript = () => `;(${initSearch})(${findTips});`;
export const SEARCH_SCRIPT = /* @__PURE__ */ searchScript();

export const SEARCH_CSS = `
#tip-find:not([open]) { display: none; }
#tip-open, #tip-find {
  color: var(--text); background: var(--surface);
  background: light-dark(rgb(255 255 255 / .89), rgb(49 49 53 / .84));
  -webkit-backdrop-filter: blur(28px) saturate(150%); backdrop-filter: blur(28px) saturate(150%);
  border: 1px solid var(--line-2); padding: 0;
}
#tip-open {
  position: fixed; z-index: 9; right: max(28px, env(safe-area-inset-right)); bottom: calc(28px + env(safe-area-inset-bottom));
  width: 52px; height: 52px; border-radius: 50%; cursor: pointer;
  box-shadow: inset 0 1px 1px #ffffff26, 0 2px 5px #0001, 0 6px 24px #0002;
}
#tip-open svg { display: block; margin: auto; }
#tip-open:focus-visible, #tip-find button:focus-visible { outline: 2px solid var(--accent-ink); outline-offset: 2px; }
html:has(#tip-find[open]) { overflow: hidden; }
#tip-open:has(+ dialog[open]) { visibility: hidden; }
#tip-find {
  --viewport: 100dvh; --offset: min(22vh, 225px, var(--viewport) * .22);
  position: fixed; inset: var(--offset) 0 auto; width: min(660px, 100% - 32px);
  max-width: none; max-height: none; margin: 0 auto; border-radius: 21px; overflow: hidden;
  box-shadow: inset 0 1px 0 #ffffff1c, 0 8px 18px #0001, 0 22px 72px #0004;
}
#tip-find::backdrop { background: rgb(10 14 25 / .23); -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px); }
.tip-input { display: flex; align-items: center; height: 68px; padding: 0 16px 0 21px; color: var(--text-2); }
.tip-input > svg { flex: none; width: 27px; height: 27px; margin-right: 15px; }
#tip-search {
  flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; background: none; outline: 0;
  appearance: none; color: var(--text); font: 24px/1.3 var(--ui); caret-color: #3989fa;
}
#tip-search::placeholder { color: var(--text-2); opacity: 1; }
#tip-search::-webkit-search-cancel-button { display: none; }
#tip-find button { font: 13px/1 var(--ui); flex: none; color: var(--text-2); background: none; border: 0; padding: 0; height: 42px; min-width: 42px; cursor: pointer; }
#tip-clear svg { vertical-align: middle; }
#tip-close span:first-child { display: inline-block; padding: 4px 7px 5px; border: 1px solid var(--line-2); border-radius: 6px; }
#tip-close span:last-child { display: none; }
#tip-list {
  max-height: min(385px, var(--viewport) - var(--offset) - 124px); overflow-y: auto; overscroll-behavior: contain;
  padding: 8px; scroll-padding: 8px; border-top: 1px solid var(--line-2); scrollbar-width: thin;
}
#tip-list a {
  display: grid; grid-template-columns: 26px 1fr auto; gap: 12px; align-items: center;
  padding: 10px 14px; border-radius: 11px; font: 15px/1.45 var(--ui); overflow-wrap: anywhere;
}
#tip-list a span:last-child { font-size: 13px; color: var(--text-2); }
#tip-list mark { background: transparent; color: light-dark(#1057a9, #a9d2ff); font-weight: 600; }
#tip-list a[aria-selected="true"] { background: #1268d8; color: white; }
#tip-list a[aria-selected="true"] mark { color: inherit; }
#tip-list a[aria-selected="true"] span:last-child { color: rgb(255 255 255 / .92); }
@media (pointer: coarse) {
  #tip-list a[aria-selected="true"] { background: var(--line); color: var(--text); }
  #tip-list a[aria-selected="true"] span:last-child { color: var(--text-2); }
}
.tip-meta { display: flex; justify-content: space-between; align-items: center; color: var(--text-2); font: 12px/1.5 var(--ui); }
#tip-count:not(:empty) { padding: 9px 20px 11px; }
#tip-count + span { padding-right: 20px; }
#tip-list[hidden] + .tip-meta #tip-count + span { display: none; }
#tip-list[hidden] + .tip-meta #tip-count:not(:empty) { width: 100%; border-top: 1px solid var(--line-2); text-align: center; font-size: 15px; padding: 26px 16px; }
#tip-list:not([hidden]) + .tip-meta { border-top: 1px solid var(--line); }
@media (hover: hover) {
  #tip-open:hover { background: var(--surface); transform: scale(1.05); }
  #tip-find button:hover { color: var(--text); }
}
@media (prefers-reduced-motion: no-preference) {
  #tip-open { transition: transform .18s ease, background-color .18s ease; }
  #tip-find[open] { animation: tip-show .16s ease-out; }
  @keyframes tip-show { from { opacity: 0; transform: translateY(-4px) scale(.985); } }
}
@media (max-width: 639px), (max-height: 500px) {
  #tip-open { width: 48px; height: 48px; right: calc(16px + env(safe-area-inset-right)); bottom: calc(16px + env(safe-area-inset-bottom)); }
  #tip-find { --offset: max(12px, env(safe-area-inset-top), min(9vh, var(--viewport) * .12)); width: min(600px, 100% - 24px); border-radius: 18px; }
  .tip-input { height: 56px; padding: 0 10px 0 15px; }
  .tip-input > svg { width: 22px; height: 22px; margin-right: 10px; }
  #tip-search { font-size: 18px; }
  #tip-close span:first-child, #tip-count + span { display: none; }
  #tip-close span:last-child { display: block; font-size: 15px; padding-inline: 4px; }
  #tip-list {
    padding: 6px 6px 12px; max-height: min(454px, var(--viewport) - var(--offset) - 112px);
    mask-image: linear-gradient(black calc(100% - 12px), transparent);
  }
  #tip-list a { grid-template-columns: 26px 1fr; gap: 2px 10px; padding: 9px 10px; }
  #tip-list img { grid-row: span 2; }
  #tip-list a span:last-child { font-size: 12px; }
  #tip-count:not(:empty) { padding: 7px 16px 9px; }
  #tip-list a span:nth-child(2) { text-wrap: pretty; }
}
`;
