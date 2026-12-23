// 圣诞装饰的图样（ui/xmas.js 摆、xmas.css 上色）：姜饼屋、天上飞的驯鹿、松枝、蝴蝶结、冬青、雪花。只画，返回 SVG 里的一段。
// 类名：r 红 g 绿 y 金 b 蓝 v 紫 w 雪白 s 雪的影子 t 木头 f 皮毛 br 砖 gi 姜饼；后面带 2 的是暗一档；o 白天描边
const F = (v) => Math.round(v * 100) / 100;
/** 粗线条当肢体：底下一道宽一点的描边（夜里透明），上面是颜色 */
const limb = (d, w, c) => `<path class="lo" stroke-width="${w + 3}" d="${d}"/><path class="ll ${c}" stroke-width="${w}" d="${d}"/>`;

/** 一片六角雪花，中心 (x, y)，半径 r */
export const flakeArt = (x, y, r) => {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, at = (k, q) => `${F(x + r * k * Math.sin(a + q))} ${F(y - r * k * Math.cos(a + q))}`;
    d += `M${F(x)} ${F(y)}L${at(1, 0)}M${at(0.92, -0.32)}L${at(0.58, 0)}L${at(0.92, 0.32)}`;
  }
  return `<path class="fl" d="${d}"/>`;
};
/** 蝴蝶结：40 × 34，结在 (20, 12) */
export const bowArt = (c = 'r') => `<path class="${c}2 o" d="M18 13C14 19 11 25 7 32L13 30.500L17 34C19 27 20.500 21 21 15ZM22 13C26 19 29 25 33 32L27 30.500L23 34C21 27 19.500 21 19 15Z"/>`
  + `<path class="${c} o" d="M20 12C15 3 6 -2 2.500 2C-.5 6 .5 17 4 19C8 21 15 17 20 12ZM20 12C25 3 34 -2 37.500 2C40.500 6 39.500 17 36 19C32 21 25 17 20 12Z"/>`
  + `<path class="${c}2" d="M19 12C14 8 8 6 5 7.500C4 11 5 14 6.500 15C10 15.500 15 14 19 12ZM21 12C26 8 32 6 35 7.500C36 11 35 14 33.500 15C30 15.500 25 14 21 12Z"/>`
  + `<path class="${c} o" d="M15.500 9C15.500 6.500 24.500 6.500 24.500 9V15.500C24.500 18 15.500 18 15.500 15.500Z"/>`;

/** 冬青：44 × 30，三颗红果在中间 */
export const hollyArt = () => {
  const leaf = '<path class="g o" d="M21 17C19 10 16 12 14.500 6C11 8.500 9 5 5.500 3.500C6 8 2.500 9 3 13.500C6 13 6.500 17.500 10 17C12.500 21 17 20 21 17Z"/><path class="gl" d="M7 6.500L19 16"/>';
  return `${leaf}<g transform="translate(44 0) scale(-1 1)">${leaf}</g>${[[18, 18], [26, 18], [22, 23.500]].map(([x, y]) => `<circle class="r o" cx="${x}" cy="${y}" r="4"/><circle class="hi" cx="${x - 1.2}" cy="${y - 1.4}" r="1.100"/>`).join('')}`;
};

/** 拐杖糖：30 × 64，插在 y = 62（姜饼屋门口那两根） */
const caneArt = () => { const d = 'M9 62V16A8 8 0 0 1 25 16V21'; return `<path class="lo" stroke-width="10" d="${d}"/><path class="cw" d="${d}"/><path class="cr" d="${d}"/>`; };

/** 一头往右飞的驯鹿：130 × 100，画得出框一点（鹿角到 y = -2）。red：红鼻子 */
export const deerArt = (red) => {
  const far = [['M34 66L22 77L8 74', 6], ['M72 66L88 72L98 62', 6]], near = [['M40 68L31 84L16 86', 6.5], ['M66 68L84 80L97 76', 6.5]];
  const hoof = (p) => p.map(([d]) => { const [x, y] = d.split('L').at(-1).split(' ').map(Number); return `<circle class="t2" cx="${x}" cy="${y}" r="3.600"/>`; }).join('');
  return '<path class="an" d="M88 25C82 17 84 9 79 1M83.500 13L73 9M96 22C97 13 103 9 103 0M98.500 12L108 8"/>'
    + far.map(([d, w]) => limb(d, w, 'f2')).join('') + hoof(far)
    + '<path class="w o" d="M24 55C16 53 14 47 16 43C22 44 27 48 28 53Z"/>'
    + near.map(([d, w]) => limb(d, w, 'f')).join('') + hoof(near)
    + '<path class="f o" d="M22 58C22 48 33 44 46 45C60 46 70 44 77 37L85 26C89 21 98 21 102 26L116 33C120 36 119 42 114 43L101 45C96 54 92 63 84 69C74 75 38 77 28 73C23 71 22 64 22 58Z"/>'
    + '<path class="w" d="M36 73C48 69 68 70 80 66C83 65 85 63 87 61C85 66 83 69.500 80 71C70 75 46 76 36 73Z" opacity=".55"/>'
    + '<path class="f2 o" d="M86 29C80 28 75 31 74 35C80 38 86 35 88 32Z"/>'
    + '<path class="rb" d="M77 41C82 49 88 54 95 55"/><circle class="y o" cx="88" cy="55" r="4"/>'
    + `<circle class="ey" cx="101" cy="32" r="2.200"/><circle class="hi" cx="101.700" cy="31.300" r=".7"/><circle class="${red ? 'r' : 't2'} o" cx="116" cy="37" r="${red ? 5 : 3.400}"/>`;
};

/** 姜饼屋：170 × 150，地面在 y = 146 */
export const houseArt = () => {
  const dots = [[30, 74, 'r'], [45, 61, 'g'], [60, 48, 'y'], [85, 27, 'r'], [110, 48, 'y'], [125, 61, 'g'], [140, 74, 'r']];
  const win = (x) => `<path class="y o" d="M${x} 92h22v20h-22Z"/><path class="wl2" d="M${x + 11} 92v20M${x} 102h22"/><path class="w o" d="M${x - 3} 112h28v5h-28Z"/>`;
  return '<path class="br o" d="M116 18H134V56H116Z"/><path class="w o" d="M112 14C112 9 118 8 125 8C132 8 138 9 138 14C138 20 134 18 131 20C127 24 124 19 120 21C116 22 112 20 112 14Z"/>'
    + '<path class="gi o" d="M28 146V76L85 28L142 76V146Z"/><path class="gi2" d="M118 56L142 76V146H122C126 118 126 84 118 56Z"/>'
    + '<path class="w o" d="M85 14L160 78C165 83 160 92 153 89C149 95 143 90 141 86C136 90 131 84 130 79C124 82 120 75 119 70C113 72 109 65 107 60C101 60 97 52 95 49C91 52 79 52 75 49C73 52 69 60 63 60C61 65 57 72 51 70C50 75 46 82 40 79C39 84 34 90 29 86C27 90 21 95 17 89C10 92 5 83 10 78Z"/>'
    + '<path class="s" d="M85 40L95 49C91 52 79 52 75 49ZM141 86C143 90 149 95 153 89L136 74ZM29 86C27 90 21 95 17 89L34 74Z"/>'
    + dots.map(([x, y, c]) => `<circle class="${c} o" cx="${x}" cy="${y - 1}" r="4.200"/>`).join('')
    + '<path class="g o" d="M70 146V110A15 15 0 0 1 100 110V146Z"/><path class="g2" d="M92 98A15 15 0 0 1 100 110V146H92Z"/><circle class="r o" cx="85" cy="112" r="5"/><circle class="y o" cx="94" cy="126" r="2.200"/>'
    + win(38) + win(110)
    + '<circle class="y o" cx="85" cy="70" r="8"/><path class="wl2" d="M85 62V78M77 70H93"/>'
    + `<g transform="translate(-2 88) scale(.92)">${caneArt()}</g><g transform="translate(172 88) scale(-.92 .92)">${caneArt()}</g>`
    + '<path class="w o" d="M2 146C10 138 26 139 36 143C52 138 62 142 72 144H100C114 140 128 143 138 142C150 138 162 140 168 146C168 150 160 150 154 150H16C8 150 2 150 2 146Z"/>';
};

/**
 * 一条松枝挂饰：w 宽，从 x = 0 挂到 w，每 span 左右一个挂点、中间垂 drop。针叶两层绿，隔一段一颗球，挂点上一个红蝴蝶结。
 * from：开头空多少不挂
 */
export function garlandArt(w, { span = 144, drop = 7, from = 0 } = {}) {
  const n = Math.max(1, Math.round((w - from) / span)), len = (w - from) / n;
  let dark = '', lite = '', balls = '', bows = '', q = 7;
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const y = (x) => { const u = ((x - from) % len) / len; return 4 + 4 * drop * u * (1 - u); };
  for (let x = from; x < w; x += 2.6) {
    const c = y(x), k = Math.round((x - from) / 2.6);
    for (const s of [-1, 1]) {
      const a = 5 + r() * 3.4, b = 2.4 + r() * 2.6;
      (k % 2 ? (dark += `M${F(x)} ${F(c)}l${F(b)} ${F(s * a)}`) : (lite += `M${F(x)} ${F(c)}l${F(b)} ${F(s * a * 0.8)}`));
    }
  }
  const C = ['r', 'y', 'b', 'y', 'r', 'v'];
  for (let i = 0; i < n; i++) for (const [j, u] of [0.2, 0.4, 0.6, 0.8].entries()) { const x = from + len * (i + u), c = C[(i * 4 + j) % C.length], R = j % 2 ? 3.4 : 2.8; balls += `<circle class="${c} o" cx="${F(x)}" cy="${F(y(x) + 4.6)}" r="${R}"/><circle class="hi" cx="${F(x - 1)}" cy="${F(y(x) + 3.4)}" r=".9"/>`; }
  for (let i = 1; i < n; i++) bows += `<g transform="translate(${F(from + len * i - 13)} -1.500) scale(.65)">${bowArt()}</g>`;
  return `<path class="ng2" d="${dark}"/><path class="ng" d="${lite}"/>${balls}${bows}`;
}
