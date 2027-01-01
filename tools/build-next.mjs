#!/usr/bin/env node
// 打包新版前端（web/next/，方案见 docs/frontend.md）。用网址打开（模块脚本在 file:// 下打不开）。
// 新版是网站默认打开的界面（用户 12/25），页面在网站根目录，脚本和样式在 a/；旧版整套在 ov/（tools/old-switch.mjs 放）。引擎（engine/、dsp-engine.wasm）和截图（img/）
// 放在根目录。12/25 以前新版在 new/ 下面，那些地址由 404.html 跳到根目录同一页。
// 默认输出 out/next/（不进 git，每次清空重出），之后用 tools/old-switch.mjs 把旧版放进 out/next/ov/。
// - 所有页面的脚本一次打：ESM 拆分，几页共用的代码自动拆成公共文件（a/c-<哈希>.js），用 import() 的用到才下；
// - 设计系统的样式一个文件（a/ui-<哈希>.css）五个工具共用，每页自己的样式另一个；图标图集跟着样式抄成带哈希的文件；
// - 每页的 HTML 在这里先画好（顶栏和页面内容都是 web/next/ui 的纯函数），首屏不等脚本；深浅色、换工具的动画那几段内联在 <head>。
// 用法：node tools/build-next.mjs [--dev] [--site --out <网站根目录>]（--dev 不压缩，好查）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { loadDsq, loadIcons } from './dsq-data.mjs';
import { buildEngine, catalogOf, writeEngineFiles } from '../web/engine-build.js';
import { LANGS, nextHead } from '../web/site.js';
import { NEW_ROOT, OLD_ROOT, newUrl } from '../web/next/lib/links.js';
import { notFoundPage } from './old-switch.mjs';
import { prerender, packFor } from '../web/src/i18n/prerender.js';
import { MAINTAINED } from '../web/src/i18n/langs.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
// --site：照网站的样子出（标题照网站的，搜索引擎收：没有 noindex，canonical、hreflang、Markdown 副本指着根目录这一页）；
// 不给是本地看的（标题带「新版」、noindex）
const site = process.argv.includes('--site');
// --out：网站根目录（发布副本）。那里还有旧版（ov/）和别的文件：只覆盖新版的页面、往 a/ 里加文件，什么都不删（a/ 里以前的文件发版前开着的页面还要下，过期的由 tools/prune-site.mjs 清）；
// 不给就是 out/next/，每次清空重出
const given = process.argv.indexOf('--out');
const OUT = given > 0 ? path.resolve(process.argv[given + 1]) : path.join(root, 'out/next');
const NEW = path.join(OUT, NEW_ROOT.slice(1)); // 新版的页面和 a/（根目录）

// 页面：dir 里有 index.html（模板）、view.js（导出画页面内容的函数，收 { lang }）、main.js（页面里的脚本）、page.css（可以没有）。
// kind 是 web/site.js 里这一页的叫法（头上的标签、各语言的地址照它）；有 kind 的每种语言出一个入口（中文在根目录，外语在 en/ 这样的目录里），组件样张只出中文。
// 一个文件夹出好几页的（游戏资料：目录、每章一页、配方速度表）写 pages：view.js 里那个函数返回 [{ out, fill, files }]，
// 每页用同一个模板、同一份脚本和样式；fill 填模板里的 <!--@名字-->（main 是页面内容，别的如 head 是这一页头上的标签），files 是旁边的纯文本（Markdown 副本，和旧版逐字一样，网站上只留旧版那份，这里不写）。
// view.js 还可以导出 modules()（{ 'nx:名字': 模块源码 }，页面脚本 import 它，打包时现算，如资料搜索的题目表）和 assets()（[[仓库里的文件, 网站根目录下的位置]]，原样抄过去）
const PAGES = [
  ...(site ? [] : [{ name: 'gallery', dir: 'web/next/gallery', out: 'gallery/index.html', tool: 'calc', view: 'galleryMain' }]), // 组件样张只在本地看
  { name: 'viewer', dir: 'web/next/tools/viewer', out: 'viewer/index.html', tool: 'viewer', view: 'viewerMain', kind: 'view' },
  { name: 'calc', dir: 'web/next/tools/calc', out: 'calc/index.html', tool: 'calc', view: 'calcMain', kind: 'calc' },
  { name: 'generator', dir: 'web/next/tools/generator', out: 'index.html', tool: 'gen', view: 'generatorMain', kind: 'gen' },
  { name: 'seed', dir: 'web/next/tools/seed', out: 'seed/index.html', tool: 'seed', view: 'seedMain', kind: 'seed' },
  { name: 'sphere', dir: 'web/next/tools/sphere', out: 'sphere/index.html', tool: 'sphere', view: 'sphereMain', kind: 'sphere' },
  { name: 'tips', dir: 'web/next/tools/tips', tool: 'tips', pages: 'tipsPages' },
];

// 语言包：import('nx:lang/<语言>') 拼一份（ui/lang.js），同旧版 tools/build-web.js 的 genLangEntry——每种语言用新版自己那份 next；
// 英文以外的翻不全由英文兜底；繁体按字形转。信标上的字一起带上（生成器交给后台线程）
const langModule = (l) => {
  const sealed = !MAINTAINED.includes(l) && l !== 'zh-hant';
  if (l === 'en') return `import { next, meta, beacon } from './en/index.js';\nexport default { ...next, style: meta.style, beacon };`;
  if (!sealed) return `import { generator, meta, beacon } from './${l}/index.js';\nexport default { ...generator, style: meta.style, beacon };`;
  return `import { next, meta, beacon } from './${l}/index.js';\nimport { next as enNext, meta as enMeta, beacon as enBeacon } from './en/index.js';\nimport { englishBack } from './back.js';\n`
    + `export default { ...next, style: meta.style, fallback: { ...englishBack(next, enNext), style: enMeta.style }, beacon: { ...enBeacon, ...beacon } };`;
};

// 图标图集的名字表：计算器原有的 web/calc/calc-icons.js（window.CALC_ICONS = {...}），读出来给 ui/icon.js（NX_ICONS）
const atlas = loadIcons(root);
const ICONS = { cols: atlas.cols, names: atlas.list.map((x) => x[0]), grid: atlas.list.map((x) => x[1] * 1000 + x[2] * 100 + x[3]) };
// 页面的 HTML 在 Node 里跑和页面里同一份组件：图标名字表先挂到全局（ui/icon.js 认它），再读各页的 view.js（它们导出的 modules 打包时要用）
globalThis.NX_ICONS = ICONS;
const views = Object.fromEntries(await Promise.all(PAGES.map(async (p) => [p.name, await import(pathToFileURL(path.join(root, p.dir, 'view.js')).href)])));
const virtual = Object.assign({}, ...Object.values(views).map((v) => v.modules?.() ?? {}));

// 只在自己的 out/next/ 里清空；发布副本里一个文件都不删（12/24 一次带 --delete 的同步删空过整个项目，见 docs/decisions.md）
if (given < 0) {
  if (path.relative(root, OUT) !== path.join('out', 'next')) throw new Error(`不清空 ${OUT}`);
  fs.rmSync(OUT, { recursive: true, force: true });
} else {
  if (!fs.existsSync(path.join(OUT, 'index.html'))) throw new Error(`${OUT} 里没有 index.html，不像网站的根目录`);
  // 旧版要先放进 ov/（tools/old-switch.mjs --in），再出新版：新版的页面会盖掉根目录的旧版页面
  if (!fs.existsSync(path.join(OUT, OLD_ROOT.slice(1), 'index.html'))) throw new Error(`${OUT} 里没有 ${OLD_ROOT.slice(1)}/：先跑 tools/old-switch.mjs --in，不然旧版就被盖掉了`);
}
fs.mkdirSync(path.join(NEW, 'a'), { recursive: true });
const common = { absWorkingDir: root, bundle: true, minify: !dev, metafile: true, logLevel: 'error', outdir: path.join(NEW, 'a'), entryNames: '[name]-[hash]', assetNames: '[name]-[hash]' };

// 工序图和预告在 a/gen-worker-<哈希>.js，排图在 engine/plan-<哈希>.js，后者由前者接着取。
// 物品表（选物品用）打包时先算好，和配方、图集一样做成模块 nx:gen，页面不等后台线程。
const engine = await buildEngine({ esbuild, root, opts: { format: 'iife', platform: 'browser', target: ['es2020'], minify: !dev, legalComments: 'none', logLevel: 'error' }, split: true, preview: true });
writeEngineFiles(OUT, engine.files, { prune: false });
const workerName = `gen-worker-${crypto.createHash('sha256').update(engine.workerSrc).digest('hex').slice(0, 8)}.js`;
fs.writeFileSync(path.join(NEW, 'a', workerName), engine.workerSrc);
const genCatalog = catalogOf(engine.workerSrc);
// 正式站点只取本版本的生成器脚本包。构建和打标签分开，见 tools/package-script-backup.mjs。
function backupScripts(source) {
  if (!source || source === 'off') return null;
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('需要正式版本号');
  const origin = source === 'jsdelivr' ? `https://gcore.jsdelivr.net/gh/zoujack018/dsp-handcraft@engine-v${version}/` : source;
  if (source !== 'jsdelivr' && !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(origin)) throw Error('备用地址只能选择 jsdelivr 或本机测试服务');
  const entry = (file, text) => ({ url: new URL(file, origin).href, size: Buffer.byteLength(text), digest: crypto.createHash('sha256').update(text).digest('base64') });
  const plan = engine.files.find((file) => file.path.startsWith('engine/plan-'));
  return { worker: entry('a/' + workerName, engine.workerSrc), plan: entry(plan.path, plan.text) };
}
const backupSource = process.env.DSP_SCRIPT_BACKUP ?? (site ? 'jsdelivr' : 'off');
const backup = backupScripts(backupSource);
// 下载的离线站、本机预览、其他人部署的副本不会访问本站的备用地址。
const backupHost = backupSource === 'jsdelivr' ? 'dspbp.com' : '127.0.0.1';
const backupCode = backup ? `location.hostname === "${backupHost}" ? ${JSON.stringify(backup)} : null` : 'null';
// Rust 引擎（npm run build:wasm 出的 rust/pkg/dsp-engine.wasm）：有就抄到网站根，旁边带许可说明（同旧版 tools/build-web.js）；
// 后台线程取它。没编过就不抄，照 JS 排（后台取不到）。
// 发布副本里没有 rust/pkg/，用的就是根目录同步过去的那份
const wasmSrc = path.join(root, 'rust/pkg/dsp-engine.wasm');
if (fs.existsSync(wasmSrc)) {
  fs.copyFileSync(wasmSrc, path.join(OUT, 'dsp-engine.wasm'));
  fs.copyFileSync(path.join(root, 'rust/dsp-engine.LICENSE.txt'), path.join(OUT, 'dsp-engine.LICENSE.txt'));
}

// 种子查找器往后找的后台线程（web/src/seed-worker.js，新旧两版同一份；旧版内联成 Blob，新版单独一个带哈希的文件 a/seed-worker-<哈希>.js），
// 点「开始找」才开（tools/seed/search.js）。地址做成模块 nx:seed
const seedWorker = await esbuild.build({ absWorkingDir: root, entryPoints: ['web/src/seed-worker.js'], bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2020'], minify: !dev, legalComments: 'none', logLevel: 'error' });
const seedWorkerSrc = seedWorker.outputFiles[0].text;
const seedWorkerName = `seed-worker-${crypto.createHash('sha256').update(seedWorkerSrc).digest('hex').slice(0, 8)}.js`;
fs.writeFileSync(path.join(NEW, 'a', seedWorkerName), seedWorkerSrc);

// 戴森球生成器的后台线程（web/next/tools/sphere/worker.js）：同样单独一个带哈希的文件，地址是模块 nx:sphere
const sphereWorker = await esbuild.build({ absWorkingDir: root, entryPoints: ['web/next/tools/sphere/worker.js'], bundle: true, write: false, format: 'iife', platform: 'browser', target: ['es2020'], minify: !dev, legalComments: 'none', logLevel: 'error' });
const sphereWorkerSrc = sphereWorker.outputFiles[0].text;
const sphereWorkerName = `sphere-worker-${crypto.createHash('sha256').update(sphereWorkerSrc).digest('hex').slice(0, 8)}.js`;
fs.writeFileSync(path.join(NEW, 'a', sphereWorkerName), sphereWorkerSrc);

// 计算器的配方和图集格子：打包成一个模块 nx:dsq（DATA、GAME_IDS、ICONS），页面 import 它；dsq-data.js 原样不改
const dsq = loadDsq(root);
// 各页 view.js 的 modules() 给的模块（nx:tips 这样）：在 nx 名字空间里叫 v-<名字>，和上面两个分开
const VIRTUAL_PATHS = Object.fromEntries(Object.keys(virtual).map((k) => [k.slice(3), `v-${k.slice(3)}`]));
const dsqPlugin = { name: 'nx-dsq', setup(b) {
  b.onResolve({ filter: /^nx:/ }, (a) => (a.path.slice(3) in VIRTUAL_PATHS ? { path: VIRTUAL_PATHS[a.path.slice(3)], namespace: 'nx' } : undefined));
  b.onLoad({ filter: /^v-/, namespace: 'nx' }, (a) => ({ contents: virtual[`nx:${a.path.slice(2)}`], loader: 'js' }));
  b.onResolve({ filter: /^nx:gen$/ }, () => ({ path: 'gen', namespace: 'nx' }));
  b.onResolve({ filter: /^nx:dsq$/ }, () => ({ path: 'dsq', namespace: 'nx' }));
  b.onResolve({ filter: /^nx:lang\// }, (a) => ({ path: a.path.slice(3), namespace: 'nx' }));
  b.onLoad({ filter: /^lang\//, namespace: 'nx' }, (a) => ({ contents: langModule(a.path.slice(5)), loader: 'js', resolveDir: path.join(root, 'web/src/i18n') }));
  b.onResolve({ filter: /^nx:seed$/ }, () => ({ path: 'seed', namespace: 'nx' }));
  b.onLoad({ filter: /^seed$/, namespace: 'nx' }, () => ({ contents: `export const WORKER = ${JSON.stringify(newUrl(`/a/${seedWorkerName}`))};`, loader: 'js' }));
  b.onResolve({ filter: /^nx:sphere$/ }, () => ({ path: 'sphere', namespace: 'nx' }));
  b.onLoad({ filter: /^sphere$/, namespace: 'nx' }, () => ({ contents: `export const WORKER = ${JSON.stringify(newUrl(`/a/${sphereWorkerName}`))};`, loader: 'js' }));
  b.onLoad({ filter: /^gen$/, namespace: 'nx' }, () => ({ contents: `export const CATALOG = ${JSON.stringify(genCatalog)};\nexport const WORKER = ${JSON.stringify(newUrl(`/a/${workerName}`))}; export const BACKUP = ${backupCode};`, loader: 'js' }));
  b.onLoad({ filter: /^dsq$/, namespace: 'nx' }, () => ({ contents: `export const DATA = ${JSON.stringify(dsq.data)};\nexport const GAME_IDS = ${JSON.stringify(dsq.gameIds)};\nexport const ICONS = ${JSON.stringify(atlas.list)};`, loader: 'js' }));
} };
const js = await esbuild.build({
  ...common,
  entryPoints: Object.fromEntries(PAGES.map((p) => [p.name, `${p.dir}/main.js`])),
  splitting: true, format: 'esm', platform: 'browser', target: ['es2020'], chunkNames: 'c-[hash]', legalComments: 'none',
  define: { NX_ICONS: JSON.stringify(ICONS), NX_DSQ: 'false' },
  plugins: [dsqPlugin],
});
const css = await esbuild.build({
  ...common,
  entryPoints: { ui: 'web/next/ui/ui.css', ...Object.fromEntries(PAGES.filter((p) => fs.existsSync(path.join(root, p.dir, 'page.css'))).map((p) => [`${p.name}-page`, `${p.dir}/page.css`])) },
  loader: { '.avif': 'file', '.webp': 'file' },
});

/** 入口 → 打出来的文件（网址，以 /a/ 开头）和它直接 import 的公共文件 */
const outputs = { ...js.metafile.outputs, ...css.metafile.outputs };
const url = (file) => `/${path.relative(OUT, path.join(root, file)).split(path.sep).join('/')}`;
const entryOut = (entry) => {
  const ext = path.extname(entry) || '.js'; // nx:lang/en 等虚拟模块没有扩展名
  const hit = Object.entries(outputs).find(([f, o]) => o.entryPoint === entry && path.extname(f) === ext);
  if (!hit) throw new Error(`没打出 ${entry}`);
  return { file: hit[0], url: url(hit[0]), imports: (hit[1].imports ?? []).filter((i) => i.kind === 'import-statement').map((i) => url(i.path)) };
};

const theme = (await esbuild.transform(fs.readFileSync(path.join(root, 'web/next/ui/theme-boot.js'), 'utf8'), { minify: !dev, target: 'es2015' })).code.trim();
const xmas = (await esbuild.transform(fs.readFileSync(path.join(root, 'web/next/ui/xmas-boot.js'), 'utf8'), { minify: !dev, target: 'es2015' })).code.trim();
const langBoot = (await esbuild.transform(fs.readFileSync(path.join(root, 'web/next/ui/lang-boot.js'), 'utf8'), { minify: !dev, target: 'es2015' })).code.trim();
const nav = (await esbuild.transform(fs.readFileSync(path.join(root, 'web/next/ui/nav-boot.js'), 'utf8'), { minify: !dev, target: 'es2015' })).code.trim();
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1');
/** 填语言那段的两个空。压缩后引号会变成双引号，两种都认；没填上就别出页面（填不上时每页都当外语藏着，记过语言的还会一直跳回自己） */
const boot = (l, alt) => {
  const out = langBoot.replace(/(['"])__LANG__\1/, JSON.stringify(l)).replace('__ALT__', JSON.stringify(alt));
  if (out.includes('__LANG__') || out.includes('__ALT__')) throw new Error('lang-boot.js 的 __LANG__ / __ALT__ 没填上');
  return out;
};

const { topbarHtml } = await import(pathToFileURL(path.join(root, 'web/next/ui/topbar.js')).href);
const sizes = [];
for (const p of PAGES) {
  const view = views[p.name];
  const main = entryOut(`${p.dir}/main.js`);
  const styles = [entryOut('web/next/ui/ui.css'), ...(fs.existsSync(path.join(root, p.dir, 'page.css')) ? [entryOut(`${p.dir}/page.css`)] : [])];
  const template = fs.readFileSync(path.join(root, p.dir, 'index.html'), 'utf8');
  for (const key of ['theme', 'css', 'topbar', 'main', 'js']) if (!template.includes(`<!--@${key}-->`)) throw new Error(`${p.dir}/index.html 里没有 <!--@${key}-->`);
  // 出哪几页：有 kind 的每种语言一页；一个文件夹出好几页的（游戏资料）照 view.js 给的单子，只有中文
  const list = p.pages ? view[p.pages]().map((one) => ({ lang: 'zh', ...one }))
    : (p.kind ? Object.keys(LANGS) : ['zh']).map((l) => ({ lang: l, out: p.out, fill: { main: view[p.view]({ lang: l }) } }));
  list.forEach((one, k) => {
    const l = one.lang, dir = LANGS[l].dir.replace(/\/$/, ''); // 语言入口的目录名（中文空着）
    const head = p.kind ? nextHead(p.kind, l) : null;
    const alt = head ? Object.fromEntries(Object.entries(head.alt).map(([k2, u]) => [k2, newUrl(u)])) : one.alt; // 各语言同一页的地址（定语言那段脚本用；游戏资料的由 view.js 给）
    // 外语页等词典和翻译脚本才显示。两者和各自的静态依赖一起取，避免等入口跑完再逐层下载。
    const preload = new Set(main.imports);
    if (l !== 'zh') {
      const own = p.name === 'sphere' && l !== 'zh-hant' ? [...new Set([l, 'en'])].map((k) => `web/src/i18n/${k}/sphere.js`) : []; // 这一页自己的词典（tools/sphere/words.js）
      for (const entry of ['nx:lang/' + l, 'web/src/i18n/page.js', ...own]) {
        const mod = entryOut(entry);
        preload.add(mod.url);
        for (const u of mod.imports) preload.add(u);
      }
    }
    const scripts = Array.from(preload, (u) => `<link rel="modulepreload" href="${u}">`);
    scripts.push(`<script type="module" src="${main.url}"></script>`);
    const fill = {
      theme: `<script>${safe(theme)}</script>${p.tool === 'seed' ? '' : `\n<script>${safe(xmas)}</script>`}${alt ? `\n<script>${safe(boot(l, alt))}</script>` : ''}\n<link rel="expect" href="#nx-tabs" blocking="render">\n<script>${safe(nav)}</script>`,
      css: styles.map((s) => `<link rel="stylesheet" href="${s.url}">`).join('\n'),
      topbar: String(topbarHtml({ tool: p.tool, lang: dir })),
      js: scripts.join('\n'),
      ...Object.fromEntries(Object.entries(one.fill).map(([key, v]) => [key, String(v)])),
    };
    // 只换模板里的空（填进去的内容不再扫一遍）
    let html = template.replace(/<!--@([a-z]+)-->/g, (m, key) => {
      if (!(key in fill)) throw new Error(`${p.dir}/index.html 的 ${m} 没有填（${one.out}）`);
      return fill[key];
    });
    if (head) {
      // 头上：<html lang> 和各语言的标题（同旧版），搜索引擎和分享卡片的标签；本地看的那份照旧 noindex、标题带「新版」
      html = html.replace('<html lang="zh-CN">', head.html).replace(/<title>[^<]*<\/title>/, `<title>${head.title}${site ? '' : '（新版）'}</title>`);
      html = html.replace('<link rel="icon" href="/favicon.ico">', `<link rel="icon" href="/favicon.ico">\n${head.tags.join('\n')}`);
    } else if (l !== 'zh') html = html.replace('<html lang="zh-CN">', `<html lang="${LANGS[l].html}" data-lang="${l}">`); // 游戏资料的外语页：头上的标签 view.js 给了
    if (p.name === 'sphere' && l !== 'zh' && l !== 'zh-hant') html = prerender(html, packFor(l, 'sphere')); // 先照它自己的词典，再照公用的
    if (l !== 'zh') html = prerender(html, packFor(l, 'next')); // 外语入口：写死的界面字先翻好，给不跑脚本的抓取器看（运行时照样整页翻）
    // 网站上的：搜索引擎收这一页（canonical 是它自己，hreflang 互相指，Markdown 副本在旁边，sitemap 照旧列根目录的地址）。本地看的照旧 noindex
    const NOINDEX = '<meta name="robots" content="noindex">';
    if (!html.includes(NOINDEX)) throw new Error(`${p.dir}/index.html 模板里没有 noindex`);
    if (site) {
      html = html.replace(/[ \t]*<meta name="robots" content="noindex">\r?\n?/, '');
      if (!(head || one.alt) || html.includes(NOINDEX) || !html.includes('<link rel="canonical" href="https://dspbp.com/')) throw new Error(`${one.out} 的 canonical / noindex 不对`);
    } else html = html.replace(/[ \t]*<link rel="alternate" [^>]*>\r?\n?/g, '');
    const to = path.join(NEW, dir, one.out);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, html);
    // 第一次打开要下的：页面 + 样式 + 脚本和它直接 import 的（图集另算，用 import() 的不算）。只报中文那页；一个文件夹出好几页的只报头一页和最大的一页
    if (l !== 'zh') return;
    const first = [html, ...[...styles.map((s) => s.file), main.file, ...main.imports.map((u) => path.join(OUT, u))].map((f) => fs.readFileSync(path.resolve(root, f)))];
    const gz = first.reduce((n, b) => n + zlib.gzipSync(b).length, 0);
    sizes.push({ dir: p.dir, k, text: `${one.out}：第一次打开 ${(gz / 1024).toFixed(1)} KB（gzip）`, gz });
  });
  for (const [from, to] of view.assets?.() ?? []) {
    fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
    if (given < 0) fs.copyFileSync(path.join(root, from), path.join(OUT, to)); // 发布副本的 img/ 是同步过去的
    else if (!fs.existsSync(path.join(OUT, to))) throw new Error(`网站根目录没有 ${to}`);
  }
}
fs.writeFileSync(path.join(OUT, '404.html'), notFoundPage());
if (given < 0) fs.copyFileSync(path.join(root, 'web/dist/favicon.ico'), path.join(OUT, 'favicon.ico'));

const files = [...Object.keys(outputs).map((f) => path.basename(f)), workerName, seedWorkerName, sphereWorkerName].map((f) => `${f} ${(fs.statSync(path.join(NEW, 'a', f)).size / 1024).toFixed(1)} KB`);
console.log(`${path.relative(process.cwd(), NEW)}/a：${files.join('、')}`);
const shown = sizes.filter((x, i) => {
  const same = sizes.filter((y) => y.dir === x.dir);
  return same.length === 1 || x.k === 0 || x === same.reduce((a, b) => (b.gz > a.gz ? b : a));
});
console.log(shown.map((x) => x.text).join('\n') + (shown.length < sizes.length ? `\n（另有 ${sizes.length - shown.length} 页没列）` : ''));
