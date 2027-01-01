// 网站上的打包（web/engine-build.js）用这一份替换 parts.js：每块代码是网站根目录 engine/ 下一个文件（文件名带内容的哈希，
// 发版后旧页面拿到的还是旧的那份）。
// 页面 load 完、网络空下来以后页面发 prefetch，这里依次把每块下好、执行（prefetchParts），之后用到就不用等。
// 用到时还没下好的：后台线程里用 importScripts 同步下载（后台线程等着不卡页面，调用的地方不用改成异步），前后报给页面
// { type: 'parts', state: 'loading' | 'ready' | 'failed' }，页面写「加载中…」、60 秒还没好或失败写「请重试」（app.js 的 onParts）。
// 后台线程开不了、整个跑在主线程上时（app.js 的 inlineRunner）同步下载用同步的 XMLHttpRequest。
// 拆出去的文件里用到的公共模块（gamedata.js 这些后台线程本来就有的）不另带一份：从 dsphc:shared 登记的拿，和后台线程是同一份
// （打包时生成，见 engine-build.js）；拆出去的文件把自己挂在 globalThis.__dsphcParts 上
import 'dsphc:shared';
import FILES from 'dsphc:parts-files';

let base = '';
let notify = () => {};
/** 页面 init 时给网站根目录的地址（后台线程是 blob: 地址，相对路径要从这里算）；post 把下载的进展发给页面 */
export const setPartsBase = (url, post) => {
  base = url || '';
  if (post) notify = post;
};
const have = (name) => globalThis.__dsphcParts?.[name];
const urlOf = (name) => new URL(FILES[name], base).href;
// 预先下载的先后：用的人从多到少（一塔一物、无带、跨线图、消耗页阵列、分馏、大图、全球）
const ORDER = ['tower', 'beltless', 'cross', 'launch', 'fractionate', 'big', 'globe'];
let prefetching = false;
/** 一块一块下完、执行，不和页面抢网；哪块没下下来就算了，用到时再同步下 */
export async function prefetchParts() {
  if (prefetching || typeof fetch !== 'function') return;
  prefetching = true;
  for (const name of ORDER) {
    if (have(name)) continue;
    try {
      const r = await fetch(urlOf(name), { priority: 'low' });
      if (!r.ok) continue;
      const text = await r.text();
      if (!have(name)) (0, eval)(text); // 间接 eval：在全局作用域执行，同 importScripts
    } catch {
      /* 用到时再下 */
    }
  }
}
/** 下载并执行 url 那个脚本（同步） */
function load(url) {
  if (typeof importScripts === 'function') return importScripts(url);
  const x = new XMLHttpRequest();
  x.open('GET', url, false);
  x.send();
  if (x.status !== 200) throw new Error(`HTTP ${x.status}`);
  (0, eval)(x.responseText);
}
/** 没下下来，隔多久再下。这里是同步下载，只能原地等着；整个跑在主线程上的不等，免得卡住页面 */
const AGAIN_MS = [1000, 3000];
function rest(ms) {
  if (typeof importScripts !== 'function') return;
  const till = performance.now() + ms;
  while (performance.now() < till);
}
const got = {};
/** 取一块：{ 函数名: 函数 }；下三次还没下来报「请重试」（partsFailed，别缓存这个错），下次再取会重下 */
export function part(name) {
  if (got[name]) return got[name];
  if (!have(name)) {
    notify({ type: 'parts', state: 'loading', name });
    for (const ms of [0, ...AGAIN_MS]) { // 网断一下就好的，自己再下两次
      if (ms) rest(ms);
      try {
        load(urlOf(name));
      } catch (e) {
        console.warn(`[dsp-handcraft] ${FILES[name]} 下载失败`, e);
      }
      if (have(name)) break;
    }
    notify({ type: 'parts', state: have(name) ? 'ready' : 'failed', name });
  }
  const m = have(name);
  if (!m) throw Object.assign(new Error('请重试'), { partsFailed: true });
  return (got[name] = m);
}
