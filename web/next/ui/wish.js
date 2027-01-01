// 一月「新年愿望」的七样摆件（xmas-set.js 的 season）：2027 冰雕、许愿树、望远镜看流星、千纸鹤、蒲公英、漂流瓶、天灯。
// 这里是每样怎么拼、点一下怎么动；布景本身（雪、坡、错动）还是 xmas-scene.js 那套。样式 wish.css，图在 ui/xmas/
import { F, any, art, hop, play, still, sway, toss } from './xmas-kit.js';

const pc = (v) => `${F(v * 100)}%`;
/** 许愿树上挂的二十样：在图上的框 [左, 上, 宽, 高]（占整张的几分之几），最后一个是不是丝带（出图时一起量的） */
const HANG = [[0.178,0.078,0.114,0.17,1],[0.598,0.081,0.105,0.15,1],[0.796,0.137,0.109,0.121,1],[0.288,0.171,0.08,0.058,0],[0.533,0.198,0.083,0.089,0],[0.029,0.224,0.105,0.153,1],[0.717,0.239,0.08,0.057,0],[0.6,0.288,0.103,0.194,1],[0.346,0.293,0.105,0.17,1],[0.843,0.297,0.106,0.144,1],[0.142,0.323,0.08,0.057,0],[0.243,0.357,0.082,0.09,0],[0.696,0.412,0.08,0.062,0],[0.023,0.443,0.103,0.194,1],[0.724,0.483,0.109,0.171,1],[0.265,0.492,0.105,0.156,1],[0.534,0.526,0.105,0.203,1],[0.131,0.529,0.08,0.057,0],[0.65,0.579,0.082,0.089,0],[0.204,0.591,0.082,0.09,0]];
/** 纸鹤五串：每串线在哪，中间从哪切开 */
const STRINGS = [0.186, 0.346, 0.504, 0.663, 0.821], CUT = [0.1, 0.266, 0.425, 0.584, 0.742, 0.9];
/** 蒲公英花球：正中在哪，半径占图宽多少 */
const BALL = [0.611, 0.239, 0.36];
/** 第一次点就要用的小图（流星、纸鹤、种子）：先悄悄放一个，图跟着一起下 */
const pre = (cls) => `<b class="${cls} pre"></b>`;
const hang = ([a, b, w, h, r]) => `<span class="hg${r ? ' r' : ''}" style="left:${pc(a)};top:${pc(b)};width:${pc(w)};height:${pc(h)}"><u class="im wish-a" style="left:${pc(-a / w)};top:${pc(-b / h)};width:${pc(1 / w)};height:${pc(1 / h)}"></u></span>`;

/** 每样怎么拼（同 newyear.js 的 BODY）。没写的照 xmas-scene.js 平常那样拼 */
export const WISH_BODY = {
  wish: () => `${art('wish')}${HANG.map(hang).join('')}`,
  scope: () => `${art('scope')}<span class="tb">${art('scope-a')}</span>${pre('met')}`,
  cranes: () => `${art('cranes')}${STRINGS.map((x, i) => `<span class="str" style="clip-path:inset(-5% ${pc(1 - CUT[i + 1])} -5% ${pc(CUT[i])});transform-origin:${pc(x)} 8.4%">${art('cranes-a')}</span>`).join('')}${pre('crn')}`,
  dandelion: () => `${art('dandelion')}${pre('sd')}`,
  bottle: () => `${art('bottle')}<span class="plug">${art('bottle-a')}</span>`,
};
/** 动得久的那样，多少毫秒以内落下来的雪不算（xmas-scene.js 的 busy） */
export const HOLD = { skylamp: 8800 };

/** 往栏里空着的那边：-1 往左、1 往右 */
const side = (p) => (p.offsetLeft + p.offsetWidth / 2 > p.offsetParent.offsetWidth / 2 ? -1 : 1);

/** 还在放上一次点的动画（鼠标指着时抬一下的那个过渡不算） */
const going = (el) => el.getAnimations().some((a) => !a.transitionProperty);

/** 点一下，收 (这一样, 身子, 事件)。身上的雪抖下来是 xmas-scene.js 统一放的 */
export const WISH = {
  /** 冰雕：闪几下光；夜里 2、0、2、7 再一个个亮一遍 */
  ice(p, bd) {
    p.classList.remove('run'); void p.offsetWidth; p.classList.add('run');
    for (let i = 0; i < 9; i++) toss(bd, 'glt', `left:${F(6 + i * 10.6 + any(-3, 3))}%;top:${F(any(20, 74))}%`, [{ transform: 'translate(-50%, -50%) scale(0) rotate(0)' }, { transform: 'translate(-50%, -50%) scale(1) rotate(45deg)', offset: 0.4 }, { transform: 'translate(-50%, -50%) scale(0) rotate(90deg)' }], 700, { delay: i * 110 + any(0, 60), easing: 'ease-in-out' });
  },
  /** 许愿树：丝带、铃铛、木牌一阵风似的，从点的那边晃过去 */
  wish(p, bd, e) {
    const r = p.getBoundingClientRect(), from = r.width && e?.clientX ? (e.clientX - r.left) / r.width : 0.5;
    sway(bd, 1.2, 1200);
    p.querySelectorAll('.hg').forEach((l, i) => { const [a, , w, , ribbon] = HANG[i]; setTimeout(sway, Math.abs(a + w / 2 - from) * 700, l, (ribbon ? 15 : 24) + any(-3, 3), any(1900, 2700)); });
  },
  /** 望远镜：镜筒抬起来，一颗流星划过去，镜筒跟着落下 */
  scope(p) {
    const tb = p.querySelector('.tb'), at = p.closest('.xm-scene'), W = at.offsetWidth, H = at.offsetHeight, w = p.offsetWidth, d = side(p);
    if (still() || going(tb)) return;
    const lift = (a) => ({ transform: `rotate(${a}deg)` });
    play(tb, [lift(0), { ...lift(9), offset: 0.22 }, { ...lift(8), offset: 0.4 }, { ...lift(-5), offset: 0.72 }, lift(0)], 3200, { easing: 'ease-in-out' });
    // 从望远镜这头的高处往空着的那边落；图上星在左下、尾巴在右上，往右划就翻过来
    const long = w * 0.81, x0 = d < 0 ? W * 0.62 : W * 0.38 - long, run = W * 0.5, flip = d < 0 ? '' : ' scaleX(-1)', to = (k) => `translate(${F(d * run * k)}px, ${F(run * 0.46 * k)}px)${flip}`;
    toss(at.querySelector('.fw'), 'met', `left:${F(x0)}px;top:${F(Math.max(2, H - 192))}px;width:${F(long)}px`, [{ transform: to(0), opacity: 0 }, { transform: to(0.18), opacity: 1, offset: 0.18 }, { transform: to(0.8), opacity: 1, offset: 0.8 }, { transform: to(1), opacity: 0 }], 1500, { delay: 620, easing: 'cubic-bezier(.4, .1, .7, .9)' });
  },
  /** 千纸鹤：五串挨个晃，一只扇着翅膀飞走 */
  cranes(p) {
    p.querySelectorAll('.str').forEach((l, i) => setTimeout(sway, i * 90, l, 3.4, 2200));
    const w = p.offsetWidth, h = p.offsetHeight, d = side(p), n = 16, x = d < 0 ? 0.12 : 0.76;
    const fly = (k) => { const t = k / n; return { transform: `translate(${F(d * w * (0.15 * t + 0.95 * t * t))}px, ${F(-h * (0.62 * t - 0.14 * Math.sin(t * 7)))}px) rotate(${F(d * -8 * Math.sin(t * 5))}deg) scale(${d < 0 ? 1 : -1}, ${k % 2 ? 0.72 : 1})`, opacity: t < 0.8 ? 1 : F((1 - t) * 5) }; };
    toss(p, 'crn', `left:${pc(x)};top:33%`, Array.from({ length: n + 1 }, (_, k) => fly(k)), 3000, { delay: 260, easing: 'linear' });
  },
  /** 蒲公英：弯一弯，种子从花球上散开，慢慢飘远 */
  dandelion(p, bd) {
    const w = p.offsetWidth, h = p.offsetHeight, d = side(p);
    play(bd, [0, d * 5, d * 3.4, d * -1.6, d * 0.6, 0].map((a) => ({ transform: `rotate(${F(a)}deg)` })), 2200, { easing: 'ease-in-out' });
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16 + any(-0.15, 0.15), x = BALL[0] * w + BALL[2] * w * Math.sin(a), y = BALL[1] * h - BALL[2] * w * Math.cos(a), far = any(0.7, 1.9) * w, up = any(-0.2, 0.3) * h, r = any(-24, 24);
      const at = (k, o) => ({ transform: `translate(-50%, -50%) translate(${F(d * far * k)}px, ${F(-up * k + 5 * Math.sin(k * 6 + i))}px) rotate(${F(r * Math.sin(k * 5))}deg)`, opacity: o });
      toss(p, 'sd', `left:${F(x)}px;top:${F(y)}px`, [at(0, 0), { ...at(0.06, 1), offset: 0.08 }, { ...at(0.35, 1), offset: 0.35 }, { ...at(0.7, 1), offset: 0.7 }, at(1, 0)], any(2600, 4400), { delay: any(80, 700), easing: 'ease-out' });
    }
  },
  /** 漂流瓶：瓶塞跳开，几颗星星从瓶口飘出来 */
  bottle(p, bd) {
    const h = p.offsetHeight, d = side(p), plug = p.querySelector('.plug');
    if (going(plug)) return;
    hop(bd, 3, 420);
    play(plug, [{ transform: 'none' }, { transform: `translate(${F(d * h * 0.16)}px, ${F(-h * 0.42)}px) rotate(${d * 40}deg)`, offset: 0.09 }, { transform: `translate(${F(d * h * 0.2)}px, ${F(-h * 0.36)}px) rotate(${d * 28}deg)`, offset: 0.88 }, { transform: 'none' }], 3600, { easing: 'ease-out' });
    for (let i = 0; i < 6; i++) { const x = any(-0.3, 0.3) * h, up = any(0.8, 1.5) * h; toss(p, 'wst', 'left:62%;top:4%', [{ transform: 'translate(-50%, 0) scale(.2)', opacity: 0 }, { transform: `translate(${F(x * 0.5)}px, ${F(-up * 0.35)}px) scale(1) rotate(${F(any(-20, 20))}deg)`, opacity: 1, offset: 0.3 }, { transform: `translate(${F(-x * 0.2)}px, ${F(-up * 0.7)}px) scale(.95) rotate(${F(any(-30, 30))}deg)`, opacity: 1, offset: 0.7 }, { transform: `translate(${F(x)}px, ${F(-up)}px) scale(.5)`, opacity: 0 }], any(1900, 2700), { delay: 260 + i * 210, easing: 'ease-out' }); }
  },
  /** 天灯：晃晃悠悠升上去，飘远了；过一会儿原地又放好一盏 */
  skylamp(p, bd) {
    if (going(bd)) return;
    const up = p.offsetParent.offsetHeight - 6, d = side(p), at = (k, s, o, offset) => ({ transform: `translate(${F(d * 9 * Math.sin(k * 6))}px, ${F(-up * k)}px) rotate(${F(d * 4 * Math.sin(k * 7))}deg) scale(${s})`, opacity: o, offset });
    play(bd, [at(0, 1, 1, 0), at(0.05, 1, 1, 0.09), at(0.3, 0.94, 1, 0.3), at(0.6, 0.86, 1, 0.52), at(0.82, 0.8, 1, 0.66), at(1, 0.74, 0, 0.78), { transform: 'none', opacity: 0, offset: 0.79 }, { transform: 'none', opacity: 0, offset: 0.88 }, { transform: 'none', opacity: 1, offset: 1 }], 8600, { easing: 'linear' });
    play(p.querySelector('.sh'), [{ opacity: 1 }, { opacity: 0, offset: 0.24 }, { opacity: 0, offset: 0.88 }, { opacity: 1 }], 8600, { easing: 'linear' });
  },
};
