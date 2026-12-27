// 蓝图生成器、蓝图预览器右上角的「分享」（分享链接：系统分享面板或复制），和图纸上点右键的「复制图片」（生成器还有「存为文件」）。
// 图片是图纸上现在显示的那张平面图（#drawing 里的大 SVG，照现在的层和样子）画成的 PNG：上面一行小字写这张图是什么和大小，右下角写网址。底色、线条照图纸自己的深蓝那套（SVG 里写死的颜色），不跟页面的深浅色。
// 做法：克隆 SVG，取景换回整张图，图里引用的 <symbol>、<pattern>（页面上别处的）抄进去，图标 <image> 取回来换成 data URI（取不到的去掉），
// 当图片画到 canvas 上，再写标题和网址，toBlob。上面几个纯函数（文件名、尺寸、换图标）不碰页面，测试直接引。
import { shareAllowed } from './handoff.js';

export const SITE = 'dspbp.com';
const PAPER = '#112f52';
const INK = '#e6f0ff';
const MARK = '#a1bcd8';
const SANS = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';

/** 显示「分享」、图纸的右键菜单吗：不看地址，本地文件也行；嵌在别的网页里（DSQ 那份、被 iframe 包着）、别的网站上的副本不显示 */
export function imageAllowed(loc, framed) {
  if (framed) return false;
  return loc?.protocol === 'file:' || shareAllowed(loc, false);
}

/** 图片的文件名：dspbp-<名字>.png（ext 换后缀，生成器「存为文件」是 .txt），去掉文件名里不能用的字符，空白换成 -，最长 60 个字 */
export function fileNameOf(name, ext = '.png') {
  const clean = [...String(name ?? '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, ' ').trim().replace(/\s+/g, '-')]
    .slice(0, 60)
    .join('')
    .replace(/^[.-]+|[.-]+$/g, '');
  return `dspbp-${clean || 'blueprint'}${ext}`;
}

/**
 * 图片的尺寸：图纸的取景 w × h（格）每格 cell 像素，上面留一行标题、下面留一行网址；整张最长边不超过 max，超过按比例缩。
 * 返回 { width, height, scale 每格几像素, top 标题那行高, bottom 网址那行高, font 标题字号 }（都是整数像素，scale 除外）
 */
export function imageLayout(w, h, { cell = 24, max = 4096 } = {}) {
  let scale = cell;
  const font = (s) => Math.max(14, Math.min(40, Math.round((w * s) / 40)));
  const size = (s) => {
    const f = font(s);
    const top = Math.round(f * 2.4);
    const bottom = Math.round(f * 1.8);
    return { width: Math.round(w * s), height: Math.round(h * s) + top + bottom, top, bottom, font: f };
  };
  let out = size(scale);
  const big = Math.max(out.width, out.height);
  if (big > max) {
    scale *= max / big;
    out = size(scale);
    // 字号有下限，缩完再差一点的再缩一次
    for (let i = 0; i < 4 && Math.max(out.width, out.height) > max; i++) {
      scale *= max / Math.max(out.width, out.height);
      out = size(scale);
    }
  }
  return { ...out, scale };
}

const IMAGE_RE = /<image\b[^>]*?\s(?:xlink:)?href="([^"]*)"[^>]*?(?:\/>|>\s*<\/image>)/g;

/** SVG 文字里 <image> 引的图片地址（去重，已经是 data: 的不算） */
export function imageHrefs(svgText) {
  const out = new Set();
  for (const m of svgText.matchAll(IMAGE_RE)) if (!m[1].startsWith('data:')) out.add(unescapeAttr(m[1]));
  return [...out];
}

/** 把 <image> 的地址换成 data URI（dataOf：地址 → data URI，没有的那个 <image> 去掉） */
export function inlineImages(svgText, dataOf) {
  return svgText.replace(IMAGE_RE, (tag, href) => {
    if (href.startsWith('data:')) return tag;
    const data = dataOf.get(unescapeAttr(href));
    if (!data) return '';
    return tag.replace(/(\s(?:xlink:)?href=")[^"]*"/, (_, pre) => `${pre}${data}"`);
  });
}
const unescapeAttr = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** 图里引用、自己里面却没有的 id（<use href="#…">、url(#…)）：页面上别处的（图标 symbol），抄一份进 <defs> */
function copyRefs(svg) {
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const have = (id) => svg.querySelector(`[id="${CSS.escape(id)}"]`) || defs.querySelector(`[id="${CSS.escape(id)}"]`);
  for (let round = 0; round < 3; round++) {
    const text = new XMLSerializer().serializeToString(svg) + new XMLSerializer().serializeToString(defs);
    const ids = new Set([...text.matchAll(/href="#([^"]+)"|url\(#([^)]+)\)/g)].map((m) => unescapeAttr(m[1] ?? m[2])));
    let added = false;
    for (const id of ids) {
      if (have(id)) continue;
      const el = document.getElementById(id);
      if (!el) continue;
      defs.append(el.cloneNode(true));
      added = true;
    }
    if (!added) break;
  }
  if (defs.childNodes.length) svg.prepend(defs);
}

async function dataUri(href) {
  const res = await fetch(new URL(href, document.baseURI));
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}

function loadImage(src) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('image'));
    img.src = src;
  });
}

/** 一行字放不下时截短加省略号 */
function fit(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  const cs = [...text];
  while (cs.length && ctx.measureText(`${cs.join('')}…`).width > width) cs.pop();
  return `${cs.join('')}…`;
}

/**
 * 画成 PNG（Blob）。svg：页面上那张图纸；box：整张图的取景 { x, y, width, height }（viewer.fullBox()）；title：上面那行字
 */
export async function renderImage({ svg, box, title }) {
  const clone = svg.cloneNode(true);
  clone.querySelectorAll('.route-hit').forEach((el) => el.remove()); // 点线路用的透明粗线
  const L = imageLayout(box.width, box.height);
  const drawW = L.width;
  const drawH = L.height - L.top - L.bottom;
  clone.removeAttribute('style');
  clone.removeAttribute('class');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  clone.setAttribute('width', String(drawW));
  clone.setAttribute('height', String(drawH));
  clone.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  copyRefs(clone);
  let text = new XMLSerializer().serializeToString(clone);
  const data = new Map();
  await Promise.all(
    imageHrefs(text).map(async (href) => {
      try {
        data.set(href, await dataUri(href));
      } catch {
        /* 取不到的图标去掉 */
      }
    }),
  );
  text = inlineImages(text, data);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  let blob;
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = L.width;
    canvas.height = L.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, L.width, L.height);
    ctx.drawImage(img, 0, L.top, drawW, drawH);
    const pad = Math.round(L.font * 0.8);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    ctx.font = `500 ${L.font}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(fit(ctx, title, L.width - pad * 2), pad, L.top / 2);
    ctx.fillStyle = MARK;
    ctx.font = `${Math.round(L.font * 0.8)}px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(SITE, L.width - pad, L.height - L.bottom / 2);
    blob = await new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('toBlob'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
  return blob;
}

/** 把画好的 PNG 存下来，文件名照 fileNameOf(name)（复制图片不成时的退路） */
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileNameOf(name);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** 复制图片：剪贴板写 PNG（ClipboardItem 在这一步同步建，值给 Promise，Safari 要这样）；不支持、被拒绝时改成下载。返回 'copy' / 'download' */
function copyImage(args) {
  const png = renderImage(args);
  png.catch(() => {}); // 画不出来由下面接着的 await 报
  let item;
  try {
    item = new ClipboardItem({ 'image/png': png });
  } catch {
    /* 没有 ClipboardItem：下面改成下载 */
  }
  return (async () => {
    try {
      await navigator.clipboard.write([item]);
      return 'copy';
    } catch {
      saveBlob(await png, args.name);
      return 'download';
    }
  })();
}

/**
 * 图纸上点右键的小菜单：「复制图片」（图片同 renderImage：上面一行标题、右下角网址），给了 save 的再加一项「存为文件」。
 * get() 返回 renderImage 要的那几样加 name（文件名用的名字），没有画好的图纸时返回 null，这时不拦，照浏览器原来的菜单。
 * 复制图片好了字变「已复制」（复制不了改成下载的变「已下载」），调 onShare('image')；存为文件：save() 存了返回 true，字变「已保存」；
 * 都是一秒后关掉。画不出来、存不了时关掉、控制台记一条。
 * 点别处、Esc、滚动、窗口失焦时关；键盘：上下键换项，回车、空格点，Esc 关了焦点回到图纸
 */
export function wireImageMenu(area, get, onShare, save) {
  let menu = null;
  const close = (refocus) => {
    if (!menu) return;
    const had = menu.contains(document.activeElement);
    clearTimeout(menu.timer);
    menu.remove();
    menu = null;
    for (const [type, fn] of offs) window.removeEventListener(type, fn, true);
    if (refocus || had) area.focus({ preventScroll: true });
  };
  const onDown = (e) => menu && !menu.contains(e.target) && close(false);
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
  };
  // 滚动在捕获阶段接（页面里哪一块滚都算）；blur 在捕获阶段也会收到页面元素的失焦，只认窗口自己的
  const onAway = (e) => (e.type === 'blur' ? e.target === window : !(e.target instanceof Node && menu?.contains(e.target))) && close(false);
  const offs = [['pointerdown', onDown], ['keydown', onKey], ['scroll', onAway], ['wheel', onAway], ['blur', onAway], ['resize', onAway]];
  const act = async (btn, kind) => {
    if (menu.dataset.working) return;
    const args = get();
    if (!args) return close(true);
    const own = menu;
    own.dataset.working = '1';
    try {
      let done;
      if (kind === 'file') {
        if (!(await save())) return menu === own && close(false);
        done = '已保存';
      } else {
        done = (await copyImage(args)) === 'copy' ? '已复制' : '已下载';
        onShare?.('image');
      }
      if (menu !== own) return;
      btn.textContent = done;
      own.timer = setTimeout(() => menu === own && close(false), 1000);
    } catch (e) {
      console.warn(kind === 'file' ? '[dsp-handcraft] 蓝图文件没存成' : '[dsp-handcraft] 图片没画出来', e);
      if (menu === own) close(false);
    } finally {
      delete own.dataset.working;
    }
  };
  const open = (x, y) => {
    close(false);
    menu = document.createElement('div');
    menu.className = 'image-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '图纸图片');
    const items = [['copy', '复制图片'], ...(save ? [['file', '存为文件']] : [])].map(([kind, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.tabIndex = -1;
      b.textContent = text;
      b.addEventListener('click', () => act(b, kind));
      return b;
    });
    menu.append(...items);
    menu.addEventListener('keydown', (e) => {
      const i = items.indexOf(document.activeElement);
      const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (go != null) {
        e.preventDefault();
        items[(go + items.length) % items.length].focus();
      } else if (e.key === 'Tab') close(false);
    });
    menu.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.append(menu);
    const r = menu.getBoundingClientRect();
    const room = (at, size, max) => Math.max(4, Math.min(at, max - size - 4));
    menu.style.left = `${room(x, r.width, document.documentElement.clientWidth)}px`;
    menu.style.top = `${room(y, r.height, document.documentElement.clientHeight)}px`;
    for (const [type, fn] of offs) window.addEventListener(type, fn, true);
    items[0].focus({ preventScroll: true });
  };
  area.addEventListener('contextmenu', (e) => {
    if (!get()) return close(false);
    e.preventDefault();
    // 键盘打开的（菜单键、Shift+F10）没有鼠标位置：放在图纸左上角
    const kb = !e.clientX && !e.clientY;
    const r = area.getBoundingClientRect();
    open(kb ? r.left + 8 : e.clientX, kb ? r.top + 8 : e.clientY);
  });
}

/** 这个工具页自己的干净地址：去掉 ? 和 # 后面的（对方打开是同一个工具、同一种语言） */
export function pageLink(loc) {
  return String(loc.href).split(/[?#]/)[0];
}

/**
 * 分享这个网站（url 不给就是这一页的干净地址）：有系统分享面板的走它（带页面标题），没有的复制地址，按钮上的字变「已复制」两秒。
 * 返回 'share' / 'copy'；在分享面板里点了取消回 null（不算分享）
 */
export async function sharePageLink(label, back = '分享', url = pageLink(location)) {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: document.title, url });
      return 'share';
    } catch (e) {
      if (e?.name === 'AbortError') return null;
      /* 不让用（权限、没有用户手势）：退回复制 */
    }
  }
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  label.textContent = '已复制';
  clearTimeout(label.timer);
  label.timer = setTimeout(() => (label.textContent = back), 2000);
  return 'copy';
}

/**
 * 页头的「分享」按钮：一直能点，分享链接（sharePageLink）。link() 给了地址就分享它（生成器带上目标和设置的短码），不给是这一页的干净地址。
 * onShare('link') 分享好了以后调（记一条分享）
 */
export function wireLinkShare(btn, onShare, link) {
  const label = btn.querySelector('span');
  btn.addEventListener('click', async () => {
    if (await sharePageLink(label, '分享', link?.() || pageLink(location))) onShare?.('link');
  });
}

/**
 * 图纸右上角的圆按钮（box 里带 data-image 的按钮）：data-image="copy" 复制图片，同右键菜单那项，调 onShare('image')；
 * data-image="file" 存为文件（生成器），调 save()，存了返回 true。好了图标换成对勾一秒；画不出来、存不了时控制台记一条。
 * 返回 sync()：有画好的图纸（get() 不为空）时露出来，没有时藏起来；图纸画好、清掉、开始和结束排布时调一下
 */
export function wireImageButtons(box, get, onShare, save) {
  for (const btn of box.querySelectorAll('[data-image]')) {
    const file = btn.dataset.image === 'file';
    btn.addEventListener('click', async () => {
      if (btn.dataset.working) return;
      const args = get();
      if (!args) return;
      btn.dataset.working = '1';
      try {
        if (file) {
          if (!(await save())) return;
        } else {
          await copyImage(args);
          onShare?.('image');
        }
        btn.classList.add('is-done');
        clearTimeout(btn.timer);
        btn.timer = setTimeout(() => btn.classList.remove('is-done'), 1000);
      } catch (e) {
        console.warn(file ? '[dsp-handcraft] 蓝图文件没存成' : '[dsp-handcraft] 图片没画出来', e);
      } finally {
        delete btn.dataset.working;
      }
    });
  }
  return () => (box.hidden = !get());
}
