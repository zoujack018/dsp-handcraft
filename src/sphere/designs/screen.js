// 美国电影。人坐在池座里，眼睛跟布景一样高。横移的景片都沿赤道走。
import { at, latOf, RAD } from '../vec.js';
import { byLight, baseOf, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { cover, glow, mix, noise, paint, ramp, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, sin, cos, round, floor, hypot, max, min } = Math;
const sides = [-1, 1], off = (x, step = 360) => x - step * round(x / step);
const mod = (x, n) => x - n * floor(x / n), sq = x => x * x;
const stock = (line, ...tones) => ({ line, tones });
const rig = { bare: true, tight: 1.07 };
const set = (...ls) => ls.every(l => l.sheet) ? ls : null;
// 暗处要能剪出轮廓，亮处要能打出一束白光。玩家自己选过的原样留着。
const white = [255,255,255];
function inks(p) {
  const values = byLight(baseOf(p)).map(light);
  return byLight(p).map((c,i) => {
    if (p.real || chosen(p,c)) return c;
    const v = values[i], t = min([47,157,255][i],max([0,103,217][i],v));
    return t > v ? mix(c,white,(t-v)/(255-v)) : v > t ? shade(c,t/v) : c;
  });
}
// 一张布景上，壳和框架反复用到同一格的颜色。
function scene(sheet, ratio, draw, dim = 0.88, along = true) {
  const cache = new WeakMap();
  const drawOn = p => {
    if (!cache.has(p)) {
      const f = draw(...inks(p),p), row = [];
      cache.set(p,q => row[q.i] ??= f(q.lon-FRONT,q.lat,q));
    }
    return cache.get(p);
  };
  // 开了口的景片只涂有壳的那一段。封住两极的圆顶要一直画到极点。
  const ys=sheet?.nodes.map(n=>latOf(n.p)) ?? [];
  const a=min(...ys)-2, b=max(...ys)+2;
  return easel(sheet,drawOn,{ratio, along, dim, cells:p=>{
    const f=drawOn(p);
    return paint(q=>(q.lat<a && a>-68 || q.lat>b && b<68) ? null : f(q));
  }});
}
const face = (s,points) => s.face(points.map(([x,y]) => at(y,FRONT+x)),{euler:true, color:0, line:'line'});
const rect = (s,a,b,y,h) => face(s,[[a,y],[b,y],[b,h],[a,h]]);
function rows(s,n,ys,start=0,show=()=>true) {
  const dx=360/n;
  for(let i=0;i<n;i++) for(let j=1;j<ys.length;j++)
    if(show(i,j-1)) rect(s,start+i*dx,start+(i+1)*dx,ys[j-1],ys[j]);
  return s;
}
// 给远近宽窄不同的立面拉边线。每排给出高度和左右边，边可以斜着走。
function strip(s,x,pts,n=1) {
  const a=pts.map(([y,l,h])=>range(n+1,i=>[x+l+(h-l)*i/n,y]));
  for(let k=1;k<a.length;k++) for(let j=1;j<=n;j++)
    face(s,[a[k-1][j-1],a[k-1][j],a[k][j],a[k][j-1]]);
}
const cap = (s,n,y,start=0) => face(s,range(n,i=>[start+i*360/n,y]));

// 夜景里光比楼还高。两架灯一左一右扫，交点会爬到塔尖。
const premiere = {
  id:'dygala', name:'首映之夜', lat:60, ...rig,
  hues:[stock([63,67,76],[13,19,33],[104,122,145],[255,246,214]),
    stock([44,43,43],[18,17,21],[131,123,113],[255,250,233])],
  make(r,lat) {
    const t=r.pick([11,14,18]), k=r.pick([4,5,6,7]), slope=r.num(0.68,1.09);
    const s=rows(new Sheet(),24,[-60,-39,-21,-7],-45);
    for(let i=0;i<4;i++) {
      const a=i*90;
      for(const v of sides) {
        const X=x=>a+x*v;
        face(s,[[X(0),-7],[X(15),-7],[X(15),0],[X(15),5],[X(8),5],[X(0),5]]);
        rect(s,X(15),X(30),-7,0);
        rect(s,X(0),X(8),5,t);
      }
    }
    const front=(d,m,l)=> (u,y)=>{
      const x=abs(off(u,90)), stripe=abs(off(x,t===14?7:5)), neon=mix(l,m,0.3);
      if(y>0) {
        if(y>t-3 || y>5 && x<1.6 || x<13 && y<3 && y>1) return l;
        if(x<7 && (x>4 || y<5)) return m;
        return d;
      }
      if(y>-7) return x<27 && (stripe<1.25 || y>-2) ? neon : d;
      if(y>-21) {
        if(y<-19 || y>-9) return stripe<1.4 ? glow(l) : m;
        if(x>33) return d;
        const e=abs(y+14);
        return x<20 ? t===11 && e<1.5 || e<1.6 && stripe<1.4 ? m : l : e<1.4 || x<31 && e>3 ? l : d;
      }
      if(y<-44) return mix(d,m,(1+cos(x*0.53))*(60+y)/85);
      if(x<25 && y>-42) return stripe<1 ? d : y>-26 || x<8 ? m : neon;
      return x<30 && x>27 ? m : d;
    };
    // 光柱从下到上渐暗，框架取端点的光色就够了。
    const beams=sides.map((v,i)=>{
      const sh=new Sheet(), dx=360/(i?k:6), start=v*r.num(25,39);
      for(let j=0;j<(i?k:6);j++) {
        strip(sh,start+dx*j,[-17,0,18,36,51,60].map(y=>{
          const a=-v*(y+12)*slope, b=3.3+(y+17)*(i?0.07:0.105);
          return [y,a-b,a+b];
        }));
      }
      return scene(plain(sh,lat),0.947-0.056*i,(d,m,l)=>(u,y)=>{
        const edge=abs(off(u-start+v*(y+12)*slope,dx))/(3.3+(max(y,-17)+17)*(i?0.07:0.105));
        return ramp([l,m,d],(y+13)/164+i*0.12+sq(edge)*0.18);
      },1,false);
    });
    const sky=(d,m,l)=>(u,y,q)=>mod(q.col*59+q.row*7,177)===2 ? l : mix(d,m,max(0,0.49-y/86));
    return set(scene(plain(s,lat),1,front),...beams,scene(globe(lat),0.83,sky,0.91,false));
  }
};

// 车尾朝向观众。挡风玻璃留两块靠背的影子，镀铬保险杠下面才是轮胎。
function parking(n,top,h,start,lat,r,ratio) {
  const w=360/n, s=new Sheet(), colors=range(n,()=>r.int(0,2));
  for(let i=0;i<n;i++) {
    const a=start+i*w;
    strip(s,a,[[-0.49,0.44],[-0.255,0.30],[0,0.235]].map(([y,x])=>[top+y*h,-x*w,x*w]),2);
    const y=top-0.94*h;
    for(const v of sides) {
      const b=a+v*w*0.23, z=a+v*w*0.4;
      face(s,[[a,y],[b,y],[z,y],[a+v*w*0.44,top-0.49*h],[a,top-0.49*h]]);
      rect(s,z,b,y,y-7);
    }
  }
  return scene(plain(s,lat),ratio,(d,m,l,p)=>{
    const tail=p.real?[255,34,17]:m, glass=mix(d,m,0.22);
    return (u,y)=>{
      const x=abs(off(u-start,w))/w, t=(top-y)/h;
      const body=[m,glass,mix(m,l,0.68)][colors[mod(round((u-start)/w),n)]];
      if(t>0.93) return d;
      if(t<0.36 && x<0.19+t*0.23 && t>0.065)
        return hypot((x-0.132)*1.6,t-0.345)<0.109 ? d : x<0.065 ? glass : mix(d,m,0.51);
      if(t<0.44) return t<0.07 || t>0.34 ? l : body;
      if(t>0.78) return t>0.89 ? glass : l;
      if(x<0.095 && t>0.59) return l;
      if(x>0.275 && t<0.73 && t>0.48) return glow(tail);
      if(abs(t-0.51-x*0.27)<0.048) return l;
      return x>0.25 ? d : body;
    };
  });
}
// 银幕有四个独立的钢架，架子之间是真的夜空。银幕上放自己画的怪兽片。
const drive = {
  id:'dydrive',name:'汽车影院',lat:45,...rig,
  hues:[stock([42,38,56],[15,23,51],[11,154,179],[255,230,165]),
    stock([49,25,42],[24,15,47],[206,65,64],[255,222,142])],
  make(r,lat) {
    const s=new Sheet(), w=r.pick([36,39]), n=r.pick([5,6,7,8]), v=r.pick(sides), h=r.num(0.84,1.13), crest=r.pick([3,5,7]);
    for(let i=0;i<4;i++) {
      const a=i*90;
      strip(s,a,[[-14,-w,w],[10,-w,w],[34,-w,w]],3);
      for(const j of [-1,1]) rect(s,a+j*w,a+j*w/3,-14,-34);
    }
    const screen=(d,m,l,p)=>{
      const sun=p.real?[255,133,67]:mix(m,l,0.45);
      return (u,y)=>{
        const x=off(u,90)*v;
        if(y<-14) return abs(x)<w/3+3 || abs(x)>w-3 ? m : d;
        if(abs(x)>w-3 || y<-11 || y>31) return d;
        const a=(x+2)/h, b=(y-3)/h;
        const moon=hypot(x-10,y-13);
        let c=moon<14?l:ramp([m,sun,l],(y+8)/42);
        if(y<-5+2*sin(x*0.3)+2*cos(x*0.62)) c=mix(d,m,0.23);
        if(sq(a+15)+sq(b+15)<340 && a<-3 || abs(a+9-0.39*b)<9-b*0.15 && b<17) c=d;
        if(a>-8 && a<18 && b>10+0.07*a && b<21-abs(a+1)*0.31) c=d;
        if(a>0 && a<15 && b<11 && b>8+abs(off(a,4))*1.3) c=d;
        if(a>-8 && a<13 && abs(b-(6-a*0.28))<2.5-0.06*a) c=d;
        if(a<-6 && a>-31 && b>0 && b<21-abs(a+6)*0.81-1.5*abs(off(a,crest))) c=d;
        if(hypot(a-1,b-16)<1.8) c=l;
        return c;
      };
    };
    const sky=(d,m,l)=>(u,y,q)=>y<-19 ? d : mod(q.col*17+q.row*13,91)<1 ? l : mix(d,m,0.55-y/90);
    return set(parking(n,-9,26,0,lat,r,1),parking(9,-1,19,20,lat,r,0.933),
      scene(plain(s,lat),0.867,screen),scene(globe(lat),0.802,sky));
  }
};

// 老式话筒。银栅栏和网纱各走各的，最外面是能把话筒翻转过来的叉架。
const mic = {
  id:'dycroon',name:'银话筒',lat:75,...rig,
  hues:[stock([60,64,74],[17,24,35],[110,136,150],[239,245,236]),
    stock([61,48,39],[28,23,26],[172,113,69],[255,233,167])],
  make(r,lat) {
    const w=r.pick([7,9,11]), twist=r.pick([6,10]), count=r.pick([2,3]), bars=r.pick([3,4,5]);
    const body=new Sheet(), cradle=new Sheet(), step=72/(2*bars+1);
    const ys=range(bars*2+2,i=>i*step-36);
    rows(body,24,ys,-7.5,(i,j)=>j%2===0 || i%6===0);
    for(const v of sides) {
      rows(body,24,[36*v,44*v,56*v],-7.5,(i,j)=>!j || i%2===0);
      rows(body,24,[56*v,68*v],-7.5);
      cap(body,24,68*v,-7.5);
    }
    for(let i=0;i<count;i++) {
      const x=180/count+i*360/count;
      strip(cradle,x,[[-57,-15,15],[-29,-w,w],[-6,-w,w],[5,-w,w]]);
    }
    rows(cradle,12,[-57,-68],-15);
    const phase=r.num(-32,32), sign=r.pick(sides);
    const steel=(d,m,l)=>(u,y)=>{
      const x=abs(off(u+phase+sign*y*0.17,90)), edge=abs(off(u,90));
      if(abs(y)<36 && edge>9 && abs(off(y,step*2))>step*0.41) return shade(m,0.67);
      if(edge<6 && abs(y)<38) return edge<1.6 ? m : l;
      return ramp([m,l,l,m,mix(m,d,0.43),m,l,m],x/45);
    };
    const handle=(d,m,l)=>(u,y)=>{
      const x=off(u-180/count,360/count), a=hypot(x,y+2);
      if(a<6) return a<3 ? l : d;
      if(y<-55) return y<-65 ? m : l;
      return ramp([m,l,m,d],(x+w)/(2*w));
    };
    const mesh=(d,m,l)=>(u,y)=>abs(off(u+sign*y,6))<1 && abs(off(u-sign*y,6))<1.8 ?
      mix(m,d,0.47) : mix(d,m,0.38*sq(cos(u*twist*RAD)));
    const base=rows(new Sheet(),16,[-57,-75]);
    cap(base,16,-75);
    return set(scene(plain(cradle,lat),0.918,handle),scene(plain(body,lat),0.778,steel,0.87,false),
      scene(globe(75),0.712,mesh,0.86,false),scene(plain(base,lat),1,(d,m,l)=> {
        const f=steel(d,m,l);
        return (u,y)=>y<-76?m:y>-63?d:y<-72?l:f(u,y);
      }));
  }
};

// 迎面两片薄机翼，中间几道撑杆。机翼留了透空，飞到云前去才看得出厚度。
const wings = {
  id:'dywings',name:'双翼穿云',lat:45,...rig,
  hues:[stock([55,48,45],[35,29,31],[165,102,58],[255,232,181]),
    stock([47,55,63],[19,32,51],[77,132,160],[250,249,224])],
  make(r,lat) {
    const s=new Sheet(), mist=new Sheet(), bank=r.num(0.12,0.35), dir=r.pick(sides);
    const clouds=noise(r), w=r.pick([37,39,41]), shift=r.num(-29,29);
    const plane=(a,f)=>{
      const part=pts=>face(s,pts.map(([x,y])=>[a+x,y+f*x]));
      for(const v of sides) {
        const X=x=>x*v;
        for(const [y,end] of [[7,w],[-8,w-4]]) {
          part([[0,y],[X(8),y],[X(19),y],[X(24),y],[X(24),y+5],[X(19),y+5],[X(8),y+5],[0,y+5]]);
          part([[X(24),y],[X(end-4),y],[X(end),y+5],[X(24),y+5]]);
        }
        part([[X(19),7],[X(24),7],[X(24),-3],[X(19),-3]]);
        part([[0,7],[X(8),7],[X(8),-3],[0,-3]]);
        part([[0,-8],[X(8),-8],[X(11),-17],[X(6),-17]]);
      }
    };
    for(let i=0;i<4;i++) plane(i*90,dir*(i%2?-1:1)*bank);
    const planeInk=(d,m,l)=> (u,y)=>{
      const x=off(u,90), z=y-x*bank*dir*(round(u/90)%2?-1:1), a=abs(x), t=hypot(x,z-1);
      if(t<2.6) return l;
      if(t<7.8) return t<5.8 ? d : m;
      if(z<-9) return z>-13 ? m : d;
      if(a<2.4 || a>32 && a<35 || abs(z-10.9)<0.96 || abs(z+4.4)<0.92) return m;
      return d;
    };
    // 近处云峰是不平的一条边，远处的云用两种染色叠出来。
    const steps=range(36,i=>-22+7*cos(i*40*RAD+shift*0.11)+r.num(-5,5));
    const top=i=>steps[mod(i,36)];
    for(let i=0;i<36;i++) face(mist,[[i*10,-41],[(i+1)*10,-41],[(i+1)*10,top(i+1)],[i*10,top(i)]]);
    const cloud=(d,m,l)=>(u,y,q)=>{
      const t=mod(u/10,1), dist=top(floor(u/10))*(1-t)+top(floor(u/10)+1)*t-y;
      const w=clouds(4*q.x,9*q.y,4*q.z);
      return ramp([l,l,m,mix(d,m,0.27)],dist/22+0.36*w);
    };
    // 后一队只留侧影。几架小飞机从远处掠过去，和近处那架错开。
    const flight=new Sheet(), height=r.pick([18,23,27]), start=r.pick([-26,24]);
    for(let j=0;j<5;j++) {
      const a=start+72*j, h=height+(j%2?6:0);
      const p=(...q)=>face(flight,q.map(([x,y])=>[a+x*dir,h+y+0.18*x]));
      p([-15,3],[-7,3],[1,3],[9,3],[15,-1],[8,-3],[1,-3],[-7,-3],[-15,-2]);
      p([-15,3],[-7,3],[-14,9]);
      p([1,-3],[8,-3],[-3,-11],[-9,-11]);
      p([1,3],[9,3],[-1,10],[-8,10]);
    }
    const sky=(d,m,l)=>(u,y,q)=>{
      const x=off(u-shift,120)*cos(y*RAD), a=clouds(q.x*4,q.y*7,q.z*4,3);
      let c=mix(m,l,0.26-y/65);
      if(a>0.03+y/144) c=a>0.23+y/144 ? mix(m,l,0.68) : l;
      return mix(c,l,cover(hypot(x,y-2)-26,4));
    };
    return set(scene(plain(mist,lat),1,cloud),scene(plain(s,lat),0.91,planeInk),
      scene(plain(flight,lat),0.846,(d,m)=>(u,y)=>mix(d,m,0.42)),scene(globe(lat),0.79,sky,0.96));
  }
};

// 只照书。翡翠镶在接缝里，塔尖从前一重城门里露出来，城外还没走完那片红花地。
const oz = {
  id:'dyemerald', name:'翡翠城',lat:60,...rig,
  hues:[stock([12,76,54],[4,57,53],[17,169,103],[248,235,144]),
    stock([16,75,64],[8,45,53],[41,160,123],[238,255,179])],
  make(r,lat) {
    const outer=new Sheet(), gate=new Sheet(), hall=new Sheet();
    const n=r.pick([12,15,18]), gap=360/n, shift=r.pick([-12,-4,0,9,14]), R=r.pick([4,5,6]);
    // 故意把每座塔的向光面留宽一点，转起来一座接一座亮。
    const spires=range(12,i=>{
      const x=30*i+shift, h=(i%3===0?59:i%3===1?34:43)+r.num(-6,1);
      for(const v of sides) {
        const w=v*10.8;
        strip(hall,x,[[-17,0,w],[7,0,w],[(h-12+7)/2,0,w],[h-12,0,w]]);
        face(hall,[[x,h-12],[x+w,h-12],[x,h]]);
      }
      return h;
    });
    const stone=(d,m,l,p)=>{
      const light=p.real?[161,255,199]:mix(l,m,0.24);
      return (u,y)=>{
        const x=off(u-shift,30), h=spires[mod(round((u-shift)/30),12)];
        if(abs(y-h+12)<1.2 || abs(x+2)<1 && y>h-13) return l;
        if(y>h-12) return x<0 ? light : m;
        if(abs(x+9)<1.6) return light;
        if(abs(x-4)<1.6 && mod(y,9)<4) return l;
        return x<0 ? m : mix(d,m,0.36);
      };
    };
    for(let i=0;i<R;i++) {
      const a=360*i/R, k=180/R;
      for(const v of sides) {
        strip(gate,a,[[-27,15*v,k*v],[-4,15*v,k*v],[6,11*v,k*v],[13,0,k*v]],2);
        face(gate,[[a,13],[a+v*k/2,13],[a+v*k,13],[a+v*k,24],[a+v*k/2,18],[a,20]]);
      }
    }
    const door=(d,m,l)=>(u,y)=>{
      const x=abs(off(u,360/R)), arch=y<0?x:hypot(x,y*1.08);
      if(arch<18 || abs(x-180/R)<2.1 || y>16+abs(x-15)*0.33) return l;
      if(arch<21 || abs(off(x,11))+abs(off(y,11))<3.7) return d;
      return mix(m,d,0.16*(1+cos(x*RAD*36)));
    };
    rows(outer,n*2,[-42,-28,-19],-gap/2);
    for(let i=0;i<n;i++) {
      const a=gap*i;
      for(const v of sides) face(outer,[[a,-19],[a+v*gap/2,-19],[a+v*gap*0.38,-9-i%3],[a,-12-i%3]]);
    }
    const field=(d,m,l,p)=>{
      const red=p.real?[226,47,39]:mix(l,m,0.53), hot=p.real?[255,117,59]:l;
      return (u,y)=>{
        const x=off(u,gap), b=y+17;
        if(b>-4+abs(x)*0.42) return hypot(x,b)<2.6?d:b>4?hot:red;
        if(y<-26 && abs(off(u-gap/2,gap))+abs(y+32)<(n===12?9:6))
          return abs(y+32)<2 && abs(off(u-gap/2,gap))<2 ? l : red;
        if(abs(x)<1 || abs(b+11-abs(x))<2 && b<-4) return m;
        return d;
      };
    };
    const sky=(d,m,l)=>(u,y)=>mix(l,m,0.12+0.36*sq(cos(7*u*RAD))+0.17*cos(y*0.16));
    return set(scene(plain(outer,lat),1,field),scene(plain(gate,lat),0.92,door),
      scene(plain(hall,lat),0.838,stone),scene(globe(lat),0.765,sky));
  }
};

// 一道铁栅栏挡住坡脚，孤零零的房子只亮一两扇窗。月光到屋后就熄了。
const house = {
  id:'dymanor',name:'山顶凶宅',lat:45,...rig,
  hues:[stock([43,43,57],[18,18,33],[86,103,148],[255,228,142]),
    stock([49,36,47],[20,13,29],[156,53,61],[254,199,121])],
  make(r,lat) {
    const fence=new Sheet(), s=new Sheet(), f=r.pick(sides);
    const g=noise(r), phase=r.num(22,32)*f, rad=r.num(15,21);
    const lit=range(4,i=>{
      const a=i*90, v=i%2?-f:f, h=r.num(35,44);
      const p=(...q)=>face(s,q.map(([x,y])=>[a+x*v,y]));
      p([-45,-26],[-23,-26],[-23,-10],[-32,-14],[-45,-17]);
      p([-32,-14],[-23,-10],[-22,6],[-34,-1]);
      p([-23,-26],[0,-26],[0,-8],[-23,-10]);
      p([0,-26],[20,-26],[20,-10],[0,-8]);
      p([20,-26],[45,-26],[45,-17],[20,-10]);
      p([-23,-10],[0,-8],[0,14],[-23,14],[-22,6]);
      p([0,-8],[20,-10],[17,14],[0,14]);
      p([-23,14],[0,14],[-11,23],[-19,23]);
      p([0,14],[17,14],[17,21],[0,21]);
      p([0,21],[17,21],[6,h]);
      return [v,r.pick([-11,10]),h];
    });
    const wall=(d,m,l)=>(u,y)=>{
      const [v,on,h]=lit[mod(round(u/90),4)], x=off(u,90)*v, cx=x<0?x+11:x-10;
      const grey=mix(d,m,0.27);
      if(y<-8-0.12*abs(x)) return abs(x+11)<(1-y*0.45) && mod(y,4.5)<1.6 ? grey : d;
      if(y>(x<0?14:21)) return x>10 && x<10+(h-y)*0.43 || x<-11 && x>-11-(27-y)*0.57 ? grey : d;
      if(y<13 && abs(cx)<8 && (abs(y-7)<4.5 || abs(y+4)<3.5)) {
        const side=abs(abs(cx)-4.3);
        if(side<2.5) return abs(x-on)<8 && y>2 && abs(y-8)>0.9 ? l : grey;
      }
      if(y>14 && abs(x-9)<2.2 && y<19) return on<0 ? l : m;
      if(abs(y-14)<1 || abs(x)<2 || abs(y+10)<1.4) return grey;
      return d;
    };
    const N=r.pick([20,24]), step=360/N;
    rows(fence,2*N,[-45,-26],-step/4);
    for(let i=0;i<N;i++) {
      const x=i*step, h=i%5===2?0:-12, w=step/4;
      rect(fence,x-w,x+w,-26,h);
      face(fence,[[x-w,h],[x+w,h],[x,h+6]]);
    }
    const iron=(d,m,l)=>(u,y)=>{
      if(y<-26) return y>-28 || y<-38 ? mix(d,m,0.48) : d;
      return off(u,step)<-1 ? mix(m,d,0.47) : d;
    };
    const night=(d,m,l,p)=>{
      const pearl=p.real?[255,246,204]:l;
      return (u,y,q)=>{
        if(y<-19) return d;
        const t=hypot(off(u-phase,120)*cos(y*RAD),y-14);
        for(const [x0,y0,z] of [[4,22,1],[-7,25,0.72],[10,30,0.62]]) {
          const x=abs(off(u+phase-x0,90))/z, b=(y-y0)/z;
          if(x<7 && b<0.44*x+0.9 && b>0.73*x-2.5) return d;
        }
        const a=g(q.x*2.6,q.y*13,q.z*2.6,3);
        const c=ramp([mix(l,m,0.43),m,d],y/68-0.25*a);
        return mix(c,pearl,cover(t-rad,1.6)*(a>0.41?0.63:1)+0.33*cover(t-rad-8,16));
      };
    };
    return set(scene(plain(fence,lat),1,iron),scene(plain(s,lat),0.916,wall),scene(globe(lat),0.824,night));
  }
};

// 巨蛛片靠大小悬殊吓人。先把关节折得比房子还高，脚尖藏到另一层的街后去。
const beast = {
  id:'dylegs',name:'巨蛛过街',lat:45,...rig,
  hues:[stock([53,39,35],[17,16,21],[173,76,40],[255,226,158]),
    stock([43,48,50],[12,19,23],[87,107,107],[243,248,220])],
  make(r,lat) {
    const s=new Sheet(), town=new Sheet(), shift=r.num(-27,27), rise=r.num(-2,3);
    const fog=noise(r), tall=r.int(2,4), tower=i=>i%12===6 || i%12===12-tall;
    for(let i=0;i<3;i++) for(const v of sides) {
      const p=(...a)=>face(s,a.map(([x,y])=>[120*i+v*x,y]));
      p([0,-11],[10,-6],[10,0],[10,6],[10,12],[10,18],[0,18]);
      p([0,18],[10,18],[8,24],[0,28]);
      for(let k=0;k<4;k++) {
        const h=6*k, x=17+k*8, t=[-3,8.5,23,39][k]+rise, end=13+13*k, foot=-21-(k%2)*4;
        const a=[x,t-6], b=[x+4.6,t+(k>1?1.65:0)];
        if(k<2) p([10,h-6],a,b,[10,h]);
        else {
          const mid=[(10+x)/2,(h+t)/2-(k===3?4.8:6)], top=[(10+x)/2,(h+t)/2-(k===3?0:1.3)];
          p([10,h-6],mid,top,[10,h]);
          p(mid,a,b,top);
        }
        const n=k<2?2:3;
        const pts=range(n+1,j=>{
          const f=j/n;
          return [[x+(end-x)*f,a[1]+(foot-a[1])*f],[x+4.6+(end-x)*f,b[1]+(foot-b[1])*f]];
        });
        for(let j=1;j<=n;j++) p(...pts[j-1],pts[j][1],pts[j][0]);
      }
    }
    rows(town,36,[-45,-26],-5);
    const roof=range(36,i=>{
      const a=10*i, h=-20+6*r.int(0,2);
      if(tower(i)) {
        for(let y=-26;y<-2;y+=6) rect(town,a-5,a+5,y,y+6);
        face(town,[[a-5,-2],[a+5,-2],[a,4]]);
      } else {
        for(let y=-26;y<h;y+=6) rect(town,a-5,a+5,y,y+6);
        if(i%3===0) face(town,[[a-5,h],[a+5,h],[a,h+5]]);
      }
      return h;
    });
    const houses=(d,m,l)=>(u,y,q)=>{
      const i=mod(round(u/10),36), x=abs(off(u,10));
      if(tower(i) && y>-26) {
        if(y<-10 && x<3 && abs(x-abs(off(y,9))*0.65)>1) return m;
        return y<-4 && x>3 || y>-9 && y<-6 ? l : d;
      }
      if(y>roof[i]-2) return d;
      if(y<-31) return mix(d,m,0.21+0.13*sin(u*0.3+y));
      if(x<2.5 && mod(q.row,3)===0 && mod(q.col+i,5)<4) return l;
      return i%3===1 ? d : mix(m,d,0.62);
    };
    const legs=(d,m,l)=>(u,y)=>{
      const x=abs(off(u,120));
      if(hypot(x-3,y)<1.65 || hypot(x-7,y-2)<1.1) return y<1 ? l : m;
      if(y<-2 && x<8 && abs(y+2*x-6)<1.6) return m;
      if(x<10 && y>9+0.75*x || x>13 && y>0 && mod(x+0.31*y,11)<1.7) return mix(d,m,0.24);
      return d;
    };
    const sky=(d,m,l)=>(u,y,q)=>{
      const g=fog(3*q.x,16*q.y,3*q.z,2);
      return mix(ramp([m,l,m,mix(d,m,0.38)],(y+34)/93+0.12*g),l,
        cover(hypot(off(u-shift,120)*cos(y*RAD),y)-29,9));
    };
    return set(scene(plain(town,lat),1,houses),scene(plain(s,lat),0.92,legs),scene(globe(lat),0.84,sky));
  }
};

// 上一笔盖住下一笔。马腿、缰绳和帽檐要有硬边，缩成小图才不会一团黑。
function stencils(parts) {
  const all=parts.map(([k,...pts])=>{
    const xs=pts.map(q=>q[0]), ys=pts.map(q=>q[1]);
    return {k,pts,a:min(...xs),b:max(...xs),c:min(...ys),d:max(...ys)};
  }).reverse();
  return (x,y)=>{
    for(const r of all) {
      if(x<r.a || x>r.b || y<r.c || y>r.d) continue;
      let inside=false;
      for(let i=0,j=r.pts.length-1;i<r.pts.length;j=i++) {
        const [a,b]=r.pts[i], [c,d]=r.pts[j];
        if((y>b)!==(y>d) && x<a+(c-a)*(y-b)/(d-b)) inside=!inside;
      }
      if(inside) return r.k;
    }
    return null;
  };
}
// 驿车和马在同一张尘土色的景片上，电报线从镜头前掠过。
const stage=stencils([
  [0,[-47,17],[-10,17],[-8,14],[-12,13],[-10,0],[-14,-7],[-39,-7],[-43,1],[-44,13],[-47,14]],
  [1,[-43,13],[-13,13],[-13,-2],[-16,-5],[-38,-5],[-41,-1]],
  [0,[-39,11],[-33,11],[-32,3],[-39,3]], [2,[-30,11],[-23,11],[-23,1],[-30,1]],
  [0,[-20,11],[-15,11],[-15,3],[-20,3]],
  [0,[-16,1],[-4,1],[-1,-4],[-5,-9],[-17,-9]],
  [0,[-13,3],[-10,10],[-11,15],[-15,16],[-10,17],[-10,20],[-5,20],[-4,17],[1,16],[-5,15],[-5,10],[-2,5],[-1,1]],
  [0,[-9,10],[-1,7],[3,10],[4,8],[0,4],[-8,6]],
  [0,[-40,-6],[17,-6],[17,-7.5],[-40,-8]],
  [0,[14,-1],[3,-3],[0,-7],[9,-5],[17,-6]],
  [0,[11,-6],[12,0],[17,3],[30,1],[35,9],[39,12],[43,13],[42,9],[49,4],[48,1],[41,3],[38,-3],[33,-7],[25,-8],[16,-6]],
  [0,[14,-3],[10,-8],[3,-11],[0,-17],[4,-16],[6,-13],[13,-12],[20,-5]],
  [0,[18,-5],[23,-11],[17,-17],[21,-18],[27,-11],[24,-5]],
  [0,[30,-6],[38,-12],[43,-18],[46,-17],[41,-9],[35,-3]],
  [0,[29,-5],[39,-7],[43,-4],[50,-8],[49,-10],[43,-8],[39,-11],[31,-8]],
  [1,[30,1],[32,4],[34,-5],[32,-6]]
]);
const coach = {
  id:'dystage',name:'驿车飞驰',lat:45,...rig,
  hues:[stock([46,44,39],[24,22,22],[116,113,102],[250,241,213]),
    stock([62,45,39],[33,22,21],[142,96,65],[255,231,180])],
  make(r,lat) {
    const tel=new Sheet(), s=rows(new Sheet(),15,[-29,-4,21],-60);
    const n=r.pick([3,4]), dx=360/n, a0=dx*r.pick([-0.46,0.48]), dir=r.pick(sides);
    const track=r.num(0.91,1.01), g=noise(r), shift=r.num(-30,30);
    rows(tel,n*6,[-45,-22],a0-dx/12);
    for(let i=0;i<n;i++) {
      const x=a0+dx*i;
      strip(tel,x,[[-22,-dx/12,dx/12],[-16,-3,3],[6,-3,3],[24,-3,3]]);
      face(tel,[[x-10,24],[x-3,24],[x+3,24],[x+10,24],[x+10,29],[x-10,29]]);
      const points=[[10,29],[dx/3,21],[dx*2/3,21],[dx-10,29]];
      let last;
      for(const [u,y] of points) {
        const next=tel.node(at(y,FRONT+x+u));
        if(last!=null) tel.line(last,next,{euler:true,color:'line'});
        last=next;
      }
    }
    const road=(d,m,l)=>(u,y)=>{
      const x=off(u,n===4?90:120)*dir/track*(n===4?1.24:1), b=y/track;
      const ink=[d,m,l], c=stage(x,b);
      if(b<-19.8) return b<-22 ? m : d;
      for(const [a,radius] of [[-35,9.4],[-12,8.9]]) {
        const t=hypot(x-a,b+10);
        if(t<radius+0.6) return t>radius-1.6 || t<2 || abs(sin(Math.atan2(b+10,x-a)*4))*t<1.45 ? d : b>-6 ? m : l;
      }
      if(c!=null) return ink[c];
      // 风吹散车后的尘土，留几道由近及远的亮线。
      if(abs(x)>47 && b>-14 && b<-4 && abs(off(b+0.11*x,4.5))<0.95) return mix(m,l,0.47);
      if(x>1 && x<41 && abs(b-8+3.5*sin(x*4*RAD))<0.86) return d;
      return b<0 && mod(b,6)<1.2 && abs(off(x+5*b,31))<7 ? mix(l,m,0.38) : l;
    };
    const scrub=(d,m,l)=>(u,y,q)=>{
      if(y>-22) return abs(off(u-a0,dx))<1.6?d:mix(m,d,0.47);
      const t=g(q.x*6,q.y*18,q.z*6);
      if(y<-32+4*t) return d;
      return y<-26+4*t ? mix(m,d,0.65) : m;
    };
    const ridge=(d,m,l)=>(u,y,q)=>{
      const h=abs(off(u-shift,72)), t=g(q.x*7,12*q.y,7*q.z,2);
      const b=y+0.72*h-45+5*t;
      if(y<-20) return d;
      if(y<19) return l;
      if(b<0) return b>-4 ? mix(l,m,0.48) : m;
      return mix(l,m,0.23+0.32*t);
    };
    return set(scene(plain(tel,lat),1,scrub),scene(plain(s,lat),0.925,road,0.98),
      scene(globe(lat),0.854,ridge));
  }
};

// 学片头的硬纸剪影。跑的人、白光、压下来的黑边分开，腿跨过的台阶每一步都不一样。
const bass = {
  id:'dyescape',name:'飞奔剪影',lat:45,...rig,
  hues:[stock([45,44,43],[14,15,15],[151,146,137],[250,246,229]),
    stock([37,37,39],[13,15,21],[136,144,150],[242,245,241])],
  make(r,lat) {
    const man=new Sheet(), stairs=new Sheet(), light=new Sheet(), dir=r.pick(sides), sweep=r.num(0.21,0.65);
    const run=r.num(0.91,1.08), slide=r.num(4,17);
    for(let i=0;i<4;i++) {
      const lean=i%2?0.14:-0.035, x=i*90;
      const p=(...pts)=>face(man,pts.map(([u,v])=>[x+(u+lean*v)*dir*run,v*run]));
      p([1,15],[2,25],[12,28],[13,18],[8,15]);
      p([-5,15],[1,15],[8,15],[6,6],[0,-5],[-6,-5],[-13,-5],[-8,7]);
      p([-5,15],[-8,7],[-14,7],[-23,-4],[-28,-1],[-17,14]);
      p([8,15],[17,5],[25,13],[29,9],[17,-2],[6,6]);
      p([-13,-5],[-6,-5],[-17,-20],[-34,-15],[-35,-7],[-29,-8],[-19,-12]);
      p([-6,-5],[0,-5],[10,-8],[18,-22],[25,-25],[14,-27],[7,-13],[-6,-11]);
    }
    const n=r.pick([4,5,6]), dx=360/n, drift=r.num(-11,11);
    for(let i=0;i<n;i++) {
      const a=i*dx+drift;
      strip(light,a,[-43,-21,0,21,43].map(y=>[y,-22-y*sweep*dir,19-y*sweep*dir]),2);
    }
    for(const v of sides) for(let i=0;i<4;i++) {
      const a=i*90+v*dir*slide;
      for(let j=0;j<5;j++) {
        const x=a+18*j*dir*v;
        for(let k=j;k<5;k++) rect(stairs,x,x+18*dir*v,(-23-4.4*k)*v,(-27.4-4.4*k)*v);
      }
    }
    const key=(d,m,l)=>(u,y)=>abs(off(u-drift+y*sweep*dir,dx))>18 ? mix(l,m,0.36):l;
    const wall=(d,m,l)=>(u,y)=>off(u-y*0.19,60)<18 ? m : mix(d,m,0.54);
    return set(scene(plain(stairs,lat),1,(d,m)=>(u,y)=> abs(y)>41 && off(u,90)<slide ? mix(m,d,0.62):d),
      scene(plain(man,lat),0.923,d=>()=>d),scene(plain(light,lat),0.847,key,0.98),scene(globe(lat),0.763,wall));
  }
};

export default [premiere,drive,mic,wings,oz,house,beast,coach,bass];
