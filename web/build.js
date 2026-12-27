#!/usr/bin/env node
// 打包网页：蓝图生成器的后台线程和页面逻辑都内联进一个 HTML 文件（仓库根目录的 index.html）；后台线程里消耗页阵列、分馏塔阵列、
// 一塔一物、无带、高纬度跨线图几块拆在网站根目录 engine/ 下（文件名带内容哈希，web/engine-build.js），用到才下载，所以这几种要走 http 才排得了。
// engine/ 里旧版本的文件不删：发版前打开的页面还要下它那一版的。
// 搜索的 Rust 引擎 dsp-engine.wasm 在网站根目录（开发仓库 npm run build:wasm 编好、同步时放进来，这里不编），旁边抄一份许可说明
// dsp-engine.LICENSE.txt（rust/ 和这个文件按 rust/LICENSE，不在 GPL-3.0 之内）；没有 wasm、或者接口版本和 src/plan/rust-engine.js 的对不上就报错停下。
// 量产计算器在 calc/：web/calc 里的原样抄过去（make-icons.py 除外），另加各外语模式用的 calc-语言.js（calcLangEntry，每种语言一份，只带那种语言的词典）
// 和外部供应弹窗的 calc-ext.js（web/src/calc-ext.js 打包，依赖图和生成器共用 web/src/ext-graph.js）；
// 计算器点「生成蓝图」在新标签页里开同语言的生成器，生成器开头引入 calc/bridge.js（工具菜单的「量产计算器」带上现在的目标）。
// 网站（GitHub Pages 放本仓库）每种语言一套入口（web/site.js 的 LANGS：中文在根目录，外语在 en/、ja/、fr/ …）：生成器 index.html、<语言>/index.html，
// 计算器 calc/index.html、<语言>/calc/index.html，蓝图预览器 viewer/index.html、<语言>/viewer/index.html，
// 种子查找器 seed/index.html、<语言>/seed/index.html；游戏机制实测一页 tips/index.html、en/tips/、ja/tips/（静态文字，只有 TIPS_LANGS 那几种），
// 配方速度表 recipes/index.html、en/recipes/（RECIPE_LANGS）。
// 生成器每个入口只内联自己那种语言的语言包（genLangEntry，中文一份都不带），--embed 那份内联全部。
// 头上的标签、根目录的 sitemap.xml、robots.txt 见 web/site.js。同开发仓库的 tools/build-web.js。
// --embed <路径>：另出一份嵌进别的网站用的（开头引入同目录的 bridge.js，由它给图标；见 web/src/handoff.js），后台线程全带上（单文件，不拆 engine/）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { buildEngine, writeEngineFiles, catalogOf } from './engine-build.js';
import { sitePage, calcPage, viewerPage, seedPage, tipsPage, tipsGroupPage, recipesPage, tipsMarkdown, tipsGroupMarkdown, recipesMarkdown, llmsTxt, sitemap, robots, LANGS, TIPS_LANGS, SPLIT_LANGS, TIPS_GROUPS, RECIPE_LANGS, MD_LANGS } from './site.js';
import { MAINTAINED, AUTO } from './src/i18n/langs.js';
import vanilla from '../data/Vanilla.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE_OPTS = { format: 'iife', platform: 'browser', target: ['es2020'], minify: true, legalComments: 'none', logLevel: 'error' };
const bundle = async (entry, define = {}) => {
  const r = await esbuild.build({
    ...(entry.stdin ? { stdin: entry.stdin } : { entryPoints: [path.join(root, entry)] }),
    bundle: true,
    ...BUNDLE_OPTS,
    write: false,
    define,
  });
  return r.outputFiles[0].text;
};

// Rust 引擎：网站根目录的 dsp-engine.wasm 要在、接口版本要和后台线程的桥（src/plan/rust-engine.js 的 ABI）一样，
// 不然页面开了 Rust 也只会退回 JS（记成 load），宁可在这里停下
const wasmFile = path.join(root, 'dsp-engine.wasm');
if (!fs.existsSync(wasmFile)) throw new Error('网站根目录没有 dsp-engine.wasm：在开发仓库 npm run build:wasm，把 rust/pkg/dsp-engine.wasm 拷过来');
const wantAbi = Number(/^const ABI = (\d+);/m.exec(fs.readFileSync(path.join(root, 'src/plan/rust-engine.js'), 'utf8'))?.[1]);
const wasmMod = new WebAssembly.Module(fs.readFileSync(wasmFile));
const stubs = {};
for (const i of WebAssembly.Module.imports(wasmMod)) (stubs[i.module] ??= {})[i.name] = () => 0;
const gotAbi = new WebAssembly.Instance(wasmMod, stubs).exports.dsp_abi?.();
if (!wantAbi || gotAbi !== wantAbi) throw new Error(`dsp-engine.wasm 的接口版本 ${gotAbi}，src/plan/rust-engine.js 要 ${wantAbi}：拷来的 wasm 和 src/ 不是同一版`);
fs.copyFileSync(path.join(root, 'rust/dsp-engine.LICENSE.txt'), path.join(root, 'dsp-engine.LICENSE.txt'));
console.log(`Rust 引擎 dsp-engine.wasm（${(fs.statSync(wasmFile).size / 1024).toFixed(0)} KB，接口 ${gotAbi}），旁边抄了许可说明 dsp-engine.LICENSE.txt`);

// 后台线程：网站用的那几块拆出去，写进根目录 engine/（旧的不删）；--embed 那份全带上（单文件），用到时再打
const engine = await buildEngine({ esbuild, root, opts: BUNDLE_OPTS, split: true });
const workerSrc = engine.workerSrc;
writeEngineFiles(root, engine.files, { prune: false });
console.log(`后台线程 ${(workerSrc.length / 1024).toFixed(0)} KB，按需下载的 ${engine.files.map((f) => `${f.path} ${(f.text.length / 1024).toFixed(0)} KB`).join('、')}`);
// 封存的语言（不在 MAINTAINED 里的）翻不全的整段显示英文：语言包里带上英文那套当 fallback（同开发仓库 tools/build-web.js）。
// 按字形转的（AUTO：繁体中文）不会翻不全，不带英文
const frozen = (lang) => !MAINTAINED.includes(lang) && !AUTO.includes(lang);
// 计算器的语言包：每种外语一份，只带那种语言的词典（封存的另带英文的）（同开发仓库 tools/build-web.js 的 calcLangEntry）
const calcLangEntry = (lang) => ({
  stdin: {
    contents: frozen(lang)
      ? `import { startCalc } from './calc-start.js';\nimport { calc, meta } from './${lang}/index.js';\nimport { calc as enCalc, meta as enMeta } from './en/index.js';\nstartCalc({ ...calc, style: meta.style, fallback: { ...enCalc, style: enMeta.style } });\n`
      : `import { startCalc } from './calc-start.js';\nimport { calc, meta } from './${lang}/index.js';\nstartCalc({ ...calc, style: meta.style });\n`,
    resolveDir: path.join(root, 'web/src/i18n'),
    loader: 'js',
  },
});
const foreign = Object.keys(LANGS).filter((l) => l !== 'zh');
const calcLangs = Object.fromEntries(await Promise.all(foreign.map(async (l) => [l, await bundle(calcLangEntry(l))])));
// 生成器的语言包：每种外语一份，挂在 window.dsphcPacks 上（同开发仓库 tools/build-web.js 的 genLangEntry）
const genLangEntry = (lang) => ({
  stdin: {
    contents: frozen(lang)
      ? `import { generator, meta, beacon } from './${lang}/index.js';\nimport { generator as enGen, meta as enMeta, beacon as enBeacon } from './en/index.js';\n(window.dsphcPacks = window.dsphcPacks || {})[${JSON.stringify(lang)}] = { ...generator, style: meta.style, beacon: { ...enBeacon, ...beacon, names: { ...enBeacon.names, ...beacon.names } }, fallback: { ...enGen, style: enMeta.style } };\n`
      : `import { generator, meta, beacon } from './${lang}/index.js';\n(window.dsphcPacks = window.dsphcPacks || {})[${JSON.stringify(lang)}] = { ...generator, style: meta.style, beacon };\n`,
    resolveDir: path.join(root, 'web/src/i18n'),
    loader: 'js',
  },
});
const genLangs = Object.fromEntries(await Promise.all(foreign.map(async (l) => [l, await bundle(genLangEntry(l))])));
// 计算器的外部供应弹窗：卡片的类别色按游戏物品类型，计算器自己的数据里没有，打包时带上（物品 ID → 类型）
const calcExt = await bundle('web/src/calc-ext.js', { ITEM_TYPES: JSON.stringify(Object.fromEntries(vanilla.items.map((i) => [i.ID, i.Type]))) });
const appSrc = await bundle('web/src/app.js', { PRE_CATALOG: JSON.stringify(catalogOf(engine.workerSrc)) }); // 默认物品表先给页面（同开发仓库 tools/build-web.js，engine-build.js 的 catalogOf）
// 防止脚本里出现 </script> 提前结束标签
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1');
const must = (s, a, b) => {
  if (!s.includes(a)) throw new Error(`没找到要换的「${a}」`);
  return s.replace(a, () => b);
};
const tpl = fs.readFileSync(path.join(root, 'web/index.template.html'), 'utf8');
const pageOf = (src) => tpl
  .replace('/*__WORKER_SRC__*/""', () => safe(JSON.stringify(src)))
  .replace('/*__APP_SRC__*/', () => safe(appSrc));
const page = pageOf(workerSrc);
/** 带上这几种语言的语言包的页面（whole：后台线程全带上的那份，给 --embed） */
const pageWith = (langs, whole = null) => {
  const base = whole ? pageOf(whole) : page;
  if (!base.includes('<!--__PACK__-->')) throw new Error('模板里没有 <!--__PACK__-->');
  return base.replace('<!--__PACK__-->', () => langs.map((l) => `<script>${safe(genLangs[l])}</script>`).join('\n'));
};
for (const lang of Object.keys(LANGS)) {
  const file = `${LANGS[lang].dir}index.html`;
  const up = LANGS[lang].dir ? '../' : '';
  let html = sitePage(pageWith(lang === 'zh' ? [] : [lang]), lang).replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<script src="${up}calc/bridge.js" data-calc="calc/index.html"></script>`);
  // 页头五个工具（.tool-tab）：同语言的计算器、预览器、种子查找器在下一层的 calc/、viewer/、seed/（开发仓库的 web/dist 里是同目录的 index.html、viewer.html、seed.html）。
  // 计算器那格 bridge.js 载完还会换成带目标的地址，这里先写对，脚本还没跑完就点、不跑脚本的抓取器也去得了；第 5 格游戏资料（tips-link）web/site.js 的 sitePage 换好了
  html = must(html, 'id="tool-calc" href="index.html"', 'id="tool-calc" href="calc/"');
  html = must(html, 'id="tool-view" href="viewer.html"', 'id="tool-view" href="viewer/"');
  html = must(html, 'id="tool-seed" href="seed.html"', 'id="tool-seed" href="seed/"');
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), html);
  console.log(`已生成 ${file}（${(html.length / 1024).toFixed(0)} KB）`);
}
// 蓝图预览器、种子查找器：生成器模板的头（到 <body> 为止）加上这一页自己的样式，后面接这一页的 body；外语入口带那种语言的语言包（同生成器）。
// 同开发仓库 tools/build-web.js 的 ownPage；种子查找器找种子的后台线程打包后内联（SEED_WORKER_SRC，页面用 Blob 开）
const ownPage = (file, src) => {
  const own = fs.readFileSync(path.join(root, file), 'utf8');
  const cut = own.indexOf('<!--BODY-->');
  if (cut < 0 || !tpl.includes('<body>')) throw new Error(`${file} 里没有 <!--BODY-->，或者生成器模板里没有 <body>`);
  const style = own.slice(0, cut).replace(/^<!--[\s\S]*?-->\s*/, '');
  const page = tpl.slice(0, tpl.indexOf('<body>')).replace('</head>', () => `${style}</head>\n`) + own.slice(cut + '<!--BODY-->'.length).trimStart().replace('/*__APP_SRC__*/', () => safe(src));
  return (lang) => page.replace('<!--__PACK__-->', () => (lang === 'zh' ? '' : `<script>${safe(genLangs[lang])}</script>`));
};
const viewWith = ownPage('web/viewer.template.html', await bundle('web/src/viewer-app.js'));
const seedWith = ownPage('web/seed.template.html', await bundle('web/src/seed-app.js', { SEED_WORKER_SRC: JSON.stringify(await bundle('web/src/seed-worker.js')) }));
for (const lang of Object.keys(LANGS)) {
  for (const [dir, html] of [['viewer', viewerPage(viewWith(lang), lang)], ['seed', seedPage(seedWith(lang), lang)]]) {
    const file = `${LANGS[lang].dir}${dir}/index.html`;
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), html);
    console.log(`已生成 ${file}（${(html.length / 1024).toFixed(0)} KB）`);
  }
}
// 计算器：web/calc 里的原样抄进 calc/（dsq-data.js 是 DSQ 的，GPL-3.0，原样不改），各语言入口的 index.html 由 site.js 改好地址
const calcDir = path.join(root, 'web/calc');
const calcFiles = fs.readdirSync(calcDir).filter((f) => !f.endsWith('.py') && !f.startsWith('.') && f !== 'index.html');
fs.mkdirSync(path.join(root, 'calc'), { recursive: true });
// calc.js 填上网页版本（发事件带的，/*__VERSION__*/null 换成版本号）
const VERSION_SLOT = '/*__VERSION__*/null';
for (const f of calcFiles) {
  if (f !== 'calc.js') {
    fs.copyFileSync(path.join(calcDir, f), path.join(root, 'calc', f));
    continue;
  }
  const src = fs.readFileSync(path.join(calcDir, f), 'utf8');
  if (!src.includes(VERSION_SLOT)) throw new Error(`calc.js 里没有 ${VERSION_SLOT}`);
  fs.writeFileSync(path.join(root, 'calc', f), src.replace(VERSION_SLOT, () => JSON.stringify(pkg.version)));
}
for (const [l, src] of Object.entries(calcLangs)) fs.writeFileSync(path.join(root, `calc/calc-${l}.js`), src);
fs.writeFileSync(path.join(root, 'calc/calc-ext.js'), calcExt);
const calcHtml = fs.readFileSync(path.join(calcDir, 'index.html'), 'utf8');
for (const lang of Object.keys(LANGS)) {
  const file = `${LANGS[lang].dir}calc/index.html`;
  const html = calcPage(calcHtml, lang);
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), html);
}
console.log(`已生成计算器 ${Object.keys(LANGS).map((l) => `${LANGS[l].dir}calc/index.html`).join('、')}，${calcFiles.length + Object.keys(calcLangs).length} 个文件放进 calc/（语言包 ${Object.entries(calcLangs).map(([l, src]) => `calc-${l}.js ${(src.length / 1024).toFixed(0)} KB`).join('、')}，外部供应弹窗 calc-ext.js ${(calcExt.length / 1024).toFixed(0)} KB）`);
for (const lang of TIPS_LANGS) {
  const file = `${LANGS[lang].dir}tips/index.html`;
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), tipsPage(lang));
}
// 中文、繁体、英文 tips/ 是目录页，每组一页在 tips/<组>/（4.4.3 起，同开发仓库 tools/build-web.js）；日文还是一整页
for (const lang of SPLIT_LANGS) {
  for (const gid of TIPS_GROUPS) {
    const file = `${LANGS[lang].dir}tips/${gid}/index.html`;
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), tipsGroupPage(lang, gid));
  }
}
console.log(`已生成游戏机制实测 ${TIPS_LANGS.map((l) => `${LANGS[l].dir}tips/index.html`).join('、')}，分组页 ${SPLIT_LANGS.map((l) => `${LANGS[l].dir}tips/<组>/`).join('、')}（每种语言 ${TIPS_GROUPS.length} 个）`);
for (const lang of RECIPE_LANGS) {
  const file = `${LANGS[lang].dir}recipes/index.html`;
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), recipesPage(lang));
}
console.log(`已生成配方速度表 ${RECIPE_LANGS.map((l) => `${LANGS[l].dir}recipes/index.html`).join('、')}`);
// 两页旁边给 AI 读的 Markdown 副本、网站根目录的 llms.txt（同开发仓库 tools/build-web.js，llms.txt 只在这里出）
for (const lang of MD_LANGS) {
  fs.writeFileSync(path.join(root, `${LANGS[lang].dir}tips/index.md`), tipsMarkdown(lang));
  fs.writeFileSync(path.join(root, `${LANGS[lang].dir}recipes/index.md`), recipesMarkdown(lang));
  for (const gid of TIPS_GROUPS) fs.writeFileSync(path.join(root, `${LANGS[lang].dir}tips/${gid}/index.md`), tipsGroupMarkdown(lang, gid));
}
fs.writeFileSync(path.join(root, 'llms.txt'), llmsTxt());
console.log(`已生成 llms.txt、${MD_LANGS.flatMap((l) => [`${LANGS[l].dir}tips/index.md`, `${LANGS[l].dir}recipes/index.md`]).join('、')}`);
fs.writeFileSync(path.join(root, 'sitemap.xml'), sitemap());
fs.writeFileSync(path.join(root, 'robots.txt'), robots());
const args = process.argv.slice(2);
if (args.includes('--embed')) {
  const dest = path.resolve(args[args.indexOf('--embed') + 1]);
  const whole = (await buildEngine({ esbuild, root, opts: BUNDLE_OPTS, split: false })).workerSrc; // 嵌进别的网站：后台线程全带上，不去下 engine/
  const embed = pageWith(foreign, whole).replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<script src="bridge.js"></script>')
    .replace('<link rel="icon" href="favicon.ico">', '<link rel="icon" href="../../favicon.ico">'); // 网站图标用那个网站根目录的
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, embed);
  console.log(`已生成嵌入版 ${dest}（${(embed.length / 1024).toFixed(0)} KB）`);
}
