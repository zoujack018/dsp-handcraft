// 搜索用哪份引擎：'js'（src/plan/place.js，一直是参照）或 'rust'（rust/crates/wasm 编的 wasm，桥在 plan/rust-engine.js）。
// 这个常数是线程里的默认（Node 的命令行、考卷、测试默认 JS）。打开的三种办法（都只换退火搜索：帮手线程的 search、cands 活和单线程驱动的 optimize；后处理、驱动照旧是 JS）：
//   网页：生成器左栏「Rust 加速」（默认开，web/src/app.js 的 DEFAULTS.rust；地址加 ?engine=rust / ?engine=js 定开页时开不开），
//         app.js 每次都明说要哪份，后台线程取 wasm、编好交给帮手线程（web/src/worker/threads.js 的 engineApply；没编好时那一次照 JS，不等），网页不看下面这个常数；
//   Node：环境变量 DSP_ENGINE=rust（DSP_ENGINE_WASM=<路径> 换 wasm 文件，默认 rust/pkg/dsp-engine.wasm，npm run build:wasm 出）；
//   另做一份 Rust 默认开的代码树（考卷 --trees 对比用）：把下面这个常数改成 'rust'。
export const ENGINE_DEFAULT = 'js';

/**
 * Rust 引擎能在哪些网址跑（rust/LICENSE：只许在作者自己的网站上用）。判在 wasm 里（rust/crates/wasm/src/site.rs 的 allowed，
 * 别处每份活交回 3、桥按「host」退回 JS）；这里是同一套规则的 JS 版，网页拿它定左栏显不显示「Rust 加速」（名单外的不显示，
 * 不用下了 wasm 才知道跑不了）。名单和判法照抄 site.rs：test/rust-engine.test.js 读 site.rs 的名单和它测试里的网址逐条对，
 * 只改一边就报错。能跑的：dspbp.com、www.dspbp.com、本机（localhost、127.0.0.1、[::1]、*.localhost）、file: 页面、
 * Cloudflare Pages 的预览（dspbp.pages.dev、*.dspbp.pages.dev）、Node（没有网址）
 */
export const ENGINE_SITES = Object.freeze({
  hosts: Object.freeze(['dspbp.com', 'www.dspbp.com', 'localhost', '127.0.0.1', '[::1]', 'dspbp.pages.dev']),
  suffixes: Object.freeze(['.localhost', '.dspbp.pages.dev']),
});

/** 不分大小写地去掉开头的 prefix（只比 ASCII，同 site.rs 的 strip_ci）；不是这个开头返回 null */
const stripCi = (s, prefix) => (asciiLower(s.slice(0, prefix.length)) === prefix ? s.slice(prefix.length) : null);
const asciiLower = (s) => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());

/** 这个网址（location.href；帮手线程的 blob: 地址看里面那个）能不能跑 Rust 引擎 */
export function engineSiteAllowed(href) {
  const h = String(href ?? '').trim();
  if (!h) return true; // Node：没有 location
  const inner = stripCi(h, 'blob:') ?? h;
  if (stripCi(inner, 'file:') != null) return true;
  const rest = stripCi(inner, 'https://') ?? stripCi(inner, 'http://');
  if (rest == null) return false;
  const authority = rest.split(/[/\\?#]/)[0];
  const hostPort = authority.split('@').pop(); // 去掉 user:pass@
  let host;
  if (hostPort.startsWith('[')) {
    const i = hostPort.indexOf(']');
    if (i < 0) return false;
    host = hostPort.slice(0, i + 1);
  } else host = hostPort.split(':')[0];
  host = asciiLower(host);
  if (host.endsWith('.')) host = host.slice(0, -1);
  return ENGINE_SITES.hosts.includes(host) || ENGINE_SITES.suffixes.some((x) => host.endsWith(x));
}
