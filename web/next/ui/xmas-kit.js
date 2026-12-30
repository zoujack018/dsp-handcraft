// 节日布景共用的几样小工具：随机数、放动画、扔一粒东西出去。圣诞的在 xmas-scene.js，跨年的在 newyear.js
export const F = (v) => Math.round(v * 100) / 100;
export const dark = () => document.documentElement.getAttribute('data-theme') === 'dark';
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const rng = (seed) => { let q = (seed * 48271 + 11) % 2147483647 || 7; for (let i = 0; i < 3; i++) q = (q * 16807) % 2147483647; return () => (q = (q * 16807) % 2147483647) / 2147483647; };
export const any = (a, b) => a + Math.random() * (b - a);
/** 放一段动画；系统要少动画时不放 */
export const play = (el, frames, ms, o = {}) => (el && !still() ? el.animate(frames, { duration: ms, easing: 'cubic-bezier(.3, .7, .3, 1)', ...o }) : null);
export const drop = (host, cls, style = '') => { host.insertAdjacentHTML('beforeend', `<b class="${cls}" style="${style}"></b>`); return host.lastElementChild; };
/** 临时放出去的一粒东西（烟、雪块、糖）：放完就撤 */
export const toss = (host, cls, style, frames, ms, o) => { if (still()) return; const e = drop(host, cls, style); play(e, frames, ms, { fill: 'both', ...o }).onfinish = () => e.remove(); };
export const sway = (el, deg, ms = 900) => play(el, [0, -1, 0.8, -0.55, 0.35, -0.15, 0].map((k) => ({ transform: `rotate(${F(k * deg)}deg)` })), ms, { easing: 'ease-in-out' });
export const hop = (el, up = 14, ms = 620) => play(el, [{ transform: 'none' }, { transform: 'scale(1.06, .92)', offset: 0.18 }, { transform: `translateY(${-up}px) scale(.97, 1.04)`, offset: 0.5 }, { transform: 'scale(1.05, .94)', offset: 0.82 }, { transform: 'none' }], ms, { easing: 'ease-in-out' });
/** 摆件的一张图：白天、夜里各一张叠着，换深浅色时淡过去 */
export const art = (n) => `<u class="im ${n}"></u>`;
