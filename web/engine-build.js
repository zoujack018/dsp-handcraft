// 打包生成器的后台线程（web/src/worker.js）。开发仓库的 tools/build-web.js 和发布副本的 web/build.js 都用这一份。
//
// split: false：全带上的一份（web/src/parts.js），给 DSQ 和嵌进别的网站的单文件版。
// split: true：网站用。消耗页阵列、分馏塔阵列、一塔一物、无带、跨线图、大图几块（web/src/parts/*.js）各拆成一个文件
//   engine/<名字>-<内容哈希>.js，后台线程第一次用到才下载（web/src/parts-lazy.js）。它们用到的公共模块
//   （gamedata.js 这些后台线程本来就有的）不另带一份：后台线程把它们登记在 globalThis.__dsphcShared 上（dsphc:shared），
//   拆出去的文件从那里拿，所以是同一份（gamedata.js 加了计算器带来的新物品，拆出去的里也看得见）。
//   做法：先打一遍后台线程（这几块不带），记下它带了哪些模块；这几块打包时凡是这些模块都换成从登记表拿；
//   再把登记表（这几块真用到的那些模块）加进后台线程打最后一遍，带的模块和第一遍一样（不一样就报错）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { checkEngineId } from '../rust/engine-id.mjs';

const GROUPS = ['launch', 'fractionate', 'tower', 'beltless', 'cross', 'big', 'globe'];

// 新版把排图也拆成一块。只把预告和排图都要用的模块放进登记表。
// 例如预告只读 route 的 DEFAULTS，登记整个 route 会把走带、升降和打分也塞回首页。
// 物品表、可变状态、帮手线程池和 Rust 实例必须是同一份，哪一块都不能自己建。
const previewModules = new Set([
  'src/gamedata.js', 'src/launch/specs.js', 'src/metrics/energy.js',
  ...['check', 'latitude', 'monitor', 'tall'].map((m) => `src/emit/${m}.js`),
  ...['calculate', 'engine', 'graph', 'layout/shared', 'piling', 'rust-engine', 'tuning', 'tuning-live', 'work'].map((m) => `src/plan/${m}.js`),
  'web/src/line-tech.js', 'web/src/parts-lazy.js',
  ...['estimate', 'goals', 'launchers', 'lazy', 'params', 'planet', 'state', 'threads', 'tower', 'upgrade'].map((m) => `web/src/worker/${m}.js`),
]);
const inPreview = (id) => previewModules.has(id) || /^(data|src\/(calc|rules|vendor))\//.test(id);

/**
 * esbuild：调用方传进来（开发仓库和发布副本各自 node_modules 里的）；opts：同 bundle() 的打包选项（iife、压缩……）。
 * preview：新版网站单独取排图代码。旧版和单文件包仍然直接带上排图。
 * 返回 { workerSrc, files: [{ path: 'engine/launch-1a2b3c4d.js', text }] }（split: false 时 files 为空）。plugins：每一遍都带上的 esbuild 插件（tools/build-dsq.mjs 用它拿掉 Rust 那套）
 */
export async function buildEngine({ esbuild, root, opts, split, preview = false, plugins = [] }) {
  // 开发仓库从 rust/pkg 复制，发布副本直接用根目录成品。换编译方式也要换下载地址。
  const wasm = ['rust/pkg/dsp-engine.wasm', 'dsp-engine.wasm'].map(f => path.join(root, f)).find(f => fs.existsSync(f));
  if (wasm) {
    const abi = checkEngineId(root);
    const bytes = fs.readFileSync(wasm);
    const mod = new WebAssembly.Module(bytes);
    const imports = {};
    for (const i of WebAssembly.Module.imports(mod)) (imports[i.module] ??= {})[i.name] = () => 0;
    const ex = new WebAssembly.Instance(mod, imports).exports;
    if (ex.dsp_abi?.() !== abi || ex.race_set || ex.race_id || ex.dsp_prof) throw Error('网页需要同版正式引擎，请重编 ' + wasm);
    const version = abi + '-' + crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);
    opts = { ...opts, define: { ...opts.define, DSP_WASM_VERSION: JSON.stringify(version) } };
  }
  const entry = path.join(root, 'web/src/worker.js');
  const build = async (extra) => (await esbuild.build({ ...opts, absWorkingDir: root, bundle: true, write: false, ...extra, plugins: [...plugins, ...(extra.plugins ?? [])] })).outputFiles[0].text;
  if (!split) return { workerSrc: await build({ entryPoints: [entry] }), files: [] };

  const rel = (p) => path.relative(root, p).split(path.sep).join('/');
  const partsJs = path.join(root, 'web/src/parts.js');
  // 后台线程这一边：parts.js 换成 parts-lazy.js，dsphc:shared 是登记表、dsphc:parts-files 是各块的文件名
  const corePlugin = (registry, files) => ({
    name: 'dsphc-core',
    setup(b) {
      if (preview) b.onResolve({ filter: /^\.\/worker\/dispatch\.js$/ }, () => ({ path: path.join(root, 'web/src/worker/dispatch-lazy.js') }));
      b.onResolve({ filter: /^dsphc:/ }, (a) => ({ path: a.path, namespace: 'dsphc' }));
      b.onResolve({ filter: /\/parts\.js$/ }, (a) => (path.resolve(a.resolveDir, a.path) === partsJs ? { path: path.join(root, 'web/src/parts-lazy.js') } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'dsphc' }, (a) => (a.path === 'dsphc:shared' ? { contents: registry, loader: 'js', resolveDir: root } : { contents: JSON.stringify(files), loader: 'json' }));
    },
  });
  const coreOf = async (registry, files) => {
    const r = await esbuild.build({ ...opts, absWorkingDir: root, bundle: true, write: false, metafile: true, entryPoints: [entry], plugins: [...plugins, corePlugin(registry, files)] });
    return { text: r.outputFiles[0].text, inputs: new Set(Object.keys(r.metafile.inputs).filter((k) => !k.startsWith('dsphc:')).map((k) => rel(path.resolve(root, k)))) };
  };
  const first = await coreOf('', {});

  // 一个公共模块导出的名字（打包时生成「从登记表拿」的那份要照着写）
  const namesCache = new Map();
  const exportsOf = async (abs) => {
    if (!namesCache.has(abs)) {
      const r = await esbuild.build({ absWorkingDir: root, entryPoints: [abs], plugins: [corePlugin('', {})], bundle: true, format: 'esm', write: false, metafile: true, logLevel: 'error' });
      namesCache.set(abs, Object.values(r.metafile.outputs)[0].exports);
    }
    return namesCache.get(abs);
  };
  const shared = new Map(); // 相对路径 → 绝对路径：这几块真用到的公共模块
  const files = {};
  const texts = [];
  for (const g of preview ? [...GROUPS, 'plan'] : GROUPS) {
    const groupEntry = path.join(root, g === 'plan' ? 'web/src/worker/dispatch.js' : `web/src/parts/${g}.js`);
    const plugin = {
      name: 'dsphc-part',
      setup(b) {
        b.onResolve({ filter: /.*/ }, async (a) => {
          if (a.pluginData?.inner || a.kind === 'entry-point' || a.namespace === 'dsphc-shared') return undefined;
          const r = await b.resolve(a.path, { kind: a.kind, resolveDir: a.resolveDir, importer: a.importer, with: a.with, pluginData: { inner: true } });
          if (r.errors.length || !r.path) return undefined;
          // 排图里的 part() 也必须取首页那一份，才能沿用 init 给的根目录和下载进度通知。
          const abs = preview && r.path === partsJs ? path.join(root, 'web/src/parts-lazy.js') : r.path;
          const id = rel(abs);
          if (!first.inputs.has(id) || (preview && !inPreview(id))) return undefined;
          shared.set(id, abs);
          return { path: id, namespace: 'dsphc-shared' };
        });
        b.onLoad({ filter: /.*/, namespace: 'dsphc-shared' }, async (a) => {
          const names = await exportsOf(shared.get(a.path));
          const plain = names.filter((n) => n !== 'default');
          const lines = [`const m = globalThis.__dsphcShared[${JSON.stringify(a.path)}];`];
          if (names.includes('default')) lines.push('export default m.default;');
          if (plain.length) lines.push(`export const { ${plain.join(', ')} } = m;`);
          return { contents: lines.join('\n'), loader: 'js' };
        });
      },
    };
    const text = await build({
      stdin: { contents: `import * as m from ${JSON.stringify(groupEntry)};\n(globalThis.__dsphcParts = globalThis.__dsphcParts || {})[${JSON.stringify(g)}] = m;\n`, resolveDir: root, loader: 'js' },
      plugins: [plugin],
    });
    const file = `engine/${g}-${crypto.createHash('sha256').update(text).digest('hex').slice(0, 8)}.js`;
    files[g] = file;
    texts.push({ path: file, text });
  }
  const ids = [...shared.keys()].sort();
  const registry = ids.map((id, i) => `import * as m${i} from ${JSON.stringify(shared.get(id))}${id.endsWith('.json') ? " with { type: 'json' }" : ''};`).join('\n') + `\nglobalThis.__dsphcShared = { ${ids.map((id, i) => `${JSON.stringify(id)}: m${i}`).join(', ')} };\n`;
  const last = await coreOf(registry, files);
  const diff = [...last.inputs].filter((x) => !first.inputs.has(x)).concat([...first.inputs].filter((x) => !last.inputs.has(x)));
  if (diff.length) throw new Error(`后台线程加了登记表以后带的模块变了：${diff.join('、')}`);
  return { workerSrc: last.text, files: texts };
}

/**
 * 默认的物品表：在 Node 里（单独的 vm 环境）跑一遍打包好的后台线程代码，要它回的 catalog（同页面开页时问的，raw 空、没有计算器带来的新物品）。
 * 页面先拿它画目标和物品面板，不等后台代码下完（app.js 的 PRE_CATALOG；页面模板里后台代码排在页面脚本后面）。打包时 define 进 app.js：
 * bundle('web/src/app.js', { PRE_CATALOG: JSON.stringify(catalogOf(engine.workerSrc)) })
 */
export function catalogOf(workerSrc) {
  let list = null;
  const self = { postMessage: (d) => d?.type === 'catalog' && (list = d.list) };
  vm.runInNewContext(workerSrc, { self, console, setTimeout, clearTimeout, performance, URL, Blob, TextEncoder, TextDecoder });
  self.onmessage({ data: { type: 'catalog', id: 1, raw: [] } });
  if (!Array.isArray(list) || !list.length) throw new Error('后台线程代码没回物品表（catalogOf）');
  return list;
}

/** 把拆出去的文件写进 dir/engine/；prune：删掉 engine/ 里这次没有的（发布副本不删，发版前打开的旧页面还要下旧的） */
export function writeEngineFiles(dir, files, { prune }) {
  const out = path.join(dir, 'engine');
  fs.mkdirSync(out, { recursive: true });
  const keep = new Set(files.map((f) => path.basename(f.path)));
  if (prune) for (const f of fs.readdirSync(out)) if (!keep.has(f)) fs.rmSync(path.join(out, f));
  for (const f of files) fs.writeFileSync(path.join(dir, f.path), f.text);
}
