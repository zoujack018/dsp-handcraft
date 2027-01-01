import { tile, slab } from '../frieze.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { glow, mix, shade, cover, ramp } from '../paint.js';

const { abs, min, max, round, floor, cos, sin, hypot }=Math;
const clip=x=>min(1,max(0,x));
const mod=(x,n)=>x-n*floor(x/n);
// 带子太高就分行，一格太宽就多放几颗。每格都恰好到边。
function layout(n,h) {
  const w=360/n, cols=min(max(1,floor(w/14)),max(1,round(w/min(32,2.3*h)),Math.ceil(w/36))), rows=max(Math.ceil(h/20),round(2*h/(w/cols)));
  return {cols,rows};
}
const tourmaline = {
  name:'西瓜碧玺',fit:[8,16],most:18,
  hues:{line:[13,74,58],tones:[[12,107,71],[216,55,98],[252,249,210]]},
  make:tile(({n,half,s,P})=>{
    const {cols,rows}=layout(n,half);
    for(let j=0;j<cols;j++) for(let k=0;k<rows;k++) {
      const pt=(x,y)=>P([(2*k+1+(k%2?-y:y))/rows-1,(j+0.5+x/2)/cols]);
      const corners=[[-1,0],[-0.62,-1],[0.62,-1],[1,0],[0.32,1],[-0.32,1]];
      s.face(corners.map(([x,y])=>pt(x,y)),{line:'line',color:0,euler:true});
    }
  },null),
  look(p,{n,half}) {
    const {cols,rows}=layout(n,half), [d,b,l]=byLight(p), base=byLight(baseOf(p));
    const a=p.real||chosen(p,d)?d:shade(d,min(1,60/max(1,light(base[0]))));
    const c=p.real||chosen(p,l)?l:mix(l,[255,255,255],(215-light(base[2]))/(255-light(base[2])||1));
    const green=p.real?[108,197,127]:mix(a,c,0.48), pink=mix(b,c,0.46);
    return q=>{
      const h=clip(q.v*0.5+0.5)*rows, k=min(rows-1,floor(h));
      const x=2*mod(q.u*cols,1)-1, y=(2*(h-k)-1)*(k%2?-1:1);
      const d=max(abs(y),abs(x)+max(0.68*y,-0.38*y));
      const grain=0.024*sin(17*x+5*y+q.i)+0.017*sin(33*y-3*x);
      const r=d+grain+0.07*cos(2*q.i+3*x);
      if (d>0.91) return shade(a,0.75);
      if (r>0.7) return ramp([green,a,a,green],(r-0.7)*4.7);
      if (r>0.54) return c;
      if (r>0.41) return pink;
      if (abs(x+0.19+y*0.39)<0.05 && y>0.03) return pink;
      return shade(b,1.08+grain+0.21*y-0.26*r);
    };
  },
};

// 一个细胞先把染色体排成一列，再拉成两列，最后中间收腰。两头接起来正好又是下一代。
const mitosis = {
  name:'细胞分裂',fit:[7,13],most:18,make:slab,
  look(p,{n,wide,half}) {
    const [a,m,c]=byLight(p), lum=light(byLight(baseOf(p))[1]), b=chosen(p,m)?m:shade(m,min(1,160/(lum||1))), bg=chosen(p,a)?a:shade(a,min(1,29/max(1,light(byLight(baseOf(p))[0]))));
    const pale=chosen(p,c)?c:mix(c,[255,255,255],0.25), dim=mix(bg,b,0.27);
    const copies=max(1,round(wide/(half*2.48))), count=n*copies, w=wide/copies;
    const runs=max(1,round(count/5)), size=min(w/2.17,half*1.12), tall=min(half*1.05,1.25*size), soft=1.5/size;
    return q=>{
      const j=round(q.x/w), i=q.i*copies+j, t=mod(i*runs/count+0.596,1);
      const x=(q.x-j*w)/size, y=q.lat/tall, h=abs(x), k=abs(y);
      const pinch=clip((t-0.47)*4.66), split=clip((t-0.38)*5.6), a=1-0.5*pinch;
      const d=hypot((h-0.56*pinch)/a,y/(0.94-0.38*pinch));
      let ink=mix(bg,dim,cover(d-0.92,soft));
      ink=mix(ink,b,cover(abs(d-0.91)-0.07,soft));
      if (t<0.2 || t>0.665) {
        const l=hypot(h-0.56*pinch,y), radius=t<0.2?0.44:0.278;
        if(l<radius) return l<radius*0.61?glow(pale):mix(b,pale,0.62);
        return ink;
      }
      const pole=hypot(h-0.72,y);
      if(pole<max(0.1,soft*0.52)) return glow(pale);
      if (h<0.71) {
        const bow=0.52*(1-(h/0.72)**2);
        if(min(abs(k-bow),k)<max(0.035,soft*0.34)) ink=mix(b,pale,0.11);
      }
      const v=abs(mod(y,0.54)-0.27);
      const dx=h-0.37*split-0.20*clip((0.33-t)*6)*sin(11*y);
      const gap=split>0.2 ? abs(dx+v*0.88) : abs(abs(dx)-v*0.89);
      if(k<0.53 && gap<max(0.081,soft*0.56)) return pale;
      return ink;
    };
  },
};
export default { mitourmaline:tourmaline, mimitosis:mitosis };
