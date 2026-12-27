// 数字字体（tokens.css 的 --font-num）一个数字有几个字高宽：Mac 的 DIN 0.48，Windows 的 Bahnschrift 0.52 多。
// 大数字照它定字号，两边都不出框、不压到旁边的加减按钮（用户 12/25「有一点点遮挡在多位数的时候」「数字居中不能超过」）
let w = 0;
/** 量一次就记住；Node 里（打包时先画一遍、跑测试）量不了，照 0.48 */
export function digitW() {
  if (w) return w;
  if (typeof document === 'undefined') return 0.48;
  const pen = document.createElement?.('canvas')?.getContext?.('2d');
  if (!pen) return (w = 0.48);
  pen.font = `700 100px ${getComputedStyle(document.documentElement).getPropertyValue('--font-num')}`;
  const v = pen.measureText('00000000').width / 800;
  return (w = v > 0.3 && v < 1 ? v : 0.48);
}
/** 一串数有几个字高宽：逗号、小数点算半个数字 */
export const numEm = (text) => [...String(text)].reduce((n, ch) => n + (/\d/.test(ch) ? 1 : ch === ',' || ch === '.' ? 0.5 : 1.04), 0) * digitW();
