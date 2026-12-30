// 整页崩溃（浏览器显示「喔唷，崩溃啦」）：跑网页的进程没了，脚本跟着没了，当时什么也发不出来。
// 所以把「正在做哪一步」先写在浏览器里，正常离开、切到后台就擦掉；下次打开发现没擦、写它的那个窗口也不在了，就补报一条
//（kind jserror、detail 'gone'，格式见 server/report/README.md）。
// 自动发的里只有这一条带浏览器的名字和版本、系统的名字：没有它查不出是哪种浏览器崩的。常见问题「会收集我的数据吗」写着，要多带东西先问用户。
// 会漏：切到后台以后才崩的、浏览器不让存的。会错认：断电、强行结束浏览器，也算没擦。
import { reportOn, sizesOf } from './entry.js';

const LIVE = 'dsphc-live:'; // localStorage，后面接这次打开的 session，一页一条：{ step 哪一步, v 版本, targets 正在排什么 }
const ASK = 'dsphc-ask:'; // localStorage，后面接问的是谁：新开的一页问「这次打开还在不在」，在的那页把它擦掉
const WAIT = 1000; // 毫秒 | 问完等多久没人应就当崩了：开页 1.5 秒后才测速，要赶在那之前报出去
const STEPS = { open: '刚打开', bench: '测速', warm: '热身', plan: '排图', draw: '画图', alt: '后台再排一张', join: '拼整颗星', idle: '闲着' };

const SKIP = /^(Mozilla|AppleWebKit|Safari|Gecko|Mobile|Build)$/i;
/** 浏览器自己报的那串 → 只留名字、两段版本号、系统：「Chrome 112.0、QuarkPC 1.7、Windows」 */
export function browserOf(ua) {
  const names = [...String(ua ?? '').matchAll(/([A-Za-z]\w{0,19})\/(\d{1,5}(?:\.\d{1,5})?)/g)].filter((m) => !SKIP.test(m[1])).slice(0, 4).map((m) => `${m[1]} ${m[2]}`);
  const os = ['Windows', 'Android', 'iPhone', 'iPad', 'CrOS', 'Mac OS X', 'Linux'].find((x) => String(ua ?? '').includes(x)); // 安卓那串里也写着 Linux
  return [...names, ...(os ? [os] : [])].join('、') || null;
}

/** 看着这一页：回一个 step(哪一步, 正在排什么)。以前那页崩了的，这时补报。不上报的地方什么也不存 */
export function watchAlive(session, version, send, { wait = WAIT } = {}) {
  if (!reportOn()) return () => {};
  const tryIt = (fn) => {
    try {
      return fn();
    } catch {
      return null; // 浏览器不让存、存坏了：崩了就报不出来，别的照旧
    }
  };
  const get = (k) => tryIt(() => localStorage.getItem(k));
  const put = (k, v) => tryIt(() => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v)));
  let now = null;
  /** 看得见的时候写着，看不见、要离开就擦掉 */
  const write = (leaving = false) => put(LIVE + session, now && !leaving && document.visibilityState === 'visible' ? JSON.stringify(now) : null);
  const others = tryIt(() => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith(LIVE)).map((k) => k.slice(LIVE.length))) ?? [];
  for (const id of others) put(ASK + id, session);
  if (others.length) {
    setTimeout(() => {
      for (const id of others) {
        if (get(ASK + id) == null) continue; // 有人应了：那个窗口还开着；或者别的窗口已经报过
        const last = tryIt(() => JSON.parse(get(LIVE + id)));
        put(ASK + id, null);
        put(LIVE + id, null); // 先擦再报，不报第二遍
        if (typeof last?.step !== 'string') continue; // 等的工夫里正常关掉的、存坏了的
        const { cores } = sizesOf({ cores: navigator.hardwareConcurrency });
        const details = [browserOf(navigator.userAgent), cores && `${cores} 线程`, last.v && `崩的那页是 ${last.v}`].filter(Boolean);
        send('jserror', { detail: 'gone', msg: `整页崩溃：${STEPS[last.step] ?? '不知道哪一步'}`, details, targets: last.targets ?? null });
      }
    }, wait);
  }
  addEventListener('storage', (e) => {
    if (e.key === ASK + session && e.newValue != null) put(e.key, null);
  });
  document.addEventListener('visibilitychange', () => write());
  addEventListener('pagehide', () => write(true));
  addEventListener('pageshow', (e) => e.persisted && write());
  return (step, targets = null) => {
    now = { step, v: version, ...(targets ? { targets } : {}) };
    write();
  };
}
