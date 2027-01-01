// 地球仪和天球仪。几层半径不同的南极，拼出车出来的底座。
import { at, lift, RAD } from '../vec.js';
import { byLight, baseOf, chosen, light } from '../colors.js';
import { dice, plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { EARTH } from '../earth.js';
import { cover, glow, local, mix, noise, paint, shade, sketch } from '../paint.js';
import { easel } from './canvas.js';
import { FRONT as F } from './bands.js';

const { abs, min, max, round, floor, cos, sin, hypot, atan2, PI } = Math;
const mod = (x, n) => x - n * floor(x / n), off = (x, n = 360) => mod(x + n / 2, n) - n / 2;
const rig = { bare: true, tight: 1.06 }, both = [-1, 1], white = [255, 255, 255];
const tint = (line, ...tones) => ({ line, tones });
function ink(p) {
  // 布面和海岸要分得开，换了颜色的那一格交给玩家。
  const old = byLight(baseOf(p));
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const k = light(old[i]), b = max([0, 105, 208][i], min([53, 162, 255][i], k));
    return b > k ? mix(c, white, (b - k) / (255 - k)) : shade(c, b / (k || 1));
  });
}
const metal = p => {
  const [d, m, l] = ink(p);
  return [d, m, l, mix(d, m, .48), mix(m, l, .5), shade(d, .52), mix(d, l, .7)];
};
const piece = (s, lat, ratio, dyes = metal, rot) => ({ sheet: plain(s, lat), ratio, ...(rot && { rot }),
  colors: p => { const a = dyes(p); return k => [...(k === 'line' ? p.line : a[k]).map(round), 255]; } });
const done = (...a) => a.every(l => l.sheet) ? a : null;
// 长的纬线才需要沿纬圈绕，短边直接拉直，数帆时能少算很多弧。
const face = (s, pts, color, line = 'line') => s.face(pts.map(([x,y]) => at(y,x)), {
  color, line, euler: pts.map(([x,y],i) => {
    const [u,v] = pts[(i+1)%pts.length];
    return y === v && abs(off(x-u)) > 23;
  }),
});
function wire(s, pts, color = 'line') {
  const v = pts.map(([x, y]) => s.node(at(y, x)));
  v.slice(1).forEach((b, i) => s.line(v[i], b, { euler: true, color }));
}
function band(s, n, rows, fill, start = F) {
  for (let i = 0; i < n; i++) rows.slice(1).forEach((b, j) => {
    const a = rows[j], x = start + i * 360 / n, z = start + (i + 1) * 360 / n;
    const c = typeof fill === 'function' ? fill(i, j) : fill[j];
    if (c != null) face(s, [[x, a], [z, a], [z, b], [x, b]], c);
  });
  return s;
}
const lid = (s, n, y, tone, x = F) => face(s, range(n, i => [x + i * 360 / n, y]), tone);
function knob(s, y, n, colors) {
  band(s, n, y, (i, j) => colors[j][i % colors[j].length]);
  lid(s, n, y.at(-1), colors.at(-1)[0]);
  return s;
}
// 一张经纬网给各件共用，格子涂色仍由每件自己决定。
const grids = new Map();
function globe(lat) {
  if (!grids.has(lat)) {
    const h=min(75,lat), s=band(new Sheet(),16,range(7,i=>(i-3)*h/3),()=>0,F-11.25);
    if(h===75) for(const v of both) lid(s,16,75*v,0,F-11.25);
    grids.set(lat,plain(s,lat));
  }
  return grids.get(lat);
}
const canvas = (lat, ratio, draw) => easel(globe(lat), draw, { ratio, along: true, dim: .88 });
function paintOn(s, lat, ratio, draw, low = -90, high = 90, opt = {}) {
  return easel(plain(s, lat), draw, { ratio, along: true, dim: .82, ...opt, cells: p => {
    const f = draw(p);
    return paint(q => q.lat < low - 1 || q.lat > high + 1 ? null : f(q));
  } });
}
const view = r => r.pick([-90, -112.5, -22.5, -202.5, -45]);
const land = (x, row) => {
  const a = EARTH[max(0, min(119, row))];
  return a[floor(mod(x + 180, 360) * a.length / 360)];
};
const edge = (x, j, k, read = land) => {
  const w = 360 / EARTH[j].length;
  return !k !== !read(x + w, j) || !k !== !read(x - w, j) || !k !== !read(x, j + 1) || !k !== !read(x, j - 1);
};
const grid = (x, y, n) => min(abs(off(x, n)) * cos(y * RAD), abs(off(y, n)));

// 子午圈的轴平放，转起来只有刻度在走，圈不会倒。
function meridian(lat, ratio, az, wide = 7) {
  const s = band(new Sheet(), 24, [-wide,wide], [1]);
  return paintOn(s,lat,ratio,p => {
    const [d,m,l] = ink(p);
    return q => abs(q.lat) > wide - 2 ? d : abs(off(q.lon,15)) < .96 || (abs(off(q.lon,5)) < .75 && q.lat > 0) ? l : m;
  },-wide,wide,{rot:lift(at(0,F+az)),rim:p=>ink(p)[0]});
}

// 暗处先铺一条断续的天河，再用细线把最亮的几颗星连起来。
function heavens(r, silver = false) {
  const grain = noise(r), angle = r.num(0, 6.28), sign = r.pick(both);
  const paths = [
    [[-33,-9],[-23,9],[-5,16],[3,0],[24,-14],[34,4],[11,14],[3,0]],
    [[-32,10],[-19,-6],[-6,4],[10,-13],[23,10],[33,16]],
    [[-33,-6],[-18,0],[-5,12],[16,17],[7,-2],[21,-10],[34,0]],
    [[-33,3],[-14,14],[0,-5],[-14,-14],[-33,3],[0,-5],[19,-12],[32,8]],
  ], offset = r.int(0,3);
  const nets = range(4, i => {
    const y = r.int(-6, 6), dir = i % 2 ? -sign : sign;
    const spread = r.num(.85,1.12);
    return paths[(i+offset)%4].map(([a,b]) => [dir*a, b*spread+y]);
  });
  return p => {
    const [d,m,l] = ink(p), gold = p.real && !silver ? [255,179,52] : m;
    return q => {
      const x = off(q.lon-F,90), y = q.lat, dust = grain(q.x*22,q.y*22,q.z*22,2);
      const mist = abs(q.y + .52 * sin(q.lon*RAD + angle)) + dust*.28;
      let c = silver ? mix(l,d,.1 + .21*cover(mist-.16,.4)) : mix(d,m,.53*cover(mist-.15,.48));
      if (dust > .55) c = silver ? m : l;
      if (abs(y) > 33) return c;
      const net = nets[mod(round((q.lon-F)/90),4)];
      for (let i = 0; i < net.length; i++) {
        const [a,b] = net[i], u = x-a, v = y-b, h = abs(u)+abs(v);
        if (h < 2.2) return silver ? d : glow(l);
        if (h < (i%3 ? 3.6 : 6.4) && (h < 3.6 || min(abs(u),abs(v)) < 1.1)) return silver ? m : gold;
        if (i) {
          const dx = net[i-1][0]-a, dy = net[i-1][1]-b, t = u*dx+v*dy;
          if (t > 0 && t < dx*dx+dy*dy && abs(u*dy-v*dx) < .72*hypot(dx,dy)) c = mix(c,silver ? d : l,.65);
        }
      }
      return c;
    };
  };
}

// 小表盘围着整颗球走，每个时位十格，留两格空隙。
const numerals = ['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
const hours = {
  id:'gqhours', name:'地球钟', lat:75, ...rig,
  hues:[tint([58,36,25],[26,36,43],[208,56,30],[255,240,193]),tint([60,38,17],[27,43,43],[196,116,30],[255,226,159])],
  make(r,lat) {
    const a = view(r), t = r.pick(both)*r.num(5,33), noon = r.int(0,23), side = r.pick(both);
    const map = p => {
      const [d,m,l] = ink(p);
      return q => {
        const x = q.lon+a, y = q.lat, k = land(x,q.row), day = off(q.lon-F+t) * side > 0;
        const g = grid(x,y,15), c = day === !!k ? d : l;
        if (abs(off(q.lon-F+t,180)) < .9) return m;
        return edge(x,q.row,k) && k ? m : mix(c,day===!!k ? l:d,.3*cover(g-.53));
      };
    };
    const dial = p => {
      const [d,m,l] = ink(p);
      return q => {
        const col = q.col-142, u = mod(col+5,10), y = abs(q.lat), n = mod(noon+floor((col+5)/10),24);
        const row = floor((5-q.lat)/2), j = u<5 ? u-1 : u-5;
        if (y>8.9) return m;
        if (y>5.6) return u===0 ? d : u===4 ? m : l;
        const digit = numerals[u<5 ? floor(n/10) : n%10];
        return j>=0 && j<3 && (digit[row] & (4>>j)) ? n%6 ? d : m : l;
      };
    };
    const strip = band(new Sheet(),24,[-11,11],[0],F-7.5), pointer = new Sheet(), arms = r.pick([4,5]);
    // 读数针长在弧形表架上，让表带从它下方穿过去。
    for (let i=0; i<arms; i++) {
      const x = F+i*360/arms;
      face(pointer,[[x,-9],[x+9,-22],[x,-30],[x-9,-22]],1);
      face(pointer,[[x,-30],[x+9,-22],[x+6,-43],[x-6,-43],[x-9,-22]],0);
      face(pointer,[[x-6,-43],[x+6,-43],[x+90/arms,-54],[x,-54],[x-90/arms,-54]],1);
    }
    band(pointer,4*arms,[-60,-54],[0]);
    const stem = knob(new Sheet(),[-61,-66,-75],12,[[1],[5,0]]);
    knob(strip,[67,75],12,[[1]]);
    knob(pointer,[70,75],12,[[1,0]]);
    const foot = knob(new Sheet(),[-64,-70,-75],12,[[5],[1]]);
    return done(canvas(lat,.765,map),paintOn(strip,lat,.826,dial,-11,11,{rim:p=>ink(p)[2]}),
      piece(pointer,lat,.885),piece(stem,lat,.943),piece(foot,lat,1));
  },
};

// 月海边缘留碎屑。环形山靠一明一暗两道坡显出深浅，第谷坑外再刻长射纹。
function moonFace(r) {
  const rough = noise(r), turn = r.num(-13,13);
  const seas = [[-19,33,20,15],[-48,17,18,31],[16,27,12,10],[31,9,12,12],[50,-10,11,14],[59,17,8,7],
    [-16,-20,13,9],[-40,-24,8,9],[91,1,11,8],[150,28,8,9],[161,-36,15,12],[-94,-20,13,14],[-140,7,18,16]];
  const pits = [[-11,-41,7],[-20,10,6],[47,-32,5],[12,-9,3],[173,-2,9],[-139,-25,7],[95,30,9],[-86,34,7]];
  for (let i=0;i<110;i++) pits.push([r.num(-180,180),r.num(-65,65),r.num(1.6,4.8)]);
  const rows = range(120,i => pits.filter(([,y,k])=>abs(i*1.5-89.25-y)<k*1.8));
  return p => {
    const [d,,l] = ink(p), ash = mix(d,l,.1);
    return q => {
      const x = q.lon-F+turn, y = q.lat, c = cos(y*RAD), n = rough(q.x*15,q.y*15,q.z*15,3);
      let h = 1;
      for (const [a,b,w,t] of seas) h=min(h,hypot(off(x-a)*c/w,(y-b)/t)-1);
      let g = .2 + .62*cover(-h+n*.42,.25) + n*.25;
      for (const [a,b,k] of rows[q.row]) {
        const u = off(x-a)*c, v=y-b, z=hypot(u,v)/k;
        if (z<1.4) g = z<.76 ? .33 - .28*(u+v)/k : z<1.08 ? .83 + .4*(u+v)/k : g-.23*(1.4-z)*3;
      }
      const u = off(x+11)*c, v=y+41, radius=hypot(u,v), a=atan2(v,u);
      const ray = abs(sin(14*a+1.5*sin(5*a)+n*.4));
      if (radius<2.6) return l;
      return mix(ash,l,g-.025+max(0,1-radius/90)*cover(ray-.21,.34)*.88);
    };
  };
}
const moon = {
  id:'gqlunar', name:'月球仪', lat:75, ...rig,
  hues:[tint([65,48,34],[31,34,46],[196,135,55],[247,243,215])],
  make(r,lat) {
    const arm = new Sheet(), size = r.pick([14,17]), t = r.pick(both)*r.num(34,49);
    // 小地球钉在摆臂上，和臂同层；月球在后面独自转。
    const origin = F+t, reach = r.pick([56,62]);
    for (let i=0;i<2;i++) {
      const x = origin+i*180, n = 12;
      face(arm,range(n,j => [x+size*cos(j*PI/6),size*sin(j*PI/6)]),1);
      for(const v of both) {
        const row = (y,w) => [[x-w,v*y],[x+w,v*y]];
        const tip = [[x-size/2,v*size*.8660254],[x,v*size],[x+size/2,v*size*.8660254]];
        face(arm,[...tip,...row(size+9,4).reverse()],1);
        face(arm,[...row(size+9,4),...row(40,5).reverse()],1);
        face(arm,[...row(40,5),...row(reach,8).reverse()],1);
      }
    }
    const a = r.pick([23,102,-62]), small = p => {
      const [d,m,l] = ink(p), blue = p.real ? [24,102,157] : mix(d,m,.55);
      return q => {
        const u = off(q.lon-origin,180), v = q.lat, h = hypot(u,v);
        if (h<size-2.9) return land(a+u*81/size,floor(60+v*54/size)) ? l : blue;
        if (h<size-.8 || abs(u)<1.6) return m;
        return h < size+1 || u>0 ? shade(d,.55) : mix(m,l,.52);
      };
    };
    knob(arm,[69,75],12,[[1,3]]);
    const stand = knob(new Sheet(),[-54,-60,-67,-73],12,[[0],[1,3],[5]]);
    const spindle = knob(new Sheet(),[-64,-70,-75],12,[[3,1],[0]]);
    knob(spindle,[70,75],12,[[1,3]]);
    return done(easel(globe(lat),moonFace(r),{ratio:.726,rim:p=>metal(p)[6]}),meridian(lat,.797,-t*.66,10),
      paintOn(arm,lat,.866,small,-reach,reach,{rim:p=>ink(p)[0]}),piece(spindle,lat,.93),piece(stand,lat,1));
  },
};

// 科罗内利让星星钉在蓝色画里。这只天鹅侧身飞，羽毛用深浅两种蓝压出来。
function swanWing() {
  const a = [], fill = (tone,...p)=>a.push({tone,p}), line = (tone,wide,...p)=>a.push({tone,wide,p});
  fill(2,[-20,-3],[-36,12],[-43,37],[-31,24],[-25,29],[-17,15],[3,2]);
  fill(1,[-36,-8],[-22,2],[2,1],[14,-4],[26,3],[23,18],[29,27],[39,27],[43,19],[32,17],[33,3],[23,-10],[10,-15],[-11,-18],[-26,-11]);
  fill(3,[41,23],[53,16],[40,18]);
  line(0,3,[36,23],[37,23]);
  fill(1,[5,-3],[1,14],[-10,29],[-11,46],[-21,31],[-25,11],[-21,-1],[-10,-9]);
  for(let i=0;i<5;i++) {
    const x = -12-i*5, y = 43-i*5;
    fill(i%2?2:1,[-1-i*3,2],[x+2,y-15],[x,y],[x-5,y-17],[x+1,4],[-11,-5]);
    line(0,1.4,[x-2,y-5],[x-2,y-17],[x+6,2]);
  }
  line(2,3,[-29,-8],[-8,-13],[10,-10],[24,-3]);
  line(2,2,[-19,-5],[-7,3],[-2,2]);
  return sketch(a);
}
const bird = swanWing();
function star(s,x,y,w,tone) {
  const k = cos(y*RAD);
  const pts = range(8,i=>{
    const a = i*PI/4, r = i%2 ? w*.38 : w;
    return [x+r*cos(a)/k,y+r*sin(a)];
  });
  face(s,pts,tone,1);
}
const cygnus = {
  id:'gqcygnus',name:'蓝金天鹅',lat:60,...rig,
  hues:[tint([137,86,34],[14,43,102],[224,155,48],[255,229,145])],
  make(r,lat) {
    const cloud = noise(r), stars=new Sheet(), pillars=new Sheet(), dir=r.pick(both);
    const n = r.pick([5,6]), x0=F+180/n+r.num(-9,9);
    // 铜星有的高、有的低。下方的星从翅膀下面钻过去。
    for (let i=0;i<n;i++) {
      const x=x0+360*i/n, y = i%2 ? r.num(-3,12) : r.num(-23,-10);
      star(stars,x,y,9,2); star(stars,x+13,32,8,1);
      wire(stars,[[x,y+9],[x+13,24]],1);
      face(stars,[[x+28,-18],[x+33,-24],[x+28,-30],[x+23,-24]],2,1);
    }
    const d = r.pick([4,6]), w=90/d;
    band(pillars,4*d,[-60,-54,-49],[0,1]);
    for(let i=0;i<d;i++) {
      const x=F+(i+.5)*360/d;
      for(const v of both) {
        const arm = [[0,-49,w], [9,-38,6],[15,-29,5],[17,-20,5],[14,-10,0]];
        arm.slice(1).forEach(([u,y,b],j)=>{
          const [t,h,a]=arm[j];
          face(pillars,[[x+v*t,h],[x+v*(t+a),h],[x+v*(u+b),y],[x+v*u,y]],j%2?1:4);
        });
      }
      face(pillars,[[x,-41],[x+5,-34],[x,-26],[x-5,-34]],2);
    }
    const birds = range(4,i=>{
      const up = r.num(-.14,.21);
      return {to:local(0,F+i*90,51),k:r.num(.74,.84),s:i%2?-dir:dir,cos:cos(up),sin:sin(up)};
    });
    const draw = p => {
      const [d,m,l]=ink(p), blue=p.real?[53,121,189]:mix(d,m,.55), light=p.real?[173,216,242]:mix(d,l,.75);
      const pen=[d,light,mix(blue,light,.35),m];
      return q=>{
        const n=cloud(q.x*15,q.y*15,q.z*15,3), x=q.lon, y=q.lat;
        let c=mix(d,blue,.27+n*.48+cover(grid(x,y,30)-.46)*.4);
        if (n>.55) c=l;
        for (const b of birds) {
          const v=b.to(q);
          if(!v) continue;
          const u=(v[0]*b.s*b.cos+v[1]*b.sin)/b.k,h=(v[1]*b.cos-v[0]*b.s*b.sin)/b.k;
          c=bird(u,h,c,pen);
          for (const [a,t] of [[-25,-9],[-4,-8],[15,-9],[30,5],[-11,16],[-18,32],[-29,-29]]) {
            if (hypot(u-a,h-t)<2.2) return glow(l);
            if (abs(u-a)+abs(h-t)<4.3) return m;
          }
        }
        return c;
      };
    };
    band(stars,18,[51,59],i=>i%2?0:3);
    const seat=band(new Sheet(),24,[-59,-52,-46],(i,j)=>j?i%2?1:4:0);
    band(seat,24,[49,56],i=>i%3?1:2);
    return done(easel(globe(lat),draw,{ratio:.74,rim:p=>ink(p)[0]}),piece(stars,lat,.813),piece(seat,lat,.909),piece(pillars,lat,1));
  },
};

// 小太阳在银球外面追着星星跑。
function sunWheel(s,x,n) {
  const ray=(i,h)=>[x+h*cos(i*PI/n),h*sin(i*PI/n)];
  face(s,range(n,i=>ray(i*2,10)),1,1);
  for(let i=0;i<n;i++) face(s,[ray(i*2,10),ray(i*2+1,i%2?16:21),ray(i*2+2,10)],i%2?4:1);
}
// 每支长羽一边银一边灰，最里面的羽根埋进胸前的金托。
function wings(s, x, v, count, sweep) {
  const P=(u,y)=>[x+v*u,y];
  for(let i=0;i<count;i++) {
    const z= i*12, y=-38, h=[sweep,27,14,-4][i];
    const strip = [[12+z,y],[14+z,-24],[22+z,-8],[30+z,8],[36+z,22],[40+z,h]];
    const limit = 5-i;
    const nodes = strip.slice(0,limit+1).map(([a,b],j)=> {
      const m = j===limit ? a+11:a, u = j===limit ? h:b;
      return [P(m,u),P(m+(j===limit?0:6),u),P(m+(j===limit?0:12),u)];
    });
    nodes.slice(1).forEach((r,j)=>{
      for (let c=0;c<2;c++) face(s,[nodes[j][c],nodes[j][c+1],r[c+1],r[c]],j===0?c?1:4:c?6:2);
    });
  }
}
const peg = {
  id:'gqwing', name:'银翼天球',lat:60,...rig,
  hues:[tint([64,53,46],[29,49,69],[219,129,27],[241,240,226])],
  make(r,lat) {
    const rays = new Sheet(), feathers = new Sheet(), t=r.pick(both)*r.num(0,14), n=r.pick([10,12]);
    const shell = heavens(r,true);
    const silver = p => {
      const f=shell(p), [d,m]=ink(p);
      return q=>{
        const v=q.lat-23*sin((q.lon-F)*RAD), g=grid(q.lon,q.lat,15);
        if(abs(v)<2.4) return abs(v)<1 ? d:m;
        return mix(f(q),d,.25*cover(g-.46));
      };
    };
    const suns = r.pick([3,4]);
    for (let i=0;i<suns;i++) sunWheel(rays,t+F+i*360/suns,n);
    const rise=r.pick([33,39]), drift=r.num(-10,10), spread=r.pick([3,4]);
    for(const x of [F,F+180]) for(const v of both) wings(feathers,x+drift,v,spread,rise);
    const foot = band(new Sheet(),16,[-60,-54,-47,-41],(i,j)=>j===1?i%2?0:3:j?1:4);
    const saddle = band(new Sheet(),24,[-60,-53,-46],(i,j)=>j?i%3?1:2:0);
    band(saddle,16,[46,53],i=>i%2?4:1);
    return done(easel(globe(lat),silver,{ratio:.576,rim:p=>metal(p)[6]}),piece(rays,lat,.66),piece(saddle,lat,.743),
      piece(feathers,lat,.873),piece(foot,lat,1));
  },
};

// 阿特伍德把星空凿在铁皮上。小孔画在板上，几颗亮星索性真挖穿。
function punched(s,x,y,w,h,u,v,corner) {
  const edge = (a,b,k) => [[a,0],[a*k,b*k],[0,b],[-a*k,b*k],[-a,0],[-a*k,-b*k],[0,-b],[a*k,-b*k]];
  const outer=edge(w,h,1), inner=edge(u,v,corner);
  for(let i=0;i<8;i++) {
    const j=(i+1)%8;
    face(s,[outer[i],outer[j],inner[j],inner[i]].map(([a,b])=>[x+a,y+b]),0);
  }
}
const pierce = {
  id:'gqholes',name:'星孔球',lat:60,...rig,
  hues:[tint([69,89,102],[24,43,64],[61,154,172],[255,222,127]),tint([62,67,101],[24,29,66],[76,123,197],[255,210,132])],
  make(r,lat) {
    const n=r.pick([7,8]), w=180/n, s=new Sheet(), steel=new Sheet(), baffle=new Sheet();
    const holes = noise(r), k=r.pick([.25,.39,.52]), wave=r.num(0,PI);
    for(let i=0;i<n;i++) {
      const x=F+2*w*i;
      punched(s,x,0,w,26,w-5,21,k);
      for(const v of both) punched(s,x,v*43,w,17,13,9,.7);
    }
    const plate = p=>{
      const [d,m,l]=ink(p), glint=mix(m,l,.54), navy=shade(d,.53);
      return q=>{
        const u=abs(off(q.lon-F,w*2)), v=abs(q.lat);
        const h = max((w-5)*(1-(1-k)*v/(21*k))-u,21*(1-(1-k)*u/((w-5)*k))-v);
        const dust=holes(q.x*30,q.y*30,q.z*30);
        if (dust>.51) return glow(l);
        if (v>53) return v>57 ? m : navy;
        if (v<26 ? h>-6 : hypot(u*.7,v-43)<11) return m;
        const rim=min(w-u,abs(v-26));
        return rim<1 ? navy : mix(d,glint,(.09+.16*v/60+.09*dust));
      };
    };
    // 灯前的漏光板和铁球错着开孔，亮星会一轮轮地从左到右变色。
    const lamp = p=>{
      const [,m,l]=ink(p);
      return q=>{
        const h=.5+.46*cos(q.lon*RAD*4+wave+sin(q.lat*RAD*5));
        return h>.82 ? glow(l) : mix(m,l,.42+.58*h);
      };
    };
    for(let j=0;j<n-1;j++) {
      const x=F+(j+.32+wave*.05)*360/(n-1);
      const rows=[[-58,12],[-41,7],[-21,-3],[0,-11],[21,-6],[41,4],[58,12]];
      rows.slice(1).forEach(([v,b],i)=>{
        const [u,a]=rows[i];
        face(baffle,[[x+a-6,u],[x+a+6,u],[x+b+6,v],[x+b-6,v]],i%2?0:3);
      });
    }
    const count = r.pick([4,6]), step=90/count;
    for(let j=0;j<count;j++) {
      const x=F+(j+.5)*4*step;
      for (const v of both) {
        const pts=[[0,-55],[v*step,-55],[v*10,-39],[v*6,-20],[0,-20]];
        face(steel,pts.map(([a,y])=>[x+a,y]),v<0?0:3);
        wire(steel,[[x+v*10,-39],[x+v*2*step,-55]],1);
      }
      face(steel,[[x-6,-20],[x,-20],[x+6,-20],[x+9,-10],[x,-5],[x-9,-10]],1);
      wire(steel,[[x,-5],[x,12],[x,35],[x,53]],3);
    }
    band(steel,4*count,[-60,-55],i=>i%4?0:1);
    band(steel,4*count,[53,58],i=>i%2?0:1);
    const rust = p => p.real ? [ink(p)[0],[233,93,37],ink(p)[2],[140,54,29]] : metal(p);
    return done(canvas(lat,.747,lamp),piece(baffle,lat,.809),paintOn(s,lat,.886,plate,-60,60,{rim:p=>ink(p)[0]}),piece(steel,lat,1,rust));
  },
};

// 两件成对的球杯，一件画天，一件画地。把银杯打开，让一颗地球从里面升起来。
const goblet = {
  id:'gqgoblet',name:'天地杯',lat:75,...rig,
  hues:[tint([86,42,21],[48,35,47],[198,122,36],[255,237,192])],
  make(r,lat) {
    const bowl=new Sheet(), top=new Sheet(), a=view(r), n=r.pick([10,12]), w=180/n, x0=F-w;
    const bowlLip = r.pick([-10,-7,-4]), shift=r.num(-12,12);
    // 盖子向上离开杯口。高脚和盖钮各用几层从细到粗。
    band(bowl,n*2,[-55,-42,-31,-20,bowlLip-5,bowlLip],(i,j)=>[i%2?3:1,1,4,0,1][j],x0);
    band(top,n*2,[33,39,54,60],[1,0,1],x0);
    for(let i=0;i<n;i++) {
      const x=x0+(2*i+1)*w;
      for (const v of both) {
        face(top,[[x,33],[x+v*w,33],[x,26]],v<0?1:4);
        face(bowl,[[x,-55],[x+v*w,-55],[x,-66]],v<0?1:3);
      }
    }
    const earth = p=>{
      const [d,m,l]=ink(p), enamel = p.real ? [123,22,30] : mix(d,m,.24);
      return q=>{
        const x=q.lon+a, y=q.lat, k=land(x,q.row);
        const border=edge(x,q.row,k);
        const c=k?border?d:k===5?m:l:border?m:enamel;
        const sea = .14*cover(abs(off(y+.9*cos(x*RAD*22),6))-.65);
        return mix(c,k?d:l,.29*cover(grid(x,y,15)-.58)+(k?0:sea));
      };
    };
    const shell = p=>{
      const [d,m,l]=ink(p), gold=mix(m,l,.28);
      return q=>{
        const y=q.lat,x=off(q.lon-F,w*2),u=x*15/w;
        if (y>bowlLip-5) return y>bowlLip-2?l:m;
        if(y>-20) return d;
        if (y<-49) return m;
        // 几排贝壳，扇骨从铰链一个点散开。
        const h=y+47, t=atan2(u,h), a=hypot(u*.95,h);
        if(a>23+1.4*cos(t*14)) return d;
        if(abs(t)>1.05 || a<4) return gold;
        return a>21 ? l : abs(off(t,.225))<.033 ? m : mix(l,m,.47+.38*sin(t*28));
      };
    };
    const crown = p => {
      const [d,m,l] = ink(p);
      return q => {
        const x=abs(off(q.lon-F,2*w))*15/w, y=q.lat, u=abs(y-46);
        if (y<39 || y>54) return y<31 || abs(y-37)<1 ? l:m;
        return x*.62+u < 3.4 || x<1.6 && u<7 ? l : abs(x-12)+u<2 ? m : d;
      };
    };
    const stem=knob(new Sheet(),[-59,-67,-72],12,[[1,3],[3,1]]);
    knob(stem,[49,56,65,72],12,[[0],[1,4],[2]]);
    const bead=knob(new Sheet(),[-70,-75],12,[[1,4]]);
    knob(bead,[66,72],12,[[4,1]]);
    // 两侧海兽昂头，尾巴卷在杯身外。
    for(let i=0;i<2;i++) {
      const x=F+i*180+shift;
      for(const v of both) {
        const curve=[[[44,-39],[60,-39]],[[59,-26],[70,-26]],[[67,-10],[76,-10]],[[58,-2],[65,7]],[[48,-2],[44,8]],[[45,-8],[37,-6]],[[47,-15],[47,-15]]];
        curve.slice(1).forEach((pair,j)=>face(stem,[...curve[j],pair[1],pair[0]].map(([u,y])=>[x+v*u,y]),j===4?3:j%2?1:4));
      }
    }
    const post=knob(new Sheet(),[-69,-75],10,[[0,3]]);
    const foot=knob(new Sheet(),[-61,-67,-75],16,[[1],[4,2]]);
    return done(canvas(lat,.591,earth),paintOn(bowl,lat,.663,shell,-66,bowlLip,{rim:p=>ink(p)[1]}),
      paintOn(top,lat,.728,crown,26,60,{rim:p=>ink(p)[1]}),piece(stem,lat,.79),piece(bead,lat,.859),piece(post,lat,.929),piece(foot,lat,1));
  },
};
// 同一个种子换配色、试半径时会来回画好几次，只留最近一次的白坯。
let last;
export default [hours, moon, cygnus, peg, pierce, goblet].map(d => ({
  ...d, make(r, lat) {
    const seed = floor(r.next()*4294967296);
    if (last?.d !== d || last.seed !== seed || last.lat !== lat) last = {d,seed,lat,layers:d.make(dice(seed),lat)};
    return last.layers;
  },
}));
