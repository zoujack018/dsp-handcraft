// 跨年的九样摆件（12/26 到 12/31，xmas-set.js 的 season）：灯牌、钟楼、灯笼架、摩天轮、香槟、烟花筒、仙女棒、日历、礼花筒。
// 这里是每样怎么拼、点一下怎么动、天上的烟花、远处的楼；布景本身（雪、坡、错动）还是 xmas-scene.js 那套。样式 newyear.css，图在 ui/xmas/
import { F, any, art, dark, hop, play, still, sway, toss } from './xmas-kit.js';

const pc = (v) => `${F(v * 100)}%`;
/** 仙女棒五个头、烟花筒三支各占的 [左, 右, 顶]：占整张的几分之几（出图时一起量的，钟面、转轴那几个写在 newyear.css） */
const TIPS = [[0.029, 0.078], [0.246, 0.026], [0.5, 0.01], [0.754, 0.026], [0.971, 0.078]];
const TUBES = [[0, 0.328, 0.134], [0.328, 0.67, 0.003], [0.67, 1, 0.211]];
const SPARK = Array.from({ length: 11 }, (_, i) => { const a = (i * Math.PI * 2) / 11 + 0.2, r = i % 2 ? 9 : 6, at = (k) => `${F(10 + k * Math.sin(a))} ${F(10 - k * Math.cos(a))}`; return `M${at(2.2)}L${at(r)}`; }).join('');
const today = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return [d.getMonth() + 1, d.getDate()]; };
/** 日历上这会儿写的 [月, 日]；给了 to 就改成它 */
const shown = (p, to) => ['.pg .mo', '.pg .dy'].map((k, i) => { const b = p.querySelector(k); if (to) b.textContent = to[i]; return Number(b.textContent); });

/** 每样怎么拼：收亮灯那几块，返回身子里的东西。没写的照 xmas-scene.js 平常那样拼 */
export const BODY = {
  tower: (lamps) => `${art('tower')}${lamps.join('')}<svg class="hands" viewBox="-50 -50 100 100"><path class="ny-h" d="M0 7V-23"/><path class="ny-m" d="M0 9V-36"/><circle r="4"/></svg>`,
  lantern: (lamps) => `${art('lantern')}${['l', 'r'].map((s, i) => `<span class="lan ${s}">${art('lantern-a')}${lamps[i]}</span>`).join('')}`,
  wheel: () => `${art('wheel')}<span class="whl">${art('wheel-a')}<b class="lt" style="--i:5"></b>${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `<span class="cab" style="left:${F(50 + 47.4 * Math.sin(a))}%;top:${F(50 - 47.4 * Math.cos(a))}%">${art('wheel-b')}</span>`; }).join('')}</span>`,
  champagne: () => `${art('champagne')}<span class="cork">${art('champagne-a')}</span>`,
  rockets: () => `${TUBES.map(([a, b]) => `<span class="tube" style="clip-path:inset(-20% ${pc(1 - b)} 0 ${pc(a)})">${art('rockets-a')}</span>`).join('')}${art('rockets')}`,
  sparklers: () => `${art('sparklers')}${TIPS.map(([x, y], i) => `<svg class="spk" viewBox="0 0 20 20" style="left:${pc(x)};top:${pc(y)};--i:${i}"><path d="${SPARK}"/></svg>`).join('')}`,
  calendar: () => `${art('calendar')}<span class="pg">${art('calendar-a')}<b class="mo">${today()[0]}</b><b class="dy">${today()[1]}</b></span>`,
  popper: () => `<span class="rib">${art('popper-a')}</span>${art('popper')}`,
};

/** 远景：城里的楼，一栋挨一栋，高高低低；天黑了窗子一扇扇亮 */
export function citySvg(q, W, H, at) {
  let s = '';
  for (let x = -6 - q() * 8; x < W + 8;) {
    const w = 11 + q() * 10, h = 15 + q() * 27, y = H - at(Math.max(0, Math.min(W, x + w / 2))) + 6, top = y - h, k = q();
    s += k < 0.2 ? `<path class="p1" d="M${F(x)} ${F(y)}V${F(top)}L${F(x + w / 2)} ${F(top - w * 0.55)}L${F(x + w)} ${F(top)}V${F(y)}Z"/>` // 尖顶
      : k < 0.42 ? `<path class="p1" d="M${F(x)} ${F(y)}V${F(top)}H${F(x + w * 0.25)}V${F(top - 4)}H${F(x + w * 0.75)}V${F(top)}H${F(x + w)}V${F(y)}ZM${F(x + w / 2)} ${F(top - 4)}v-8"/>` // 天线
      : `<path class="p1" d="M${F(x)} ${F(y)}V${F(top)}H${F(x + w)}V${F(y)}Z"/>`;
    for (let r = top + 4; r < y - 9; r += 5.2) for (let c = x + 2.6; c < x + w - 3; c += 4) if (q() < 0.4) s += `<rect class="pw" style="--i:${F(q() * 12)}" x="${F(c)}" y="${F(r)}" width="1.7" height="2.4"/>`;
    x += w + (q() < 0.3 ? 2 + q() * 9 : -1);
  }
  return s;
}

/** 钟楼的指针照现在的时间走 */
export function clock(el, d = new Date()) {
  for (const h of el.querySelectorAll('.hands')) { const m = d.getMinutes() + d.getSeconds() / 60; h.style.setProperty('--mm', `${F(m * 6)}deg`); h.style.setProperty('--hh', `${F((d.getHours() % 12) * 30 + m / 2)}deg`); }
}

// ---------- 烟花 ----------
/** 一朵烟花的线：花心 (0, 0)，画在 ±50 里。三种：放射带圆头、垂下来的柳、里外两圈 */
const SHAPE = [
  (c) => ring(14, 18, 40, c) + dots(14, 47, 2.6, c),
  (c) => Array.from({ length: 13 }, (_, i) => { const a = (i * Math.PI * 2) / 13, x = Math.sin(a), y = -Math.cos(a); return `<path class="${c[0]}" d="M${F(x * 9)} ${F(y * 9)}Q${F(x * 34)} ${F(y * 34 - 7)} ${F(x * 43)} ${F(y * 36 + 13)}"/>`; }).join(''),
  (c) => ring(16, 30, 45, c) + ring(9, 7, 20, [c[1], c[1]], 0.3) + dots(9, 25, 2.2, [c[1], c[1]], 0.3),
];
const spin = (n, i, off) => ((i + off) * Math.PI * 2) / n;
const ring = (n, a, b, c, off = 0) => Array.from({ length: n }, (_, i) => { const t = spin(n, i, off); return `<path class="${c[i % 2]}" d="M${F(a * Math.sin(t))} ${F(-a * Math.cos(t))}L${F(b * Math.sin(t))} ${F(-b * Math.cos(t))}"/>`; }).join('');
const dots = (n, r, s, c, off = 0) => Array.from({ length: n }, (_, i) => { const t = spin(n, i, off); return `<circle class="${c[i % 2]}" cx="${F(r * Math.sin(t))}" cy="${F(-r * Math.cos(t))}" r="${s}"/>`; }).join('');
const PAIR = [['fa', 'fb'], ['fb', 'fc'], ['fa', 'fa'], ['fc', 'fd'], ['fd', 'fa']];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * 一栏的天上放烟花：垫在楼和摆件后面。size() 给这一栏多大，不该放的时候给 null。
 * 天黑了隔几秒升一朵，白天少放些。开着网页过零点（这台电脑的时间），日历自己翻一页；翻到元旦连放一阵、灯牌重亮一遍。返回 sky(几朵, 从哪起)，点摆件时用
 */
export function fireworks(el, size) {
  const one = (x0) => {
    const at = size(), host = el.querySelector('.fw');
    if (!at || !host || still() || document.hidden || !el.offsetWidth || at[1] < 120) return;
    const [W, H] = at, r = any(15, 27), x = x0 ?? any(r + 6, W - r - 6), y = Math.min(any(84, 165), H - r - 6), rise = y - 22;
    host.insertAdjacentHTML('beforeend', `<b class="ny-tr" style="left:${F(x)}px;bottom:22px"></b>`);
    const trail = host.lastElementChild;
    play(trail, [{ transform: 'none', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translateY(${F(-rise * 0.93)}px)`, opacity: 1, offset: 0.85 }, { transform: `translateY(${F(-rise)}px) scaleY(.2)`, opacity: 0 }], 620 + rise * 3, { easing: 'cubic-bezier(.2, .7, .4, 1)' }).onfinish = () => {
      trail.remove();
      host.insertAdjacentHTML('beforeend', `<svg class="ny-bm" viewBox="-50 -50 100 100" style="left:${F(x - r)}px;bottom:${F(y - r)}px;width:${F(r * 2)}px;height:${F(r * 2)}px">${pick(SHAPE)(pick(PAIR))}</svg>`);
      const b = host.lastElementChild;
      play(b, [{ transform: 'scale(.08)', opacity: 1 }, { transform: 'scale(.92)', opacity: 1, offset: 0.24 }, { transform: 'scale(1)', opacity: 1, offset: 0.5 }, { transform: 'translateY(5px) scale(1.04)', opacity: 0 }], 2300, { easing: 'cubic-bezier(.1, .8, .3, 1)' }).onfinish = () => b.remove();
    };
  };
  const sky = (n = 1, x) => { for (let i = 0; i < n; i++) setTimeout(one, i * any(260, 420), i ? undefined : x); };
  const next = () => setTimeout(() => { one(); next(); }, dark() ? any(4500, 9000) : any(11000, 18000));
  next();
  setInterval(() => { if (!document.hidden && el.offsetWidth) clock(el); }, 15000);
  const midnight = () => {
    const now = new Date(), day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    setTimeout(() => {
      const [c, s] = ['calendar', 'sign'].map((n) => el.querySelector(`.xm-p.${n}`)), to = today();
      if (c && `${shown(c)}` !== `${to}`) tear(c, to);
      if (to[0] === 1 && to[1] === 1 && Date.now() - day < 6e4) { sky(16); if (s) count(s); } // 电脑睡过了零点，醒来不补放
      midnight();
    }, day - now + 30);
  };
  midnight();
  return sky;
}

// ---------- 点一下 ----------
const count = (p) => { p.classList.remove('run'); void p.offsetWidth; p.classList.add('run'); };
const mid = (p) => p.offsetLeft + p.offsetWidth / 2;
/** 日历撕一页，底下露出 to 那天 */
function tear(p, to) {
  const bd = p.querySelector('.bd'), s = mid(p) > p.offsetParent?.offsetWidth / 2 ? -1 : 1, [, d] = shown(p);
  shown(p, to);
  if (still() || !p.offsetWidth) return;
  bd.insertAdjacentHTML('beforeend', `<span class="torn">${art('calendar-a')}<b class="dy">${d}</b></span>`);
  const t = bd.lastElementChild;
  play(t, [{ transform: 'none' }, { transform: `translate(${s * 3}px, -5px) rotate(${s * -9}deg)`, offset: 0.18 }, { transform: `translate(${s * 26}px, -26px) rotate(${s * 24}deg)`, opacity: 1, offset: 0.5 }, { transform: `translate(${s * 46}px, 22px) rotate(${s * 74}deg)`, opacity: 0 }], 1500, { easing: 'ease-in-out' }).onfinish = () => t.remove();
}
const PAPER = ['#c8323c', '#d9a84e', '#de9a9c', '#5b7da6', '#f6ebdd'];

/** 收 (这一样, 身子, 事件, sky) */
export const YEAR = {
  /** 灯牌：2、0、2、7 一个个亮起来，亮齐了放一朵烟花 */
  sign(p, bd, e, sky) { count(p); setTimeout(sky, 1500, 2); },
  /** 钟楼：指针赶到十二点，天上放烟花，再走回现在 */
  tower(p, bd, e, sky) {
    const go = (el, v, turns) => { const from = parseFloat(p.querySelector('.hands').style.getPropertyValue(v)) || 0, to = 360 * turns, r = (a) => ({ transform: `rotate(${F(a)}deg)` }); play(el, [r(from), { ...r(to), offset: 0.3 }, { ...r(to), offset: 0.72 }, r(to + from)], 5200, { easing: 'ease-in-out' }); };
    go(p.querySelector('.ny-h'), '--hh', 1);
    go(p.querySelector('.ny-m'), '--mm', 3);
    setTimeout(() => { sway(bd, 1.6, 700); sky(5); }, 1560);
  },
  /** 灯笼：两盏一前一后晃 */
  lantern(p) { p.querySelectorAll('.lan').forEach((l, i) => setTimeout(sway, i * 130, l, 15 - i * 4, 2400)); },
  /** 摩天轮：转一圈，吊舱一直是正的 */
  wheel(p) {
    const w = p.querySelector('.whl'), o = { easing: 'cubic-bezier(.45, .05, .35, 1)' }, to = (a) => [{ transform: 'rotate(0)' }, { transform: `rotate(${a}deg)` }];
    if (w.getAnimations().length) return;
    play(w, to(360), 9000, o);
    for (const c of p.querySelectorAll('.cab')) play(c, to(-360), 9000, o);
  },
  /** 香槟：瓶塞蹦出去，沫子跟着冒，杯子里起泡 */
  champagne(p, bd) {
    const w = p.offsetWidth, h = p.offsetHeight, s = mid(p) > p.offsetParent.offsetWidth / 2 ? -1 : 1, cork = p.querySelector('.cork');
    if (cork.getAnimations().length) return;
    sway(bd, 3, 420);
    play(cork, [{ transform: 'none', easing: 'cubic-bezier(.1, .7, .4, 1)' }, { transform: `translate(${F(s * w * 0.28)}px, ${F(-h * 0.85)}px) rotate(${s * 260}deg)`, offset: 0.16, easing: 'cubic-bezier(.6, 0, .9, .5)' }, { transform: `translate(${F(s * w * 0.55)}px, ${F(h * 0.86)}px) rotate(${s * 560}deg)`, opacity: 1, offset: 0.34 }, { transform: `translate(${F(s * w * 0.55)}px, ${F(h * 0.86)}px) rotate(${s * 560}deg)`, opacity: 0, offset: 0.6 }, { transform: 'none', opacity: 0, offset: 0.62 }, { transform: 'none', opacity: 1 }], 3400, { delay: 160, easing: 'linear' });
    for (let i = 0; i < 12; i++) toss(bd, 'foam', `left:45.5%;top:7%;width:${F(any(2.5, 5))}px`, [{ transform: 'translate(-50%, 0) scale(.5)', opacity: 1 }, { transform: `translate(${F(any(-10, 12) + s * 4)}px, ${F(-any(8, 26))}px)`, opacity: 1, offset: 0.35 }, { transform: `translate(${F(any(-14, 16) + s * 5)}px, ${F(any(10, 34))}px)`, opacity: 0 }], any(700, 1200), { delay: 190 + i * 40, easing: 'ease-out' });
    for (let i = 0; i < 12; i++) toss(bd, 'bub', `left:${F((i % 2 ? 80.5 : 70.5) - 1 + any(-3, 3))}%;top:${F(any(66, 72))}%`, [{ transform: 'none', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translateY(${F(-h * 0.2)}px)`, opacity: 0 }], any(900, 1500), { delay: 500 + i * 130, easing: 'linear' });
  },
  /** 烟花筒：窜上去一支，到顶炸开；再插上一支新的 */
  rockets(p, bd, e, sky) {
    const all = [...p.querySelectorAll('.tube')], free = all.filter((t) => !t.getAnimations().length), t = pick(free);
    if (!t) return;
    const [a, b] = TUBES[all.indexOf(t)], up = 175;
    play(t, [{ transform: 'none' }, { transform: 'translate(.8px, -1px)', offset: 0.04 }, { transform: 'translate(-.8px, 0)', offset: 0.08 }, { transform: 'translate(.8px, -1px)', offset: 0.12, easing: 'cubic-bezier(.6, 0, .9, .6)' }, { transform: `translateY(${-up}px)`, opacity: 1, offset: 0.34 }, { transform: `translateY(${-up}px)`, opacity: 0, offset: 0.35 }, { transform: 'translateY(26%)', opacity: 0, offset: 0.78 }, { transform: 'none', opacity: 1 }], 3200, { easing: 'ease-out' });
    for (let i = 0; i < 7; i++) toss(p, 'smoke', `left:${pc((a + b) / 2)};bottom:${F(p.offsetHeight * 0.26 + i * 5)}px`, [{ transform: 'translate(-50%, 0) scale(.4)', opacity: 0 }, { opacity: 0.9, offset: 0.25 }, { transform: `translate(${F(any(-10, 6))}px, ${F(-any(2, 12))}px) scale(${F(any(0.9, 1.5))})`, opacity: 0 }], any(800, 1300), { delay: 420 + i * 50, easing: 'ease-out' });
    setTimeout(sky, 760, 3, mid(p));
  },
  /** 仙女棒：点着，滋滋地烧一会儿 */
  sparklers(p, bd) {
    hop(bd, 4, 420);
    p.classList.add('lit');
    clearTimeout(p.out);
    p.out = setTimeout(() => p.classList.remove('lit'), 6000);
    for (let i = 0; i < 26; i++) { const [x, y] = TIPS[i % 5]; toss(bd, 'bit', `left:${pc(x)};top:${pc(y)}`, [{ transform: 'translate(-50%, -50%)', opacity: 1 }, { transform: `translate(${F(any(-20, 20))}px, ${F(-any(2, 18))}px)`, opacity: 1, offset: 0.4 }, { transform: `translate(${F(any(-26, 26))}px, ${F(any(8, 40))}px)`, opacity: 0 }], any(600, 1100), { delay: 200 + i * 190, easing: 'cubic-bezier(.2, .6, .6, 1)' }); }
  },
  /** 日历：撕一页，日子往后走一天；撕到元旦放烟花，再点回到今天。一月里撕一页看看明天，再点回来 */
  calendar(p, bd, e, sky) {
    const [m, d] = shown(p), day = m === 12 && d < 31 ? [12, d + 1] : m === 12 ? [1, 1] : `${[m, d]}` === `${today()}` ? today(1) : today();
    tear(p, day);
    if (day[0] === 1 && day[1] === 1) sky(4);
  },
  /** 礼花筒：砰一下，彩带跟纸片喷出来，慢慢飘到雪地上 */
  popper(p, bd) {
    const h = p.offsetHeight, s = mid(p) > p.offsetParent.offsetWidth / 2 ? -1 : 1;
    hop(bd, 5, 480);
    play(p.querySelector('.rib'), [{ transform: 'none' }, { transform: 'translateY(4%) scaleY(.7)', offset: 0.12 }, { transform: 'translateY(-9%) scaleY(1.25)', offset: 0.3 }, { transform: 'translateY(2%) scaleY(.95)', offset: 0.6 }, { transform: 'none' }], 900);
    for (let i = 0; i < 34; i++) { const x = any(-22, 30) * s + any(-16, 16), up = any(24, 74), a = any(-300, 300); toss(p, i % 4 ? 'conf' : 'conf r', `left:${F(any(25, 75))}%;top:22%;background:${PAPER[i % 5]}`, [{ transform: 'translate(-50%, 0) scale(.4)', opacity: 1, easing: 'cubic-bezier(.1, .8, .4, 1)' }, { transform: `translate(${F(x * 1.2)}px, ${F(-up)}px) rotate(${F(a)}deg)`, opacity: 1, offset: 0.24, easing: 'cubic-bezier(.4, .1, .7, .8)' }, { transform: `translate(${F(x * 2 + any(-8, 8))}px, ${F(h * any(0.68, 0.8))}px) rotate(${F(a * 3)}deg) rotateX(${F(any(400, 900))}deg)`, opacity: 1, offset: 0.82 }, { transform: `translate(${F(x * 2)}px, ${F(h * 0.78)}px) rotate(${F(a * 3)}deg)`, opacity: 0 }], any(2200, 3600), { delay: 90 + any(0, 90), easing: 'linear' }); }
  },
};
