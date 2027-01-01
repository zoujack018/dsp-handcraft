// 小图形：线条、跟字一个颜色（样式在 base.css 的 .nx-g）。路径照样图 out/redesign-1217/kit.mjs：
// 下拉小箭头 7×4（chev）、删掉的 ×（7×7）、加减号（12）、按钮里往前的箭头（21 长）。viewBox 四边多留 1，线宽露在外面也不被裁
import { raw } from './html.js';

const svg = (cls, w, h, d) => raw(`<svg class="nx-g ${cls}" width="${w + 2}" height="${h + 2}" viewBox="-1 -1 ${w + 2} ${h + 2}" aria-hidden="true"><path d="${d}"/></svg>`);
export const chev = () => svg('nx-chev', 7, 4, 'M0 0l3.5 4l3.5-4');
export const cross = () => svg('nx-x', 7, 7, 'M0 0l7 7m0-7l-7 7');
export const plus = (n = 12) => svg('nx-pmg', n, n, `M0 ${n / 2}h${n}M${n / 2} 0v${n}`);
export const minus = (n = 12) => svg('nx-pmg', n, n, `M0 ${n / 2}h${n}`);
export const go = () => svg('nx-go', 21, 14, 'M0 7h21m-7-7l7 7l-7 7');
/** 重新生成：转一圈的箭头 */
export const redo = () => raw('<svg class="nx-redo" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M11.5 7A4.5 4.5 0 1 1 9.8 3.5M10 1v3h-3"/></svg>');
/** 换一批：两头追着转一圈的箭头，放在「下一步」的右边 */
export const again = () => svg('nx-go nx-again', 20, 20, 'M18.5 8a9 9 0 0 0-16.2-2.6M1.5 12a9 9 0 0 0 16.2 2.6M2 .5v5h5M18 19.5v-5h-5');
/** 复制：两个叠着的方框（样图 kit.mjs 的 hot 里的 copy） */
export const copy = () => raw('<svg class="nx-g nx-go nx-copy" width="24" height="24" viewBox="-1 -1 24 24" aria-hidden="true"><path d="M6 6h16v16h-16z"/><path d="M1 17h-1v-17h17v1"/></svg>');
/** 放大镜：搜索（样图 kit.mjs 的 hot 里的 find：圈半径 7.5，柄从圈边往右下 7） */
export const find = () => svg('nx-go nx-glass', 20, 20, 'M15 7.5a7.5 7.5 0 1 1-15 0a7.5 7.5 0 1 1 15 0M13 13l7 7');
/** 打勾（检查过了的） */
export const check = () => svg('nx-ok', 11, 13.5, 'M0 9l4 4.5l7-9');
