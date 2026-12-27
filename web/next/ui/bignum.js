// 大数字（目标块的每分钟，panel.js 的 targetBlock）点进去改：
// - 照平常那样改（点哪光标在哪，退格删一位；用户 12/19：点进去全选的话一删就全没了，不要）；
// - 边打边缩放：字号照现在写的这串数重算（同 panel.js 的 bigSize，总宽不出框），加号的高度跟着挪（用户：打 6000 伸出框外、点别处才变小，不行）；
// - 不要下划线，也不要浏览器那根比数字高一截的光标：原生光标藏起来，在光标处画一根和数字一样高的细线（.nx-caret）；
// - 只收数字、逗号、小数点。按回车、点别处才算改好，各页自己听 focusout（同以前）；
// - 改成空的、0、认不出的数（1.5.2）就放回原来的数；按 Esc 也是放回原来的、不改
import { bigSize, plusTop } from './panel.js';
import { num } from '../lib/format.js';

const SEL = '.nx-big[contenteditable]';

/** 页面开头调一次 */
export function wireBigNumber() {
  let caret = null, was = '';
  const valid = (t) => Number(t.replace(/[,\s]/g, '')) > 0;
  const restore = (el) => { el.textContent = was; fit(el); };
  const box = (el) => el.closest('.nx-tin');
  const place = () => {
    const el = document.activeElement;
    if (!el?.matches?.(SEL)) return;
    const s = getSelection(), tin = box(el);
    if (!tin) return;
    if (!caret || caret.parentNode !== tin) { caret?.remove(); caret = Object.assign(document.createElement('i'), { className: 'nx-caret' }); caret.setAttribute('aria-hidden', 'true'); tin.append(caret); }
    caret.hidden = !s.rangeCount || !s.isCollapsed;
    if (caret.hidden) return;
    const t = tin.getBoundingClientRect(), b = el.getBoundingClientRect();
    let x = s.getRangeAt(0).getBoundingClientRect().left;
    if (!x) x = el.textContent ? b.right : b.left; // 空的、或者光标落在元素边上时量不到：放在字的末尾 / 开头
    const z = parseFloat(getComputedStyle(el).fontSize);
    caret.style.left = `${(x - t.left).toFixed(2)}px`;
    caret.style.top = `${(b.bottom - t.top - z * 0.72).toFixed(2)}px`;
    caret.style.height = `${(z * 0.72).toFixed(2)}px`;
    caret.style.width = `${Math.max(2, z * 0.02).toFixed(2)}px`;
    // 重新闪：光标一动就先亮着
    caret.style.animation = 'none';
    void caret.offsetWidth;
    caret.style.animation = '';
  };
  // 字号照现在这串数重算，加号跟着挪。按回车以后会加上千位逗号（6100 → 6,100）：照加了逗号的那串定大小，改好时不再跳一下
  const fit = (el) => {
    const t = el.textContent || '0', v = Number(t.replace(/,/g, '')), sec = el.closest('.nx-target');
    const z = Math.min(bigSize(t), v > 0 ? bigSize(num(v)) : Infinity);
    if (!sec) return;
    sec.style.setProperty('--z', `${z}px`);
    const more = sec.querySelector('.nx-pm[data-act="more"]');
    if (more) more.style.top = `${plusTop(z, parseFloat(sec.style.getPropertyValue('--dy')) || 0)}px`;
  };
  // 只收数字、逗号、小数点；换行不要（Shift+回车也不行）。打的别的字不进去；贴进来的去掉空格（「1 200」→ 1200），
  // 还有别的字（「1e3」「-60」「60 个」）就整段不要、原来的数不动——去掉字母会变成另一个数（13、60），玩家看不出来（Astra 12/19）
  document.addEventListener('beforeinput', (e) => {
    if (!e.target.matches?.(SEL) || !e.inputType.startsWith('insert')) return;
    if (/Paragraph|LineBreak/.test(e.inputType)) return e.preventDefault();
    const raw = e.data ?? e.dataTransfer?.getData('text/plain') ?? '', ok = raw.replace(/\s/g, '');
    if (!/^[\d.,]*$/.test(ok)) return e.preventDefault();
    if (ok === raw) return;
    e.preventDefault();
    if (ok) document.execCommand('insertText', false, ok);
  });
  document.addEventListener('input', (e) => {
    if (!e.target.matches?.(SEL)) return;
    fit(e.target);
    requestAnimationFrame(place);
  });
  document.addEventListener('selectionchange', place);
  document.addEventListener('focusin', (e) => { if (e.target.matches?.(SEL)) { was = e.target.textContent; requestAnimationFrame(place); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.matches?.(SEL)) { restore(e.target); e.target.blur(); } });
  document.addEventListener('focusout', (e) => {
    if (!e.target.matches?.(SEL)) return;
    caret?.remove();
    caret = null;
    if (!valid(e.target.textContent)) restore(e.target);
  });
}
