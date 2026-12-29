#!/usr/bin/env node
// 把旧版（4.6.4 那套界面）整套放进网站的 ov/，给每页加上换新版的按钮（docs/frontend.md 第四节；用户 12/25：新版是网站默认打开的界面，旧版放在一个单独的文件夹，在右上角切换）。
//   node tools/old-switch.mjs --in <网站根目录>               发布副本里：旧版刚出在根目录（node web/build.js），抄进 ov/ 再加按钮；之后 build-next.mjs --site --out . 用新版盖掉根目录的页面
//   node tools/old-switch.mjs --from out/release --to out/next 本地看：把旧版抄进 build-next.mjs 刚出的 out/next/ov/（from 只读；from 里已经有 ov/ 的就抄那份）
// 旧版的页面都用相对地址，整套抄进 ov/ 照样能用，里面的路径和新版一样（/ov/en/calc/）。5.0.0 时旧版在 old/ 下面，那些地址由 404.html 跳到 ov/ 同一页（notFoundPage）。旧页面只多头上一段样式和 noindex（圣诞季另有一段脚本）、
// 「深色模式」左边一个按钮，去掉 canonical 和 hreflang（搜索引擎只收根目录的新版），别的一个字不动。
// 按钮写这一版的版本号 4.6.4（新版页面上同一个写 5.0.1，用户 12/25），圣诞季前面多个线框礼物。点一下到新版同一页（地址去掉 /ov）：?s= 和 #（种子号）原样带过去；
// 生成器框里的目标、预览器框里的蓝图放在 sessionStorage 带过去。
// 新版要用网址打开：下载整个仓库、双击 index.html 离线用的，按钮自己拿掉。自己打包的 web/dist/ 和 DSQ 那份没有新版可去，不加。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { META, nextDicts } from '../web/src/i18n/langs.js';
import { createTranslator } from '../web/src/i18n/core.js';
import { OLD_ROOT, LEGACY_NEW_ROOT, LEGACY_OLD_ROOT } from '../web/next/lib/links.js';
import { VERSION, OLD_VERSION } from '../web/next/lib/version.js';

const arg = (k, dflt) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : dflt; };

/** 根目录下不抄进 ov/ 的：开发用的、网站自己的（sitemap、robots 这些只在根目录）、新版的脚本、ov/ 自己和以前的 new/、old/ */
const SKIP = new Set([OLD_ROOT.slice(1), LEGACY_NEW_ROOT.slice(1), LEGACY_OLD_ROOT.slice(1), 'a', '.git', '.gitignore', '.nojekyll', '.DS_Store', 'src', 'data', 'rust', 'web', 'design', 'tools', 'test', 'node_modules',
  'package.json', 'package-lock.json', 'README.md', 'LICENSE', '404.html', 'CNAME', 'BingSiteAuth.xml', 'sitemap.xml', 'robots.txt', 'llms.txt']);
const skipTop = (name) => SKIP.has(name) || /^[0-9a-f]{32}\.txt$/.test(name); // 末一条：IndexNow 密钥文件

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** 网站的 404.html（GitHub Pages 找不到文件时给这一页）：以前的地址 /old/…（5.0.0 时的旧版）、/new/…（12/25 以前的新版）跳到现在的同一页，? 和 # 后面的照带；别的写没有这一页 */
export const notFoundPage = () => `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>没有这一页 · Page not found</title>
<script>(function () {
  var p = location.pathname, m = /^\\/(old|new)(?=\\/|$)/.exec(p);
  // 开头的几个 / 并成一个：//别的网站 会跳出去
  if (m) location.replace((m[1] === 'old' ? '${OLD_ROOT}' : '') + ('/' + p.slice(4)).replace(/^\\/+/, '/') + location.search + location.hash);
})();</script>
<style>html{background:#fff;color:#1a1a1a}body{margin:20vh 24px;text-align:center;font:16px/1.8 system-ui,sans-serif}a{color:inherit}@media(prefers-color-scheme:dark){html{background:#121212;color:#ededed}}</style>
</head>
<body><p>没有这一页<br>Page not found</p><p><a href="/">dspbp.com</a></p></body>
</html>
`;
const mini = (code) => esbuild.transformSync(code, { minify: true, target: 'es2015' }).code.trim();
/** 圣诞季的日子和新版同一份（写在 <html data-xmas>） */
const SEASON = mini(fs.readFileSync(path.join(root, 'web/next/ui/xmas-boot.js'), 'utf8'));
/** 指着按钮时那句：和新版同一份词典（web/src/i18n/<语言>/next.js）。写死在页面上，不让旧版的整页翻译再翻 */
const tips = new Map(); // 九种语言各拼一次词典就够，不用每页都拼
const TIP = (lang) => {
  if (!tips.has(lang)) {
    const l = Object.keys(META).find((k) => META[k].html.toLowerCase() === lang.toLowerCase());
    const t = l ? createTranslator({ ...nextDicts(l), fallback: l === 'en' || META[l].convert ? null : nextDicts('en') }).translate : (x) => x;
    tips.set(lang, t(`点了换到 ${VERSION}`));
  }
  return tips.get(lang);
};
/** 线框礼物，画法同旧版别的图标（24 格、1.5 粗、照字的颜色） */
const uri = (svg) => `url("data:image/svg+xml,${svg.replaceAll('<', '%3C').replaceAll('>', '%3E')}")`;
const SVG = (d) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='${d}'/></svg>`;
const GIFT = uri(SVG('M4 8h16a1 1 0 0 1 1 1v3H3V9a1 1 0 0 1 1-1ZM5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13M12 8c-.8-3-2.400-5-4.500-5A2.500 2.500 0 0 0 7.500 8ZM12 8c.8-3 2.400-5 4.500-5a2.500 2.500 0 0 1 0 5Z'));
/** 平时（不过圣诞）窄处放不下字：换成一来一回两个箭头 */
const SWAP = uri(SVG('M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4'));
/** 圣诞季是礼物图标加版本号，平时只有版本号；放不下时和旁边的深浅色一样只留图标（nav-icons、手机），几个图标挨近一点，顶栏不多折一行、不挤标签。
 *  资料页的顶栏没有按钮组（.t），一直有字，字号颜色跟旁边的语言 */
const small = (sel) => `${sel} #dsphc-new:not(.t) .n{display:none!important}${sel} #dsphc-new:not(.t) i{display:block}`;
const CSS = `#dsphc-new{white-space:nowrap}#dsphc-new i{display:none}html #dsphc-new .n{display:inline}`
  + `#dsphc-new i{--g:${SWAP};flex:none;width:16px;height:16px;background:currentColor;-webkit-mask:var(--g) center/contain no-repeat;mask:var(--g) center/contain no-repeat}`
  + `html[data-xmas] #dsphc-new i{--g:${GIFT};display:block}`
  + `${small('html.nav-icons')}html.nav-icons #dsphc-new:not(.t){padding:0 7px}html:is(.nav-icons,.dsphc-fold) :has(>#dsphc-new:not(.t)){gap:2px}`
  + `${small('html.dsphc-fold')}html:is(.nav-slim,.dsphc-fold2) :has(>#dsphc-new:not(.t))>*{padding:0 4px}@media(max-width:640px){${small('html')}}`
  + `.top-r>#dsphc-new{flex:none;display:inline-flex;align-items:center;gap:6px;color:inherit;text-decoration:none;font-size:13px}`;
/** 点了去新版同一页：地址去掉开头的 /ov 和末尾的 index.html。地址点的那一刻再算（种子号一直在变） */
const GO = mini(`(function () {
  var a = document.getElementById('dsphc-new');
  if (location.protocol === 'file:') { a.parentNode.removeChild(a); return; }
  function aim() {
    var p = location.pathname;
    if (p.slice(-10) === 'index.html') p = p.slice(0, -10);
    if (p.indexOf('${OLD_ROOT}/') === 0) p = p.slice(${OLD_ROOT.length});
    a.href = p + location.search + location.hash;
  }
  aim();
  a.addEventListener('pointerdown', aim);
  a.addEventListener('click', function () {
    aim();
    try {
      if (window.dsphcGoals) sessionStorage.setItem('dsphc-back', JSON.stringify(window.dsphcGoals()));
      var bp = document.querySelector('textarea#paste');
      if (bp && bp.value.trim()) sessionStorage.setItem('dsphc-view-bp', bp.value.trim());
    } catch (e) {}
  });
})();`);

/** 平板、手机（860 以下，旧版那段 dsphcFitNav 不管）：多了这个按钮才折行的，一步步收，收到和没有它时一样高为止。跟在 dsphcFitNav 后面，它再调时一起量 */
const FOLD = mini(`(function () {
  var fit = window.dsphcFitNav, root = document.documentElement, steps = ['dsphc-fold', 'nav-icons', 'nav-icons-all', 'dsphc-fold2'];
  window.dsphcFitNav = function () {
    root.classList.remove(steps[0], steps[3]);
    fit();
    var a = document.getElementById('dsphc-new'), head = a && a.closest('header');
    if (!head || !matchMedia('(max-width: 860px)').matches) return;
    a.style.display = 'none';
    var h = head.offsetHeight, w = head.scrollWidth;
    a.style.display = '';
    for (var i = 0; i < steps.length && (head.offsetHeight > h || head.scrollWidth > w); i++) root.classList.add(steps[i]);
  };
  window.dsphcFitNav();
})();`);
const FIT = /window\.dsphcFitNav\(\);\s*<\/script>/;

/** 这一版加过的记号（在 noindex 那行上）：有它就不再加 */
const MARK = '<meta name="robots" content="noindex" data-dsphc-old>';

/** 4.6.2、4.6.3 发版时旧版在根目录，加过一版指着 /new 的按钮：拿掉，好重新加（本地用发布副本的根目录当旧版时碰得到） */
export function unpatchHtml(html) {
  if (!html.includes('id="dsphc-new"') || html.includes(MARK)) return html;
  return html
    .replace(/<style>#dsphc-new\{[^<]*<\/style>(?:<script>(?:(?!<\/script>)[\s\S])*<\/script>)?\n(?=<\/head>)/, '')
    .replace(/<a class="[^"]*" id="dsphc-new"[^>]*>(?:(?!<\/a>)[\s\S])*<\/a><script>(?:(?!<\/script>)[\s\S])*<\/script>\n/, '')
    .replace(/(window\.dsphcFitNav\(\);\s*<\/script>)<script>(?:(?!<\/script>)[\s\S])*dsphc-fold(?:(?!<\/script>)[\s\S])*<\/script>/, '$1');
}

export function patchHtml(html) {
  let s = unpatchHtml(html);
  if (s.includes(MARK)) return s; // 已经加过
  const lang = /<html[^>]*\slang="([^"]+)"/.exec(s)?.[1] ?? 'zh-CN';
  // 种子查找器不过圣诞（用户 12/23）：不放季节那段，按钮只写版本号
  const seed = /(^|\/)seed\/$/.test(/rel="canonical" href="https:\/\/dspbp\.com\/([^"]*)"/.exec(s)?.[1] ?? '');
  // 搜索引擎只收根目录的新版：旧版每页 noindex，canonical、hreflang（和 Markdown 副本那几行）拿掉，免得和 noindex 打架、把根目录那页也带成不收
  s = s.replace(/[ \t]*<link rel="(?:canonical|alternate)"[^>]*>\r?\n?/g, '');
  s = s.replace('</head>', () => `${MARK}\n<style>${CSS}</style>${seed ? '' : `<script>${SEASON}</script>`}\n</head>`);
  // 放在「深色模式」左边：生成器、预览器、种子页是 #theme-btn，计算器是 #theme；资料页没有深浅色，放在语言后面
  const link = (cls) => `<a class="${cls}" id="dsphc-new" href="/" data-i18n="off" title="${TIP(lang)}"><i aria-hidden="true"></i><span class="n">${OLD_VERSION}</span></a><script>${GO}</script>\n`;
  const theme = /<button [^>]*\bid="theme(?:-btn)?"[^>]*>/.exec(s), top = s.indexOf('<div class="top-r">');
  const at = theme ? theme.index : top < 0 ? -1 : s.lastIndexOf('</div>', s.indexOf('</header>', top));
  if (theme) s = s.replace(FIT, (m) => `${m}<script>${FOLD}</script>`);
  if (at >= 0) s = s.slice(0, at) + link(theme ? /\bclass="([^"]*)"/.exec(theme[0])[1] : 't') + s.slice(at);
  return s;
}

/** 这一页加没加上（顶栏认不出来就停下，别悄悄少一个按钮） */
const patched = (html, name) => {
  const s = patchHtml(html);
  if (!s.includes('id="dsphc-new"')) throw new Error(`${name} 的顶栏里没找到放按钮的地方`);
  return s;
};

/** 网站根目录下的旧版文件（相对路径） */
function* oldFiles(dir, rel = '') {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    if (e.name === '.DS_Store' || (!rel && skipTop(e.name))) continue;
    const f = path.join(rel, e.name);
    if (e.isDirectory()) yield* oldFiles(dir, f);
    else yield f;
  }
}

/** 根目录那页是不是旧版（旧版的顶栏是 #tool-nav，新版是 #nx-tabs） */
const isOld = (file) => { const h = fs.readFileSync(file, 'utf8'); return h.includes('id="tool-nav"') && !h.includes('id="nx-tabs"'); };

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? '')) {
  const inPlace = arg('--in');
  const site = path.resolve(inPlace ?? arg('--to', 'out/next'));
  let from = path.resolve(inPlace ?? arg('--from', 'out/release'));
  if (!inPlace && fs.existsSync(path.join(from, OLD_ROOT.slice(1), 'index.html'))) from = path.join(from, OLD_ROOT.slice(1)); // 发布副本：旧版在它的 ov/
  const to = path.join(site, OLD_ROOT.slice(1));
  if (!fs.existsSync(path.join(from, 'index.html'))) throw new Error(`${from} 里没有 index.html，不像旧版网站的根目录`);
  if (!isOld(path.join(from, 'index.html'))) throw new Error(`${from}/index.html 不是旧版${inPlace ? '：先出旧版（node web/build.js），再跑这个，最后才是 build-next.mjs' : ''}`);
  if (!inPlace && !fs.existsSync(path.join(site, 'index.html'))) throw new Error(`${site} 里没有新版：先跑 tools/build-next.mjs，不然按钮点了是空页`);
  let n = 0, pages = 0;
  for (const f of oldFiles(from)) {
    const a = path.join(from, f), b = path.join(to, f);
    fs.mkdirSync(path.dirname(b), { recursive: true });
    if (f.endsWith('.html')) {
      if (!isOld(a)) continue; // 根目录上回发版留下的新版页（旧版不出的，如样张 gallery/）不抄进 ov/
      const html = patched(fs.readFileSync(a, 'utf8'), f);
      fs.writeFileSync(b, html);
      pages++;
    } else {
      fs.copyFileSync(a, b);
      n++;
    }
  }
  console.log(`旧版 ${pages} 个页面抄进 ${path.relative(process.cwd(), to) || '.'}、加了换新版的按钮，另抄了 ${n} 个文件`);
}
