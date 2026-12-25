// 圣诞布景：左栏、右栏的空处各搭一个小戏台（样式 xmas.css，摆什么 xmas-set.js）。由远到近：日月、远山、大件、中间一道雪坡、小件、近处一道雪坡。飘下来的雪落在它们身上、越积越厚，雪地也慢慢变高。
// 它只是装饰：东西画小、远景很淡、只占一边，别抢图纸（用户 12/25「留白，不要喧宾夺主」）。
// 鼠标在这一栏里挪，各层错开的多少不同，看着有远近；每样东西点一下各有各的反应；白天灯是熄的，天黑了一盏一盏亮起来（用户 12/25「立体一点、有互动感，白天和黑夜应该有区别」）
import { TOPS, freshPile, land, pilePath, topAt } from './xmas-pile.js';
import { LIGHTS, SIZE, fit } from './xmas-set.js';

const F = (v) => Math.round(v * 100) / 100;
const dark = () => document.documentElement.getAttribute('data-theme') === 'dark';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rng = (seed) => { let q = (seed * 48271 + 11) % 2147483647 || 7; for (let i = 0; i < 3; i++) q = (q * 16807) % 2147483647; return () => (q = (q * 16807) % 2147483647) / 2147483647; };
const any = (a, b) => a + Math.random() * (b - a);
/** 放一段动画；系统要少动画时不放 */
const play = (el, frames, ms, o = {}) => (el && !still() ? el.animate(frames, { duration: ms, easing: 'cubic-bezier(.3, .7, .3, 1)', ...o }) : null);

// ---------- 画景 ----------
/** 一道坡：几个点连成的弯线，两头伸出栏外 24（错动时不露边）。返回 [坡顶的线, 填满到底的形状, 某个 x 处坡有多高] */
function ridge(q, W, H, base, swing, n) {
  const pts = Array.from({ length: n + 1 }, (_, i) => [-24 + ((W + 48) * i) / n, base + (q() - 0.5) * 2 * swing]);
  let d = `M${F(pts[0][0])} ${F(H - pts[0][1])}`;
  for (let i = 1; i <= n; i++) { const [a, b] = [pts[i - 1], pts[i]], m = (a[0] + b[0]) / 2; d += `C${F(m)} ${F(H - a[1])} ${F(m)} ${F(H - b[1])} ${F(b[0])} ${F(H - b[1])}`; }
  const at = (x) => { const i = Math.min(n - 1, Math.max(0, Math.floor(((x + 24) * n) / (W + 48)))), t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]), s = t * t * (3 - 2 * t); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * s; };
  return [d, `${d}V${H + 20}H-24Z`, at];
}
const fir = (x, y, h) => { const w = h * 0.3; return `M${F(x)} ${F(y - h)}L${F(x + w * 0.62)} ${F(y - h * 0.6)}H${F(x + w * 0.34)}L${F(x + w * 0.86)} ${F(y - h * 0.3)}H${F(x + w * 0.46)}L${F(x + w)} ${F(y + 3)}H${F(x - w)}L${F(x - w * 0.46)} ${F(y - h * 0.3)}H${F(x - w * 0.86)}L${F(x - w * 0.34)} ${F(y - h * 0.6)}H${F(x - w * 0.62)}Z`; };
/** 远景：树林、雪山、村子三种，都是浅的，越远越淡 */
function farSvg(lot, W, H) {
  const q = rng(lot.seed), [line, fill, at] = ridge(q, W, H, Math.min(28, H * 0.3), 5, 3);
  let back = '', front = '';
  if (lot.far === 'peaks') {
    for (const [c, h, w] of [[W * (0.24 + q() * 0.14), 56, 68], [W * (0.7 + q() * 0.14), 45, 60]]) {
      const top = H - Math.min(h, H * 0.62), y = H - 14, s = (y - top) * 0.3, dx = (w * s) / (y - top);
      back += `<path class="p1" d="M${F(c - w)} ${y}L${F(c)} ${F(top)}L${F(c + w)} ${y}Z"/><path class="p2" d="M${F(c)} ${F(top)}L${F(c + dx)} ${F(top + s)}l${F(-dx * 0.4)} -5l${F(-dx * 0.42)} 9l${F(-dx * 0.42)} -8l${F(-dx * 0.4)} 4Z"/>`;
    }
  }
  if (lot.far === 'village') {
    for (let i = 0, x = 8 + q() * 14; x < W - 20; i++) {
      const w = 10 + q() * 5, h = 8 + q() * 6, y = H - at(x + w / 2) + 5;
      if (i % 3 === 2) { front += `<path class="p1" d="${fir(x + 7, y, 15 + q() * 8)}"/>`; x += 24; continue; }
      front += `<path class="p1" d="M${F(x)} ${F(y)}V${F(y - h)}L${F(x + w / 2)} ${F(y - h - w * 0.5)}L${F(x + w)} ${F(y - h)}V${F(y)}Z"/><path class="p2" d="M${F(x - 2)} ${F(y - h + 1)}L${F(x + w / 2)} ${F(y - h - w * 0.5 - 1.5)}L${F(x + w + 2)} ${F(y - h + 1)}l-3 0L${F(x + w / 2)} ${F(y - h - w * 0.5 + 4)}L${F(x + 3)} ${F(y - h + 1)}Z"/>`;
      for (const k of [0.24, 0.6]) front += `<rect class="pw" style="--i:${F(q() * 9)}" x="${F(x + w * k)}" y="${F(y - h * 0.68)}" width="2.2" height="3"/>`;
      x += w + 8 + q() * 26;
    }
  } else for (let i = 0, n = lot.far === 'firs' ? 7 : 3; i < n; i++) { const x = ((i + 0.2 + q() * 0.6) * W) / n; front += `<path class="p1" d="${fir(x, H - at(x) + 3, (lot.far === 'firs' ? 16 : 11) + q() * 13)}"/>`; }
  return `${back}${front}<path class="p3" d="${fill}"/><path class="pl" d="${line}"/>`;
}
/** 近处两道雪坡；坡面上几笔斜线，和摆件的暗面一个画法 */
function bank(seed, W, H, base, swing, cls) {
  const q = rng(seed), [line, fill, at] = ridge(q, W, H, base, swing, 3);
  let hatch = '';
  { const x = W * (0.12 + q() * 0.7); for (let i = 0; i < 4; i++) hatch += `M${F(x + i * 5)} ${F(H - at(x + i * 5) + 4 + (i % 2))}l-4 5`; }
  return `<path class="${cls}" d="${fill}"/><path class="gl" d="${line}"/><path class="gh" d="${hatch}"/>`;
}
const svg = (W, H, s) => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
/** 远处飘着的雪：n 片，落在布景后面；前面那些会落到东西上的在 stage 里放 */
const flurry = (q, n, r, W, H, ms) => Array.from({ length: n }, () => `<b class="fk" style="left:${F(q() * W)}px;width:${F(r * (0.7 + q() * 0.6))}px;--h:${H}px;--x:${F((q() - 0.5) * 34)}px;animation-duration:${F(ms * (0.8 + q() * 0.5))}ms;animation-delay:${F(-q() * ms * 1.3)}ms"></b>`).join('');

// ---------- 摆件 ----------
const HEART = 'M12 21C5 15 2 11.5 2 7.5A5 5 0 0 1 12 5.5A5 5 0 0 1 22 7.5C22 11.5 19 15 12 21Z';
/** 白天、夜里各一张叠着，换深浅色时淡过去 */
const art = (n) => `<u class="im ${n}"></u>`;
function prop({ name, x, y, w, h }, q) {
  const lights = (LIGHTS[name] ?? []).map(([a, b, c, d]) => `<b class="lt" style="left:${F(a * 100)}%;top:${F(b * 100)}%;width:${F(c * 100)}%;height:${F(d * 100)}%;--i:${F(q() * 10)};background-size:${F(100 / c)}% ${F(100 / d)}%;background-position:${F((a / (1 - c)) * 100)}% ${F((b / (1 - d)) * 100)}%"></b>`).join('');
  const in_ = {
    snowman: `<span class="arm">${art('snowman-a')}</span>${art(name)}`,
    gifts: `<span class="out"></span>${art(name)}<span class="lid">${art('gifts-a')}</span>`,
    jar: `${art(name)}${lights}<span class="lid">${art('jar-a')}</span>`,
    globe: `${art(name)}${lights}<span class="glass">${Array.from({ length: 17 }, (_, i) => `<b style="left:${F(8 + q() * 84)}%;top:${F(i < 9 ? 10 + q() * 48 : 78 + q() * 12)}%"></b>`).join('')}</span>`,
    tag: `<span class="card">${art(name)}<span class="rev">${art('tag-b')}<b>${year()}</b></span></span>`,
    mug: `<svg class="steam" viewBox="0 0 24 30"><path d="M8 30c-5-6 4-9 0-15s3-8 1-13"/><path d="M15 30c-4-6 4-9 0-15s3-8 1-13"/></svg><svg class="heart" viewBox="0 0 24 24"><path d="${HEART}"/></svg>${art(name)}`,
  }[name] ?? `${art(name)}${lights}`;
  return `<i class="xm-p ${name}" data-p="${name}" style="left:${F(x)}px;bottom:${F(y)}px;width:${F(w)}px;height:${F(h)}px;--w:${F(w)}px"><u class="sh"></u><span class="bd">${in_}<svg class="pile" viewBox="0 0 ${SIZE[name].join(' ')}" preserveAspectRatio="none"><path class="pf"/><path class="pt"/></svg></span></i>`;
}
/** 卡片背面写的年份：12 月写来年，元旦那天就是今年 */
const year = (d = new Date()) => d.getFullYear() + (d.getMonth() === 11 ? 1 : 0);

/** 一整个布景的 HTML；items 是 fit 摆好的 */
export function sceneHtml(lot, items, W, H) {
  const q = rng(lot.seed + 5), back = items.filter((p) => p.back), small = items.filter((p) => !p.back);
  const lay = (d, s, cls = '') => `<div class="ly ${cls}" data-d="${d}">${s}</div>`;
  // 日月挂在空着的那一边，淡淡的；地方矮就不挂
  const top = Math.max(...items.map((p) => p.h)), sky = H < 120 || !back.length ? '' : `<i class="xm-sky" data-p="sky" style="left:${F(W * (lot.at ? 0.13 : 0.87) - 14)}px;bottom:${F(Math.min(H - 38, 14 + top * 0.82))}px"><u class="sun"></u><u class="moon"></u></i>`;
  const stars = !sky ? '' : Array.from({ length: 7 }, () => `<b class="star" style="left:${F(q() * W)}px;bottom:${F(50 + q() * (Math.min(H, SKY) - 66))}px;--i:${F(q() * 10)}"></b>`).join('');
  return `${lay(1, stars + sky)}
${H < 96 ? '' : lay(3, svg(W, H, farSvg(lot, W, H)), 'far')}
<div class="fall">${flurry(q, 6, 2.2, W, Math.min(H, SKY), 15000)}</div>
${lay(6, back.map((p) => prop(p, q)).join(''))}
${back.length ? lay(8, svg(W, H, bank(lot.seed + 1, W, H, 15.5, 3, 'g1')), 'bank') : ''}
${lay(11, small.map((p) => prop(p, q)).join(''))}
${lay(15, svg(W, H, bank(lot.seed + 2, W, H, 7, 2.5, 'g2')), 'bank')}
<div class="air"></div>`;
}
const SKY = 190; // 雪从离地多高的地方飘下来

// ---------- 点一下 ----------
const drop = (host, cls, style = '') => { host.insertAdjacentHTML('beforeend', `<b class="${cls}" style="${style}"></b>`); return host.lastElementChild; };
/** 临时放出去的一粒东西（烟、雪块、糖）：放完就撤 */
const toss = (host, cls, style, frames, ms, o) => { if (still()) return; const e = drop(host, cls, style); play(e, frames, ms, { fill: 'both', ...o }).onfinish = () => e.remove(); };
const sway = (el, deg, ms = 900) => play(el, [0, -1, 0.8, -0.55, 0.35, -0.15, 0].map((k) => ({ transform: `rotate(${F(k * deg)}deg)` })), ms, { easing: 'ease-in-out' });
const hop = (el, up = 14, ms = 620) => play(el, [{ transform: 'none' }, { transform: 'scale(1.06, .92)', offset: 0.18 }, { transform: `translateY(${-up}px) scale(.97, 1.04)`, offset: 0.5 }, { transform: 'scale(1.05, .94)', offset: 0.82 }, { transform: 'none' }], ms, { easing: 'ease-in-out' });

const ACT = {
  /** 树：抖一抖，枝上的雪掉下来，灯跑一圈 */
  tree(p, bd) {
    sway(bd, 5);
    for (let i = 0; i < 5; i++) { const x = any(14, 86), y = 95 - Math.abs(x - 50) * 0.2 - any(20, 78); toss(bd, 'clump', `left:${F(x)}%;top:${F(y)}%;width:${F(any(4, 9))}px`, [{ transform: 'none', opacity: 1 }, { transform: `translate(${F(any(-9, 9))}px, ${F(any(40, 110))}px)`, opacity: 0 }], any(700, 1300), { delay: any(0, 260), easing: 'cubic-bezier(.5, 0, .9, .6)' }); }
    p.classList.remove('run'); void p.offsetWidth; p.classList.add('run');
  },
  /** 雪人：挥三下手 */
  snowman(p, bd) {
    play(p.querySelector('.arm'), [0, -50, 24, -50, 24, -50, 24, 0].map((a) => ({ transform: `rotate(${a}deg)` })), 2000, { easing: 'ease-in-out' });
    play(bd, [0, -3, 2, -3, 2, -3, 0].map((a) => ({ transform: `rotate(${a}deg)` })), 1700, { easing: 'ease-in-out' });
  },
  /** 房子：点哪扇窗，哪扇的灯开关一下；点别处，烟囱冒烟 */
  houses(p, bd, e) {
    const w = e.target.closest('.lt') ?? near(p, e);
    if (w) return w.classList.toggle('flip');
    for (const [x, y] of [[8, 5], [58, 14]]) for (let i = 0; i < 4; i++) toss(bd, 'puff', `left:${x}%;top:${y}%`, [{ transform: 'translate(-50%, 0) scale(.35)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translate(${F(any(-4, 16))}px, ${F(-any(30, 52))}px) scale(${F(any(1, 1.6))})`, opacity: 0 }], 2100, { delay: i * 280 + any(0, 160), easing: 'ease-out' });
  },
  /** 水晶球：晃一下，里面的雪全扬起来，再慢慢落回去 */
  globe(p, bd) {
    sway(bd, 7, 800);
    for (const f of p.querySelectorAll('.glass b')) {
      const r = p.offsetWidth * 0.4, y0 = (parseFloat(f.style.top) / 100) * r * 2.2, to = () => `translate(${F(any(-r, r) * 0.7)}px, ${F(any(r * 0.15, r * 1.7) - y0)}px)`;
      play(f, [{ transform: 'none' }, { transform: to(), offset: 0.09 }, { transform: to(), offset: 0.2 }, { transform: to(), offset: 0.36 }, { transform: 'none' }], any(3800, 5600), { easing: 'ease-in-out' });
    }
  },
  /** 拐杖糖：晃一晃，蹦出三颗薄荷糖 */
  canes(p, bd) {
    sway(bd, 8);
    for (let i = 0; i < 3; i++) { const x = (i - 1) * any(22, 34) + any(-6, 6), up = any(26, 52), down = p.offsetHeight * 0.42; toss(bd, 'mint', `left:46%;top:34%`, [{ transform: 'translate(-50%, 0) scale(.3)', opacity: 0 }, { opacity: 1, offset: 0.1 }, { transform: `translate(${F(x * 0.6)}px, ${F(-up)}px) rotate(200deg)`, opacity: 1, offset: 0.42, easing: 'cubic-bezier(.5, 0, .9, .6)' }, { transform: `translate(${F(x)}px, ${F(down)}px) rotate(430deg)`, opacity: 1, offset: 0.86 }, { transform: `translate(${F(x)}px, ${F(down)}px) rotate(430deg)`, opacity: 0 }], 1500, { delay: i * 110 }); }
  },
  /** 灯罐：盖子跳开，几盏小灯飞出来绕一圈，再飞回去 */
  jar(p, bd) {
    const w = p.offsetWidth, ms = 3600;
    play(p.querySelector('.lid'), [{ transform: 'none' }, { transform: `translate(${F(w * 0.16)}px, ${F(-w * 0.34)}px) rotate(16deg)`, offset: 0.1 }, { transform: `translate(${F(w * 0.18)}px, ${F(-w * 0.3)}px) rotate(12deg)`, offset: 0.86 }, { transform: 'none' }], ms);
    p.querySelectorAll('.lt').forEach((l, i) => {
      if (i % 2) return;
      play(l, [{ opacity: 0, offset: 0.12 }, { opacity: 0, offset: 0.9 }], ms, { easing: 'linear' });
      const s = i % 4 ? 1 : -1, a = any(0.5, 1), at = (x, y) => `translate(${F(x * w * a * s)}px, ${F(-y * w * a)}px)`;
      toss(bd, 'fly', 'left:47%;top:12%', [{ transform: 'none', opacity: 0, offset: 0 }, { transform: at(0, 0.3), opacity: 1, offset: 0.14 }, { transform: at(0.55, 0.7), offset: 0.3 }, { transform: at(0.2, 1.15), offset: 0.46 }, { transform: at(-0.5, 0.85), offset: 0.62 }, { transform: at(-0.1, 0.4), opacity: 1, offset: 0.78 }, { transform: 'none', opacity: 0, offset: 0.9 }, { transform: 'none', opacity: 0 }], ms, { delay: i * 45, easing: 'ease-in-out' });
    });
  },
  /** 热可可：热气变成一颗心 */
  mug(p, bd) {
    hop(bd, 5, 460);
    play(p.querySelector('.heart'), [{ transform: 'translateY(60%) scale(.3)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: 0.35 }, { transform: 'translateY(-14%) scale(1.05)', opacity: 1, offset: 0.65 }, { transform: 'translateY(-60%) scale(1.15)', opacity: 0 }], 2200, { easing: 'ease-out' });
  },
  /** 卡片：翻过来是年份，再点翻回去 */
  tag(p) { p.classList.toggle('back'); },
  /** 礼物：盖子弹开，跳出这一页上的一样东西（正在做的产物、原料、机器都可能） */
  gifts(p, bd) {
    const from = [...document.querySelectorAll('.nx-ic:not(.miss)')].filter((e) => e.getClientRects().length && !e.closest('.xm')), one = from[Math.floor(Math.random() * from.length)], out = p.querySelector('.out');
    const h = p.offsetHeight, ms = 3000, s = p.offsetLeft + p.offsetWidth / 2 > p.offsetParent.offsetWidth / 2 ? -1 : 1; // 盖子往栏里面那边翻，不翻出栏外
    out.replaceChildren();
    if (one) { const c = one.cloneNode(); c.style.setProperty('--s', `${Math.round(p.offsetWidth * 0.62)}px`); out.append(c); }
    const lid = (x, y, a) => `translate(${F(h * x * s)}px, ${F(-h * y)}px) rotate(${a * s}deg)`, item = (y) => `translateY(${F(-h * y)}px) scale(1)`;
    play(p.querySelector('.lid'), [{ transform: 'none' }, { transform: 'scale(1.05, .9)', offset: 0.05 }, { transform: lid(0.56, 0.42, 34), offset: 0.17 }, { transform: lid(0.58, 0.36, 28), offset: 0.82 }, { transform: 'none', offset: 0.94 }, { transform: 'none' }], ms);
    play(out, [{ transform: 'translateY(0) scale(.5)', opacity: 0 }, { opacity: 1, offset: 0.1 }, { transform: item(0.66), opacity: 1, offset: 0.25 }, { transform: item(0.58), opacity: 1, offset: 0.5 }, { transform: item(0.64), opacity: 1, offset: 0.74 }, { transform: 'translateY(0) scale(.5)', opacity: 0, offset: 0.87 }, { transform: 'none', opacity: 0 }], ms);
  },
  /** 姜饼人：左右跳，最后转一圈 */
  ginger(p, bd) {
    const j = (x, a, y = -11) => ({ transform: `translate(${x}px, ${y}px) rotate(${a}deg)` });
    play(bd, [{ transform: 'none' }, j(-5, -13), j(-5, -5, 0), j(5, 13), j(5, 5, 0), j(-4, -13), j(-4, 0, 0), { transform: 'translateY(-15px) rotateY(180deg)' }, { transform: 'rotateY(360deg)' }], 1900, { easing: 'ease-in-out' });
  },
  /** 太阳、月亮：点一下换白天、夜里，和右上角那个按钮一回事 */
  sky() { window.dsphcTheme?.(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); },
};
/** 窗子小，点在边上几个像素也算点中 */
function near(p, e) {
  return [...p.querySelectorAll('.lt')].find((l) => { const r = l.getBoundingClientRect(); return e.clientX > r.left - 3 && e.clientX < r.right + 3 && e.clientY > r.top - 3 && e.clientY < r.bottom + 3; });
}

// ---------- 积雪 ----------
const piles = new Map(); // 每样东西身上积了多少：窗口拉大拉小、右栏换一块，雪还在
const pileOf = (name) => piles.get(name) ?? piles.set(name, freshPile(name)).get(name);
const drawPile = (p) => { const name = p.dataset.p, [a, b] = pilePath(name, pileOf(name)); p.querySelector('.pf').setAttribute('d', a); p.querySelector('.pt').setAttribute('d', b); };
/** 点一下、晃一下，身上的雪抖下来；返回抖下来多少（0 到 1） */
function shed(p) {
  const name = p.dataset.p, pile = pileOf(name), thick = pile.map((v, i) => [v, i]).filter(([v]) => v > 8), k = p.offsetWidth / SIZE[name][0];
  for (let i = 0; i < Math.min(10, thick.length / 3); i++) {
    const [v, at] = thick[Math.floor(Math.random() * thick.length)], y = (TOPS[name][at] - v) * k;
    toss(p, 'clump', `left:${F((at * 8 + 4) * k)}px;top:${F(y)}px;width:${F(any(3, 4 + v * k))}px`, [{ transform: 'none', opacity: 1 }, { transform: `translate(${F(any(-10, 10))}px, ${F(p.offsetHeight - y)}px)`, opacity: 1, offset: 0.9 }, { transform: `translate(${F(any(-10, 10))}px, ${F(p.offsetHeight - y)}px)`, opacity: 0 }], any(500, 900), { delay: any(0, 160), easing: 'cubic-bezier(.5, 0, .9, .6)' });
  }
  const much = pile.reduce((s, v) => s + v, 0) / (pile.length * 34);
  pile.fill(0);
  drawPile(p);
  return Math.min(1, much);
}

/** 把布景搭进 el（xmas.js 的 columnSet 管放哪、多大）。返回 paint(lot, W, H)：和现在一样就不动，放不下就清空 */
export function stage(el, col) {
  const busy = {}; // 正在动的（盖子跳开、手在挥）到什么时候：这会儿落下来的雪不算，免得停在半空
  let now = '', size = [0, 0], items = null, rise = 0, tx = 0, ty = 0, x = 0, y = 0, frame = 0;
  const step = () => {
    x += (tx - x) * 0.12; y += (ty - y) * 0.12;
    if (Math.abs(tx - x) + Math.abs(ty - y) < 0.004) { x = tx; y = ty; frame = 0; } else frame = requestAnimationFrame(step);
    // 直接推每一层：写成变量的话，栏里一百来个东西每一帧都要重算样式
    for (const l of el.querySelectorAll(':scope > .ly')) l.style.transform = `translate3d(${F(-x * l.dataset.d)}px, ${F(-y * l.dataset.d * 0.3)}px, 0)`;
  };
  const aim = (a, b) => { tx = a; ty = b; if (!frame && !still()) frame = requestAnimationFrame(step); };
  // 鼠标在这一栏里才错动，出去就归位；在中间看图、调表时不晃
  col.addEventListener('pointermove', (e) => { if (!now || e.pointerType === 'touch') return; const r = el.getBoundingClientRect(); aim(((e.clientX - r.left) / r.width) * 2 - 1, Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))); });
  col.addEventListener('pointerleave', () => aim(0, 0));

  /** 雪地变高：最多五个像素，把脚埋进去一点 */
  const ground = (d) => { rise = Math.min(5, rise + d); for (const g of el.querySelectorAll('.bank > svg')) g.style.transform = `translateY(${F(-rise)}px)`; };
  el.addEventListener('click', (e) => {
    const p = e.target.closest('[data-p]');
    if (!p) return;
    if (TOPS[p.dataset.p] && !(p.dataset.p === 'houses' && near(p, e))) { ground(shed(p) * 1.5); busy[p.dataset.p] = performance.now() + 3700; }
    ACT[p.dataset.p]?.(p, p.querySelector('.bd'), e);
  });

  /** 放一片雪：多半落在东西上，落到就化进那里的积雪；没碰着东西的落在雪地上。ago：已经飘了几成（刚打开时天上就有雪） */
  const flake = (ago = 0) => {
    const [W, H] = size, on = Math.random() < 0.7 ? items[Math.floor(Math.random() * items.length)] : null, fx = on ? on.x + Math.random() * on.w : Math.random() * W;
    // 那一列上最高的东西接住它
    let hit = null, low = 9 + rise;
    for (const p of items) { const at = (fx - p.x) / p.w, t = at >= 0 && at < 1 ? topAt(p.name, pileOf(p.name), at) : null, high = t == null ? 0 : p.y + p.h - (t * p.w) / SIZE[p.name][0]; if (high > low) { low = high; hit = [p, at]; } }
    const from = Math.min(H, SKY), r = any(1.9, 3.5), fall = from - low, sx = any(-14, 14);
    if (fall < 12) return;
    const f = drop(el.querySelector('.air'), 'fk', `left:${F(fx - r / 2)}px;bottom:${F(low)}px;width:${F(r)}px`), ms = fall * any(26, 38);
    const a = f.animate([{ transform: `translate(${F(sx)}px, ${F(-fall)}px)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: `translate(${F(-sx * 0.4)}px, ${F(-fall * 0.4)}px)`, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: ms, easing: 'linear' });
    a.currentTime = ms * ago;
    a.onfinish = () => {
      f.remove();
      if (!hit) return ground(0.07);
      const p = el.querySelector(`.xm-p.${hit[0].name}`);
      if (p && !(busy[hit[0].name] > performance.now())) { land(hit[0].name, pileOf(hit[0].name), hit[1]); drawPile(p); }
    };
  };
  addEventListener('themechange', () => el.classList.add(dark() ? 'night' : 'day')); // 换了深浅色才下另一套图
  setInterval(() => { if (items && !document.hidden && !still() && el.classList.contains('in') && el.offsetWidth) flake(); }, 620);

  return (lot, W, H) => {
    const put = lot && fit(lot, W, H), key = put ? `${lot.seed} ${W} ${Math.round(H)}` : '';
    if (key === now) return;
    now = key;
    items = put;
    size = [W, Math.round(H)];
    el.classList.remove('in');
    el.innerHTML = put ? sceneHtml(lot, put, W, size[1]) : '';
    if (!put) return;
    for (const p of el.querySelectorAll('.xm-p')) drawPile(p);
    ground(0);
    // 现在这套图都下好了再一起淡入，灯跟着一盏盏亮
    const [cls, side] = dark() ? ['night', '::after'] : ['day', '::before'];
    el.classList.add(cls);
    Promise.all([...el.querySelectorAll('.im')].map((i) => { const m = new Image(); m.src = getComputedStyle(i, side).backgroundImage.slice(5, -2); return m.decode().catch(() => {}); })).then(() => {
      if (now !== key) return;
      el.classList.add('in');
      if (!still()) for (let i = 0; i < 7; i++) flake(i / 7);
    });
  };
}
