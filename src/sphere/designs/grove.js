// 光之森林。站在赤道上看，树的两面都得留出透光的地方。
import { at, RAD } from '../vec.js';
import { byLight, baseOf, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { glow, mix, noise, paint, ramp, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel } from './canvas.js';

const { sin, cos, min, max, abs, hypot, round } = Math;
const white = [255,255,255], pair = [-1,1], off = (x, p = 360) => x - round(x / p) * p;
const hues = (line, ...tones) => ({ line, tones }), rig = { bare: true, tight: 1.08 };
// 换成三色都浅的配色时也能看清树影，玩家亲手调过的颜色原样用。
function ink(p) {
  const [a,b,c] = byLight(p), [x,,z] = byLight(baseOf(p)).map(light);
  return p.real ? [a,b,c] : [chosen(p,a) ? a : shade(a,min(1,46 / max(x,1))), b,
    chosen(p,c) ? c : mix(c,white,(220-z)/(255-z || 1))];
}
const point = ([x,y]) => at(y,x+FRONT);
const face = (s, pts, color=0, line='line') => s.face(pts.map(point), { color, line, euler:true });
function twig(s, pts, color='line') {
  const ids = pts.map(q => s.node(point(q),color));
  ids.slice(1).forEach((b,i) => s.line(ids[i],b,{color,euler:true}));
}
// 两边各勾一笔，按树干、花梗或光柱的粗细合上。
function strip(s, rows, color=0, line='line') {
  const edge = ([x,y,w],v) => [x+v*w,y];
  rows.slice(1).forEach((b,i) => {
    const a=rows[i];
    face(s,[edge(a,-1),edge(a,1),edge(b,1),edge(b,-1)],typeof color==='function'?color(i):color,line);
  });
}
function bank(s, n, low, high, tone=0, start=0) {
  const x = i => start + i*360/n, edge = (f,i) => [x(i),typeof f==='function'?f(i%n):f];
  for(let i=0;i<n;i++) face(s,[edge(low,i),edge(low,i+1),edge(high,i+1),edge(high,i)],tone);
  return s;
}
const flat = (s, ratio, dye) => ({sheet:s,ratio,colors:p=>{
  const swatch = dye ? dye(ink(p),p) : ink(p);
  return k=>[...(k==='line'?p.line:swatch[k]).map(round),255];
}});
function painted(s,ratio,brush,dim=0.86) {
  const draw = p => brush(ink(p),p), stop = s.latitude+1;
  return {...easel(s,draw,{ratio,along:true,dim}),cells:p=>{
    const f=draw(p);
    return paint(q=>abs(q.lat)<stop?f(q):null);
  }};
}
function woods(lat,...layers) {
  for (const l of layers) if (!(l.sheet=plain(l.sheet,lat))) return null;
  return layers;
}
const repeat = (n,start,fn) => range(n,i=>fn(start+i*360/n,i,360/n));

// 广重把枫叶放得比远树大。叶子从枝上垂下来，底下另有几片被风翻了个身。
const maple = {
  id:'lwmaple', name:'枫林晚照', lat:60, ...rig,
  hues:[hues([53,37,43],[28,45,64],[212,48,25],[255,222,158])],
  make(r,lat) {
    const leaves=new Sheet(), trees=new Sheet(), hills=new Sheet(), haze=new Sheet();
    const n=r.pick([6,7]), slide=r.num(-9,9), direction=r.pick(pair);
    const leaf=(x,y,tilt,k,j,stem)=>{
      const C=cos(tilt)*k, S=sin(tilt)*k, P=([a,b])=>[x+(a*C-b*S)/cos(y*RAD),y+a*S+b*C];
      const blade=[[0,4],[12,10],[7,3],[18,1],[8,-4],[13,-15],[3.4,-8],[0,-21],[-3.4,-8],[-13,-15],[-8,-4],[-18,1],[-7,3],[-12,10]].map(P);
      face(leaves,blade.slice(0,8),j,3); face(leaves,[blade[0],...blade.slice(7)],j+3,3);
      if(stem) twig(leaves,[blade[0],P([0,23])],0);
    };
    repeat(n,slide-9*direction,(x,i,d)=>{
      leaf(x,r.num(13,24),direction*r.num(-0.45,0.45),r.num(0.95,1.04),i%3?1:2,true);
      if(i%2===0) leaf(x+d*0.54,r.num(-25,-17),r.num(1.4,3.6),0.9,1,false);
    });
    repeat(4,43,(x,i)=>{
      const v=direction*(i%2?1:-1), Q=pts=>pts.map(([a,b])=>[x+a*v,b]);
      strip(trees,[[x-11*v,-47,11],[x-4*v,-21,6],[x+5*v,-3,4],[x+2*v,14,4],[x+15*v,32,6],[x+38*v,51,7]]);
      face(trees,Q([[1,-3],[-2,14],[-22,23],[-20,17]]));
      twig(trees,Q([[-22,23],[-34,22]]));
      twig(trees,Q([[-22,23],[-30,38],[-38,47]]));
      twig(trees,Q([[9,-3],[24,6],[32,20]]));
    });
    const crest=range(24,()=>r.num(-25,-12));
    bank(hills,24,-41,i=>crest[i]);
    bank(hills,24,-60,-41);
    bank(hills,24,i=>28+7*sin(i*2.618),60);
    const t=noise(r), u=r.num(0,100);
    const ridges=([a,b,c],p)=>{
      const teal=p.real?[46,126,132]:mix(a,b,0.5);
      return q=>{
        const l=q.lat, h=t(q.x*6,q.y*8,q.z*6,2), d=l+31+7*sin(q.lon*RAD*5)+h*4;
        if(l>0) return h>0.22?b:mix(b,a,h<-0.2?0.68:0.36);
        if(d<0) return d<-9+4*h?a:mix(a,teal,0.42);
        return d>6+2*h?mix(teal,c,0.4):teal;
      };
    };
    // 两道云之间让出一条天光，远处隔几里才见一丛树。
    bank(haze,18,-45,-21); bank(haze,18,-21,i=>-4-2*sin(i*2.094)); bank(haze,18,i=>4+2*sin(i*2.094),26); bank(haze,18,26,49);
    const sky=([a,b,c],p)=>q=>{
      const y=q.lat, x=q.lon+u, d=t(q.x*4,0,q.z*4), band=t(q.x*3,y*1.5,q.z*3);
      if(y<0) return y < -11+7*d+4*sin(0.53*x)?mix(a,c,0.43+d*0.15):c;
      const blue=p.real?[68,138,166]:mix(a,c,0.48);
      return band>0.22&&y<28?mix(c,white,0.7):ramp([c,mix(c,white,0.85),blue],y/44);
    };
    return woods(lat,flat(leaves,1,([a,b,c])=>[a,b,mix(b,c,0.34),mix(a,b,0.52),mix(b,c,0.15),mix(b,c,0.5)]),
      flat(trees,0.96),painted(hills,0.89,ridges),painted(haze,0.81,sky,0.97));
  }
};

// 一粒橡实就是一盏灯。壳斗的暗格、果仁的亮点都跟着果子走，不会转散。
const acorn = {
  id:'lwacorn', name:'橡果夜灯', lat:60, ...rig,
  hues:[hues([63,38,108],[26,14,64],[221,43,147],[103,249,243]),
    hues([34,48,88],[10,23,56],[43,156,208],[255,213,96])],
  make(r,lat) {
    const oaks=new Sheet(), nuts=new Sheet(), far=new Sheet(), inside=new Sheet();
    const n=r.pick([5,6,6]), m=r.pick([10,12]), gap=r.num(-6,6);
    repeat(n,180/n+gap,(x,i,d)=>{
      const w=d/2, v=i%2?-1:1;
      strip(oaks,[[x+3*v,-45,10],[x,-25,4],[x+3*v,-5,5]]);
      for(const a of pair) {
        const P=pts=>pts.map(([u,y])=>[x+a*u,y]);
        if(a===1) face(oaks,P([[3*v-5,-5],[3*v+5,-5],[5,12],[0,12],[-5,12]]));
        face(oaks,P([[0,12],[5,12],[w-7,30],[10,26]]));
        face(oaks,P([[10,26],[w-7,30],[w,43],[w-11,41],[w-18,48]]));
        twig(oaks,P([[10,26],[6,38],[10,52],[w-10,58]]));
        twig(oaks,P([[6,38],[0,45]]));
        twig(oaks,P([[5,12],[17,15],[22,19]]));
        if(a===1) twig(oaks,P([[w-7,30],[w,23]]));
      }
    });
    const roots = new Sheet();
    bank(roots,24,-57,i=>-35+7*sin(i*2.1+gap));
    bank(roots,24,i=>42+5*sin(i*2.6),60);
    const shimmer=([a,b,c])=>q=>{
      const h=sin(0.27*q.lon+q.lat*0.16)*cos(q.lat*0.66);
      return h>0.84?glow(c):mix(a,b,0.18+0.16*h);
    };
    const fruit=(s,x,y,k,v=1)=>{
      const P=pts=>pts.map(([a,b])=>[x+k*a*v,y+k*b]);
      face(s,P([[-11,5],[11,5],[10,-5],[6,-12],[0,-17],[-6,-12],[-10,-5]]));
      face(s,P([[-11,5],[-13,10],[-8,14],[1,15],[9,14],[13,10],[11,5]]));
      twig(s,P([[1,15],[6,20]]));
    };
    const sizes=repeat(m,r.num(-5,5),(x,i,d)=>{
      const y=i%2?r.num(-29,-18):r.num(-7,1), k=i%2?0.91:0.98;
      fruit(nuts,x,y,k,r.pick(pair)); return {x,y,k,d};
    });
    repeat(9,r.num(7,20),(x,i,d)=>{
      const a=i%2?1:-1;
      strip(far,[[x,-44,6],[x+2*a,-18,3],[x-2*a,5,2.6],[x,23,3],[x+3*a,45,4]],i%3);
      twig(far,[[x-2*a+2.6,5],[x+12,18],[x+15,37]],1);
      twig(far,[[x-3,23],[x-13,31],[x-15,47]],2);
    });
    const p=360/m, f=([a,b,c],pal)=>q=>{
      const l=q.lon-FRONT-sizes[0].x, j=round(l/p), {y,k}=sizes[(j+m)%m], h=(q.lat-y)/k, t=off(l,p)/k;
      const color=j%2===0?c:b, dark=mix(a,color,0.42);
      if(h>4.6) return h<7?color:off(t+3*round(h/3),6)>0?dark:a;
      const z=hypot(t/12,(h+3)/15);
      return z<0.48?glow(mix(color,white,0.75-z)):ramp([color,color,dark],z**2);
    };
    // 最深处的光分成几块，转过两排树才照到眼前。
    repeat(6,0,(x,i)=>{
      const h=r.num(38,54);
      for(const a of pair) strip(inside,[[-h,15],[-21,26],[2,27],[23,25],[h,14]].map(([y,w])=>[x+a*w/2,y,w/2]));
    });
    const radiance=([a,b,c])=>q=>{
      const x=q.lon-FRONT, z=hypot(off(x,60)/28,q.lat/46);
      return ramp([white,cos(x*3*RAD)>0?b:c,a],z+0.16);
    };
    return woods(lat,flat(oaks,1),painted(nuts,0.94,f),painted(roots,0.88,shimmer),flat(far,0.82,([a,b,c])=>[mix(a,b,0.5),mix(a,c,0.45),mix(a,b,0.8)]),painted(inside,0.68,radiance,0.95));
  }
};

// 海里的树林。巨藻的叶子一左一右从长茎上挑出去，橙鱼从两丛之间穿过。
const kelp = {
  id:'lwkelp', name:'巨藻森林', lat:60, ...rig,
  hues:[hues([8,52,62],[7,49,61],[16,153,166],[202,250,200])],
  make(r,lat){
    const fish=new Sheet(), sea=new Sheet(), turn=r.pick(pair), u=r.num(-8,8);
    const weeds=(n,x0,ratio,near)=>{
      const s=new Sheet();
      repeat(n,x0,(x,i)=>{
        const v=i%2?-1:1, drift=r.num(1.9,3.6)*v;
        const stalk=range(7,j=>[x+drift*sin(j*1.37),-48+j*15]);
        twig(s,stalk,0);
        for(let j=0;j<6;j++){
          const [a,y]=stalk[j], side=j%2?v:-v, w=near?r.num(17,21):r.num(15,17);
          const P=pts=>pts.map(([t,h])=>[a+t*side,y+h]);
          face(s,P([[0,0],[w-4,8],[w,24],[w-7,16]]),j%3,0);
        }
      });
      return flat(s,ratio,([a,b,c],p)=>{
        const gold=p.real?[173,164,54]:mix(c,b,0.4);
        return near?[a,mix(a,gold,0.68),mix(a,gold,0.33)]:[mix(a,b,0.45),b,mix(b,c,0.32)];
      });
    };
    const foreground=weeds(r.pick([4,4,5]),42+u,1,true);
    const school=repeat(4,u,(x,i)=>{
      const y=i%2?r.num(-17,1):r.num(-6,10), v=i%2?-turn:turn;
      const P=pts=>pts.map(([a,b])=>[x+v*a,y+b]);
      face(fish,P([[-13,-3],[-13,3],[-5,10],[7,10],[15,4],[18,-2],[10,-8],[-2,-10]]));
      face(fish,P([[-13,-3],[-13,3],[-24,9],[-22,0],[-24,-8]]));
      face(fish,P([[-5,10],[-12,14],[3,15],[7,10]]));
      return {y,v};
    });
    const scales=([a,b,c],p)=>q=>{
      const l=q.lon-FRONT-u, {y,v}=school[(round(l/90)+4)%4], x=off(l,90)*v, h=q.lat-y;
      const amber=p.real?[255,116,20]:c;
      if(hypot(x-10,h-2)<2.1) return a;
      if(h>10||x< -13) return mix(amber,a,0.28);
      if(h< -5 || abs(h-0.45*x+2)<1.3&&x<3&&x>-7) return mix(amber,white,0.44);
      return glow(amber);
    };
    const current=r.num(18,28)*turn, glint=noise(r);
    repeat(12,-15,(x,i)=>{
      const edge=(y,w)=>[x+y*current/60,y,w];
      strip(sea,[edge(-58,15),edge(-30,15),edge(-8,12),edge(11,i%3?15:9),edge(35,15),edge(60,15)]);
    });
    const water=([a,b,c])=>q=>{
      const x=q.lon-FRONT-q.lat*current/60, y=q.lat, n=glint(q.x*8,y*0.74,q.z*8);
      const shaft=max(0,cos((x-y*0.13)*12*RAD))**6;
      if(y>32+n*8&&n>0.19) return glow(c);
      return ramp([a,b,c,white],0.34+y/104+0.53*shaft+n*0.034);
    };
    return woods(lat,foreground,painted(fish,0.92,scales),weeds(8,16,0.84,false),painted(sea,0.76,water,0.98));
  }
};

// 玻璃梗落地时聚成厚厚一汪，向上拔成细尖。外层留口，里面的白光能一路照到根上。
const glass = {
  id:'lwglass',name:'玻璃光林',lat:60,...rig,
  hues:[hues([139,68,79],[65,20,53],[250,128,111],[255,248,229])],
  make(r,lat){
    const twist=r.pick(pair), layers=[];
    const stems=(ratio,n,x0,j)=>{
      const s=new Sheet(), marks=[];
      repeat(n,x0,(x,i)=>{
        const v=twist*(i%2?1:-1), h=r.num(29,43)-j*2, t=r.num(0,3);
        const p=([u,y])=>[x+u*v,y];
        const rows=[[-53,0,17],[-38,1,12],[-24,3,5],[-4,0,3],[12,t,3]];
        strip(s,rows.map(([y,u,w])=>[x+u*v,y,w]));
        face(s,[p([t-3,12]),p([t+3,12]),p([10,h-5]),p([4,h+8]),p([1,h-6])]);
        const P=pts=>pts.map(p);
        face(s,P([[-3,-4],[-14,4],[-16,19],[-10,9]]));
        face(s,P([[-16,19],[-18,28],[-13,38],[-9,25]]));
        face(s,P([[3,-4],[13,2],[16,18],[9,7]]));
        marks.push({v,t});
      });
      const color=([a,b,c])=>q=>{
        const d=360/n, lon=q.lon-FRONT-x0, {v,t}=marks[(round(lon/d)+n)%n], y=q.lat;
        const x=off(lon,d)*v-(y< -4?2:y>12?t+(y-12)*0.26:0);
        const bright=j===1?c:b, rim=j===1?b:c;
        if(abs(x+1)<1.35 || x>4&&x<6&&y< -30) return glow(rim);
        return ramp([a,bright,c],0.41+0.4*sin(x/4+y*0.043)+0.12*cos(y*0.2));
      };
      return painted(s,ratio,color,0.87);
    };
    const n=r.pick([5,6,7]);
    layers.push(stems(1,n,180/n,0),stems(0.855,r.pick([6,7,8]),r.num(-16,8),1),stems(0.69,r.pick([5,6,7]),r.num(-24,13),2));
    const embers=new Sheet();
    repeat(10,18,(x,i)=>{
      const h=r.num(30,48);
      strip(embers,[[x,-51,11],[x,-25,15],[x,0,11],[x,21,10],[x,h,6]]);
    });
    const core=([a,b,c])=>q=>glow(ramp([c,b,a],hypot(off(q.lon-FRONT-18,36)/26,q.lat/44)));
    return woods(lat,...layers,painted(embers,0.57,core));
  }
};

// 林下比膝盖还矮。把前排的花放到眼前，后排只见蓝紫色的碎笔。
const bells = {
  id:'lwbluebells', name:'蓝铃花林', lat:60,...rig,
  hues:[hues([35,66,67],[32,68,57],[82,83,186],[250,243,173])],
  make(r,lat){
    const flowers=new Sheet(), ground=new Sheet(), trees=new Sheet(), day=new Sheet();
    const n=r.pick([5,6,6]), v=r.pick(pair), u=r.num(-7,2)*v;
    repeat(n,u,(x,i,d)=>{
      const y=i%2?r.num(0,3):r.num(6,13);
      const P=pts=>pts.map(([a,b])=>[x+a*v+(b+35)*0.11*v,b]);
      twig(flowers,P([[-15,-50],[-18,-26],[-17,y-8],[-13,y+12],[-4,y+19],[1,y+13]]),0);
      twig(flowers,P([[-17,y-8],[-7,y-10],[0.88,y-14.56]]),0);
      face(flowers,P([[-15,-50],[-4,-40],[16,-36],[4,-47]]),0,0);
      face(flowers,P([[-15,-50],[-26,-40],[-26,-14],[-21,-31]]),0,0);
      twig(flowers,P([[-13,y+12],[-22,y+26],[-31,y+25]]),0);
      face(flowers,P([[-31,y+25],[-36,y+20],[-34,y+11],[-27,y+8],[-25,y+17]]),2,3);
      for(const [h,k] of [[y,1],[y-26,0.88]]){
        const bell=pts=>P(pts.map(([a,b])=>[a*k,b*k+h]));
        face(flowers,bell([[1,13],[-6,10],[-8,1],[-13,-5],[-6,-4],[0,-8],[0,3]]),1,3);
        face(flowers,bell([[1,13],[0,3],[0,-8],[6,-4],[14,-6],[9,1],[8,9]]),2,3);
      }
    });
    const cloud=noise(r), shift=r.num(0,5);
    bank(ground,24,-60,-36);
    bank(ground,24,-36,i=>-17+5*sin(i*1.83+shift));
    bank(ground,24,i=>35+9*cos(i*2.1+shift),60);
    const dots=([a,b,c],p)=>{
      const grass=p.real?[150,173,65]:mix(a,c,0.55);
      return q=>{
        const z=cloud(q.x*7,q.y*10,q.z*7), w=cloud(q.x*33,q.y*37,q.z*33);
        if(q.lat>0) return w>0.36?c:mix(a,grass,0.56+z+w*0.35);
        if(w>0.61) return glow(mix(c,white,0.65));
        return z+w*0.6>0.13?mix(a,grass,0.6+w):ramp([a,b,white],0.39+w*0.34+z*0.27);
      };
    };
    repeat(8,20,(x,i)=>{
      const a=r.num(-6,6);
      strip(trees,[[x,-40,7],[x,-21,4],[x+a,3,3],[x,21,3],[x+a,45,4]],i%3);
      twig(trees,[[x+a+3,3],[x+14,19],[x+19,35]],0);
      twig(trees,[[x-3,21],[x-15,34],[x-16,44]],1);
    });
    repeat(12,0,(x,i)=>{
      const lean=v*12;
      strip(day,[[x-lean,-43,15],[x-lean/2,-20,15],[x,0,12],[x+lean/2,21,15],[x+lean,45,15]]);
    });
    const rays=([a,b,c])=>q=>{
      const t=abs(off(q.lon-FRONT-q.lat*v*0.58,30));
      const w=cloud(q.x*5,q.y*9,q.z*5);
      return t<5?glow(mix(c,white,0.75)):mix(a,c,1.08-t/24+w*0.37);
    };
    return woods(lat,flat(flowers,1,([a,b,c])=>[a,b,mix(b,white,0.54),mix(a,b,0.76)]),
      painted(ground,0.92,dots),flat(trees,0.84,([a,b,c],p)=>[a,p.real?[103,73,48]:mix(a,c,0.32),mix(a,c,0.46)]),painted(day,0.77,rays,1));
  }
};

// 梵高的橄榄树。树皮、树叶和田地各有一股笔势。影子故意朝侧面拉长。
const olive = {
  id:'lwolive',name:'橄榄林',lat:60,...rig,
  hues:[hues([38,62,82],[33,63,88],[91,139,99],[255,215,68])],
  make(r,lat){
    const wood=new Sheet(), field=new Sheet(), peaks=new Sheet(), sky=new Sheet();
    const n=r.pick([4,5]), phase=r.pick(pair)*r.num(8,16), lightSide=r.pick(pair);
    repeat(n,180/n+phase,(x,i,d)=>{
      const v=lightSide, P=pts=>pts.map(([a,b])=>[x+v*a,b]);
      const low=r.num(-40,-29), h=r.num(30,38);
      face(wood,P([[-17,low],[4,low+1],[10,-19],[0,-13],[-6,-25]]));
      face(wood,P([[0,-13],[10,-19],[14,-8],[3,7],[-7,6]]));
      face(wood,P([[-7,6],[3,7],[-5,19],[-21,24],[-13,14]]));
      face(wood,P([[3,7],[14,-8],[24,0],[23,13],[15,3]]));
      face(wood,P([[-21,24],[-5,19],[1,h],[-10,h+9],[-23,h+5]]));
      face(wood,P([[-21,24],[-23,h+5],[-34,h-3],[-31,16]]));
      face(wood,P([[-5,19],[8,14],[18,h-8],[13,h+4],[1,h]]));
      face(wood,P([[18,h-8],[8,14],[23,13],[32,20],[30,h+2],[13,h+4]]));
      twig(wood,P([[0,-13],[-12,-4],[-22,-3],[-29,10]]));
    });
    const brush=noise(r), fleck=(q,f)=>brush(q.x*f,q.y*f,q.z*f), stroke=(q,h)=>sin(h*1.55+3*fleck(q,8)+q.lon*0.15);
    const twisted=([a,b,c],p)=>{
      const green=p.real?[161,178,91]:mix(b,c,0.36), inkblue=shade(a,0.62);
      return q=>{
        const y=q.lat, h=fleck(q,8), t=stroke(q,y+6*cos(q.lon*RAD*6));
        if(y<13) return t+h>0.76?mix(b,c,0.11):mix(inkblue,a,0.48+t*0.48+h);
        return ramp([a,b,green,c],0.44+0.38*h+0.22*t+0.18*fleck(q,22));
      };
    };
    bank(field,24,-60,-38);
    bank(field,24,-38,i=>-17+5*cos(i*1.83));
    const furrows=([a,b,c],p)=>{
      const ochre=p.real?[214,112,37]:mix(a,c,0.33);
      return q=>{
        const v=q.lat+5*sin(q.lon*RAD*6)+2*cos(q.lon*RAD*8), t=stroke(q,v);
        if(abs(off(v+31,29))<3+2*cos(q.lon*RAD*4)) return mix(a,b,0.3+t*0.33);
        return mix(ochre,c,0.61+0.35*t+0.24*fleck(q,12));
      };
    };
    const edge=range(24,i=>r.num(-11,-4)+(i%3?0:6));
    bank(peaks,24,-34,-18); bank(peaks,24,-18,i=>edge[i]);
    const ridge=([a,b,c],p)=>q=>{
      const blue=p.real?[86,124,170]:mix(a,b,0.54), z=fleck(q,9);
      return q.lat< -18+7*z?mix(b,c,0.43+z):mix(blue,a,0.23+stroke(q,q.lat)*0.19+z*0.38);
    };
    const copse=new Sheet();
    repeat(7,r.num(15,33),(x,i)=>{
      const h=r.num(-3,7), w=r.num(12,19);
      strip(copse,[[x-3,-25,5],[x+5,-12,3],[x,h,3]],0,0);
      face(copse,[[x-3,h],[x-w,h+4],[x-w+4,h+13],[x,h+17],[x+w-4,h+13],[x+w,h+2],[x+3,h]],1,0);
    });
    bank(sky,18,-39,-17); bank(sky,18,-17,-2.5);
    bank(sky,18,2.5,26); bank(sky,18,26,49);
    const sun=([a,b,c],p)=>q=>{
      const d=hypot(off(q.lon-FRONT,90)*cos(q.lat*RAD),q.lat), n=fleck(q,12);
      return d<13?glow(mix(c,white,0.54)):mix(c,white,0.33+sin(d*1.64+n)*0.27+n*0.28);
    };
    return woods(lat,painted(wood,1,twisted),painted(field,0.92,furrows),painted(copse,0.87,([a,b,c])=>q=>mix(a,mix(b,c,0.2),0.56+0.17*stroke(q,q.lat)+0.43*fleck(q,8))),painted(peaks,0.81,ridge),painted(sky,0.73,sun,0.98));
  }
};

// 灯会的长廊。把路两旁的树一排排收小，向里看是隧道，转开又分成一棵棵树。
const tunnel = {
  id:'lwtunnel',name:'花灯树廊',lat:60,...rig,
  hues:[hues([118,71,42],[47,32,49],[224,136,55],[255,242,184]),
    hues([45,63,113],[14,30,64],[51,156,226],[255,236,180])],
  make(r,lat){
    const lean=r.num(-10,10), rows=r.pick([4,5]);
    const alley=(ratio,j)=>{
      const s=new Sheet(), shift=lean*sin(j*1.4);
      repeat(4,45+shift,(x,i)=>{
        strip(s,[[x,-48,14],[x,-33,8],[x,-10,5],[x,7,6]],0);
        face(s,[[x-6,7],[x+6,7],[x+9,16],[x,16],[x-9,16]]);
        for(const a of pair){
          const P=pts=>pts.map(([u,y])=>[x+a*u,y]);
          face(s,P([[0,16],[9,16],[23,28],[17,36]]));
          face(s,P([[17,36],[23,28],[45,34],[45,48],[30,44]]));
          twig(s,P([[17,36],[13,47],[20,57]]));
          if(j===0) twig(s,P([[9,16],[22,18],[29,23]]));
          if(!j) twig(s,P([[8,-33],[19,-28],[24,-19]]));
        }
      });
      const pulse=r.num(-2,2), space=r.num(4.6,7.3);
      const bulbs=([a,b,c])=>q=>{
        const x=abs(off(q.lon-FRONT-45-shift,90)), y=q.lat;
        const h=y+sin(x*0.23)*2;
        const z=abs(off(h+pulse,space))+abs(off(x,5.2));
        return z<1.45?glow(mix(c,white,0.66)):z<2.3?b:mix(a,b,0.19+j*0.13);
      };
      return painted(s,ratio,bulbs,0.81);
    };
    const arch=range(rows,j=>alley(0.92-j*0.54/(rows-1),j));
    const grove=new Sheet();
    repeat(4,45,(x,i)=>{
      const P=pts=>pts.map(([t,h])=>[x+t,h]);
      strip(grove,[[x,-50,13],[x+6,-28,7],[x,-5,5],[x+4,14,6]],0,0);
      face(grove,P([[-2,14],[10,14],[22,37],[4,23],[-14,44]]),0,0);
      for(const v of pair) {
        twig(grove,P([[5*v,-5],[16*v,9],[28*v,13]]),0);
        twig(grove,P([[16*v,9],[22*v,19]]),0);
        const a=28*v;
        face(grove,P([[a,13],[a-6,6],[a-5,0],[a,-7],[a+5,0],[a+6,6]]),2,1);
      }
    });
    const light=([a,b,c])=>q=>{
      const z=abs(abs(off(q.lon-FRONT-45,90))-28), h=q.lat;
      return abs(h-3)<11&&z<7?glow(mix(c,b,hypot(h-4,z*1.5)/10)):a;
    };
    return woods(lat,painted(grove,1,light),...arch);
  }
};

// 七只里留一只绿头的。头、翅、尾、脚下的枝条跟鸟长在同一层。
const parrot = {
  id:'lwparrots',name:'金头鹦鹉',lat:60,...rig,
  hues:[hues([41,75,47],[17,66,53],[83,160,60],[255,209,46])],
  make(r,lat){
    const birds=new Sheet(), trunks=new Sheet(), vine=new Sheet(), veil=new Sheet();
    const step=360/7, flip=r.pick(pair), start=r.num(-6,6), green=r.int(1,6);
    const poses=repeat(7,start,(x,i)=>{
      const v=(i%2?-1:1)*flip, y=i%2?r.num(5,15):r.num(-9,1), angle=r.num(-0.16,0.16);
      const P=pts=>pts.map(([a,b])=>[x+v*(a+angle*b),y+b]);
      face(birds,P([[-10,8],[-9,18],[-2,25],[7,25],[14,20],[15,12],[9,5],[0,4]]));
      face(birds,P([[14,20],[23,16],[23,9],[16,3],[15,12]]));
      face(birds,P([[-10,8],[0,4],[9,5],[13,-6],[9,-14],[1,-19],[-9,-18],[-15,-8]]));
      face(birds,P([[-9,-18],[1,-19],[-4,-36],[-17,-50],[-15,-32]]));
      twig(birds,P([[1,-19],[4,-24],[16,-22],[22,-16]]));
      face(birds,P([[4,-24],[16,-22],[10,-32],[3,-39]]));
      return {v,y,angle};
    });
    const plumage=([a,b,c],p)=>{
      const fire=p.real?[238,70,21]:mix(b,c,0.48), ivory=mix(c,white,0.75);
      return q=>{
        const l=q.lon-FRONT-start, i=(round(l/step)+7)%7, pose=poses[i], y=q.lat-pose.y;
        const x=off(l,step)*pose.v-y*pose.angle;
        if(x>14&&y>3) return y<10?a:mix(ivory,a,0.45);
        if(y>5){
          const eye=hypot(x-6,y-16);
          if(hypot(x-6.7,y-16.8)<0.86) return glow(ivory);
          if(eye<2.6) return shade(a,0.35);
          if(eye<3.7) return ivory;
          if(i===green) return b;
          if(x>3&&eye<6||x>9||y>21&&x>2) return fire;
          return glow(c);
        }
        if(y< -19) return x< -8?mix(a,b,0.45):x>0?a:b;
        const wing=hypot((x+5-y*0.24)/9,(y+6)/12);
        if(wing<1) return y>0&&wing<0.86?mix(b,a,0.25): y< -4&&abs(off(x-y*0.36,4))<1?b:mix(a,b,0.72-wing*0.63);
        return x>4?mix(b,c,0.36):b;
      };
    };
    repeat(5,35,(x,i)=>{
      const v=i%2?1:-1;
      strip(trunks,[[x,-51,10],[x+7*v,-29,4],[x,-9,4],[x-4*v,13,3],[x+9*v,37,6],[x+6*v,52,6]]);
      twig(trunks,[[x-4*v-3,13],[x-22,21],[x-31,36]]);
      twig(trunks,[[x+4,-9],[x+19,0],[x+29,17]]);
    });
    repeat(7,20,(x,i,d)=>{
      const h=r.num(25,34);
      twig(vine,[[x,h],[x,47],[x+1,56]]);
      face(vine,[[x,h],[x-14,h+2],[x-21,h+13],[x-6,h+12]],i%2);
      face(vine,[[x,h],[x+17,h-2],[x+21,h+8],[x+10,h+9]],2);
      face(vine,[[x,-30],[x-20,-24],[x-14,-38],[x,-47]],1);
      face(vine,[[x,-30],[x+10,-18],[x+20,-15],[x+16,-30],[x,-47]],0);
    });
    const sun=noise(r);
    repeat(12,-15,(x,i)=>{
      const h=48;
      strip(veil,[[x-10,-h,15],[x-5,-19,15],[x,2,12],[x+5,24,15],[x+10,h,15]]);
    });
    const gaps=([a,b,c])=>q=>{
      const h=abs(q.lat), t=sun(q.x*5,q.y*6,q.z*5,2);
      return h<18+9*t?glow(mix(c,white,0.73+t*0.33)):ramp([c,mix(b,c,0.32),a],(h-21)/31+t*0.4);
    };
    return woods(lat,painted(birds,1,plumage),flat(trunks,0.92),flat(vine,0.85,([a,b,c])=>[a,b,mix(a,b,0.58)]),painted(veil,0.74,gaps,0.99));
  }
};

export default [maple, acorn, kelp, glass, bells, olive, tunnel, parrot];
