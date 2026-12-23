// 特效关着时星图和右栏的画法（样图 out/redesign-1217/seed.mjs）：白天白纸上墨色描边的彩色圆点，夜里（月岩）锐利的平圆点，
// 亮的星加一个很细的十字；黑洞一个圆加斜着的环，中子星一颗紫菱形，白矮星一个空心小圆。都是「数据 → SVG 字符串」的纯函数，
// 原点是星心（用的时候外面套 translate）。颜色走样式里的类（page.css 的 .pp-*、--sk-*），换深浅色只有形状要重画
const F = (n) => +Number(n).toFixed(2);

/** 主序星、巨星按光谱的颜色类（page.css 里白天、夜里各一套）：O、B 蓝，A、F 白，G 黄，K 橙，M 红 */
export const toneOf = (s) => `sk-${s.spectrName === 'A' ? 'F' : s.spectrName}`;

/** 星点多大（光年那几档）：巨星 9，主序星照光度 3.6–8（同样图）；夜里照游戏的光度 2.1 + 2.5√光度 */
export const dotR = (s, night) => (night ? 2.1 + 2.5 * Math.sqrt(s.dysonLumino ?? s.luminosity) : s.type === 1 ? 9 : Math.max(3.6, Math.min(8, 3.4 + s.luminosity * 2)));

/**
 * 一颗星（星图上）：tiny 是全部那档（主序星画成一样大的小点）；k 是放大倍数（母星 1.3）。
 * 白天：彩色圆点描墨边；夜里：先垫一圈纸色（盖住线），再一个平圆点，特别亮的加十字
 */
export function starSvg(s, { night = false, tiny = false, k = 1 } = {}) {
  if (s.type === 4) return night
    ? `<g transform="rotate(-18) scale(${k})"><circle class="pp-kn pp-st" r="6" stroke-width="1.2"/><ellipse class="pp-st" rx="13" ry="3.4" fill="none" stroke-width="1.2"/></g>`
    : `<g transform="rotate(-18) scale(${k})"><circle class="pp-ink" r="6"/><ellipse class="pp-st" rx="13" ry="3.6" fill="none" stroke-width="1.4"/></g>`;
  if (s.type === 3) return `<path class="pp-ns${night ? '' : ' pp-st'}" d="M0 ${-10 * k}L${3 * k} 0L0 ${10 * k}L${-3 * k} 0Z"${night ? '' : ' stroke-width="1"'}/>`;
  if (s.type === 2) return night ? `<circle class="pp-kn" r="${F(4.6 * k)}"/><circle class="sk-F" r="${F(2.4 * k)}"/>` : `<circle class="pp-kn pp-st" r="${F(4.5 * k)}" stroke-width="1.6"/>`;
  const tone = toneOf(s);
  if (tiny && s.type === 0) return night ? `<circle class="${tone}" r="2.4"/>` : `<circle class="${tone} pp-st" r="3.6" stroke-width="1.1"/>`;
  if (night) {
    const lum = s.dysonLumino ?? s.luminosity, r = dotR(s, true) * k, e = r + 8 * k;
    return `<circle class="pp-kn" r="${F(r + 2.4)}"/>${lum > 1.8 ? `<path class="pp-ray ${tone}" d="M${F(-e)} 0H${F(e)}M0 ${F(-e)}V${F(e)}" stroke-width=".8"/>` : ''}<circle class="${tone}" r="${F(r)}"/>`;
  }
  return `<circle class="${tone} pp-st" r="${F(dotR(s) * k)}" stroke-width="${k > 1 ? 1.8 : 1.5}"/>`;
}

/** 行星的颜色：主题的底色（同旧版贴纸图的底色，太暗的取花纹色）；白天、夜里各压一点 */
const PLANET = {
  1: ['#4ba6ea', '#86cf5e'], 2: ['#f2884a', '#ffc68e'], 3: ['#eabf62', '#fff1c8'], 4: ['#5ccfdc', '#cdf5f8'], 5: ['#6b9cf2', '#c8dcfd'],
  6: ['#f6ab4a', '#d9772c'], 7: ['#b79c8c', '#f7f8fc'], 8: ['#34a65b', '#3fcac2'], 9: ['#6d2d2a', '#ff8b2c'], 10: ['#daeffd', '#56ace8'],
  11: ['#dcc49c', '#b59c75'], 12: ['#c9824b', '#f0ca8e'], 13: ['#6a6068', '#ebdd3a'], 14: ['#df5a3e', '#4ea0e2'], 15: ['#a7db5d', '#77bf49'],
  16: ['#3a84e0', '#f6d77a'], 17: ['#3c3e4a', '#f6f2e7'], 18: ['#58b3ee', '#f79cc3'], 19: ['#d8a283', '#9b6a52'], 20: ['#f4e8ed', '#d8355a'],
  21: ['#e98ea7', '#ffd6e1'], 22: ['#ecc54d', '#86bd43'], 23: ['#4d3b53', '#ff9c3a'], 24: ['#a8bbf3', '#f7f9ff'], 25: ['#45b08e', '#a87ce2'],
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${hex(a).map((v, i) => Math.round(v * (1 - t) + hex(b)[i] * t).toString(16).padStart(2, '0')).join('')}`;
const lum = (h) => hex(h).map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
export function planetColor(theme, night = false) {
  const [b, f] = PLANET[theme] ?? ['#999999', '#999999'];
  const c = lum(b) < 0.06 ? f : b;
  return night ? mix(c, '#d2ccc7', 0.38) : mix(c, '#8c9aa6', 0.22);
}

/**
 * 一颗行星（平涂）：白天一个圆描墨边；夜里纸色圆、淡边，朝着恒星那半边亮（ang 是从行星看恒星的方向，度）
 */
export function bodySvg(p, r, { night = false, ang = 180 } = {}) {
  const c = planetColor(p.theme, night);
  if (!night) return `<circle r="${F(r)}" fill="${c}" class="pp-st" stroke-width="1.5"/>`;
  return `<circle r="${F(r)}" class="pp-kn pp-dimline"/><path d="M0 ${F(-r)}A${F(r)} ${F(r)} 0 0 1 0 ${F(r)}Z" fill="${c}" transform="rotate(${F(ang)})"/>`;
}

/** 恒星大圆（星系那档中间、右栏小图）：r 半径，白天描墨边 */
export function sunSvg(s, r, { night = false } = {}) {
  if (s.type === 4) return `<g transform="scale(${F(r / 13)})">${starSvg(s, { night })}</g>`;
  if (s.type === 3) return `<path class="pp-ns${night ? '' : ' pp-st'}" d="M0 ${F(-r)}L${F(r * 0.3)} 0L0 ${F(r)}L${F(-r * 0.3)} 0Z"/>`;
  const tone = s.type === 2 ? 'sk-F' : toneOf(s);
  return night ? `<circle class="${tone}" r="${F(r * 0.87)}"/>` : `<circle class="${tone} pp-st" r="${F(r)}" stroke-width="${r > 20 ? 2 : 1.5}"/>`;
}

/** 右栏表里特殊恒星那一格的小图（24×24，同样图的 mark） */
export function markSvg(key, night = false) {
  const x = 12, y = 12;
  let s;
  if (key === 'blackHole') s = `<g transform="translate(${x} ${y}) rotate(-18) scale(.62)">${night ? '<circle class="pp-kn pp-st" r="6" stroke-width="1.6"/>' : '<circle class="pp-ink" r="8"/>'}<ellipse class="pp-st" rx="17" ry="4.8" fill="none" stroke-width="2"/></g>`;
  else if (key === 'neutronStar') s = `<path class="pp-ns${night ? '' : ' pp-st'}" d="M${x} ${y - 9}L${x + 3} ${y}L${x} ${y + 9}L${x - 3} ${y}Z"/>`;
  else if (key === 'whiteDwarf') s = night ? `<circle class="sk-F" cx="${x}" cy="${y}" r="2.6"/>` : `<circle class="pp-kn pp-st" cx="${x}" cy="${y}" r="4.5" stroke-width="1.6"/>`;
  else if (key === 'blueGiant') s = night ? `<path class="pp-ray sk-B" d="M${x - 10} ${y}H${x + 10}M${x} ${y - 10}V${y + 10}" stroke-width=".8"/><circle class="sk-B" cx="${x}" cy="${y}" r="5"/>` : `<circle class="sk-O pp-st" cx="${x}" cy="${y}" r="9" stroke-width="1.5"/>`;
  else s = night ? `<circle class="sk-O" cx="${x}" cy="${y}" r="4.6"/>` : `<circle class="sk-O pp-st" cx="${x}" cy="${y}" r="7" stroke-width="1.5"/>`;
  return `<svg class="sd-mark" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${s}</svg>`;
}

/**
 * 右栏选中那颗星的小图（样图 5 右上）：一条点划线当轴，恒星在左，行星按轨道顺序往右排，每颗一段弧当轨道；
 * 巨星的卫星画在它外面一个小圈上。box 是整块（288 宽）里的坐标，轴在 y = Y。
 * 回 { svg, labels: [{ x, y, w, text, bold, up }], items: [{ x, y, list }] }：名字和图标用 HTML 摆（能省略、图标是图集）
 */
export function diagramOf(star, orbits, { night = false, x0 = 24, x1 = 264, Y = 104 } = {}) {
  const sx = x0 + 14, n = orbits.length;
  let svg = `<path class="pp-axis2" d="M${x0} ${Y}H${x1}"/>`;
  const labels = [], items = [];
  const step = n ? (x1 - sx - 34) / n : 0;
  orbits.forEach(({ p, moons }, i) => {
    const x = sx + step * (i + 1), R = Math.max(1, x - sx), a = Math.asin(Math.min(1, 46 / R));
    svg += `<path class="pp-orb2" d="M${F(sx + R * Math.cos(a))} ${F(Y - R * Math.sin(a))}A${F(R)} ${F(R)} 0 0 1 ${F(sx + R * Math.cos(a))} ${F(Y + R * Math.sin(a))}"/>`;
    const r = p.type === 5 ? 17 : 8;
    if (moons.length) svg += `<circle class="pp-orb2" cx="${F(x)}" cy="${Y}" r="${r + 15}" fill="none"/>`;
    svg += `<g transform="translate(${F(x)} ${Y})">${bodySvg(p, r, { night })}</g>`;
    labels.push({ x, y: Y + 68, w: step - 4, p, bold: !!p.birth }); // 名字在轴下 68（同样图），轨道的弧到轴下 46 为止，压不到字
    items.push({ x, y: Y + 73, w: step - 2, p });
    moons.forEach((m, j) => {
      const ang = (-45 - j * 90) * Math.PI / 180, d = r + 15, mx = x + Math.cos(ang) * d, my = Y + Math.sin(ang) * d;
      svg += `<g transform="translate(${F(mx)} ${F(my)})">${bodySvg(m, 7, { night, ang: Math.atan2(Y - my, sx - mx) * 180 / Math.PI + 90 })}</g>`;
      labels.push({ x: x + Math.cos(ang) * (d + 16), y: Y + Math.sin(ang) * (d + 16) + 4, w: 64, p: m, bold: !!m.birth, moon: true });
    });
  });
  svg += `<g transform="translate(${sx} ${Y})">${sunSvg(star, night ? 12 : 14, { night })}</g>`;
  return { svg, labels, items };
}
