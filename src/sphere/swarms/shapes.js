import { range } from '../kit.js';
import { at, RAD, spin, turn } from '../vec.js';
import { FRONT } from '../designs/plain.js';

// 从正面看，angle 是长轴和水平线的夹角。open 决定圆面掀开多少，换个符号就能把前后对调。
const face = at(0, FRONT);
const ring = (size, angle, open, c) => ({
  size, up: turn(spin(face, angle), at(90 - Math.asin(open) / RAD, FRONT)), c,
});
const both = (f) => [-1, 1].flatMap(f);
const row = (n, f) => range(n, (i) => f(i / (n - 1)));
const sin = (a) => Math.sin(a * RAD);

export default {
  salamp: { name: '宫灯', make: (r) => {
    // 两根一组的灯骨往两头收，留出一扇扇透亮的窗。中间穿一串长穗。
    const n = r.pick([4, 5, 6]), h = r.num(0.67, 0.83), gap = r.num(3, 14), belt = r.num(6, 19);
    const start = FRONT + 90 / n; // 正对一扇窗，别让灯骨挡住穗子。
    return [
      ...range(n).flatMap((i) => both((s) => ({ size: h, up: at(s * gap, start + 180 * i / n + s * 4), c: 0 }))),
      ...row(4, (t) => ring(1 - (0.94 - h) * t, 90, 0.058 + 0.125 * t ** 2, t < 0.5 ? 1 : 2)),
      ...both((s) => [ring(h + 0.035, 0, sin(s * belt), 1), ring(h + 0.075, 0, sin(s * (belt + 2)), 2)]),
    ];
  } },
  saglass: { name: '沙漏', make: (r) => {
    // 两侧用长轨道把上下沿切平。两条短的收在同一处细腰，转过来能看见内胆。
    const a = r.num(27, 42), w = r.num(0.135, 0.195), h = Math.cos(a * RAD), spread = r.num(0.8, 1.15);
    return both((s) => [
      ...range(9, (i) => {
        const angle = a * ((i + 0.5) / 8.5) ** spread, d = Math.cos(angle * RAD);
        return ring(h / d, 90 + s * angle, w * d ** 2, i > 6 ? 1 : i < 3 ? 2 : 0);
      }),
      ring(0.605, 90 + s * a, w * h ** 2 / 0.605, 1),
    ]);
  } },
  salotus: { name: '荷花', make: (r) => {
    // 花苞两侧各托两片花瓣，瓣根绕出一圈空隙。横着铺一片荷叶，隔开花和倒影。
    const a = r.num(22, 35), w = r.num(0.122, 0.189), h = r.num(0.695, 0.95), leaf = r.num(0.09, 0.172);
    const petal = (base, angle, n, c, side = 1) => row(n, (t) => {
      const size = base - 0.13 * t;
      return ring(size, angle, side * (w - 0.046 * t) / size, c);
    });
    return [
      ...petal(h, 90, 4, 1),
      ...both((s) => [...petal(h * 0.88, 90 + s * a, 3, 0, s), ...petal(h * 0.78, 90 + s * (a + 30), 3, 0.28, -s)]),
      ...row(4, (t) => ring(1 - 0.21 * t, 0, leaf * (1 - 0.65 * t), 2)),
    ];
  } },
  safly: { name: '蜻蜓', make: (r) => {
    // 翅尖留白，几条细脉从翅根牵出来。身子很窄，尾巴要长。
    const a = r.num(14, 24), w = r.num(0.13, 0.194), h = r.num(0.6, 0.81), roll = r.num(-20, 20);
    return [
      ...both((s) => [
        ...row(4, (t) => ring(1 - 0.115 * t, roll + s * (a + t * 2), w * (1 - t * 0.22), t === 0 ? 1 : 0)),
        ...row(3, (t) => ring(0.74 - 0.23 * t, roll + s * (a - t * 3), w * (0.5 - 0.28 * t), 0.32 + 0.68 * t)),
      ]),
      ...row(6, (t) => ring(h - 0.19 * t ** 2, 90 + roll, 0.059 + t ** 2 * 0.118, t < 0.4 ? 1 : 2)),
    ];
  } },
  saeye: { name: '猫眼', make: (r) => {
    // 短轨道朝前翻，撑开眼皮，留下两个尖眼角。虹膜用两束斜圈，侧看也能托住竖瞳。
    const h = r.num(0.53, 0.61), pupil = r.num(0.095, 0.3), tip = r.num(0.135, 0.31);
    return [
      ...row(10, (t) => {
        const size = 1 - 0.35 * t;
        return ring(size, 0, (h - (h - tip) * (1 - t) ** 1.85) / size, 2 - t);
      }),
      ...both((s) => row(3, (t) => ring(h * (0.94 - t * 0.117), s * 38, 0.915 - t * 0.145, 0))),
      ...row(4, (t) => ring(h * (0.77 - 0.049 * t), 90, pupil + t * 0.097, 1)),
    ];
  } },
  sastar: { name: '北极星', make: (r) => {
    // 从芒尖往里逐渐加宽，四个角上嵌短芒，星心留个透光的小方孔。
    const w = r.num(0.075, 0.137), a = r.num(0.77, 1), b = r.num(0.485, 0.628), roll = r.num(-12, 12);
    return [
      ...[0, 90].flatMap((d) => row(7, (t) => {
        const size = (d ? 1 : a) * (1 - 0.475 * t ** 1.17);
        return ring(size, d + roll, (w + (0.174 - w) * t ** 1.55) / size, t < 0.2 ? 1 : 1 - t);
      })),
      ...both((s) => row(3, (t) => ring(b - 0.12 * t, 45 * s + roll, -0.18 - t * 0.165, 2))),
    ];
  } },
  sabloom: { name: '太阳花', make: (r) => {
    // 奇数条轨道绕满一圈，两头的花瓣刚好错开。短瓣包着两道花心。
    const n = r.pick([9, 11, 13]), w = r.num(0.181, 0.309), k = r.num(0.59, 0.765), a = r.num(-15, 15);
    return [
      ...range(n, (i) => ring(1, a + 360 * i / n, w, 0)),
      ...range(18 - n, (i) => ring(k, a + 360 * (i + 0.25) / (18 - n), -w / k, 2)),
      ring(w + 0.14, 0, 0.97, 1), ring(w + 0.167, 90, 0.97, 1),
    ];
  } },
  satop: { name: '木陀螺', make: (r) => {
    // 先把轴摆斜，沿着轴排出鼓肚子。两面越靠外越平，最后镶两圈亮边。
    const h = r.num(0.685, 0.85), a = r.num(13, 33) * r.pick([-1, 1]), rim = r.num(0.09, 0.19);
    return [
      ...both((s) => row(7, (t) => {
        const size = 0.505 + 0.495 * t;
        return ring(size, a, s * (rim + (0.402 - rim) * (1 - t) ** 1.78) / size, t === 1 ? 1 : t <= 0.5 ? 0 : 2);
      })),
      ...row(4, (t) => ring(h - 0.145 * t, a + 90, 0.042 + 0.065 * t, t === 0 ? 1 : 2)),
      ...both((s) => ring(0.965, a, s * rim * 0.55, 1)),
    ];
  } },
};
