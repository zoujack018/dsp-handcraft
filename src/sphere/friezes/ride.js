// 四面信号旗。画稿的单位是一格，十五度宽时正好二十格高。
import { tile } from '../frieze.js';
import { byLight, baseOf, chosen, light } from '../colors.js';
import { mix, shade } from '../paint.js';

const { abs, min, max, cos, PI } = Math;
const hues = (line,...tones) => ({line,tones});
const paper = [255,255,255];
function inks(p) {
  const [a,b,c] = byLight(p), [d,e,f] = byLight(baseOf(p)).map(light);
  if (p.real) return [a,b,c];
  return [chosen(p,a) ? a : shade(a,min(1,53/max(1,d))),
    chosen(p,b) ? b : e<100 ? mix(b,paper,(100-e)/(255-e)) : shade(b,min(1,155/e)),
    chosen(p,c) ? c : mix(c,paper,(211-f)/(255-f || 1))];
}

// 别用整条底色。每面旗有自己的四条边，带子拉宽时换成一高一低。
function flag(wide,half,i) {
  const w = min(wide-5.6,2.05*half,42), h = min(half,w*0.53);
  return { w, h, y: (half-h)*cos(i*PI/2), tilt: min(1.75,h*0.18) };
}
const rdsignal = {
  name: '旗语传情', fit:[8,16], every:4, most:20,
  hues:hues([20,30,46],[12,59,146],[228,37,43],[255,212,16]),
  make:tile(({s,P,n,i,half})=>{
    const wide = 360/n, {w,h,y,tilt} = flag(wide,half,i), next = flag(wide,half,i+1);
    const point = (x,z) => P([(z - (x>w/2+0.01 ? 0 : tilt*(z-y)/h*(x/w+0.5)))/half, 0.5+x/wide]);
    const cols = Math.ceil(w/24), rows = Math.ceil(h/12);
    for (let k=0;k<cols;k++) for(let j=0;j<rows;j++){
      const x = w*(k/cols-0.5), z = y+h*(2*j/rows-1), X = x+w/cols, Z = z+2*h/rows;
      s.face([point(x,z),point(X,z),point(X,Z),point(x,Z)],{color:0,line:'line',euler:false});
    }
    s.line(s.node(point(w/2,y+h)),s.node(point(wide-w/2,next.y+h)),{color:'line',euler:true});
  },null),
  look(p,{wide,half}){
    const [blue,red,yellow] = inks(p), black = shade(blue,0.24), plain = mix(yellow,paper,0.94);
    return q=>{
      const {w,h,y,tilt} = flag(wide,half,q.i), a = 2*q.x/w, b = (q.lat-y)/(h-tilt*(a+1)/2);
      // 从左到右读 L、O、V、E。中间两面都用斜线，别把 O 的上下涂反了。
      const c = [a*b<0 ? yellow : black, a+b>0 ? red : yellow, abs(abs(a)-abs(b))<0.29 ? red : plain, b>0 ? blue : red][(q.i+1)%4];
      return shade(c,0.93+0.1*cos(PI*(a+0.36)));
    };
  },
};

export default {rdsignal};
