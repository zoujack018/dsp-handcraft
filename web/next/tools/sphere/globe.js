// 能转的戴森球（WebGL2）。两种画法：白天是图纸（透明底、平涂、背面淡），夜里（look.space）中间有恒星、壳上有花纹、亮处发光。两种都是球不透明、别处透明，底下的格子由页面铺。
// 每层绕自己的轴转，快慢照游戏（越靠里越快），所以两层反着转的花纹会一直变。
// 坐标照游戏的左手系：屏幕右 = x·cos + z·sin，看过去是正的（「生日快乐」那颗球验过）
import { repeats, shellMaps } from './motifs.js';
import { modelOf } from './mesh.js';

// onPaper：白纸上画线、画点，太浅的先抽掉一部分白，再压深到看得清：白、浅灰、中灰分得开，浅粉还是粉
const HEAD = '#version 300 es\nprecision highp float;\nvec3 onPaper(vec3 c, float most){ c-=(1.-most)*min(c.r,min(c.g,c.b)); return c*min(1.,most/max(.001,dot(c,vec3(.3,.59,.11)))); }\n';
const TURN = `uniform vec4 uRot; uniform vec2 uSpin; uniform vec4 uCam; uniform vec4 uView; uniform float uR;
vec3 spun(vec3 p){ return vec3(uSpin.x*p.x-uSpin.y*p.z, p.y, uSpin.y*p.x+uSpin.x*p.z); }
vec3 tilt(vec3 v){ vec3 t=2.*cross(uRot.xyz,v); return v+uRot.w*t+cross(uRot.xyz,t); }
vec3 seen(vec3 w){ float t=w.z*uCam.x-w.x*uCam.y; return vec3(w.x*uCam.x+w.z*uCam.y, w.y*uCam.z+t*uCam.w, t*uCam.z-w.y*uCam.w); }
vec4 clip(vec3 s){ float w=s.z+uView.z; return vec4(s.x*uView.x, s.y*uView.y, (w-uView.w)/(uView.z+1.2-uView.w)*2.*w-w, w); }`;
const SHELL_V = `${HEAD}${TURN} layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in vec3 g; out vec3 vC,vG,vP,vN,vS;
void main(){ vC=c; vG=g; vP=p; vec3 w=tilt(spun(p)); vN=seen(w); vS=seen(w*uR); gl_Position=clip(vS); }`;
// 以随球层自转的球面坐标平铺，边框两边的纹路对得上。经度接缝处使用连续的梯度。
const SHELL_F = `${HEAD}uniform vec4 uView; uniform float uSpace,uHas; uniform vec3 uPaper,uStar,uSky; uniform sampler2D uPaint;
uniform highp sampler2DArray uPatterns;
uniform float uDetail,uFaint;
const vec2 repeatCount[7]=vec2[7](${repeats.map(([x,y])=>`vec2(${x}., ${y.toFixed(4)})`).join(',')});
in vec3 vC,vG,vP,vN,vS; out vec4 o;
float pattern(vec3 p, int id) {
  vec2 uv=vec2(atan(p.z,p.x)/6.2831853+.5, .5-asin(clamp(p.y,-1.,1.))/3.14159265);
  vec2 dx=dFdx(uv), dy=dFdy(uv), scale=repeatCount[id];
  dx.x-=round(dx.x); dy.x-=round(dy.x);
  float trace=textureGrad(uPatterns,vec3(uv*scale,float(id)),dx*scale,dy*scale).r;
  return trace*(1.-smoothstep(.92,1.,abs(p.y)));
}
void main(){
  vec3 n=normalize(vN), eye=normalize(-vec3(vS.xy,vS.z+uView.z)); float face=dot(n,eye); bool outer=face>0.;
  float stripe=uDetail>.5 ? pattern(normalize(vP),clamp(int(vG.z+.5),0,6)) : 0.;
  vec3 c=vC; float hot=0.;
  if(uHas>.5 && outer){ vec2 q=vec2(fract(atan(vP.z,vP.x)/6.2831853+1.), .5+asin(clamp(vP.y,-1.,1.))/3.14159265); vec4 t=texelFetch(uPaint,ivec2(min(q*vec2(240.,120.),vec2(239.,119.))),0); if(t.a>0.){ hot=t.a>.5?1.:0.; c=mix(c,t.rgb,min(1.,t.a>.5?(t.a*255.-127.)/127.:t.a*255./127.)); } }
  if(uSpace<.5){
    float near=clamp(abs(vN.z),0.,1.);
    vec3 f=outer?mix(c,uPaper,.06+.16*(1.-near)):mix(c,uPaper,.64);
    vec3 pen=mix(uPaper,vec3(.05,.12,.2),smoothstep(.32,.62,dot(f,vec3(.25,.6,.15))));
    o=vec4(mix(f,pen,stripe*(outer?.32:.1)*(1.-.62*uFaint)),1.); return;
  }
  float pat=.72+stripe*1.15;
  float rim=pow(1.-abs(face),3.);
  if(outer) o=vec4(c*pat*(.62+.38*abs(face))*(1.+.75*hot)+c*rim*.5+vec3(.04)*rim, 1.);
  else { vec3 lit=mix(c,uStar,.55); o=vec4(mix(uSky,lit*pat,.26+.3*abs(face)),1.); }
}`;
const LINE_V = `${HEAD}${TURN} uniform vec2 uPx; uniform float uWide,uMin; layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec2 e; layout(location=3) in vec3 c; out vec3 vC; out float vN,vX;
void main(){ vC=c; vec3 wa=tilt(spun(a)), wb=tilt(spun(b)), A=seen(wa*uR*1.0012), B=seen(wb*uR*1.0012); vec4 p=clip(A), q=clip(B); vec2 d=(q.xy/q.w-p.xy/p.w)*uPx; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.);
  vec4 r=e.x<.5?p:q; float w=max(uMin,uWide*uView.y*uPx.y/r.w); vX=e.y*w; r.xy+=vec2(-d.y,d.x)*e.y*w/uPx*r.w; r.xy+=d*(e.x-.5)*w*.8/uPx*r.w; r.z-=.0012*r.w; vN=dot(normalize(seen(e.x<.5?wa:wb)),normalize(-vec3(A.xy,A.z+uView.z))); gl_Position=r; }`;
const LINE_F = `${HEAD}uniform float uSpace,uFaint; uniform vec3 uPaper,uInk,uSky; in vec3 vC; in float vN,vX; out vec4 o;
void main(){ bool outer=vN>0.; if(uSpace<.5){ o=vec4(outer?mix(mix(onPaper(vC,.42),uInk,.3),vC,uFaint):mix(onPaper(vC,.5),uPaper,.5),1.); return; } o=vec4(outer?vC*1.12+vec3(.05):mix(uSky,vC,.42),1.); }`;
const DOT_V = `${HEAD}${TURN} uniform vec2 uPx; uniform float uWide; layout(location=0) in vec3 p; layout(location=1) in vec3 c; out vec3 vC; out float vN;
void main(){ vC=c; vec3 w=tilt(spun(p)), s=seen(w*uR*1.0018); vec4 r=clip(s); vN=dot(normalize(seen(w)),normalize(-vec3(s.xy,s.z+uView.z))); float z=2.*uWide*uView.y*uPx.y/r.w; gl_PointSize=max(z,1.); r.z-=.002*r.w; if(z<2.6) r=vec4(0.,0.,3.,1.); gl_Position=r; }`;
const DOT_F = `${HEAD}uniform float uSpace,uFaint; uniform vec3 uPaper,uInk,uSky; in vec3 vC; in float vN; out vec4 o;
void main(){ vec2 d=gl_PointCoord*2.-1.; if(dot(d,d)>1.) discard; bool outer=vN>0.; o=vec4(uSpace<.5?(outer?mix(mix(onPaper(vC,.42),uInk,.3),vC,uFaint):mix(onPaper(vC,.5),uPaper,.5)):outer?vC*1.3+vec3(.12):mix(uSky,vC,.45),1.); }`;
// 戴森云的帆：小亮点叠着加，密的地方更亮
const SAIL_V = `${HEAD}${TURN} uniform float uSpace,uDpr; layout(location=0) in vec3 p; layout(location=1) in vec3 c; out vec3 vC; out float vF;
void main(){ vC=c; vec3 s=seen(tilt(spun(p))*uR); vec4 r=clip(s); vF=clamp(.78-s.z*.42,.3,1.2); gl_PointSize=(uSpace<.5?1.9:1.7)*uDpr*uView.z/r.w; gl_Position=r; }`;
const SAIL_F = `${HEAD}uniform float uSpace; uniform vec3 uPaper; in vec3 vC; in float vF; out vec4 o;
void main(){ vec2 d=gl_PointCoord*2.-1.; if(dot(d,d)>1.) discard; o=uSpace<.5?vec4(mix(uPaper,onPaper(vC,.6),clamp(vF*1.1,.4,1.)),1.):vec4(vC*vF*.62,1.); }`;
const FULL_V = `${HEAD}out vec2 q; void main(){ q=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(q*2.-1.,0.,1.); }`;
const SKY_F = `${HEAD}uniform float uSpace; uniform vec3 uPaper,uSky; out vec4 o; void main(){ o=vec4(uSpace<.5?uPaper:uSky,0.); }`;
const SUN_V = `${HEAD}uniform vec4 uView; uniform vec2 uSun; out vec2 q; void main(){ q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1., gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.); float w=uView.z; gl_Position=vec4(q.x*uSun.x*w,q.y*uSun.y*w,(w-uView.w)/(uView.z+1.2-uView.w)*2.*w-w,w); }`;
const SUN_F = `${HEAD}uniform float uSpace; uniform vec3 uPaper,uInk,uStar; in vec2 q; out vec4 o;
void main(){ float r=length(q); if(uSpace<.5){ if(r>.2) discard; o=vec4(r>.15?uInk:uPaper,1.); return; } float core=smoothstep(.17,.1,r), glow=.022/(r*r+.012)*smoothstep(1.,.25,r); o=vec4(mix(uStar,vec3(1.),.6)*core*1.4+uStar*glow*.55,1.); }`;
const BLUR_F = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut; in vec2 q; out vec4 o; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-6;i<=6;i++){ float k=exp(-float(i*i)/14.); vec3 c=texture(uTex,q+uStep*float(i)).rgb; s+=max(c-uCut,0.)*k; w+=k; } o=vec4(s/w,1.); }`;
// 夜里照 uSky 那么深的底算好颜色，再把底扣掉：球上不透明，光晕越亮越不透明，盖在 uSky 上和原来一样，盖在格子上格子透得出来
const MIX_F = `${HEAD}uniform sampler2D uTex,uGlow,uWide; uniform float uSpace; uniform vec3 uSky; in vec2 q; out vec4 o; void main(){ vec4 c=texture(uTex,q); if(uSpace<.5){ o=c; return; } vec3 g=texture(uGlow,q).rgb*.26+texture(uWide,q).rgb*.28; vec3 r=1.-(1.-min(c.rgb,1.))*(1.-min(g,1.)),d=(r-uSky)/(1.-uSky); float a=max(c.a,max(d.r,max(d.g,d.b))); o=a>.002?vec4((r-uSky*(1.-a))/a,a):vec4(0.); }`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** 一打开从哪边看：平着正对赤道上的经度 124（画的主角、字都朝这边，src/sphere/designs/canvas.js 的 FRONT） */
export const YAW = ((124 + 90) * Math.PI) / 180;

/** cv 是 canvas 或 OffscreenCanvas。回 { set, frame, size, view, look } */
export function createGlobe(cv) {
  const gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2');
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  const build = () => ({ shell: program(SHELL_V, SHELL_F), line: program(LINE_V, LINE_F), dot: program(DOT_V, DOT_F), sail: program(SAIL_V, SAIL_F), sky: program(FULL_V, SKY_F), sun: program(SUN_V, SUN_F), blur: program(FULL_V, BLUR_F), mix: program(FULL_V, MIX_F) });
  let P = build(), maps = shellMaps(gl), empty = gl.createVertexArray(), lost = false, shown = null;
  // 显卡重启过：画法、图形全部重来
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  cv.addEventListener('webglcontextrestored', () => { lost = false; P = build(); maps = shellMaps(gl); empty = gl.createVertexArray(); parts = []; rings = []; rt = null; const [w, h] = [W, H]; W = H = 0; api.size(w / dpr, h / dpr, dpr); api.set(shown); api.back?.(); });
  const pack = (data, parts) => {
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), stride = parts.reduce((a, b) => a + b, 0) * 4;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let at = 0;
    parts.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at); at += n * 4; });
    gl.bindVertexArray(null);
    return { vao, buf };
  };
  let model = null, parts = [], rings = [], W = 0, H = 0, dpr = 1, rt = null;
  const free = (keep = new Set()) => { for (const l of parts) { if (keep.has(l)) continue; for (const k of ['shells', 'lines', 'dots']) { gl.deleteVertexArray(l[k].vao); gl.deleteBuffer(l[k].buf); } if (l.tex) gl.deleteTexture(l.tex); } for (const l of rings) { gl.deleteVertexArray(l.pack.vao); gl.deleteBuffer(l.pack.buf); } parts = []; rings = []; };
  function target(w, h, samples) {
    const fb = gl.createFramebuffer(), all = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    if (samples) for (const [fmt, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); all.push(() => gl.deleteRenderbuffer(r)); }
    let tex = null;
    if (!samples) { tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); }
    return { fb, tex, w, h, drop: () => { all.forEach((f) => f()); if (tex) gl.deleteTexture(tex); gl.deleteFramebuffer(fb); } };
  }
  const api = {
    look: { space: false, paper: '#fbfcfc', ink: '#10263f', star: [1, 0.84, 0.6], sky: '#121212' },
    /** 换一颗；不给就清空 */
    set(sphere) {
      shown = sphere ?? null;
      if (lost) return model;
      model = sphere ? modelOf(sphere, new Map(parts.flatMap((l) => (l.stamp == null ? [] : [[l.stamp, l]])))) : null;
      free(new Set(model?.layers.map((l) => l.from)));
      parts = (model?.layers ?? []).map((l) => {
        if (l.from) return { ...l.from, id: l.id, rot: l.rot };
        let tex = null;
        if (l.paint) { tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 240, 120, 0, gl.RGBA, gl.UNSIGNED_BYTE, l.paint); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); }
        return { ...l, tex, shells: pack(l.shells, [3, 3, 3]), lines: pack(l.lines, [3, 3, 2, 3]), dots: pack(l.dots, [3, 3]) };
      });
      rings = (model?.rings ?? []).map((l) => ({ ...l, pack: pack(l.dots, [3, 3]) }));
      return model;
    },
    get model() { return model; },
    canvas: cv,
    /** 画布多大（CSS 像素）、一个 CSS 像素几个点 */
    size(w, h, r = 1) {
      const a = Math.max(1, Math.round(w * r)), b = Math.max(1, Math.round(h * r));
      if ((a === W && b === H && rt) || lost) return;
      W = a; H = b; dpr = r; cv.width = W; cv.height = H;
      if (rt) Object.values(rt).forEach((t) => t.drop());
      const q = (n) => target(Math.max(1, W >> n), Math.max(1, H >> n), 0);
      rt = { main: target(W, H, Math.min(4, gl.getParameter(gl.MAX_SAMPLES))), flat: target(W, H, 0), a: q(1), b: q(1), c: q(3), d: q(3) };
    },
    /** 画一张。time 秒（各层照这个转），zoom 1 正好装下，only 只看从里数第几层，faint 纸上的框架淡掉几成（球面是照片的，格子线太重就看不清画），turns 各层现在转过几弧度（层号 → 弧度，DIY 自己记，不写就照 time 算） */
    frame({ yaw = YAW, pitch = 0, zoom = 1, time = 0, only = null, margin = 0.9, faint = 0, styles = {}, turns = null } = {}) {
      if (!rt || lost) return;
      if (!parts[only]) only = null;
      const far = only == null ? model?.far ?? 1 : parts[only].R, D = 4.4, fy = margin * zoom * Math.sqrt(D * D - 1), f = [fy * Math.min(1, W / H) / (W / H), fy * Math.min(1, W / H)], { space, star } = api.look, paper = rgb(api.look.paper), ink = rgb(api.look.ink);
      const common = (g, l) => {
        gl.useProgram(g.p); const { u } = g;
        const put = (k, fn, ...v) => { if (u[k] !== undefined) gl[fn](u[k], ...v); };
        put('uView', 'uniform4f', f[0], f[1], D, 0.5); put('uCam', 'uniform4f', Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
        put('uSpace', 'uniform1f', space ? 1 : 0); put('uFaint', 'uniform1f', faint); put('uPaper', 'uniform3f', ...paper); put('uInk', 'uniform3f', ...ink); put('uStar', 'uniform3f', ...star); put('uSky', 'uniform3f', ...rgb(api.look.sky));
        put('uPx', 'uniform2f', W / 2, H / 2); put('uMin', 'uniform1f', (space ? 0.55 : 0.5) * Math.max(1, dpr * 0.9)); put('uDpr', 'uniform1f', dpr);
        if (l) { const a = turns?.get(l.id) ?? l.speed * time; put('uRot', 'uniform4f', ...l.rot); put('uSpin', 'uniform2f', Math.cos(a), Math.sin(a)); put('uR', 'uniform1f', l.R / far); }
        return put;
      };
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.main.fb); gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      common(P.sky); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      parts.forEach((l, i) => {
        if (only != null && i !== only) return;
        const scale = l.R / far;
        if (l.tris) {
          const put = common(P.shell, l); put('uHas', 'uniform1f', l.tex ? 1 : 0);
          put('uDetail', 'uniform1f', styles[l.id] == null ? 0 : 1);
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, maps); put('uPatterns', 'uniform1i', 1);
          if (l.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, l.tex); put('uPaint', 'uniform1i', 0); }
          gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); gl.bindVertexArray(l.shells.vao); gl.drawArrays(gl.TRIANGLES, 0, l.tris); gl.disable(gl.POLYGON_OFFSET_FILL);
        }
        let put = common(P.line, l); put('uWide', 'uniform1f', (85 / l.R) * scale);
        gl.bindVertexArray(l.lines.vao); gl.drawArrays(gl.TRIANGLES, 0, l.segs);
        put = common(P.dot, l); put('uWide', 'uniform1f', (190 / l.R) * scale);
        gl.bindVertexArray(l.dots.vao); gl.drawArrays(gl.POINTS, 0, l.points);
      });
      // 恒星最后画：前面的壳挡得住它
      if (space) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); } // 光叠上去，不算挡住了底
      // 画布小就少画些点，不然糊成一片白
      for (const l of rings) { common(P.sail, l); gl.bindVertexArray(l.pack.vao); gl.drawArrays(gl.POINTS, 0, Math.max(1, Math.round(l.points * Math.min(1, Math.min(W, H) / dpr / 640)))); }
      const sun = space ? 0.42 / Math.max(1, zoom ** 0.3) : (0.035 * 5) / 1.6;
      common(P.sun)('uSun', 'uniform2f', (sun * f[0]) / D, (sun * f[1]) / D); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.main.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.flat.fb); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      const pass = (g, to, tex, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null); gl.viewport(0, 0, to?.w ?? W, to?.h ?? H); const put = common(g); tex.forEach(([k, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); put(k, 'uniform1i', i); }); set?.(put); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      if (space) {
        const blur = (from, mid, to, r, cut) => { pass(P.blur, mid, [['uTex', from.tex]], (put) => { put('uStep', 'uniform2f', r / to.w, 0); put('uCut', 'uniform1f', cut); }); pass(P.blur, to, [['uTex', mid.tex]], (put) => { put('uStep', 'uniform2f', 0, r / to.h); put('uCut', 'uniform1f', 0); }); };
        blur(rt.flat, rt.a, rt.b, 1, 0.55); blur(rt.b, rt.c, rt.d, 1.6, 0);
      }
      pass(P.mix, null, [['uTex', rt.flat.tex], ['uGlow', rt.b.tex], ['uWide', rt.d.tex]]);
    },
    drop() { free(); gl.deleteTexture(maps); if (rt) Object.values(rt).forEach((t) => t.drop()); rt = null; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
  return api;
}
