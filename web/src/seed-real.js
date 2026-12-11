// 种子查找器星图上写实的星和行星（12/10，用户挑的「行星 B、恒星 A」）：WebGL2，一层画布叠在星图的 SVG 上面、名字下面。
// 恒星（A）：发光的核 + 带颜色的光晕，又大又亮的带十字光芒；1 光年中间那颗是有米粒组织、边缘变暗的圆盘，外面日冕和光芒。
//   白矮星是很小很亮的白点，中子星两道细喷流，黑洞是黑核 + 光子环 + 斜着看的吸积盘（左边亮一点）。
// 行星（B 柔和写实）：受光面朝着恒星、背光面留一点亮（认得出地形）；按地形画海陆云、气态条纹、荒漠、冰裂纹、熔岩裂缝（背光面也亮），
//   外面一圈大气边光；会自转（反向自转的倒着转，潮汐锁定的始终一面朝恒星，横躺的绕横轴转）。
// SVG 那套贴纸风照旧画着、只是藏起来（悬停提示、点选都不变）；特效关了、画不了 WebGL2、上下文丢了时不画，SVG 露出来。
// 珍奇卡片里八种珍奇的小图用游戏原版图标（seed-rare-icons.js），不在这里画。

const VS = `#version 300 es
in vec2 p;
out vec2 uv;
uniform vec2 ctr;   // 中心（设备像素，左上角起）
uniform float hsz;  // 方块半边长（设备像素）
uniform vec2 res;
uniform float ext;  // 方块半边是几个半径
void main() {
  uv = p * ext;
  vec2 px = ctr + p * hsz;
  gl_Position = vec4(px.x / res.x * 2.0 - 1.0, 1.0 - px.y / res.y * 2.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform int type;     // 0 行星、1 中间的恒星、2 星点
uniform int kind;     // 行星：0 类地、1 气态、2 荒漠岩石、3 冰、4 熔岩、5 黑石盐滩
uniform int special;  // 恒星：0 普通、1 白矮星、2 中子星、3 黑洞
uniform vec3 c0;
uniform vec3 c1;
uniform float seed;
uniform vec3 L;       // 光从哪来（行星；屏幕坐标、y 朝下）
uniform float rpx;    // 半径（设备像素，抗锯齿用）
uniform float ext;
uniform float alpha;
uniform float spin;   // 自转角
uniform float lay;    // 1：横躺（绕横轴转）
uniform float spikes; // 十字光芒多强
uniform float lum; // 星点的光晕、星核多大多亮（同一类里按光度，0.55~1.05）
uniform float tw;  // 星点闪烁：光晕、光芒乘它（0.9~1.1），星核不动（大小、亮度是按光度画的信息，不能跟着闪）
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int oct) {
  float s = 0.0, a = 0.5, t = 0.0;
  for (int i = 0; i < 5; i++) { if (i >= oct) break; s += a * n3(p); t += a; p = p * 2.03 + vec3(1.7, 9.2, 3.3); a *= 0.5; }
  return s / t;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void over(inout vec4 acc, vec3 c, float a) { a = clamp(a, 0.0, 1.0); acc = vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a)); }
float edgeFade(float r) { return smoothstep(ext, ext * 0.55, r); }

vec4 planet() {
  float r = length(uv);
  float aa = 1.6 / rpx;
  float disc = smoothstep(1.0 + aa, 1.0 - aa, r);
  vec3 n = vec3(uv, sqrt(max(0.0, 1.0 - r * r)));
  vec3 p = n;
  if (lay > 0.5) p = vec3(p.y, p.x, p.z);                       // 横躺：绕横轴转
  float c = cos(spin), s = sin(spin);
  p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);           // 自转
  vec3 q = p * 2.3 + seed;
  float h = fbm(q, 4);
  vec3 alb;
  float emit = 0.0;
  if (kind == 0) {
    float land = smoothstep(0.5, 0.53, h);
    vec3 water = mix(c0 * 0.45, c0 * 0.9, smoothstep(0.3, 0.5, h));
    vec3 ground = c1 * (0.75 + 0.5 * fbm(q * 3.0, 3));
    alb = mix(water, ground, land);
    alb = mix(alb, vec3(0.94), smoothstep(0.8, 0.9, abs(p.y) + 0.1 * (h - 0.5)));
    alb = mix(alb, vec3(1.0), smoothstep(0.55, 0.72, fbm(q * 1.5 + 20.0, 3)) * 0.5);
  } else if (kind == 1) {
    float w = fbm(vec3(q.x * 0.8, q.y * 3.0, q.z * 0.8), 4);
    float b = sin((p.y + 0.18 * (w - 0.5)) * 16.0 + seed);
    alb = mix(c0, c1, smoothstep(-0.4, 0.7, b)) * (0.85 + 0.3 * fbm(q * 2.0 + 5.0, 3));
  } else if (kind == 2) {
    alb = mix(c0, c1, smoothstep(0.35, 0.7, h)) * (0.8 + 0.4 * fbm(q * 5.0, 3));
  } else if (kind == 3) {
    alb = mix(c0, mix(c0, c1, 0.5), smoothstep(0.45, 0.7, h));
    alb = mix(alb, c1 * 0.8, (1.0 - smoothstep(0.0, 0.03, abs(fbm(q * 2.5, 4) - 0.5))) * 0.6);
  } else if (kind == 4) {
    alb = c0 * (0.55 + 0.5 * fbm(q * 3.0, 3));
    emit = 1.0 - smoothstep(0.0, 0.03, abs(h - 0.5));
  } else {
    alb = mix(c0, c1, smoothstep(0.55, 0.6, h));
  }
  vec3 Ln = normalize(L);
  float ndl = dot(n, Ln);
  float diff = clamp((ndl + 0.4) / 1.4, 0.0, 1.0);                // 背光面留一点亮（柔和写实）
  vec3 rgb = alb * (0.3 + 0.7 * diff);
  if (kind == 4) rgb += c1 * emit * 0.9;
  vec3 atmo = kind == 0 ? vec3(0.45, 0.7, 1.0) : kind == 3 ? vec3(0.8, 0.9, 1.0) : kind == 1 ? mix(c0, vec3(1.0), 0.3) : c0;
  rgb += atmo * pow(1.0 - n.z, 2.5) * clamp(ndl * 1.5 + 0.35, 0.0, 1.0) * 0.3;
  vec3 dir = r > 0.0 ? vec3(uv / r, 0.0) : vec3(0.0);
  float halo = smoothstep(1.15, 1.0, r) * (1.0 - disc) * clamp(dot(dir, Ln) + 0.3, 0.0, 1.0);
  float ha = (kind == 0 || kind == 3 || kind == 1) ? halo * 0.45 : halo * 0.15;
  return vec4(rgb * disc + atmo * ha, disc + ha * (1.0 - disc));
}

// 普通的星点（A）：核 + 光晕 + 亮的带十字光芒；白矮星核更小更白
vec4 point() {
  float r = length(uv);
  bool wd = special == 1;
  float core = exp(-r * r * (wd ? 3.0 : 1.6) / lum);
  float bloom = (wd ? 0.45 : 0.7) * lum / (1.0 + r * r * (wd ? 2.0 : 1.1) / (lum * lum)) * edgeFade(r) * tw;
  vec3 cc = mix(c0, vec3(1.0), wd ? 0.75 : 0.45);
  vec2 a = abs(uv);
  float sp = spikes * tw * tw * (exp(-a.y * 6.0) * exp(-a.x * 0.35) + exp(-a.x * 6.0) * exp(-a.y * 0.35)) * 0.6 * smoothstep(ext, ext * 0.6, r);
  vec3 col = cc * core + c0 * bloom + vec3(sp);
  float al = clamp(core + bloom * 0.8 + sp, 0.0, 1.0);
  return vec4(min(col, vec3(al)), al);
}

// 中间那颗（A）：自己发光的圆盘（正中最亮近白、往边上稍暗带星的颜色，米粒组织很淡）+ 日冕 + 光芒。
// 日冕从圆盘边接着往外淡，边上不比圆盘亮（原来圆盘偏灰、外面一圈更亮，看着像灯前盖了块磨砂片，用户 12/10「这个遮罩好奇怪」）
vec4 sunBody() {
  float r = length(uv);
  float aa = 1.6 / rpx;
  float disc = smoothstep(1.0 + aa, 1.0 - aa, r);
  float mu = sqrt(max(0.0, 1.0 - r * r));
  vec3 core = mix(c0, vec3(1.0), 0.6);
  vec3 limb = mix(c0, vec3(1.0), 0.3);
  vec3 surf = mix(limb, core, pow(mu, 0.6)) * (0.8 + 0.12 * mu) * (0.97 + 0.06 * fbm(vec3(uv * 7.0, seed), 4));
  float glow = r > 1.0 ? exp(-(r - 1.0) * 1.5) * 0.4 + 0.14 / (r * r) : 1.0;
  vec2 a = abs(uv);
  float rays = (exp(-a.y * 10.0) * exp(-a.x * 0.5) + exp(-a.x * 10.0) * exp(-a.y * 0.5)) * 0.32;
  vec2 d = abs(rot(0.7854) * uv);
  rays += (exp(-d.y * 14.0) * exp(-d.x * 1.0) + exp(-d.x * 14.0) * exp(-d.y * 1.0)) * 0.1;
  rays *= step(1.0, r) * spikes;
  float e = edgeFade(r);
  glow *= e;
  rays *= e;
  vec3 g = mix(c0, vec3(1.0), 0.2) * glow;
  vec3 col = surf * disc + (g + vec3(rays)) * (1.0 - disc);
  float al = clamp(disc + (glow + rays) * (1.0 - disc), 0.0, 1.0);
  return vec4(min(col, vec3(al)), al);
}

// 中子星：亮白的小核 + 紫蓝的光晕 + 两道细喷流
vec4 neutron() {
  float r = length(uv);
  vec2 ax = rot(0.5) * uv;
  float jet = exp(-abs(ax.x) * 12.0) * exp(-abs(ax.y) * 0.5) * smoothstep(0.2, 0.6, abs(ax.y)) * edgeFade(r);
  float core = exp(-r * r * 3.0);
  float bloom = 0.55 / (1.0 + r * r * 1.8) * edgeFade(r);
  vec3 col = vec3(0.9, 0.9, 1.0) * core + c0 * bloom + mix(c0, vec3(1.0), 0.3) * jet * 0.9;
  float al = clamp(core + bloom * 0.8 + jet * 0.8, 0.0, 1.0);
  return vec4(min(col, vec3(al)), al);
}

// 黑洞：橙色的光晕、后半个吸积盘、黑核、光子环、前半个吸积盘（斜着看压扁，左边亮一点）
vec4 blackHole() {
  float r = length(uv);
  vec4 acc = vec4(0.0);
  over(acc, vec3(1.0, 0.6, 0.3), 0.35 / (1.0 + r * r * 1.5) * edgeFade(r));
  vec2 dd = vec2(uv.x, uv.y / 0.32);
  float dr = length(dd);
  float disk = smoothstep(0.7, 0.95, dr) * smoothstep(2.2, 1.3, dr) * (0.75 - 0.35 * dd.x / max(dr, 1e-3));
  vec3 dc = mix(vec3(1.0, 0.5, 0.18), vec3(1.0, 0.92, 0.75), smoothstep(1.7, 0.95, dr));
  if (uv.y < 0.0) over(acc, dc, disk);
  float aa = 1.6 / rpx;
  over(acc, vec3(0.0), smoothstep(0.58 + aa, 0.58 - aa, r));
  over(acc, vec3(1.0, 0.85, 0.6), exp(-pow((r - 0.63) / 0.035, 2.0)));
  if (uv.y >= 0.0) over(acc, dc, disk);
  return acc;
}

void main() {
  vec4 c;
  if (type == 0) c = planet();
  else if (special == 3) c = blackHole();
  else if (special == 2) c = neutron();
  else if (type == 1 && special == 0) c = sunBody();
  else c = point();
  o = c * alpha;
}`;

// 行星的地形大类（按主题编号）：0 类地（有海、陆、云、大气）、1 气态、2 荒漠岩石、3 冰、4 熔岩、5 黑石盐滩
const THEME_KIND = { 1: 0, 8: 0, 15: 0, 16: 0, 18: 0, 22: 0, 25: 0, 2: 1, 3: 1, 4: 1, 5: 1, 21: 1, 6: 2, 11: 2, 12: 2, 14: 2, 19: 2, 23: 2, 7: 3, 10: 3, 20: 3, 24: 3, 9: 4, 13: 4, 17: 5 };
const SPECIAL = { whiteDwarf: 1, neutronStar: 2, blackHole: 3 };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/**
 * look：{ theme, base, feat }（主题编号、贴纸图里的底色和花纹色），换成着色器要的 { kind, c0, c1 }；
 * 类地的 c0 是水（更蓝的那个）、c1 是陆地
 */
export function planetLook({ theme, base, feat }) {
  const kind = THEME_KIND[theme] ?? 2;
  let [c0, c1] = [hex(base), hex(feat ?? base)];
  if (kind === 0 && c0[2] - c0[0] < c1[2] - c1[0]) [c0, c1] = [c1, c0];
  return { kind, c0, c1, seed: 3.7 * theme };
}

export function createReal(box, after) {
  const canvas = document.createElement('canvas');
  canvas.className = 'real';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: false });
  const none = { ok: false, on: false, setOn() {}, resize() {}, begin: () => false, star() {}, sun() {}, planet() {} };
  if (!gl) return none;
  const mk = (t, s) => {
    const x = gl.createShader(t);
    gl.shaderSource(x, s);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
    return x;
  };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, mk(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'p');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    console.warn('写实星球的着色器编不过，照旧画贴纸风', e);
    return none;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['ctr', 'hsz', 'res', 'ext', 'type', 'kind', 'special', 'c0', 'c1', 'seed', 'L', 'rpx', 'alpha', 'spin', 'lay', 'spikes', 'lum', 'tw'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  after.after(canvas);

  let dpr = 1;
  let target = [1, 1]; // 现在往哪画（画布或者离屏小图）的大小
  const api = { ok: true, on: true };
  function resize(w, h) {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  }
  /** 开始画一帧（清空）；不画（关了、丢了）时回 false */
  function begin() {
    if (!api.ok || !api.on) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    target = [canvas.width, canvas.height];
    gl.viewport(0, 0, target[0], target[1]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return true;
  }
  /** 画一块：x、y、r 是 CSS 像素（icon 时是小图的像素） */
  function quad(x, y, r, ext, u, scale = dpr) {
    gl.uniform2f(U.res, target[0], target[1]);
    gl.uniform2f(U.ctr, x * scale, y * scale);
    gl.uniform1f(U.hsz, r * ext * scale);
    gl.uniform1f(U.ext, ext);
    gl.uniform1f(U.rpx, r * scale);
    gl.uniform1i(U.type, u.type);
    gl.uniform1i(U.kind, u.kind ?? 0);
    gl.uniform1i(U.special, u.special ?? 0);
    gl.uniform3fv(U.c0, u.c0);
    gl.uniform3fv(U.c1, u.c1 ?? u.c0);
    gl.uniform1f(U.seed, u.seed ?? 1);
    gl.uniform3fv(U.L, u.L ?? [0, 0, 1]);
    gl.uniform1f(U.alpha, u.alpha ?? 1);
    gl.uniform1f(U.spin, u.spin ?? 0);
    gl.uniform1f(U.lay, u.lay ? 1 : 0);
    gl.uniform1f(U.spikes, u.spikes ?? 0);
    gl.uniform1f(U.lum, u.lum ?? 1);
    gl.uniform1f(U.tw, u.tw ?? 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const W = () => canvas.width / dpr;
  const H = () => canvas.height / dpr;
  /** 星区里的一颗星：r 是星点半径（CSS 像素），lum 是同一类里按光度的光晕倍数（0.55~1.05），亮的大的带光芒；tw 闪烁（光晕、光芒的倍数）；画面外的不画 */
  function star(x, y, r, kind, color, alpha = 1, lum = 1, tw = 1) {
    const ext = 7;
    const m = r * ext;
    if (x < -m || y < -m || x > W() + m || y > H() + m) return;
    const special = SPECIAL[kind] ?? 0;
    // 最大最亮的几颗（O、B、巨星）再收一点：光晕最多少三成，光芒都只有原来六成（用户 12/10「最亮的还是很亮，减少」）
    const big = smoothstep(4.5, 9.5, r);
    quad(x, y, special === 3 ? r * 1.25 : r, special === 3 ? 3 : ext, { type: 2, special, c0: hex(color), alpha, lum: lum * (1 - 0.3 * big), tw, spikes: special ? 0.4 : smoothstep(4.2, 6.5, r) * 0.6 });
  }
  /** 1 光年中间那颗：r 是圆盘半径 */
  function sun(x, y, r, kind, color) {
    const special = SPECIAL[kind] ?? 0;
    if (special) quad(x, y, r, special === 3 ? 3 : 4.5, { type: 1, special, c0: hex(color), spikes: 1 });
    else quad(x, y, r, 4.5, { type: 1, c0: hex(color), seed: 3, spikes: 1 });
  }
  /** 一颗行星：look 来自 planetLook；(lx, ly) 是恒星在哪（光从那来） */
  function planet(x, y, r, look, lx, ly, spin = 0, lay = false) {
    const m = r * 1.2;
    if (x < -m || y < -m || x > W() + m || y > H() + m) return;
    const d = Math.hypot(lx - x, ly - y) || 1;
    quad(x, y, r, 1.2, { type: 0, kind: look.kind, c0: look.c0, c1: look.c1, seed: look.seed, L: [(lx - x) / d, (ly - y) / d, 0.25], spin, lay });
  }

  /** 特效开关：关了画布藏起来，SVG 露出来 */
  function setOn(x) {
    api.on = !!x && api.ok;
    canvas.hidden = !api.on;
    box.classList.toggle('real-on', api.on);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    api.ok = false;
    setOn(false);
    api.onLost?.();
  });
  setOn(true);
  return Object.assign(api, { setOn, resize, begin, star, sun, planet });
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
