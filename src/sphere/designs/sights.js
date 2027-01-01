// 看天的仪器。星盘两面都下料，轴正对人。立着的仪器绕竖轴转。
import { at, chain, lift, RAD, spin } from '../vec.js';
import { byLight } from '../colors.js';
import { plain, range } from '../kit.js';
import { cover, mix, noise, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel, globe } from './canvas.js';

const { abs, atan2, hypot, floor, min, max, round, sqrt } = Math;
const sin = a => Math.sin(a * RAD), cos = a => Math.cos(a * RAD);
const mod = (x, n) => x - n * floor(x / n), off = (x, n = 360) => mod(x + n / 2, n) - n / 2;
const pair = [-1, 1], rig = { bare: true, tight: 1.08 };
const upright = a => spin([0, 1, 0], a);
const towards = a => chain(lift(at(0, FRONT)), upright(a));
const hue = (line, ...tones) => ({ line, tones });
const brass = [64, 40, 24], gilded = [255, 227, 143];
function inks(p) {
  const [d, m, l] = byLight(p);
  return [d, m, l, mix(d, m, .5), mix(m, l, .52), shade(d, .5), mix(l, d, .32)];
}
const metal = p => {
  const all = inks(p);
  return i => [...(i === 'line' ? p.line : all[i]).map(round), 255];
};
const part = (sheet, ratio, rot = upright(0), colors = metal) => ({ sheet, ratio, rot, colors });
function stack(lat, ...parts) {
  const layers = parts.map(l => ({ ...l, sheet: l.sheet && plain(l.sheet, lat) }));
  return layers.every(l => l.sheet) ? layers.sort((a, b) => a.ratio - b.ratio) : null;
}
const face = (s, pts, color, line = 'line', euler = false) => s.face(pts, { color, line, euler });
function wire(s, pts, color = 'line', euler = false) {
  const ids = pts.map(q => s.node(q, color));
  ids.slice(1).forEach((v, i) => s.line(ids[i], v, { color, euler }));
}
function band(s, n, ys, fill, start = FRONT) {
  const p = (i, y) => at(y, start + i * 360 / n);
  for (let i = 0; i < n; i++) ys.slice(1).forEach((b, j) => {
    const a = ys[j], c = typeof fill === 'function' ? fill(i, j) : fill[j];
    if (c != null) face(s, [p(i, a), p(i + 1, a), p(i + 1, b), p(i, b)], c, 'line', true);
  });
  return s;
}
const cap = (s, y, n, c, start = FRONT) => face(s, range(n, i => at(y, start + 360 * i / n)), c, 'line', true);
// 平面上一百格是球半径。正背两面一块块切，刻线也照同一套坐标算。
const polar = (a, r, x = 0, y = 0) => [x + r * sin(a), y + r * cos(a)];
const disk = ([x, y], sign) => at(sign * Math.acos(hypot(x, y) / 100) / RAD, FRONT + atan2(x, -y) / RAD);
const cut = (s, pts, c, line = 0) => pair.forEach(v => face(s, pts.map(q => disk(q, v)), c, line));
const roundel = (s, x, y, r, n, c, a = 0) => cut(s, range(n, i => polar(a + i * 360 / n, r, x, y)), c);
const dial = draw => pal => {
  const f = draw(pal);
  return q => {
    const a = 180 - q.lon + FRONT, r = 100 * cos(q.lat);
    return f(r * sin(a), r * cos(a), r, a, q);
  };
};
const enamel = (s, ratio, rot, draw, dim = .88) => easel(s, draw, { ratio, rot, along: true, dim });

// 北极在轴心。把天狼、参宿七、南河三、轩辕十四、角宿一、大角、河鼓二、娄宿三投到盘面。
const stars = [[101.25,-16.7,186],[78.75,-8.2,162],[114.75,5.2,210],[152,12,240],
  [201.25,-11.2,282],[214,19.2,312],[297.75,8.9,24],[31.75,23.5,120]];
const gothic = {
  id: 'xpfoil', name: '四叶星盘', lat: 90, ...rig,
  hues: [hue(brass, [45,34,26], [185,115,45], gilded), hue(brass, [22,49,48], [188,134,62], [255,238,173])],
  make(r, lat) {
    const rete = new Sheet(), arm = new Sheet(), claws = new Sheet();
    const phi = r.pick([33,36,38,42,45]), twist = r.num(-38, 38), angle = r.pick(pair) * r.num(32, 76);
    const k = 60*cos(23.44), center = 60*sin(23.44);
    const grid = dial(p => {
      const [d,m,l] = inks(p), fine = mix(d,l,.42), K = k * .88 / .81;
      return (x,y,h,a) => {
        const f = K*K + h*h, north = (K*K - h*h)/f, up = 2*y*K/f, east = 2*x*K/f;
        const alt = Math.asin(north*sin(phi) + up*cos(phi)) / RAD;
        const az = atan2(east,north*cos(phi)-up*sin(phi)) / RAD;
        if (abs(alt)<1.45 || abs(h-K)<1.15 || abs(x)<.9 || abs(y)<.9) return m;
        if (alt < 0) return mix(shade(d,.61), fine, cover(abs(off(a,15)) - .55));
        return mix(d, fine, cover(min(abs(off(alt,12)), abs(off(az,30))*cos(alt)) - .8));
      };
    });
    // 黄道的圆心偏开一截，里面四瓣各用一段圆弧，瓣尖和黄道圈之间只搭四座小桥。
    const P = (i,h) => polar(i*15, h, 0, center);
    const petal = i => 47.6*cos(off(i*15,90));
    for (let i=0; i<24; i++) {
      const j=i+1, a=petal(i), b=petal(j);
      cut(rete, [P(i,56),P(j,56),P(j,64),P(i,64)], i%2===0 ? 2 : 1);
      cut(rete, [P(i,a-8),P(j,b-8),P(j,b),P(i,a)], 2);
      if (!(i%6)) cut(rete,[P(i,a),P(j,b),P(j,56),P(i,56)],4);
    }
    band(claws,60,[-34,-21,0,21,34],(i,j) => j===0 || j===3 ? i%5 ? 1 : 2 : i%5 ? null : 3);
    // 盘边开长窗，隔三十度一颗菱钉。侧着看也能看见里面的曲线。
    for (let i=0;i<12;i++) {
      const a=FRONT+18+i*30;
      face(claws,[at(-21,a),at(0,a+7),at(21,a),at(0,a-7)],1,0);
    }
    const hook = r.pick(pair);
    stars.forEach(([ra,dec,a], i) => {
      const t = 90+ra, h = (k*.88/.94)*Math.tan((45-dec/2)*RAD);
      const along = (u,w) => polar(a+off(t-a)*u + hook*(i%2?1:-1)*5*sin(u*180) + w,83*(1-u)+h*u);
      const n = h < 46 ? 3 : 2;
      const row = z => z===n ? [polar(t,h)] : z ? [along(z/n,-4.5),along(z/n,4.5)] :
        [polar(a-6,100*cos(34)),polar(a,100*cos(34)),polar(a+6,100*cos(34))];
      for(let j=0;j<n;j++) cut(claws,[...row(j),...row(j+1).reverse()], j===n-1?2:4);
    });
    // 把鲸尾借给尺头。
    for (const v of pair) {
      const f = (pts,c) => cut(arm,pts.map(([x,y])=>[x,v*y]),c);
      for (const [a,b] of [[8,31],[31,54],[54,69]]) f([[-4,a],[4,a],[4,b],[-4,b]],a===31?2:1);
      f([[-4,69],[4,69],[10,78],[0,84],[-10,78]],4);
      for(const j of pair) f([[0,84],[j*10,78],[j*6,92]],2);
    }
    cut(arm,[[-4,8],[4,8],[11,0],[4,-8],[-4,-8],[-11,0]],2);
    const brasswork=dial(p=>{
      const [d,m,l] = inks(p);
      return (x,y,h,t,q)=>{
        const b=abs(q.lat);
        if(b>34) return h<62?l:mix(l,m,.32);
        if(b<21) return abs(off(t-12,30))<1.6 || b<3 ? l : m;
        if(b>32) return m;
        return abs(off(t,30))<1.8 || b>17 && abs(off(t,6))<1.18 ? d : l;
      };
    });
    return stack(lat,enamel(globe(75),.81,towards(0),grid),part(rete,.88,towards(twist)),enamel(claws,.94,towards(twist),brasswork,.48),part(arm,1,towards(angle)));
  },
};

// 威尼斯。十二宫的简笔符号都朝外，长的那根日芒才指时。
function zodiac(i,x,y) {
  const X=abs(x), ring=(a,b,r)=>abs(hypot(X-a,y-b)-r);
  switch (i) {
    case 0: return y<2 && X<1.4 || y>1 && ring(3.5,2,3.4)<1.5;
    case 1: return ring(0,-2,4)<1.35 || ring(0,8,6)<1.4;
    case 2: return abs(y)>4.4 || abs(X-3)<1.4;
    case 3: return abs(hypot(x+3,y+2)-2.5)<1.3 || abs(hypot(x-3,y-2)-2.5)<1.3 || abs(y+x*.29)<1 && X<4;
    case 4: return abs(hypot(x+3,y+2)-3)<1.4 || y>0 && abs(hypot(x-1,y-2)-3.5)<1.4 || y<0 && abs(x-4)<1.3;
    case 5: return y>0 && ring(3,1,3)<1.35 || y<=1 && (X<1.25 || X>4.6);
    case 6: return abs(y+5)<1.35 || y>-2 && ring(0,1,4)<1.4 || abs(y+1)<1.2 && X>3;
    case 7: return y>0 && ring(3,1,3)<1.35 || y<1 && (X<1.2 || X>4.6 && y>-4) || abs(x-y-6)<1.5 && x>0;
    case 8: return abs(x-y)<1.8 || abs(x+y+3)<1.6 && X<5 || x>0 && y>0 && max(x,y)>4;
    case 9: return abs(x-y*.48+2)<1.4 || abs(hypot(x-3,y+2)-3)<1.4;
    case 10: return abs(abs(y+1.5*sin(48*x))-3)<1.45;
    default: return abs(y)<1.25 || abs(X-3)<1.3 && abs(y)<3 || abs(X-2-.53*abs(y))<1.3;
  }
}
const venice = {
  id:'xplagoon', name:'金太阳钟', lat: 90, ...rig,
  hues:[hue([52,47,45],[15,49,119],[223,145,27],[255,232,127]),hue([59,43,25],[20,57,101],[207,134,41],[255,233,155])],
  make(r,lat) {
    const sun = new Sheet(), moon = new Sheet(), signs = new Sheet();
    const rays = r.pick([10,12]), t = r.pick(pair)*r.num(23,75), shift = r.num(0,30), go = r.num(90,265);
    // 月亮在深蓝珐琅上穿行，给地球留个圆座。
    const field = dial(p => {
      const [d,m,l] = inks(p), sea = p.real?[49,138,164]:mix(d,l,.32);
      return (x,y,h,a) => {
        if (h<25) return h>21 ? m : h>18 || sin(x*13+y*7)+cos(y*22)>.45 ? l : sea;
        const row=round((h-39)/19), u=off(a-row*13,360/(8+row*4))*h*RAD, v=h-39-row*19;
        const star=min(abs(u)+abs(v)*.32,abs(v)+abs(u)*.32);
        return star < 2.1 ? l : abs(h-87)<1.5 ? m : d;
      };
    });
    band(signs,12,[-54,-28,-14,14,28,54],[1,0,0,0,1],FRONT+15);
    const hours=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    const marks=dial(p=>{
      const [d,m,l]=inks(p), ivory=p.real?[236,228,202]:mix(l,[255,255,255],.55);
      return (x,y,h,a,q)=>{
        const j=mod(round(a/30),12), b=off(a,30);
        if(abs(q.lat)<14){
          const word=hours[j], z=q.lat/9, u=b/6+word.length*.5, letter=word[floor(u)];
          if(!letter || abs(z)>1) return ivory;
          const f=abs(mod(u,1)-.5);
          const stem=letter==='I' ? 0 : letter==='V' ? .19*(1+z) : .4*abs(z);
          return abs(f-stem)<.16 ? d:ivory;
        }
        if(h>85) return abs(off(a,15))<1.8 ? d : abs(off(a,5))<.82 && h<95 ? m : ivory;
        if(h>81 || h<61) return m;
        if(abs(b)>13.5) return m;
        const u=b*1.04,v=(h-71)*.66;
        return abs(u)<6.6 && abs(v)<6.3 && zodiac(j,u,v) ? l : abs(u)>9 && abs(v)<1.45 ? m : d;
      };
    });
    // 伸长一束日芒，越过十二宫去指石圈上的时刻。
    const Y=43, p=(i,h)=>polar(i*360/rays,h,0,Y);
    roundel(sun,0,Y,18,rays,2,180/rays);
    for(let i=1;i<rays;i++) cut(sun,[p(i-.5,18),p(i,i%2?26:32),p(i+.5,18)],i%2?1:4);
    cut(sun,[p(-.5,18),p(.5,18),[4,76],[-4,76]],2);
    cut(sun,[[-4,76],[4,76],[0,95]],2);
    const phase=r.pick([-1,1]);
    roundel(moon,0,38,18,12,2);
    const phasePaint = dial(p=>{
      const [d,m,l]=inks(p), white=p.real?[252,240,203]:l;
      return (x,y)=>hypot(x,y-38)>15?m:hypot(x+phase*8,y-36)>15?white:shade(d,.45);
    });
    return stack(lat,enamel(globe(75),.75,towards(0),field),enamel(moon,.82,towards(t+go),phasePaint),
      enamel(signs,.94,towards(shift+15),marks,.58),part(sun,1,towards(t)));
  },
};

// 安提基特拉。背面的沙罗盘走四圈，一圈不是整数个月，换一圈刻线就差四分之一格。
const saros = {
  id:'xpsaros', name:'日月食轮', lat:90, ...rig,
  hues:[hue([30,34,28],[23,54,47],[168,104,48],[249,207,131]),hue([49,43,28],[24,50,52],[77,147,123],[255,202,124])],
  make(r,lat) {
    const wheel=new Sheet(), edge=new Sheet(), hand=new Sheet(), sea=noise(r);
    const turn=r.num(-36,36), phase=r.num(-140,140), gap=r.int(0,23), n=r.pick([18,20,22]);
    const spiral=dial(p=>{
      const [d,m,l]=inks(p), rust=mix(d,m,.36);
      return (x,y,h,a,q)=>{
        const u=mod(a,360)/360, j=round((h-31)/15-u), f=(j+u)*223/4;
        const w=h-31-(j+u)*15, k=round(f), verdigris=sea(q.x*4,q.y*4,q.z*4);
        if(j<0 || j>=4 || h>96) return h<17 ? l : mix(d,rust,.5+verdigris);
        // 交点附近才会有食。按一个周期经过约三十八次食季来排示意点。
        const cut=abs(f-k), mark=abs(off(k*38,223))<23;
        if(abs(w)>6.3 || cut>.435) return shade(d,.5);
        if(mark && cut<.32 && abs(w)<4.3) return k%2?l:d;
        return mix(m,l,.16+j*.12+verdigris*.5);
      };
    });
    // 给断齿留一处缺口，好看到下面的历盘。四根辐条和轴心同铸。
    band(edge,2*n,[-35,-28,0,28,35],(i,j)=>j===1||j===2? i%2 ? null:1 : i%7?0:2);
    for (const v of pair) for(let i=0;i<n;i++) {
      const a=FRONT+i*360/n, b=a+180/n;
      if(abs(off(i-gap,n))>2) face(edge,[at(v*35,a),at(v*35,b),at(v*44,b),at(v*44,a)],i%4?1:4,0,true);
    }
    const eclipse = new Sheet();
    roundel(eclipse,0,0,16,10,2);
    const shadow=dial(p=>{
      const [d,m,l] = inks(p);
      return (x,y,h)=>h>14?m:hypot(x+4,y-3)<10.8?shade(d,.3):l;
    });
    roundel(wheel,0,0,21,12,3,15);
    for(let k=0;k<4;k++) {
      const i=k*6;
      for(const [a,b] of [[21,41],[41,63],[63,78]]) {
        const X=(d,s)=>polar(i*15+s*(d===21?15:d===41?7:5),d);
        cut(wheel,[X(a,-1),X(a,1),X(b,1),X(b,-1)],a===21?3:0,5);
      }
    }
    const tip=r.pick([69,79,85]);
    cut(hand,[[-5,18],[5,18],[4,44],[-4,44]],2);
    cut(hand,[[-4,44],[4,44],[8,57],[-8,57]],1);
    cut(hand,[[-8,57],[8,57],[0,tip]],2);
    return stack(lat,enamel(globe(75),.76,towards(phase),spiral),part(wheel,.84,towards(turn)),
      enamel(edge,.94,towards(0),p=>{
        const [d,m,l]=inks(p);
        return q=>{
          const h=abs(q.lat), tooth=mod(floor((q.lon-FRONT)*n/360),n);
          if(h>35) return tooth%4?m:l;
          if(h>28) return d;
          return abs(h-18)<2 || h<3?l:mix(m,d,.25);
        };
      },.6),part(hand,1,towards(turn+r.pick([32,46,57]))),enamel(eclipse,.89,towards(turn*3),shadow));
  },
};

// 潮汐盘的日月各带一根针。潮头始终横着走，让两针能先后没进浪里。
const tide = {
  id:'xptides', name:'潮汐盘', lat:90, ...rig,
  hues:[hue([43,56,48],[12,53,77],[26,150,147],[255,220,134]),hue([56,47,33],[30,48,72],[52,114,150],[255,199,99])],
  make(r,lat) {
    const rim = new Sheet(), sun = new Sheet(), moon = new Sheet(), water = new Sheet();
    const t=r.num(30,62)*r.pick(pair), phase=r.num(39,63)*-Math.sign(t), n=r.pick([8,10,12]);
    // 外圈两套十二小时，四个正方位再往里探。
    band(rim,48,[-38,-27,0,27,38],(i,j)=>j===0||j===3?i%2?0:2:i%6===2||i%6===3?4:null);
    for (const v of pair) for(let i=0;i<8;i++) {
      const a=FRONT+i*45;
      face(rim,[at(v*38,a-7.5),at(v*38,a),at(v*(i%2?48:56),a)],2,0);
      face(rim,[at(v*38,a),at(v*38,a+7.5),at(v*(i%2?48:56),a)],3,0);
    }
    for (let i=0;i<8;i++) {
      const x=FRONT+i*45;
      for(const v of pair) face(rim,[at(v*27,x),at(v*27,x+7.5),at(0,x),at(v*27,x-7.5)],2,0,[true,false,false,true]);
    }
    const gold=p=>{
      const [d,m,l]=inks(p);
      return i=>[...(i==='line'?p.line:i===4?mix(d,l,.54):i===3?mix(d,l,.28):[d,m,l][i]).map(round),255];
    };
    const P=(i,h)=>polar(30*i,h,0,51);
    roundel(sun,0,51,17,12,2,15);
    for(let i=0;i<12;i++) cut(sun,[P(i-.5,17),P(i,i%2?24:i===0?36:29),P(i+.5,17)],2);
    cut(sun,[polar(-30,9,0,-2),polar(30,9,0,-2),P(6,29)],2);
    roundel(sun,0,-2,9,6,2,30);
    // 月牙两条弧共用两个尖，尖端合拢处留足相邻节点的间距。
    const arc=[[-9,76],[-23,65],[-27,48],[-21,32],[-6,23],[10,24],[23,35],[27,51]];
    const hollow=[arc[0],[-14,58],[-3,45],[13,42],arc[7]];
    for(let i=0;i<4;i++) cut(moon,[...arc.slice([0,2,4,6][i],[3,5,7,8][i]),...(i<3?[hollow[i+1]]:[]),...(i?[hollow[i]]:[])],2);
    cut(moon,[arc[4],arc[5],[4,4],[-4,4]],2);
    const sea=dial(p=>{
      const [d,m]=inks(p);
      return (x,y,h,a)=>abs(off(a,45))<1.2 || abs(h-79)<1.2 ? mix(m,d,.45) : shade(d,.78);
    });
    const wave=range(n*4,i=>FRONT+i*90/n);
    for(let i=0;i<n*4;i++) {
      const P=(j,k)=>at([-9,0,-7,-10][j%4]-k*7, wave[j%wave.length]+k*2);
      for(let k=0;k<2;k++) face(water,[P(i,k),P(i+1,k),P(i+1,k+1),P(i,k+1)],k?0:i%4===1?2:1);
    }
    for(let i=0;i<2*n;i++) {
      const P=(j,k)=>at(-32+4*cos(180*j)-k*7, FRONT+j*180/n);
      face(water,[P(i,0),P(i+1,0),P(i+1,1),P(i,1)],i%2?3:1);
    }
    return stack(lat,enamel(globe(75),.72,towards(0),sea),part(sun,.79,towards(t)),part(moon,.86,towards(phase)),
      part(water,.93,upright(r.num(0,45))),part(rim,1,towards(0),gold));
  },
};

// 金镜。让整面蜂巢转，不把同一片镜子分给两层。镜缝里看得到后面的冷色背架。
const mirror = {
  id:'xpgoldglass', name:'折叠金镜', lat:90, ...rig,
  hues:[hue([17,25,35],[24,37,48],[224,130,19],[255,222,108]),hue([20,24,36],[36,36,52],[198,108,21],[255,202,76])],
  make(r,lat) {
    const glass=new Sheet(), frame=new Sheet(), lens=new Sheet(), spider=new Sheet();
    const turn=r.num(-30,30), shine=r.num(0,360), leg=turn+r.pick([-1,1])*r.num(6,28), step=20.5;
    for(let i=-2;i<=2;i++) for(let j=-2;j<=2;j++) {
      const d=max(abs(i),abs(j),abs(i+j));
      if(!d || d>2) continue;
      const x=step*sqrt(3)*(i+j*.5), y=1.5*step*j, a=atan2(x,y)/RAD;
      const tint=cos(a-shine)>.5 ? 2 : cos(a-shine)<-.5?1:4;
      const hex=range(6,k=>polar(60*k,step,x,y));
      // 靠外一圈向后折得快，沿反光的斜线把每块镜面一分为二。
      const start=mod(round(a/60)+1,6), P=k=>hex[mod(k+start,6)];
      cut(glass,[P(0),P(1),P(2),P(3)],tint);
      cut(glass,[P(3),P(4),P(5),P(0)],tint===4?2:4);
    }
    band(frame,24,[-28,-16,0,16,28],(i,j)=>j===1||j===2?i%4===0?3:null:i%2?0:5);
    for(let i=0;i<6;i++) for(const v of pair) {
      const a=FRONT+60*i;
      wire(frame,[at(v*28,a),at(v*49,a+30),at(v*28,a+60)],0);
    }
    roundel(lens,0,0,18,12,0);
    const optics=dial(p=>{
      const [d,m,l] = inks(p), glass=p.real?[107,183,219]:mix(l,d,.35);
      return (x,y,h)=>h>15?d:h>12?glass:x+y>5?mix(d,glass,.55):shade(d,.48);
    });
    // 三条细长的支臂夹住中心镜，外端加宽做成卡扣。
    for(let i=0;i<3;i++) {
      const a=i*120, row=(h,w)=>[polar(a-w,h),polar(a+w,h)], rows=[row(15,16),row(36,6.5),row(58,4),row(78,3.1)];
      for(let k=0;k<3;k++) cut(spider,[...rows[k],...rows[k+1].slice().reverse()],5,0);
      cut(spider,[...rows[3],polar(a+5,86),polar(a-5,86)],0);
    }
    return stack(lat,part(frame,.89,towards(-turn)),part(glass,.82,towards(turn)),enamel(lens,.93,towards(shine),optics),part(spider,1,towards(leg)));
  },
};

// 拉玛仪。原来两座互补的墙套在一起。沿墙往下，等角度的刻度间距照正切拉开。
const rama = {
  id:'xprama', name:'双墙测星', lat:75, ...rig,
  hues:[hue([86,42,24],[90,37,27],[207,86,41],[255,224,168]),hue([88,61,40],[87,49,42],[219,156,77],[255,241,207])],
  make(r,lat) {
    const n=r.pick([9,10,12]), h=180/n, base=new Sheet(), pillar=new Sheet(), shift=r.num(-h*.5,h*.5);
    const wall=(inner)=>{
      const s=new Sheet(), y=inner?24:21;
      band(s,2*n,[y,y-5,0,-y+7,-y],(i,j)=>i%2 ? null : j===0||j===3?2:1);
      for(let k=0;k<n;k++) {
        const a=FRONT+h*(2*k+1);
        // 把两个墙脚接成拱，站在空处就能读另一面的刻度。
        const p=(x,b)=>at(b,a+x*h);
        face(s,[p(0,-y+7),p(.5,-y+13),p(1,-y+7),p(1,-y),p(0,-y)],1,'line',[false,false,false,true,false]);
      }
      const rule = p=>{
        const [d,m,l]=inks(p);
        return q=>{
          const x=mod(q.lon-FRONT,h*2), alt=Math.atan((sin(y)-sin(q.lat))/cos(y))/RAD;
          if(q.lat>y-5 || q.lat<-y+5) return inner ? m:l;
          if(x>h) return d;
          if(inner) {
            if(x<1.6 || x>h-1.6) return d;
            if(abs(off(alt,10))<1) return l;
            return abs(off(x,h))<3 && abs(q.lat)<9?l:mix(d,m,.26);
          }
          if(x<2 || abs(y-9-q.lat)<1.2 || abs(q.lat+y-8)<1.3) return l;
          if(x>h-1.7 || abs(off(alt,5))<.84 && x<h*(abs(off(alt,10))<1? .8:.5)) return d;
          return m;
        };
      };
      return enamel(s,inner ? .802 : 1,upright(inner?h+shift:shift*.5),rule);
    };
    // 把刻度墙架空，拱洞里能望见另一侧的墙脚。
    band(base,2*n,[-29,-23],[2]);
    for(let i=0;i<n;i++){
      const a=FRONT+2*i*h, p=(x,y)=>at(y,a+x*h);
      for(const v of pair){
        face(base,[p(0,-29),p(v,-29),p(v,-34),p(v*.48,-39),p(v*.48,-50),p(0,-50)],1,'line',true);
      }
    }
    const foot=band(new Sheet(),2*n,[-62,-55,-46],(i,j)=>j?2:i%2?0:1);
    band(pillar,10,[-75,-52,-26,0,26,52,75],(i,j)=>j===0||j===5?0:i%3===1?2:1);
    cap(pillar,75,10,2); cap(pillar,-75,10,0);
    const axle = [.52,.653].map((ratio,i)=>{
      const y=i?58:48, s=band(new Sheet(),9,[y,75],j=>j%2?0:1);
      cap(s,75,9,i?2:1);
      return part(s,ratio);
    });
    return stack(lat,wall(false),wall(true),part(base,.88),part(foot,.94),part(pillar,.38),...axle);
  },
};

// 穆萨的球形星盘。斜的是黄道，整层的轴仍然竖直。银带每转半圈，看到的就是另一段黄道。
const musa = {
  id:'xpmusa',name:'银带星网',lat:75,...rig,
  hues:[hue([69,45,26],[36,45,42],[188,123,48],[248,230,185]),hue([63,41,35],[58,30,26],[209,144,50],[255,224,130])],
  make(r,lat) {
    const mesh=new Sheet(), tips=new Sheet(), silver=new Sheet(), n=r.pick([8,10]), phi=r.pick([24,31,36,40]);
    const step=360/n, spin=r.pick(pair), drift=r.num(-30,30), sky=r.num(0,360);
    // 沿经线起拱，两端叉开，南北各围一圈尖窗。
    for(const v of pair) {
      band(mesh,n*2,[v*58,v*65],(i)=>i%2?4:1,FRONT);
      cap(mesh,v*74,12,1);
      for(let i=0;i<n;i++) {
        const x=FRONT+(i+.5)*step;
        const P=(u,y)=>at(v*y,x+u*step+spin*(y-58)*.25);
        face(mesh,[P(-.5,58),P(0,58),P(-.26,42),P(-.5,32)],1,0);
        face(mesh,[P(.5,58),P(0,58),P(.26,42),P(.5,32)],4,0);
        // 每个窗檐带一根向里卷的星针。
        const a=FRONT+i*step+v*4;
        const T=(w,y)=>at(v*y,a+w*step);
        face(tips,[T(-.24,48),T(.24,48),T(.34,36),T(.07,30),T(-.04,39)],1,0);
        face(tips,[T(.07,30),T(.34,36),T(.32,22),T(.06,r.num(6,15))],2,0);
      }
    }
    // 黄道按黄经等分，先从黄道坐标转回赤道坐标，再在银面上刻十二段短尺。
    const eps=23.44, P=(x,b)=>[cos(x)*cos(b),sin(x)*cos(b)*sin(eps)+sin(b)*cos(eps),sin(x)*cos(b)*cos(eps)-sin(b)*sin(eps)];
    for(let i=0;i<36;i++) {
      const a=i*10;
      face(silver,[P(a,-6),P(a+10,-6),P(a+10,6),P(a,6)],i%3?2:0);
    }
    const scale=p=>{
      const [d,m,l]=inks(p), metal=p.real?[227,235,227]:l;
      return q=>{
        const b=Math.asin(q.y*cos(eps)-q.z*sin(eps))/RAD, a=atan2(q.z*cos(eps)+q.y*sin(eps),q.x)/RAD;
        return abs(off(a,30))<1 || b>0 && abs(off(a,5))<.9 ? d : abs(b)>4.5 ? m:metal;
      };
    };
    // 铜胎上的亮钉标出星位，星针扫过时，会跟钉子短暂碰头。
    const pins=[...stars,[79.25,46],[310.25,45.3],[116.25,28],[88.75,7.4],[69,16.5],[113.75,31.9]].map(([a,b])=>[a,b,cos(b)]);
    const circles=p=>{
      const [d,m,l]=inks(p), faint=mix(d,m,.5);
      return q=>{
        const alt=Math.asin(q.y*sin(phi)+q.z*cos(phi))/RAD, az=atan2(q.x,q.y*cos(phi)-q.z*sin(phi))/RAD;
        for(const [ra,dec,c] of pins) {
          const v=abs(q.lat-dec), u=abs(off(q.lon-ra))*c;
          if(v+u<3.9) return l;
          if(v+u<6) return m;
        }
        if(abs(alt)<1.6 || abs(q.lat)<1.1) return l;
        return mix(d,faint,cover(min(abs(off(alt,15)),abs(off(az,30))*cos(alt))-.85));
      };
    };
    return stack(lat,enamel(globe(75),.77,upright(sky),circles),part(tips,.85,upright(drift)),part(mesh,.92),
      enamel(silver,1,upright(-34+r.num(-46,46)),scale,.62));
  },
};

export default [gothic, venice, saros, tide, mirror, rama, musa];
