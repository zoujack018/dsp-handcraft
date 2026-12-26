import{a as r,b,c as p,e as W,g as F,h as T,i as j,j as q,k as B}from"./c-2L3B2WCC.js";import{a as V,c as k}from"./c-FEWCPKPK.js";import{a as n}from"./c-FO6YHNHF.js";import"./c-DEBCWZ7Q.js";import"./c-ZECQIKUZ.js";import{b as H,d as a}from"./c-HAGGREZ7.js";import"./c-UXYOOXS5.js";function Q(s,{zoom:l="",need:h=null}={}){let o=s.levels>1?`\u8FD9\u4E00\u53E0\uFF08${s.levels} \u5C42\uFF09\u6BCF\u5206\u949F`:"\u4E00\u53F0\u6BCF\u5206\u949F",w=c=>a`<li class="gn-mc-row">${c.n?k(c.n):a`<span class="gn-mc-nob"></span>`}<span class="gn-mc-n bl">${c.name}</span><span class="gn-mc-d bl">${c.into?`\u4ECE${c.sides}\u53D6`:`\u653E\u5230${c.sides}`}，臂长 ${c.arm}</span><span class="gn-mc-io bl">${c.into?"\u8FDB":"\u51FA"}</span><span class="gn-mc-v num bl">${n(c.rate,2)}</span></li>`,v=[s.sorters.length?`\u5206\u62E3\u5668\uFF1A${s.sorters.join("\u3001")}`:"",s.belts.length?`\u5E26\u5B50\uFF1A${s.belts.join("\u3001")}`:""].filter(Boolean).join("\uFF0C");return a`<section class="gn-pw gn-dt">${r(`${s.name} ${s.tag}`)}
<div class="gn-mc-sub"><span class="bl">${s.factory}</span><span class="bl">这组 ${n(s.count)} 台</span></div>
${b(o)}${l?a`<div class="gn-mc-zoom">${H(l)}</div>`:""}
<ul class="gn-mc-rows">${s.rows.map(w)}</ul>
<ul class="gn-dt-kvs">${p("\u505A\u4E00\u6B21",n(s.time,2),"\u79D2")}${p("\u8FD9\u7EC4\u4E00\u5171\u51FA",n(s.total,1),"/ \u5206")}${h!=null?p("\u8FD9\u6761\u7EBF\u8981",n(h,1),"/ \u5206"):""}</ul>
${v?a`<p class="gn-pw-f bl">${v}</p>`:""}</section>`}function A(s,l,h){let m=t=>l>1?t/(l-1)*216:0,L=t=>20+104*(1-t/Math.max(1,h)),Z="",i=[];s.forEach((t,e)=>{let $=+m(t.at).toFixed(1),g=+L(t.v).toFixed(1);Z+=e?`H${$}V${g}`:`M${$} ${g}`;let u=s[e+1];u&&t.v>0&&i.push({cx:($+m(u.at))/2,w:m(u.at)-$,py:g,v:t.v})});let x=i.reduce((t,e)=>!t||e.v>t.v?e:t,null),O=i.filter(t=>t===x||t.w>=26),M=[];for(let t of[...O].sort((e,$)=>e===x?-1:$===x?1:$.w-e.w))M.some(e=>Math.abs(e.cx-t.cx)<30&&Math.abs(e.py-t.py)<16)||M.push(t);let S=M.map(t=>`<text class="gn-fl-t" x="${Math.min(202,Math.max(14,t.cx)).toFixed(1)}" y="${(t.py-7).toFixed(1)}">${n(t.v,1)}</text>`).join("");return`<svg class="gn-fl" width="216" height="132" viewBox="0 0 216 132" aria-hidden="true"><path class="gn-fl-b" d="M0 124H216"/><path class="gn-fl-l" d="${Z}"/>${S}</svg>`}function R(s){let l=`\u6700\u591A\u7684\u4E00\u6BB5 ${n(s.max,1)}${s.cap?`\uFF0C\u8FD9\u6761\u5E26\u80FD\u8FD0 ${n(s.cap)}`:""}`;return a`<section class="gn-pw gn-dt">${r(s.name,s.n?`${s.n} \u53F7\u7EBF`:"")}
<ul class="gn-dt-kvs">${p("\u8FD9\u4E00\u6BB5",`L${s.z+1}\uFF0C${n(s.cells)} \u683C`)}${p("\u4ECE\u54EA\u6765",s.from)}${p("\u5230\u54EA\u53BB",s.to)}${p("\u65B9\u5411",`${s.head} \u5230 ${s.tail}`)}</ul>
${s.max>0?a`${b("\u4E00\u8DEF\u8FD0\u591A\u5C11","\u4E2A / \u5206\u949F")}<div class="gn-fl-box" style="--c:${s.n?V(s.n):"var(--ink)"}">${H(A(s.flow,s.length,s.max))}<div class="gn-fl-x"><span class="bl">起点</span><span class="bl">终点</span></div></div>`:""}
<p class="gn-pw-f bl">${s.max>0?a`${l}<br>`:""}图上只亮这一条，再点一下放开</p></section>`}var y=(s,l)=>a`<g transform="translate(${s} ${l})">
<path fill="var(--paper)" d="M0 0q-5 0-5 6v25l-7-8q-4-4-8 0t0 7l13 20v7h30v-6q7-9 7-18V22q0-7-8-6-1-6-9-4-3-6-9-3V5Q4 0 0 0Z"/>
<path d="M4 9v11m9-8v10m9-6v8M-11-2l-6-6M0-7v-9m10 14 7-7"/><path class="solid" d="M-9 55h34v9H-9Z"/></g>`,d=(s,l,h,o)=>a`<li><h3>${l}<span class="num">0${s}</span></h3>
<svg viewBox="0 0 232 158" aria-hidden="true">${h}</svg><p>${o}</p></li>`,J=()=>a`<section class="gn-pw gn-guide">
${r("\u600E\u4E48\u8D34\u8FDB\u6E38\u620F")}
<ol>
${d(1,"\u6253\u5F00\u84DD\u56FE\u5E93",a`
<path class="secondary" d="M12 68H220L231 114v26H1v-26ZM1 114h230"/>
${["I","O","P"].map((s,l)=>a`<g transform="translate(${44+l*72} ${l===1?99:88})">
<path fill="var(--paper)" d="M-25-24H25L32 9V22H-32V9Z"/><path d="M-32 9H32"/>
<path class="${l===1?"solid":""}" d="M-25-24H25L27 3H-27Z"/><text class="key ${l===1?"reverse":""}" y="-3">${s}</text></g>`)}
<path class="solid" d="M105 8h22v27h13l-24 26-24-26h13Z"/><path d="M84 39l-9-9m73 9 9-9"/>`,"\u7814\u7A76\u300C\u6279\u91CF\u5EFA\u9020\u300D\u540E\uFF0C\u590D\u5236\u5B8C\u6574\u7684\u84DD\u56FE\u4EE3\u7801\uFF0C\u56DE\u5230\u6E38\u620F\u6309\u5B57\u6BCD O \u6216\u6570\u5B57 0\u3002")}
${d(2,"\u65B0\u5EFA\u7A7A\u84DD\u56FE",a`
<g class="secondary"><path d="M1 28H231M1 104H231M67 40v49M22 78l25-31M40 78 15 47"/>
<circle cx="19" cy="80" r="7"/><circle cx="43" cy="80" r="7"/>
<path d="M171 42h12l10 4 10-4h12v40h-12l-10 4-10-4h-12ZM193 46v40m9-10h17m-8-9v18"/></g>
<path d="M91 40h29l13 13v39H91ZM120 40v13h13M103 69h20m-10-10v20"/><path class="solid" d="M83 102h58v3H83Z"/>${y(123,86)}`,"\u70B9\u5DE6\u4E0A\u89D2\u526A\u5200\u53F3\u8FB9\u7684\u7B2C\u4E00\u4E2A\u6309\u94AE\uFF08\u7EB8\u5F20\u52A0\u53F7\uFF09\u3002")}
${d(3,"\u7C98\u8D34\u4EE3\u7801",a`
<path class="secondary" d="M1 28H231M1 80H231M86 39h58v30H86Z"/>
<text x="41" y="59">代码分享</text><text x="115" y="59">复制</text>
<path class="solid" d="M156 39h74v30h-74Z"/><text class="reverse" x="193" y="59">粘贴</text>
<path d="M12 96h22l9 9v30H12ZM34 96v9h9M18 108h11m-11 7h19m-19 7h19M50 114h76l41-40-12 4m12-4-4 12"/>${y(196,78)}`,"\u5355\u51FB\u521A\u5EFA\u7684\u7A7A\u84DD\u56FE\uFF0C\u5728\u53F3\u4FA7\u300C\u4EE3\u7801\u5206\u4EAB\u300D\u4E00\u884C\u70B9\u300C\u590D\u5236\u300D\u53F3\u8FB9\u7684\u300C\u7C98\u8D34\u300D\u3002")}
${d(4,"\u4FDD\u5B58\u84DD\u56FE",a`
<path d="M5 6h124l19 19v86H5ZM129 6v19h19"/><text x="64" y="29">包含设施</text>
<path class="secondary" d="M16 43h112M16 95h72M25 43v14h20V43m16 0v14h20V43m16 0v14h20V43M25 95V81h20v14m16 0V81h20v14M17 69h110"/>
<path class="solid" d="M103 57h125v33H103Z"/><text class="reverse" x="165" y="79">保存更改</text>${y(181,93)}`,"\u6838\u5BF9\u53F3\u4FA7\u300C\u5305\u542B\u8BBE\u65BD\u300D\u7684\u6570\u91CF\uFF0C\u518D\u70B9\u53F3\u4E0B\u89D2\u300C\u4FDD\u5B58\u66F4\u6539\u300D\u3002")}
</ol>
<p class="gn-pw-f">如果选中的是旧蓝图，保存后会覆盖它。</p>
<p>双击保存好的蓝图，在星球上选位置建造。</p></section>`;export{W as ROLE,T as STATION_FLAGS,F as STATION_SETS,j as capOptions,J as importGuide,Q as machineDetail,R as routeDetail,q as stationDetail,B as stationSliders};
