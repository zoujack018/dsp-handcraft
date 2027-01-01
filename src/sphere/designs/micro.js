// 从显微镜的圆视野往里看。里外各能单独转，细纹跟着轮廓走。
import { add, at, chain, cross, lift, mul, RAD, spin } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, min, max, sin, cos, atan2, hypot, sqrt, floor, round, PI } = Math;
const TAU = 2*PI, W = [255,255,255], pair = [-1,1];
const mod = (a,b=1) => a-floor(a/b)*b, off = (a,b=360) => a-round(a/b)*b;
const hues = (line,...tones) => ({line,tones}), line = 'line', rig = { bare:true, tight:1.09 };
const face = at(0,FRONT), facing = lift(face), roll = a => spin(face,a), pitch = a => spin(at(0,FRONT-90),a);
const done = (...layers) => layers.every(l => l.sheet) ? layers : null;
// 让浅色配色也能画暗视野。只调整预设的明暗，自己点的色原样上。
function inks(p) {
  const base = byLight(baseOf(p));
  return byLight(p).map((c,i) => {
    if (p.real || chosen(p,c)) return c;
    const l = light(base[i]), a = [0,103,211][i], b = [49,159,255][i];
    return l<a ? mix(c,W,(a-l)/(255-l)) : l>b ? shade(c,b/l) : c;
  });
}
const dye = p => {
  const [a,b,c] = inks(p), all = [a,b,c,mix(a,b,0.48),mix(b,c,0.55),mix(a,c,0.26)];
  return i => [...(i === line ? p.line : all[i]).map(round),255];
};
const panel = (s,pts,color=0) => s.face(pts.map(([x,y]) => at(y,x)),{color,line,euler:true});
const wire = (s,pts,color=line) => {
  const ids = pts.map(([x,y]) => s.node(at(y,x)));
  ids.slice(1).forEach((j,i) => s.line(ids[i],j,{color,euler:true}));
};
// 把小圆盘贴在球面，半径用度数。
function disc(s,y,x,radius,n,color=0) {
  const c = at(y,x), u = at(0,x+90), v = cross(u,c);
  s.face(range(n,i => {
    const a = TAU*i/n, d = radius*RAD;
    return add(mul(c,cos(d)),mul(add(mul(u,cos(a)),mul(v,sin(a))),sin(d)));
  }),{line,color});
}

// 胡克把一小块霉画得像树林。细的一枝用一根框，粗的留纸白。
const mould = {
  id:'mimould', name:'霉菌森林', lat:60, ...rig,
  hues:[hues([66,44,29],[49,35,26],[167,119,62],[255,237,189]),hues([40,42,41],[30,32,33],[135,138,121],[250,244,220])],
  make(r,lat) {
    const tilt=roll(r.num(-5,5)), n=r.pick([8,9,10]);
    const forest = (j,m) => {
      const s=new Sheet(), start=FRONT+j*21, w=360/m, low=-36+j*6, caps=[];
      for (let i=0;i<m;i++) {
        const x=start+i*w, h=i%2?r.num(2,14):r.num(23,37)-j*12, a=j?r.num(6,8):r.num(9.4,11.6);
        const bend=r.num(-6,6), dx=t=>x+bend*sin(4*t), tip=dx(1);
        const path=range(5,k=>[dx(k/4),low+(h-a-low)*k/4]);
        if (j) wire(s,path,0);
        else for (let k=0;k<4;k++) {
          const [u,b]=path[k], [v,t]=path[k+1];
          panel(s,[[u-2.6,b],[u+2.6,b],[v+2.6,t],[v-2.6,t]],2);
        }
        const base=j ? [[tip,h-a]] : [[tip-2.6,h-a],[tip+2.6,h-a]];
        const cap=range(7,k=>{const t=(k+1)*PI/4; return [tip+a*sin(t)/cos(h*RAD),h-a*cos(t)];});
        panel(s,[...base,...cap],j?3:1);
        caps.push(local(h,tip,a+2));
        const l=x+w/2, z=low+r.num(13,22);
        wire(s,[[l,low],[l-3,z-6],[l,z]],0);
        panel(s,[[l,z],[l+4,z+3.7],[l+2.2,z+8],[l-2.2,z+8],[l-4,z+3.7]],j?1:0);
      }
      const draw = p => {
        const [a,b,c]=inks(p);
        return q => {
          for (const to of caps) {
            const xy=to(q); if (!xy) continue;
            const [x,y]=xy, h=x-y;
            if (hypot(x+3,y-3)<2.6) return glow(c);
            return h>6 ? mix(a,b,0.42) : h>3 || mod(x+0.09*y*y,3.9)<1.12 ? a : h<-2 ? c : b;
          }
          return mod(q.lon*2+q.lat,9)<1.8 ? b : c;
        };
      };
      const sheet=plain(s,lat);
      return j ? {sheet,ratio:0.75,rot:tilt,colors:dye} : easel(sheet,draw,{rot:tilt,rim:p=>mix(inks(p)[0],inks(p)[1],0.33)});
    };
    const bank=new Sheet();
    range(24,i=>panel(bank,[[15*i,-56],[15*i+15,-56],[15*i+15,-29],[15*i,-29]]));
    const grain=noise(r);
    const soil=p=>{const [a,b,c]=inks(p); return q=>{
      const d=q.lat+5*grain(9*q.x,1,9*q.z);
      return d<-51 ? a : mod(q.lon+q.lat*0.77,5)<1.5 ? a : d<-44 ? b : c;
    };};
    return done(forest(0,n),forest(1,n+2),easel(plain(bank,lat),soil,{ratio:0.94,rot:tilt,dim:0.55}));
  },
};

// 显微展片的三种材料。舟形硅藻刻横纹，蝶鳞有缺口，骨针从两圈之间穿出来。
const diatoms = {
  id:'midiatom',name:'硅藻花盘',lat:75,...rig,
  make(r,lat) {
    const n=r.pick([8,9,10,12]), w=360/n, m=r.pick([12,14,16]);
    r.next(); r.next(); // 空掷两次，后面的随机不变
    const boats=new Sheet(), scales=new Sheet();
    // 侧面也有一列圆藻，趁两片骨针之间的空隙露出来。
    range(n,i=>disc(boats,0,(i+0.5)*w,10.3,12));
    for (const v of pair) {
      range(n,i=>{
        const x=i*w, rows=[[19,0],[35,0.21],[50,0.28],[63,0.235],[75,0]];
        rows.slice(1).forEach(([y,b],k)=>{
          const [t,a]=rows[k];
          panel(boats,[[x-w*a,v*t],[x+w*a,v*t],[x+w*b,v*y],[x-w*b,v*y]]);
        });
        wire(boats,[[x+w/2,v*30],[x+w/2,v*53],[x+w/2,v*68]],2);
        panel(boats,[[x+w/2,v*30],[x+w*0.62,v*24],[x+w/2,v*15],[x+w*0.38,v*24]],1);
      });
      range(m,i=>{
        const d=360/m, x=i*d;
        panel(scales,[[x-d*0.38,v*8],[x,v*15],[x+d*0.38,v*8],[x+d*0.38,v*32],[x,v*43],[x-d*0.38,v*32]],i%2?3:1);
        if (i<12) disc(scales,v*58,i*30,5.6,6,4);
      });
    }
    const draw=p=>{
      const [a,b,c]=inks(p);
      return q=>{
        const x=abs(off(q.lon,w))*cos(q.lat*RAD), y=abs(q.lat), d=hypot(x,(y-48)*0.7);
        if (y<12) {
          const u=off(q.lon-w/2,w), radius=hypot(u,q.lat);
          if (radius<2.4 || abs(radius-8)<0.91) return c;
          return radius<7 && cos(9*atan2(q.lat,u))>0 ? b : a;
        }
        if (d<2.6) return glow(c);
        if (d<5) return a;
        if (x<1.2) return c;
        if (x<2.2) return a;
        return mod(y+0.065*x*x,5)<2.3 ? mix(b,c,0.54) : mix(a,b,0.24);
      };
    };
    const edge=p=>shade(inks(p)[0],0.66);
    const disk=p=>{
      const [a,b,c]=inks(p);
      return q=>{
        const y=90-abs(q.lat), t=q.lon*RAD;
        if (y<5 || abs(y-21)<1.4) return c;
        if (y<18) return cos(t*8)>-0.25 ? b : a;
        if (abs(y-29)<4 && cos(12*t)>0.03) return c;
        if (y<40) return a;
        return sin(2*y*RAD)**2*cos(24*t)>0.69 ? b : shade(a,0.4);
      };
    };
    return done(easel(plain(boats,lat),draw,{rot:facing,rim:edge}),
      {sheet:plain(scales,lat),ratio:0.85,rot:chain(facing,spin([1,0,0],180)),colors:dye},
      easel(globe(lat),disk,{rot:facing,ratio:0.7,rim:edge}));
  },
};

// 同一个种子换色时，矿纹和裂隙都还在原处。每格只求一次形状。
function fixed(sample, palette) {
  const map=[];
  return p=>{
    const paint=palette(p);
    return q=>paint(map[q.i] ??= sample(q),q);
  };
}
const ball = (lat,draw) => done(easel(globe(lat),draw,{along:true,dim:0.93}));

// 孔雀石的层纹先各长各的，长到一起就共用一道边。取各个圆丘到这里最短的距离。
const malachite = {
  id:'mimalachite',name:'孔雀石',lat:30,bare:true,
  hues:[hues([19,83,57],[4,42,37],[15,147,98],[165,237,179]),hues([18,58,49],[3,33,30],[21,119,86],[144,251,206])],
  make(r,lat) {
    const n=noise(r), centres=[[r.num(4,20),FRONT+r.pick(pair)*r.num(12,27),r.num(4,11)]];
    const m=r.int(6,9);
    for (let i=0;i<m;i++) {
      const x=FRONT+i*360/m+r.num(19,31), y=r.num(-49,53);
      centres.push([y,x,r.num(-9,6)],[y+r.num(-17,22),x+15,r.num(-12,3)]);
    }
    for (const v of pair) centres.push([v*r.num(52,69),FRONT+r.num(-35,33),r.num(-6,6)]);
    centres.push([centres[0][0]+14,centres[0][1]+16,centres[0][2]-3]);
    const sites=centres.map(([y,x,k])=>[...at(y,x),k]), period=r.num(28,35);
    const sample=({x,y,z})=>{
      const u=x+0.113*n(x*2.5,y*2.5,z*2.5), v=y+0.118*n(3+x*3.2,y*3,z*3), w=z+0.071*n(5+x*3,y*3,z*3);
      let d=90;
      for (const [a,b,c,t] of sites) d=min(d,sqrt((u-a)**2+(v-b)**2+(w-c)**2)/RAD-t);
      const fine=n(x*24,y*24,z*24), h=d+0.42*n(x*8,y*8,z*8);
      return [h,mod(h/period),fine,n(4*x,4*y,4*z)];
    };
    const draw=fixed(sample,p=>{
      const [a,b,c]=inks(p), dark=shade(a,0.52), leaf=mix(b,c,0.4);
      const layers=[dark,a,b,b,a,dark,leaf,c,b,b,a,leaf,leaf,dark,dark,a,b,a,a,dark];
      return ([d,t,f,h])=>{
        const base=d<-1 ? ramp([dark,a,b],(d+6)/5) : ramp(layers,t);
        return shade(base,1.02+0.10*f+0.22*h);
      };
    });
    return ball(lat,draw);
  },
};

// 正交偏光下亮起的橄榄石。长石像一把把细梳子斜穿过去，大片彩晶里留几条断续的裂隙。
const olivine = {
  id:'miolivine',name:'偏光薄片',lat:30,bare:true,
  hues:[hues([25,22,32],[16,15,28],[10,170,189],[255,224,89]),hues([24,16,39],[18,12,31],[226,62,107],[128,240,249])],
  make(r,lat) {
    const n=noise(r), angle=r.pick(pair)*r.num(0.32,1.04), list=[];
    function grain(y,x,h,w,t,kind) {
      const c=cos(t), s=sin(t), to=local(y,x,hypot(h,w)+3), freq=r.num(3.6,6.8);
      const slope=r.num(-0.44,0.44), cut=r.num(0.21,0.51), k=r.num(-h,h);
      list.push(q=>{
        const pt=to(q); if (!pt) return;
        const [i,j]=pt, u=i*c+j*s, v=j*c-i*s;
        const edge=max(abs(u)-h,abs(v)-w,(abs(u)+abs(v+0.16*u)-(h+w)+min(h,w)*(kind===1?0.14:cut))*0.71);
        if (edge>1.3) return;
        const ridge=u+v*slope+k, t=mod(v/freq);
        if (edge>0) return [0,1];
        if (kind===1) return [t<0.45?2:8,0.96+0.12*sin(k)-0.2*abs(u/h)];
        const f=abs(off(ridge+1.8*sin(v*0.35)+0.77*sin(v*1.6),h*0.72+4));
        return [kind,(f<0.73?0.32:1)*(edge>-1.7?0.71:1.07)+0.09*sin(u*0.39)+0.08*cos(v*0.84)];
      });
    }
    grain(10,FRONT+3,25,15,angle,r.pick([3,4,5]));
    grain(18,FRONT-33,24,6,angle+1.42,1);
    grain(-13,FRONT+18,32,7,angle-0.4,1);
    range(107,i=>{
      const y=Math.asin((2*i+1)/107-1)/RAD, l=i*137.51;
      if (i%2) grain(y,l,r.num(12,29),r.num(2,6),angle+r.num(-1.6,1.6),1);
      else grain(y,l,r.num(11,19),r.num(7,13),r.num(-2,2),r.pick([3,4,5,6,7,9]));
    });
    const sample=q=>{
      for (const f of list) { const g=f(q); if (g) return g; }
      const t=n(16*q.x,10*q.y,17*q.z), b=n(10*q.x,19*q.y,10*q.z);
      return t<0.24 ? [0,1.2+1.4*abs(b)] : [b>0?8:2,0.54+t*0.18];
    };
    return ball(lat,fixed(sample,p=>{
      const [a,b,c]=inks(p), gray=mix(a,c,0.32);
      const extra=p.real?[[249,64,103],[62,85,250],[94,232,168],[243,129,35]]:[mix(b,c,0.45),mix(a,b,0.68),mix(a,c,0.76),shade(b,0.72)];
      const all=[a,a,p.real?[228,226,231]:mix(c,W,0.25),b,c,...extra.slice(0,3),p.real?[76,71,89]:gray,extra[3]];
      return ([i,v])=>shade(all[i],v);
    }));
  },
};

// 铋的边先长出来，中间落了下去。每层四段折尺，边缘的氧化色从冷到暖走一遍。
// 一圈四块，前后左右各正对一块，绕到哪面都看得进坑底。
const bismuth = {
  id:'mibismuth',name:'彩虹铋晶',lat:45,...rig,
  hues:[hues([30,25,53],[33,36,85],[18,183,201],[251,212,94]),hues([29,22,45],[43,18,71],[200,53,134],[126,235,235])],
  make(r,lat) {
    const rot=chain(roll(r.pick(pair)*r.num(15,37)),pitch(r.num(-4,4)));
    r.next(); // 空掷一次，后面的随机不变
    const n=4, t=r.num(0.09,0.43), start=FRONT+r.num(-13,9), shift=r.pick(pair);
    return done(...range(5,j=>{
      const s=new Sheet(), w=41-j*6.7, u=w-5.6, ratio=1-0.102*j;
      range(n,k=>{
        const x=start+k*360/n+shift*j*1.6, y=(k%2?-1:1)*j*1.2;
        const side=(i,v,h)=>[x+[v,h,-v,-h][i],y+[h,-v,-h,v][i]];
        for (let i=0;i<4;i++) {
          const count=2*max(1,Math.ceil(w/22)), p=(a,b)=>side(i,a*(2*b/count-1),a);
          for (let m=0;m<count;m++) {
            if (k>0 && i===(k+j)%4 && m===0 && j<2) continue;
            panel(s,[p(w,m),p(w,m+1),p(u,m+1),p(u,m)],4*k+i);
            const d=u-5.5;
            if (j<4) panel(s,[p(u,m),p(u,m+1),p(d,m+1),p(d,m)],16+4*k+i);
          }
        }
      });
      const colors=p=>{
        const [a,b,c]=inks(p), spec=p.real?[a,[73,81,233],b,[45,220,150],c,[242,107,41],[221,57,152],[119,54,192],a]:[a,b,c,b,a];
        return i=>{
          if (i===line) return [...p.line,255];
          const e=i%4, h=ramp(spec,mod(t+j*0.141+(i%16)*0.044+(i>=16?0.054:0)));
          return [...shade(h,(i>=16?[0.55,0.96,0.72,0.46]:[1.19,0.71,1.24,1.13])[e]).map(v=>min(255,round(v))),255];
        };
      };
      return {sheet:plain(s,lat),ratio,rot,colors};
    }));
  },
};

// 铜版画的腿要弯得够狠，最粗的一节压住腹甲。远侧的腿先印一遍淡墨。
function fleaPlate(kick) {
  const strokes=[], pen=(tone,wide,...p)=>strokes.push({tone,wide,p});
  const stroke=(w,...p)=>pen(0,w,...p);
  const shell=(tone,...p)=>{ pen(tone,0,...p); stroke(1.65,...p,p[0]); };
  function leg(start,elbow,knee,ankle,toe,w,far) {
    const p=[start,elbow,knee,ankle,toe];
    for (let j=0;j<4;j++) {
      const a=p[j], b=p[j+1], h=w*[1,0.58,0.35,0.2][j];
      pen(far?3:0,h+1.7,a,b);
      if (h>2.2) pen(far?2:1,h-1.1,a,b);
    }
    if (!far) {
      pen(2,1.85,start,[elbow[0]-1,elbow[1]]);
      for (let i=1;i<4;i++) {
        const x=elbow[0]+(knee[0]-elbow[0])*i/4,y=elbow[1]+(knee[1]-elbow[1])*i/4;
        stroke(1.33,[x,y],[x+4,y+2]);
      }
      stroke(1.6,toe,[toe[0]+1,toe[1]+3]);
    }
  }
  leg([-17,1],[-15,-16],[-27,-25],[-24,-30],[-30,-32],4,true);
  leg([9,1],[30,-4],[33+kick,-17],[48,-21],[51,-19],7,true);
  shell(1,[-20,0],[-24,13],[-8,22],[13,26],[29,22],[37,14],[37,6],[28,-5],[10,-9],[-6,-7]);
  // 一片压一片，只露出一弯亮边和黑色刚毛。
  for (let i=5;i>=0;i--) {
    const x=-14+7.4*i, y=25-0.021*(x-9)**2, b=-8+0.011*(x-6)**2;
    shell(i%2?1:4,[x-3,y-1],[x+5,y],[x+11,10],[x+8,b+1],[x+1,b],[x+3,8]);
    pen(2,2.4,[x+1,y-2],[x+5,y-5],[x+7,10]);
    stroke(1.25,[x+4,6],[x+6,b+2]);
    stroke(1.6,[x+4,y-1],[x+11,y+3]);
    stroke(1.4,[x+8,6],[x+15,7]);
  }
  shell(4,[-31,-3],[-35,5],[-31,13],[-24,16],[-18,14],[-13,3],[-20,-4]);
  stroke(7.5,[-27,8],[-26,8]); pen(2,2.6,[-28,9],[-27.8,9]);
  stroke(1.8,[-31,0],[-39,-7],[-43,-7]); stroke(2.2,[-29,-1],[-35,-11]);
  stroke(1.8,[-23,12],[-22,6],[-18,5]); stroke(1.4,[-23,14],[-29,20]);
  leg([-22,-1],[-18,-12],[-36,-17],[-43,-26],[-51,-25],5);
  leg([-9,-1],[0,-15],[-10,-24],[-8,-36],[-18,-37],6);
  leg([4,-3],[28,9+kick],[8,-22],[30+kick,-33],[45+kick,-33],8.2);
  return sketch(strokes);
}
const flea = {
  id:'miflea',name:'大跳蚤',lat:60,bare:true,
  hues:[hues([77,52,32],[40,25,17],[177,124,66],[252,237,195]),hues([39,36,36],[28,27,30],[142,124,106],[251,243,222])],
  make(r,lat) {
    const n=noise(r), flipped=r.pick(pair);
    const plates=range(3,i=>{
      const turn=r.num(-0.3,0.22), size=r.num(0.96,1.04);
      return {to:local(r.num(3,7),FRONT+120*i,64),draw:fleaPlate(r.num(-5,3)),cs:cos(turn)/size,sn:sin(turn)/size};
    });
    const draw=p=>{
      const [a,b,c]=inks(p), colors=[a,b,c,mix(a,b,0.66),mix(b,c,0.54)];
      return q=>{
        let paper=shade(c,0.98+0.073*n(q.x*18,q.y*24,q.z*18));
        for (const {to,draw,cs,sn} of plates) {
          const xy=to(q); if (!xy) continue;
          const [u,v]=xy,x=(u*cs+v*sn)*flipped,y=v*cs-u*sn;
          paper=draw(x,y,paper,colors);
        }
        const h=abs(q.lat), l=off(q.lon-FRONT,120);
        if (abs(l)>57.5 && (h<1.7 || abs(h-24)<1.6)) return b;
        if (abs(l)>59 && h<22 && abs(off(h,6))<1.7) return mix(b,c,0.46);
        if (h>56 && h<60 && abs(off(l,6))<1) return b;
        if (abs(h-54)<0.92 || abs(h-62)<0.99) return b;
        return h>63 ? mix(c,b,0.31) : paper;
      };
    };
    return ball(lat,draw);
  },
};

// 气泡室的底片。两条迹线从同一点出发，越走越紧。先按经纬度把线段分箱，换色不用重描。
const bubble = {
  id:'mibubble',name:'气泡室',lat:45,bare:true,
  hues:[hues([32,55,69],[5,15,28],[74,192,212],[233,253,255]),hues([42,34,34],[17,14,20],[221,145,79],[255,244,207])],
  make(r,lat) {
    const boxes=range(36*18,()=>[]), index=(x,y)=>mod(floor(x/10),36)+36*floor((y+90)/10);
    const trace=(curve,steps,size,tone)=>{
      let [x,y]=curve(0);
      for (let j=1;j<=steps;j++) {
        const [u,v]=curve(j/steps), dx=u-x, dy=v-y, len=dx*dx+dy*dy || 1;
        const seg={x,y,dx,dy,len,size,tone};
        for (let i=floor((min(x,u)-6)/10);i<=floor((max(x,u)+6)/10);i++)
          for (let k=floor((min(y,v)-6)/10);k<=floor((max(y,v)+6)/10);k++) boxes[index(i*10,k*10)]?.push(seg);
        x=u; y=v;
      }
    };
    const burst=(x,y,t,radius,small)=>{
      for (const sign of pair) {
        const a=radius*(sign===1?1:r.num(0.54,0.77)), length=small?r.num(6,8):r.num(11.1,14.7);
        trace(f=>{
          const q=f*length, d=a*(1-0.95*f), u=d*sin(q), v=sign*(a-d*cos(q));
          return [x+u*cos(t)-v*sin(t),y+v*cos(t)+u*sin(t)];
        },68,small?0.65:0.88,sign>0?2:1);
      }
    };
    const theta=r.pick(pair)*r.num(0.56,1.05), start=FRONT+r.num(-12,8), level=-4;
    burst(start,level,theta,r.num(21,26),false);
    for (let i=0;i<4;i++) {
      const angle=theta+r.num(-0.28,0.21), bend=r.num(-33,26);
      trace(t=>[start-89*t*cos(angle),level-62*t*sin(angle)+bend*t*t],26,i===0?0.78:0.6,i===0?2:1);
    }
    for (let k=1;k<=3;k++) burst(start+90*k+r.num(-13,9),r.num(-7,8),r.num(-2,2),r.num(14,22),false);
    for (let k=0;k<4;k++) burst(start+90*k+45,r.pick(pair)*r.num(12,27),r.num(-2,2),r.num(7,11),true);
    range(8,i=>{
      const b=r.num(-45,45), h=r.num(9,26), a=r.num(0,TAU);
      trace(t=>[360*t,b+h*sin(t*TAU+a)],80,i<1?0.65:0.44,i<1?2:0);
    });
    const sample=q=>{
      let best=0,ink=0;
      for (const s of boxes[index(q.lon,q.lat)]) {
        const x=off(q.lon-s.x),y=q.lat-s.y,t=max(0,min(1,(s.dx*x+s.dy*y)/s.len));
        const d=sqrt((x-t*s.dx)**2+(y-t*s.dy)**2);
        const v=(s.tone?1:0.53)*(cover(d-s.size,1.65)+0.23*cover(d-2.2*s.size,3));
        if (v>best) {best=v;ink=s.tone;}
      }
      const mark=hypot(off(q.lon-4,30),off(q.lat-7,24));
      return [best,ink,mark];
    };
    return ball(lat,fixed(sample,p=>{
      const [a,b,c]=inks(p);
      return ([v,i,d])=>{
        if (v>1.08 && i===2) return glow(c);
        if (d<1.05 && v<0.3) return mix(a,c,0.42);
        return mix(a,i===2?c:b,v);
      };
    }));
  },
};

// 磁铁横放。铁屑顺着磁力线排开，越近两极越密，中间留空看磁铁。
const filings = {
  id:'mifield',name:'铁屑磁场',lat:75,...rig,
  make(r,lat) {
    const rot=chain(roll(r.pick(pair)*r.num(8,26)),lift(at(0,FRONT+90))), n=r.pick([8,9,10]);
    const paths=range(3,j=>{
      const s=new Sheet(), m=n+2*j;
      for (let i=0;i<m;i++) {
        const x=(i+r.num(-0.09,0.09))*360/m, tone=i%2?3:0;
        const y=r.num(54,62)+4*j, bend=r.num(-5,5);
        const P=t=>[x+bend*t*t,y*t];
        const steps=range(11,k=>P(k/5-1));
        for (let k=0;k<10;k++) {
          const [a,b]=steps[k], [c,d]=steps[k+1];
          if (k===0 || k===9 || (k+j+i)%5===1) {
            const w=2.24/cos((b+d)*RAD/2), x0=(a+c)/2, y0=(b+d)/2;
            panel(s,[[a,b],[x0-w,y0],[c,d],[x0+w,y0]],k===0?1:k===9?2:tone);
          } else if (r.odds(0.88)) wire(s,[[a,b],[c,d]],tone);
        }
      }
      return {sheet:plain(s,lat),ratio:1-j*0.12,rot,colors:dye};
    });
    const magnet=range(5,j=>{
      const s=new Sheet(), ratio=0.265+j*0.075, low=[0,0.16,0.28,0.376,0.464][j], high=[0.16,0.28,0.376,0.464,0.526][j];
      const a=Math.asin(low/ratio)/RAD,b=Math.asin(high/ratio)/RAD;
      for (const v of pair) {
        const rows=j?[a,b]:[a,b/2,b];
        rows.slice(1).forEach((t,k)=>range(12,i=>panel(s,[[30*i,v*rows[k]],[30*i+30,v*rows[k]],[30*i+30,v*t],[30*i,v*t]],j===2?2:v<0?1:0)));
        if (j===4) s.face(range(12,i=>at(v*b,30*i)),{color:2,line,euler:true});
      }
      return {sheet:plain(s,lat),ratio,rot,colors:dye};
    });
    return done(...paths,...magnet);
  },
};

export default [mould, diatoms, malachite, olivine, bismuth, flea, bubble, filings];
