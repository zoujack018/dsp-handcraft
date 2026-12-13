// 种子查找器星图下面的星云（原型三版，12/10）：WebGL2。每个种子一片不一样的星云，外加小概率出现的稀有天体。
// 三版的做法：换种子时把整片星云「烘」进一张贴图（母星四周 ±RANGE 光年，世界坐标），之后每帧只是把贴图转一下、贴上去，
// 再在上面按屏幕像素画清楚的小星。整片绕母星转是刚体转动，形状不变，所以不用每帧重算噪声：
// 烘的时候可以用贵的画法（两层扭曲的分形噪声、梯度噪声、脊状噪声的亮丝），每帧几乎不花什么。
// 形状最早照 out/starfield 那张 SVG 星云团：四五团拉长的软椭圆云，散在母星 15~20 光年外（12 光年圈外面），中间留静（现在是 LAYOUTS 里的「团状」）；
// 每团是半透明的云絮（颜色在两个色之间变）、外圈淡光晕、几道亮丝、中间暗尘，云里一撮清楚的新生小星。
// 稀有天体（每个种子按概率掷，最多两个，放在云和云之间的空当）：旋涡星系、行星状星云、超新星遗迹、暗星云、球状星团。
// 不画黑洞、中子星、白矮星这些游戏里真有的恒星，免得玩家当成游戏数据。
// 团数、位置、大小、转角、配色、稀有天体都由种子定（同一个种子永远一样）。
// 俯视：各层跟同一个视野，远处挪得少、近处挪得多；进 1 光年时淡到 0.35。整片绕母星转，约 26 分钟一圈。
// 拉远到全宇宙那样时，没云的地方压成接近黑的深空。云怎么分布每个种子抽一种（LAYOUTS：团状、稀疏）。母星附近另有一层很淡的云絮。
// 一秒画 12 帧；页面在后台、星图滚出屏幕、特效关了时停；减少动效时不转、星不闪。
// 烘贴图分几帧做（每帧一条，每条约 6 毫秒，按上一条量的耗时定条宽，免得卡）；第二条量出来整张要超过 SLOW_BAKE 毫秒（或者烘着烘着已经超过）就不烘了，算太慢。
// 用不了 WebGL2、着色器编不过、上下文丢了、或者太慢（每帧超过 SLOW 毫秒、编译超过 SLOW_COMPILE、烘超过 SLOW_BAKE），
// 就不画（ok 为 false 或 slow 为 true），页面照旧是原来的背景；特效开关跟着显示关。

const VERT = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`;

// 烘贴图：pass 0 是星云的颜色（预乘透明度），pass 1 是小星的疏密（r 云里新生的小星，g 球状星团和星系核的密星，b 暗星云挡掉多少，a 薄尘）
// 云边一点薄尘留在疏密图的空通道里。拖动时能和云错开，不用逐帧算噪声。
const BAKE = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 size;       // 这张贴图的像素
uniform float range;     // 贴图盖住母星四周 ±range 光年
uniform int pass;
uniform vec2 seedOff;
uniform vec4 shape[8];   // 每块：中心 x、y（光年）、长半径、短半径
uniform vec4 look[8];    // 每块：转角、主色是调色板第几个、浓淡、（空）
uniform int nBlobs;
uniform vec3 pal[3];
uniform float calm;      // 母星周围留静的半径（光年）
uniform vec4 rare[2];    // 稀有天体：中心 x、y、大小（光年）、转角
uniform vec4 rareB[2];   // 稀有天体：压扁、（空）
uniform int rareKind[2]; // 0 没有、1 旋涡星系、2 行星状星云、3 超新星遗迹、4 暗星云、5 球状星团
${NOISE}
vec2 grad(vec2 i) { return vec2(hash(i), hash(i + 19.19)) * 2.0 - 1.0; }
// 梯度噪声（同 SVG 的 feTurbulence，没有值噪声那种方格印子），约 -0.7~0.7
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad(i), f), b = dot(grad(i + vec2(1, 0)), f - vec2(1, 0));
  float c = dot(grad(i + vec2(0, 1)), f - vec2(0, 1)), d = dot(grad(i + vec2(1, 1)), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
// 分形噪声，约 0.2~0.8，中间 0.5
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * gnoise(p); p = R * p * 2.03 + 11.3; a *= 0.5; }
  return 0.5 + 1.1 * s;
}
// 脊状噪声：细亮丝（发射星云边上的丝、超新星遗迹的纤维）
float ridged(vec2 p) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(gnoise(p) * 1.5);
    n *= n * w;
    w = clamp(n * 1.5, 0.0, 1.0);
    s += a * n;
    p = R * p * 2.07 + 5.7;
    a *= 0.5;
  }
  return s;
}
// 预乘透明度的「盖上去」
void over(inout vec4 acc, vec3 c, float a) { a = clamp(a, 0.0, 1.0); acc = vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a)); }
void add(inout vec4 acc, vec3 c, float a) { acc.rgb += c * a; acc.a = clamp(acc.a + a * 0.6, 0.0, 1.0); }

// 一团星云：一层扭曲（Inigo Quilez 的 domain warping，扭得轻，蓬松不像大理石纹）出云絮，颜色在主色和下一个色之间按扭曲场变
void cloud(inout vec4 acc, vec2 w, int i) {
  vec4 sh = shape[i], lk = look[i];
  vec2 d = rot(-lk.x) * (w - sh.xy);
  vec2 e = d / sh.zw;
  float r2 = dot(e, e);
  if (r2 > 4.5) return;
  int ci = int(lk.y);
  vec3 cA = pal[ci], cB = pal[(ci + 1) % 3];
  over(acc, cA, exp(-r2 * 0.75) * 0.26 * smoothstep(4.5, 3.0, r2));   // 外圈淡光晕（同 SVG 的径向渐变）
  if (r2 > 3.2) return;
  vec2 q = d * 0.15 + seedOff + float(i) * 7.31;
  vec2 qa = vec2(fbm(q), fbm(q + vec2(5.2, 1.3)));
  float n = fbm(q + 1.4 * qa);
  float rw = r2 * (1.0 + 1.6 * (qa.y - 0.5));          // 边被噪声推进拉出，不是规整的椭圆
  float mask = exp(-rw * 1.4);
  float gas = clamp(2.2 * n - 0.8, 0.0, 1.0) * mask;    // 软切的云絮（同 SVG：2.1n-0.78）
  vec3 col = mix(cA, cB, smoothstep(0.38, 0.68, qa.x) * 0.6);
  col = mix(col, vec3(1.0), 0.3 + smoothstep(0.45, 0.95, gas) * 0.4);   // 浓的地方发白
  over(acc, col, gas * lk.z);
  if (mask > 0.03) {
    float fil = ridged(q * 1.7 + qa * 1.2 + 3.0);        // 亮丝
    add(acc, mix(cA, vec3(1.0), 0.35), pow(fil, 4.0) * mask * 0.3 * lk.z);
  }
  vec2 ed = d / (sh.zw * vec2(0.62, 0.42));             // 暗尘：只在中间一圈，深蓝把云和底下都压暗
  float km = exp(-dot(ed, ed) * 1.3);
  if (km > 0.03) {
    float du = smoothstep(0.52, 0.72, fbm(q * 1.9 + 1.2 * qa + 31.0)) * km;
    over(acc, vec3(0.07, 0.07, 0.22), du * 0.65);
  }
}

// 旋涡星系：正对着看（压扁一点像略斜），亮核 + 两条对数螺线臂 + 臂上粉蓝亮团 + 暗尘
void galaxy(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  vec2 d = rot(-g.w) * (w - g.xy);
  d.y /= gb.x;
  float r = length(d) / g.z;
  if (r > 2.2) return;
  float th = atan(d.y, d.x);
  float ph = th - log(r + 0.05) * 1.9;                  // 对数螺线
  float arm = pow(0.5 + 0.5 * cos(2.0 * ph), 3.0);
  float disk = exp(-r * 1.7) * smoothstep(2.2, 1.4, r);
  vec2 p = d / g.z;
  float cl = fbm(p * 4.0 + seedOff + 50.0);
  float bulge = exp(-r * r * 60.0);
  over(acc, vec3(0.74, 0.74, 1.0), disk * 0.18);        // 盘的淡光
  vec3 armC = mix(vec3(0.8, 0.88, 1.0), vec3(1.0, 0.62, 0.86), smoothstep(0.6, 0.7, cl));
  over(acc, armC, disk * arm * (0.55 + 0.7 * smoothstep(0.4, 0.68, cl)) * smoothstep(0.08, 0.25, r));
  float lane = pow(0.5 + 0.5 * cos(2.0 * ph - 0.8), 8.0) * smoothstep(0.15, 0.4, r) * disk;
  over(acc, vec3(0.08, 0.07, 0.2), lane * 0.5);         // 臂内侧的暗尘带
  over(acc, vec3(1.0, 0.94, 0.82), bulge + exp(-r * r * 9.0) * 0.4);
}

// 行星状星云：一圈发光的壳（里青外红），里面淡淡一层，外面一圈更淡的晕
void planetary(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  vec2 d = rot(-g.w) * (w - g.xy);
  d.y /= gb.x;
  float r = length(d) / g.z;
  if (r > 2.2) return;
  vec2 dir = d / max(length(d), 1e-4);
  float lumpy = fbm(dir * 2.2 + seedOff + 70.0) + 0.25 * fbm(d / g.z * 4.0 + 13.0);
  float shell = exp(-pow((r - 1.0) / 0.24, 2.0)) * (0.3 + 1.4 * (lumpy - 0.4));
  over(acc, vec3(0.62, 0.55, 1.0), exp(-pow((r - 1.45) / 0.35, 2.0)) * 0.12);
  over(acc, vec3(0.55, 0.9, 0.9), exp(-r * r * 1.3) * 0.3);
  vec3 sc = mix(vec3(0.62, 0.95, 0.92), vec3(1.0, 0.56, 0.7), smoothstep(0.85, 1.15, r));
  over(acc, sc, shell * 0.75);
}

// 超新星遗迹：一圈断断续续的细纤维（红、青混着），中间很淡
void remnant(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  vec2 d = w - g.xy;
  float r = length(d) / g.z;
  if (r > 1.5) return;
  vec2 dir = d / max(length(d), 1e-4);
  float rr = r + 0.16 * (fbm(dir * 1.4 + seedOff + 90.0) - 0.5) + 0.05 * (fbm(d / g.z * 5.0) - 0.5);
  float band = exp(-pow((rr - 1.0) / 0.06, 2.0)) + 0.6 * exp(-pow((rr - 0.88) / 0.045, 2.0)) + 0.35 * exp(-pow((rr - 0.76) / 0.04, 2.0));
  float fil = 0.1 + 1.4 * pow(ridged(d / g.z * 3.0 + seedOff + 7.0), 2.6);
  float arcs = smoothstep(0.36, 0.54, fbm(dir * 1.2 + seedOff + 3.0));
  vec3 c = mix(vec3(0.5, 0.88, 1.0), vec3(1.0, 0.5, 0.56), smoothstep(0.92, 1.04, rr));   // 里青外红（同面纱星云）
  over(acc, mix(c, vec3(0.7, 0.7, 1.0), 0.5), exp(-r * r * 1.6) * 0.08);
  add(acc, c, band * fil * arcs * 0.9);
}

// 暗星云：一块挡光的深色云（边上被附近的星照出一圈淡蓝）
void darkcloud(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  vec2 d = rot(-g.w) * (w - g.xy);
  vec2 e = d / (g.z * vec2(1.0, gb.x));
  float r2 = dot(e, e);
  if (r2 > 6.0) return;
  float n = fbm(d / g.z * 1.4 + seedOff + 40.0);
  float body = n * exp(-r2 * 0.8);
  float dark = smoothstep(0.3, 0.46, body);
  float rim = smoothstep(0.2, 0.3, body) * (1.0 - dark);
  over(acc, vec3(0.72, 0.8, 1.0), exp(-r2 * 0.5) * 0.10 + rim * 0.18);
  over(acc, vec3(0.03, 0.03, 0.1), dark * 0.82);
}

// 球状星团：一团暖白的密星（星在每帧那边画），这里只有一点暖光
void globular(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  float r = length(w - g.xy) / g.z;
  if (r > 3.0) return;
  over(acc, vec3(1.0, 0.9, 0.72), 0.5 / pow(1.0 + r * r * 16.0, 1.3));
}

void main() {
  vec2 w = (gl_FragCoord.xy / size * 2.0 - 1.0) * range;
  // 母星周围留静：边按噪声起伏（约 5~10 光年），不是正圆（全宇宙那样四周压黑时，正圆的边很显眼）
  float cr = calm * (0.55 + 0.9 * (fbm(w / 9.0 + seedOff + 20.0) - 0.2));
  float fade = smoothstep(range, range - 5.0, length(w)) * smoothstep(cr * 0.5, cr, length(w));
  if (pass == 1) {
    float cs = 0.0, ds = 0.0, ob = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= nBlobs) break;
      vec2 d = rot(-look[i].x) * (w - shape[i].xy);
      vec2 e = d / shape[i].zw;
      cs += exp(-dot(e, e) * 2.2) * look[i].z;
    }
    for (int k = 0; k < 2; k++) {
      float r = length(w - rare[k].xy) / rare[k].z;
      if (rareKind[k] == 5) ds += 1.0 / pow(1.0 + r * r * 6.0, 1.5);
      if (rareKind[k] == 1) ds += exp(-r * 2.6) * 0.55;
      if (rareKind[k] == 4) ob = max(ob, smoothstep(1.1, 0.45, r));  // 暗星云挡住后面的星
    }
    float veil = smoothstep(0.44, 0.78, fbm(w * 0.48 + seedOff)) * min(1.0, cs * 2.0) * fade;
    o = vec4(clamp(cs, 0.0, 1.0) * fade * (1.0 - ob), clamp(ds, 0.0, 1.0) * fade, ob, veil);
    return;
  }
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 2; k++) if (rareKind[k] == 4) darkcloud(acc, w, rare[k], rareB[k]);
  for (int i = 0; i < 8; i++) {
    if (i >= nBlobs) break;
    cloud(acc, w, i);
  }
  for (int k = 0; k < 2; k++) {
    int t = rareKind[k];
    if (t == 1) galaxy(acc, w, rare[k], rareB[k]);
    else if (t == 2) planetary(acc, w, rare[k], rareB[k]);
    else if (t == 3) remnant(acc, w, rare[k], rareB[k]);
    else if (t == 5) globular(acc, w, rare[k], rareB[k]);
  }
  o = clamp(acc, 0.0, 1.0) * fade;
  // 母星附近一层很淡的云絮（用户 12/10「让淡淡的云进到近处」，母星周围不再空着、全宇宙那档也不会压成一块黑）：
  // 15 光年以内，7 光年以内最浓，不受留静影响；最浓也只有 0.16，近处的星和名字照样看得清
  float rh = length(w);
  if (rh < 15.0) {
    vec2 q = w * 0.16 + seedOff + 60.0;
    vec2 qa = vec2(fbm(q), fbm(q + vec2(3.1, 7.7)));
    float g = clamp(2.0 * fbm(q + 1.2 * qa) - 0.85, 0.0, 1.0) * smoothstep(15.0, 7.0, rh);
    vec3 vc = mix(mix(pal[0], pal[1], smoothstep(0.35, 0.65, qa.x) * 0.6), vec3(1.0), 0.25);
    float va = g * 0.16;
    o = vec4(vc * va + o.rgb * (1.0 - va), va + o.a * (1.0 - va));
  }
}`;

// 绕母星转多快（弧度/秒）：0.004 约 26 分钟一圈，云的外沿一秒挪三个像素左右（最早 0.012 用户嫌快，调到 0.003；12/10 用户「背景转得可以稍微快一点点」）
const SPIN = 0.004;

// 各层跟着拖动走多少（恒星是 1）：远的几乎不动，最近的失焦光点比恒星还快。用户 12/12 在两版里挑了差得更开的这版
export const SKY = { faint: 0.01, glint: 0.09, cloud: 0.22, veil: 0.40, mid: 0.62, front: 1.40 };

// 每帧：把烘好的贴图转一下贴上，再按屏幕像素画清楚的小星（远处一层满天的暗星、云里新生的星、球状星团的密星）
// 最近的光点故意散焦，没有能和恒星混淆的亮核。边缘在格内淡尽，拉远时按面积稀释，避免铺满画布。
const DRAW = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 res;        // 画布像素
uniform vec4 faint, cloud, veil, mid, front; // 各层视野：平移（画布像素）、每光年像素、点大小
uniform float scatter;
uniform vec2 seedOff;
uniform float time;      // 秒
uniform float range;
uniform float strength;  // 整体浓淡
uniform float dpr;
uniform float far;       // 拉远到全宇宙那样是 1，12 光年以内是 0
uniform sampler2D neb;
uniform sampler2D aux;
${NOISE}
// 值噪声（两层），0~1：全宇宙那样拉远时一块块压黑的深空用
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float patches(vec2 p) { return 0.65 * vnoise(p) + 0.35 * vnoise(p * 2.3 + 7.1); }
// 一层小星：按世界坐标分格子，每格最多一颗。新生小星和星系核的密星位置跟着星云走，大小按屏幕像素算。
float starLayer(vec2 p, float dens, float prob, float ppl, float rpx, float lo, float hi, float tw) {
  vec2 g = p * dens, c = floor(g), f = fract(g);
  float h = hash(c + 3.7);
  if (h >= prob) return 0.0;
  vec2 at = vec2(hash(c + 1.3), hash(c + 7.9)) * 0.8 + 0.1;
  float dpx = length(f - at) / dens * ppl;
  if (dpx > 1.4 * rpx + 0.9) return 0.0;                // 星点外不用算闪烁
  float r = rpx * (0.6 + 0.8 * hash(c + 2.2));
  float b = mix(lo, hi, hash(c + 9.1));
  b *= 1.0 - tw + tw * (0.5 + 0.5 * sin(time * (0.8 + 1.6 * hash(c + 4.4)) + 6.2832 * hash(c + 5.5)));
  float cell = ppl / dens;                                // 缩得太小、格子挤成一两个像素时淡掉，免得糊成一片
  return b * smoothstep(2.5, 6.0, cell) * clamp(1.0 - (dpx - r) / 0.9, 0.0, 1.0);
}
float softLight(vec2 p) {
  vec2 g = p / 6.5, cell = floor(g);
  float h = hash(cell + 3.2);
  if (h >= scatter) return 0.0;
  vec2 at = 0.16 + 0.68 * vec2(hash(cell + 1.9), hash(cell + 6.7));
  vec2 d = fract(g) - at;
  float r = min(0.15, front.w * (1.6 + 1.6 * hash(cell + 8.4)) / front.z);
  float a = max(0.0, 1.0 - dot(d, d) / (r * r));
  return a * a * a * (0.07 + 0.065 * h) * (1.0 - smoothstep(0.65 * scatter, scatter, h));
}
void main() {
  vec2 px = gl_FragCoord.xy - res * 0.5;
  mat2 spin = rot(time * ${SPIN});
  vec2 wr = spin * ((px + cloud.xy) / cloud.z);
  vec2 uv = wr / (2.0 * range) + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec4 tn = texture(neb, uv) * inside;
  vec4 c = tn * strength;
  // 拉远到全宇宙那样时，没云的地方有一大块一大块压成接近黑的深空（用户 12/10「全部预览的情况下，增加一些黑色的空间占比」）：
  // 黑块的形状是跟着星云转的低频噪声（约 15 光年一块），云越淡压得越多，云浓的地方不动；不是整片压黑，母星周围那圈留静的地方也不会成个黑圆
  // 母星 8 光年以内不压（那里是一层淡云，用户 12/10 不要母星周围一块黑），到 16 光年压满
  if (far > 0.0) {
    float voidA = far * 0.6 * (1.0 - smoothstep(0.02, 0.32, tn.a)) * smoothstep(0.4, 0.62, patches(wr / 15.0 + 3.3)) * smoothstep(8.0, 16.0, length(wr));
    c = vec4(c.rgb + vec3(0.012, 0.016, 0.045) * voidA * (1.0 - c.a), c.a + voidA * (1.0 - c.a));
  }
  vec3 sd = texture(aux, uv).rgb * inside;
  float ppl = cloud.z;
  vec2 distant = spin * ((px + faint.xy) / faint.z) + seedOff;
  vec2 field = spin * ((px + mid.xy) / mid.z) - seedOff;
  float st = starLayer(distant, 1.5, 0.42, faint.z, 0.46 * faint.w, 0.09, 0.34, 0.0) * (1.0 - sd.b); // 暗星云后面的看不见
  st += starLayer(field, 0.7, 0.3, mid.z, 0.70 * mid.w, 0.3, 0.75, 0.35);
  vec2 dust = spin * ((px + veil.xy) / veil.z);
  st += 0.065 * texture(aux, dust / (2.0 * range) + 0.5).a;
  if (scatter > 0.0) st += softLight(spin * ((px + front.xy) / front.z) + seedOff);
  if (sd.r > 0.02) st += starLayer(wr, 3.2, sd.r * 0.7, ppl, 0.55 * dpr, 0.3, 0.95, 0.3);     // 云里新生的小星
  if (sd.g > 0.02) st += starLayer(wr + 17.0, 9.0, sd.g * 0.85, ppl, 0.5 * dpr, 0.25, 0.9, 0.15); // 球状星团、星系核的密星
  st = clamp(st, 0.0, 1.0) * strength;
  vec3 sc = vec3(0.92, 0.95, 1.0);
  o = vec4(sc * st + c.rgb * (1.0 - st), st + c.a * (1.0 - st));
}`;

function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// 调好的几套配色（都和满天星紫搭）：紫粉青、青蓝紫、粉金紫、蓝青白、品红紫蓝、金青紫
const PALETTES = [
  ['#c48bff', '#ff8fd2', '#6fd6ff'],
  ['#6fd6ff', '#9aa6ff', '#c48bff'],
  ['#ff8fd2', '#ffd29a', '#c48bff'],
  ['#9ab8ff', '#7de3d6', '#e2dcff'],
  ['#e07bff', '#9d8cff', '#7fb0ff'],
  ['#ffcf8a', '#6fd6ff', '#c48bff'],
].map((p) => p.map(hex));
// 星云怎么分布（用户 12/10「希望出现更多 layout，不只有团状分布的星云」）：每个种子抽一种。试过长带、弧、细丝，用户看了只留稀疏和原来的团状
export const LAYOUTS = [
  { kind: 'clumps', name: '团状', p: 0.5 }, // 原来那样：四五团软椭圆绕母星错开，离母星 15~20 光年
  { kind: 'sparse', name: '稀疏', p: 0.5 }, // 两三小团，大片空着
];
const pickLayout = (x) => {
  for (const l of LAYOUTS) if ((x -= l.p) < 0) return l.kind;
  return LAYOUTS[0].kind;
};
/** 按分布摆云：往 shape、look 里放每块（中心 x、y、长半径、短半径；转角、主色、浓淡、空），最多 8 块 */
function lay(kind, r, a0, c0, shape, look) {
  const put = (x, y, rx, ry, ang, ci, dens) => {
    shape.push(x, y, rx, ry);
    look.push(ang, ci % 3, dens, 0);
  };
  if (kind === 'sparse') {
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.9;
      const d = 15 + r() * 9;
      const rx = 5 + r() * 3;
      put(Math.cos(a) * d, Math.sin(a) * d, rx, rx * (0.5 + r() * 0.25), r() * Math.PI, c0 + i, 0.6 + r() * 0.25);
    }
  } else {
    const n = 4 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.7;
      const d = 15 + r() * 5;
      const rx = 9 + r() * 5;
      put(Math.cos(a) * d, Math.sin(a) * d, rx, rx * (0.45 + r() * 0.25), r() * Math.PI, c0 + i, 0.68 + r() * 0.25);
    }
  }
}
/** 不用显卡也能知道一个种子抽到哪种分布（找演示用的种子） */
export function layoutOf(seed) {
  const r = rng(Number(seed) * 2654435761);
  r(), r(), r();
  return pickLayout(r());
}
// 稀有天体：种类、每个种子出现的概率、大小（光年）。一个种子最多两个
export const RARE = [
  { kind: 1, name: '旋涡星系', p: 0.12, size: [2.6, 3.8] },
  { kind: 2, name: '行星状星云', p: 0.1, size: [1.4, 2.1] },
  { kind: 3, name: '超新星遗迹', p: 0.08, size: [2.8, 4.0] },
  { kind: 4, name: '暗星云', p: 0.12, size: [3.5, 5.0] },
  { kind: 5, name: '球状星团', p: 0.12, size: [1.8, 2.6] },
];
const RANGE = 36; // 贴图盖住母星四周 ±36 光年
const SLOW = 12; // 开头量的每帧毫秒（等显卡画完）超过这个就自动关
const SLOW_COMPILE = 1500; // 着色器编译超过这么多毫秒也关
const SLOW_BAKE = 1500; // 换种子烘贴图，整张估出来超过这么多毫秒也关

export function createNebula(box) {
  const canvas = document.createElement('canvas');
  canvas.className = 'nebula';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, preserveDrawingBuffer: false });
  const none = { ok: false, setSeed() {}, setView() {}, resize() {}, setOn() {}, frameAt() {}, bench: () => null, afterBake() {} };
  if (!gl) return none;
  const t0c = performance.now();
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const link = (frag) => {
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag));
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  let bakeProg, drawProg;
  try {
    bakeProg = link(BAKE);
    drawProg = link(DRAW);
  } catch (e) {
    console.warn('星云着色器编不过，不画星云', e);
    return none;
  }
  const compileMs = performance.now() - t0c;
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const uni = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const UB = uni(bakeProg, ['size', 'range', 'pass', 'seedOff', 'shape', 'look', 'nBlobs', 'pal', 'calm', 'rare', 'rareB', 'rareKind']);
  const UD = uni(drawProg, ['res', 'faint', 'cloud', 'veil', 'mid', 'front', 'scatter', 'seedOff', 'time', 'range', 'strength', 'dpr', 'far', 'neb', 'aux']);
  const tex = (n) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, n, n);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, fb, n };
  };
  const AUX_N = 512;
  const aux = tex(AUX_N);
  let neb = null; // 大小等第一次知道画布多大再定
  box.prepend(canvas);

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 640px)');
  let W = 1, H = 1, dpr = 1;
  let v = { cx: 0, cy: 0, k: 1, kRef: 1, sys: false };
  let t0 = performance.now();
  let raf = 0;
  let lastDraw = 0;
  let onScreen = true;
  let lost = false;
  let on = true; // 特效开着
  let fixed = null; // 演示用：钉在某个时刻
  let params = null; // 这个种子的星云参数（烘之前先算好）
  let bake = null; // 正在烘：{ row, rows, ms, est }
  let baked = false;
  let fadeUntil = 0;
  let waiters = [];
  // mayAbort：没手动打开过特效时为 true，烘得太慢就放弃（页面那边自动关）；手动打开过就照样烘完
  const api = { ok: true, slow: compileMs > SLOW_COMPILE, compileMs, bakeMs: null, rare: [], mayAbort: true };

  function resize(w, h) {
    W = w;
    H = h;
    if (W <= 1 || H <= 1) return; // 手机还在种子页。等预览展开再烘，别拿 1×1 的画布测快慢
    // 手机只给背景降分辨率，恒星、行星和字还是原来的清晰度。尺寸没变不清画布，换种子能留着上一帧淡出。
    dpr = Math.min(phone.matches ? 1.5 : 2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(W * dpr));
    const height = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    // 贴图边长：大屏 2048（约 28 像素一光年，星云本来就是糊的），小屏 1024
    const n = W * dpr >= 1200 ? 2048 : 1024;
    if (!neb || neb.n !== n) {
      if (neb) gl.deleteTexture(neb.t), gl.deleteFramebuffer(neb.fb);
      neb = tex(n);
      startBake();
    } else if (!baked && !bake) startBake();
    lastDraw = -Infinity;
    request();
  }
  /** 换种子：按种子抽一种分布（LAYOUTS），摆好几块云；稀有天体按概率掷（opts.rare 可以指定，演示用；opts.layout 也可以指定） */
  function setSeed(seed, opts = {}) {
    const r = rng(Number(seed) * 2654435761);
    const pal = PALETTES[Math.floor(r() * PALETTES.length)];
    const shape = [];
    const look = [];
    const a0 = r() * Math.PI * 2;
    const c0 = Math.floor(r() * 3);
    const layout = opts.layout ?? pickLayout(r());
    lay(layout, r, a0, c0, shape, look);
    const n = shape.length / 4;
    api.layout = layout;
    while (shape.length < 32) shape.push(0, 0, 1, 1), look.push(0, 0, 0, 0);
    const seedOff = [r() * 100, r() * 100];
    t0 = performance.now() - r() * 1000 * 120; // 每个种子转的起点也不一样
    // 稀有天体用另一串随机数，掷不掷都不影响云的样子
    const rr = rng(Number(seed) * 2246822519 + 77);
    let kinds = opts.rare;
    if (!kinds) {
      kinds = [];
      const order = RARE.map((x) => [rr(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      for (const x of order) if (kinds.length < 2 && rr() < x.p) kinds.push(x.kind);
    }
    const gaps = [...Array(n).keys()].map((k) => [rr(), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const rare = [];
    const rareB = [];
    const rareKind = [0, 0];
    kinds.slice(0, 2).forEach((kind, j) => {
      const def = RARE.find((x) => x.kind === kind);
      const a = a0 + ((gaps[j] + 0.5) / n) * Math.PI * 2 + (rr() - 0.5) * 0.25;
      const d = 15 + rr() * 6;
      const [x, y] = j === 0 && opts.at ? opts.at : [Math.cos(a) * d, Math.sin(a) * d];
      rare.push(x, y, def.size[0] + rr() * (def.size[1] - def.size[0]), rr() * Math.PI);
      rareB.push(kind === 1 ? 0.7 + rr() * 0.3 : kind === 2 ? 0.8 + rr() * 0.2 : 0.55 + rr() * 0.25, 0, 0, 0);
      rareKind[j] = kind;
    });
    while (rare.length < 8) rare.push(0, 0, 1, 0), rareB.push(1, 0, 0, 0);
    api.rare = kinds.slice(0, 2).map((k) => RARE.find((x) => x.kind === k).name);
    params = { pal: pal.flat(), seedOff, shape, look, n, rare, rareB, rareKind };
    if (baked && on && !still.matches) {
      canvas.style.transition = 'opacity 120ms ease-out';
      fadeUntil = performance.now() + 120;
    }
    startBake();
  }
  function startBake() {
    baked = false;
    bake = null;
    if (!params || !neb || lost || !on || W <= 1 || H <= 1) return;
    canvas.classList.add('baking');
    bake = { row: 0, rows: 64, ms: 0, step: 0 };
    request();
  }
  function bakeUniforms(n) {
    gl.useProgram(bakeProg);
    gl.uniform2f(UB.size, n, n);
    gl.uniform1f(UB.range, RANGE);
    gl.uniform2f(UB.seedOff, ...params.seedOff);
    gl.uniform4fv(UB.shape, params.shape);
    gl.uniform4fv(UB.look, params.look);
    gl.uniform1i(UB.nBlobs, params.n);
    gl.uniform3fv(UB.pal, params.pal);
    gl.uniform1f(UB.calm, 9);
    gl.uniform4fv(UB.rare, params.rare);
    gl.uniform4fv(UB.rareB, params.rareB);
    gl.uniform1iv(UB.rareKind, params.rareKind);
  }
  const px1 = new Uint8Array(4);
  /** 烘一条（一帧做一条）；第一条量耗时，定后面每条多宽（每条约 6 毫秒），估整张太久就不烘了 */
  function bakeStep() {
    const n = neb.n;
    if (bake.row === 0) {
      bakeUniforms(AUX_N);
      gl.bindFramebuffer(gl.FRAMEBUFFER, aux.fb);
      gl.viewport(0, 0, AUX_N, AUX_N);
      gl.uniform1i(UB.pass, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    bakeUniforms(n);
    gl.uniform1i(UB.pass, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, neb.fb);
    gl.viewport(0, 0, n, n);
    gl.enable(gl.SCISSOR_TEST);
    const h = Math.min(bake.rows, n - bake.row);
    gl.scissor(0, bake.row, n, h);
    const t = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, bake.row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); // 等显卡画完这一条，量得准、也不会一下塞太多活
    const ms = performance.now() - t;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bake.ms += ms;
    bake.row += h;
    bake.step++;
    // 第一条含显卡热身，从第二条起按这一条的速度估整张、定下一条多宽（约 6 毫秒一条）
    if (bake.step >= 2) {
      const est = (ms / h) * n;
      if (api.mayAbort && ((bake.step === 2 && est > SLOW_BAKE) || bake.ms > SLOW_BAKE)) {
        api.slow = true;
        api.bakeMs = est;
        bake = null;
        api.onSlow?.(); // 换种子也可能超时，此时首次测速的回调已经用完了
        flush();
        return;
      }
    }
    if (bake.step === 1) bake.rows = 64;
    else bake.rows = Math.max(16, Math.min(n, Math.floor((6 / Math.max(ms, 0.05)) * h)));
  }
  function flush() {
    const w = waiters;
    waiters = [];
    for (const f of w) f(api.bakeMs);
  }
  /**
   * 星图每帧把视野给过来。视野变了就在这一帧当场画（和星点、名字同一帧交给浏览器，不会星点挪了星云下一下才跟上）；
   * 没变就交给自己的循环，转动时每秒画 12 次
   */
  function setView(cx, cy, k, kRef, sys, now = performance.now()) {
    const nv = sys ? { ...v, sys } : { cx, cy, k, kRef, sys };
    const moved = !v || nv.cx !== v.cx || nv.cy !== v.cy || nv.k !== v.k || nv.kRef !== v.kRef || nv.sys !== v.sys;
    v = nv;
    canvas.style.opacity = sys ? '0.35' : '';
    if (moved && on && baked && !bake && !lost) {
      render(now);
      lastDraw = now;
    }
    request();
  }
  // 平移按恒星实际挪的像素算，缩放另算。否则拉到全宇宙，远处的云反而会跑到恒星前面。
  const scaleAt = (depth) => v.kRef * Math.pow(v.k / v.kRef, depth);
  function plane(loc, depth) {
    const scale = scaleAt(depth);
    const pan = v.k * dpr * depth;
    gl.uniform4f(loc, v.cx * pan, v.cy * pan, scale * dpr, dpr * Math.pow(scale / v.kRef, 0.3));
  }
  function render(now) {
    if (lost || !baked) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(drawProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, neb.t);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, aux.t);
    gl.uniform1i(UD.neb, 0);
    gl.uniform1i(UD.aux, 1);
    gl.uniform2f(UD.res, canvas.width, canvas.height);
    plane(UD.faint, SKY.faint);
    plane(UD.cloud, SKY.cloud);
    plane(UD.veil, SKY.veil);
    plane(UD.mid, SKY.mid);
    plane(UD.front, SKY.front);
    gl.uniform2f(UD.seedOff, ...params.seedOff);
    gl.uniform1f(UD.time, fixed ?? (still.matches ? 0 : (now - t0) / 1000));
    gl.uniform1f(UD.range, RANGE);
    gl.uniform1f(UD.dpr, dpr);
    const z = v.k / v.kRef; // 1 是 12 光年那样，全宇宙一般 0.35~0.45
    const scatter = W <= 640 ? 0.36 : 0.72;
    gl.uniform1f(UD.scatter, still.matches || v.sys ? 0 : scatter * Math.min(1, Math.pow(z, 2 * SKY.front)));
    const t = Math.min(1, Math.max(0, (0.9 - z) / 0.45));
    gl.uniform1f(UD.far, v.sys ? 0 : t * t * (3 - 2 * t));
    gl.uniform1f(UD.strength, document.documentElement.getAttribute('data-theme') === 'dark' ? 0.7 : 0.9);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const turning = () => on && fixed == null && !still.matches && onScreen && document.visibilityState === 'visible';
  function loop(now) {
    raf = 0;
    if (!on || lost) return;
    if (bake) {
      if (bake.row < neb.n) bakeStep();
      if (!bake) return; // 太慢，已经关了特效
      // 快的显卡几十毫秒就烘完，等旧星云淡出去再换，不让新星云突然闪出来。
      if (bake.row < neb.n || (!still.matches && now < fadeUntil)) {
        raf = requestAnimationFrame(loop);
        return;
      }
      api.bakeMs = bake.ms;
      bake = null;
      baked = true;
      canvas.classList.remove('baking');
      canvas.style.transition = '';
      flush();
      if (!on) return;
      lastDraw = -Infinity;
    }
    if (now - lastDraw >= 1000 / 12 - 2) {
      lastDraw = now;
      render(now);
      if (turning()) api.onTick?.(now); // 星区的写实星点跟着这一帧闪（seed-app.js）
    }
    if (turning()) raf = requestAnimationFrame(loop);
  }
  function request() {
    if (!raf && on) raf = requestAnimationFrame(loop);
  }
  /** 特效开关：关了画布藏起来、不再画 */
  function setOn(x) {
    on = !!x;
    canvas.hidden = !on;
    lastDraw = -Infinity;
    if (on && params && !baked && !bake) startBake(); // 之前因为太慢放弃了，现在手动打开：重新烘
    if (on) request();
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    api.ok = false;
    api.onLost?.();
  });
  if (typeof IntersectionObserver === 'function')
    new IntersectionObserver((es) => {
      onScreen = es[es.length - 1].isIntersecting;
      request();
    }).observe(box);
  document.addEventListener('visibilitychange', request);
  still.addEventListener?.('change', () => {
    lastDraw = -Infinity; // 减少动效后不再循环，下一帧一定要擦掉近层
    request();
  });
  /** 连画 n 帧、每帧读回一个像素逼它等显卡画完，回每帧平均毫秒（只量每帧贴图 + 小星，烘的耗时看 bakeMs） */
  function bench(n = 4) {
    if (!baked) return null;
    render(performance.now());
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); // 第一帧不算
    const t = performance.now();
    for (let i = 0; i < n; i++) {
      render(t + i * 83);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1);
    }
    return (performance.now() - t) / n;
  }
  /** 烘完（或者判定太慢不烘）以后叫 f(烘的毫秒) */
  function afterBake(f) {
    if (!bake && (baked || api.slow)) f(api.bakeMs);
    else waiters.push(f);
  }
  /** 演示用：星云里的一点（光年，没转之前）现在在页面上哪（CSS 像素，相对星图左上角） */
  function toScreen(x, y, layer = 'cloud') {
    const t = fixed ?? (still.matches ? 0 : (performance.now() - t0) / 1000);
    const a = -t * SPIN;
    const [rx, ry] = [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y];
    const depth = SKY[layer];
    const kk = scaleAt(depth);
    return [W / 2 + rx * kk - v.cx * v.k * depth, H / 2 - ry * kk + v.cy * v.k * depth];
  }
  /** 演示用：钉在某个时刻（t 为 null 时接着转） */
  function frameAt(t) {
    fixed = t;
    render(performance.now());
    if (t == null) request();
  }
  return Object.assign(api, { setSeed, setView, resize, setOn, bench, afterBake, frameAt, toScreen, SLOW, SLOW_BAKE });
}
