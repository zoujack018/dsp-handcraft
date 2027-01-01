import{a as v,b as Z,c as h,e as S,g as T,h as W,i as q,j as A,k as B}from"./c-VUG5D2VZ.js";import{a as w}from"./c-ASYN6OEW.js";import{a as p,c as F}from"./c-75II374R.js";import{b as m}from"./c-FWN663N3.js";import"./c-I7BNSSJX.js";import{b as y,d as a}from"./c-HAGGREZ7.js";import"./c-KGMVKYAJ.js";import"./c-VHNSBD2M.js";function z(s,{zoom:l="",need:n=null}={}){let r=s.levels>1?`\u8FD9\u4E00\u53E0\uFF08${s.levels} \u5C42\uFF09\u6BCF\u5206\u949F`:"\u4E00\u53F0\u6BCF\u5206\u949F",$=e=>a`<li class="gn-mc-row"><span class="gn-mc-ic" style="--c:${e.n?w(e.n):"var(--ink)"}">${m(e.name,32)}</span><span class="gn-mc-n bl">${e.name}</span><span class="gn-mc-d bl">${e.into?`\u4ECE${e.sides}\u53D6`:`\u653E\u5230${e.sides}`}，臂长 ${e.arm}</span><span class="gn-mc-io bl">${e.into?"\u8FDB":"\u51FA"}</span><span class="gn-mc-v num bl">${p(e.rate,2)}</span></li>`,x=[s.sorters.length?`\u5206\u62E3\u5668\uFF1A${s.sorters.join("\u3001")}`:"",s.belts.length?`\u5E26\u5B50\uFF1A${s.belts.join("\u3001")}`:""].filter(Boolean).join("\uFF0C");return a`<section class="gn-pw gn-dt">${v(`${s.name} ${s.tag}`,"",m(s.name))}
<div class="gn-mc-sub"><span class="bl">${s.factory}</span><span class="bl">这组 ${p(s.count)} 台</span></div>
${Z(r)}${l?a`<div class="gn-mc-zoom">${y(l)}</div>`:""}
<ul class="gn-mc-rows">${s.rows.map($)}</ul>
<ul class="gn-dt-kvs">${h("\u505A\u4E00\u6B21",p(s.time,2),"\u79D2")}${h("\u8FD9\u7EC4\u4E00\u5171\u51FA",p(s.total,1),"/ \u5206")}${n!=null?h("\u8FD9\u6761\u7EBF\u8981",F(n),"/ \u5206"):""}</ul>
${x?a`<p class="gn-pw-f bl">${x}</p>`:""}</section>`}function D(s,l,n,r=[]){let d=t=>l>1?t/(l-1)*216:0,j=t=>20+104*(1-t/Math.max(1,n)),k="",M=[];s.forEach((t,c)=>{let o=+d(t.at).toFixed(1),H=+j(t.v).toFixed(1);k+=c?`H${o}V${H}`:`M${o} ${H}`;let b=s[c+1];b&&t.v>0&&M.push({cx:(o+d(b.at))/2,w:d(b.at)-o,py:H,v:t.v})});let g=M.reduce((t,c)=>!t||c.v>t.v?c:t,null),L=M.filter(t=>t===g||t.w>=26),u=[];for(let t of[...L].sort((c,o)=>c===g?-1:o===g?1:o.w-c.w))u.some(c=>Math.abs(c.cx-t.cx)<30&&Math.abs(c.py-t.py)<16)||u.push(t);let O=u.map(t=>`<text class="gn-fl-t" x="${Math.min(202,Math.max(14,t.cx)).toFixed(1)}" y="${(t.py-7).toFixed(1)}">${p(t.v,1)}</text>`).join("");return`<svg class="gn-fl" width="216" height="132" viewBox="0 0 216 132" aria-hidden="true">${r.map(t=>`<path class="gn-fl-p" d="M${d(t).toFixed(1)} 20V124"/>`).join("")}<path class="gn-fl-b" d="M0 124H216"/><path class="gn-fl-l" d="${k}"/>${O}</svg>`}function J(s,{all:l=!1}={}){let n=`\u6700\u591A\u7684\u4E00\u6BB5 ${p(s.max,1)}${s.cap>=s.max?s.pilers.length?`\uFF0C\u90A3\u4E00\u6BB5\u80FD\u8FD0 ${p(s.cap)}`:`\uFF0C\u8FD9\u6761\u5E26\u80FD\u8FD0 ${p(s.cap)}`:""}`,r=$=>Math.min(100*(1-8/216),Math.max(800/216,100*$/Math.max(1,s.length-1)));return a`<section class="gn-pw gn-dt">${v(s.name,s.n?`${s.n} \u53F7\u7EBF`:"",s.item?m(s.name):"")}
<ul class="gn-dt-kvs">${h("\u957F\u5EA6",`${s.floors.map($=>`L${$+1}`).join("\u3001")}\uFF0C${p(s.length)} \u683C`)}${h("\u4ECE\u54EA\u6765",s.from)}${h("\u5230\u54EA\u53BB",s.to)}${h("\u65B9\u5411",`${s.head} \u5230 ${s.tail}`)}</ul>
${s.max>0?a`${Z("\u4E00\u8DEF\u8FD0\u591A\u5C11","\u4E2A / \u5206\u949F")}<div class="gn-fl-box" style="--c:${s.n?w(s.n):"var(--ink)"}">${y(D(s.flow,s.length,s.max,s.pilers))}${s.pilers.length?a`<div class="gn-fl-pi">${s.pilers.map($=>a`<span style="left:${r($).toFixed(1)}%" title="自动集装机">${m("\u81EA\u52A8\u96C6\u88C5\u673A",16)}</span>`)}</div>`:""}<div class="gn-fl-x"><span class="bl">起点</span><span class="bl">终点</span></div></div>`:""}
<p class="gn-pw-f bl">${s.max>0?a`${n}<br>`:""}${l?"\u56FE\u4E0A\u540C\u6837\u7684\u8D27\u4E00\u8D77\u4EAE\uFF0C\u518D\u70B9\u4E00\u4E0B\u653E\u5F00":"\u56FE\u4E0A\u53EA\u4EAE\u8FD9\u4E00\u6761\uFF0C\u518D\u70B9\u4E00\u4E0B\u653E\u5F00"}</p></section>`}var V=(s,l)=>a`<g transform="translate(${s} ${l})">
<path fill="var(--paper)" d="M0 0q-5 0-5 6v25l-7-8q-4-4-8 0t0 7l13 20v7h30v-6q7-9 7-18V22q0-7-8-6-1-6-9-4-3-6-9-3V5Q4 0 0 0Z"/>
<path d="M4 9v11m9-8v10m9-6v8M-11-2l-6-6M0-7v-9m10 14 7-7"/><path class="solid" d="M-9 55h34v9H-9Z"/></g>`,i=(s,l,n,r)=>a`<li><h3>${l}<span class="num">0${s}</span></h3>
<svg viewBox="0 0 232 158" aria-hidden="true">${n}</svg><p>${r}</p></li>`,K=()=>a`<section class="gn-pw gn-guide">
${v("\u600E\u4E48\u8D34\u8FDB\u6E38\u620F")}
<ol>
${i(1,"\u6253\u5F00\u84DD\u56FE\u5E93",a`
<path class="secondary" d="M12 68H220L231 114v26H1v-26ZM1 114h230"/>
${["I","O","P"].map((s,l)=>a`<g transform="translate(${44+l*72} ${l===1?99:88})">
<path fill="var(--paper)" d="M-25-24H25L32 9V22H-32V9Z"/><path d="M-32 9H32"/>
<path class="${l===1?"solid":""}" d="M-25-24H25L27 3H-27Z"/><text class="key ${l===1?"reverse":""}" y="-3">${s}</text></g>`)}
<path class="solid" d="M105 8h22v27h13l-24 26-24-26h13Z"/><path d="M84 39l-9-9m73 9 9-9"/>`,"\u7814\u7A76\u300C\u6279\u91CF\u5EFA\u9020\u300D\u540E\uFF0C\u590D\u5236\u5B8C\u6574\u7684\u84DD\u56FE\u4EE3\u7801\uFF0C\u56DE\u5230\u6E38\u620F\u6309\u5B57\u6BCD O \u6216\u6570\u5B57 0\u3002")}
${i(2,"\u65B0\u5EFA\u7A7A\u84DD\u56FE",a`
<g class="secondary"><path d="M1 28H231M1 104H231M67 40v49M22 78l25-31M40 78 15 47"/>
<circle cx="19" cy="80" r="7"/><circle cx="43" cy="80" r="7"/>
<path d="M171 42h12l10 4 10-4h12v40h-12l-10 4-10-4h-12ZM193 46v40m9-10h17m-8-9v18"/></g>
<path d="M91 40h29l13 13v39H91ZM120 40v13h13M103 69h20m-10-10v20"/><path class="solid" d="M83 102h58v3H83Z"/>${V(123,86)}`,"\u70B9\u5DE6\u4E0A\u89D2\u526A\u5200\u53F3\u8FB9\u7684\u7B2C\u4E00\u4E2A\u6309\u94AE\uFF08\u7EB8\u5F20\u52A0\u53F7\uFF09\u3002")}
${i(3,"\u7C98\u8D34\u4EE3\u7801",a`
<path class="secondary" d="M1 28H231M1 80H231M86 39h58v30H86Z"/>
<text x="41" y="59">代码分享</text><text x="115" y="59">复制</text>
<path class="solid" d="M156 39h74v30h-74Z"/><text class="reverse" x="193" y="59">粘贴</text>
<path d="M12 96h22l9 9v30H12ZM34 96v9h9M18 108h11m-11 7h19m-19 7h19M50 114h76l41-40-12 4m12-4-4 12"/>${V(196,78)}`,"\u5355\u51FB\u521A\u5EFA\u7684\u7A7A\u84DD\u56FE\uFF0C\u5728\u53F3\u4FA7\u300C\u4EE3\u7801\u5206\u4EAB\u300D\u4E00\u884C\u70B9\u300C\u590D\u5236\u300D\u53F3\u8FB9\u7684\u300C\u7C98\u8D34\u300D\u3002")}
${i(4,"\u4FDD\u5B58\u84DD\u56FE",a`
<path d="M5 6h124l19 19v86H5ZM129 6v19h19"/><text x="64" y="29">包含设施</text>
<path class="secondary" d="M16 43h112M16 95h72M25 43v14h20V43m16 0v14h20V43m16 0v14h20V43M25 95V81h20v14m16 0V81h20v14M17 69h110"/>
<path class="solid" d="M103 57h125v33H103Z"/><text class="reverse" x="165" y="79">保存更改</text>${V(181,93)}`,"\u6838\u5BF9\u53F3\u4FA7\u300C\u5305\u542B\u8BBE\u65BD\u300D\u7684\u6570\u91CF\uFF0C\u518D\u70B9\u53F3\u4E0B\u89D2\u300C\u4FDD\u5B58\u66F4\u6539\u300D\u3002")}
</ol>
<p class="gn-pw-f">如果选中的是旧蓝图，保存后会覆盖它。</p>
<p>双击保存好的蓝图，在星球上选位置建造。</p></section>`;export{S as ROLE,W as STATION_FLAGS,T as STATION_SETS,q as capOptions,K as importGuide,z as machineDetail,J as routeDetail,A as stationDetail,B as stationSliders};
