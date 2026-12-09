// 蓝图生成器、蓝图预览器右上角的「分享」：把图纸上现在显示的那张平面图（#drawing 里的大 SVG，照现在的层和样子）下载成一张 PNG。
// 没有图纸时分享这个网站的地址（系统分享面板或复制）。上面一行小字写这张图是什么和大小，右下角写网址。底色、线条照图纸自己的深蓝那套（SVG 里写死的颜色），不跟页面的深浅色。
// 做法：克隆 SVG，取景换回整张图，图里引用的 <symbol>、<pattern>（页面上别处的）抄进去，图标 <image> 取回来换成 data URI（取不到的去掉），
// 当图片画到 canvas 上，再写标题和网址，toBlob 下载。上面几个纯函数（文件名、尺寸、换图标）不碰页面，测试直接引。
import { shareAllowed } from './handoff.js';

export const SITE = 'dspbp.com';
const PAPER = '#112f52';
const INK = '#e6f0ff';
const MARK = '#a1bcd8';
const SANS = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';

/** 显示「分享」（下载图片）吗：不看地址，本地文件也行；嵌在别的网页里（DSQ 那份、被 iframe 包着）、别的网站上的副本不显示 */
export function imageAllowed(loc, framed) {
  if (framed) return false;
  return loc?.protocol === 'file:' || shareAllowed(loc, false);
}

/** 下载的文件名：dspbp-<名字>.png（ext 换后缀，生成器「存为文件」是 .txt），去掉文件名里不能用的字符，空白换成 -，最长 60 个字 */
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
 * 下载图片。svg：页面上那张图纸；box：整张图的取景 { x, y, width, height }（viewer.fullBox()）；title：上面那行字；name：文件名用的名字
 */
export async function downloadImage({ svg, box, title, name }) {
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
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileNameOf(name);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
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
 * 页头的「分享」按钮：一直能点。有图纸时下载图片，好了字变「已下载」两秒再变回；出错（画不出来）按钮恢复原样，页面不崩。
 * 没有图纸（还没生成、正在排布）时分享这个网站的地址（sharePageLink）：link() 给了地址就分享它（生成器带上目标和设置的短码），不给是干净地址。
 * get() 返回 downloadImage 要的那几样，没有图纸时返回 null；onShare(detail) 分享好了以后调（记一条分享，'image' 或 'link'）
 */
export function wireImageShare(btn, get, onShare, link) {
  const label = btn.querySelector('span');
  btn.addEventListener('click', async () => {
    if (btn.dataset.working) return;
    const args = get();
    if (!args) {
      if (await sharePageLink(label, '分享', link?.() || pageLink(location))) onShare?.('link');
      return;
    }
    btn.dataset.working = '1';
    try {
      await downloadImage(args);
      onShare?.('image');
      label.textContent = '已下载';
      clearTimeout(label.timer);
      label.timer = setTimeout(() => (label.textContent = '分享'), 2000);
    } catch (e) {
      console.warn('[dsp-handcraft] 图片没画出来', e);
    } finally {
      delete btn.dataset.working;
    }
  });
}
