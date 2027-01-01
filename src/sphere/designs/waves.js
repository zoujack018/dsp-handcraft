// 物理。把只停一瞬的形状拆开，让转速差画出下一瞬。
import { RAD, at, lift } from '../vec.js';
import { byLight, baseOf, light, chosen } from '../colors.js';
import { range, plain } from '../kit.js';
import { Sheet } from '../sheet.js';
import { mix, shade, glow, paint, noise } from '../paint.js';
import { FRONT } from './bands.js';

const { sin, cos, exp, hypot, abs, min, max, PI, atan2, round } = Math;
const pair = [-1, 1], white = [255,255,255], front = lift(at(0, FRONT)), side = lift(at(0, FRONT+90));
const wrap = (x,w=360) => x-w*round(x/w), bell = x => exp(-x*x);
const rig = { bare:true, tight:1.085 };
const hues = (line,...tones) => ({ line, tones });
// 三色全亮的主题也得留出背光面。玩家亲手挑的就照原色画。
function ink(p) {
  const [a,b,c] = byLight(p), [d,m,l] = byLight(baseOf(p)).map(light);
  const tint = (x,k,v) => p.real || chosen(p,x) ? x : v<k ? shade(x,v/k) : mix(x,white,(v-k)/(255-k||1));
  return [tint(a,d,min(d,49)), tint(b,m,min(158,max(103,m))), tint(c,l,max(213,l))];
}
function colors(p) {
  const [a,b,c] = ink(p), t = [a,b,c,mix(a,b,.48),mix(b,c,.5),shade(a,.48),mix(c,white,.72)];
  return i => [...(i==='line' ? p.line : t[i]).map(round),255];
}
const part = (sheet,ratio,rot,draw) => ({ sheet,ratio,colors,...(rot && {rot}),
  ...(draw && { cells:p=>paint(draw(p)), proto:{shell:6} }) });
const stack = (lat,...layers) => {
  for (const l of layers) if (!(l.sheet = plain(l.sheet,lat))) return null;
  return layers;
};
const face = (s,pts,color,line='line') => s.face(pts.map(([x,y])=>at(y,x)), {color,line,euler:true});
function rows(s,n,yy,tone,x=FRONT) {
  for (let i=0;i<n;i++) for (let k=1;k<yy.length;k++) {
    const a=x+i*360/n, b=a+360/n, u=yy[k-1], v=yy[k];
    const t=typeof tone==='function' ? tone(i,k-1) : tone[k-1];
    if (t!=null) face(s,[[a,u],[b,u],[b,v],[a,v]],t);
  }
  return s;
}
function cap(s,n,y,color,start=FRONT) {
  s.face(range(n,i=>at(y,start+i*360/n)), {euler:true,color,line:'line'});
  return s;
}

// 十八块磁体的外弧。退回去的肩、伸出来的线圈头和缝里的热流各占一层。
const tokamak = {
  id:'wltokamak', name:'托卡马克', lat:75, ...rig,
  hues:[hues([22,35,48],[20,41,63],[192,103,43],[192,226,235])],
  make(r,lat) {
    const coils=new Sheet(), wall=new Sheet(), pipe=new Sheet(), axis=new Sheet();
    const h=r.pick([14,17,20,21]), n=r.pick([2,3,6]), twist=r.pick(pair);
    const slits=r.pick([2,3,4]), top=r.num(28,36), ys=[-top-6,-top,-h,-h+5,0,h-5,h,top,top+6];
    for (let i=0;i<18;i++) {
      const a=FRONT+10+i*20;
      ys.slice(1).forEach((y,j)=>{
        const width=z=>abs(z)>=top ? 7 : abs(z)>=h-5 ? 5 : i%n===0 ? 5.4 : 3;
        const edge=(z,k)=>[a+k*width(z),z], u=ys[j];
        face(coils,[edge(u,-1),edge(u,1),edge(y,1),edge(y,-1)],[0,1,2,i%n?1:2,i%n?1:2,2,1,0][j]);
      });
    }
    for (const v of pair) {
      rows(wall,18,[h+2,28,34,40,46,52].map(y=>v*y),(i,j)=>[0,i%n?0:2,2,0,1][j],FRONT-10);
      rows(axis,12,[46,55,60,65,70,75].map(y=>v*y),(i,j)=>[3,0,2,0,i%n?1:2][j]);
      cap(axis,12,75*v,1);
    }
    rows(pipe,16,[-h-6,0,h+6],[0,0]);
    const plasma=p=>{
      const [a,b,c]=ink(p), hot=p.real ? [16,188,248] : b;
      return ({lon,lat:y})=>{
        if (abs(y)>h+8) return null;
        const t=(lon-FRONT)*n*RAD, u=y/h+.53*sin(t)*twist;
        const f=.75*bell(u*2.6)+.45*bell((u-.28*sin(t*2))*9)+.6*bell((u+.54*cos(t))*7);
        return f>.71 ? glow(mix(hot,c,f-.5)) : mix(a,hot,f);
      };
    };
    // 每束铜排一边磨亮，另一边留出细缝。
    const copper=p=>{
      const [a,b,c]=ink(p);
      return ({lon,lat:y})=>{
        const u=wrap(lon-FRONT-10,20), v=abs(y), i=round((lon-FRONT-10)/20);
        if (v>top+8 || abs(u)>8) return null;
        if (v>top) return mix(a,c,.4*bell((v-top-4)/1.1));
        if (abs(v-h+2.5)<2.7) return (i%3===0 && abs(u)<2.2) ? a : c;
        const col=i%n===0 && v<h ? c : b;
        return mix(shade(col,.62+.32*cos(u*.52)+.13*cos(y*slits*.6)),c,.7*bell((u+2)/.96));
      };
    };
    return stack(lat,part(axis,.917),part(pipe,.746,null,plasma),part(wall,.83),part(coils,1,null,copper));
  }
};

// 显微镜下的雪晶。主枝每隔六十度长一根，两边再各长一排小枝。背面也长一朵。
function crystal(start,type,long) {
  const s=new Sheet();
  for (const v of pair) for (let i=0;i<6;i++) {
    const a=start+60*i, p=(x,y)=>at(v*(90-hypot(x,y)),a+atan2(x,y)/RAD);
    const H=type===0 ? 4.3 : 3.2, path=type===0 ? [15,26,36,51] : type===1 ? [15,24,30,39,45,53] : [15,22,29,36,43,50,57,63];
    for (let j=1;j<path.length;j++) {
      const y=path[j-1], z=path[j];
      s.face([p(-H,y),p(H,y),p(H,z),p(-H,z)],{color:type?2:1,line:'line'});
      if (j%2===0) for (const d of pair) {
        const l=long+(j===4 ? 1 : -2);
        s.face([p(d*H,y),p(d*(H+l+2),y+l+2),p(d*(H+l),z+l+1),p(d*H,z)],{color:type?2:4,line:'line'});
      }
    }
    const t=path.at(-1);
    s.face([p(-H,t),p(H,t),p(0,t+7)],{color:type?4:2,line:'line'});
  }
  return s;
}
const snow = {
  id:'wlcrystal', name:'六角冰晶', lat:75, ...rig,
  hues:[hues([51,80,105],[20,32,46],[112,150,174],[224,243,251])],
  make(r,lat) {
    const a=FRONT+r.num(-23,23), b=a+r.num(18,32), l=r.num(8,10), core=new Sheet();
    for (const v of pair) {
      rows(core,12,[0,22,42,54,69].map(y=>y*v),(i,j)=>[i%2?2:4,3,i%2?2:4,0][j],a);
      cap(core,12,v*69,2,a);
    }
    return stack(lat,part(core,.28,front),part(crystal(b,0,l),r.num(.51,.65),front),
      part(crystal(a+15,1,l),.738,side),part(crystal(a,r.pick([1,2]),l),1,front));
  }
};

// 水滴下半截鼓起来，越往上越收。上面的水和下面的水波都留在各自的高度。
const drop = {
  id:'wldrop', name:'水滴将落', lat:90, ...rig,
  make(r,lat) {
    const k=r.pick([2,3,4]), phase=r.num(0,1.2), ripple=r.num(1.1,5.3);
    const glass=(kind,shift)=>pal=>{
      const [a,b,c]=ink(pal);
      return ({lon,lat:y})=>{
        const t=k*RAD*(lon-FRONT)+phase+shift, x=wrap(t,2*PI), q=y+4*cos(2*t);
        const shine=bell((x-.45*sin(y*RAD*2))/.36)*bell((y-17)/28)+.9*bell((x+1.95)/.12)*bell((y+25)/17);
        let col=mix(a,b,.58+.34*sin(t+.05*y)+.14*cos(2*t-.07*y));
        col=mix(col,c,kind ? .4+.38*cos(2*t+.14*y) : .98*bell((q+44-6*cos(t))/8)+.67*bell((q-30)/20));
        if (kind===2 && y<0) return mix(col,c,.48+.45*sin(t*2+y*.35));
        return shine>.55 ? glow(mix(c,white,.82)) : mix(col,c,shine);
      };
    };
    const ball=rows(new Sheet(),12,[-75,-50,-25,0,28,56],[2,1,0,1,2]);
    cap(ball,12,-75,2);
    const parts=[part(ball,.548,null,glass(0,0))], stem=r.num(-1.8,1.8);
    for (const [i,[size,a,b]] of [[.618,51,67],[.69,64,77],[.782,76,83],[.89],[1]].entries()) {
      const s=new Sheet();
      if (a) rows(s,i===2?8:12,[a+(i===2?0:stem),b],[i===1?2:1]);
      if (i===2) cap(s,8,83,2);
      if (i>=2) {
        const t=-Math.asin(.689/size)/RAD;
        for (let j=0;j<24;j++) {
          const x=FRONT+j*15, z=x+15, u=t+ripple*sin(k*x*RAD+i), v=t+ripple*sin(k*z*RAD+i);
          face(s,[[x,u-3],[z,v-3],[z,v+3],[x,u+3]],2);
          // 高高低低的碎水珠和各自那道涟漪一起走。
          if (i===4 && j%4===1) {
            const cx=x+r.num(0,10), cy=u+r.num(16,29), h=r.num(5.1,6.3);
            face(s,range(6,k=>[cx+h*cos(k*PI/3),cy+h*sin(k*PI/3)]),2);
          }
        }
      }
      parts.push(part(s,size,null,glass(i<2?1:2,i*.7)));
    }
    return stack(lat,...parts);
  }
};

// 云下的闪电不随山头走。把一条亮缝折几次，给分叉留出整块暗天。
const thunder = {
  id:'wlbolt', name:'山间闪电', lat:75, ...rig,
  make(r,lat) {
    const sky=rows(new Sheet(),14,[-68,-45,-23,0,23,45,68],[0,0,0,0,0,0]);
    const bolts=new Sheet(), hills=new Sheet(), cloud=new Sheet(), n=r.pick([4,5]), d=360/n;
    const fuzz=noise(r), f=r.pick(pair), phase=r.num(-13,13);
    for (let i=0;i<n;i++) {
      const x=FRONT+i*d, k=i%2 ? -f : f, q=r.num(0,5);
      const path=[[5,47,6],[-9-q,21,5],[1,14,5],[-13,-4,5],[0,-12,4],[-14-q,-38,0]];
      const pt=(j,v)=>[x+k*(path[j][0]+v*path[j][2]),path[j][1]];
      const strip=(j,z)=>face(bolts,[pt(j,-1),pt(j,1),pt(z,1),pt(z,-1)],2,4);
      for (let j=0;j<5;j++) strip(j,j+1);
      const twig=(pts,c)=>face(bolts,pts.map(([u,y])=>[x+k*u,y]),c,4);
      twig([[11,26],[28,10],[21,10],[11,19]],4);
      twig([[28,10],[21,10],[32,-3]],2);
    }
    const peaks=(s,sign,m,base,bias)=>{
      const y=range(m,i=>sign*(base-r.num(5,i%3 ? 14 : 23)));
      const p=(i,a)=>[FRONT+i*360/m+bias,a===0 ? y[i%m] : sign*(base+5)];
      for (let i=0;i<m;i++) {
        face(s,[p(i,0),p(i+1,0),p(i+1,1)],sign>0?3:i%3 ? 5 : 3);
        face(s,[p(i,0),p(i,1),p(i+1,1)],0);
      }
      rows(s,m,[base+5,69].map(a=>sign*a),[0],FRONT+bias);
      cap(s,m,sign*69,5,FRONT+bias);
    };
    peaks(hills,-1,24,41,5); peaks(cloud,1,22,40,0);
    // 远雷短而细，走到近雷背后时只露出树杈。
    const storm=p=>{
      const [a,b,c]=ink(p);
      return ({x,y,z,lat:v})=>{
        const g=fuzz(5*x,10*y,5*z,3), u=bell((v+15+11*g)/20);
        const dx=wrap(atan2(z,x)/RAD-FRONT+phase+v*.29+sin(.36*v)*4+g*6,60);
        const fork=abs(dx+.58*abs(v-9)-2*cos(v*.53));
        const back=mix(mix(shade(a,.54),b,.13+.49*u+.23*g),c,.4*bell((v+26+9*g)/8));
        const e=max(bell(dx/1.65),.95*bell(fork/1.4)*bell(v/16));
        return mix(back,c,e+.17*bell(dx/8));
      };
    };
    return stack(lat,part(sky,.79,null,storm),part(bolts,.88),part(cloud,.94,null,p=>{
      const [a,b,c]=ink(p);
      return ({x,y,z,lat:v})=>{
        if (v<14) return null;
        const g=fuzz(x*7,y*12,z*7,3);
        return mix(mix(a,b,.22+.34*g),c,.62*bell((v-27+13*g)/4));
      };
    }),part(hills,1));
  }
};

// 鲁本斯管的孔排成整圈。火舌的高度听一支音，背后那圈听另一支。
const rubens = {
  id:'wlflames', name:'火焰驻波', lat:60, ...rig,
  hues:[hues([56,27,41],[32,30,65],[241,78,23],[255,221,98])],
  make(r,lat) {
    const waves=r.pick([4,6,7,8,9,10]), drift=r.num(-19,19);
    function flames(n,m,a,low,high) {
      const s=new Sheet(), d=360/n;
      for (let i=0;i<n;i++) {
        const x=FRONT+a+i*d, y=low+10+(high-low-10)*cos(m*i*PI/n)**2;
        const t=y-low, w=(d-4.6)/2;
        const pts=[[-w,low],[w,low],[0,y]];
        if (t>27) {
          const h=low+t*.47;
          face(s,[[x-w,low],[x+w,low],[x+w*.83,h],[x-w*.83,h]],2);
          face(s,[[x-w*.83,h],[x+w*.83,h],[x,y]],1);
        } else face(s,pts.map(([u,v])=>[x+u,v]),1);
      }
      return s;
    }
    const furnace=rows(new Sheet(),30,[-23,-17,-10,-4],[0,3,1],FRONT-6);
    const foot=rows(new Sheet(),16,[-49,-42,-35,-29,-23,-16],(i,j)=>[3,1,0,i%2?3:0,1][j]);
    const burn=(n,off,hot)=>p=>{
      const [a,b,c]=ink(p), blue=p.real ? [57,134,255] : mix(a,c,.63);
      return ({lon,lat:y})=>{
        if (y< -8) return null;
        const f=abs(wrap((lon-FRONT-off)*n))/180, h=y+4;
        if (!hot) return mix(a,blue,.33+.72*bell(f*2));
        const col=mix(b,c,1.2-.016*h-1.03*f);
        return h<5 ? blue : h<21 && f<.28 ? glow(mix(col,white,.46)) : col;
      };
    };
    return stack(lat,part(flames(26,waves-1,drift,-4,31),.68,null,burn(26,drift,false)),
      part(foot,.81),part(flames(30,waves,0,-4,r.num(38,51)),.91,null,burn(30,0,true)),part(furnace,1,null,p=>{
        const [a,b,c]=ink(p);
        return ({lon,lat:y})=>{
          if (y>0 || y< -25) return null;
          const x=wrap(lon-FRONT,12);
          return y> -10 ? (hypot(x,y+7)<2.45 ? glow(c) : a) : mix(a,b,.22+.78*bell((y+15)/2));
        };
      }));
  }
};

// 克鲁克斯的光辐射计。玻璃只画窗户映上去的几笔白光，给转子留空。
const meter = {
  id:'wlmill', name:'光辐射计', lat:75, ...rig,
  hues:[hues([78,56,41],[21,25,34],[202,130,40],[197,237,246])],
  make(r,lat) {
    const bulb=new Sheet(), vanes=new Sheet(), spindle=new Sheet(), base=new Sheet();
    const a=FRONT+r.num(25,78), h=r.num(16,23), w=r.num(18,23), corners=r.pick([0,7]);
    for (let i=0;i<4;i++) {
      const x=a+90*i;
      for (const k of pair) for (const v of pair) {
        face(vanes,[[x+k*7,0],[x+k*w,0],...(corners?[[x+k*w,v*(h-corners)],[x+k*(w-corners),v*h]]:[[x+k*w,v*h]]),[x,v*h],[x,v*7]],i%2?0:2,1);
        face(vanes,[[x,0],[x+k*7,0],[x,v*7]],1,1);
      }
      const r1=vanes.node(at(0,x+w)), r2=vanes.node(at(0,x+90-w));
      vanes.line(r1,r2,{color:1});
    }
    const m=r.pick([3,4]), start=FRONT+r.pick([30,60,90]);
    for (let i=0;i<m;i++) {
      const x=start+i*360/m, ys=[-54,-32,-9,14,34,54];
      for (let j=1;j<ys.length;j++) {
        const p=(k,v)=>[x+v*[0,5,4,4,6,0][k]+[0,5,7,7,5,0][k],ys[k]];
        face(bulb,[p(j-1,-1),p(j-1,1),p(j,1),p(j,-1)],j===3?6:2,2);
      }
    }
    for (const k of pair) {
      rows(bulb,12,[54,62,70,75].map(y=>k*y),[2,0,1]);
      rows(spindle,10,[60,65,70,75].map(y=>k*y),[1,0,1]);
      cap(spindle,10,75*k,1);
    }
    rows(base,14,[-71,-65,-58,-53],[0,1,0]); cap(base,14,-71,0);
    const stem=rows(new Sheet(),10,[-75,-68,-62],[0,1]);
    rows(stem,10,[70,75],[1]);
    for (let i=0;i<10;i+=2) for (const v of pair) {
      const x=FRONT+36*i;
      spindle.line(spindle.node(at(60*v,x)),spindle.node(at(12*v,x)),{color:1});
    }
    rows(base,10,[70,75],[1]); cap(base,10,75,0);
    rows(spindle,10,[-12,12],i=>i%2?0:1);
    const glass=p=>{
      const [dark,brass,blue]=ink(p);
      return ({lat:y,lon:x})=>{
        const u=wrap(x-start,360/m);
        if (abs(y)>63) return abs(y)>69 ? brass : dark;
        return mix(blue,white,.93*bell((u-4)/1.85));
      };
    };
    return stack(lat,part(spindle,.31),part(vanes,.639),part(bulb,.774,null,glass),part(stem,.88),part(base,1));
  }
};

// 一颗类星体的四个像。四颗亮星必须同转，弯曲的光弧从背后掠过。
const lens = {
  id:'wlcross', name:'一星四影', lat:75, ...rig,
  make(r,lat) {
    const bulge=new Sheet(), arcs=new Sheet(), stars=new Sheet(), halo=new Sheet();
    const angle=FRONT+r.num(-24,24), q=r.num(16,25), phi=r.num(0,PI), grit=noise(r);
    for (const v of pair) {
      rows(bulge,12,[0,25,50,75].map(y=>v*y),[0,3,2]);
      cap(bulge,12,v*75,2);
      for (let i=0;i<4;i++) {
        const x=angle+90*i;
        // 四角星在切面上等长，越靠近极点，经度就越要放宽。
        for (const d of pair) for (const e of pair)
          face(stars,[[x,v*56],[x+d*25,v*55],[x+d*10,v*(56+e*5)],[x,v*(56+e*16)]],2,2);
        for (const [s,start,y,w] of [[arcs,x-q,43,11],[halo,x+q,32,14]]) {
          const steps=[-42,-24,0,24,42];
          for (let j=0;j<4;j++) {
            const edge=(k,t)=>[start+steps[k],v*(y+5*sin(steps[k]*RAD*3)+t*w*[0,.64,1,.75,0][k])];
            face(s,[edge(j,-1),edge(j,1),edge(j+1,1),edge(j+1,-1)],s===arcs?1:0,0);
          }
        }
      }
    }
    const galaxy=p=>{
      const [a,b,c]=ink(p);
      return ({lon,lat:y,x,z})=>{
        const u=min((90-abs(y))*(1+.32*sin(lon*RAD*2+phi)),hypot(y*2.4,wrap(lon-FRONT-90,180))*.87), g=grit(x*9,z*9,y*.1,2);
        const col=mix(a,b,bell((u+7*g)/44));
        return u<10 ? glow(c) : mix(col,c,bell(u/22)+.13*g);
      };
    };
    const caustic=(y,t)=>p=>{
      const [a,b,c]=ink(p);
      return ({lon,lat:v})=>{
        if (abs(v)<10 || abs(v)>65) return null;
        const dx=wrap(lon-angle-t,90), u=abs(v)-y-5*sin(dx*RAD*3);
        const gleam=bell((u-1.5*cos(dx*.25))/2)*bell(dx/25);
        const col=mix(a,b,bell(u/9)*(.75+.17*sin(dx*.8)));
        return gleam>.73 ? glow(c) : mix(col,c,gleam+.18*bell((u+5)/1.6));
      };
    };
    return stack(lat,part(bulge,.465,front,galaxy),part(halo,.739,front,caustic(32,q)),
      part(arcs,.872,front,caustic(43,-q)),part(stars,1,front,p=>{
        const [,b,c]=ink(p);
        return ({lon,lat:y})=>{
          const d=hypot((abs(y)-56),wrap(lon-angle,90)*.55);
          return d<4 ? glow(mix(c,white,.74)) : mix(c,b,(d-5)/11);
        };
      }));
  }
};

// 磁流体。尖山一排比一排高，尖刺上的倒影也随之越拉越细。
const iron = {
  id:'wlfluid', name:'磁流体', lat:75, ...rig,
  hues:[hues([36,39,52],[13,14,21],[71,84,107],[225,234,248])],
  make(r,lat) {
    const shift=r.num(0,32), count=r.pick([12,14,16]), rise=r.num(-16,9), freq=r.pick([2,3,4]);
    function spikes(n,start,top,bottom,turn,ratio) {
      const s=new Sheet(), w=180/n, heights=[];
      for (let i=0;i<n;i++) {
        const x=FRONT+turn+2*w*i, y=max(start+12,top-(i%freq ? r.num(13,31) : 0)), m=Math.ceil((y-start)/26);
        heights.push(y);
        const p=(j,d)=>[x+d*w*(1-j/m),start+(y-start)*j/m];
        for (let j=0;j<m;j++) face(s,[p(j,-1),p(j,1),p(j+1,1),p(j+1,-1)],0,0);
        face(s,[p(0,-1),p(0,1),[x+w,bottom],[x-w,bottom]],0,0);
      }
      const chrome=p=>{
        const [a,b,c]=ink(p);
        return ({lon,lat:y})=>{
          if (y>top+2 || y<bottom-2) return null;
          const dx=lon-FRONT-turn, h=heights[(round(dx/(2*w))+n)%n];
          const u=(y-start)/(h-start), x=wrap(dx,w*2)/w, z=x/max(.19,1-u);
          const band=bell((z+.36)/.23)*bell((u-.29)/.64)+.9*bell((z-.62)/.12);
          const rim=bell((y-bottom-3-1.7*cos(PI*x))/1.68);
          const col=mix(a,b,.75*bell((z+.28)/.42)+.55*rim+.6*bell((u+.06)/.12));
          return band>.85 ? glow(c) : mix(col,c,band**2+.5*rim);
        };
      };
      return part(s,ratio,null,chrome);
    }
    return stack(lat,spikes(12,4,75,-15,shift,.68),spikes(count,-15,54+rise,-33,0,.785),
      spikes(12,-20,34+rise,-36,shift,.89),spikes(count,-22,r.num(7,20),-30,0,1));
  }
};

export default [tokamak,snow,drop,thunder,rubens,meter,lens,iron];
