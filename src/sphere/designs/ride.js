// 码头、游乐场和太空。舷窗留空，船和水分开走。
import { RAD, at, lift, spin } from '../vec.js';
import { byLight, baseOf, light, chosen } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { mix, shade, ramp, glow } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, sin, cos, hypot, floor, round, min, PI } = Math;
const mod = (x, n) => x - n * floor(x / n), off = (x, n = 360) => mod(x + n / 2, n) - n / 2;
const pair = [-1, 1], white = [255, 255, 255], hues = (line, ...tones) => ({ line, tones });
const rig = { bare: true, tight: 1.08 };
const ink = (p) => {
  const base = byLight(baseOf(p)).map(light);
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const v = base[i], lo = [0, 94, 211][i], hi = [60, 158, 255][i];
    return v < lo ? mix(c, white, (lo - v) / (255 - v)) : v > hi ? shade(c, hi / v) : c;
  });
};
const face = (s, points, color = 0, line = 'line') => s.face(points.map(([x, y]) => at(y, x)), { color, line, euler: points.map((p, j) => p[1] === points[(j + 1) % points.length][1]) });
const wire = (s, pts, color = 'line') => pts.slice(1).forEach(([x, y], j) => s.line(s.node(at(pts[j][1], pts[j][0])), s.node(at(y, x)), { color, euler: pts[j][1] === y }));
const rect = (s, x, b, X, t, c) => face(s, [[x, b], [X, b], [X, t], [x, t]], c);
function belt(s, n, rows, color = () => 0, start = FRONT) {
  const k = 360 / n;
  range(n, i => rows.slice(1).forEach((y, j) => {
    const c = color(i, j);
    if (c != null) rect(s, start + k * i, rows[j], start + k * (i + 1), y, c);
  }));
  return s;
}
const paints = (p) => {
  const [a, b, c] = ink(p), list = [a, b, c, mix(a, c, 0.38), mix(b, c, 0.45), shade(a, 0.55)];
  return (i) => [...(i === 'line' ? p.line : list[i]).map(Math.round), 255];
};
const layer = (sheet, ratio, rot, draw) => draw ? easel(sheet, draw, { ratio, rot, along: true, dim: 0.75 }) : { sheet, ratio, rot, colors: paints };
const stack = (lat, ...parts) => {
  const result = parts.map(l => ({ ...l, sheet: l.sheet.bad?.has(lat) ? l.sheet : plain(l.sheet, lat) }));
  return result.every(l => l.sheet) ? result : null;
};

// 辐条朝看的人伸过来，正看像平的，斜看才知道有多深。
// 两面都有辐条。正面收到舱口，背面撑着那面聚光的凹镜，镜心也留个洞给恒星。
const wheel = {
  id: 'rdwheel', name: '车轮空间站', lat: 75, ...rig,
  make(r, lat) {
    const n = r.pick([4, 5, 6]), d = 360 / n, start = FRONT + r.num(-32, 32);
    r.next(); r.next(); // 空掷两次，后面的随机不变
    const axis = lift(at(0, FRONT)), rim = new Sheet();
    const m = n * 6, step = 360 / m;
    belt(rim, m, [-34, -18, 2, 17, 34], () => 0, start);
    const lens = n === 6 ? 2 : 3, g = d / lens; // 一根辐条对几块镜面
    range(n, i => {
      const a = start + d * i + step / 2;
      let w = step / 2;
      for (const [lo, hi, width] of [[34, 46, 5], [46, 58, 6], [58, 68, 10]]) {
        face(rim, [[a - w, lo], [a + w, lo], [a + width, hi], [a - width, hi]]);
        w = width;
      }
      for (const v of pair) wire(rim, [[a + v * step * 1.5, 34], [a + v * 6, 58]], 3);
      for (const [l, h] of [[-10, 10], [10, d / 2], [d / 2, d - 10]]) rect(rim, a + l, 68, a + h, 75, 2);
      face(rim, [[a - step / 2, -34], [a + step / 2, -34], [a + 5, -43], [a - 5, -43]]);
      face(rim, [[a - 5, -43], [a + 5, -43], [a + 5, -52], [a - 5, -52]]);
      for (const v of pair) wire(rim, [[a + v * step * 1.5, -34], [a + v * g / 2, -52]], 3);
      range(lens, j => {
        const x = a + g * (j - 0.5), X = x + g;
        face(rim, [[x, -52], ...(j ? [] : [[a - 5, -52], [a + 5, -52]]), [X, -52], [X, -64], [x, -64]]);
        rect(rim, x, -75, X, -64);
      });
    });
    const ring = belt(new Sheet(), n * 6, [-20, -6, 8, 23], (i, j) => j === 1 ? (i % 3 ? 0 : 1) : i % 3 ? 1 : null);
    const glass = belt(new Sheet(), 16, [-70, -54, -35, -15, 10, 30, 54, 70], (i, j) => { const k = abs(j - 3); return k === 0 ? 0 : k === 3 ? 1 : i % 4 === 0 ? 3 : k === 1 ? 2 : 4; });
    const wheelLight = p => {
      const [a, b, c] = ink(p);
      return q => {
        const t = mod(q.lon - start, d), x = mod(t, step), y = q.lat;
        if (y > 68) return y > 72 ? b : a;
        if (y > 34) return y > 56 ? b : abs(off(t - step / 2, d)) < 1.5 ? a : c;
        if (y < -52) { // 镜面一块块拼起来，越往心里越亮
          const u = mod(t - step / 2 + g / 2, g) / g, k = (-52 - y) / 23;
          if (y > -54 || y < -73.5) return a;
          if (y < -69) return glow(c);
          return mix(mix(b, c, 0.25 + 0.75 * k), a, u > 0.5 ? 0.02 : 0.2);
        }
        if (y < -43) return b;
        if (y < -34) return abs(off(t - step / 2, d)) < 1.5 ? a : c;
        if (y < -18) { // 冷凝管贴着外壳来回盘，八格一个来回，正好落在格子上
          if (t < step) return b;
          const k = mod(floor(q.lon / 1.5), 8), e = min(k, 7 - k);
          if (y > -19.5 || y < -31.5) return a;
          return e === 1 || e === 2 || (e === 3 ? y > -22.5 : y < -28.5) ? c : mix(a, b, 0.42);
        }
        if (y > 28 || y < -11) return floor(t / step) % 5 === 3 ? b : mix(a, c, 0.36);
        if (y > 17) return y > 20 && y < 25 ? (x > 2 ? glow(b) : a) : a;
        if (t < step) return b;
        if (abs(y) < 4) return abs(y) < 1.65 && x > 1.8 ? glow(mix(c, b, 0.4)) : a;
        return y > 9 && floor(t / step) % 5 === 3 ? mix(a, c, 0.4) : c;
      };
    };
    return stack(lat, layer(rim, 1, axis, wheelLight), layer(ring, 0.782, axis), layer(glass, 0.442, axis));
  },
};

// 轨道和车画在同一层，车才不会开到半空。底下的木条一根根撑到轨道上。
const cyclone = {
  id: 'rdcyclone', name: '木过山车', lat: 45, ...rig,
  make(r, lat) {
    const s = new Sheet(), peaks = r.pick([2, 3, 3]), per = peaks === 3 ? 8 : 11, n = peaks * per, d = 360 / n;
    const start = FRONT - d * r.num(2.1, 3.2), height = range(peaks, i => i ? r.num(11, 19) : 19);
    const rail = i => {
      const t = cos(i * 2*PI / per), a = height[mod(round(i/per), peaks)];
      return [start + d * i, -10 + (1 + t) * a * 0.77];
    };
    const atY = ([x,y], h) => [x, y + h];
    range(n, i => {
      const a = rail(i), b = rail(i+1), u = atY(a,-7), v = atY(b,-7);
      face(s, [a, b, v, u], 2);
      const truss = ([x,y]) => [[x,-38], [x,(y-38)/2], [x,y]], l = truss(u), h = truss(v);
      wire(s, l, 0);
      for (let j = 0; j < 2; j++) {
        wire(s, [l[j], h[j]], 0);
        wire(s, i%2 ? [h[j], l[j+1]] : [l[j], h[j+1]], 0);
      }
      if (i%per >= 1 && i%per <= 3) {
        face(s, [a, b, atY(b,9), [(a[0]+b[0])/2,(a[1]+b[1])/2+9], atY(a,9)], 1);
        const x = (a[0]+b[0])/2, y = (a[1]+b[1])/2;
        const o = Math.atan((a[1]-b[1])/d), P = (t,h) => [x + t*cos(o) + h*sin(o),y+9+h*cos(o)-t*sin(o)];
        face(s,[P(0,0),P(3,5),P(3,10),P(-2.7,10),P(-4,5)],0);
        if (peaks===2 || i%per===1) wire(s,[P(-4,5),P(-8.3,10)],0);
      }
    });
    belt(s, n, [-44,-38], i => i%2+1, start);
    const scene = globe(lat), sun = FRONT + r.num(15, 34);
    const dusk = p => {
      const [a,b,c] = ink(p);
      return q => {
        const x = off(q.lon-sun, 360/peaks), y = q.lat;
        if (hypot(x, y-15) < 14) return glow(c);
        const skyline = -24 + 4*sin(q.lon*0.18) + 3*sin(q.lon*0.42) + 3*cos(q.lon*0.57);
        if (y < skyline) return y > -37 && mod(q.lon,6)<2 && mod(y,5)<2 ? b : a;
        return ramp([c, mix(b,c,0.5), mix(b,a,0.25), a], (y+23)/85);
      };
    };
    const train = p => {
      const [dark, car, lamp] = ink(p);
      return q => {
        const k = (q.lon - start) / d, i = floor(k), t = k-i;
        const y = q.lat - rail(i)[1]*(1-t) - rail(i+1)[1]*t;
        if (q.lat < -37) return mod(i,2) ? car : lamp;
        if (y > 8.7) return y > 14.6 ? dark : mix(car,dark,0.48);
        if (y > -1.8 && y < 2 && abs(t - 0.5) < 0.24) return dark;
        if (y > 0) return abs(t-0.5) > 0.415 ? dark : car;
        if (y < -3.6) return dark;
        return abs(t-0.5) < 0.18 ? glow(lamp) : lamp;
      };
    };
    return scene && stack(lat, layer(s, 1, undefined, train), layer(scene, 0.86, undefined, dusk));
  },
};

// 海平线一直绕到背面。船头偏向一边，另一边才容得下远处的太阳。
const liner = {
  id: 'rdliner', name: '巨轮出港', lat: 45, bare: true,
  hues: [hues([44,49,61], [17,29,47], [212,55,32], [255,237,194])],
  make(r, lat) {
    const sheet = globe(lat), n = r.pick([2, 3]), len = 360 / n, flip = r.pick(pair);
    const decks = range(n, i => ({ w: i ? r.num(0.68,1) : r.num(0.87,1.08), side: flip, sun: r.num(13, 23), puff: r.num(-0.3,0.3) }));
    const draw = p => {
      const [a, b, c] = ink(p), sea = p.real ? [23,108,135] : mix(a,b,0.46);
      const sky = p.real ? [83,159,179] : mix(a,c,0.38), foam = mix(c,white,0.68);
      return q => {
        const u = mod(q.lon - FRONT + len/2,360), { w,side,sun,puff } = decks[floor(u/len)];
        const x = (mod(u,len)-len/2)*side, y = q.lat, X = (x + 2)/w, Y = (y + 16)/w;
        // 海面上小拖轮跟着走，衬出大船有多高。
        const tx = x-len*0.38, ty = y+16;
        if (ty > 6 && ty < 9 && abs(tx+2)<1.55) return b;
        if (ty >= 0 && (ty<3.2 && abs(tx)<9+ty || ty<7 && abs(tx)<5 || ty<11 && abs(tx+2)<1.5)) return a;
        const bow = 19 - 0.106*Y, z = X - bow, s = abs(z);
        // 船首两面吃的光不同，舷窗和水线也都奔着同一个角去。
        const high = z < 0 ? 42 + z*0.35 : 42-z*0.72, low = z < 0 ? -5-z*0.13 : -5+z*0.32;
        if (Y > -6 && Y < high && Y > low && X > -42-Y*0.22 && z < 8 + Y*0.4) {
          if (Y < low + 7) return s < 1.4 ? c : shade(b,z<0 ? 1 : 0.64);
          if (Y > high-1.8 || s < 1) return c;
          if (s > 6 && abs(Y-high+7) < 1.1 && abs(off(z,6)) < 1.25) return c;
          if (s > 3 && hypot(s-6,Y-high+13)<2.1) return shade(a,0.28);
          return z < 0 ? shade(a, 0.64+0.006*s) : mix(a,sky,0.42);
        }
        if (y < -16) {
          const k = -y-16, cut = abs(x-17*w);
          if (k > 3 && abs(cut-2.5*(k-4)) < 1.3+0.12*k || k < 3 && mod(x+10*floor(y), 32)<20) return foam;
          if (mod(y,6)<1.5 && mod(x+9*floor(y/6),32)<13) return mix(c,sea,0.6);
          return mix(sea, a, k/38);
        }
        for (let i=0;i<3;i++) {
          const t = X + i*15 + 0.12*(Y-39), h = 64-i*7;
          if (Y > 19 && Y < h && abs(t)<5.7-i*0.8) return Y>h-5 ? a : t < 1 ? b : shade(b,0.74);
        }
        if (Y>17 && Y<44+X*0.35 && X>-40 && X<6) return mod(Y-0.35*X,5)<2 && mod(X,5)<3 ? a : c;
        if (Y>38 && Y<71 && abs(X-10)<0.8 || abs(Y-70+abs(X-10)*1.25)<1.32 && Y>31 && X<32) return a;
        if (X < -2 && abs(Y-60 + (X+3)*(0.19+puff)) < min(5,-X*0.28) && abs(x) < len/2-2) return mix(c,sky,0.47);
        const disc = hypot((x-38)*0.88,y-sun);
        if (x>23 && x<57) for (const [cx,cy] of [[45,4],[52,10],[39,8]]) {
          const l = abs(x-cx);
          if (l<4.8 && abs(y-cy-l*0.63+l*l*0.088)<0.96) return a;
        }
        if (disc<14) return mix(c,foam,0.43);
        return ramp([mix(c,sky,0.16),sky,a],(y+16)/85);
      };
    };
    return sheet && [easel(sheet, draw, { along:true, dim:0.96 })];
  },
};

// 站名太小就不写，只留换乘的空心菱形。每条线跨过画纸的左右边，接回自己。
const metro = {
  id: 'rdmetro', name: '换乘站', lat: 45, bare: true,
  hues: [hues([149,142,125], [22,57,116], [209,48,38], [255,245,214])],
  make(r, lat) {
    const sheet = globe(lat), flip = r.pick(pair), h = r.pick([0,6,-6]), shift = r.pick([-67,-11,29,76])+r.num(-6,6);
    const roads = [
      [3,[[-90,-10],[-52,-10],[-34,8],[4,8],[28,-16],[63,-16],[69,-10],[90,-10]]],
      [4,[[-90,49],[-52,49],[-25,22],[-25,-31],[-50,-56],[-90,-56]]],
      [4,[[90,49],[72,49],[45,22],[45,-31],[70,-56],[90,-56]]],
      [0,[[-90,26],[-61,26],[-42,7],[-42,-19],[-25,-36],[20,-36],[32,-24],[32,14],[44,26],[90,26]]],
      [1,[[-90,-19],[-56,-19],[-33,4],[10,4],[26,20],[56,20],[72,4],[78,4]]],
      [6,[[-61,16],[-45,32],[8,32],[17,23],[17,-41],[4,-54],[-20,-54]]],
      [5,[[-90,-41],[-59,-41],[-48,-30],[-9,-30],[2,-19],[2,41],[21,60],[55,60]]],
      [1,[[90,-19],[79,-19],[57,3],[57,48],[50,55]]],
      [5,[[90,-41],[71,-41],[57,-27],[57,-11]]],
      ...pair.map(v => [7,[[90,40],[80,40],[69,29],[69,-21],[79,-31],[90,-31]].map(([x,y])=>[v*x,y])]),
    ];
    const stops = [[-42,-5],[-25,4],[-35,32],[2,32],[2,4],[17,11],[17,-36],[38,20],[57,26],[57,3],[-25,-30],[-61,26],[2,-19],[32,-24],[45,-31],[-56,-19],[-69,26],[69,26],[-69,-19],[69,-19]];
    const line = roads.flatMap(([index, pts]) => pts.slice(1).map(([x,y],i) => {
      const [x0,y0] = pts[i], l = hypot(x-x0,y-y0);
      return {index,x0,y0,l,dx:(x-x0)/l,dy:(y-y0)/l};
    }));
    const draw = p => {
      const [a,b,c] = ink(p), black = shade(a,0.33);
      const inks = [a,b,c,...(p.real ? [[133,204,214],[17,143,101],[248,182,30],[49,42,48],[149,57,110]] : [mix(c,a,0.32),mix(b,a,0.48),mix(b,c,0.38),black,shade(b,0.62)])];
      return q => {
        const k = mod((q.lon-FRONT-shift+90)/180,2), x = (mod(k,1)-0.5)*180*flip, y = q.lat-h-6;
        for (const [cx,cy] of stops) {
          const r = abs(x-cx)+abs(y-cy);
          if (r<5.8) return r<3.1 ? c : black;
        }
        let color = c;
        for (const {index,x0,y0,l,dx,dy} of line) {
          const t = (x-x0)*dx+(y-y0)*dy, d = (y-y0)*dx-(x-x0)*dy;
          const w = index===3 ? 3.9 : 1.95;
          if (t < -w || t > l+w || abs(d)>w+3) continue;
          if (abs(d)<w && t>-0.8 && t<l+0.8 || index!==3 && d>0 && t>5 && t<l-5 && abs(off(t-l/2,12))<1.14) color = inks[index];
        }
        return color;
      };
    };
    return sheet && [easel(sheet,draw,{along:true,dim:0.98})];
  },
};

// 三艘船各带一张兜风的帆，帆脚和桅杆都拴在自己的船上。外面的浪头追得慢。
const longship = {
  id: 'rdlongship', name: '北欧长船', lat: 45, ...rig,
  hues: [hues([46,38,33], [16,54,79], [191,56,32], [252,197,72])],
  make(r, lat) {
    const s = new Sheet(), sea = new Sheet(), flip = r.pick(pair), start = FRONT + r.num(-9,9);
    const rot = spin(at(0, FRONT), r.num(-5,5)), breadth = r.pick([28,30,32]), stripes = r.pick([5,7,9]);
    for (let k=0;k<3;k++) {
      const X = start+k*120, F = (pts) => face(s, pts.map(([x,y])=>[X+flip*x,y]));
      const rope = (...pts) => wire(s, pts.map(([x,y])=>[X+flip*x,y]), 0);
      for (const v of pair) {
        F([[0,-24],[v*22,-24],[v*22,-8],[0,-8]]);
        F([[v*22,-24],[v*37,-22],[v*43,-3],[v*22,-8]]);
        F([[v*37,-22],[v*49,-14],[v*54,1],[v*47,1],[v*43,-3]]);
        F([[v*54,1],[v*54,13],[v*47,18],[v*44,12],[v*48,9],[v*47,1]]);
      }
      const sail = (i,j) => {
        const u = i/2, v = 1-u*u;
        return [u*breadth + [0,6,1][j], [3,21,38][j] + [-3,0,2][j]*v - 3*u];
      };
      for (let i=-2;i<2;i++) for(let j=0;j<2;j++) F([sail(i,j),sail(i+1,j),sail(i+1,j+1),sail(i,j+1)]);
      rope([0,-8],sail(0,0));
      rope(sail(0,2),[1,45]);
      rope([-43,-3],sail(-2,2));
      rope([43,-3],sail(2,1));
    }
    const ship = p => {
      const [dark, red, gold] = ink(p), cloth = mix(gold,white,0.58), tar = shade(dark,0.5);
      return q => {
        const x = off(q.lon-start,120)*flip, u = abs(x), y = q.lat;
        if (y < -5 || u>41) {
          const h = y + 14 - 6*(u/44)**3, dist = hypot(off(x,11),h);
          if (u<38.5 && dist<5.5) {
            if (dist<1.35 || dist>4.45) return tar;
            return mod(round(x/11),2) ? gold : h > 0 ? red : cloth;
          }
          if (u>44 && y>7) return hypot(u-49,y-13)<1.8 ? tar : gold;
          return h>5 ? gold : h>0 ? red : h < -7 ? tar : dark;
        }
        const a = (y-1)/38, wind = 6*sin(a*PI), t = (x-wind)/breadth, v = (t+1)*stripes/2;
        if (a>0.96-0.07*t || y<4-3*t*t-3*t) return tar;
        return shade(mod(floor(v),2) ? cloth : red, 0.8+0.18*cos(t*2)+0.08*sin(v*PI));
      };
    };
    const n = r.pick([18,24]), step = 360/n;
    range(n, i => {
      const x = i*step;
      face(sea,[[x,-33],[x+step,-33],[x+step,-19],[x+step*0.35,-14],[x,-19]]);
    });
    const waves = p => {
      const [a,,c] = ink(p), frost = mix(c,white,0.76), blue = p.real ? [36,121,148] : mix(a,c,0.35);
      return q => {
        const y = q.lat-2.7*sin(q.lon*n*RAD);
        return abs(y+18.1)<1.8 || abs(y+25.5)<0.88 ? frost : y > -26 ? blue : a;
      };
    };
    return stack(lat, layer(s,0.9,rot,ship),layer(sea,1,rot,waves));
  },
};
export default [wheel, cyclone, liner, metro, longship];
