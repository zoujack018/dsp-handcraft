// 星图和天象。正面朝向网页刚打开时的视线。
import { at, chain, latOf, lift, lonOf, RAD, spin, slerp, turn, unit } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { meshes } from '../motifs.js';
import { glow, local, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { FRONT } from './bands.js';
import { easel, globe } from './canvas.js';

const { abs, min, max, cos, sin, atan2, hypot, exp, floor, PI } = Math;
const mod = (x, d) => x - floor(x / d) * d, off = (x, d = 360) => mod(x + d / 2, d) - d / 2;
const white = [255, 255, 255], hues = (line, ...tones) => [{ line, tones }];
const both = [-1, 1], face = at(0, FRONT), facing = lift(face);
// 在画面里歪多少度；up 是往上抬几度，平视时一般不抬。
const lean = (tilt, up = 0) => chain(spin(face, tilt), spin(at(0, FRONT + 90), up));
const done = (...parts) => parts.every((l) => l?.sheet) ? parts : null;
const canvas = (sheet, draw, ratio = 1, rot, dim = 0.86) => easel(sheet, draw, { ratio, ...(rot && { rot }), dim, along: true });
// 单层的蓝图带不了整层的斜角，要歪就在取色时把点转回去再问原来的画。
const slant = (draw, deg) => (pal) => {
  const f = draw(pal), back = spin(face, -deg);
  return (p) => { const v = turn(back, [p.x, p.y, p.z]); return f({ ...p, x: v[0], y: v[1], z: v[2], lat: latOf(v), lon: lonOf(v) }); };
};
// 让深色的底压得住亮线。玩家亲手调的颜色照用。
function inks(p) {
  if (p.real) return byLight(p);
  const [a, b, c] = byLight(baseOf(p)).map(light);
  return byLight(p).map((v, i) => chosen(p, v) ? v : [
    shade(v, min(1, 44 / (a || 1))),
    b < 102 ? mix(v, white, (102 - b) / (255 - b)) : shade(v, min(1, 162 / b)),
    mix(v, white, (218 - c) / (255 - c || 1)),
  ][i]);
}
const grain = (p) => mod(sin(p.col * 17.51 + p.row * 3.938) * 43381.27, 1);
const ring = (s, y, n, color, fill = false) => s.face(range(n, (i) => at(y, i * 360 / n)), { color, line: 'line', euler: true, fill });
const panel = (s, pts, color = 0) => s.face(pts.map(([x, y]) => at(y, x)), { color, line: 'line', euler: true });
const hoop = (s, n, lo, hi, start = 0, pick = () => 0) => {
  for (let i = 0; i < n; i++) {
    const x = start + i * 360 / n, z = x + 360 / n, c = pick(i);
    if (c != null) panel(s, [[x, lo], [z, lo], [z, hi], [x, hi]], c);
  }
  return s;
};
// 两点间的一笔。先算外框，逐格画图时就不用再量那些远处的线了。
function stroke([x, y], [u, v], pad = 5) {
  const a = u - x, b = v - y, k = 1 / (a * a + b * b || 1);
  const l = min(x, u) - pad, h = max(x, u) + pad, t = max(y, v) + pad, btm = min(y, v) - pad;
  return (X, Y) => {
    if (X < l || X > h || Y < btm || Y > t) return 500;
    const f = max(0, min(1, ((X - x) * a + (Y - y) * b) * k));
    return hypot(X - x - f * a, Y - y - f * b);
  };
}

// 敦煌北天图。把斗柄和斗魁七颗提到纸外；另一面留给参宿，纸上小星群自己转。
const dipper = {
  id: 'skdipper', name: '敦煌北斗', lat: 45, bare: true, tight: 1.13,
  hues: hues([60, 40, 32], [38, 30, 27], [180, 53, 31], [250, 221, 159]),
  make(r, lat) {
    const tilt = r.num(-26, 8), paper = globe(lat), s = new Sheet(), dust = noise(r);
    const main = [[-51, 20], [-29, 21], [-11, 10], [5, -4], [45, 1], [36, -23], [10, -25]];
    const links = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,3]];
    const scale = r.num(0.88, 1.05), k = r.num(0.85, 1.17), flip = r.pick(both);
    const orion = [[-27, 28], [-15, -7], [0, 0], [15, 7], [24, 23], [-25, -30], [30, -25]];
    main.forEach((p) => { p[0] *= scale*flip; p[1] *= k*flip; });
    main.push(...orion.map(([x,y]) => [x + 180, y]));
    links.push([7,8],[8,9],[9,10],[10,11],[8,12],[10,13]);
    const stars = main.map(([x, y], i) => [x + FRONT, y, (i === 3 ? 5.8 : i >= 8 && i <= 10 ? 4.8 : 6.7) * r.num(0.96, 1.08)]);
    // 星和柄得钉在同一层。每颗朱点找最朝向下一颗的那个角去连线。
    const rims = stars.map(([x, y, h]) => {
      const m = h > 5.6 ? 8 : 6;
      return s.face(range(m, (k) => at(y + h * sin(k*2*PI/m), x + h * cos(k*2*PI/m) / cos(y*RAD))), { color: 1, line: 'line' });
    });
    const tip = (a, b) => rims[a][mod(Math.round(rims[a].length * atan2(main[b][1] - main[a][1], main[b][0] - main[a][0]) / (2*PI)), rims[a].length)];
    for (const [a, b] of links) s.line(tip(a, b), tip(b, a), { color: 'line' });
    const little = [], strokes = [];
    const group = (x, y, pts, c) => {
      const list = pts.map(([i, j]) => [mod(x + 29,360) - 29 + i, y + j]);
      list.forEach(([i, j], k) => {
        little.push([i, j, c, r.num(1.8, 2.8)]);
        if (k) strokes.push(stroke(list[k - 1], [i, j]));
      });
    };
    for (let j = 0; j < 8; j++) {
      const x = j * 45 - 9;
      for (const v of both) group(x, v * r.num(34, 39), [[-13, 0], [-5, 6*v], [4, v*r.num(-5, 5)], [16, 3*v]], r.int(0, 2));
    }
    for (const v of both) {
      group(91*v, 0, [[-18, 4], [-10, 18], [3, 12], [13, 21], [21, 4]], 1);
      group(103*v, -19, [[-15, 1], [-6, -5], [7, 0], [24, -3]], 0);
    }
    const chart = (pal) => {
      const [black, red, page] = inks(pal), wash = mix(black, page, 0.26), ivory = mix(page, white, 0.72);
      return (p) => {
        const x = mod(p.lon - FRONT + 29, 360) - 29, y = p.lat;
        const age = dust(4*p.x, 3*p.y, 4*p.z, 3), base = shade(page, min(1,0.96 + 0.08*age + 0.04*grain(p)));
        if (abs(y) > 50) {
          const t = abs(y), tick = abs(off(x, 15));
          return t < 52 || t > 66 && t < 68 ? red : t < 57 && tick < 1.5 ? wash : base;
        }
        for (const [i, j, c, h] of little) {
          if (abs(y - j) > h) continue;
          const d = hypot(off(x - i) * cos(y * RAD), y - j);
          if (d < h) return c === 2 && d < h * 0.65 ? ivory : c === 1 ? red : black;
        }
        for (const f of strokes) if (f(x, y) < 0.86) return wash;
        return grain(p) > 0.993 ? wash : base;
      };
    };
    const draw = (pal) => {
      const [ink, red, page] = inks(pal);
      return (p) => {
        if (abs(p.lat) > 40) return ink;
        let d = 1;
        for (const [x, y, h] of stars) if (abs(p.lat - y) < h) d = min(d, hypot(off(p.lon - x) * cos(y * RAD), p.lat - y) / h);
        return d > 0.79 ? ink : d < 0.2 ? glow(page) : red;
      };
    };
    const layer = canvas(plain(s, lat), draw, 1, lean(tilt));
    layer.colors = (p) => {
      const ink = [...inks(p)[0].map(Math.round), 255];
      return () => ink;
    };
    return done(canvas(paper, chart, 0.89, lean(r.num(-7, 7)), 1), layer);
  },
};

// 拜耳的铜版图用动物串起亮星。钳子和倒钩要隔着半颗球也能认出。
function claws(spread) {
  const ink = [], pen = (p, wide, tone = 0) => ink.push({ p, wide, tone });
  for (const v of both) {
    for (let j = 0; j < 4; j++) {
      const x = -16 + j*7, dx = (j - 1)*3, y = -5 + v*6;
      pen([[x,y], [x+dx, y+v*(9-j)], [x+2*dx-3, y+v*(13+j)], [x+2*dx-9, y+v*(20+j)]], 3.5);
    }
    const p = (points) => points.map(([x,y]) => [x, v * y * spread - 5]);
    pen(p([[-17,4], [-26,10], [-27,19], [-35,21]]), 6);
    pen(p([[-29,17],[-33,24],[-43,27],[-54,21],[-55,17],[-44,21],[-39,18],[-44,14],[-52,12],[-42,10],[-32,13]]));
    pen(p([[-34,22],[-41,24],[-48,22]]), 1.7, 1);
  }
  pen([[-17,-5],[3,-6],[24,-8],[39,4],[40,21],[28,34],[12,34],[4,25]], 8);
  pen([[2,20],[0,27],[9,33],[13,28],[8,23],[9,16],[14,14],[8,13]]);
  for (const [x,y,z] of [[35,29,0.9],[21,35,0.9],[41,14,1.2],[36,0,1.3],[24,-7,1.4],[13,-7,1.55]]) {
    pen([[x-2,y],[x+2,y]],8*z);
    pen([[x-1,y+2],[x+1,y+2]],3*z,1);
  }
  pen([[-24,-5],[-19,5],[-6,7],[9,3],[17,-5],[10,-14],[-5,-17],[-20,-13]]);
  for (let i = 0; i < 4; i++) {
    const x = i*6 - 11, y = 8.4 - abs(i-1)*1.6;
    pen([[x, y-4], [x+3,-4], [x,-5-y]], 2.1, 1);
  }
  return sketch(ink);
}
const scorpio = {
  id: 'skscorpio', name: '天蝎座', lat: 60, bare: true,
  hues: hues([64,64,59], [23,26,31], [114,122,122], [242,239,222]),
  make(r, lat) {
    const pose = r.num(-0.39, 0.38), spread = r.num(0.85, 1.22), scorpion = claws(spread), arc = r.num(6, 14), dir = r.pick(both);
    const lights = [[-36,21*spread-5,3.3],[-33,-19*spread-5,3.7],[-14,-5,7.2],[1,-6,3.4],[16,-7,3.2],[31,-4,3],[41,13,4],[32,30,3],[16,34,3.6],[5,25,2.6]];
    const sides = [local(0, FRONT), local(0, FRONT+180)], angle = pose + r.num(-6, 6)*RAD;
    const draw = (pal) => {
      const [ink, brown, page] = inks(pal), glint = mix(page,white,0.8), rule = mix(brown,page,0.54);
      return (p) => {
        const back = abs(off(p.lon - FRONT)) > 90, [a,b] = sides[+back](p), t = back ? -angle - 0.29 : angle;
        const x = (a*cos(t) - b*sin(t)) * (back ? -dir : dir) - 3, y = a*sin(t) + b*cos(t) + 1.5;
        const h = p.lat + arc*sin((p.lon-FRONT)*RAD), edge = abs(h) - 45;
        const paper = grain(p) > 0.987 ? brown : page;
        let c = edge > 0 ? abs(edge - 4) < 2.3 && abs(off(p.lon, 5)) < 0.85 ? ink : edge > 6 && edge < 8 ? ink : edge < 6 ? rule : paper
          : abs(edge) < 1.4 ? ink : abs(off(h,13)) < 0.6 ? rule : paper;
        if (abs(y) < 43 && abs(x) < 60) {
          for (const [i,j,w] of lights) {
            const u = abs(x-i), v = abs(y-j);
            if (u > w+1 || v > w+1) continue;
            const d = hypot(u,v), ray = (u + v) + min(u,v)*1.15;
            if (d < w*0.29 || ray < w) return glow(glint);
            if (d < w*0.76 || ray < w+1.8) return ink;
          }
          c = scorpion(x, y, c, [ink, brown]);
        }
        return c;
      };
    };
    return done(canvas(globe(lat), draw, 1, null, 0.95));
  },
};

// 五层纸盘穿在同一根轴上。外圈量角，内圈的尖指到哪儿，窗里就露出哪一格。
// 同一种纸轮的裁法不变，换的是组合和朝向。
const paperWheels = new Map();
const apian = {
  id: 'skpaper', name: '纸上天文', lat: 45, bare: true, tight: 1.15,
  hues: hues([48,32,26], [40,38,34], [189,49,24], [255,234,169]),
  make(r, lat) {
    r.next(); r.next(); // 空掷两次，后面的随机不变
    const rays = r.pick([10,12,14]), period = r.pick([6,7,8]);
    const hand = r.num(0, 360), gear = r.pick([8,9,10]), lead = r.int(1,3);
    const colors = (p) => {
      const [ink, red, page] = inks(p);
      const shades = [ink, red, page, p.real ? [22,119,93] : mix(ink,page,0.39),
        p.real ? [238,166,43] : mix(page,red,0.39), p.real ? [35,63,108] : mix(ink,red,0.22)];
      return (c) => [...(shades[c] ?? ink).map(Math.round), 255];
    };
    const wheels = range(4, (j) => {
      const n = [15, gear, period, 6][j], d = 360/n, key = lead*1000+j*100+n;
      if (!paperWheels.has(key)) {
        const s = new Sheet(), h = 32, tip = 44;
        for (const v of both) {
          for (let i=0; i<n; i++) {
            const x = i*d, middle = x+d/2;
            const square = (a,b,c) => panel(s, [[a,11*v],[b,11*v],[b,h*v],[a,h*v]], c);
            square(x, middle, j === 0 ? i%2 ? 2 : 4 : [3,1,5][(j+lead)%3]);
            square(middle, x+d, j === 0 && i%3 === 0 ? 1 : 2);
            if (j || i%3 === 0) panel(s, [[x,h*v],[middle,h*v],[x+d*(lead === 1 ? 0.43 : 0.2),tip*v]], j ? 4 : 0);
          }
        }
        paperWheels.set(key, plain(s, lat));
      }
      return { sheet: paperWheels.get(key), colors, ratio: 1-j*0.138, rot: chain(facing, spin([0,1,0],hand*(j+1))) };
    });
    const draw = (p) => {
      const [ink, red, page] = inks(p), gold = p.real ? [238,159,29] : mix(page,red,0.37);
      return (q) => {
        const d = 90-abs(q.lat), a = off(q.lon,360/rays)*rays/180;
        if (d < 14) return glow(gold);
        if (d < 18) return ink;
        const tip = 24 + (1-abs(a))*39;
        return d < 25 ? gold : d < tip ? a > 0 ? red : gold : d > 70 ? ink : page;
      };
    };
    return done(...wheels, canvas(globe(lat), draw, 0.443, facing,0.97));
  },
};

// 《宇宙的奥秘》里五种立体的顺序。球面上直棱会弯，沿每面向里收一圈，做成有亮边的弧形棱。
const cages = new Map();
function cage(j, lat) {
  if (cages.has(j)) return cages.get(j);
  const mesh = meshes.SOLIDS[['cube','tetra','dodeca','icosa','octa'][j]](), s = new Sheet();
  // 把两极都藏到空窗里，最高的节点也能压在五级之内。
  const north = j === 1 ? unit([1,1,0]) : j === 3 ? meshes.facesOf(mesh)[0].mid : j === 4 ? unit([1,1,1]) : [0,1,0];
  const q = lift(north); q[3] *= -1;
  mesh.points = mesh.points.map((p) => turn(q,p));
  for (const { p, mid, i } of meshes.facesOf(mesh)) {
    for (let m = 0; m < p.length; m++) {
      const next = p[(m+1)%p.length], span = [3,5,2,3,4][j], inset = [0.1,0.085,0.19,0.16,0.24][j];
      const edge = (k,t) => slerp(slerp(p[m],next,k/span),mid,t);
      for (let k = 0; k < span; k++) {
        if (j === 3) { s.line(s.node(edge(k,0)), s.node(edge(k+1,0)), { color: 2 }); continue; }
        const t = j === 4 ? 0.38 : inset, side = m%2 ? 1 : 2;
        const c = [k === 1 ? 2 : side, k === 2 ? 2 : 0, side, 2, (i+m)%3][j];
        s.face([edge(k,0), edge(k+1,0), edge(k+1,t), edge(k,t)], { color: c, line: 'line' });
        if (j === 4 && abs(mid[1]) < 0.98) s.face([edge(k,t), edge(k+1,t), mid], { color: i%2 ? 1 : 0, line: 'line' });
      }
    }
  }
  const sheet = plain(s, lat);
  if (sheet) cages.set(j, sheet);
  return sheet;
}
const kepler = {
  id: 'skkepler', name: '五重天', lat: 75, bare: true, tight: 1.17,
  hues: hues([38,36,29], [29,42,56], [118,149,158], [253,231,184]),
  make(r, lat) {
    const leanBy = r.num(-35,35), stretch = r.num(-0.035, 0.045), radii = [1,0.827,0.663,0.516,0.39];
    const colors = (p) => {
      const all = inks(p);
      return (i) => [...(all[i] ?? shade(all[0],0.55)).map(Math.round),255];
    };
    // 开普勒还打算用银子铸成酒杯，给整套模型托一只刻度杯。
    const cup = new Sheet();
    hoop(cup, 24, -23, -16, 0, (i) => i%3 ? 2 : 0);
    hoop(cup, 24, -16, -11, 0, () => 1);
    hoop(cup, 24, -43, -23, 0, (i) => i%2 ? 1 : 0);
    hoop(cup, 24, -54, -43, 0, () => 2);
    hoop(cup, 12, -72, -66, 0, () => 1);
    ring(cup,-72,12,0,true);
    for (let i=0;i<12;i++) cup.line(cup.node(at(-66,i*30)),cup.node(at(-54,i*30)),{color:1});
    return done({ sheet:plain(cup,lat), colors, ratio:1 }, ...radii.map((ratio, j) => ({
      ratio: 0.89*(j ? ratio + stretch : 1), sheet: cage(j,lat), colors,
      rot: j ? spin([r.num(-1,1),r.num(-1,1),r.num(-1,1)],r.num(10,140)) : lean(leanBy,r.num(-34,10)),
    })));
  },
};

// 红云被尘柱遮掉的地方就是马头。鬃毛用烟丝勾边，给一两颗近星留出整条星芒。
const horse = {
  id: 'skhorsehead', name: '马头星云', lat: 60, bare: true,
  hues: hues([68,28,44], [21,16,31], [196,46,62], [172,233,229]),
  make(r, lat) {
    const n = noise(r), arc = r.num(-0.22,0.16), drift = r.num(-9,5), billow = r.num(0.92,1.16), flip = r.pick(both);
    const head = sketch([{ tone: 0, p: [[-58,-43],[-33,-26],[-23,-10],[-20,10],[-14,24],[-7,30],[-5,40],[0,35],[3,31],[11,38],[11,28],[19,21],[24,12],[33,4],[33,-4],[26,-8],[21,-6],[11,-2],[7,-5],[11,-17],[29,-27],[56,-36],[57,-90],[-68,-91]] }]);
    const spots = [[-40,25,4.1],[49,18,2.5],[68,-2,4.3],[102,38,2.2],[138,9,3.2],[214,33,4.8],[243,-6,2],[281,18,3]].map(([x,y,h]) => [FRONT+x+r.num(-6,7),y+r.num(-7,7),h]);
    const draw = (pal) => {
      const [night,red,blue] = inks(pal), whiteHot = mix(blue,white,0.64);
      const peach = pal.real ? [255,167,136] : mix(red,blue,0.57), clay = pal.real ? [112,53,51] : mix(night,red,0.37);
      return (p) => {
        const o = off(p.lon-FRONT), back = abs(o)>90, h = p.lat, grainy = grain(p);
        const cloud = n(p.x*4, p.y*4,p.z*4,3), f = n(p.x*15,p.y*7,p.z*15,2);
        const y = h + 1.6 + 2*cloud + 1.3*f, x = off(o,180)*cos(h*RAD*0.72)*(back ? -flip : flip) + y*arc + cloud*3;
        const ridge = y+24+drift-8*cloud-3*f-6*sin(o*3*RAD);
        const z = back ? 1.3 : billow;
        const mask = (u,v) => abs(x) < 55 && y > -48 && y < 49 && head(x*z+u,y*z+v,[0,0,0],[white])[0] > 128;
        const opaque = ridge < 0 || mask(0,0), edge = opaque && ridge > -2 && !mask(1.7,2.3);
        const bright = 1-abs(h-7)/60 + 0.24*cloud + 0.23*f + 0.08*grainy;
        let c = opaque ? mix(night,clay,0.22+0.65*cloud+0.34*f) : ramp([night,clay,red,peach],bright*0.96);
        if (edge) c = mix(c,peach,0.61+0.36*f);
        for (const [i,j,w] of spots) {
          if (abs(h-j)>w*5) continue;
          const dx = abs(off(p.lon-i))*cos(h*RAD), dy = abs(h-j), d = hypot(dx,dy)/w;
          if (d<0.57 || (d<2.3 && min(dx,dy)<0.79)) return glow(whiteHot);
          if (d<5) c = mix(c,blue, min(1,0.95*exp(-0.92*(d-0.6))));
        }
        return grainy > 0.996 ? glow(whiteHot) : grainy > 0.98 ? mix(c,blue,0.67) : c;
      };
    };
    return done(canvas(globe(lat), slant(draw, r.num(-11,13)), 1, null, 0.9));
  },
};

// 韦伯看到的环状星云。把发光的气壳切成参差的三重口，中心空着，不另画白矮星。
// 它其实像一只两头开口的桶，我们正好从桶口往里看：背面是另一头的三重口，侧面是一缕缕往两头扯的红色桶壁。
const nebula = {
  id: 'skm57', name: '环状星云', lat: 60, bare: true, tight: 1.09,
  hues: hues([98,82,135], [45,32,91], [205,83,56], [255,222,134]),
  make(r, lat) {
    const n = noise(r); r.next(); r.next(); // 空掷两次，后面的随机不变
    const shards = r.pick([5,7,8]), halo = new Sheet();
    for (let i = 0; i < 36; i++) {
      const x = 10*i;
      if (i%shards) panel(halo,[[x,8],[x+10,8],[x+10,14],[x,14]]);
      for (const [y,k] of [[-7,2],[-12,4]]) if ((i+k)%shards) halo.line(halo.node(at(y,x)),halo.node(at(y,x+10)),{ color:'line', euler:true });
      if (i%shards > 1) halo.line(halo.node(at(2,x)),halo.node(at(2,x+10)),{ color:'line' });
    }
    const layers = [[0.924,19,42,r.pick([22,28])],[0.79,22,48,24],[0.68,24,54,r.pick([22,26])]].map(([ratio,lo,hi,count],j) => {
      const s = new Sheet(), d = 360/count, edge = range(count, (i) => hi+r.num(-6.2,5.6)), k = r.int(3,7);
      for (let i = 0; i < count; i++) {
        const a = i*d, b = (i+1)*d, y0 = edge[i], y1 = edge[(i+1)%count];
        const tip = lo - (i%3 ? 8 : 15);
        const pts = [[a,lo],[b,lo],[b,y1],[a,y0]];
        if ((i+j)%(shards-j) === 2) continue;
        panel(s,pts);
        if (i%4 !== 0) panel(s,[[a,lo],[a+d/2,tip],[b,lo]]);
        if (i%5 === 1 && j < 2) panel(s,[[a,y0],[b,y1],[b,hi+11]]);
      }
      // 背面那头：同样的三重口，缺口和尖角错开
      const far = (i) => -edge[mod(i*5+3,count)];
      for (let i = 0; i < count; i++) {
        const a = i*d, b = (i+1)*d;
        if ((i+j+1)%(shards-j) === 1) continue;
        panel(s,[[a,-lo],[b,-lo],[b,far(i+1)],[a,far(i)]]);
        if (i%4 !== 1) panel(s,[[a,-lo],[a+d/2,(i%3 ? 8 : 15)-lo],[b,-lo]]);
        if (i%5 === 3 && j < 2) panel(s,[[a,far(i)],[b,far(i+1)],[a,-hi-11]]);
      }
      const draw = (pal) => {
        const [violet, red, gold] = inks(pal), blue = pal.real ? [104,179,251] : mix(violet,gold,0.47);
        const colors = [[shade(violet,0.5), violet, blue, violet,blue],[blue,violet,gold,mix(gold,white,0.65),gold],[blue,gold,red,mix(violet,red,0.72),shade(red,0.6)]][j];
        return (p) => {
          const y = abs(p.lat), v = p.lon*RAD, ripple = 1.8*sin(k*v)+1.2*sin(11*v+1);
          const tuft = n(18*cos(v),18*sin(v),y/18,2), smoke = n(p.x*11,p.y*9,p.z*11,2);
          const u = (y - lo + ripple + 4*tuft + 3*smoke) / (hi-lo), t = 0.24+0.67*u;
          const c = ramp(colors,t), d = grain(p);
          return d > 0.966 && y > lo ? glow(mix(c,gold,0.65)) : shade(c,max(0.18,min(1,0.84 + 0.49*tuft + 0.51*smoke + 0.23*d)));
        };
      };
      const layer = canvas(plain(s,lat), draw, ratio, lift(at(3*j-3,FRONT)),0.83);
      layer.cells = (p) => {
        const f = draw(p);
        return paint((q) => abs(q.lat) >= lo-17 && abs(q.lat) <= hi+13 ? f(q) : null);
      };
      return layer;
    });
    // 桶壁：红里透金，一缕一缕顺着轴扯开，两边口子参差
    const wall = new Sheet(), many = 28, step = 360/many, reach = range(many*2, () => r.num(9,17));
    for (let i = 0; i < many; i++) {
      const a = i*step, b = a+step;
      for (const v of both) {
        const y = (k) => v*reach[mod(k,many) + (v > 0 ? 0 : many)];
        panel(wall,[[a,0],[b,0],[b,y(i+1)],[a,y(i)]]);
      }
    }
    const flames = (pal) => {
      const [violet, red, gold] = inks(pal), colors = [mix(gold,white,0.4),gold,red,mix(violet,red,0.6),violet];
      return (p) => {
        const v = p.lon*RAD, y = abs(p.lat), tuft = n(14*cos(v),14*sin(v),p.lat/30+4,2), smoke = n(p.x*9,p.y*9,p.z*9,2), d = grain(p);
        return d > 0.972 ? glow(mix(gold,white,0.4)) : shade(ramp(colors,0.12+y/21+0.75*tuft+0.3*smoke), max(0.3,min(1,0.9+0.5*smoke+0.12*d)));
      };
    };
    layers.push(canvas(plain(wall,lat), flames, 0.857, facing, 0.83));
    return done(...layers, { ratio:1, sheet:plain(halo,lat), rot:facing, colors: (p) => {
      const [a,,c] = inks(p);
      return (i) => [...mix(a,c,i === 'line' ? 0.53 : 0.16).map(Math.round),255];
    } });
  },
};

// 武仙座 A 的两股喷流。在同一根轴两端，冲击波越往外张得越开。
const jets = {
  id: 'skjets', name: '星系喷流', lat: 75, bare: true, tight: 1.2,
  hues: hues([97,35,93], [56,21,83], [221,58,143], [255,207,214]),
  make(r, lat) {
    const rot = lean(r.pick([-1,1])*r.num(48,74),r.num(-5,3)), n = noise(r), count = r.pick([9,10,12]);
    const center = (pal) => {
      const [a,b,c] = inks(pal), gold = pal.real ? [255,210,123] : mix(b,c,0.68);
      return (p) => {
        const u = hypot(p.lat * 1.55, off(p.lon-FRONT,180)) / 71;
        return u < 0.28 ? glow(mix(gold,white,0.6)) : ramp([gold,c,b,a],u-0.28);
      };
    };
    const caps = [0.34,0.455,0.58,0.715,0.855,1].map((ratio,j) => {
      const s = new Sheet(), bottom = [75,70,63,54,52,63][j], band = j === 3 || j === 4;
      for (const v of both) {
        const z = range(count, () => bottom + (j>1 ? r.num(-4,4) : 0));
        const d = 360/count, top = band ? 68 : 75;
        if (j < 2) ring(s,bottom*v,count,0,true);
        else {
          for (let i=0; i<count; i++) {
            const x = i*d, y = z[i], w = z[(i+1)%count];
            panel(s,[[x,y*v],[x+d,w*v],[x+d,top*v],[x,top*v]]);
            if (i%3 === 1 && band) panel(s,[[x,y*v],[x+d,w*v],[x+d/2,(bottom-10)*v]]);
          }
          if (!band) ring(s,top*v,count,0,true);
        }
      }
      const draw = (pal) => {
        const [purple,pink,pale] = inks(pal), hi = mix(pale,white,0.38);
        return (p) => {
          const d = 90-abs(p.lat), e = n(5*p.x,7*p.y,5*p.z,2);
          const f = d + 5*e, t = f / (90-bottom);
          const c = ramp([hi,pink,purple,pink,pale,pink],t);
          return f<8 || t>0.92 && grain(p)>0.84 ? glow(hi) : mix(c,pink,0.2+e*0.35);
        };
      };
      const layer = { sheet:plain(s,lat), ratio, rot:chain(rot,spin([0,1,0],r.num(0,360))) };
      if (j >= 2) layer.cells = (p) => {
        const f = draw(p);
        return paint((q) => abs(q.lat) >= bottom-13 ? f(q) : null);
      };
      layer.colors = (p) => {
        const [a,b,c] = inks(p);
        return (tone,v) => [...(tone === 'line' ? mix(a,b,0.46) : mix(b,c,0.22+(abs(v[1])-0.78)*3)).map(Math.round),255];
      };
      return layer;
    });
    return done(canvas(globe(lat),center,0.251,rot), ...caps);
  },
};

// 日珥从日面升起又落回去。极轴指着看的人，纬度越低就离太阳越远。
const flare = {
  id: 'skflare', name: '日珥', lat: 60, bare: true, tight: 1.08,
  hues: hues([155,38,38], [111,15,40], [243,64,43], [255,206,114]),
  make(r, lat) {
    r.next(); r.next(); // 空掷两次，后面的随机不变
    const n = noise(r), turnBy = r.num(0,360);
    const loops = (small) => {
      const many = small ? r.pick([5,6]) : 1, s = new Sheet(), start = small ? 55 : 58;
      for (let i=0;i<many;i++) {
        const x = 360*i/many, y = small ? r.num(15,23) : r.num(9,14);
        const w = small ? 0.71 : r.num(1.1,1.22), bend = r.num(7,13);
        // 内外两道弧从左脚到右脚，宽窄跟着火舌变。
        const path = [[-23,0,-9,0],[-28,0.38,-14,0.42],[-23,0.81,-13,0.61],
          [-10,1,-5,0.71],[10,0.95,8,0.64],[26,0.77,15,0.56],[24,0.33,14,0.32],[19,0,6,0]];
        const point = (a,t) => [x+a*w+bend*t,start+(y-start)*t];
        if (small && i%2) {
          // 短焰有时只升起半截，有时断成两股。
          panel(s, [[x-19,55],[x-6,55],[x+13,33],[x+12,23],[x-5,34]]);
          panel(s, [[x+2,56],[x+16,56],[x+24,33]]);
          panel(s, [[x-25,42],[x-14,27],[x+2,24],[x-11,32]]);
          continue;
        }
        const track = path.map(([a,t,b,u]) => [point(a,t),point(b,u)]);
        for (let k=1;k<track.length;k++) panel(s,[track[k-1][0],track[k][0],track[k][1],track[k-1][1]]);
        if (!small) {
          // 离开日面的细丝和碎片，让长长一缕日珥只从一侧喷出去。
          panel(s,[[49,20],[66,13],[76,15],[60,23]],1);
          panel(s,[[54,34],[77,29],[73,36],[62,42]],1);
          panel(s,[[72,52],[90,36],[84,55]],1);
          panel(s,[[-31,15],[-43,23],[-54,24],[-37,11]],1);
        }
      }
      const fire = (pal) => {
        const [d,m,h] = inks(pal), coral = pal.real ? [255,139,109] : mix(m,h,0.45);
        return (p) => {
          const f = n(19*p.x,p.y*5,19*p.z,2), t = 0.32+0.55*p.lat/55+0.59*f;
          const c = ramp([d,m,coral,h], t);
          return f>0.4 ? glow(c) : c;
        };
      };
      const rot = chain(facing, spin([0,1,0], turnBy*(small ? 0.33 : 1)));
      const layer = canvas(plain(s,lat),fire,small ? 0.812 : 1,rot,0.97);
      layer.cells = (p) => {
        const f = fire(p);
        return paint((q) => q.lat > 0 && q.lat < 61 ? f(q) : null);
      };
      return layer;
    };
    const sun = (p) => {
      const [red,m,g] = inks(p), bright = mix(g,white,0.35);
      return (q) => {
        const c = n(q.x*4,q.y*4,q.z*4,3), f = n(q.x*21,q.y*21,q.z*21,2);
        const t = 0.24 + abs(q.lat)/108 + 0.35*c + 0.28*f;
        return ramp([red,m,g,bright],t);
      };
    };
    return done(loops(0),loops(1),canvas(globe(lat),sun,0.653,lean(-24),1));
  },
};

export default [dipper, scorpio, apian, kepler, horse, nebula, jets, flare];
