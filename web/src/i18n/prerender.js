// 打包时把外语入口 HTML 里写死的界面字预先翻好（只给 Node 用：web/site.js 调，页面不引它）。
// 页面打开后 page.js 照旧整页翻一遍；这里只换「运行时翻出来也是这样、再翻一遍也不变」的字，所以玩家看到的不变，
// 不跑脚本的抓取器（搜索引擎、AI）读到的是这种语言，不再是一片中文界面字。拿不准的原样留给运行时：
// 整行连标签一起翻的（page.js 的 line）、带 data-note 的选项字、只在某一块里另有翻法的（scoped 词典里有的字）、data-i18n="off" 里的、认不出的字符实体。
// 繁体（按字形转的语言包）一个字一个字换，和怎么分段无关：上面拿不准的那几样也照样换，输入框的提示字也换，只留 data-i18n="off" 里的和认不出的字符实体。
import { createTranslator, CJK, normKey } from './core.js';
import { englishBack } from './back.js';
import { PACKS, MAINTAINED, NEXT } from './langs.js';

const ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'data-note', 'data-tag', 'data-short']; // 同 page.js
const INLINE = new Set(['span', 'b', 'strong', 'em', 'i', 'code', 'kbd']); // 同 page.js
const RAW = new Set(['script', 'style', 'textarea', 'title', 'noscript', 'template', 'xmp', 'iframe']); // 里面不是元素和字（template 的内容 TreeWalker 也走不进去）
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** 那种语言的词典，和页面上内联的语言包一样拼（tools/build-web.js 的 genLangEntry、calcLangEntry；新版的 tools/build-next.mjs）；kind 是 'generator'、'calc' 或 'next' */
export function packFor(lang, kind) {
  const p = PACKS[lang];
  const base = kind === 'next' ? NEXT[lang] : p?.[kind];
  if (!base) return null;
  const own = { ...base, style: p.meta.style };
  if (MAINTAINED.includes(lang) || own.convert) return own; // 按字形转的（繁体）不会翻不全，不带英文
  return { ...own, fallback: { ...(kind === 'next' ? englishBack(own, NEXT.en) : PACKS.en[kind]), style: PACKS.en.meta.style } };
}

const decode = (s) => {
  let ok = true;
  const out = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (cp <= 0x10ffff) return String.fromCodePoint(cp);
      ok = false; // 超出范围的字符实体：浏览器显示替换字符，这里不碰
      return m;
    }
    if (e in ENT && m.endsWith(';')) return ENT[e];
    ok = false;
    return m;
  });
  return ok ? out : null;
};
const escText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/ /g, '&nbsp;');

/** 把 <body> 里的元素和字读成一棵树（够这里用：不补浏览器会自动补的结束标签，对不上的那几层算拿不准） */
function parse(html, from) {
  const root = { tag: '#root', kids: [], attrs: [], off: false, unsure: false };
  const stack = [root];
  const tagRe = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
  tagRe.lastIndex = from;
  let at = from;
  for (let m; (m = tagRe.exec(html)); ) {
    const top = stack[stack.length - 1];
    if (m.index > at) top.kids.push({ text: true, start: at, end: m.index });
    at = tagRe.lastIndex;
    if (m[0].startsWith('<!')) continue;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      const i = stack.findLastIndex((e) => e.tag === tag);
      if (i <= 0) continue;
      for (let k = i; k < stack.length; k++) if (k > i) stack[k].unsure = true; // 浏览器自己补的结束标签：这几层的孩子不一定是这样
      if (stack.length - 1 > i) stack[i].unsure = true;
      stack.length = i;
      if (tag === 'body') break;
      continue;
    }
    const tag = m[2].toLowerCase();
    const attrs = [];
    const attrRe = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'[^']*'|[^\s>]+))?/g;
    const base = m.index + 1 + m[2].length;
    for (let a; (a = attrRe.exec(m[3])); ) {
      const vStart = a[3] != null ? base + a.index + a[0].indexOf('"') + 1 : -1;
      attrs.push({ name: a[1].toLowerCase(), quoted: a[3] != null, value: a[3], raw: a[2]?.replace(/^["']|["']$/g, ''), start: vStart, end: vStart + (a[3]?.length ?? 0) });
    }
    const el = { tag, kids: [], attrs, off: top.off || attrs.some((a) => a.name === 'data-i18n' && a.raw === 'off'), unsure: false };
    top.kids.push(el);
    if (RAW.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, 'ig');
      close.lastIndex = at;
      const c = close.exec(html);
      if (!c) break;
      el.raw = true;
      at = tagRe.lastIndex = c.index + c[0].length;
      continue;
    }
    if (VOID.has(tag) || m[4]) continue;
    stack.push(el);
  }
  return root;
}

/**
 * html 是一整页，pack 是 packFor 给的词典；返回把 <body> 里能预先翻的字和属性换好的那页。
 * 一段字只在这两样都成立时才换：运行时 page.js 对原文会翻成这样，对译文再翻一遍不变（日文的译文带汉字，运行时还会再翻）。
 */
export function prerender(html, pack) {
  if (!pack) return html;
  const body = /<body[\s>]/i.exec(html);
  if (!body) return html;
  const { scoped = [], ...dicts } = pack;
  const t = createTranslator(dicts);
  const conv = !!pack.convert;
  const scopedKeys = new Set([...scoped, ...(pack.fallback?.scoped ?? [])].flatMap(([, d]) => Object.keys(d)));
  const settled = (s) => {
    const out = t.attempt(s);
    if (out == null || out === s) return null;
    if (CJK.test(out) && t.attempt(out) !== out) return null;
    return out;
  };
  const edits = [];
  const walk = (el) => {
    if (el.off || (el.raw && !(conv && el.tag === 'textarea'))) return; // 按字形转的连输入框的提示字（textarea 的 placeholder）也换
    for (const a of el.attrs) {
      if (!ATTRS.includes(a.name) || !a.quoted || !CJK.test(a.value)) continue;
      const v = decode(a.value);
      if (v == null || scopedKeys.has(v)) continue;
      const out = settled(v);
      if (out != null) edits.push([a.start, a.end, escAttr(out)]);
    }
    if (el.raw) return;
    const texts = el.kids.filter((k) => k.text);
    // page.js 的 line：一行字夹着小标签时整行一起翻，这种留给运行时
    const line = el.kids.length >= 2 && el.kids.length <= 24 && el.kids.some((k) => !k.text) && el.kids.every((k) => k.text || INLINE.has(k.tag));
    // 带 data-note 的选项字：app.js 把它和小注拼进下拉的一行（pillText + pillNote），运行时整行翻、译文和小注之间多一个空格，所以也留着
    const noted = el.attrs.some((a) => a.name === 'data-note');
    // 按字形转的（繁体）一个字一个字换，和怎么分段、连不连标签无关：整行连标签的、带 data-note 的、结构拿不准的也照样换
    if ((conv || (!el.unsure && !line && !noted)) && el.tag !== '#root')
      for (const k of texts) {
        const rawText = html.slice(k.start, k.end);
        if (/<[a-zA-Z/!]/.test(rawText)) continue; // 夹着没认出来的标签（写法古怪）：不当字翻，留给运行时
        const s = decode(rawText);
        if (s == null || !CJK.test(s) || scopedKeys.has(normKey(s))) continue;
        const out = settled(s);
        if (out != null) edits.push([k.start, k.end, escText(out)]);
      }
    for (const k of el.kids) if (!k.text) walk(k);
  };
  walk(parse(html, body.index));
  edits.sort((a, b) => b[0] - a[0]);
  let s = html;
  for (const [a, b, r] of edits) s = s.slice(0, a) + r + s.slice(b);
  return s;
}
