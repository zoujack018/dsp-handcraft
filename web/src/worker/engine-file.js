// 网页后台（web/src/worker.js）的一段：把 Rust 引擎的文件（dsp-engine.wasm）下下来、编好。
// 不写在 src/plan/rust-engine.js 里：那个文件算进引擎的编号，改一个字就得重编引擎，玩家又要重下一遍。
// 那边原来的 compileEngine 现在没人用，下次重编引擎时一起删。

// 打包时填的「接口号-内容的哈希」（web/engine-build.js）；没打包的（Node 里的测试）没有
const VERSION = typeof DSP_WASM_VERSION === 'string' ? DSP_WASM_VERSION : '';

/** 没下下来，隔多久再下 */
const AGAIN_MS = [1500, 4000];

/**
 * 地址带着内容的哈希，浏览器存着的就是要的那份，直接用、不问服务器（force-cache）：
 * GitHub Pages 每次发版都当成新文件，照平常那样问，引擎没变也要重下 1.6 MB。
 * 存着的偏偏是坏的（那次服务器报错、给了半份，刚发版那几分钟给了旧的）：绕开它重下一次，不然这个浏览器以后一直用不上。
 * 还是没下下来的，等几秒（waits）再下，一共多下两次：网断一下就好的，不用玩家自己刷新。下下来了编不成的不再下
 */
export async function engineFile(url, version = VERSION, waits = AGAIN_MS) {
  const at = `${url}?v=${version}`;
  if (!version) return compile(at, 'default');
  try {
    const module = await compile(at, 'force-cache');
    if (!wrong(module, parseInt(version, 10))) return module;
  } catch {
    /* 下面重下 */
  }
  for (const ms of waits) {
    try {
      return await compile(at, 'reload');
    } catch (e) {
      if (e instanceof WebAssembly.CompileError) throw e; // 下下来了、浏览器编不成：再下也一样
      await new Promise((ok) => setTimeout(ok, ms));
    }
  }
  return compile(at, 'reload');
}
/** 边下边编的，浏览器会把跑热以后编得更快的那份存下来，下次打开直接用（头一张图快一成多）；服务器没写类型的编不了，下完再编 */
async function compile(at, cache) {
  const r = await fetch(at, { cache });
  if (!r.ok) throw new Error(`取不到 ${at}（HTTP ${r.status}）`);
  const streams = WebAssembly.compileStreaming && r.headers.get('content-type') === 'application/wasm';
  return streams ? WebAssembly.compileStreaming(r) : WebAssembly.compile(await r.arrayBuffer());
}
/** 编好的这份是不是别的版本；问不出来的不算 */
function wrong(module, abi) {
  try {
    const stubs = {};
    for (const i of WebAssembly.Module.imports(module)) (stubs[i.module] ??= {})[i.name] = () => 0;
    return (new WebAssembly.Instance(module, stubs).exports.dsp_abi?.() ?? abi) !== abi;
  } catch {
    return false;
  }
}
