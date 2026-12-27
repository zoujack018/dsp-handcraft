// 重画不整块换掉：新的 HTML 和页面上现有的一样一样对（带 data-key 的按 key 对，别的按位置），只改变了的地方。
// 这样悬停开着的菜单、焦点、正在改的数都不断；数变了、行多了少了、换了位置，都能接着动（用户 12/25：不要闪切）。
// 动画只在带 data-anim 的容器里做：新来的淡入、走的淡出、挪位置的从原处滑过去（FLIP）。少动画的（prefers-reduced-motion）一律直接换
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_MOVE = 'cubic-bezier(0.77, 0, 0.175, 1)';
/** 页面加在元素上、重画时不能去掉的 class（菜单收起、开着、钉住） */
const KEEP_CLASS = ['shut', 'open'];

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') : null);

/** 一次重画：先记下各个动画容器里每一项在哪（measure），改完再比（play） */
export function frame(roots) {
  const quiet = still();
  const boxes = quiet ? [] : roots.flatMap((r) => (typeof r?.querySelectorAll === 'function' ? [...r.querySelectorAll('[data-anim]')] : []));
  const before = new Map();
  for (const box of boxes) {
    const b = box.getBoundingClientRect();
    for (const el of box.children) {
      const k = keyOf(el);
      if (k == null || el.classList.contains('cl-ghost')) continue;
      const r = el.getBoundingClientRect();
      before.set(el, { box, x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height });
    }
  }
  const gone = [];
  return {
    quiet,
    /** morph 拿走的元素：动画容器里的，留个影子淡出 */
    gone: (el) => { if (before.has(el)) gone.push(el); },
    play() {
      if (quiet) return;
      for (const el of gone) {
        const was = before.get(el);
        if (!was.box.isConnected || !was.w) continue;
        el.classList.add('cl-ghost');
        el.setAttribute('aria-hidden', 'true');
        el.inert = true;
        Object.assign(el.style, { position: 'absolute', left: `${was.x + was.box.scrollLeft}px`, top: `${was.y + was.box.scrollTop}px`, width: `${was.w}px`, height: `${was.h}px`, margin: '0', pointerEvents: 'none' });
        was.box.append(el);
        el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: EASE }).onfinish = () => el.remove();
      }
      for (const box of boxes) {
        if (!box.isConnected) continue;
        const b = box.getBoundingClientRect();
        for (const el of box.children) {
          if (keyOf(el) == null || el.classList.contains('cl-ghost')) continue;
          const was = before.get(el);
          if (!was) {
            if (el.dataset.fresh != null) { delete el.dataset.fresh; el.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE }); }
            continue;
          }
          const r = el.getBoundingClientRect();
          const dx = was.x - (r.left - b.left), dy = was.y - (r.top - b.top);
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 200, easing: EASE_MOVE });
        }
      }
    },
  };
}

/** 把 host 里面换成 markup（字符串），能留的都留着。f 是 frame() 的返回（可以没有） */
export function morph(host, markup, f) {
  if (typeof document === 'undefined' || !host.childNodes || typeof host.ownerDocument?.createElement !== 'function') { host.innerHTML = markup; return; }
  const t = host.ownerDocument.createElement('template');
  t.innerHTML = markup;
  kids(host, t.content, f);
}

function kids(old, neu, f) {
  // 上一次的影子还在淡出：不算在里面
  const have = [...old.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('cl-ghost')));
  const byKey = new Map();
  for (const n of have) { const k = keyOf(n); if (k != null) byKey.set(k, n); }
  const used = new Set();
  const anim = old.nodeType === 1 && old.hasAttribute('data-anim');
  let i = 0;
  const want = [...neu.childNodes];
  const out = [];
  for (const n of want) {
    const k = keyOf(n);
    let match = null;
    if (k != null) {
      const m = byKey.get(k);
      if (m && !used.has(m) && m.nodeName === n.nodeName) match = m;
    } else {
      // 没有 key 的：按顺序找下一个同类、也没有 key 的
      while (i < have.length && (used.has(have[i]) || keyOf(have[i]) != null)) i++;
      const m = have[i];
      if (m && m.nodeType === n.nodeType && m.nodeName === n.nodeName) { match = m; i++; }
    }
    if (match) { used.add(match); same(match, n, f); out.push(match); } else {
      if (anim && k != null && n.nodeType === 1) n.setAttribute('data-fresh', '');
      out.push(n);
    }
  }
  for (const n of have) if (!used.has(n)) { if (n.nodeType === 1) f?.gone(n); n.remove(); }
  // 按新的顺序放好（已经在对的位置的不动，免得焦点、悬停丢掉）
  let at = old.firstChild;
  for (const n of out) {
    while (at && at.nodeType === 1 && at.classList.contains('cl-ghost')) at = at.nextSibling;
    if (n === at) { at = at.nextSibling; continue; }
    old.insertBefore(n, at);
  }
}

function same(a, b, f) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) {
      a.nodeValue = b.nodeValue;
      const p = a.parentNode;
      if (p?.hasAttribute?.('data-n') && !f?.quiet) p.animate?.([{ opacity: 0.35 }, { opacity: 1 }], { duration: 200, easing: EASE });
    }
    return;
  }
  if (a.nodeType !== 1) return;
  const focused = a === a.ownerDocument.activeElement;
  // 正在改的数（大数字、表里的数）不动
  if (focused && (a.isContentEditable || a.nodeName === 'INPUT')) return;
  const keep = new Set((a.getAttribute('data-keep') || '').split(/\s+/).filter(Boolean));
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !keep.has(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) {
    if (keep.has(name) && a.hasAttribute(name)) continue;
    if (name === 'class') {
      const extra = KEEP_CLASS.filter((c) => a.classList.contains(c));
      const v = extra.length ? `${value} ${extra.join(' ')}` : value;
      if (a.getAttribute('class') !== v) a.setAttribute('class', v);
    } else if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  }
  if (a.nodeName === 'INPUT' && a.value !== b.getAttribute('value')) a.value = b.getAttribute('value') ?? '';
  kids(a, b, f);
}
