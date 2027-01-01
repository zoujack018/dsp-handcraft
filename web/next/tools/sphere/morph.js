// 把一块页面改成新的样子，只动不一样的地方：按钮、滑杆、取色窗、画好的小图都还是原来那个，点到一半、拖到一半、开着窗都不会断
export function morph(box, text) {
  const t = document.createElement('template');
  t.innerHTML = text;
  children(box, t.content);
}
function children(old, want) {
  const all = [...want.childNodes];
  all.forEach((n, i) => { const o = old.childNodes[i]; if (!o) old.append(n); else if (o.nodeName !== n.nodeName) o.replaceWith(n); else same(o, n); });
  while (old.childNodes.length > all.length) old.lastChild.remove();
}
function same(o, n) {
  if (o.nodeType !== 1) { if (o.data !== n.data) o.data = n.data; return; }
  for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
  // 正开着的取色窗先不变灰，关了再说
  for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value && !(name === 'disabled' && o.type === 'color' && o === document.activeElement)) o.setAttribute(name, value);
  // 玩家正在用的、正按着的那个输入框，里面的值不去碰
  if (o.nodeName === 'INPUT' && o.type !== 'file' && o !== document.activeElement && !o.matches(':active') && o.value !== n.value) o.value = n.value;
  children(o, n);
}
