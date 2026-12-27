// 圣诞装饰（样式 xmas.css）：左栏、右栏的空处各搭一个小布景（xmas-scene.js，每次打开随机挑几样）；中间的画布不放摆件（用户 12/25），
// 只有天上的雪，生成器画布上沿一条松枝；工序图和画好的图纸上都不挂灯。
// 只在 12 月到元旦有（ui/xmas-boot.js 定 <html data-xmas>），顶栏的「圣诞」按钮关掉就是旧版界面；这块用到才下。
// 都是盖在上面的一层：图纸本身、复制的蓝图一个字不变，画布上的不接点击。布景只搭在空处，不压图、字和数；里面的东西能点。
import { draw, garlandLow, hang } from './xmas-set.js';
import { stage } from './xmas-scene.js';

export { buttonSnow, cardSnow } from './xmas-cap.js';

const F = (v) => Math.round(v * 100) / 100;

// ---------- 装上去 ----------
const box = (host, cls) => { host.insertAdjacentHTML('beforeend', `<div class="xm ${cls}" aria-hidden="true"></div>`); return host.lastElementChild; };

const AIR = 36; // 布景上面离最后一行字留的空
const TALL = 200; // 布景最多占这么高：再高里面的东西也不变（xmas-scene.js 的 SKY），封住了，栏里多一行少一行就不用拆了重搭
/**
 * 一栏里的空处 [上, 下]：foot 上沿（没有就是栏底）往上，到最后一样东西为止。没显示、或者 scroll 要滚着看时返回 null。
 * 地面照排版的位置算，不量屏幕上的：按钮刚出来时正从下面滑上来
 */
function room(col, scroll, foot, own) {
  if (!col.offsetHeight || (scroll && scroll.scrollHeight > scroll.clientHeight + 1)) return null;
  let ground = foot ? 0 : col.clientHeight, low = 0;
  for (let e = foot; e && e !== col; e = e.offsetParent) ground += e.offsetTop;
  const top = col.getBoundingClientRect().top;
  for (const e of col.querySelectorAll('*')) {
    if (e.ownerSVGElement || (e.children.length && !e.matches('button, a, svg')) || own.contains(e) || e.closest('.xm')) continue; // 最里层的字和图（一张 SVG 算一样，楼层小图里有上千笔），加上带框的按钮、卡片；别的装饰不算
    const r = e.getBoundingClientRect(), b = r.bottom - top;
    if (r.height && b <= ground - 1) low = Math.max(low, b);
  }
  return [low, ground];
}
let lots;
/**
 * 左栏或右栏的布景（xmas-scene.js）。side：0 左、1 右，抽到哪一份；scroll()、foot() 见 room。右栏有几块换着显示时每块各装一个，都用同一份，布景跟着换过去。
 * 栏里的东西变了自己重新找地方；窄屏不放
 */
export function columnSet(col, side, scroll, foot = () => null) {
  if (!col) return;
  lots ??= draw();
  const el = box(col, 'xm-scene'), paint = stage(el, col), wide = matchMedia('(width >= 1152px)');
  let frame = 0;
  const place = () => {
    if (el.parentNode !== col) col.append(el); // 栏里整块重画过：补回去
    // 栏里有东西正在滑（计算器加目标后，外供那几格换位置）：这会儿量到的是旧位置，等都停了再摆
    const moving = col.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && !el.contains(a.effect?.target) && a.effect?.getComputedTiming().endTime < 3000);
    if (moving.length) return Promise.allSettled(moving.map((a) => a.finished)).then(later);
    const at = wide.matches ? room(col, scroll(), foot(), el) : null, H = at ? Math.min(TALL, Math.floor(at[1] - at[0] - AIR)) : 0;
    if (at) { el.style.top = `${F(at[1] - H)}px`; el.style.height = `${Math.max(0, H)}px`; }
    paint(at && lots[side], col.clientWidth, H);
  };
  const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
  new MutationObserver((list) => { if (list.some((m) => !el.contains(m.target))) later(); }).observe(col, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'] });
  new ResizeObserver(later).observe(col);
  later();
}
/** 松枝：贴着画布上沿挂一条，钉在一个个蝴蝶结上，中间垂下去；正中那个蝴蝶结大一点。--u 是原画缩到几分之几；画布上的 --xm-band 是要给它让出多高 */
export function garland(host) {
  const el = box(host, 'xm-garland');
  new ResizeObserver(() => {
    const W = host.clientWidth;
    if (!W) return;
    const { seg, bows } = hang(W);
    el.style.setProperty('--u', seg / 1184);
    host.style.setProperty('--xm-band', `${garlandLow(seg / 1184)}px`);
    el.style.backgroundPositionX = `${F(W / 2 - (Math.ceil(W / 2 / seg) + 22 / 1184) * seg)}px`;
    el.innerHTML = bows.map((x, i) => `<i class="xm-bow${i * 2 === bows.length - 1 ? ' mid' : ''}" style="left:${F(x)}px"></i>`).join('');
  }).observe(host);
}

/** 一片六角雪花，中心 (x, y)，半径 r */
const flake = (x, y, r) => {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, at = (k, q) => `${F(x + r * k * Math.sin(a + q))} ${F(y - r * k * Math.cos(a + q))}`;
    d += `M${F(x)} ${F(y)}L${at(1, 0)}M${at(0.92, -0.32)}L${at(0.58, 0)}L${at(0.92, 0.32)}`;
  }
  return `<path class="fl" d="${d}"/>`;
};
/** 固定种子的随机数：每次打开雪的样子一样 */
const rng = (seed) => { let q = (seed * 48271 + 11) % 2147483647 || 7; for (let i = 0; i < 3; i++) q = (q * 16807) % 2147483647; return () => (q = (q * 16807) % 2147483647) / 2147483647; };

/** 下雪的三层，由远到近：一块砖的宽、高，圆点几颗、多大，雪花几片、多大。砖的大小都不同，看不出是一块块拼的 */
const FALL = [[310, 380, 9, 1, 0, 0], [670, 520, 11, 1.7, 3, 4.5], [1090, 640, 6, 2.4, 9, 7]];
/** 下雪：垫在 host 最底下（图和字都在上面）。每层铺满一种砖，往下走一块砖的高就接上开头（xmas.css 的 xm-snow） */
export function snowfall(host) {
  const layer = ([w, h, dots, r, flakes, R], i) => {
    const q = rng(i * 7 + 21), at = () => [F(12 + q() * (w - 24)), F(12 + q() * (h - 24))];
    let s = '';
    for (let k = 0; k < dots; k++) { const [x, y] = at(); s += `<circle class="fd" cx="${x}" cy="${y}" r="${F(r * (0.8 + q() * 0.5))}"/>`; }
    for (let k = 0; k < flakes; k++) { const [x, y] = at(); s += flake(x, y, F(R * (0.75 + q() * 0.5))); }
    return `<i class="l${i}"><svg style="--h:${h}px"><pattern id="xm-snow${i}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${s}</pattern><rect width="100%" height="100%" fill="url(#xm-snow${i})"/></svg></i>`;
  };
  host.insertAdjacentHTML('afterbegin', `<div class="xm xm-fall" aria-hidden="true">${FALL.map(layer).join('')}</div>`);
  return host.firstElementChild;
}
