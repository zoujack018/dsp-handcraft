// 赤道上这三片林子，画到最窄也有一排能认出的轮廓。
import { slab, tile } from '../frieze.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { glow, mix, ramp, shade } from '../paint.js';

const { abs, sin, cos, exp, min, max, sqrt, round, floor, atan2, PI } = Math;
const clip = (v) => max(0,min(1,v)), mod = (x,w) => x-floor(x/w)*w;
const speck = (i,j) => mod(sin(i*8.519+j*41.93+5)*35674.53,1);
const white = [255,255,255], hues = (line,...tones) => ({line,tones});
function inks(p) {
  const [d,m,l] = byLight(p), [x,y,z] = byLight(baseOf(p)).map(light);
  if(p.real) return [d,m,l];
  return [chosen(p,d)?d:shade(d,min(1,34/max(1,x))),
    chosen(p,m)?m:y<100?mix(m,white,(100-y)/(255-y)):shade(m,min(1,156/y)),
    chosen(p,l)?l:mix(l,white,(220-z)/(255-z||1))];
}
// 一格太宽就多画几丛，居中的那丛仍然朝前。
const grouped = (width,draw) => (p,{wide,half,n}) => {
  const copies=max(1,round(wide/max(18,half*width))), step=wide/copies;
  const f=draw(p,step,half,n*copies);
  return (q)=>{
    const j=round(q.x/step);
    return f(q.x-j*step,q.lat,mod(q.i*copies+j,n*copies),q);
  };
};

// 菌盖下的褶和发亮的菌柄连成一笔。前面的小伞替后面的大伞挡住一截脚。
const fungi = {
  name:'夜光菇林', fit:[6,13], most:15, make:slab,
  look: grouped(3.45,(p,w,h,n)=>{
    const [d,m,l]=inks(p), dark=shade(d,.39), ice=mix(l,white,.46);
    const k=min(h/10,w/19), wide=w/k;
    return (x,y,i,q)=>{
      const u=x/k, v=(y+h)/k-10, grain=speck(q.col,q.row);
      const bank=sin(4*PI*i/n), fog=exp(-.013*(v+2)**2);
      let c=mix(dark,d,.3+.52*fog);
      if(abs(sin(q.lon*PI/9+.024*y))<.48) c=mix(c,m,.08+.15*fog);
      if(v < -5.8+bank+sin(q.lon*PI/8)*.65+grain) c=mix(d,m,.17+.24*grain);
      if(grain>.951 && v>-4) c=grain>.99?glow(l):m;
      const cap=(a,b,r,t)=>{
        const dx=u-a, dy=v-b, z=dx/r, f=dy/r, g=f-.14*z*t, dome=1-z*z;
        if(dy<0 && v>-8+bank) {
          const stem=abs(dx+t*.8*sin(dy*.39));
          if(stem < max(.91/k,.15*r)) c=g>-.8?ice:mix(l,m,clip(-dy/15));
        }
        if(dome>0 && g>-.22*dome && g<.78*sqrt(dome)) {
          if(g < .29*dome) return abs(sin(12*atan2(z,g+.4)))<.53 ? l : glow(ice);
          if(g>.65*sqrt(dome)) return l;
          return mix(m,l,.02+.45*z+.2*grain);
        }
        return mix(c,m,.46*exp(-1.12*(z*z+g*g)));
      };
      c=cap(-wide*.09,2.7+1.66*bank+max(0,h/k-10)*(.68+.22*bank),5.46,1);
      c=cap(wide*.275,-1.3-1.35*bank+max(0,h/k-10)*.21,3.28,-1);
      if(wide>25) c=cap(-wide*.34,-3.8+bank,2.72,-1);
      return c;
    };
  }),
};

// 雪在屋檐和枝头积成两条白边，只给窗纸留一点橙火。
const snow = {
  name:'雪林灯火', fit:[5,11], most:14, make:slab,
  hues:hues([33,49,75],[18,32,61],[87,120,157],[247,246,235]),
  look:grouped(3.6,(p,w,h,n)=>{
    const [d,m,l]=inks(p), ember=p.real?[255,154,45]:mix(m,l,.6);
    const k=min(h/10,w/22);
    return (x,y,i,q)=>{
      const grain=speck(q.col,q.row), t=q.lon*PI/180, u=x/k, a=2*PI*i/n;
      const drift=-h*.49 + k*(.64*sin(5*t)+.4*cos(3*t)), v=(y-drift)/k;
      const ridge=h*(.33+.23*cos(5*t)+.18*sin(9*t));
      let c=y<ridge?mix(m,d,.14):mix(d,m,.46-.35*q.v);
      if(y<ridge-k*3) c=m;
      if(y>drift && v<3+sin(17*t)+2*grain) c=mix(m,d,.52);
      if(y<drift) c=mix(l,m,.14+.12*sin(14*t)+.05*grain);
      const pine=(b,top,r)=>{
        const z=abs(u-b), f=1-v/top, branch=mod(f*3,1);
        if(f<0||f>1.16) return;
        if(z<.81 && f<1.13) c=d;
        if(z<r*(.57*f+.46*branch)+.44 && f<1) c=branch<.3 && f>.32 ? mix(l,m,.25):d;
      };
      pine(-w*.32/k,14+2*cos(a*3)+max(0,h/k-10)*.75,5.1);
      pine(w*.345/k,10-2*sin(a*2)+max(0,h/k-10)*.5,4.4);
      const r=abs(u);
      if(v>=0 && v<7.4-.5*r && r<4.9) {
        c=d;
        if(v<3.55 && v>1 && r<3.28 && r>.58) c=r<2.3?glow(ember):ember;
      }
      if(r<6.2 && v>5.8-.59*r && v<8.1-.59*r) c=l;
      if(grain>.962 && v>8) return glow(l);
      return c;
    };
  }),
};

// 从叶柄往两边拼，正中留银杏叶的缺口。叶柄只用一根框架。
const ginkgo = {
  name:'银杏流金', fit:[7,12], most:13,
  hues:hues([124,73,24],[64,38,28],[198,131,32],[255,233,149]),
  make:tile(({s,P,half,n})=>{
    const pt=(u,v)=>P([v,.5+u]), w=min(.395,max(12,half*1.32)*n/360);
    const a=pt(0,-.33), b=pt(0,.73);
    for(const side of [-1,1]) {
      const p=(u,v)=>pt(u*side*w,v);
      const put=(points)=>s.face(points,{color:1,line:'line',euler:true});
      if(half<12) put([a,p(1,.3),p(.53,1),b]);
      else {
        const c=p(1,.32), mid=p(.45,.27), shoulder=p(.87,.72);
        put([a,c,mid]);
        if(half<22) put([a,mid,shoulder,p(.44,1),b]);
        else {
          const e=pt(0,.29);
          put([a,mid,e]);
          put([e,mid,shoulder,p(.44,1),b]);
        }
        put([mid,c,shoulder]);
      }
    }
    s.line(s.node(a),s.node(pt(min(.16,w*.79),-1)),{color:'line'});
  },null),
  look(p,{wide,half}) {
    const [d,m,l]=inks(p), w=min(.395*wide,max(12,half*1.32));
    const pearl=p.real?[210,229,202]:mix(l,white,.47);
    return (q)=>{
      const x=q.x/w, y=q.v+.33, a=atan2(x,y), r=sqrt(x*x+y*y);
      const g=speck(q.col,q.row), silver=q.i%3===1;
      if(abs(sin(a*11))<.21&&r>.39) return mix(d,m,.44);
      if(y>1.11 || g>.93) return glow(silver?pearl:l);
      return silver?mix(m,pearl,.74+.21*cos(a*8)+.18*g):ramp([d,m,l],.04+.56*r+.22*sin(18*a)+.19*g);
    };
  },
};

export default { glfungi:fungi, glsnow:snow, glginkgo:ginkgo };
