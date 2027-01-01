// 生成前画布里的工序图，鼠标指着一步（用户 12/30）：
// 1 亮出它的上游，重点在卡片：从直接送料给它的开始，一层接一层轻轻升起来、停住，别的淡下去；线不变（样子和快慢在 page.css 的 .gn-xg.trace）。
//   虚线朝它流、跳得高带深色影子、跳一下就落回去都做过，用户同日看了要的是小幅、停住、顺；
// 2 停半秒，鼠标旁写点了会怎样（卡片 title 里那句：改为外部供应 / 改回自己做），不用去看底栏。浏览器自带的那种出得慢、字小，指着的时候先收起来。
// 谁送给谁从连线上读（ext-graph.js 的 graphLinks 给每段写了 data-to、data-from）。触屏不管：点一下就是改
const DWELL = 500, WARM = 300; // 停多久出字；刚看过一张，这么久以内换一张马上出
const WAVE = 100; // 最远的一层晚多久起来，几层都匀在这里头
const ON = 15, OFF = 100; // 划过去的不闪：停一下才亮；离开后留一会儿，卡片之间有空当

/** 上游每一样离它几步（1 是直接送料给它的）。groups 是每样产物的那组线 [{ to, from: [] }] */
export function upstreamOf(groups, id) {
  const feeds = new Map(groups.map((g) => [g.to, g.from])), steps = new Map(), todo = [[id, 0]];
  for (const [at, n] of todo) for (const x of feeds.get(at) ?? []) if (x !== id && !steps.has(x)) { steps.set(x, n + 1); todo.push([x, n + 1]); }
  return steps;
}

/** canvas：整块画布（工序图每次重画都换新的，事件挂在外面这层）。回 refresh()：图重画过以后，照鼠标现在的位置重新认 */
export function graphHover(canvas, { doc = document, wait = setTimeout, stop = clearTimeout, now = () => performance.now() } = {}) {
  let card = null, title = '', at = null; // 指着的卡片、它原来的 title、鼠标在哪
  let lit = null, tip = null, last = -1e9; // 亮着上游的那张图；鼠标旁那句；上一句什么时候收的
  let tLight = 0, tTip = 0;

  function light() {
    const g = card?.closest('.gn-xg');
    dark();
    if (!g) return;
    const id = card.dataset.id, steps = upstreamOf([...g.querySelectorAll('.gn-xl .ar')].map((a) => ({ to: a.dataset.to, from: a.dataset.from.split(' ') })), id);
    if (!steps.size) return; // 原料、外面送来的没有上游，别的不用淡
    for (const p of g.querySelectorAll('.gn-xl path')) p.classList.toggle('up', p.dataset.to === id || steps.has(p.dataset.to));
    const deep = Math.max(...steps.values());
    for (const c of g.querySelectorAll('.gn-xc')) {
      const n = steps.get(c.dataset.id);
      c.classList.toggle('at', c === card);
      c.classList.toggle('up', n > 0);
      c.style.setProperty('--late', `${n ? Math.round((WAVE * (n - 1)) / deep) : 0}ms`);
    }
    g.classList.add('trace');
    lit = g;
  }
  function dark() {
    lit?.classList.remove('trace');
    lit = null;
  }
  function place() {
    if (!tip || !at) return;
    const w = tip.offsetWidth, h = tip.offsetHeight, view = doc.documentElement;
    tip.style.left = `${at.x + 14 + w > view.clientWidth - 8 ? at.x - 10 - w : at.x + 14}px`; // 右边、下边放不下就换到另一边
    tip.style.top = `${at.y + 20 + h > view.clientHeight - 8 ? at.y - 10 - h : at.y + 20}px`;
  }
  function say() {
    hush();
    if (!title) return;
    tip = doc.createElement('div');
    tip.className = 'gn-xtip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = title;
    doc.body.append(tip);
    place();
  }
  function hush() {
    if (tip) last = now();
    tip?.remove();
    tip = null;
  }
  function leave() {
    if (title && card) card.title = title;
    card = null;
    title = '';
    stop(tTip);
    stop(tLight);
    hush();
  }
  function enter(c) {
    if (c === card) return;
    leave();
    if (!c) { tLight = wait(dark, OFF); return; }
    card = c;
    title = c.title ?? '';
    if (title) { c.removeAttribute('title'); tTip = wait(say, now() - last < WARM ? 0 : DWELL); }
    tLight = wait(light, lit ? 0 : ON);
  }
  const cardAt = (el) => el?.closest?.('.gn-xc') ?? null;

  canvas.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || e.buttons) return;
    at = { x: e.clientX, y: e.clientY };
    enter(cardAt(e.target));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    at = { x: e.clientX, y: e.clientY };
    if (e.buttons && (tip || card)) { enter(null); last = -1e9; } // 按住拖动
    else place();
  });
  canvas.addEventListener('pointerleave', () => { at = null; enter(null); });
  canvas.addEventListener('pointerdown', () => { stop(tTip); hush(); last = -1e9; }); // 点了、要拖了：字先收起，图不动
  return {
    refresh() {
      if (!at || (card ?? lit)?.isConnected !== false) return; // 图没换，或者本来就没指着
      const was = lit; // 旧图已经拿掉了
      leave();
      last = -1e9; // 刚点过：重新停半秒才出字
      lit = null;
      enter(cardAt(doc.elementFromPoint(at.x, at.y)));
      if (was && card) { stop(tLight); light(); } // 原来亮着的接着亮，不闪一下
    },
  };
}
