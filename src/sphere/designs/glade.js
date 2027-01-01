// 把树和光分开。树在眼前走，透过树隙看见后面走得更快的光。
import { at, spin, RAD } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { glow, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel, globe } from './canvas.js';

const { abs, min, max, sin, cos, sqrt, hypot, floor, round } = Math;
const mod = (x, w) => x - floor(x / w) * w, off = (x, w = 360) => mod(x + w / 2, w) - w / 2;
const white = [255, 255, 255], pair = [-1, 1], clip = (t) => min(1, max(0, t));
const hues = (line, ...tones) => [{ line, tones }];
const tilt = (a) => spin(at(0, FRONT + 90), a);
const together = (...layers) => layers.every((l) => l.sheet) ? layers : null;
const face = (s, points, color = 0) => s.face(points.map(([x, y]) => at(y, x + FRONT)), {
  color, line: 'line', euler: points.map((a,i) => a[1] === points[(i+1)%points.length][1]),
});
const line = (s, points, color = 'line') => {
  const ids = points.map(([x, y]) => s.node(at(y, x + FRONT), color));
  ids.slice(1).forEach((v, i) => s.line(ids[i], v, { color, euler: true }));
};
// 留一档深墨，一档日光。手挑的三色原样用，明暗次序跟原来的配色。
function inks(p) {
  const [a, b, c] = byLight(p), [x, y, z] = byLight(baseOf(p)).map(light);
  return p.real ? [a, b, c] : [
    chosen(p, a) ? a : shade(a, min(1, 44 / max(1, x))),
    chosen(p, b) ? b : y < 103 ? mix(b, white, (103 - y) / (255 - y)) : shade(b, min(1, 154 / y)),
    chosen(p, c) ? c : mix(c, white, (214 - z) / (255 - z || 1)),
  ];
}

// 林带两头是空的。过了最外一排节点就不用再算雾和树皮。
function screen(sheet, draw, more) {
  return { ...easel(sheet, draw, more), cells: (p) => {
    const f = draw(p);
    return paint((q) => abs(q.lat) < 47 ? f(q) : null);
  } };
}

// 鹿角也像树枝。鹿和林子一起往下挪几度，鹿身落在赤道上。后腿收起，前蹄伸出去，树从身前身后轮流掠过。
function stag(k, v) {
  const marks = [], brush = (tone, p, wide) => marks.push({ tone, p: p.map(([x, y]) => [x * k * v, y * k]), wide: wide && wide * k });
  brush(1, [[-16,3], [-20,-5], [-29,-7], [-36,-12]], 2.5);
  brush(1, [[9,0], [15,-6], [21,-7], [20,-13]], 2.5);
  brush(0, [[-12,2], [-16,-7], [-24,-12], [-30,-22]], 2.8);
  brush(0, [[10,-1], [16,-5], [25,-3], [32,-4]], 2.5);
  brush(0, [[-16,4], [-24,10], [-22,4], [-17,1]]);
  brush(0, [[-17,6], [-8,7], [6,5], [12,8], [16,17], [19,17], [18,6], [15,0], [11,-3.2], [2,-2], [-7,-.6], [-15,-5], [-19,0]]);
  brush(0, [[15,16],[17,21],[21,21],[27,17],[27,15],[22,15],[18,13]]);
  brush(0, [[17,19], [10,24], [14,24], [19,21]]);
  brush(2, [[18,21],[10,27],[5,33],[6,38]], 1.9);
  brush(2, [[10,27],[3,28],[-3,34]], 1.8);
  brush(2, [[13,25],[15,31],[14,36]], 1.7);
  brush(2, [[20,21],[20,27],[25,32],[26,36]], 2);
  brush(2, [[21,28],[19,35]], 1.6);
  brush(3, [[21.1,18.7],[21.8,18.6]], 2.24);
  return sketch(marks);
}
const deer = {
  id: 'glstag', name: '林间白鹿', lat: 45, bare: true, tight: 1.04,
  hues: hues([31, 44, 41], [16, 50, 49], [92, 140, 100], [255, 234, 217]),
  make(r, lat) {
    const low = r.num(2, 8), s = new Sheet(), k = r.num(.88, 1.04), leap = stag(k, r.pick(pair)), slide = r.num(-3, 3);
    const n = r.pick([3, 4]), step = 360 / n, grain = noise(r), jump = r.num(0, 7);
    for (let i = 0; i < n; i++) {
      const x = (i + .5) * step + slide, lean = r.num(-2, 3);
      for (const v of pair) {
        const u = x + v * 10, a = u + v * lean;
        face(s, [[u-6,-40],[u+6,-40],[u+3,-12],[u-3,-12]]);
        face(s, [[u-3,-12],[u+3,-12],[a+3,10],[a-3,10]]);
        face(s, [[a-3,10],[a+3,10],[a+4,32],[a-4,32]]);
        face(s, [[a-4,32],[a+4,32],[a+6,45],[a-6,45]]);
        face(s, [[a+3*v,10],[a+v*17,25],[a+v*24,43],[a+v*14,35],[a+4*v,32]]);
      }
    }
    const forest = (p) => {
      const [d, m, l] = inks(p), sand = p.real ? [255, 189, 85] : mix(m, l, .62), ink = shade(d, .45);
      const dyes = [mix(l, white, .56), mix(m,l,.42), glow(sand), ink];
      return (q) => {
        const { x, z } = q, y = q.lat + low, a = off(q.lon - FRONT, step), u = a + 3 * sin(a * RAD * n) * cos(y * .09);
        const f = grain(7*x, y/15, 7*z), b = grain(38*x, y/3, 38*z), g = y + f * 7 + 2 * b;
        let c = ramp([sand, m, d, ink], (y + 25 + f * 7) / 70);
        const j = off(u, step / 7);
        if (abs(j) < 1.6 + y * .014 || g > 15 + 2.5 * abs(j)) c = mix(c, d, .58);
        if (g < -17) c = mix(m, d, .6 - b * .22);
        if (g < -26) c = shade(d, .65 + .23 * b);
        if (g < -18 && b > .52) c = sand;
        return abs(a) < 44 && abs(y - 1) < 44 ? leap(a, y + jump, c, dyes) : c;
      };
    };
    const trunks = (p) => {
      const [d,m] = inks(p);
      return ({ lat: y,lon }) => mix(shade(d,.55),m,.03+.22*clip(1-abs(y+15)/25)*clip(cos(lon*.54+y*.06)));
    };
    return together(easel(globe(lat), forest, { ratio: .9, dim: .88, along: true }), screen(plain(s, lat), trunks));
  },
};

// 同一枝上三片叶子各有轻重。只在竹节处牵线，叶子之间是真空。
function bambooScreen(r, n, phase, wash) {
  const s = new Sheet(), width = 360 / n, wind = r.num(-.16,.16);
  for (let i = 0; i < n; i++) {
    const pivot = i * width + phase + r.num(-1, 1), slope = wind + r.num(-.032, .032), flip = r.pick(pair);
    const pt = (x, y) => [pivot + x + slope*y, y], ys = [-44, -26, -7, 10, 28, 44];
    const widths = [4.2, 3.7, 3.2, 2.9, 3.1, 3.2], edge = (j, v) => pt(v*widths[j], ys[j]);
    for (let j = 0; j < 5; j++) face(s, [edge(j,-1),edge(j,1),edge(j+1,1),edge(j+1,-1)], 0);
    for (let j = 1; j <= 4; j++) {
      const v = (j % 2 ? -1 : 1) * flip, y = ys[j], P = (a, b) => pt(a*v, y+b);
      const start = P(13,6), end = P(21,9);
      if (wash && j%2===0) {
        line(s,[edge(j,v), start], 0);
        face(s,[start,P(21,3),P(28,-8),P(16,-1)],1);
        continue;
      }
      line(s, [edge(j,v),start,end], 0);
      face(s, [start, P(16,-2), P(12,-14), P(11,-4)], 1);
      face(s, [end, P(27,3), P(31,-11), P(22,1)], 0);
      face(s, [end, P(26,14), P(32.4,15), P(29,9)], 2);
    }
  }
  const colors = (p) => {
    const [d,m,l] = inks(p), ink = wash ? mix(m,l,.19) : d, tint = wash ? l : m;
    const leaves = [ink, mix(ink,tint,.18), mix(ink,tint,.49)];
    return (i) => [...(i === 'line' ? shade(ink,.7) : leaves[i]).map(round),255];
  };
  return { sheet:s, colors };
}
const bamboo = {
  id: 'glbamboo', name: '竹间月', lat: 45, bare: true, tight: 1.08,
  hues: hues([42, 49, 44], [23, 36, 35], [109, 132, 118], [251, 241, 204]),
  make(r, lat) {
    const rot = tilt(r.num(-3, 3)), n = r.pick([4, 5]), a = bambooScreen(r,n,180/n,false), b = bambooScreen(r,4,58,true);
    const f = noise(r), moon = (p) => {
      const [,m,l] = inks(p);
      return (q) => {
        const v = f(q.x * 2, q.y * 2, q.z * 2, 3);
        return glow(mix(l,m, .05 + .26*v - .12*q.y));
      };
    };
    const leaves = ({sheet,colors},ratio) => ({sheet:plain(sheet,lat),colors,ratio,rot});
    return together(leaves(a,1),leaves(b,.78),easel(globe(lat),moon,{ratio:r.num(.35,.46),rot,rim:(p)=>inks(p)[2]}));
  },
};

// 把树梢劈成一把肋条。外圈矮，里圈高，树顶之间留一圈夜空。
function towers(r, n, shift, low, level) {
  const s = new Sheet(), wide = 360/n;
  for (let i = 0; i < n; i++) {
    const a = i*wide + shift, top = level + r.num(-3,3), neck = top - 30;
    const P = (x,y) => [a+x,y], crown = (x,y) => P(x,top+y);
    const steps = max(1, Math.ceil((neck-low)/23)), base = (k,v) => P(v*(k ? 4.8 : 10), low + (neck-low)*k/steps);
    for (let j=0;j<steps;j++) face(s,[base(j,-1),base(j,1),base(j+1,1),base(j+1,-1)]);
    for (const v of pair) {
      const A = base(steps,v), B = crown(v*9,-17), C = crown(v*18,-11);
      const D = crown(v*29,0), E = crown(v*17,-4), F = crown(v*7,-6);
      face(s,[A,B,crown(0,-12)]);
      face(s,[B,C,E,F]);
      face(s,[C,D,E]);
      line(s,[A,crown(v*18,-19),D]);
      line(s,[crown(v*18,-19),crown(v*31,-9),D]);
      line(s,[F,crown(v*10,2),E]);
    }
    face(s,[base(steps,-1),base(steps,1),crown(0,-12)]);
    face(s,[crown(-9,-17),crown(0,-12),crown(9,-17),crown(7,-6),crown(-7,-6)]);
    line(s,[crown(-7,-6),crown(0,2),crown(7,-6)]);
  }
  const paint = (p) => {
    const [d,m,l]=inks(p), neon=p.real?[84,241,247]:mix(m,l,.5);
    return ({lon,lat:y}) => {
      const x=off(lon-FRONT-shift,wide), h=level-y;
      if(h<7) return abs(x)>13 ? glow(l) : neon;
      if(h<24) return mix(m,l,abs(off(x,8))*.12);
      const beam=abs(off(x+.12*y,5));
      return beam<.84 ? (h<31?l:m) : mix(d,m,.35+.3*sin(y/5));
    };
  };
  return {s,paint};
}
const grove = {
  id:'glgrove', name:'霓虹巨树', lat:45, bare:true, tight:1.09,
  hues:hues([251,148,241],[42,24,90],[205,44,160],[255,213,133]),
  make(r,lat) {
    const n=r.pick([4,5]), rot=tilt(r.num(-3,3)), shift=r.pick(pair)*r.num(12,24);
    const a=towers(r,n,180/n+shift*.21,-36,r.num(7,14)), b=towers(r,4,shift,-43,r.num(34,40));
    const put=({s,paint},ratio)=>screen(plain(s,lat),paint,{ratio,rot,rim:(p)=>mix(inks(p)[1],inks(p)[2],.46)});
    const walk = new Sheet();
    for(let i=0;i<18;i++) {
      const y=-25+4*sin(i*60*RAD), h=-25+4*sin((i+1)*60*RAD), x=i*20;
      face(walk,[[x,y],[x+20,h],[x+20,h+5],[x,y+5]]);
    }
    const deck=(p)=>{const [,m,l]=inks(p); return ({lon})=>mix(l,m,.4+.35*sin(lon*RAD*9));};
    return together(put(a,1),put(b,.78),screen(plain(walk,lat),deck,{rot,ratio:.9,dim:.7}));
  },
};

// 莫奈的河岸。岸上只画一次，水下按行把同一片树林推开，再用一笔一笔的横光打散。
const poplars = {
  id:'glriver', name:'杨林倒影', lat:45, bare:true,
  hues:hues([98,96,122],[47,55,88],[151,150,189],[255,222,177]),
  make(r,lat) {
    const low=r.num(0,7), wind=r.num(-.08,.08), f=noise(r), w=r.pick([90,120,120]), h=r.num(10,16);
    const disk=r.num(5,8.3), trees=range(360/w*4,(i)=>({
      x:(i+.5)*w/4 + r.num(-3,3), high:r.num(32,54), fat:r.num(6.1,10.8), t:r.num(-.06,.06),
    }));
    const draw=(p)=>{
      const [d,m,l]=inks(p), leaf=p.real?[94,119,131]:mix(d,m,.54), peach=p.real?[255,159,109]:mix(l,m,.32), snow=mix(l,white,.76);
      return ({lat,lon,row,x,z})=>{
        const y=lat+low, a=lon-FRONT, ripple=f(x*8,row*2.6,z*8), b=f(x*24,abs(y)*.46,z*24);
        const river=y<0, under=clip(-y/18);
        const u=river?a+ripple*(2+under*6)+.86*sin(y*.92):a;
        const v=abs(y)*(river?1.04:.98), sun=off(u,w), gap=hypot(sun,v-h);
        let c=ramp([l,peach,l,m,d],(v+3*ripple+3*b+6)/69);
        c=mix(c,l,clip(1-gap/31)*.62);
        if(gap<disk) c=glow(snow);
        const bank=3+3*f(10*x,0,10*z)+1.5*b;
        if(v<bank+4) c=mix(m,leaf,.62);
        if(v<bank) c=mix(d,leaf,.38+b*.6);
        const tree=trees[mod(floor((u-wind*v)/(w/4)),trees.length)];
        const e=off(u-tree.x)-(wind+tree.t)*v, t=(v-8)/(tree.high-8);
        const branch=tree.fat*sqrt(max(0,4*t*(1-t)))+b*3.5+1.6*sin(v*.72+tree.x);
        if(v>6 && v<tree.high+1 && abs(e)<branch) {
          c=ramp([d,leaf,m,peach],.36+.45*b-.28*e/tree.fat);
        }
        if(v<tree.high-5 && abs(e)<1.55-v*.017) c=d;
        if(!river) return c;
        if(abs(sun)<3+under*6 && ripple>.12 && v>5) return glow(l);
        if(v<1.5) return d;
        return mix(c,m,.14+.27*under+.19*ripple);
      };
    };
    return together(easel(globe(lat),draw,{dim:.88,along:true}));
  },
};

// 彩窗。铅条沿山脊和树枝走，小片玻璃只用在枝头，瀑布要整条亮到底。
const glass = {
  id:'glfalls', name:'彩林飞瀑', lat:45, bare:true,
  hues:hues([35,28,43],[24,45,69],[28,146,164],[255,210,94]),
  make(r,lat) {
    const n=r.pick([3,4]), w=360/n, low=r.num(4,10), f=noise(r), side=r.pick(pair);
    const peak=r.num(-9,8), high=r.num(14,21), tiltFall=r.num(-.39,.45), drop=r.num(3.7,7);
    const leaves=range(142,()=>[r.num(-w*.6,w*.6),r.num(-12,52),r.next()]);
    const draw=(p)=>{
      const [d,m,l]=inks(p), lead=shade(d,.42), orange=p.real?[239,109,34]:mix(m,l,.54);
      const fire=p.real?[169,37,37]:mix(d,m,.57), sapphire=p.real?[53,86,164]:mix(d,m,.51);
      const ice=mix(m,white,.79), cream=mix(l,white,.66), lake=mix(m,d,.35);
      return ({lon,lat,x,z})=>{
        const y=lat+low, u=off(lon-FRONT,w)*side, a=abs(u), s=sin(y*.21), g=f(x*19,y*.36,z*19);
        const trunk=.31*w-max(0,y)*.25+2*sin(.13*y), root=y+31-.3*(a-18)+g*3;
        const limb=abs(y-22+.64*(a-21)-1.7*cos(.38*u));
        if(root<0) {
          const pool=abs(u+6*cos(y*.2));
          if(pool<14+abs(y+30)*.61) return abs(off(y,6))<.98?ice:mix(m,sapphire,.27+.36*g);
          return mod(y+u*.4,8)<1.6?lead:ramp([d,fire,orange,l],.48+g*.7);
        }
        const fork=abs(a-trunk-.85*(y+7));
        if(y<37 && (abs(trunk-a)<3.6 || (limb<2 && a>8 && a<trunk) || (fork<2.3 && y>-7))) {
          return a<trunk-1 && abs(trunk-a)<3.4 ? mix(fire,d,.7) : lead;
        }
        if(y>36-.72*a+g*5 || (y>-13+g*10 && a>w*.34) || (y>15+g*8 && a>w*.15)) {
          let first=1e6, second=1e6, dye=0;
          for(const [b,h,t] of leaves) {
            const dist=(u-b)**2+(y-h)**2*1.3;
            if(dist<first) { second=first; first=dist; dye=t; }
            else if(dist<second) second=dist;
          }
          if(sqrt(second)-sqrt(first)<1.22 && y<57) return lead;
          if(y>49) return mix(fire,d,clip((y-52)/18));
          return dye>.85?glow(l):shade(ramp([fire,orange,l],dye),.96+.22*g);
        }
        const crest=high-abs(u-peak)*.79 + 1.92*sin(u*.42);
        if(y>crest+1) {
          const band=hypot(u-peak,(y-16)*1.19);
          if(abs(off(band,10))<.79) return orange;
          return ramp([cream,l,orange,fire],band/58);
        }
        if(abs(y-crest)<1.4) return lead;
        if(y>2+3*cos(u*.15)) {
          if(y>crest-6 && y>12+g*5) return ice;
          return u>peak?mix(sapphire,m,.19*g+.13):mix(m,ice,.32+.33*g);
        }
        const falls=u-tiltFall*y+1.9*sin(.22*y), edge=abs(falls)-(drop-y*.24);
        if(y<2 && edge<0) return abs(off(falls,6))<1.7?glow(ice):m;
        if(y<2 && edge<1.8) return lead;
        return abs(off(y+a*.34,9))<.93?lead:ramp([d,lake,m],.36+.53*g+.12*s);
      };
    };
    return together(easel(globe(lat),draw,{rim:(p)=>shade(inks(p)[0],.52)}));
  },
};

export default [deer, bamboo, grove, poplars, glass];
