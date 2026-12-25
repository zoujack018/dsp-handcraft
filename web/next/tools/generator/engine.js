// 后台线程：页面画出来以后才下生成器的后台代码（新旧两版同一份 web/src/worker.js，打包时单独一个带哈希的文件），开成 Worker。
// 消息照旧版 web/src/app.js 那套：init（带上代码本身，后台拿去开帮手线程）、forecast 预告、plan 生成、stop 停下；
// 回话有 progress、preview（目前最好的一张）、result、forecast……，原样交给 onMessage
import { WORKER } from 'nx:gen';
import { langPack } from '../../ui/lang.js';
import { DSQ } from '../../lib/links.js';

export function createEngine(onMessage, { engine = () => 'js', benchMs = () => null } = {}) {
  let worker = null, failed = false, loading = false, partsTimer = 0;
  // 下载期间不攒旧方案，开好线程后页面只问现在这一份。
  const send = (msg) => worker?.postMessage(msg);
  function fail(message) {
    clearTimeout(partsTimer);
    loading = false;
    failed = true;
    worker?.terminate();
    worker = null;
    onMessage({ type: 'crash', message });
  }
  async function start() {
    if (loading || worker) return false;
    loading = true;
    failed = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      ctrl.abort();
      fail('计算代码下载超时');
    }, 60000);
    let url;
    try {
      const res = DSQ ? null : await fetch(WORKER, { signal: ctrl.signal }); // DSQ 那份的后台线程是模块，和页面共用几个文件，照地址开
      if (res && !res.ok) throw Error();
      const src = res ? await res.text() : '';
      if (res && !src.trim()) throw Error();
      const beacon = (await langPack())?.beacon ?? null; // 外语入口：蓝图里全息信标上的字照这种语言（同旧版 workerInit）
      if (ctrl.signal.aborted) return false; // 等语言包时可能已经超时、重试了
      if (!DSQ) url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = DSQ ? new Worker(WORKER, { type: 'module' }) : new Worker(url);
      worker = w;
      w.onmessage = ({ data }) => {
        if (worker !== w) return;
        if (data.type !== 'parts') return onMessage(data);
        // 阵列等代码第一次用才下。下载失败也要能重试，不能让玩家去改设置。
        clearTimeout(partsTimer);
        if (data.state === 'failed') fail('计算代码下载失败');
        else if (data.state === 'loading') partsTimer = setTimeout(() => fail('计算代码下载超时'), 60000);
      };
      w.onerror = () => { if (worker === w) fail('计算代码运行失败'); };
      // 按需下载的几块在网站根目录的 engine/ 下面；Rust 引擎的 wasm 在网站根的 dsp-engine.wasm（同旧版）
      // tablet：iPad 的浏览器写自己是 Mac，照触屏认出来告诉后台（同旧版 workerInit：手机、平板上不切块排，worker.js 的 bigReason）
      // benchMs：开页测过的速，换过后台线程以后带给新的（同旧版 workerInit）：不带的话新线程照参照机算，慢电脑上太早改切块
      send({ type: 'init', src, benchMs: benchMs(), threads: navigator.hardwareConcurrency || 4, parts: new URL(DSQ ? './' : '/', location.href).href, beacon, engine: engine(), engineWasm: DSQ ? null : new URL('/dsp-engine.wasm', location.href).href, tablet: navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent) });
      loading = false;
      return true;
    } catch {
      if (!ctrl.signal.aborted) fail(url ? '计算代码启动失败' : '计算代码下载失败');
      return false;
    } finally {
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    }
  }
  /** 整个换掉后台线程（排有带的到时限、发了暂停 3 秒没回话，同旧版 restartWorker）：旧的不会再回话，之后照第一次开那样 start */
  function stop() {
    clearTimeout(partsTimer);
    worker?.terminate();
    worker = null;
    loading = false;
  }
  return { start, send, stop, get ready() { return !!worker; }, get failed() { return failed; } };
}
