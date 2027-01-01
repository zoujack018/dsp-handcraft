import { range } from '../kit.js';
import { add, at, mul, spin, turn } from '../vec.js';
import { FRONT } from '../designs/plain.js';

const { sin, cos, PI, sqrt } = Math;
const eye = at(0, FRONT);
const row = (n, f) => range(n, (i) => f(i / (n - 1), i));

// 正面看，a 是长轴斜了几度，b 的绝对值是短轴占长轴的几成。正负决定往哪边倒。
function ring(size, a, b, c) {
  const up = turn(spin(eye, a), add([0, sqrt(1 - b * b), 0], mul(eye, b)));
  return { size, up, c };
}

export default {
  // 把最长的几圈压得很薄，往里一圈圈翻起来，让两头的尖角拖出一排细线。
  sbflash: { name: '疾风', make: (r) => {
    const roll = r.num(-43, -17), w = r.num(60, 89), b = r.num(.35, .62), d = r.pick([-1, 1]), fade = r.num(.43, .56);
    return row(20, (t, i) => {
      const s = 1 - fade * t ** .84;
      return ring(s, d * (roll + w * t), .093 + b * sin(PI / 2 * t) ** 2, i < 5 ? 1 : i < 11 ? 0 : 2);
    });
  } },

  // 半径往外长，正面看到的内缘却只退一点，线就会贴着当中的空处卷过去。
  sbcurl: { name: '回旋', make: (r) => {
    const roll = r.num(-73, 73), sweep = r.num(162, 225) * r.pick([-1, 1]), hole = r.num(.195, .3);
    return row(20, (t, i) => {
      const s = .4 + .6 * t ** 1.14;
      return ring(s, roll + sweep * t, (hole + .21 * t * t) / s, i < 5 ? 2 : i < 11 ? 0 : (i - 11) / 8);
    });
  } },

  // 让每圈的正面投影都穿过 (x, y)，另外三个角也跟着收成亮点。两端多排几圈，托住外沿。
  sbknot: { name: '聚光', make: (r) => {
    const roll = r.num(9, 34) * r.pick([-1, 1]), x = r.num(.38, .53), y = r.num(.19, .32), h = r.num(.73, .93);
    const start = Math.acos(x), end = Math.asin(y / h);
    return row(20, (t, i) => {
      const v = start + (end - start) * (t - .055 * sin(2 * PI * t));
      const a = i === 0 ? 1 : x / cos(v), b = y / sin(v), c = i < 5 ? 0 : i > 14 ? 2 : (i - 5) / 5;
      return a > b ? ring(a, roll, b / a, c) : ring(b, roll + 90, a / b, c);
    });
  } },

  // 宽、窄、再宽，每次收放都往旁边让一点，让直立的几层弧线错开。
  sbbreathe: { name: '呼吸', make: (r) => {
    const roll = r.num(70, 110), bend = r.num(2, 8) * r.pick([-1, 1]), b = r.num(.155, .22), rise = r.num(.092, .125);
    return row(20, (t, i) => {
      const p = t * PI * 3, s = 1 - .46 * t;
      return ring(s, roll + bend * cos(p), (b + rise * (1 - cos(p)) + .054 * t) / s, i < 7 ? 0 : i < 13 ? 2 : 1);
    });
  } },

  // 两端转得慢，线在四角拧紧。把最前面一束反过来倾，侧面也能看出两层起伏。
  sbbreak: { name: '起落', make: (r) => {
    const w = r.num(50, 71), roll = r.num(-16, 16), b = r.num(.26, .39), end = r.num(.63, .84);
    return row(20, (t, i) => {
      const p = (t - .022 * sin(2 * PI * t)) * PI, s = 1 - .17 * sin(p) - (1 - end) * t;
      return ring(s, roll - w * .5 * cos(p), (.135 + b * sin(p)) * (i < 6 ? -1 : 1), i < 6 ? 1 : i < 14 ? 0 : 2);
    });
  } },

  // 十五圈渐渐铺成宽弧，剩下五圈往背面压成一道斜光，让它从弧面两头穿出去。
  sbcut: { name: '破浪', make: (r) => {
    const d = r.pick([-1, 1]), roll = r.num(20, 53) * d, sweep = r.num(54, 89), gap = r.num(.24, .41);
    const size = r.num(.71, .84), blade = r.num(.046, .085);
    return [
      ...row(15, (t, i) => ring(size - .22 * t, roll - d * sweep * (1 - t), .75 - gap * t, i > 9 ? 2 : 0)),
      ...row(5, (t) => ring(1 - .23 * t, roll + d * 5 * t, -blade - .076 * t, 1)),
    ];
  } },

  // 两股线迎面过来，一股向前倒，一股向后倒。越靠里颜色越接近，正好围出中间的菱形。
  sbglide: { name: '对冲', make: (r) => {
    const roll = r.num(-12, 12), w = r.num(22, 35), b = r.num(.18, .27), height = r.num(.115, .2), lag = r.num(-7, 8);
    return [-1, 1].flatMap((j) => row(10, (t, i) => {
      const s = 1 - .53 * t, wave = b + height * sin(PI * t) + .16 * t;
      return ring(s, roll + j * (w * t + lag), j * wave, 1 + j * (i < 5 ? 1 : (9 - i) / 4));
    }));
  } },

  // 转到一半时腰收得最细。前半段先鼓起，后半段再压扁，交叉的网眼就有了大小。
  sbdrift: { name: '流转', make: (r) => {
    const roll = r.num(23, 64), sweep = r.num(86, 108), twist = r.num(.34, .52), pinch = r.num(.2, .38);
    const d = r.pick([-1, 1]);
    return row(20, (t, i) => {
      const p = PI * t, a = roll - sweep * (1 - cos(p)) / 2;
      return ring(1 - pinch * sin(p), d * a, twist + .21 * sin(2 * p), i < 4 ? 2 : i > 15 ? 0 : (16 - i) / 6);
    });
  } },
};
