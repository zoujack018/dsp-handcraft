// 机房。横轴正对赤道，竖轴从四周都能看见同一副身架。
import { at, chain, lift, RAD } from '../vec.js';
import { baseOf, byLight, light, chosen } from '../colors.js';
import { dice, plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { glow, mix, shade } from '../paint.js';
import { FRONT } from './bands.js';
import { easel } from './canvas.js';

const { abs, sin, cos, hypot, max, round, floor } = Math;
const mod = (x,n) => x - n*floor(x/n), off = (x,n=360) => x - n*round(x/n);
const sides = [-1,1], face = lift(at(0,FRONT)), up = [0,0,0,1], back = q => chain(q,[1,0,0,0]);
const rig = { bare:true, tight:1.06 };
const hue = (a,b,c) => ({ line:mix(a,b,.24).map(Math.round), tones:[a,b,c] });
const white = [255,255,255];
// 换到很浅的配色也要看得清凹槽。玩家自己点的色照原样用。
function metal(p) {
  const base = byLight(baseOf(p));
  const [d,m,l] = byLight(p).map((c,i) => {
    if (p.real || chosen(p,c)) return c;
    const v = light(base[i]), a = [0,90,216][i], b = [53,170,255][i];
    return v<a ? mix(c,white,(a-v)/(255-v)) : v>b ? shade(c,b/v) : c;
  });
  return [d,m,l,mix(d,m,.52),mix(m,l,.56),shade(d,.46),mix(l,white,.7)];
}
const colors = p => {
  const t = metal(p);
  return i => [...(i==='line' ? p.line : t[i]).map(Math.round),255];
};
const part = (sheet,ratio,rot=up,draw) => draw
  ? easel(sheet,p=>draw(metal(p),p),{ratio,rot,along:true,dim:.76})
  : {sheet,ratio,rot,colors};
// 车床上同一张图纸做很多次的底座，检查过就留着。旋转、着色仍然每次重做。
const fixed = new Map();
const save = (key,l) => ({...l,key});
const finish = (lat,...pieces) => {
  const all = pieces.map(({key,...l})=>{
    const k=key+'_'+lat, sheet=key && fixed.get(k) || plain(l.sheet,lat);
    if(key && sheet) fixed.set(k,sheet);
    return {...l,sheet};
  });
  return all.every(l=>l.sheet) ? all : null;
};
const panel = (s,pts,color=0,line='line') => s.face(pts.map(([x,y])=>at(y,x)),{color,line,euler:true});
function belt(s,n,ys,fill,start=0) {
  const w = 360/n;
  for (let i=0;i<n;i++) for (let j=1;j<ys.length;j++) {
    const t = typeof fill==='function' ? fill(i,j-1) : fill[j-1];
    if (t==null) continue;
    const x=start+i*w,a=ys[j-1],b=ys[j];
    panel(s,[[x,a],[x+w,a],[x+w,b],[x,b]],t);
  }
  return s;
}
const cap = (s,y,n=12,color=0,start=0) => s.face(range(n,i=>at(y,start+i*360/n)),{color,line:'line',euler:true});
// 车出一条宽窄会变的辐条。每一截给纬度、半宽和偏角。
function bar(s,x,rows,tones=[0]) {
  const p = ([y,w,k=0],v) => [x+k+v*w,y];
  for (let j=1;j<rows.length;j++) {
    const a=rows[j-1],b=rows[j];
    panel(s,[p(a,-1),p(a,1),p(b,1),p(b,-1)],tones[(j-1)%tones.length]);
  }
}
const steel = (d,m,l,t) => mix(mix(d,m,.65),l,.12+.86*max(0,cos((t+.17)*3.6))**2);

const rhone = {
  id:'jxradial', name:'星形引擎', lat:75, ...rig,
  hues:[hue([20,29,36],[164,80,33],[223,229,221]),hue([33,29,28],[201,121,49],[238,231,202])],
  make(r,lat) {
    // 九只风冷缸，铜管从曲轴箱斜伸到缸头。留出缸间的空隙让木桨扫过去。
    const start=FRONT+r.num(-20,20), tilt=r.pick(sides), cut=r.pick([3,4.5]), s=new Sheet(), prop=new Sheet();
    for(let i=0;i<9;i++) bar(s,start+40*i,[[-49,14],[-30,10],[-9,10],[-3,14],[8,14],[15,11],[33,11],[49,13],[64,15]]);
    const cylinders = part(s,.815,face,([d,m,l,u,v,b,h])=>q=>{
      const x=off(q.lon-start,40), y=q.lat, a=abs(x), c=cos(y*RAD);
      const pipe=(x-tilt*(7-(y-15)*.16))*c;
      if(y>6 && abs(pipe)<2.7) return abs(pipe)>2 ? b : pipe<-.4 ? m : v;
      if(y<=9 && y>=-8) return a<5 || a>11 ? d : l;
      if(abs(y)>55) return a<6 ? v : d;
      if(abs(y)>48) return a>7 ? m : d;
      return mod(abs(y)-12,cut)<cut*.4 ? b : steel(d,d,h,x/13);
    });
    const angle=FRONT+r.pick([32,62,110,150])+r.num(-7,7);
    for(const x of [angle,angle+180]) bar(prop,x,[[4,3,-7],[16,6,-6],[35,7,-3],[55,8],[68,9],[75,15]]);
    cap(prop,75,12,0,angle-15);
    const blade=part(prop,1,face,([d,m,l,u,v,b,h],p)=>q=>{
      const y=q.lat, t=off(q.lon-angle,180), x=(t+(55-y)*.14)*cos(y*RAD);
      if(y>75) return y>87 ? b : y>83 ? l : y>81 || y<77 ? d : hypot(off(t,60)*.19,y-79)<1.55 ? h : u;
      if(y<34) return y<26 ? l : y<32 ? (p.real ? [198,39,15] : m) : b;
      if(y>67) return y<69 ? v : d;
      return x>4.6 ? v : mix(m,u,.2+.22*cos(x*2.6)+.08*x);
    });
    const drum=belt(new Sheet(),18,[-72,-48,-25,0,25,48,72],[0,0,0,0,0,0]);
    for(const k of sides) cap(drum,k*72,18);
    const hub=part(drum,.49,back(face),([d,m,l,u,v,b,h])=>q=>{
      const y=abs(q.lat), x=off(q.lon-start,40);
      if(y<23) return abs(x)<10 ? d : u;
      if(y<32 || y>62) return y>78 ? m : b;
      if(hypot(x*.65,y-46)<5) return l;
      return y<37 || y>56 ? v : mix(d,l,.42+.22*sin(q.lon*RAD*3));
    });
    return finish(lat,hub,cylinders,blade);
  },
};

const governor = {
  id:'jxflyball',name:'飞球调速器',lat:75,...rig,
  hues:[hue([18,45,40],[203,131,40],[255,234,158]),hue([47,26,23],[182,89,35],[255,215,119])],
  make(r,lat) {
    const s=new Sheet(), n=r.pick([4,4,5]), start=FRONT+180/n+r.num(-5,5), step=360/n;
    // 球和两根铰臂连在一起，转到正面时，球就像沿着臂往轴心收。
    for(let i=0;i<n;i++) {
      const x=start+i*step;
      for(const k of sides) bar(s,x,[[15*k,5],[37*k,4],[56*k,6],[68*k,10]]);
      for(const k of sides) panel(s,[[x-5,15*k],[x+5,15*k],[x+16,11*k],[x+21,5*k],[x+21,0],[x-21,0],[x-21,5*k],[x-16,11*k]]);
    }
    for(const k of sides) for(let i=0;i<n;i++) {
      const x=start+i*step;
      panel(s,[[x-10,k*68],[x+10,k*68],[x+10,k*75],[x-10,k*75]]);
      panel(s,[[x+10,k*68],[x+step-10,k*68],[x+step-10,k*75],[x+10,k*75]]);
    }
    const arms=part(s,1,up,([d,m,l,u,v,b,h])=>q=>{
      const x=off(q.lon-start,step),y=q.lat;
      if(abs(y)>15) return abs(y)>68 ? y>72 ? m : d : abs(y)<22 ? d : x<0 ? m : v;
      if(abs(x)>17) return d;
      const z=hypot(x+4,y-7);
      return z<3 ? h : y< -9 ? mix(u,m,.55) : mix(l,u,(z-3)/15);
    });
    const axle=belt(new Sheet(),12,[-75,-50,-32,-15,15,32,50,75],(i,j)=>j===3 ? i%3===0 ? 2 : 1 : j%2 ? 0 : 4);
    const parts=[save('axle',part(axle,.249)),arms];
    // 车台一层层收细，脚下是齿盘，上端小盖压住飞球的铰链。
    for(const [i,size] of [.36,.49,.63,.785,.925].entries()) {
      const t=new Sheet(), teeth=i===3;
      belt(t,9,[i===4?55:i===0?43:47,66,75],(k,j)=>j?1:k%2?0:3);
      cap(t,75,9,1);
      belt(t,12,[-73,-62,-51,teeth?-33:i===4?-37:-44],(k,j)=>[1,i===4?0:3,teeth?k%2?null:1:i%2?0:1][j]);
      cap(t,-73,12,0);
      parts.push(save('stand'+i,part(t,size)));
    }
    return finish(lat,...parts);
  },
};

const laxey = {
  id:'jxwater',name:'大水轮',lat:75,...rig,
  hues:[hue([31,44,51],[188,39,28],[254,240,210]),hue([38,48,57],[214,55,37],[250,248,235])],
  make(r,lat) {
    const n=r.pick([10,12]),start=r.num(0,30), w=360/n;
    const wheel=new Sheet(), brace=new Sheet();
    for(let i=0;i<n;i++) {
      const x=start+w*i;
      for(const k of sides) {
        bar(wheel,x,[[36*k,3],[49*k,3.4],[61*k,4.8],[72*k,7]],[1,1,1]);
        bar(brace,x+w/2,[[12*k,3],[35*k,3],[52*k,3.8,-8],[69*k,6,-14]],[1,3,1]);
      }
      for(const k of sides) {
        panel(wheel,[[x-3,36*k],[x+3,36*k],[x+3,27*k],[x-3,27*k]],1);
        panel(wheel,[[x+3,36*k],[x+w-3,36*k],[x+w-3,27*k],[x+3,27*k]],1);
      }
      for(let j=0;j<2;j++) {
        const a=x+w*(j-.5)/2, b=a+w/2;
        panel(wheel,[[a,-21],[b,-21],[b,0],[a,0]],j===0?0:3);
        panel(wheel,[[a,0],[b,0],[b,21],[a,21]],j===0?0:3);
      }
    }
    // 斗沿亮，斗底深。隔着辐条能看见背面的一排斗和石拱。
    const rim=part(wheel,.93,face,([d,m,l,u,v,b,h])=>q=>{
      const y=abs(q.lat),x=off(q.lon-start,w/3);
      return y>38 ? m : y>34 ? u : y>27 ? abs(x)<1.4 ? l : m : y>16 ? l : x< -2 ? b : x>3 ? v : u;
    });
    const stone=belt(new Sheet(),24,[-72,-48,-28,-11,0],(i,j)=> j<1 || i%6===3 || j===1 && i%6!==0 ? 2 : null,FRONT-7.5);
    for(let i=0;i<4;i++) {
      const a=FRONT+90*i+37.5;
      panel(stone,[[a,0],[a+15,0],[a+17,9],[a-2,9]],2);
    }
    const base=save('pier',part(stone,.73));
    const water=new Sheet(),count=r.pick([18,24]),step=360/count;
    for(let i=0;i<count;i++) {
      const a=FRONT+i*step;
      panel(water,[[a,-70],[a+step,-70],[a+step,-56],[a,-56]]);
      panel(water,[[a,-56],[a+step,-56],[a+step,-34],[a+step*.6,-26],[a,-34]]);
    }
    const flow=part(water,1,up,([d,m,l,u,v,b,h],p)=>q=>{
      const y=q.lat+2*sin(q.lon*RAD*8),blue=p.real?[37,133,154]:u;
      return y> -35 || y< -60 && cos(q.lon*RAD*10)>.3 ? h : y< -54 ? d : blue;
    });
    const hub=belt(new Sheet(),12,[-72,-48,-24,0,24,48,72],[0,1,0,0,1,0]);
    for(const k of sides) cap(hub,72*k,12,2);
    return finish(lat,save('boss',part(hub,.373,face)),base,part(brace,.845,back(face)),rim,save('wave'+count,flow));
  },
};

// 机械字轮，字宽三格高五格。竖排拨杆旁也用这套钢印。
const digits=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
function digit(k,x,y,w,h) {
  const i=floor(1.5+3*x/w), j=floor(2.5-5*y/h);
  return i>=0 && i<3 && j>=0 && j<5 && (digits[mod(k,10)][j] & (4>>i));
}
const curta = {
  id:'jxcrank',name:'手摇计算器',lat:75,...rig,
  hues:[hue([23,28,32],[174,40,25],[239,234,212]),hue([23,36,39],[27,134,126],[231,238,217])],
  make(r,lat) {
    // 按键、空窗是一层。数字在窗后另一只滚筒上，摇把单独走。
    const a=FRONT, slots=range(15,()=>r.int(-3,3)*5),shift=r.int(0,9), n=r.pick([12,15]), w=360/n;
    const shell=belt(new Sheet(),2*n,[-49,-39,-17,5,16,36,46],(i,j)=>j===4 && i%2===0 ? null : 0,a-w/4);
    const sliders=part(shell,.732,up,([d,m,l,u,v,b,h])=>q=>{
      const y=q.lat, x=off(q.lon-a,w)*24/w, i=mod(round((q.lon-a)/w),n),k=slots[i];
      const steelGrey=mix(d,l,.56);
      if(y>36 || y< -39) return abs(y)>43 ? abs(off(x,6))<1.5 ? d : steelGrey : b;
      if(y>12) return y<16 ? m : d;
      if(y< -34) return y> -37 ? l : b;
      if(abs(x-3)<6 && abs(y+11-k)<4.5) return abs(y+11-k)>3 ? b : y+11-k>1 ? h : i%3===0 ? m : steelGrey;
      if(abs(x-3)<3.5) return b;
      if(abs(x+6)<3.5 && abs(y+11)<20) return abs(off(y+11,4.5))<1.1 ? l : d;
      return abs(x)>10 ? steelGrey : d;
    });
    const numbers=belt(new Sheet(),n,[12,30,46],[0,0],a-w/2);
    const dial=part(numbers,.669,up,([d,m,l])=>q=>{
      const x=off(q.lon-a,w)*24/w, k=mod(round((q.lon-a)/w),n);
      return digit(k+shift,x,q.lat-30,10,15) ? k%3?d:m : l;
    });
    const handle=new Sheet(), angle=a+r.pick(sides)*r.num(28,57);
    bar(handle,angle,[[30,7],[43,13],[56,12],[65,9],[75,15]],[0,1,0,2]);
    cap(handle,75,12,0,angle-15);
    const base=belt(new Sheet(),24,[-72,-58,-45,-35],(i,j)=>[0,1,i%2?0:3][j]);
    cap(base,-72,24,0);
    const crown=belt(new Sheet(),16,[45,51,59,68,74],(i,j)=>[0,3,2,i%2?0:1][j]);
    cap(crown,74,16,0);
    return finish(lat,part(base,.817),sliders,dial,part(belt(new Sheet(),12,[66,75],[3]),.943),part(crown,.882),part(handle,1));
  },
};

// 钢闩要比轮把更靠里，才会一根根从把手底下经过。
const vault = {
  id:'jxvault',name:'金库门',lat:75,...rig,
  hues:[hue([25,46,61],[126,160,170],[245,233,198]),hue([27,34,47],[136,142,152],[252,245,223])],
  make(r,lat) {
    const count=r.pick([3,4]), a=FRONT+r.num(-22,22), x0=r.num(0,22.5);
    const lock=belt(new Sheet(),16,[-72,-48,-22,0,24,48,72],[0,0,0,0,0,0]);
    for(const v of sides) cap(lock,v*72,16);
    const dial=part(lock,.785,face,([d,m,l,u,v,b,h],p)=>q=>{
      const y=abs(q.lat), x=q.lon-a, copper=p.real ? [196,125,45] : m;
      if(y<18) return abs(off(x,45))<13 ? b : u;
      if(y<26) return copper;
      if(y<37) return abs(off(x,7.2))<1.3 && (y>31 || abs(off(x,36))<3) ? h : b;
      if(y<54) return digit(round(-x/36),-off(x,36),45-y,14,13) ? l : d;
      if(y<62) return y<59 ? copper : l;
      return y<78 ? steel(d,m,l,off(x,120)/56) : b;
    });
    const rods=new Sheet(), hand=new Sheet();
    for(let i=0;i<16;i++) bar(rods,x0+i*22.5,[[-49,6],[-43,6],[-32,6],[-13,6],[10,6],[31,6]]);
    const bolts=part(rods,.941,back(face),([d,m,l,u,v,b,h])=>q=>{
      const y=q.lat,x=off(q.lon-x0,22.5);
      return y< -45 || y>26 ? abs(x)<3 ? d : m : y< -42 || y>21 || abs(y+30)<2 ? d : steel(d,m,h,x/8);
    });
    const casing=belt(new Sheet(),24,[-63,-42,-22,0,23,40],[0,0,0,0,0]);
    const ring=part(casing,.868,face,([d,m,l,u,v,b,h])=>q=>{
      const y=q.lat,x=off(q.lon,15);
      if(y<0) return y< -59 ? u : y< -48 ? hypot(x*.58,y+54)<2.25 ? b : l : y< -43 || y> -10 ? d : abs(x)<4 ? u : m;
      return y>38 || y<20 ? d : hypot(x*.82,y-32)<2.8 ? b : y>35 ? l : m;
    });
    for(let i=0;i<count;i++) {
      const x=a+i*360/count;
      bar(hand,x,[[49,5,12],[56,7,11],[63,6,7],[75,45/count]]);
    }
    cap(hand,75,count*4,1,a-45/count);

    const wheel=part(hand,1,face,([d,m,l,u,v,b,h],p)=>q=>{
      const red=p.real?[174,46,22]:u;
      if(q.lat>74) return q.lat>86?m:q.lat>84?l:q.lat>81?d:hypot(off(q.lon-a,60)*.21,q.lat-78)<1.8 ? h : red;
      return q.lat>59 ? steel(d,m,l,off(q.lon-a-8,360/count)/7) : q.lat<56 ? red : d;
    });
    return finish(lat,dial,bolts,ring,wheel);
  },
};

// 从极点往外看，平面坐标用球半径的小数。齿圈和轴眼一起走，偏心的小轮不会从轴上跑掉。
function cog(x,y,r,n,a,[d,m,l,u,v,b,h],ruby) {
  const z=hypot(x,y)/r, t=Math.atan2(y,x)+a;
  if(z>1 || z>.89 && cos(t*n)<0) return null;
  if(z<.11) return l;
  if(z<.22) return ruby;
  if(z<.31) return v;
  if(z<.72 && abs(sin(3*t))*z>.16) return null;
  return z<.8 || z>.94 ? m : v;
}
const tour = {
  id:'jxtour',name:'陀飞轮',lat:90,...rig,
  hues:[hue([22,40,65],[196,132,39],[255,241,199]),hue([23,38,46],[184,98,58],[254,238,211])],
  make(r,lat) {
    const a=r.num(0,180), skew=r.pick(sides), start=FRONT+r.pick([32,87,132])+r.num(-7,7);
    const works=belt(new Sheet(),12,[-75,-50,-25,0,25,50,75],[0,0,0,0,0,0]);
    for(const v of sides) cap(works,75*v);
    const gear=part(works,.702,back(face),(inks,p)=>{
      const [d,m,l,u,v,b,h]=inks, silver=[d,mix(d,l,.58),m,u,l,b,h], ruby=p.real?[171,14,51]:b;
      return q=>{
        const t=(q.lon-a)*RAD, k=cos(q.lat*RAD), x=k*cos(t),y=k*sin(t);
        if(q.lat>0 && k<.8) return k<.1 ? m : k<.2 ? l : abs(sin(t*3))<.14 ? v : k<.53 && k>.46 ? m : d;
        return cog(x+.39,y+.19,.505,22,.33,inks,ruby) || cog(x-.48,y-.12,.413,18,0,silver,ruby)
          || cog(x+.06,y-.59,.31,14,.02,inks,ruby) || cog(x-.26,y+.62,.253,12,0,inks,ruby)
          || (k>.89 && cos(t*32)>.2 ? m : k>.82 ? d : b);
      };
    });
    const balance=new Sheet();
    for(let i=0;i<3;i++) {
      const x=a+i*120;
      for(const k of sides) bar(balance,x,[[21*k,3],[42*k,4,19*skew],[57*k,5,18*skew],[73*k,9,-6*skew]],[1,4,1]);
    }
    belt(balance,36,[-16,-9,9,16],(i,j)=>j===1 ? i%3 ? null : 0 : 1);
    const dial=belt(new Sheet(),24,[-45,-24,0,20,46],[0,0,0,0],FRONT-7.5);
    const ring=part(dial,.941,face,([d,m,l,u,v,b,h])=>q=>{
      const y=q.lat,x=off(q.lon-FRONT,30);
      if(y<0) return y< -40 || y> -9 ? m : abs(off(x,5))<1 ? v : u;
      if(y<24 || y>43) return y<18 || y>45 ? m : v;
      if(y<28) return abs(off(x,6))<1 ? d : l;
      const hour=abs(off(q.lon-FRONT,90))<10;
      if(y>30 && y<42 && (hour ? abs(abs(x)-3)<1.6 : abs(x)<1.6)) return d;
      return h;
    });
    // 蓝钢表桥压住红宝石。桥和三臂转笼一正一反，空隙里总有一只金轮在动。
    const bridge=new Sheet();
    for(const x of [start,start+180]) bar(bridge,x,[[37,4],[49,6],[63,5],[72,9],[82,30]]);
    cap(bridge,82,6,0,start-30);
    const strut=part(bridge,1,face,([d,m,l,u,v,b,h],p)=>q=>{
      const y=q.lat, t=off(q.lon-start,180);
      if(y>82) return y>84 ? p.real ? (off(q.lon-start)>55 && y<87?[255,123,143]:[176,11,57]) : m : v;
      return hypot(t*.72,y-43)<3 ? l : abs(t)*cos(y*RAD)>3.2 ? m : t<0 ? d : mix(d,l,.17);
    });
    const cage=new Sheet();
    for(let i=0;i<3;i++) {
      const x=start+i*120+30;
      bar(cage,x,[[-29,4],[-48,4,-19],[-67,7,-10],[-76,12]],[0,0,1]);
    }
    belt(cage,24,[-24,-17],(i)=>i%4===0?0:4);
    return finish(lat,gear,part(balance,.79,face),part(cage,.866,back(face)),ring,strut);
  },
};

const shutter = {
  id:'jxiris',name:'镜间快门',lat:75,...rig,
  hues:[hue([14,20,30],[61,123,138],[218,233,231]),hue([25,25,38],[91,81,140],[228,231,217])],
  make(r,lat) {
    const a=FRONT+r.int(0,11)*30, k=r.pick(sides), iris=r.pick([-3,0,4]), gap=r.num(18,35);
    // 前后三片一组。每片横跨四格，经度错开，才能看见后排闪过的刀口。
    function leaves(sign,ratio) {
      const s=new Sheet(),start=a+sign*gap, bend=y=>k*(y-32)*1.24;
      const ys=sign>0?[23,38,52+iris*.5,66+iris]:[18,37,51+iris*.5,69+iris];
      for(let i=0;i<3;i++) {
        const pt=(j,t)=>[start+i*120+bend(ys[j])+t*22.5,(ys[j]-(j===3?abs(2-t)*3.5:0))*sign];
        for(let j=1;j<ys.length;j++) for(let t=0;t<4;t++)
          panel(s,[pt(j-1,t),pt(j-1,t+1),pt(j,t+1),pt(j,t)]);
      }
      return part(s,ratio,sign>0?face:back(face),([d,m,l,u,v,b,h])=>q=>{
        const y=abs(q.lat),x=mod(q.lon-start-bend(y)+3,120)-3, t=(x-45)/45;
        if(y>64+iris || x<2) return sign===1 ? v : l;
        if(y<37 && abs(x-13)<4) return l;
        return sign>0 ? mix(d,l,.19+.13*t+.055*cos(y*RAD*8)) : mix(u,m,.62-.38*t);
      });
    }
    const glass=belt(new Sheet(),12,[-75,-50,-25,0,25,50,75],[0,0,0,0,0,0]);
    for(const v of sides) cap(glass,75*v);
    const lens=part(glass,.745,face,([d,m,l,u,v,b,h],p)=>{
      const cyan=p.real?[28,226,201]:v,pink=p.real?[172,80,217]:m;
      return q=>{
        const t=(q.lon-a)*RAD, rho=cos(q.lat*RAD)*(1+iris*.043), x=rho*cos(t),y=rho*sin(t);
        if(hypot(x-.19,y-.25)<.086 || hypot(x-.05,y-.36)<.037) return glow(h);
        if(hypot(x+.23,y+.09)<.09) return pink;
        if(rho<.3) return mix(b,m,.26+.2*sin(t));
        if(rho<.53) return mix(d,cos(t)>.2?pink:cyan,.15+.82*sin(14*(rho-.28))**2);
        return abs(q.lat)>28 ? b : m;
      };
    });
    const barrel=belt(new Sheet(),24,[-60,-35,-13,5,24,45],[0,0,0,0,0],a);
    const drum=part(barrel,1,face,([d,m,l,u,v,b,h],p)=>q=>{
      const y=q.lat, x=off(q.lon-a,30), index=mod(round((a-q.lon)/30),12);
      const red=p.real?[255,79,38]:m;
      if(y< -42) return y< -56 ? l : abs(x)<8 ? m : d;
      if(y<12) return y< -31 || abs(y+9)<2 ? m : abs(off(x,5))<1.3 ? u : b;
      if(y<25 || y>42) return y>44 ? m : l;
      if(y<31) return abs(off(x,6))<1.1 ? l : b;
      if(index===0) return abs(x)<(y-29)*.7 ? red : b;
      return digit(index%10,-x,36-y,9,9) ? h : b;
    });
    return finish(lat,lens,leaves(-1,.84),leaves(1,.92),drum);
  },
};

const bore = {
  id:'jxbore',name:'盾构机',lat:75,...rig,
  hues:[hue([22,44,55],[222,66,26],[252,228,157]),hue([21,47,61],[230,142,27],[233,237,214])],
  make(r,lat) {
    const a=FRONT+r.num(-28,28), step=r.pick([6,7.5,9]), side=r.pick(sides);
    // 六根箱梁上排滚刀和刮刀，挖下来的石头从梁间的大窟窿漏到后舱。
    const head=new Sheet();
    for(let i=0;i<6;i++) {
      const x=a+60*i;
      bar(head,x,[[16,11],[31,10],[48,11],[62,13],[75,15]]);
      bar(head,x+30,[[16,6],[33,6],[41,4]]);
    }
    cap(head,75,12,0,a-15);
    const knife=part(head,1,face,([d,m,l,u,v,b,h],p)=>{
      const steelGrey=mix(d,l,.64);
      return q=>{
        const x=off(q.lon-a,60)*side, y=q.lat,t=x*cos(y*RAD);
        if(y>75) {
          const z=cos(y*RAD),k=(q.lon-a)*RAD;
          return z>.22 ? m : z<.04 ? b : z<.08 ? l : z<.11 ? d : abs(sin(k*3))<.5 ? d : v;
        }
        if(abs(x)>19) return y>38 ? d : abs(off(y,6))<1.6 ? d : l;
        if(t< -3) return abs(off(y,step))<step*.28 ? h : m;
        if(t>4) return abs(off(y,8))<1.5 ? l : d;
        return abs(off(y+3,step*1.45))<step*.56 && abs(t-.5)<2.6 ? abs(t-.5)<1.15 ? b : steelGrey : m;
      };
    });
    const skirt=belt(new Sheet(),24,[-44,-23,-3,15,24,34],[0,0,0,0,0],a);
    const casework=part(skirt,.952,back(face),([d,m,l,u,v,b,h])=>q=>{
      const y=q.lat, x=q.lon-a;
      if(y>0) return y>24 ? m : abs(off(x,15))<2 ? l : d;
      if(y< -39 || y> -19) return m;
      return abs(off(x-.57*y,15))<3.7 ? l : d;
    });
    const grid=belt(new Sheet(),30,[-55,-30,-5,18,40,59],(i,j)=>j%2===0 && i%2 ? null : j%2?0:1);
    const drive=belt(new Sheet(),12,[-75,-50,-25,0,25,50,75],[0,0,0,0,0,0]);
    for(const k of sides) cap(drive,75*k);
    const rock=part(drive,.73,back(face),([d,m,l,u,v,b,h])=>q=>{
      const t=off(q.lon-25*sin(q.lat*.09),45);
      if(q.lat>15) {
        const x=abs(off(q.lon,45)),y=q.lat;
        if(y>67) return y<72 || y>84 ? l : d;
        if(y>48) return x<8 ? m : b;
        return y>39 ? x<5 ? l : d : abs(off(x,15))<3 ? m : u;
      }
      return cos(t*.16+q.lat*.31)>.2 ? u : b;
    });
    return finish(lat,rock,part(grid,.845,face),casework,knife);
  },
};

const grab = {
  id:'jxgrab',name:'五爪抓斗',lat:75,...rig,
  hues:[hue([27,37,43],[241,153,23],[252,235,165]),hue([24,34,44],[236,98,23],[249,214,135])],
  make(r,lat) {
    const a=FRONT+36+r.num(-13,13), tip=r.pick([-1,1])*r.num(5,13), t=new Sheet();
    // 爪尖往里收，上头的销钉跟着同一根爪走。五爪之间能看见里面烧红的铁。
    for(let i=0;i<5;i++) {
      const x=a+72*i;
      bar(t,x,[[-59,5,tip],[-38,7,tip*.6],[-13,9],[5,11],[18,12],[28,8],[48,7],[61,11],[72,18]]);
    }
    cap(t,72,10,0,a-18);
    const arms=part(t,1,up,([d,m,l,u,v,b,h])=>q=>{
      const x=off(q.lon-a,72), y=q.lat, z=abs(x), pin=hypot(x,y-11);
      if(y>59) return y>66 ? d : m;
      if(y>28) return y<33 || y>53 || z>5 ? d : x>1 ? u : h;
      if(pin<8) return pin<3 ? l : d;
      if(y< -28) return y< -46 ? d : y< -39 ? v : u;
      if(y< -3 && y> -24 && z<7) return abs(off(y+x*.68,11))<2.7 ? b : m;
      return z>8 ? u : m;
    });
    const neck=belt(new Sheet(),20,[33,45,56,68,75],(i,j)=>[i%2===0?0:null,1,0,i%2?1:4][j],a-9);
    cap(neck,75,20,0,a-9);
    const inner=new Sheet();
    for(let i=0;i<5;i++) {
      const x=a+72*i;
      bar(inner,x,[[-41,5,tip],[-24,6,tip*.6],[-8,6],[12,6],[32,6],[50,8]],[3,0,3,0,1]);
    }
    const rock=belt(new Sheet(),12,[-72,-48,-24,0,24,48,72],[0,0,0,0,0,0]);
    for(const k of sides) cap(rock,72*k);
    const lumps=range(21,()=>at(Math.asin(r.num(-1,1))/RAD,r.num(0,360)));
    const iron=part(rock,.585,back(up),([d,m,l,u,v,b,h],p)=>q=>{
      let left=-2,right=-2;
      for(const [x,y,z] of lumps) {
        const t=x*q.x+y*q.y+z*q.z;
        if(t>left) {right=left; left=t;} else if(t>right) right=t;
      }
      const k=left-right;
      return k<.012?glow(l):k<.036?m:mix(p.real?[189,43,12]:u,b,k*6);
    });
    return finish(lat,iron,part(inner,.695),part(neck,.865),arms);
  },
};

// 换配色和试半径时会反复要同一套图。每件只记最近一套，颜色函数拿到新调色板再画。
function reuse(d) {
  let last;
  return {...d, make(r,lat) {
    const seed=r.int(0,0xffffffff);
    if(last?.seed!==seed || last.lat!==lat) last={seed,lat,plans:d.make(dice(seed),lat)};
    return last.plans;
  }};
}
export default [rhone,governor,laxey,curta,vault,tour,shutter,bore,grab].map(reuse);
