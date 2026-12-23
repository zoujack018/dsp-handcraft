// 拼 HTML 的小工具。组件都是「数据 → HTML 字符串」的纯函数：打包时在 Node 里先画好写进页面（首屏不等脚本），页面里也能直接用。
// html`…${x}…`：插进去的值默认转义；要插另一段 HTML，用 html`` 拼出来的或 raw()。数组逐个拼起来，null、undefined、false 不出字。
class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
/** 已经是 HTML 的字符串（自己拼的、不含外来的字），原样插进去 */
export const raw = (s) => new Safe(String(s));
const put = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : v == null || v === false ? '' : esc(v));
/** 写进 innerHTML 的都过这一道：html`` 和 raw() 的原样，普通字符串一律转义（报错原文、物品名、配方名可能来自别人的链接和蓝图） */
export const inner = (h) => put(h);
export const html = (strings, ...vals) => new Safe(strings.reduce((out, s, i) => out + s + (i < vals.length ? put(vals[i]) : ''), ''));
