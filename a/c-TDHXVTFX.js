import{b as be,i as it}from"./c-XDKW3OST.js";import"./c-KGMVKYAJ.js";import"./c-VHNSBD2M.js";var st=`#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`,He=`
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`,lt=`#version 300 es
precision highp float;
out vec4 o;
uniform vec2 size;       // \u8FD9\u5F20\u8D34\u56FE\u7684\u50CF\u7D20
uniform float range;     // \u8D34\u56FE\u76D6\u4F4F\u6BCD\u661F\u56DB\u5468 \xB1range \u5149\u5E74
uniform int pass;
uniform vec2 seedOff;
uniform vec4 shape[8];   // \u6BCF\u5757\uFF1A\u4E2D\u5FC3 x\u3001y\uFF08\u5149\u5E74\uFF09\u3001\u957F\u534A\u5F84\u3001\u77ED\u534A\u5F84
uniform vec4 look[8];    // \u6BCF\u5757\uFF1A\u8F6C\u89D2\u3001\u4E3B\u8272\u662F\u8C03\u8272\u677F\u7B2C\u51E0\u4E2A\u3001\u6D53\u6DE1\u3001\uFF08\u7A7A\uFF09
uniform int nBlobs;
uniform vec3 pal[3];
uniform float calm;      // \u6BCD\u661F\u5468\u56F4\u7559\u9759\u7684\u534A\u5F84\uFF08\u5149\u5E74\uFF09
uniform vec4 rare[2];    // \u7A00\u6709\u5929\u4F53\uFF1A\u4E2D\u5FC3 x\u3001y\u3001\u5927\u5C0F\uFF08\u5149\u5E74\uFF09\u3001\u8F6C\u89D2
uniform vec4 rareB[2];   // \u7A00\u6709\u5929\u4F53\uFF1A\u538B\u6241\u3001\uFF08\u7A7A\uFF09
uniform int rareKind[2]; // 0 \u6CA1\u6709\u30011 \u65CB\u6DA1\u661F\u7CFB\u30012 \u884C\u661F\u72B6\u661F\u4E91\u30013 \u8D85\u65B0\u661F\u9057\u8FF9\u30014 \u6697\u661F\u4E91\u30015 \u7403\u72B6\u661F\u56E2
${He}
vec2 grad(vec2 i) { return vec2(hash(i), hash(i + 19.19)) * 2.0 - 1.0; }
// \u68AF\u5EA6\u566A\u58F0\uFF08\u540C SVG \u7684 feTurbulence\uFF0C\u6CA1\u6709\u503C\u566A\u58F0\u90A3\u79CD\u65B9\u683C\u5370\u5B50\uFF09\uFF0C\u7EA6 -0.7~0.7
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad(i), f), b = dot(grad(i + vec2(1, 0)), f - vec2(1, 0));
  float c = dot(grad(i + vec2(0, 1)), f - vec2(0, 1)), d = dot(grad(i + vec2(1, 1)), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
// \u5206\u5F62\u566A\u58F0\uFF0C\u7EA6 0.2~0.8\uFF0C\u4E2D\u95F4 0.5
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * gnoise(p); p = R * p * 2.03 + 11.3; a *= 0.5; }
  return 0.5 + 1.1 * s;
}
// \u810A\u72B6\u566A\u58F0\uFF1A\u7EC6\u4EAE\u4E1D\uFF08\u53D1\u5C04\u661F\u4E91\u8FB9\u4E0A\u7684\u4E1D\u3001\u8D85\u65B0\u661F\u9057\u8FF9\u7684\u7EA4\u7EF4\uFF09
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
// \u9884\u4E58\u900F\u660E\u5EA6\u7684\u300C\u76D6\u4E0A\u53BB\u300D
void over(inout vec4 acc, vec3 c, float a) { a = clamp(a, 0.0, 1.0); acc = vec4(c * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a)); }
void add(inout vec4 acc, vec3 c, float a) { acc.rgb += c * a; acc.a = clamp(acc.a + a * 0.6, 0.0, 1.0); }

// \u4E00\u56E2\u661F\u4E91\uFF1A\u4E00\u5C42\u626D\u66F2\uFF08Inigo Quilez \u7684 domain warping\uFF0C\u626D\u5F97\u8F7B\uFF0C\u84EC\u677E\u4E0D\u50CF\u5927\u7406\u77F3\u7EB9\uFF09\u51FA\u4E91\u7D6E\uFF0C\u989C\u8272\u5728\u4E3B\u8272\u548C\u4E0B\u4E00\u4E2A\u8272\u4E4B\u95F4\u6309\u626D\u66F2\u573A\u53D8
void cloud(inout vec4 acc, vec2 w, int i) {
  vec4 sh = shape[i], lk = look[i];
  vec2 d = rot(-lk.x) * (w - sh.xy);
  vec2 e = d / sh.zw;
  float r2 = dot(e, e);
  if (r2 > 4.5) return;
  int ci = int(lk.y);
  vec3 cA = pal[ci], cB = pal[(ci + 1) % 3];
  over(acc, cA, exp(-r2 * 0.75) * 0.26 * smoothstep(4.5, 3.0, r2));   // \u5916\u5708\u6DE1\u5149\u6655\uFF08\u540C SVG \u7684\u5F84\u5411\u6E10\u53D8\uFF09
  if (r2 > 3.2) return;
  vec2 q = d * 0.15 + seedOff + float(i) * 7.31;
  vec2 qa = vec2(fbm(q), fbm(q + vec2(5.2, 1.3)));
  float n = fbm(q + 1.4 * qa);
  float rw = r2 * (1.0 + 1.6 * (qa.y - 0.5));          // \u8FB9\u88AB\u566A\u58F0\u63A8\u8FDB\u62C9\u51FA\uFF0C\u4E0D\u662F\u89C4\u6574\u7684\u692D\u5706
  float mask = exp(-rw * 1.4);
  float gas = clamp(2.2 * n - 0.8, 0.0, 1.0) * mask;    // \u8F6F\u5207\u7684\u4E91\u7D6E\uFF08\u540C SVG\uFF1A2.1n-0.78\uFF09
  vec3 col = mix(cA, cB, smoothstep(0.38, 0.68, qa.x) * 0.6);
  col = mix(col, vec3(1.0), 0.3 + smoothstep(0.45, 0.95, gas) * 0.4);   // \u6D53\u7684\u5730\u65B9\u53D1\u767D
  over(acc, col, gas * lk.z);
  if (mask > 0.03) {
    float fil = ridged(q * 1.7 + qa * 1.2 + 3.0);        // \u4EAE\u4E1D
    add(acc, mix(cA, vec3(1.0), 0.35), pow(fil, 4.0) * mask * 0.3 * lk.z);
  }
  vec2 ed = d / (sh.zw * vec2(0.62, 0.42));             // \u6697\u5C18\uFF1A\u53EA\u5728\u4E2D\u95F4\u4E00\u5708\uFF0C\u6DF1\u84DD\u628A\u4E91\u548C\u5E95\u4E0B\u90FD\u538B\u6697
  float km = exp(-dot(ed, ed) * 1.3);
  if (km > 0.03) {
    float du = smoothstep(0.52, 0.72, fbm(q * 1.9 + 1.2 * qa + 31.0)) * km;
    over(acc, vec3(0.07, 0.07, 0.22), du * 0.65);
  }
}

// \u65CB\u6DA1\u661F\u7CFB\uFF1A\u6B63\u5BF9\u7740\u770B\uFF08\u538B\u6241\u4E00\u70B9\u50CF\u7565\u659C\uFF09\uFF0C\u4EAE\u6838 + \u4E24\u6761\u5BF9\u6570\u87BA\u7EBF\u81C2 + \u81C2\u4E0A\u7C89\u84DD\u4EAE\u56E2 + \u6697\u5C18
void galaxy(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  vec2 d = rot(-g.w) * (w - g.xy);
  d.y /= gb.x;
  float r = length(d) / g.z;
  if (r > 2.2) return;
  float th = atan(d.y, d.x);
  float ph = th - log(r + 0.05) * 1.9;                  // \u5BF9\u6570\u87BA\u7EBF
  float arm = pow(0.5 + 0.5 * cos(2.0 * ph), 3.0);
  float disk = exp(-r * 1.7) * smoothstep(2.2, 1.4, r);
  vec2 p = d / g.z;
  float cl = fbm(p * 4.0 + seedOff + 50.0);
  float bulge = exp(-r * r * 60.0);
  over(acc, vec3(0.74, 0.74, 1.0), disk * 0.18);        // \u76D8\u7684\u6DE1\u5149
  vec3 armC = mix(vec3(0.8, 0.88, 1.0), vec3(1.0, 0.62, 0.86), smoothstep(0.6, 0.7, cl));
  over(acc, armC, disk * arm * (0.55 + 0.7 * smoothstep(0.4, 0.68, cl)) * smoothstep(0.08, 0.25, r));
  float lane = pow(0.5 + 0.5 * cos(2.0 * ph - 0.8), 8.0) * smoothstep(0.15, 0.4, r) * disk;
  over(acc, vec3(0.08, 0.07, 0.2), lane * 0.5);         // \u81C2\u5185\u4FA7\u7684\u6697\u5C18\u5E26
  over(acc, vec3(1.0, 0.94, 0.82), bulge + exp(-r * r * 9.0) * 0.4);
}

// \u884C\u661F\u72B6\u661F\u4E91\uFF1A\u4E00\u5708\u53D1\u5149\u7684\u58F3\uFF08\u91CC\u9752\u5916\u7EA2\uFF09\uFF0C\u91CC\u9762\u6DE1\u6DE1\u4E00\u5C42\uFF0C\u5916\u9762\u4E00\u5708\u66F4\u6DE1\u7684\u6655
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

// \u8D85\u65B0\u661F\u9057\u8FF9\uFF1A\u4E00\u5708\u65AD\u65AD\u7EED\u7EED\u7684\u7EC6\u7EA4\u7EF4\uFF08\u7EA2\u3001\u9752\u6DF7\u7740\uFF09\uFF0C\u4E2D\u95F4\u5F88\u6DE1
void remnant(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  vec2 d = w - g.xy;
  float r = length(d) / g.z;
  if (r > 1.5) return;
  vec2 dir = d / max(length(d), 1e-4);
  float rr = r + 0.16 * (fbm(dir * 1.4 + seedOff + 90.0) - 0.5) + 0.05 * (fbm(d / g.z * 5.0) - 0.5);
  float band = exp(-pow((rr - 1.0) / 0.06, 2.0)) + 0.6 * exp(-pow((rr - 0.88) / 0.045, 2.0)) + 0.35 * exp(-pow((rr - 0.76) / 0.04, 2.0));
  float fil = 0.1 + 1.4 * pow(ridged(d / g.z * 3.0 + seedOff + 7.0), 2.6);
  float arcs = smoothstep(0.36, 0.54, fbm(dir * 1.2 + seedOff + 3.0));
  vec3 c = mix(vec3(0.5, 0.88, 1.0), vec3(1.0, 0.5, 0.56), smoothstep(0.92, 1.04, rr));   // \u91CC\u9752\u5916\u7EA2\uFF08\u540C\u9762\u7EB1\u661F\u4E91\uFF09
  over(acc, mix(c, vec3(0.7, 0.7, 1.0), 0.5), exp(-r * r * 1.6) * 0.08);
  add(acc, c, band * fil * arcs * 0.9);
}

// \u6697\u661F\u4E91\uFF1A\u4E00\u5757\u6321\u5149\u7684\u6DF1\u8272\u4E91\uFF08\u8FB9\u4E0A\u88AB\u9644\u8FD1\u7684\u661F\u7167\u51FA\u4E00\u5708\u6DE1\u84DD\uFF09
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

// \u7403\u72B6\u661F\u56E2\uFF1A\u4E00\u56E2\u6696\u767D\u7684\u5BC6\u661F\uFF08\u661F\u5728\u6BCF\u5E27\u90A3\u8FB9\u753B\uFF09\uFF0C\u8FD9\u91CC\u53EA\u6709\u4E00\u70B9\u6696\u5149
void globular(inout vec4 acc, vec2 w, vec4 g, vec4 gb) {
  float r = length(w - g.xy) / g.z;
  if (r > 3.0) return;
  over(acc, vec3(1.0, 0.9, 0.72), 0.5 / pow(1.0 + r * r * 16.0, 1.3));
}

void main() {
  vec2 w = (gl_FragCoord.xy / size * 2.0 - 1.0) * range;
  // \u6BCD\u661F\u5468\u56F4\u7559\u9759\uFF1A\u8FB9\u6309\u566A\u58F0\u8D77\u4F0F\uFF08\u7EA6 5~10 \u5149\u5E74\uFF09\uFF0C\u4E0D\u662F\u6B63\u5706\uFF08\u5168\u5B87\u5B99\u90A3\u6837\u56DB\u5468\u538B\u9ED1\u65F6\uFF0C\u6B63\u5706\u7684\u8FB9\u5F88\u663E\u773C\uFF09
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
      if (rareKind[k] == 4) ob = max(ob, smoothstep(1.1, 0.45, r));  // \u6697\u661F\u4E91\u6321\u4F4F\u540E\u9762\u7684\u661F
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
  // \u6BCD\u661F\u9644\u8FD1\u4E00\u5C42\u5F88\u6DE1\u7684\u4E91\u7D6E\uFF08\u7528\u6237 12/10\u300C\u8BA9\u6DE1\u6DE1\u7684\u4E91\u8FDB\u5230\u8FD1\u5904\u300D\uFF0C\u6BCD\u661F\u5468\u56F4\u4E0D\u518D\u7A7A\u7740\u3001\u5168\u5B87\u5B99\u90A3\u6863\u4E5F\u4E0D\u4F1A\u538B\u6210\u4E00\u5757\u9ED1\uFF09\uFF1A
  // 15 \u5149\u5E74\u4EE5\u5185\uFF0C7 \u5149\u5E74\u4EE5\u5185\u6700\u6D53\uFF0C\u4E0D\u53D7\u7559\u9759\u5F71\u54CD\uFF1B\u6700\u6D53\u4E5F\u53EA\u6709 0.16\uFF0C\u8FD1\u5904\u7684\u661F\u548C\u540D\u5B57\u7167\u6837\u770B\u5F97\u6E05
  float rh = length(w);
  if (rh < 15.0) {
    vec2 q = w * 0.16 + seedOff + 60.0;
    vec2 qa = vec2(fbm(q), fbm(q + vec2(3.1, 7.7)));
    float g = clamp(2.0 * fbm(q + 1.2 * qa) - 0.85, 0.0, 1.0) * smoothstep(15.0, 7.0, rh);
    vec3 vc = mix(mix(pal[0], pal[1], smoothstep(0.35, 0.65, qa.x) * 0.6), vec3(1.0), 0.25);
    float va = g * 0.16;
    o = vec4(vc * va + o.rgb * (1.0 - va), va + o.a * (1.0 - va));
  }
}`,Ne=.004,j={faint:.01,glint:.09,cloud:.22,veil:.4,mid:.62,front:1.4},dt=`#version 300 es
precision highp float;
out vec4 o;
uniform vec2 res;        // \u753B\u5E03\u50CF\u7D20
uniform vec4 faint, cloud, veil, mid, front; // \u5404\u5C42\u89C6\u91CE\uFF1A\u5E73\u79FB\uFF08\u753B\u5E03\u50CF\u7D20\uFF09\u3001\u6BCF\u5149\u5E74\u50CF\u7D20\u3001\u70B9\u5927\u5C0F
uniform float scatter;
uniform vec2 seedOff;
uniform float time;      // \u79D2
uniform float range;
uniform float strength;  // \u6574\u4F53\u6D53\u6DE1
uniform float dpr;
uniform float far;       // \u62C9\u8FDC\u5230\u5168\u5B87\u5B99\u90A3\u6837\u662F 1\uFF0C12 \u5149\u5E74\u4EE5\u5185\u662F 0
uniform sampler2D neb;
uniform sampler2D aux;
${He}
// \u503C\u566A\u58F0\uFF08\u4E24\u5C42\uFF09\uFF0C0~1\uFF1A\u5168\u5B87\u5B99\u90A3\u6837\u62C9\u8FDC\u65F6\u4E00\u5757\u5757\u538B\u9ED1\u7684\u6DF1\u7A7A\u7528
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float patches(vec2 p) { return 0.65 * vnoise(p) + 0.35 * vnoise(p * 2.3 + 7.1); }
// \u4E00\u5C42\u5C0F\u661F\uFF1A\u6309\u4E16\u754C\u5750\u6807\u5206\u683C\u5B50\uFF0C\u6BCF\u683C\u6700\u591A\u4E00\u9897\u3002\u65B0\u751F\u5C0F\u661F\u548C\u661F\u7CFB\u6838\u7684\u5BC6\u661F\u4F4D\u7F6E\u8DDF\u7740\u661F\u4E91\u8D70\uFF0C\u5927\u5C0F\u6309\u5C4F\u5E55\u50CF\u7D20\u7B97\u3002
float starLayer(vec2 p, float dens, float prob, float ppl, float rpx, float lo, float hi, float tw) {
  vec2 g = p * dens, c = floor(g), f = fract(g);
  float h = hash(c + 3.7);
  if (h >= prob) return 0.0;
  vec2 at = vec2(hash(c + 1.3), hash(c + 7.9)) * 0.8 + 0.1;
  float dpx = length(f - at) / dens * ppl;
  if (dpx > 1.4 * rpx + 0.9) return 0.0;                // \u661F\u70B9\u5916\u4E0D\u7528\u7B97\u95EA\u70C1
  float r = rpx * (0.6 + 0.8 * hash(c + 2.2));
  float b = mix(lo, hi, hash(c + 9.1));
  b *= 1.0 - tw + tw * (0.5 + 0.5 * sin(time * (0.8 + 1.6 * hash(c + 4.4)) + 6.2832 * hash(c + 5.5)));
  float cell = ppl / dens;                                // \u7F29\u5F97\u592A\u5C0F\u3001\u683C\u5B50\u6324\u6210\u4E00\u4E24\u4E2A\u50CF\u7D20\u65F6\u6DE1\u6389\uFF0C\u514D\u5F97\u7CCA\u6210\u4E00\u7247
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
  mat2 spin = rot(time * ${Ne});
  vec2 wr = spin * ((px + cloud.xy) / cloud.z);
  vec2 uv = wr / (2.0 * range) + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec4 tn = texture(neb, uv) * inside;
  vec4 c = tn * strength;
  // \u62C9\u8FDC\u5230\u5168\u5B87\u5B99\u90A3\u6837\u65F6\uFF0C\u6CA1\u4E91\u7684\u5730\u65B9\u6709\u4E00\u5927\u5757\u4E00\u5927\u5757\u538B\u6210\u63A5\u8FD1\u9ED1\u7684\u6DF1\u7A7A\uFF08\u7528\u6237 12/10\u300C\u5168\u90E8\u9884\u89C8\u7684\u60C5\u51B5\u4E0B\uFF0C\u589E\u52A0\u4E00\u4E9B\u9ED1\u8272\u7684\u7A7A\u95F4\u5360\u6BD4\u300D\uFF09\uFF1A
  // \u9ED1\u5757\u7684\u5F62\u72B6\u662F\u8DDF\u7740\u661F\u4E91\u8F6C\u7684\u4F4E\u9891\u566A\u58F0\uFF08\u7EA6 15 \u5149\u5E74\u4E00\u5757\uFF09\uFF0C\u4E91\u8D8A\u6DE1\u538B\u5F97\u8D8A\u591A\uFF0C\u4E91\u6D53\u7684\u5730\u65B9\u4E0D\u52A8\uFF1B\u4E0D\u662F\u6574\u7247\u538B\u9ED1\uFF0C\u6BCD\u661F\u5468\u56F4\u90A3\u5708\u7559\u9759\u7684\u5730\u65B9\u4E5F\u4E0D\u4F1A\u6210\u4E2A\u9ED1\u5706
  // \u6BCD\u661F 8 \u5149\u5E74\u4EE5\u5185\u4E0D\u538B\uFF08\u90A3\u91CC\u662F\u4E00\u5C42\u6DE1\u4E91\uFF0C\u7528\u6237 12/10 \u4E0D\u8981\u6BCD\u661F\u5468\u56F4\u4E00\u5757\u9ED1\uFF09\uFF0C\u5230 16 \u5149\u5E74\u538B\u6EE1
  if (far > 0.0) {
    float voidA = far * 0.6 * (1.0 - smoothstep(0.02, 0.32, tn.a)) * smoothstep(0.4, 0.62, patches(wr / 15.0 + 3.3)) * smoothstep(8.0, 16.0, length(wr));
    c = vec4(c.rgb + vec3(0.012, 0.016, 0.045) * voidA * (1.0 - c.a), c.a + voidA * (1.0 - c.a));
  }
  vec3 sd = texture(aux, uv).rgb * inside;
  float ppl = cloud.z;
  vec2 distant = spin * ((px + faint.xy) / faint.z) + seedOff;
  vec2 field = spin * ((px + mid.xy) / mid.z) - seedOff;
  float st = starLayer(distant, 1.5, 0.42, faint.z, 0.46 * faint.w, 0.09, 0.34, 0.0) * (1.0 - sd.b); // \u6697\u661F\u4E91\u540E\u9762\u7684\u770B\u4E0D\u89C1
  st += starLayer(field, 0.7, 0.3, mid.z, 0.70 * mid.w, 0.3, 0.75, 0.35);
  vec2 dust = spin * ((px + veil.xy) / veil.z);
  st += 0.065 * texture(aux, dust / (2.0 * range) + 0.5).a;
  if (scatter > 0.0) st += softLight(spin * ((px + front.xy) / front.z) + seedOff);
  if (sd.r > 0.02) st += starLayer(wr, 3.2, sd.r * 0.7, ppl, 0.55 * dpr, 0.3, 0.95, 0.3);     // \u4E91\u91CC\u65B0\u751F\u7684\u5C0F\u661F
  if (sd.g > 0.02) st += starLayer(wr + 17.0, 9.0, sd.g * 0.85, ppl, 0.5 * dpr, 0.25, 0.9, 0.15); // \u7403\u72B6\u661F\u56E2\u3001\u661F\u7CFB\u6838\u7684\u5BC6\u661F
  st = clamp(st, 0.0, 1.0) * strength;
  vec3 sc = vec3(0.92, 0.95, 1.0);
  o = vec4(sc * st + c.rgb * (1.0 - st), st + c.a * (1.0 - st));
}`;function De(o){let t=o|0;return()=>{t=t+1831565813|0;let e=Math.imul(t^t>>>15,1|t);return e=e+Math.imul(e^e>>>7,61|e)^e,((e^e>>>14)>>>0)/4294967296}}var At=o=>[1,3,5].map(t=>parseInt(o.slice(t,t+2),16)/255),ze=[["#c48bff","#ff8fd2","#6fd6ff"],["#6fd6ff","#9aa6ff","#c48bff"],["#ff8fd2","#ffd29a","#c48bff"],["#9ab8ff","#7de3d6","#e2dcff"],["#e07bff","#9d8cff","#7fb0ff"],["#ffcf8a","#6fd6ff","#c48bff"]].map(o=>o.map(At)),Ue=[{kind:"clumps",name:"\u56E2\u72B6",p:.5},{kind:"sparse",name:"\u7A00\u758F",p:.5}],mt=o=>{for(let t of Ue)if((o-=t.p)<0)return t.kind;return Ue[0].kind};function vt(o,t,e,a,A,s){let n=(v,r,u,b,k,E,l)=>{A.push(v,r,u,b),s.push(k,E%3,l,0)};if(o==="sparse"){let v=2+Math.floor(t()*2);for(let r=0;r<v;r++){let u=e+r/v*Math.PI*2+(t()-.5)*.9,b=15+t()*9,k=5+t()*3;n(Math.cos(u)*b,Math.sin(u)*b,k,k*(.5+t()*.25),t()*Math.PI,a+r,.6+t()*.25)}}else{let v=4+Math.floor(t()*2);for(let r=0;r<v;r++){let u=e+r/v*Math.PI*2+(t()-.5)*.7,b=15+t()*5,k=9+t()*5;n(Math.cos(u)*b,Math.sin(u)*b,k,k*(.45+t()*.25),t()*Math.PI,a+r,.68+t()*.25)}}}var he=[{kind:1,name:"\u65CB\u6DA1\u661F\u7CFB",p:.12,size:[2.6,3.8]},{kind:2,name:"\u884C\u661F\u72B6\u661F\u4E91",p:.1,size:[1.4,2.1]},{kind:3,name:"\u8D85\u65B0\u661F\u9057\u8FF9",p:.08,size:[2.8,4]},{kind:4,name:"\u6697\u661F\u4E91",p:.12,size:[3.5,5]},{kind:5,name:"\u7403\u72B6\u661F\u56E2",p:.12,size:[1.8,2.6]}],Fe=36,pt=12,ut=1500,xe=1500;function bt(o){let t=document.createElement("canvas");t.className="nebula",t.setAttribute("aria-hidden","true");let e=t.getContext("webgl2",{premultipliedAlpha:!0,antialias:!1,alpha:!0,preserveDrawingBuffer:!1}),a={ok:!1,setSeed(){},setView(){},resize(){},setOn(){},frameAt(){},bench:()=>null,afterBake(){}};if(!e)return a;let A=performance.now(),s=(f,d)=>{let m=e.createShader(f);if(e.shaderSource(m,d),e.compileShader(m),!e.getShaderParameter(m,e.COMPILE_STATUS))throw new Error(e.getShaderInfoLog(m));return m},n=f=>{let d=e.createProgram();if(e.attachShader(d,s(e.VERTEX_SHADER,st)),e.attachShader(d,s(e.FRAGMENT_SHADER,f)),e.bindAttribLocation(d,0,"p"),e.linkProgram(d),!e.getProgramParameter(d,e.LINK_STATUS))throw new Error(e.getProgramInfoLog(d));return d},v,r;try{v=n(lt),r=n(dt)}catch(f){return console.warn("\u661F\u4E91\u7740\u8272\u5668\u7F16\u4E0D\u8FC7\uFF0C\u4E0D\u753B\u661F\u4E91",f),a}let u=performance.now()-A,b=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,b),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0);let k=(f,d)=>Object.fromEntries(d.map(m=>[m,e.getUniformLocation(f,m)])),E=k(v,["size","range","pass","seedOff","shape","look","nBlobs","pal","calm","rare","rareB","rareKind"]),l=k(r,["res","faint","cloud","veil","mid","front","scatter","seedOff","time","range","strength","dpr","far","neb","aux"]),x=f=>{let d=e.createTexture();e.bindTexture(e.TEXTURE_2D,d),e.texStorage2D(e.TEXTURE_2D,1,e.RGBA8,f,f),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE);let m=e.createFramebuffer();return e.bindFramebuffer(e.FRAMEBUFFER,m),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,d,0),e.bindFramebuffer(e.FRAMEBUFFER,null),{t:d,fb:m,n:f}},F=512,J=x(F),T=null;o.prepend(t);let Z=matchMedia("(prefers-reduced-motion: reduce)"),de=matchMedia("(max-width: 640px)"),N=1,p=1,w=1,i={cx:0,cy:0,k:1,kRef:1,sys:!1},I=performance.now(),g=0,P=0,$=!0,G=!1,y=!0,H=null,S=null,h=null,K=!1,Re=0,Ae=[],D={ok:!0,slow:u>ut,compileMs:u,bakeMs:null,rare:[],mayAbort:!0};function qe(f,d){if(N=f,p=d,N<=1||p<=1)return;w=Math.min(de.matches?1.5:2,window.devicePixelRatio||1);let m=Math.max(1,Math.round(N*w)),L=Math.max(1,Math.round(p*w));t.width!==m&&(t.width=m),t.height!==L&&(t.height=L);let R=N*w>=1200?2048:1024;!T||T.n!==R?(T&&(e.deleteTexture(T.t),e.deleteFramebuffer(T.fb)),T=x(R),ne()):!K&&!h&&ne(),P=-1/0,q()}function Ve(f,d={}){let m=De(Number(f)*2654435761),L=ze[Math.floor(m()*ze.length)],R=[],V=[],X=m()*Math.PI*2,Y=Math.floor(m()*3),ae=d.layout??mt(m());vt(ae,m,X,Y,R,V);let pe=R.length/4;for(D.layout=ae;R.length<32;)R.push(0,0,1,1),V.push(0,0,0,0);let ot=[m()*100,m()*100];I=performance.now()-m()*1e3*120;let C=De(Number(f)*2246822519+77),_=d.rare;if(!_){_=[];let z=he.map(Q=>[C(),Q]).sort((Q,oe)=>Q[0]-oe[0]).map(Q=>Q[1]);for(let Q of z)_.length<2&&C()<Q.p&&_.push(Q.kind)}let ft=[...Array(pe).keys()].map(z=>[C(),z]).sort((z,Q)=>z[0]-Q[0]).map(z=>z[1]),ie=[],ue=[],Qe=[0,0];for(_.slice(0,2).forEach((z,Q)=>{let oe=he.find(nt=>nt.kind===z),Ie=X+(ft[Q]+.5)/pe*Math.PI*2+(C()-.5)*.25,Te=15+C()*6,[rt,ct]=Q===0&&d.at?d.at:[Math.cos(Ie)*Te,Math.sin(Ie)*Te];ie.push(rt,ct,oe.size[0]+C()*(oe.size[1]-oe.size[0]),C()*Math.PI),ue.push(z===1?.7+C()*.3:z===2?.8+C()*.2:.55+C()*.25,0,0,0),Qe[Q]=z});ie.length<8;)ie.push(0,0,1,0),ue.push(1,0,0,0);D.rare=_.slice(0,2).map(z=>he.find(Q=>Q.kind===z).name),S={pal:L.flat(),seedOff:ot,shape:R,look:V,n:pe,rare:ie,rareB:ue,rareKind:Qe},K&&y&&!Z.matches&&(t.style.transition="opacity 120ms ease-out",Re=performance.now()+120),ne()}function ne(){K=!1,h=null,!(!S||!T||G||!y||N<=1||p<=1)&&(t.classList.add("baking"),h={row:0,rows:64,ms:0,step:0},q())}function Be(f){e.useProgram(v),e.uniform2f(E.size,f,f),e.uniform1f(E.range,Fe),e.uniform2f(E.seedOff,...S.seedOff),e.uniform4fv(E.shape,S.shape),e.uniform4fv(E.look,S.look),e.uniform1i(E.nBlobs,S.n),e.uniform3fv(E.pal,S.pal),e.uniform1f(E.calm,9),e.uniform4fv(E.rare,S.rare),e.uniform4fv(E.rareB,S.rareB),e.uniform1iv(E.rareKind,S.rareKind)}let me=new Uint8Array(4);function je(){let f=T.n;h.row===0&&(Be(F),e.bindFramebuffer(e.FRAMEBUFFER,J.fb),e.viewport(0,0,F,F),e.uniform1i(E.pass,1),e.drawArrays(e.TRIANGLES,0,3)),Be(f),e.uniform1i(E.pass,0),e.bindFramebuffer(e.FRAMEBUFFER,T.fb),e.viewport(0,0,f,f),e.enable(e.SCISSOR_TEST);let d=Math.min(h.rows,f-h.row);e.scissor(0,h.row,f,d);let m=performance.now();e.drawArrays(e.TRIANGLES,0,3),e.readPixels(0,h.row,1,1,e.RGBA,e.UNSIGNED_BYTE,me);let L=performance.now()-m;if(e.disable(e.SCISSOR_TEST),e.bindFramebuffer(e.FRAMEBUFFER,null),h.ms+=L,h.row+=d,h.step++,h.step>=2){let R=L/d*f;if(D.mayAbort&&(h.step===2&&R>xe||h.ms>xe)){D.slow=!0,D.bakeMs=R,h=null,D.onSlow?.(),Le();return}}h.step===1?h.rows=64:h.rows=Math.max(16,Math.min(f,Math.floor(6/Math.max(L,.05)*d)))}function Le(){let f=Ae;Ae=[];for(let d of f)d(D.bakeMs)}function Ye(f,d,m,L,R,V=performance.now()){let X=R?{...i,sys:R}:{cx:f,cy:d,k:m,kRef:L,sys:R},Y=!i||X.cx!==i.cx||X.cy!==i.cy||X.k!==i.k||X.kRef!==i.kRef||X.sys!==i.sys;i=X,t.style.opacity=R?"0.35":"",Y&&y&&K&&!h&&!G&&(te(V),P=V),q()}let ye=f=>i.kRef*Math.pow(i.k/i.kRef,f);function ee(f,d){let m=ye(d),L=i.k*w*d;e.uniform4f(f,i.cx*L,i.cy*L,m*w,w*Math.pow(m/i.kRef,.3))}function te(f){if(G||!K)return;e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,t.width,t.height),e.useProgram(r),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,T.t),e.activeTexture(e.TEXTURE1),e.bindTexture(e.TEXTURE_2D,J.t),e.uniform1i(l.neb,0),e.uniform1i(l.aux,1),e.uniform2f(l.res,t.width,t.height),ee(l.faint,j.faint),ee(l.cloud,j.cloud),ee(l.veil,j.veil),ee(l.mid,j.mid),ee(l.front,j.front),e.uniform2f(l.seedOff,...S.seedOff),e.uniform1f(l.time,H??(Z.matches?0:(f-I)/1e3)),e.uniform1f(l.range,Fe),e.uniform1f(l.dpr,w);let d=i.k/i.kRef,m=N<=640?.36:.72;e.uniform1f(l.scatter,Z.matches||i.sys?0:m*Math.min(1,Math.pow(d,2*j.front)));let L=Math.min(1,Math.max(0,(.9-d)/.45));e.uniform1f(l.far,i.sys?0:L*L*(3-2*L)),e.uniform1f(l.strength,document.documentElement.getAttribute("data-theme")==="dark"?.7:.9),e.drawArrays(e.TRIANGLES,0,3)}let Se=()=>y&&H==null&&!Z.matches&&$&&document.visibilityState==="visible";function ve(f){if(g=0,!(!y||G)){if(h){if(h.row<T.n&&je(),!h)return;if(h.row<T.n||!Z.matches&&f<Re){g=requestAnimationFrame(ve);return}if(D.bakeMs=h.ms,h=null,K=!0,t.classList.remove("baking"),t.style.transition="",Le(),!y)return;P=-1/0}f-P>=1e3/12-2&&(P=f,te(f),Se()&&D.onTick?.(f)),Se()&&(g=requestAnimationFrame(ve))}}function q(){!g&&y&&(g=requestAnimationFrame(ve))}function $e(f){y=!!f,t.hidden=!y,P=-1/0,y&&S&&!K&&!h&&ne(),y&&q()}t.addEventListener("webglcontextlost",f=>{f.preventDefault(),G=!0,D.ok=!1,D.onLost?.()}),typeof IntersectionObserver=="function"&&new IntersectionObserver(f=>{$=f[f.length-1].isIntersecting,q()}).observe(o),document.addEventListener("visibilitychange",q),Z.addEventListener?.("change",()=>{P=-1/0,q()});function _e(f=4){if(!K)return null;te(performance.now()),e.readPixels(0,0,1,1,e.RGBA,e.UNSIGNED_BYTE,me);let d=performance.now();for(let m=0;m<f;m++)te(d+m*83),e.readPixels(0,0,1,1,e.RGBA,e.UNSIGNED_BYTE,me);return(performance.now()-d)/f}function et(f){!h&&(K||D.slow)?f(D.bakeMs):Ae.push(f)}function tt(f,d,m="cloud"){let R=-(H??(Z.matches?0:(performance.now()-I)/1e3))*Ne,[V,X]=[Math.cos(R)*f-Math.sin(R)*d,Math.sin(R)*f+Math.cos(R)*d],Y=j[m],ae=ye(Y);return[N/2+V*ae-i.cx*i.k*Y,p/2-X*ae+i.cy*i.k*Y]}function at(f){H=f,te(performance.now()),f==null&&q()}return Object.assign(D,{setSeed:Ve,setView:Ye,resize:qe,setOn:$e,bench:_e,afterBake:et,frameAt:at,toScreen:tt,SLOW:pt,SLOW_BAKE:xe})}var ht=`#version 300 es
in vec2 p;
out vec2 uv;
uniform vec2 ctr;   // \u4E2D\u5FC3\uFF08\u8BBE\u5907\u50CF\u7D20\uFF0C\u5DE6\u4E0A\u89D2\u8D77\uFF09
uniform float hsz;  // \u65B9\u5757\u534A\u8FB9\u957F\uFF08\u8BBE\u5907\u50CF\u7D20\uFF09
uniform vec2 res;
uniform float ext;  // \u65B9\u5757\u534A\u8FB9\u662F\u51E0\u4E2A\u534A\u5F84
void main() {
  uv = p * ext;
  vec2 px = ctr + p * hsz;
  gl_Position = vec4(px.x / res.x * 2.0 - 1.0, 1.0 - px.y / res.y * 2.0, 0.0, 1.0);
}`,xt=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform int type;     // 0 \u884C\u661F\u30011 \u4E2D\u95F4\u7684\u6052\u661F\u30012 \u661F\u70B9
uniform int kind;     // \u884C\u661F\uFF1A0 \u7C7B\u5730\u30011 \u6C14\u6001\u30012 \u8352\u6F20\u5CA9\u77F3\u30013 \u51B0\u30014 \u7194\u5CA9\u30015 \u9ED1\u77F3\u76D0\u6EE9
uniform int special;  // \u6052\u661F\uFF1A0 \u666E\u901A\u30011 \u767D\u77EE\u661F\u30012 \u4E2D\u5B50\u661F\u30013 \u9ED1\u6D1E
uniform vec3 c0;
uniform vec3 c1;
uniform float seed;
uniform vec3 L;       // \u5149\u4ECE\u54EA\u6765\uFF08\u884C\u661F\uFF1B\u5C4F\u5E55\u5750\u6807\u3001y \u671D\u4E0B\uFF09
uniform float rpx;    // \u534A\u5F84\uFF08\u8BBE\u5907\u50CF\u7D20\uFF0C\u6297\u952F\u9F7F\u7528\uFF09
uniform float ext;
uniform float alpha;
uniform float spin;   // \u81EA\u8F6C\u89D2
uniform float lay;    // 1\uFF1A\u6A2A\u8EBA\uFF08\u7ED5\u6A2A\u8F74\u8F6C\uFF09
uniform float spikes; // \u5341\u5B57\u5149\u8292\u591A\u5F3A
uniform float lum; // \u661F\u70B9\u7684\u5149\u6655\u3001\u661F\u6838\u591A\u5927\u591A\u4EAE\uFF08\u540C\u4E00\u7C7B\u91CC\u6309\u5149\u5EA6\uFF0C0.55~1.05\uFF09
uniform float tw;  // \u661F\u70B9\u95EA\u70C1\uFF1A\u5149\u6655\u3001\u5149\u8292\u4E58\u5B83\uFF080.9~1.1\uFF09\uFF0C\u661F\u6838\u4E0D\u52A8\uFF08\u5927\u5C0F\u3001\u4EAE\u5EA6\u662F\u6309\u5149\u5EA6\u753B\u7684\u4FE1\u606F\uFF0C\u4E0D\u80FD\u8DDF\u7740\u95EA\uFF09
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
  if (lay > 0.5) p = vec3(p.y, p.x, p.z);                       // \u6A2A\u8EBA\uFF1A\u7ED5\u6A2A\u8F74\u8F6C
  float c = cos(spin), s = sin(spin);
  p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);           // \u81EA\u8F6C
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
  float diff = clamp((ndl + 0.4) / 1.4, 0.0, 1.0);                // \u80CC\u5149\u9762\u7559\u4E00\u70B9\u4EAE\uFF08\u67D4\u548C\u5199\u5B9E\uFF09
  vec3 rgb = alb * (0.3 + 0.7 * diff);
  if (kind == 4) rgb += c1 * emit * 0.9;
  vec3 atmo = kind == 0 ? vec3(0.45, 0.7, 1.0) : kind == 3 ? vec3(0.8, 0.9, 1.0) : kind == 1 ? mix(c0, vec3(1.0), 0.3) : c0;
  rgb += atmo * pow(1.0 - n.z, 2.5) * clamp(ndl * 1.5 + 0.35, 0.0, 1.0) * 0.3;
  vec3 dir = r > 0.0 ? vec3(uv / r, 0.0) : vec3(0.0);
  float halo = smoothstep(1.15, 1.0, r) * (1.0 - disc) * clamp(dot(dir, Ln) + 0.3, 0.0, 1.0);
  float ha = (kind == 0 || kind == 3 || kind == 1) ? halo * 0.45 : halo * 0.15;
  return vec4(rgb * disc + atmo * ha, disc + ha * (1.0 - disc));
}

// \u666E\u901A\u7684\u661F\u70B9\uFF08A\uFF09\uFF1A\u6838 + \u5149\u6655 + \u4EAE\u7684\u5E26\u5341\u5B57\u5149\u8292\uFF1B\u767D\u77EE\u661F\u6838\u66F4\u5C0F\u66F4\u767D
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

// \u4E2D\u95F4\u90A3\u9897\uFF08A\uFF09\uFF1A\u81EA\u5DF1\u53D1\u5149\u7684\u5706\u76D8\uFF08\u6B63\u4E2D\u6700\u4EAE\u8FD1\u767D\u3001\u5F80\u8FB9\u4E0A\u7A0D\u6697\u5E26\u661F\u7684\u989C\u8272\uFF0C\u7C73\u7C92\u7EC4\u7EC7\u5F88\u6DE1\uFF09+ \u65E5\u5195 + \u5149\u8292\u3002
// \u65E5\u5195\u4ECE\u5706\u76D8\u8FB9\u63A5\u7740\u5F80\u5916\u6DE1\uFF0C\u8FB9\u4E0A\u4E0D\u6BD4\u5706\u76D8\u4EAE\uFF08\u539F\u6765\u5706\u76D8\u504F\u7070\u3001\u5916\u9762\u4E00\u5708\u66F4\u4EAE\uFF0C\u770B\u7740\u50CF\u706F\u524D\u76D6\u4E86\u5757\u78E8\u7802\u7247\uFF0C\u7528\u6237 12/10\u300C\u8FD9\u4E2A\u906E\u7F69\u597D\u5947\u602A\u300D\uFF09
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

// \u4E2D\u5B50\u661F\uFF1A\u4EAE\u767D\u7684\u5C0F\u6838 + \u7D2B\u84DD\u7684\u5149\u6655 + \u4E24\u9053\u7EC6\u55B7\u6D41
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

// \u9ED1\u6D1E\uFF1A\u6A59\u8272\u7684\u5149\u6655\u3001\u540E\u534A\u4E2A\u5438\u79EF\u76D8\u3001\u9ED1\u6838\u3001\u5149\u5B50\u73AF\u3001\u524D\u534A\u4E2A\u5438\u79EF\u76D8\uFF08\u659C\u7740\u770B\u538B\u6241\uFF0C\u5DE6\u8FB9\u4EAE\u4E00\u70B9\uFF09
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
}`,gt={1:0,8:0,15:0,16:0,18:0,22:0,25:0,2:1,3:1,4:1,5:1,21:1,6:2,11:2,12:2,14:2,19:2,23:2,7:3,10:3,20:3,24:3,9:4,13:4,17:5},Xe={whiteDwarf:1,neutronStar:2,blackHole:3},fe=o=>[1,3,5].map(t=>parseInt(o.slice(t,t+2),16)/255);function Ce({theme:o,base:t,feat:e}){let a=gt[o]??2,[A,s]=[fe(t),fe(e??t)];return a===0&&A[2]-A[0]<s[2]-s[0]&&([A,s]=[s,A]),{kind:a,c0:A,c1:s,seed:3.7*o}}function wt(o,t){let e=document.createElement("canvas");e.className="real",e.setAttribute("aria-hidden","true");let a=e.getContext("webgl2",{premultipliedAlpha:!0,alpha:!0,antialias:!1,preserveDrawingBuffer:!1}),A={ok:!1,on:!1,setOn(){},resize(){},begin:()=>!1,star(){},sun(){},planet(){}};if(!a)return A;let s=(p,w)=>{let i=a.createShader(p);if(a.shaderSource(i,w),a.compileShader(i),!a.getShaderParameter(i,a.COMPILE_STATUS))throw new Error(a.getShaderInfoLog(i));return i},n;try{if(n=a.createProgram(),a.attachShader(n,s(a.VERTEX_SHADER,ht)),a.attachShader(n,s(a.FRAGMENT_SHADER,xt)),a.bindAttribLocation(n,0,"p"),a.linkProgram(n),!a.getProgramParameter(n,a.LINK_STATUS))throw new Error(a.getProgramInfoLog(n))}catch(p){return console.warn("\u5199\u5B9E\u661F\u7403\u7684\u7740\u8272\u5668\u7F16\u4E0D\u8FC7\uFF0C\u7167\u65E7\u753B\u8D34\u7EB8\u98CE",p),A}a.useProgram(n);let v=a.createBuffer();a.bindBuffer(a.ARRAY_BUFFER,v),a.bufferData(a.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),a.STATIC_DRAW),a.enableVertexAttribArray(0),a.vertexAttribPointer(0,2,a.FLOAT,!1,0,0);let r=Object.fromEntries(["ctr","hsz","res","ext","type","kind","special","c0","c1","seed","L","rpx","alpha","spin","lay","spikes","lum","tw"].map(p=>[p,a.getUniformLocation(n,p)]));a.enable(a.BLEND),a.blendFunc(a.ONE,a.ONE_MINUS_SRC_ALPHA),t.after(e);let u=1,b=[1,1],k={ok:!0,on:!0};function E(p,w){u=Math.min(2,window.devicePixelRatio||1),e.width=Math.max(1,Math.round(p*u)),e.height=Math.max(1,Math.round(w*u))}function l(){return!k.ok||!k.on?!1:(a.bindFramebuffer(a.FRAMEBUFFER,null),b=[e.width,e.height],a.viewport(0,0,b[0],b[1]),a.clearColor(0,0,0,0),a.clear(a.COLOR_BUFFER_BIT),!0)}function x(p,w,i,I,g,P=u){a.uniform2f(r.res,b[0],b[1]),a.uniform2f(r.ctr,p*P,w*P),a.uniform1f(r.hsz,i*I*P),a.uniform1f(r.ext,I),a.uniform1f(r.rpx,i*P),a.uniform1i(r.type,g.type),a.uniform1i(r.kind,g.kind??0),a.uniform1i(r.special,g.special??0),a.uniform3fv(r.c0,g.c0),a.uniform3fv(r.c1,g.c1??g.c0),a.uniform1f(r.seed,g.seed??1),a.uniform3fv(r.L,g.L??[0,0,1]),a.uniform1f(r.alpha,g.alpha??1),a.uniform1f(r.spin,g.spin??0),a.uniform1f(r.lay,g.lay?1:0),a.uniform1f(r.spikes,g.spikes??0),a.uniform1f(r.lum,g.lum??1),a.uniform1f(r.tw,g.tw??1),a.drawArrays(a.TRIANGLE_STRIP,0,4)}let F=()=>e.width/u,J=()=>e.height/u;function T(p,w,i,I,g,P=1,$=1,G=1){let H=i*7;if(p<-H||w<-H||p>F()+H||w>J()+H)return;let S=Xe[I]??0,h=We(4.5,9.5,i);x(p,w,S===3?i*1.25:i,S===3?3:7,{type:2,special:S,c0:fe(g),alpha:P,lum:$*(1-.3*h),tw:G,spikes:S?.4:We(4.2,6.5,i)*.6})}function Z(p,w,i,I,g){let P=Xe[I]??0;P?x(p,w,i,P===3?3:4.5,{type:1,special:P,c0:fe(g),spikes:1}):x(p,w,i,4.5,{type:1,c0:fe(g),seed:3,spikes:1})}function de(p,w,i,I,g,P,$=0,G=!1){let y=i*1.2;if(p<-y||w<-y||p>F()+y||w>J()+y)return;let H=Math.hypot(g-p,P-w)||1;x(p,w,i,1.2,{type:0,kind:I.kind,c0:I.c0,c1:I.c1,seed:I.seed,L:[(g-p)/H,(P-w)/H,.25],spin:$,lay:G})}function N(p){k.on=!!p&&k.ok,e.hidden=!k.on,o.classList.toggle("real-on",k.on)}return e.addEventListener("webglcontextlost",p=>{p.preventDefault(),k.ok=!1,N(!1),k.onLost?.()}),N(!0),Object.assign(k,{setOn:N,resize:E,begin:l,star:T,sun:Z,planet:de})}function We(o,t,e){let a=Math.min(1,Math.max(0,(e-o)/(t-o)));return a*a*(3-2*a)}var we={1011:"data:image/webp;base64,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",1012:"data:image/webp;base64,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",1013:"data:image/webp;base64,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",1117:"data:image/webp;base64,UklGRkYGAABXRUJQVlA4WAoAAAAQAAAALwAALwAAQUxQSAsCAAABoHTb2qG7ntF+nrfOiW3bNptJz0nPtu307LTs5Nro35btnm3zq/d99sV3qt6qiJgAxBaBoMwiaAZXIgWuPNcAWpoEra6Rz0yEK0mCPi/TB34/FTVSAlFM/ZAVMuVv86DFCbD7TwaSDEw3IilKtM1NMrCqBV6BFlSDI6wE1mmBU6CFCOo/G1Jm9OEpcYU4TP7bG0mrZvbzaLgiRA4zZWbPM9BC8C4tG+2nbpB4irUMzBl4EC6aaufPLZe3N+qrRBLFLXrmDpW5SCIpJjAwf8rHalWiiNS+FsXC371EoySyhZ4xA88jiqLNN8GiGL9qLxJDLtAzrudeJPkUQ/80s1hvt4LkSjDfaIw+Bi7COprRogT+0hsa4RA945qlq6HIXYuTrMTiF41EconDPUxzGWmkt8ehyIcGz0ao7rkshqL7pwwZLIvxx04xRFq8Rp8hc8pHEpF8SLDSIgUuQQ1iSoP3LOQxIwO/GwCNoljCXDSz1B6AQ1SR5u9byGKkkSHlNGgcJNjOCml1VA1/89PmIpFEO3wWAv9vdVX47ggRxFYcYErSWLfnK20hiO/kFlNm9XyxAxIUKK7+I0xJWpWUTzeDQ6EC9zo9q5rng43gULBDh3fpq3heqA+HwhUjPmUgzfMkoChhgvHfMxi5D6oopcOs1ELYCCcoqcN8+plIUN4ES2bAocwKOJRbFfEBAFZQOCAUBAAAMBUAnQEqMAAwAD4xEohDIiEhFxwFmCADBLYAWI/s5Tjq8A/bH+MB1API56yD0AP2A9NT2Jv2Y/a74CP1i/+WcAdbP8b+mDtefWp+dEmtQboRiv/RaRt/d+MGmQfyT/O/cd8ZWch6I9gX+P/zD/N/2X92P79yEv6wMzM/bgOIHfzyMb4A9cJBPsaKlV1bCJiwFRImca6QCJTgc/SQ4F7tw1cxUKScIrl6dkiWAfhGfomeAAD+//Wuh06UUbqMnFH5D8n/MceElQzpDEfcRK0POlbUk1/GXLydQNeN0CFPHLq/6g2q7+4lf/Wcv+572BCmiPVEbb8/aHTBQbqVBw5msZdid57/S9Fd7ycibRzOT+/Y9n0ovo+NGk8qjKfJHG9m8oqvIpkM/yi1QFv9ZENNdddL9fyQVOZX/eGnlyCYsM4TH/BPlW9EF9vKH+yoabvh94n26fLc4rH7Yvg4sc062ehYi6bJLfGbfPVYRqe//zDk1yynehzbBdvgFxmFxX4ZGBOejvEqcSjOLzysTmj+tEmE+4i5uvNFhN4Tb4aL/6XDoHPaZVycQQ9Ob3dv3+YZbFz5VMVsPHG27VCwR6/f8THkwJV852bTBAhXLcNhubdOECh6eZt2tDqZH2apd3CCFxuI0+IXw1fcqH8G3wR2aC5anF583n0a2s14kL/A1JI49DTv9poQgEo1jrXiZEzAkzSXBY8yv9+B2+g3S/VFfrD8/P5eBn8GaEc1Xf/8JX/hPfkfr+cx/B55fK/s6Qmsr0KvI/kEaQgHmpzXTDx51FqWFt7oaeqVt1VcojnNAEWzNLlRMeqbaH0ZWfgVyHW49k1SJRMDfdWhCNfbndpZHPUyIYhprvQKA3Xf4cB9jOukJIlJg8juO5+r0Nx45dC05n8pmlvICwiGMZYY1eftyWQPp9EIGv+gezZz4Uu6lXfnCjrf7hH/+KgWxhJ/11/G223+803Z5PsWzX7kR/LdijMYNu9zf8R6UrRexPUvTMMGsko//kttheD+1/f5sC6tskleGRAv6SfP+jj+ZphLqFMFEChdXyw8F//xo1b0iwMkPJl2+NcA4YR7MZIk/SsaN/8AkfmIGzMZ3VuJyPXYAB8looiXHhUdfw/e/W88i5jI64cNPHy74TkgFPRLR6a2tNT3EuANMnKjDBwZzlEcQ6/HmSIq/QLETMP3eLaRB48RWGBiZn/tKfnVcscbJTqnG804+gKcixEHMEiPISvUEzUmHD7lZfuXKDtgB9n3UbBs9jtigHiYJn16vDOV3AXBxIlx0HeiO0/uNNThKhXZuupTQJC18xDEr41uTn13mnsLFrn6Bvx2ov8wSpmF4OyP/AHj/jQ0Hp+L8tj+nRN+/tVRndf0hUz+quhrtPbYScqHTAAA",1014:"data:image/webp;base64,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",1015:"data:image/webp;base64,UklGRvYKAABXRUJQVlA4WAoAAAAQAAAALwAALwAAQUxQSEcFAAABoLBt2zE3ntX9vN8kqaPatm3bjTOp29i2pm5YBc3Wts2wtt1GZTQIJ/MuwtmImAD8Pwn9uoPUSUDsEwGkRoR2Em1SJzB07gamTkQdTRjUmmHF1b4gNQIzKDOAQAQQwCpiVAsN0fKUNdSWGE0007q4VxjXqgFaLhU1sNEGgSFqMRgAIlA1AOjxvlveD5N4R6L9CrRL0GYMAiJWQkANMthPMnVZvdX9gc2ceUtFjodb0WAAEOBbUb0GaKpRFQET/EcenZz17uJ536WWrbs/saHo3u1agGmY6gIQke1tIXEyhMrAYNEiNWH7tWNvZd+PHZw+VQvvZpj1BybGAoAA62A4dAWrAsjXbc4T++SrJZyrSpcZBDYW663U77dvgA8BhM4H+i4yB0PFDFYOmBAednX23ScFvLi8cJnlxTm2zaxa9o3tM7VbEBHE0U3PjaTKCP16NbKyfhnv5ibLU3yVKuPuL1r9TuKj323e0NBWrUF1w9zrO2hCgyoSMG5tS758T+Jel2KFNFemik0+a5zgEdCot7Xpc9GI9Wj1cci0BV2Go1IiXduZGw0WK/n1p5xzrsq/9321Wf8vW4ZaGltNMwrSdr3Z33Xw3QlBncH+A4K+03AvA67a9KEoSVn2TspLb67usIknOiwVT185sPnl49tjQpd0fdiaqAIwmu103dlL/ic9PSlTUVr09NXmfZ29ON+yZrZZmnjPxxfJr04ifgNEEFXEWlhui7YuU3zL4VnZKp6d5BEz0PmOLP33vouxblyVkvSyd7tvHRg2WoKhwplWEruEn5euc7lCyXnOt629F4eWcF509kmm8ldS0lmNQxuBHm7NGAGE9u3ru3nHdH1+NDr5I1dxlZy/b2p5j/OiH+kyLv+emOZt+KEdNQ3RBwMgYH0C+u9KN3RVmkQrVSoVz913epfT6wuKEuX3++VFH64cNrq5Bpq+/aCB/5KW+UDm6XviuCT4u0rFVeXf1xw+ueWp5OG9nLtZXHbnpHvoT21M8ndiqJChuafQZnPIScvnvJRzrrj+4bDt7meFH9JeJJaW5ZyIsXxji1GB3mOwtA0YAIbJBnAIWBMb/ThfwUu+3so+Ldn7NO999pPHisJPN6IPJfeMkIR2hNF6PRAAEJxa6u2y3WfvE/+1QJbOP586fDNV+evRa0WWsvTe5uyJdslxvcbGGumgYoY+NrCOWb3VMfFXlrw4K/V9zEWb+7mvf+TK/kivPNra98be3hapE2JMiVUAxpb1q3/Qao+7Q4L0z8WdiSnPk0emyF/nZJefPnD5W9drDzu67J1mNaEhoWKCng3m7PaMXbL1R/7x93f3Hrw25XnR9xe5RYdDvhtEpU/bGTbfSRdVZZg7G/u8orx9zst+fLp4/9uHafd/pR14w33/uj7o5LC/HJcvEyBQFQh1XXQmHHCNcNv5Wn72pfR6ov0bfmBDjm+L9HW927bpglaoLqGHGLvdNrmue1+ec+3LjRtHH/w5EiERtVyl5zwUIFB1wMiy04CjDlsDUuX8SsbHE+K7d0NCWsJirFFXMAKh2oS2dpAEhvmFX1a+yX358OJ3zz2jhQ6OI/qAULME8cCmuwJiAuJzC37lJIak6IjHwLq7Jgg1Rfr2cN60Z01YCi+Uv/UK1wK0+6M2BYybqLctLj4srliVK0+IFIkEgGoDpOGkaxa7bU3Ycy6VXvWEABBqB4PEWtvc127axcvK3dswQm0Twb715J3O2yUZXOUDhtontLXWlMR7hx7jPIFIDUCY0bdV+LqJRtLfFmDqABIaYkzvBhjTE+pNAKkNAUQQBNQ4AFZQOCCIBQAAcB0AnQEqMAAwAD4tDoVCoYcbbAYAsS2AE6ZQeYpwzwQcvyY/sWnN7bDzAfrN6yXoN9AD9mfRm9gD9o/YA/U301/2j+B/9tf20+AD+J/13/t3kf8r/FXzd77Hkb2j2wDyK/af8dwg7V/9u3gnGfBc+vf5TvwtQK9C/yvnB/XPAG+cf2T2AP5T/P/+N/W/yA+kL9//63kj/Mv6x/0/8R8AP8d/o3+l/Oj/H/Ld60P2M9i79YSKg/KiWhx3sDlen8V3nHsFJ0JPmmlNqZxruvJq6IjyvZtgRy8ZKevi03G6U/XXhg1Q0LgSPykzP0uXhDN2R32AAAD+/fpbDfneyAgV30veLC9lJ+apcfe534c6qNrMHCc3FtVtd4trc3cQYDMKZLlnVtj3h232JoQBN0MdGAzIiQiELoNpQdnzHWK16fmjOW4qpQsQMeJpka7ws5Schi2tlGhuOrDIm1D+bDMs/fHpMoznbuZaSdIYlt3j/3/AdefZtzny//5zm95eWOO0bbpxf/974uRSdACy+HtPhA4pneOK8cwUcAnK0feEOdM4CbyAxRzvTsl6K3a6q2poC+W4ag46Zix3ftvevP7CTT+6vEqMEwunKfwRjg6FhIVMo+598E4XI+iChgle8S2L67ydFIqIs//0z2WGPk2FgN9kkYxZzJBdVaSesHyaTjNYNeinTJkowVdizzrVY1XJH/OHcQ2Pn3ENL///sRYsyBs1uNLrcu/YIQMlMpjn9KWRyW2IPeO35FM4CYrP+kVkAj8swOcdf7RKiCBapqwQHzvAsdAt9RCO5oWrLlGCnVMSd6B/ENEda5UT6s84vjpz5CbMi6e18Z/tLl7hUBFkbAYbE2FJ5Od3HEeUHaVT93CKRSIpG0Ct37Bw3wiqWE5RDJCPAeIfNk35bWBj2qua9wu2n2hlJn34TLl9qmUN9GJdcUIXu27jZO74PoapVbRN2mvLy7HAEvsc+RxcuexEWS7LYpdkRkzQmBweS2HLf5jE3oVJjByx4WPEqsuBbB3xGCGaanIFWb8U9estuzIoeqjhLD3bO0RLVPP8B8AFu2HWdsrdQoeVtuyvls13VBvH8APkRIPuol+lcIDtDMwiQx+C33jhwmN/B7RBxVwRbSD5mU+NXYKcoaeNTREK1ghfV3IdbSOQ2Rfe7/fQoCrcysXBxTQCnU7t43KwyoBlMXQcIUXMF7yu7tpG7F/8hwq3P9FMVQe6W/TO4ANEMrFUFhpd5qhzRZkkLGX65qM6G50WMM7E3XYEDebPoanJzx4pjcJju0QpqPpcwiHHfAWlqQSYm0emC62749nuk1IJ0MURZdMIeQKRSZ5MZQxL3nUO2LPFLt13+eNPudo0NWGChR2QmveHnXHXWZ6VoPbf43eJhw5A8inSR/0t+J3NPane6XjRoDlb2nlW2Klsr0dojNvy4szujr/HSDNlRchmf+NWk0JlqI19O5SlYIH4dXfNdmjvfc2ClmQLWIIWvsdwUbzuOWP8FfZ28ckY0/OCOQhW0wtKKlZKbS9mdZqiQajlnKJBeI8HxQ9AsehV6rYeBkfAPAyTc5oBRqYFIcb2SjUIBIL/meEzeOUQScRHERc3JEz2xKua3IbzKkdMs+3v7/S+sl1xWQd3O+O8T4Vths1TajbV+4N6f0irf8Vqxif8S64t7gHRv3iwiL+Z+FdymLmqQ7SRyKJ3ZUIEtiUQ1q2tT1/DlxXEzNr3zP4DBCFQ5upzrhNyi+V6tZ974WaQstdLR0OTVof7Bna/dco914xZA7pJkM7rVwFj9Zh3qHu5JT3xB1Rf0Mpv/wZC9V6wmFVWFLx+7bX+qefAQH5qDXEcx9Zi2cWoRMMEDVPP+Y3OwfrM9hdLTn91x+SF+35mCmtuirlGoAAA",1016:"data:image/webp;base64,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",1116:"data:image/webp;base64,UklGRjoFAABXRUJQVlA4WAoAAAAQAAAALwAALwAAQUxQSMQBAAABoLRtmyHJXtD7RUSPbdvYWTvbXM7Otu2VbXNp7m1bO3smI+IdnFMVGddExATgX6mrxSVoPBwqJoW+B2Bi0phwXqLKwc5P9aDjEVX4AgchJ54ctPvOvQYSiyjMp/1UIiLkf8SEQ6CikZb0zl/Q0Sgc9M7zZxuYOBQavqPjT240keTCVCakdx9rQsegpMwT70haToSKAoNpSdL7V/klBtEv6P+i43Do9AxG0/E/LW8XFpWWUsVve/tftBwCnZZWQ5nwf71/XVQkHZHcb+j/j57TodNRmEnHDJ1/WlZUGlrqvnU+E/7kcugURGEDE2bs/YdKosIp1PvqfWZ0XIEUBCvpmKX37yuIhMvzkj4bWj8LJpTBSLoAvFwEEkbEnGTC7BPfDjqMRqNPzgewXA0JY9CRPxnQ86ZBWIUZtCHIz/kCQY7ShfkS7uy/4nMwHA71NZTGCJ+EeZcnkEFr2hDObRUJo6TcbW8DJOwMEwa5MJdJdpZXy2gVSKT4E7psfMKeMAit0N1Zl5lPuAQa4Q1m0SeZOMeTWkkKojDO0rr/tXTLjULanU8ww0s9AUlLI3fzjbfu/X1kQGFoQeoGGWvEKErJfytBQFZQOCBQAwAA0BIAnQEqMAAwAD4xFIhDIiEhFVquACADBLYAYoXExM+dM4BMHepj899wGQdz1X1APVG9AD9gPSl/Zn4JP19/bP2mP//TkPweP3SgHgi/yngAyEn+Z1KH+A9MH+9/nnnT+cf9j7gv8V/lP+O+4XkFP2AanLAmEIOEQl5AOVadfrvqSBQHiWyyztOTaGLUY9QRl7IPFNRwSdZJVXbtVzSAAP7/YBoT/+bS/4G19Ryd4FzWS9B/NOjAVSSghisi+mChKt+KJ4U+X+HadYFSW/On4B7plrwyb4FgWwh7PURaHOKil9eBXcz1qmlefH+OAKxk5SSn44yWrW0JBRRQVb9f88SUmvsCQ5T7FB9sZJir2scDXHVDlWG3vjWz//hkvd6dzfV+vWO1EpRjxYfz+5/5P8dAWGg7Dlndr1ML9qkVP7DAlUkHkZetf9KDBv//UvsSwiz//4nJm9YUx+pTT76H8tM/+GmthDEMFx/BhOT90yWB0NjiMHfE/soUAlxv/opLjeggv3MD/lV/pZn/n4isW4I45oDDgTO2TRJcsUEMrragA26eXyGbu2exZAMMet4A3j0q6FZtzCu+aCehvVUO785Qvz/Fy0oLT3bmVHchSoV/QtGxgly1Oj1RXvINmD1d5zoeL1DSOs85+kyNPOmEhMQBwYVRyJU92ym03G3++V/jIYV+DXzyvxqtNYq0fR5dfVBpPBiE0Rz9iROhc75AxbH2GGWfn8OwAOKeqmpYQuN5w8TahLILQiXizP/R+tGg+LO3ijyyt0sMkd336Q/p1bWRRTP7SkH7XBulP6SvYFBeGe//iWoQxzl1mn/s/ZGmkN6te+8m/oddxUYmSnkgftXjUHQ/vTeu4gx4cL7l1q5zfvj9/EAOrDC+i62EvDO+sa2Ddj1aJKGxXzFvxxn5P63f1E5YPoC5at9zYhje+fFROK2DLhQoSv6Hb3hajAgaCZncVhK3C5I70PWDVFSwR5lqby6cA6/anRLr//nwWLOuuhU011+/uGTcakjOdDrthTuHV/lUkxeRu+Rjghpv4IZHfPf91Fzc2MD4JHs+bD/7iXe2S+jp0o9dh7r8oGaQ8mJVgZh+vRxtzBi3YS5moIcE29mAyALGgKaavMAAAAA=",1121:"data:image/webp;base64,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"};var ke={O:"#7fb0ff",B:"#a8c8ff",A:"#e4ecff",F:"#fff2cf",G:"#ffd76a",K:"#ffad5a",M:"#ff7f61",redGiant:"#ff7f61",yellowGiant:"#ffd76a",whiteGiant:"#e4ecff",blueGiant:"#6c9cff",whiteDwarf:"#ffffff",neutronStar:"#bf9bff",blackHole:"#0b1622"},kt={M:[.787,.893],K:[.893,.965],G:[.965,1.044],F:[1.044,1.132],A:[1.132,1.398],B:[1.398,2.023],O:[2.024,2.511],redGiant:[.834,1.117],yellowGiant:[1,1.3],whiteGiant:[1.3,1.7],blueGiant:[1.653,2.661],whiteDwarf:[.275,.472],neutronStar:[.618,.786],blackHole:[.167,.212]},se=["M","K","G","F","A","B","O"],Oe=["#ff5a4a","#5f95ff"],Mt=(o,t,e)=>`#${[1,3,5].map(a=>Math.round(parseInt(o.slice(a,a+2),16)*(1-e)+parseInt(t.slice(a,a+2),16)*e).toString(16).padStart(2,"0")).join("")}`;function Ot(o){let t=be(o),[e,a]=kt[t]??[0,1],A=Math.min(1,Math.max(0,(o.dysonLumino-e)/(a-e))),s=ke[t],n=se.indexOf(t);if(n>=0){let v=A-.5,r=v<0?n>0?ke[se[n-1]]:Oe[0]:n<se.length-1?ke[se[n+1]]:Oe[1];s=Mt(s,r,Math.abs(v))}return{col:s,lum:.55+.5*A,u:A}}var Ke={1011:"#e3eaf3",1012:"#a4afbd",1013:"#45a083",1117:"#a9b53a",1014:"#b089d0",1015:"#7dd3cc",1016:"#55555c",1116:"#ddc055",1120:"#cfd8e3",1121:"#9fb3c8"},Ze=Object.fromEntries(Object.entries(Ke).map(([o,t])=>{let[e,a,A]=[1,3,5].map(n=>parseInt(t.slice(n,n+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4),s=.2126*e+.7152*a+.0722*A;return[o,s>.6?"lt":s<.12?"dk":""]})),Et=(o,t="")=>`<i class="rt${Ze[o]?` ${Ze[o]}`:""}${t?` ${t}`:""}" style="--c:${Ke[o]??"#888"}" aria-hidden="true"></i>`,B=o=>Math.round(o*100)/100,M=([o,t])=>`${B(o)} ${B(t)}`,Me=o=>[10*Math.cos(o*Math.PI/180),10*Math.sin(o*Math.PI/180)],Pe=(o,t)=>[(o[0]+t[0])/2,(o[1]+t[1])/2];function Pt(o,t){if(!o.length)return`L${M(t)}`;let e="";for(let a=0;a<o.length;a++)e+=`Q${M(o[a])} ${M(a===o.length-1?t:Pe(o[a],o[a+1]))}`;return e}function U(o,t,e){let a=((t-o)%360+360)%360>180?1:0;return`M${M(Me(o))}A10 10 0 ${a} 1 ${M(Me(t))}${Pt(e,Me(o))}Z`}function W(o,t,e=.8){let a=Math.sqrt(100-o*o),A=Math.sqrt(100-t*t);return`M${M([-a,o])}Q${M([0,o+e])} ${M([a,o])}A10 10 0 0 1 ${M([A,t])}Q${M([0,t+e])} ${M([-A,t])}A10 10 0 0 1 ${M([-a,o])}Z`}function O(o){let t=o.length,e=`M${M(Pe(o[t-1],o[0]))}`;for(let a=0;a<t;a++)e+=`Q${M(o[a])} ${M(Pe(o[a],o[(a+1)%t]))}`;return`${e}Z`}var c=(o,t,e,a=e)=>`M${M([o-e,t])}a${B(e)} ${B(a)} 0 1 0 ${B(2*e)} 0a${B(e)} ${B(a)} 0 1 0 ${B(-2*e)} 0Z`,le=(o,t,e,a)=>`M${M([o,t-a])}L${M([o+e,t])}L${M([o,t+a])}L${M([o-e,t])}Z`,Rt=2.2,Je={1:{b:"#4ba6ea",f:[["#86cf5e",U(-40,65,[[2.5,6],[0,1.5],[3.5,-4]])+O([[-6.5,2],[-2.5,1.5],[-2.5,5.5],[-6,6]])]]},2:{b:"#f2884a",f:[["#ffc68e",W(-4.8,-1.8)+W(2.6,4.8)],["#d8463a",c(3.6,.6,2.3,1.3)]]},3:{b:"#eabf62",f:[["#fff1c8",W(-6.4,-4.6,.6)+W(-1.2,.9)+W(3.8,5.8)]]},4:{b:"#5ccfdc",f:[["#cdf5f8",W(-4.2,-1.6,.7)+W(2,4.2,.7)]]},5:{b:"#6b9cf2",f:[["#c8dcfd",W(-5.2,-2.6,.7)+W(1.6,3.6,.7)],["#3e69cf",c(-2.2,6,2,1.2)]]},6:{b:"#f6ab4a",k:[["#d9772c","M-7 -0.8Q-3.5 -3 0 -0.8T7 -0.8M-5 4.4Q-2.5 2.2 0 4.4T5 4.4"],["#d9772c","M-2.6 -5.6Q0 -7.4 2.6 -5.6",1]]},7:{b:"#b79c8c",f:[["#f7f8fc",U(-150,-30,[[4,-3.6],[-4,-3.6]])+U(15,95,[[-.5,6.5],[3,3],[7,2]])],["#80695f",O([[-6.4,.6],[-2,-.4],[-1,3.4],[-5,4.6]]),1]]},8:{b:"#34a65b",f:[["#3fcac2",U(115,205,[[-4.5,-1],[-2.5,4.5]])],["#9ddc5c",c(4,-1.6,1.8)+c(2.6,4.6,1.5)+c(6.4,3,1.1),1]]},9:{b:"#6d2d2a",f:[["#ff8b2c",U(35,145,[[-3.5,4.4],[3.5,4.2]])],["#ffd54a",c(1.4,7.2,1.3),1]],k:[["#ff8b2c","M-1.4 4.6L2 1.6L0.2 -1.6L3.8 -5.4"]]},10:{b:"#daeffd",f:[["#56ace8",U(0,115,[[-3,6],[0,2],[4,0]])+O([[-7,0],[-3.6,.4],[-3.8,3.6],[-6.8,3.6]])]]},11:{b:"#dcc49c",f:[["#b59c75",c(3,2.2,2.6)+c(-4.2,4.2,1.7)+c(4.4,-5,1.4)+c(-.6,7,1.1)]]},12:{b:"#c9824b",f:[["#f0ca8e",U(-50,50,[[4.5,4],[1,1],[4,-4]])+O([[-7,2],[-3.5,2.4],[-3,5.6],[-6.4,5.4]])],["#955634",c(4.6,.4,1.2)+c(-1.2,-1,1.1)+c(.2,6.2,1.2),1]]},13:{b:"#6a6068",f:[["#ebdd3a",U(95,205,[[-6,-1],[-3,2],[-1.5,6.5]])+c(4.4,.6,1.9)+c(2.6,-5.4,1.2)]]},14:{b:"#df5a3e",f:[["#4ea0e2",U(20,110,[[-1,6.5],[2.5,3.5],[6.5,1.8]])],["#a83429",c(-4.8,2,1.7)+c(4,-4.6,1.5)+c(.6,-.6,1.2),1]]},15:{b:"#a7db5d",f:[["#77bf49",O([[1.6,-6.8],[6,-5],[6.2,-1.6],[2.4,-2.2]]),1],["#57b0ec",O([[.6,2],[5,.8],[6.8,4.2],[3.6,7],[.4,5.6]])+c(-5.6,.8,1.5)]]},16:{b:"#3a84e0",f:[["#f6d77a",c(4.2,-3.6,1.8)]],k:[["#82caf8","M-6.6 1.6Q-3.3 -0.6 0 1.6T6.6 1.6"],["#82caf8","M-4 6Q-2 4 0 6T4 6",1]]},17:{b:"#3c3e4a",f:[["#f6f2e7",U(-30,95,[[0,7],[-1,1.5],[4,-3]])+c(-5.2,3.4,1.8)],["#8fd4f0",c(4.6,2.6,1.4),1]]},18:{b:"#58b3ee",f:[["#f79cc3",U(-75,50,[[2,5],[-.5,0],[1.5,-6]])+O([[-6.8,2.4],[-2.8,3],[-3,7],[-6,6.6]])],["#ffe1ed",c(5,-1,1.3)+c(-4.6,4.8,1),1]]},19:{b:"#d8a283",f:[["#9b6a52",c(-5.6,-3,1.2)+c(6.4,-3.6,1.2)+c(4.4,6.4,1.2),1]],k:[["#fff3e6","M-0.6 1.2A1.2 1.2 0 0 1 1.8 1.2A3.4 3.4 0 0 1 -5 1.2A5.6 5.6 0 0 1 6.2 1.2"]]},20:{b:"#f4e8ed",f:[["#d8355a",O([[0,-1],[4.6,-2.6],[6.4,1.4],[2.6,4.2],[-.6,2.6]])+c(-3.6,5.4,1.7)+c(5,-5.6,1.1)]]},21:{b:"#e98ea7",f:[["#ffd6e1",W(-3.2,1.4)+W(4.4,6.4,.6)]]},22:{b:"#ecc54d",f:[["#86bd43",c(3.6,-3,2.2)+c(5.4,2.8,1.8)+c(-1,5.2,2)+c(-5.6,2.8,1.4)],["#58b2ea",c(1.6,1.2,1.4),1]]},23:{b:"#4d3b53",f:[["#ff9c3a",le(3.2,.6,2,3.2)+le(-3.8,4,1.5,2.4)+le(3.4,-5.6,1.1,1.7)],["#ffd66b",le(0,6.6,1,1.5),1]]},24:{b:"#a8bbf3",f:[["#f7f9ff",U(-85,30,[[4,3],[0,0],[-1,-6]])+c(-5,4.6,1.6)]],k:[["#6a7fd9","M-6.4 0.6L-3 2L-1.2 5.8L2.4 6.4"]]},25:{b:"#45b08e",f:[["#a87ce2",O([[-1.6,-.4],[3.6,-2.4],[6.8,1.6],[3.4,6.8],[-1.4,4.4]])],["#d6f26a",c(-5.4,2.8,1.4)+c(1.4,-6.2,1.1),1]]}};function Zt(o,t,e=0,a=0){let A=Je[o.theme]??{b:"#999"},s=t<8,n=`<circle r="10" fill="${A.b}"/>`;for(let[v,r,u]of A.f??[])s&&u||(n+=`<path d="${r}" fill="${v}"/>`);for(let[v,r,u]of A.k??[])s&&u||(n+=`<path d="${r}" fill="none" stroke="${v}" stroke-width="${Rt}" stroke-linecap="round" stroke-linejoin="round"/>`);return`<g transform="translate(${B(e)} ${B(a)}) scale(${B(t/10)})">${n}</g>`}var Ee=new Map;function Gt(o){if(!Ee.has(o)){let t=Je[o]??{b:"#999999"};Ee.set(o,Ce({theme:o,base:t.b,feat:t.f?.[0]?.[0]??t.k?.[0]?.[0]??t.b}))}return Ee.get(o)}function Ge(o,t,e,a=0){let A=2*Math.PI/e,s=o*Math.sin(A/2),n=t-o*Math.cos(A/2),v=B((s*s+n*n)/(2*n)),r=b=>M([o*Math.cos(b),o*Math.sin(b)]),u=`M${r(a)}`;for(let b=1;b<=e;b++)u+=`A${v} ${v} 0 ${n>s?1:0} 1 ${r(a+b*A)}`;return`${u}Z`}function re(o,t,e,a){let A=e*Math.PI/180,s=[o*Math.cos(A),o*Math.sin(A)],[n,v]=a?[[-s[0],-s[1]],s]:[s,[-s[0],-s[1]]];return`M${M(n)}A${o} ${t} ${e} 0 0 ${M(v)}`}var Bt={O:{b:"#5c9aff",c:"#bcd6ff",l:"#dfeaff",br:6},B:{b:"#8cb6ff",c:"#cfe1ff",l:"#ebf2ff",br:6.2},A:{b:"#eaf0ff",c:"#bccffa",l:"#ffffff",br:6.4},F:{b:"#fff1c8",c:"#ffd98a",l:"#ffffff",br:6.5},G:{b:"#ffc93a",c:"#ffe58c",l:"#fff4c6",br:6.7},K:{b:"#ff9c42",c:"#ffcd92",l:"#ffe3c0",br:6.9},M:{b:"#ff6c50",c:"#ffae98",l:"#ffd2c4",br:7.1}},Lt={redGiant:{o:"#ffc6b6",c:"#ff8f74",b:"#f25a44",s:"#cf3f2e"},yellowGiant:{o:"#fff0bb",c:"#ffd66a",b:"#ffbf2a",s:"#ec9a17"},whiteGiant:{o:"#e6edff",c:"#bfd0fb",b:"#f4f7ff",s:"#d3def9"},blueGiant:{o:"#c4d9ff",c:"#86adff",b:"#4a82f4",s:"#2f63d6"}},yt=o=>O([[-6.4,.2],[-1.6,.6],[-.6,5.6],[-5.2,6.6]])+(o?c(4.6,-.6,2.2):"")+(o>1?c(2.6,5.4,1.5):"");function St(o,t){let e=(l,x)=>`<path d="${x}" fill="${l}"/>`,a=(l,x,F)=>`<path d="${x}" fill="none" stroke="${l}" stroke-width="${F}" stroke-linecap="round"/>`,A=(l,x)=>`<g transform="scale(${B(l/10)})">${x}</g>`,s=Bt[o];if(s){let l=t?s.br:s.br-.6,x=e(s.c,c(0,0,10))+e(s.b,c(0,0,l));return t&&(x+=A(l,e(s.l,U(5,95,[[-1,5.6],[5.4,.6]])+(t>1?c(-3.4,3.6,1.5):"")))),{s:x,out:[[c(0,0,10),0]],br:l}}let n=Lt[o];if(n){let l=t?5.6:5.4,x=e(n.o,c(0,0,10))+e(n.c,c(0,0,7.8))+e(n.b,c(0,0,l));return x+=A(l,e(n.s,yt(t))),{s:x,out:[[c(0,0,10),0]],br:l}}if(o==="whiteDwarf"){let l="M0 -9.2L0 -5M0 9.2L0 5M-9.2 0L-5 0M9.2 0L5 0",x=Ge(4.2,6.4,8,Math.PI/8);return{s:a("#a9c7ff",l,t?1.8:2.2)+e("#c8dcff",x)+e("#ffffff",c(0,0,4.4)),out:[[l,t?1.8:2.2],[x,0]],br:t?4.4:0}}if(o==="neutronStar"){let l=58*Math.PI/180,x=`M${M([-8.4*Math.cos(l),8.4*Math.sin(l)])}L${M([8.4*Math.cos(l),-8.4*Math.sin(l)])}`,F=Ge(4.6,6.6,8),J=t?2.8:3;return{s:a("#d6c3ff",x,J)+e("#c3a3ff",F)+e("#9a6cff",c(0,0,4.6)),out:[[x,J],[F,0]],br:t?4.6:0}}let[v,r,u]=[8.8,3,-18],b=t?2.2:2.8,k=c(0,0,t?5.8:5.4),E=a("#ff9a45",re(v,r,u,!1),b)+`<path d="${k}" fill="#0b1622" stroke="#ffc46e" stroke-width="${t?1.8:1.6}"/>`+a("#ff9a45",re(v,r,u,!0),b);return t>1&&(E+=a("#ffd58a",re(v,r,u,!0),1)),{s:E,out:[[k,0],[`${re(v,r,u,!1)}${re(v,r,u,!0).replace("M","L")}`,b]],br:0}}function Kt(o,t,{tier:e=t<7?0:t<12?1:2,edge:a=0,shine:A=e>0}={}){let{s,out:n,br:v}=St(o,e),r=a*10/t,u=a?`<g class="ol" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">${n.map(([l,x])=>`<path d="${l}" stroke-width="${B(x+2*r)}"${x?"":' fill="currentColor"'}/>`).join("")}</g>`:"",[b,k]=[B(-v*.32),B(-v*.36)],E=A&&v?`<ellipse class="shine" cx="${b}" cy="${k}" rx="${B(v*.34)}" ry="${B(v*.22)}" transform="rotate(-35 ${b} ${k})"/>`:"";return`<g transform="scale(${B(t/10)})">${u}${s}${E}</g>`}var Jt=o=>we[o]?`<img class="ri" src="${we[o]}" alt="" aria-hidden="true">`:Et(o),ce=o=>o.toFixed(1),qt=(o,t,e="bean")=>{let[a,A]=[ce(-o*.32),ce(-o*.36)];return`<circle class="${e}" r="${ce(o)}"${t?` fill="${t}"`:""}/><ellipse class="shine" cx="${a}" cy="${A}" rx="${ce(o*.34)}" ry="${ce(o*.22)}" transform="rotate(-35 ${a} ${A})"/>`},Qt=o=>o==="whiteDwarf"||o==="neutronStar"||o==="blackHole",Vt=o=>{let t=Math.min(2.4,Math.pow(Math.max(.3,o.radius),.4));return Qt(be(o))?Math.max(4.8,4.8*t):4*t};export{Lt as GIANT_STAR,ke as KIND_COLOR,it as RARE_ITEM,j as SKY,qt as bean,bt as createNebula,wt as createReal,Vt as dotR,yt as giantSpot,Zt as glyphSvg,Qt as iconKind,Jt as itemMark,Gt as lookOf,Kt as starSvg,Ot as starTone,Et as tile};
