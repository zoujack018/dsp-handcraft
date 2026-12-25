// 游戏资料页里的脚本：全文打包时已经写在页面上（view.js），这里只接——
// 搜索（右上角橙色那格、手机底栏「搜索」、⌘K / Ctrl+K、/），点了才下 search.js 和题目表；
// 一章那页左边目录跟着读到哪条（加粗、下面一道线，放不下时目录自己滚过去）；手机底栏；页底「提个问题」
import { wireTopbar } from '../../ui/topbar.js';
import { LANG_DIR, LANG } from '../../ui/lang.js';
import { newUrl, toolHref } from '../../lib/links.js';
import { phone } from '../../ui/phone.js';
import { reportBase, SESSION } from '../../../src/telemetry.js';
import { wireCollector } from '../../../tip-collector.js';
import { xmasOn } from '../../ui/season.js';

wireTopbar(undefined, { tool: 'tips' });
// 手机上五个工具一行放不下、左右滑：「游戏资料」在最后，先滚进来（同旧版资料页的 NAV_SCROLL）
{
  const tabs = document.querySelector('.nx-tabs'), on = tabs?.querySelector('.nx-tab.on');
  if (on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft + on.offsetWidth - tabs.clientWidth + 16;
}

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const kind = document.body.dataset.tp;
wireCollector(document); // 轨道采集器小计算器（只有「配方产量」那章有）

// ---------- 搜索 ----------
const dialog = $('.tp-find'), retry = $('.tp-fretry');
let S = null, pending = null, back = null;
// 预取和点击共用一次下载。失败后下一次点击可以重新下载。
const search = () => (pending ??= import('./search.js').catch((err) => { pending = null; throw err; }));
async function openSearch(from = document.activeElement) {
  toggleToc(false);
  if (S) return S.open(from);
  if (!dialog.open) {
    back = from;
    document.documentElement.classList.add('tp-finding');
    dialog.showModal();
  }
  const count = $('.tp-fcount');
  dialog.classList.add('none');
  $('.tp-ffoot').hidden = false;
  $('.tp-fclr').hidden = true;
  retry.hidden = true;
  count.textContent = '正在打开搜索…';
  try {
    const mod = await search();
    if (!dialog.open || S) return;
    S = mod.createSearch(dialog);
    S.open(back);
  } catch {
    if (!dialog.open) return;
    count.textContent = '搜索没载入';
    retry.hidden = false;
    retry.focus();
  }
}
retry.addEventListener('click', () => openSearch(back));
// 下载中仍能关掉。迟到的搜索模块不能把关掉的对话框重新打开。
dialog.addEventListener('click', (e) => {
  if (!S && e.target.closest('[data-act="close"]')) dialog.close();
});
dialog.addEventListener('close', () => {
  if (!S) {
    document.documentElement.classList.remove('tp-finding');
    back?.focus?.({ preventScroll: true });
  }
});
// 空下来就先把搜索那块下好，第一次点不用等
(window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => { search().catch(() => {}); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="find"]');
  if (b) { e.preventDefault(); openSearch(b); }
});
document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.altKey) return;
  const inField = e.target.closest?.('input, textarea, [contenteditable]');
  if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !inField && !e.metaKey && !e.ctrlKey)) {
    e.preventDefault();
    openSearch();
  }
});

// ---------- 一章：目录跟着读到哪条 ----------
if (kind === 'group') {
  const links = new Map($$('.tp-toc .tp-ti').map((a) => [a.getAttribute('href').slice(1), a]));
  const items = $$('.tp-item');
  const side = $('.tp-side');
  let cur = null;
  /** 读到的那条：最后一个越过顶上（顶栏加三格 120，再往下 24）的；翻到页底时放宽到半屏，最后一条也标得到 */
  const update = () => {
    const top = $('.tp-row').getBoundingClientRect().bottom + 24;
    const line = innerHeight + scrollY >= document.documentElement.scrollHeight - 2 ? innerHeight / 2 : top;
    let id = items[0]?.id ?? null;
    for (const it of items) { if (it.getBoundingClientRect().top <= line) id = it.id; else break; }
    if (id === cur) return;
    links.get(cur)?.classList.remove('on');
    links.get(cur)?.removeAttribute('aria-current');
    cur = id;
    const a = links.get(id);
    if (!a) return;
    a.classList.add('on');
    a.setAttribute('aria-current', 'true');
    // 左栏放不下（这一章条目多）：让读到的那条留在左栏里看得见
    if (!phone()) {
      const r = a.getBoundingClientRect(), b = side.getBoundingClientRect();
      if (r.top < b.top + 40 || r.bottom > b.bottom - 40) side.scrollTop += r.top - b.top - b.height / 2;
    }
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
}

// ---------- 手机底栏 ----------
const bar = $('.nx-phbar');
bar?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="ph"]');
  if (!b) return;
  const v = b.dataset.v;
  if (v === 'cat') location.href = toolHref('tips', LANG_DIR);
  else if (v === 'recipes') location.href = newUrl(`/${LANG_DIR ? `${LANG_DIR}/` : ''}recipes/`);
  else if (v === 'toc') toggleToc();
});
/** 手机把侧栏盖在正文上，章节目录和配方分类共用。 */
function toggleToc(open = !document.body.classList.contains('tp-tocopen')) {
  document.body.classList.toggle('tp-tocopen', open);
  $('.nx-phtab[data-v="toc"]')?.setAttribute('aria-expanded', String(open));
}
$('.tp-side')?.addEventListener('click', (e) => { if (e.target.closest('a')) toggleToc(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('tp-tocopen')) toggleToc(false); });

// ---------- 提个问题（同旧版：kind feedback、detail tips，只发写的字、语言和这次打开的随机串） ----------
const form = $('.tp-ask-f');
if (form) {
  const t = form.querySelector('textarea'), b = form.querySelector('button'), st = form.querySelector('.tp-ask-st');
  const L = JSON.parse(form.dataset.l);
  const say = (m, err = false) => { st.textContent = m; st.classList.toggle('err', err); };
  form.closest('details')?.addEventListener('toggle', (e) => { if (e.target.open) t.focus(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = t.value.trim();
    if (!msg) { say(L.empty, true); t.focus(); return; }
    b.disabled = true;
    say(L.sending);
    try {
      const body = JSON.stringify({ kind: 'feedback', page: 'tips', detail: 'tips', lang: L.lang, host: location.hostname, session: SESSION, msg: msg.slice(0, 4000) });
      const r = await fetch(`${reportBase()}/report`, { method: 'POST', body, referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error(String(r.status));
      t.value = '';
      say(L.sent);
    } catch {
      say(L.failed, true);
    }
    b.disabled = false;
  });
}

// 飘雪（用户 12/25：四页都有）：垫在右边整块最底下，题目和字都在上面
if (xmasOn()) import('../../ui/xmas.js').then(({ snowfall }) => { const m = $('.tp-main'); if (!m) return; m.classList.add('xm-host'); snowfall(m); });
